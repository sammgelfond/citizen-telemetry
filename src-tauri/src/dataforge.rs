//! The game's database (`Data\Game2.dcb`, DataForge), read by field name: only the parts this app needs.
//!
//! A class ("struct") has fields, its parents' first. Its instances are stored one after the other, and a
//! record gives one of them a name and a GUID.

use std::{
    cell::{OnceCell, RefCell},
    collections::{HashMap, HashSet},
    rc::Rc,
};

use crate::p4k::{Checked, u16_at, u32_at};

const VERSION: u32 = 8;
/// The size of one value in each of the value arrays, in the order of their counts in the header.
const ARRAY_SIZES: [usize; 19] = [1, 1, 2, 4, 8, 1, 2, 4, 8, 4, 8, 16, 4, 4, 4, 8, 8, 20, 4];
const STRONG_ARRAY: usize = 15;
const REFERENCE_ARRAY: usize = 17;
/// The size of a record changed between versions.
const RECORD_SIZES: [usize; 2] = [36, 32];
const NO_PARENT: u32 = u32::MAX;

// Types of a field.
const BOOLEAN: u16 = 0x01;
const STRING: u16 = 0x0A;
const SINGLE: u16 = 0x0B;
const DOUBLE: u16 = 0x0C;
const LOCALE: u16 = 0x0D;
const GUID: u16 = 0x0E;
const ENUM: u16 = 0x0F;
const CLASS: u16 = 0x10;
const STRONG: u16 = 0x110;
const WEAK: u16 = 0x210;
const REFERENCE: u16 = 0x310;

fn size_of(kind: u16) -> Option<usize> {
    Some(match kind {
        BOOLEAN | 0x02 | 0x06 => 1,
        0x03 | 0x07 => 2,
        0x04 | 0x08 | STRING | SINGLE | LOCALE | ENUM => 4,
        0x05 | 0x09 | DOUBLE | STRONG | WEAK => 8,
        GUID => 16,
        REFERENCE => 20,
        _ => return None,
    })
}

#[derive(Clone, Copy)]
struct Field {
    kind: u16,
    array: bool,
    /// The class of a CLASS field.
    class: u32,
    offset: usize,
}

struct Class<'a> {
    name: &'a str,
    parent: u32,
    fields: usize,
    first_field: usize,
    size: usize,
}

/// An instance: its class and where it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Instance {
    pub class: u32,
    at: usize,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Number {
    Whole(i64),
    Real(f64),
}

impl Number {
    pub fn real(self) -> f64 {
        match self {
            Self::Whole(value) => value as f64,
            Self::Real(value) => value,
        }
    }
}

type Layout<'a> = Rc<HashMap<&'a str, Field>>;

pub struct DataForge<'a> {
    data: &'a [u8],
    classes: Vec<Class<'a>>,
    /// Name, class and type of each field.
    properties: Vec<(&'a str, u32, u16, bool)>,
    arrays: [usize; 19],
    /// Where each class's instances start, and how many there are.
    instances: HashMap<u32, (usize, usize)>,
    records_at: usize,
    record_size: usize,
    record_count: usize,
    /// Between these places are the texts, then the names.
    texts: (usize, usize),
    names: (usize, usize),
    layouts: RefCell<HashMap<u32, Layout<'a>>>,
    by_guid: OnceCell<HashMap<&'a [u8], Instance>>,
}

fn broken<T>(found: Option<T>) -> Checked<T> {
    found.ok_or_else(|| "Broken game database.".into())
}

/// The text at `offset` in one of the text tables.
fn text_in(data: &[u8], (start, end): (usize, usize), offset: u32) -> Option<&[u8]> {
    let rest = data.get(start..end)?.get(offset as usize..)?;
    rest.get(..memchr::memchr(0, rest)?)
}

/// A GUID as the game's log writes it. DataForge stores each half of it byte-reversed.
fn guid_text(raw: &[u8]) -> Option<String> {
    let mut bytes: [u8; 16] = raw.try_into().ok()?;
    bytes[..8].reverse();
    bytes[8..].reverse();
    Some(uuid::Uuid::from_bytes(bytes).to_string())
}

impl<'a> DataForge<'a> {
    pub fn read(data: &'a [u8]) -> Checked<Self> {
        let version = broken(u32_at(data, 4))?;
        if version != VERSION {
            return Err(format!("Unknown game database version {version}."));
        }
        Self::header(data).unwrap_or_else(|| Err("Broken game database.".into()))
    }

    fn header(data: &'a [u8]) -> Option<Checked<Self>> {
        let number = |at: usize| u32_at(data, at).map(|value| value as usize);
        let (class_count, property_count, enum_count) = (number(16)?, number(20)?, number(24)?);
        let (mapping_count, record_count) = (number(28)?, number(32)?);
        let mut counts = [0; ARRAY_SIZES.len()];
        for (index, count) in counts.iter_mut().enumerate() {
            *count = number(36 + 4 * index)?;
        }
        let after = 36 + 4 * counts.len();
        let (text_length, name_length) = (number(after)?, number(after + 4)?);

        // The tables follow each other. The names come late: their offsets are kept until they are known.
        let classes_at = after + 8;
        let properties_at = classes_at + 16 * class_count;
        let mappings_at = properties_at + 12 * property_count + 8 * enum_count;
        let records_at = mappings_at + 8 * mapping_count;
        data.get(..records_at)?;
        let mut mappings = Vec::with_capacity(mapping_count);
        let mut instances_size = 0;
        for at in (mappings_at..records_at).step_by(8) {
            let (count, class) = (number(at)?, u32_at(data, at + 4)?);
            if class as usize >= class_count {
                return Some(Err("Broken game database: bad data mapping.".into()));
            }
            let size = number(classes_at + 16 * class as usize + 12)?;
            instances_size += size * count;
            mappings.push((count, class, size));
        }
        let arrays_size: usize = counts.iter().zip(ARRAY_SIZES).map(|(count, size)| count * size).sum();
        let rest = records_at + arrays_size + text_length + name_length + instances_size;
        // The record size that makes the file add up is right.
        let Some(record_size) = RECORD_SIZES.into_iter().find(|size| rest + size * record_count == data.len()) else {
            return Some(Err("The game database has an unknown layout.".into()));
        };
        let mut position = records_at + record_size * record_count;
        let arrays = std::array::from_fn(|index| {
            let start = position;
            position += ARRAY_SIZES[index] * counts[index];
            start
        });
        let texts = (position, position + text_length);
        let names = (texts.1, texts.1 + name_length);
        position = names.1;
        let mut instances = HashMap::new();
        for (count, class, size) in mappings {
            instances.entry(class).or_insert((position, count));
            position += size * count;
        }
        let name = |at: usize| str::from_utf8(text_in(data, names, u32_at(data, at)?)?).ok();
        let classes = (0..class_count).map(|index| {
            let at = classes_at + 16 * index;
            Some(Class {
                name: name(at)?,
                parent: u32_at(data, at + 4)?,
                fields: u16_at(data, at + 8)?.into(),
                first_field: u16_at(data, at + 10)?.into(),
                size: number(at + 12)?,
            })
        });
        let properties = (0..property_count).map(|index| {
            let at = properties_at + 12 * index;
            Some((name(at)?, u16_at(data, at + 4)?.into(), u16_at(data, at + 6)?, u16_at(data, at + 8)? != 0))
        });
        Some(Ok(Self {
            classes: classes.collect::<Option<_>>()?,
            properties: properties.collect::<Option<_>>()?,
            data,
            arrays,
            instances,
            records_at,
            record_size,
            record_count,
            texts,
            names,
            layouts: RefCell::default(),
            by_guid: OnceCell::new(),
        }))
    }

    pub fn class(&self, name: &str) -> Option<u32> {
        self.classes.iter().position(|class| class.name == name).map(|index| index as u32)
    }

    pub fn class_name(&self, class: u32) -> &'a str {
        self.classes.get(class as usize).map_or("", |class| class.name)
    }

    pub fn classes(&self) -> impl Iterator<Item = u32> + use<> {
        0..self.classes.len() as u32
    }

    pub fn instances(&self, class: u32) -> impl Iterator<Item = Instance> + use<> {
        let (start, count) = self.instances.get(&class).copied().unwrap_or_default();
        let size = self.classes.get(class as usize).map_or(0, |class| class.size);
        (0..count).map(move |number| Instance { class, at: start + number * size })
    }

    fn instance(&self, class: u32, number: u32) -> Option<Instance> {
        let (start, count) = *self.instances.get(&class)?;
        ((number as usize) < count).then(|| Instance { class, at: start + number as usize * self.classes[class as usize].size })
    }

    /// The fields of a class with their places, its parents' first.
    fn layout(&self, class: u32) -> Checked<Layout<'a>> {
        if let Some(layout) = self.layouts.borrow().get(&class) {
            return Ok(layout.clone());
        }
        let (mut chain, mut seen, mut current) = (Vec::new(), HashSet::new(), class);
        while current != NO_PARENT {
            let found = self.classes.get(current as usize).filter(|_| seen.insert(current));
            let found = found.ok_or("Broken game database: bad class parent.")?;
            chain.push(found);
            current = found.parent;
        }
        let mut fields = HashMap::new();
        let mut offset = 0;
        for class in chain.into_iter().rev() {
            for (name, class, kind, array) in broken(self.properties.get(class.first_field..class.first_field + class.fields))? {
                fields.entry(*name).or_insert(Field { kind: *kind, array: *array, class: *class, offset });
                offset += match *kind {
                    _ if *array => 8,
                    CLASS => broken(self.classes.get(*class as usize))?.size,
                    kind => size_of(kind).ok_or_else(|| format!("Unknown game database type {kind:#x}."))?,
                };
            }
        }
        let layout = Rc::new(fields);
        self.layouts.borrow_mut().insert(class, layout.clone());
        Ok(layout)
    }

    /// The single field with that name and its place in the file.
    fn field(&self, from: Instance, name: &str) -> Checked<Option<(Field, usize)>> {
        let field = self.layout(from.class)?.get(name).copied();
        Ok(field.map(|field| (field, from.at + field.offset)))
    }

    /// Whether a class has the single fields that make it a contract.
    pub fn is_contract(&self, class: u32) -> bool {
        // A class this reader cannot lay out is no contract.
        let Ok(layout) = self.layout(class) else { return false };
        let has = |name: &str, kind| layout.get(name).is_some_and(|field| field.kind == kind && !field.array);
        has("id", GUID) && has("paramOverrides", CLASS)
    }

    pub fn text(&self, from: Instance, name: &str) -> Checked<Option<String>> {
        match self.field(from, name)? {
            Some((Field { kind: STRING | LOCALE | ENUM, array: false, .. }, at)) => {
                let text = u32_at(self.data, at).and_then(|offset| text_in(self.data, self.texts, offset));
                let text = text.ok_or("Broken game database: bad text offset.")?;
                Ok(Some(String::from_utf8_lossy(text).into_owned()))
            }
            _ => Ok(None),
        }
    }

    pub fn guid(&self, from: Instance, name: &str) -> Checked<Option<String>> {
        match self.field(from, name)? {
            Some((Field { kind: GUID, array: false, .. }, at)) => broken(self.data.get(at..at + 16).and_then(guid_text)).map(Some),
            _ => Ok(None),
        }
    }

    pub fn number(&self, from: Instance, name: &str) -> Checked<Option<Number>> {
        let Some((Field { kind, array: false, .. }, at)) = self.field(from, name)? else { return Ok(None) };
        let Some(raw) = size_of(kind).and_then(|size| self.data.get(at..at + size)) else { return broken(None) };
        let mut bytes = [0; 8];
        bytes[..raw.len().min(8)].copy_from_slice(&raw[..raw.len().min(8)]);
        let whole = i64::from_le_bytes(bytes);
        Ok(Some(match kind {
            0x02 => Number::Whole((whole as i8).into()),
            0x03 => Number::Whole((whole as i16).into()),
            0x04 => Number::Whole((whole as i32).into()),
            0x05..=0x09 => Number::Whole(whole),
            SINGLE => Number::Real(f32::from_bits(whole as u32).into()),
            DOUBLE => Number::Real(f64::from_bits(whole as u64)),
            _ => return Ok(None),
        }))
    }

    pub fn flag(&self, from: Instance, name: &str) -> Checked<Option<bool>> {
        match self.field(from, name)? {
            Some((Field { kind: BOOLEAN, array: false, .. }, at)) => broken(self.data.get(at)).map(|flag| Some(*flag != 0)),
            _ => Ok(None),
        }
    }

    /// An inline class, the instance pointed to or the record named.
    pub fn one(&self, from: Instance, name: &str) -> Checked<Option<Instance>> {
        match self.field(from, name)? {
            Some((field, at)) if !field.array => self.target(field, at),
            _ => Ok(None),
        }
    }

    /// The same, for an array; empty pointers are left out.
    pub fn list(&self, from: Instance, name: &str) -> Checked<Vec<Instance>> {
        let Some((field, at)) = self.field(from, name)?.filter(|(field, _)| field.array) else { return Ok(Vec::new()) };
        let (count, first) = (broken(u32_at(self.data, at))?, broken(u32_at(self.data, at + 4))?);
        let array = match field.kind {
            CLASS => {
                let instance = |n| self.instance(field.class, first.checked_add(n)?);
                return (0..count).map(|n| broken(instance(n))).collect();
            }
            STRONG => STRONG_ARRAY,
            REFERENCE => REFERENCE_ARRAY,
            _ => return Ok(Vec::new()),
        };
        let place = |n: u32| self.arrays[array] + (first as usize + n as usize) * ARRAY_SIZES[array];
        (0..count).filter_map(|n| self.target(field, place(n)).transpose()).collect()
    }

    fn target(&self, field: Field, at: usize) -> Checked<Option<Instance>> {
        Ok(match field.kind {
            CLASS => Some(Instance { class: field.class, at }),
            STRONG => self.instance(broken(u32_at(self.data, at))?, broken(u32_at(self.data, at + 4))?),
            // The GUID comes after 4 bytes of instance number.
            REFERENCE => self.record(broken(self.data.get(at + 4..at + 20))?),
            _ => None,
        })
    }

    /// The name, the stored GUID and the instance of every usable record.
    fn rows(&self) -> impl Iterator<Item = (u32, &'a [u8], Instance)> {
        let class_at = if self.record_size == 36 { 12 } else { 8 };
        (0..self.record_count).filter_map(move |number| {
            let at = self.records_at + number * self.record_size;
            let number = u16_at(self.data, at + self.record_size - 4)?;
            let instance = self.instance(u32_at(self.data, at + class_at)?, number.into())?;
            Some((u32_at(self.data, at)?, self.data.get(at + class_at + 4..at + class_at + 20)?, instance))
        })
    }

    /// Every record, by name: ("EntityClassDefinition.KLWE_LaserRepeater_S3", its instance).
    pub fn records(&self) -> impl Iterator<Item = (&'a str, Instance)> {
        self.rows().filter_map(|(name, _, instance)| Some((str::from_utf8(text_in(self.data, self.names, name)?).ok()?, instance)))
    }

    /// The records of a class, by GUID as the game's log writes it.
    pub fn records_of(&self, class: &str) -> impl Iterator<Item = (String, Instance)> {
        let class = self.class(class);
        self.rows().filter(move |(_, _, instance)| Some(instance.class) == class).filter_map(|(_, guid, instance)| Some((guid_text(guid)?, instance)))
    }

    fn record(&self, guid: &[u8]) -> Option<Instance> {
        let by_guid = self.by_guid.get_or_init(|| self.rows().map(|(_, guid, instance)| (guid, instance)).collect());
        by_guid.get(guid).copied()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn broken_databases_are_refused_without_a_crash() {
        let version = |version: u32, rest: usize| [&[0; 4][..], &version.to_le_bytes(), &vec![0xff; rest]].concat();
        for data in [vec![], vec![0; 8], version(8, 0), version(8, 12), version(8, 400)] {
            assert!(DataForge::read(&data).is_err(), "{data:?}");
        }
        assert_eq!(DataForge::read(&version(9, 200)).err().unwrap(), "Unknown game database version 9.");
    }
}
