//! Cockpit panels: the checks every panel, template and HUD goes through before it is saved or used.
//!
//! The Python app's rules, message for message (`tests/data/controls.json` holds its answers). A check
//! returns a clean copy: unknown settings are dropped, missing ones get their default.

use serde_json::{Map, Value, json};

type Checked<T = Value> = Result<T, String>;

const MAX_PANELS: usize = 24;
const MAX_BUTTONS: usize = 48;
const MAX_TEXT: usize = 40;
const DEFAULT_HOLD_MS: i64 = 500;
pub const MIN_HOLD_MS: i64 = 50;
pub const MAX_HOLD_MS: i64 = 3000;
/// How long a plain tap keeps the key down.
pub const TAP_MS: i64 = 80;
/// Between the two taps of a double tap.
pub const DOUBLE_TAP_GAP_MS: i64 = 80;
const MAX_STEPS: usize = 10;
const MAX_STEP_DELAY_MS: i64 = 5000;
const MAX_SEQUENCE_MS: i64 = 10_000;
/// Extra keys of one widget, one per zone a face can press ("main" is the widget's own key).
const MAX_ACTIONS: usize = 12;
const WIDGET_TYPES: [&str; 6] = ["button", "toggle", "guarded", "display", "card", "decor"];
/// Dashboard cards a "card" widget can draw (web/src/cards.ts).
const CARDS: [&str; 22] = [
    "ship-systems", "gear-vtol", "flight", "ship", "shields", "fuel", "power", "weapons", "vitals", "environment",
    "flight-settings", "events", "missions", "foot-status", "ship-shields", "map",
    "map-near", "hud-shields", "hud-weapons", "hud-vitals", "hud-quantum", "hud-mission",
];
/// A "button" drawn as another control; all but "hold-ring" have no key of their own, only zones.
const CONTROL_KINDS: [&str; 5] = ["hold-ring", "rocker", "rotary", "selector", "keypad"];
const ZONE_ONLY_CONTROLS: [&str; 4] = ["rocker", "rotary", "selector", "keypad"];
/// The types that can be drawn as a tile: what presses, and a dashboard card (its name in a strip).
const TILE_TYPES: [&str; 4] = ["button", "toggle", "guarded", "card"];
const DECOR_KINDS: [&str; 6] = ["frame", "divider", "text", "stripe", "plate", "image"];
const DISPLAY_STYLES: [&str; 5] = ["number", "bar", "gauge", "lamp", "strip"];
const MAX_UNIT: usize = 8;
const MAX_THRESHOLDS: usize = 6;
const MAX_THRESHOLD_LABEL: usize = 12;
const MIN_SEGMENTS: i64 = 3;
const MAX_SEGMENTS: i64 = 20;
/// How fine a page's grid is: columns and rows.
const GRIDS: [(&str, i64, i64); 3] = [("8x5", 8, 5), ("16x10", 16, 10), ("48x27", 48, 27)];
const DEFAULT_GRID: &str = "8x5";
const MAX_PAGES: i64 = 6;
const THEMES: [&str; 8] = ["standard", "industrial", "luxury", "military", "holo", "clear", "starfighter", "fast-jet"];
pub const DEFAULT_THEME: &str = "standard";
/// When the cockpit turns to a page by itself. Must match PANEL_SHOW in cockpit.ts.
const PANEL_SHOW: [&str; 5] = ["foot", "ship", "turret", "nav", "scm"];
const TEXT_SIZES: [&str; 4] = ["small", "normal", "large", "huge"];
const SHAPES: [&str; 3] = ["rounded", "square", "round"];
pub const LOOK_STATES: [&str; 2] = ["idle", "active"];
const PATTERNS: [&str; 7] = ["none", "brushed", "dots", "scanlines", "carbon", "stripes", "grid"];
const FONTS: [&str; 5] = ["sans", "condensed", "light", "mono", "serif"];
const ALIGNS: [&str; 3] = ["left", "center", "right"];
const MAX_BORDER_WIDTH: i64 = 8;
const MAX_CORNERS: i64 = 999;
const MAX_GLOW: i64 = 24;

/// KeyboardEvent.code → set-1 scan code and whether it is an "extended" key.
pub const SCAN_CODES: &[(&str, u16, bool)] = &[
    ("Escape", 0x01, false), ("Digit1", 0x02, false), ("Digit2", 0x03, false), ("Digit3", 0x04, false),
    ("Digit4", 0x05, false), ("Digit5", 0x06, false), ("Digit6", 0x07, false), ("Digit7", 0x08, false),
    ("Digit8", 0x09, false), ("Digit9", 0x0A, false), ("Digit0", 0x0B, false), ("Minus", 0x0C, false),
    ("Equal", 0x0D, false), ("Backspace", 0x0E, false), ("Tab", 0x0F, false), ("KeyQ", 0x10, false),
    ("KeyW", 0x11, false), ("KeyE", 0x12, false), ("KeyR", 0x13, false), ("KeyT", 0x14, false),
    ("KeyY", 0x15, false), ("KeyU", 0x16, false), ("KeyI", 0x17, false), ("KeyO", 0x18, false),
    ("KeyP", 0x19, false), ("BracketLeft", 0x1A, false), ("BracketRight", 0x1B, false), ("Enter", 0x1C, false),
    ("KeyA", 0x1E, false), ("KeyS", 0x1F, false), ("KeyD", 0x20, false), ("KeyF", 0x21, false),
    ("KeyG", 0x22, false), ("KeyH", 0x23, false), ("KeyJ", 0x24, false), ("KeyK", 0x25, false),
    ("KeyL", 0x26, false), ("Semicolon", 0x27, false), ("Quote", 0x28, false), ("Backquote", 0x29, false),
    ("Backslash", 0x2B, false), ("KeyZ", 0x2C, false), ("KeyX", 0x2D, false), ("KeyC", 0x2E, false),
    ("KeyV", 0x2F, false), ("KeyB", 0x30, false), ("KeyN", 0x31, false), ("KeyM", 0x32, false),
    ("Comma", 0x33, false), ("Period", 0x34, false), ("Slash", 0x35, false), ("IntlBackslash", 0x56, false),
    ("NumpadMultiply", 0x37, false), ("Space", 0x39, false), ("CapsLock", 0x3A, false), ("F1", 0x3B, false),
    ("F2", 0x3C, false), ("F3", 0x3D, false), ("F4", 0x3E, false), ("F5", 0x3F, false),
    ("F6", 0x40, false), ("F7", 0x41, false), ("F8", 0x42, false), ("F9", 0x43, false),
    ("F10", 0x44, false), ("F11", 0x57, false), ("F12", 0x58, false), ("ScrollLock", 0x46, false),
    ("Numpad7", 0x47, false), ("Numpad8", 0x48, false), ("Numpad9", 0x49, false), ("NumpadSubtract", 0x4A, false),
    ("Numpad4", 0x4B, false), ("Numpad5", 0x4C, false), ("Numpad6", 0x4D, false), ("NumpadAdd", 0x4E, false),
    ("Numpad1", 0x4F, false), ("Numpad2", 0x50, false), ("Numpad3", 0x51, false), ("Numpad0", 0x52, false),
    ("NumpadDecimal", 0x53, false), ("NumpadEnter", 0x1C, true), ("NumpadDivide", 0x35, true), ("Home", 0x47, true),
    ("ArrowUp", 0x48, true), ("PageUp", 0x49, true), ("ArrowLeft", 0x4B, true), ("ArrowRight", 0x4D, true),
    ("End", 0x4F, true), ("ArrowDown", 0x50, true), ("PageDown", 0x51, true), ("Insert", 0x52, true),
    ("Delete", 0x53, true),
];

// --- small readers ------------------------------------------------------------------------------------

/// A setting, or its default when it is missing (an explicit null is not missing).
fn or<'a>(data: &'a Value, key: &str, default: &'a Value) -> &'a Value {
    data.get(key).unwrap_or(default)
}

/// One of the listed words.
fn word(value: &Value, choices: &[&str], problem: &str) -> Checked<String> {
    value.as_str().filter(|text| choices.contains(text)).map(str::to_owned).ok_or_else(|| problem.into())
}

fn word_or(data: &Value, key: &str, default: &str, choices: &[&str], problem: &str) -> Checked<String> {
    data.get(key).map_or_else(|| Ok(default.to_owned()), |value| word(value, choices, problem))
}

fn text(value: &Value, what: &str, allow_empty: bool) -> Checked<String> {
    let cleaned = value.as_str().ok_or_else(|| format!("{what} must be text."))?.trim();
    if cleaned.is_empty() && !allow_empty {
        return Err(format!("{what} cannot be empty."));
    }
    if cleaned.chars().count() > MAX_TEXT {
        return Err(format!("{what} is longer than {MAX_TEXT} characters."));
    }
    Ok(cleaned.to_owned())
}

fn flag_or(data: &Value, key: &str, problem: &str) -> Checked<bool> {
    data.get(key).map_or(Ok(false), |value| value.as_bool().ok_or_else(|| problem.into()))
}

fn plain(text: &str, length: usize, extra: &str) -> bool {
    (1..=length).contains(&text.len()) && text.chars().all(|letter| letter.is_ascii_alphanumeric() || extra.contains(letter))
}

pub fn valid_id(id: &str) -> bool {
    plain(id, 40, "_-")
}

fn identifier(value: &Value, what: &str) -> Checked<String> {
    value.as_str().filter(|id| valid_id(id)).map(str::to_owned).ok_or_else(|| format!("{what} identifier is invalid."))
}

fn is_color(value: &Value) -> bool {
    let hex = value.as_str().and_then(|text| text.strip_prefix('#'));
    hex.is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

fn color(value: &Value, what: &str) -> Checked {
    match value {
        Value::Null => Ok(Value::Null),
        Value::String(text) if is_color(value) => Ok(text.to_lowercase().into()),
        _ => Err(format!("{what} must be a colour like #d3b77f.")),
    }
}

fn choice(value: &Value, choices: &[&str], what: &str) -> Checked {
    if value.is_null() {
        return Ok(Value::Null);
    }
    word(value, choices, &format!("{what} is not supported.")).map(Value::from)
}

fn amount(value: &Value, maximum: i64, what: &str) -> Checked {
    match value.as_i64() {
        Some(number) if (0..=maximum).contains(&number) => Ok(number.into()),
        None if value.is_null() => Ok(Value::Null),
        _ => Err(format!("{what} must be a whole number from 0 to {maximum}.")),
    }
}

/// A picture the player added, named after its content: it can never point outside its folder.
pub fn valid_image(name: &str) -> bool {
    name.split_once('.').is_some_and(|(hash, kind)| {
        hash.len() == 32
            && hash.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
            && matches!(kind, "png" | "jpg" | "webp")
    })
}

// --- keys -----------------------------------------------------------------------------------------------

pub fn scan_code(code: &str) -> Option<(u16, bool)> {
    let found = SCAN_CODES.iter().find(|(name, ..)| *name == code)?;
    Some((found.1, found.2))
}

pub fn validate_key(key: &Value) -> Checked {
    if key.is_null() {
        return Ok(Value::Null);
    }
    if !key.is_object() {
        return Err("Button key is invalid.".into());
    }
    let code = key["code"].as_str().filter(|code| scan_code(code).is_some()).ok_or("Button key is not supported.")?;
    let mut cleaned = json!({"code": code});
    for name in ["ctrl", "shift", "alt"] {
        cleaned[name] = flag_or(key, name, "Key modifiers must be true or false.")?.into();
    }
    // The right-hand modifier, kept only when set, and with the modifier itself.
    for (name, side) in [("ctrl", "rightCtrl"), ("shift", "rightShift"), ("alt", "rightAlt")] {
        if flag_or(key, side, "Key modifiers must be true or false.")? && cleaned[name] == true {
            cleaned[side] = true.into();
        }
    }
    // The game waits for two quick taps of this key: kept only when set.
    if flag_or(key, "doubleTap", "Double tap must be true or false.")? {
        cleaned["doubleTap"] = true.into();
    }
    cleaned["label"] = text(or(key, "label", &code.into()), "Key label", false)?.into();
    Ok(cleaned)
}

fn hold(data: &Value) -> Checked<i64> {
    let held = or(data, "holdMs", &DEFAULT_HOLD_MS.into()).as_i64().filter(|ms| (MIN_HOLD_MS..=MAX_HOLD_MS).contains(ms));
    held.ok_or_else(|| format!("Hold time must be between {MIN_HOLD_MS} and {MAX_HOLD_MS} ms."))
}

/// Action names as the game gives them: v_ifcs_gsafe_on, toggleEquipHelmet.
pub fn valid_action(name: &str) -> bool {
    plain(name, 96, "_") && name.starts_with(|first: char| first.is_ascii_alphabetic())
}

/// The name of an in-game action (Star Citizen 5.0), or null.
fn game_action(value: &Value, what: &str) -> Checked {
    match value {
        Value::Null => Ok(Value::Null),
        Value::String(name) if valid_action(name) => Ok(value.clone()),
        _ => Err(format!("{what}: the game action is invalid.")),
    }
}

fn validate_step(step: &Value, number: usize) -> Checked {
    if !step.is_object() {
        return Err(format!("Step {number} is invalid."));
    }
    let key = validate_key(&step["key"])?;
    if key.is_null() {
        return Err(format!("Step {number} has no key."));
    }
    let press = word_or(step, "press", "tap", &["tap", "hold"], &format!("Step {number}: press must be 'tap' or 'hold'."))?;
    let delay = or(step, "delayMs", &0.into()).as_i64().filter(|ms| (0..=MAX_STEP_DELAY_MS).contains(ms));
    let delay = delay.ok_or_else(|| format!("Step {number}: the wait must be between 0 and {MAX_STEP_DELAY_MS} ms."))?;
    Ok(json!({"key": key, "press": press, "holdMs": hold(step)?, "delayMs": delay}))
}

fn validate_steps(steps: &Value) -> Checked {
    let steps = steps.as_array().filter(|steps| !steps.is_empty()).ok_or("A sequence needs at least one step.")?;
    if steps.len() > MAX_STEPS {
        return Err(format!("A sequence can have at most {MAX_STEPS} steps."));
    }
    let cleaned: Vec<Value> = steps.iter().zip(1..).map(|(step, number)| validate_step(step, number)).collect::<Checked<_>>()?;
    // Keys held and waits included; nothing waits after the last step.
    let held = |step: &Value| match () {
        _ if step["press"] == "hold" => step["holdMs"].as_i64().unwrap_or(0),
        _ if step["key"]["doubleTap"] == true => 2 * TAP_MS + DOUBLE_TAP_GAP_MS,
        _ => TAP_MS,
    };
    let waits = cleaned[..cleaned.len() - 1].iter().map(|step| step["delayMs"].as_i64().unwrap_or(0));
    if cleaned.iter().map(held).sum::<i64>() + waits.sum::<i64>() > MAX_SEQUENCE_MS {
        return Err(format!("A sequence can last at most {} seconds.", MAX_SEQUENCE_MS / 1000));
    }
    Ok(cleaned.into())
}

fn validate_action(action: &Value, number: usize) -> Checked {
    if !action.is_object() {
        return Err(format!("Zone {number} is invalid."));
    }
    let valid = |id: &&str| plain(id, 24, "-") && !id.bytes().any(|byte| byte.is_ascii_uppercase()) && *id != "main";
    let id = action["id"].as_str().filter(valid).ok_or_else(|| format!("Zone {number} has an invalid identifier."))?;
    let press = word_or(action, "press", "tap", &["tap", "hold"], &format!("Zone {number}: press must be 'tap' or 'hold'."))?;
    Ok(json!({
        "id": id,
        "label": text(or(action, "label", &"".into()), &format!("Zone {number} name"), true)?,
        "key": validate_key(&action["key"])?,
        "press": press,
        "holdMs": hold(action)?,
        "gameAction": game_action(&action["gameAction"], &format!("Zone {number}"))?,
    }))
}

fn validate_actions(actions: &Value) -> Checked<Vec<Value>> {
    if actions.is_null() {
        return Ok(Vec::new());
    }
    let actions = actions.as_array().ok_or("Widget zones are invalid.")?;
    if actions.len() > MAX_ACTIONS {
        return Err(format!("A widget can have at most {MAX_ACTIONS} zones."));
    }
    let cleaned: Vec<Value> = actions.iter().zip(1..).map(|(action, number)| validate_action(action, number)).collect::<Checked<_>>()?;
    if cleaned.iter().enumerate().any(|(index, action)| cleaned[..index].iter().any(|other| other["id"] == action["id"])) {
        return Err("Two zones of a widget share the same identifier.".into());
    }
    Ok(cleaned)
}

// --- what a widget shows ----------------------------------------------------------------------------------

fn validate_state(state: &Value) -> Checked {
    if state.is_null() {
        return Ok(json!({"field": null, "activeValue": null}));
    }
    if !state.is_object() {
        return Err("Button state source is invalid.".into());
    }
    let (field, active) = (&state["field"], &state["activeValue"]);
    if !field.is_null() && !field.as_str().is_some_and(|field| plain(field, 160, "_.")) {
        return Err("Button state field is invalid.".into());
    }
    if !active.is_null() && !active.as_str().is_some_and(|value| plain(value, 80, "_.-")) {
        return Err("Button state value is invalid.".into());
    }
    Ok(json!({"field": field, "activeValue": if field.is_null() { &Value::Null } else { active }}))
}

fn number(value: &Value, what: &str) -> Checked {
    match value.as_f64() {
        Some(found) if found.abs() <= 1e9 => Ok(value.clone()),
        None if value.is_null() => Ok(Value::Null),
        _ => Err(format!("{what} must be a number.")),
    }
}

fn validate_display(display: &Value) -> Checked {
    let empty = json!({});
    let display = if display.is_null() { &empty } else { display };
    if !display.is_object() {
        return Err("Display settings are invalid.".into());
    }
    let style = word_or(display, "style", "number", &DISPLAY_STYLES, "Display style is not supported.")?;
    let minimum = number(&display["min"], "Display minimum")?;
    let maximum = number(&display["max"], "Display maximum")?;
    if minimum.as_f64().zip(maximum.as_f64()).is_some_and(|(minimum, maximum)| minimum >= maximum) {
        return Err("Display maximum must be above its minimum.".into());
    }
    let unit = or(display, "unit", &"".into()).as_str().map(|unit| unit.trim().to_owned());
    let unit = unit.filter(|unit| unit.chars().count() <= MAX_UNIT);
    let unit = unit.ok_or_else(|| format!("Display unit must be text of at most {MAX_UNIT} characters."))?;
    let status = flag_or(display, "status", "Display status must be true or false.")?;
    let segments = &display["segments"];
    if !segments.is_null() && !segments.as_i64().is_some_and(|count| (MIN_SEGMENTS..=MAX_SEGMENTS).contains(&count)) {
        return Err(format!("A bar has between {MIN_SEGMENTS} and {MAX_SEGMENTS} segments."));
    }
    Ok(json!({
        "min": minimum,
        "max": maximum,
        "unit": unit,
        "thresholds": validate_thresholds(&display["thresholds"])?,
        // Only a number shows a status, and only a bar has segments.
        "status": status && style == "number",
        "segments": if style == "bar" { segments } else { &Value::Null },
        "style": style,
    }))
}

fn validate_thresholds(thresholds: &Value) -> Checked<Vec<Value>> {
    if thresholds.is_null() {
        return Ok(Vec::new());
    }
    let thresholds = thresholds.as_array().ok_or("Display thresholds are invalid.")?;
    if thresholds.len() > MAX_THRESHOLDS {
        return Err(format!("A display has at most {MAX_THRESHOLDS} thresholds."));
    }
    let mut cleaned: Vec<Value> = Vec::new();
    for (threshold, place) in thresholds.iter().zip(1..) {
        if !threshold.is_object() {
            return Err(format!("Threshold {place} is invalid."));
        }
        let from = number(&threshold["from"], &format!("Threshold {place}"))?;
        if from.is_null() {
            return Err(format!("Threshold {place} needs a value."));
        }
        if !is_color(&threshold["color"]) {
            return Err(format!("Threshold {place} needs a colour like #ff6b4a."));
        }
        let label = or(threshold, "label", &"".into()).as_str().map(|label| label.trim().to_owned());
        let label = label.filter(|label| label.chars().count() <= MAX_THRESHOLD_LABEL);
        let label = label.ok_or_else(|| format!("Threshold {place}: the name is at most {MAX_THRESHOLD_LABEL} characters."))?;
        let blink = flag_or(threshold, "blink", &format!("Threshold {place}: blink must be true or false."))?;
        if cleaned.iter().any(|other| other["from"].as_f64() == from.as_f64()) {
            return Err("Two thresholds start at the same value.".into());
        }
        cleaned.push(json!({"from": from, "color": threshold["color"], "label": label, "blink": blink}));
    }
    Ok(cleaned)
}

// --- where it is ------------------------------------------------------------------------------------------

#[derive(Clone, Copy)]
struct Place {
    page: i64,
    x: i64,
    y: i64,
    w: i64,
    h: i64,
}

/// Shape of a position; whether it fits depends on the panel's grid (check_places).
fn validate_place(pos: &Value) -> Checked<Option<Place>> {
    if pos.is_null() {
        return Ok(None);
    }
    if !pos.is_object() {
        return Err("Widget position is invalid.".into());
    }
    let whole = |value: &Value| value.as_i64().ok_or("Widget position and size must be whole numbers.");
    let place = Place {
        page: whole(or(pos, "page", &0.into()))?,
        x: whole(&pos["x"])?,
        y: whole(&pos["y"])?,
        w: whole(&pos["w"])?,
        h: whole(&pos["h"])?,
    };
    if !(0..MAX_PAGES).contains(&place.page) {
        return Err(format!("A panel has at most {MAX_PAGES} pages."));
    }
    Ok(Some(place))
}

impl Place {
    fn json(self) -> Value {
        json!({"page": self.page, "x": self.x, "y": self.y, "w": self.w, "h": self.h})
    }

    fn fits(self, columns: i64, rows: i64) -> bool {
        let inside = |start: i64, size: i64, room: i64| (0..room).contains(&start) && (1..=room - start).contains(&size);
        inside(self.x, self.w, columns) && inside(self.y, self.h, rows)
    }

    fn overlaps(self, other: Self) -> bool {
        self.page == other.page
            && self.x < other.x + other.w
            && other.x < self.x + self.w
            && self.y < other.y + other.h
            && other.y < self.y + self.h
    }
}

fn check_places(buttons: &[Value], (columns, rows): (i64, i64)) -> Checked<()> {
    let mut placed: Vec<Place> = Vec::new();
    for button in buttons {
        let Some(place) = validate_place(&button["pos"])? else { continue };
        if !place.fits(columns, rows) {
            return Err("Widget is outside its page.".into());
        }
        // Decorations sit on their own layer, under the widgets: only widgets may not overlap.
        if button["type"] == "decor" {
            continue;
        }
        if placed.iter().any(|other| place.overlaps(*other)) {
            return Err("Two widgets overlap on the same page.".into());
        }
        placed.push(place);
    }
    Ok(())
}

// --- how it looks -----------------------------------------------------------------------------------------

fn validate_style(style: &Value) -> Checked {
    if !style.is_null() && !style.is_object() {
        return Err("Widget style is invalid.".into());
    }
    let size = word_or(style, "textSize", "normal", &TEXT_SIZES, "Text size is not supported.")?;
    let shape = word_or(style, "shape", "rounded", &SHAPES, "Widget shape is not supported.")?;
    Ok(json!({
        "accent": color(&style["accent"], "Accent colour")?,
        "backlight": color(&style["backlight"], "Backlight colour")?,
        "textSize": size,
        "shape": shape,
    }))
}

fn section<'a>(value: &'a Value, what: &str) -> Checked<&'a Value> {
    if value.is_null() || value.is_object() { Ok(value) } else { Err(format!("{what} settings are invalid.")) }
}

fn validate_look_state(state: &Value) -> Checked {
    let state = section(state, "Widget look")?;
    let background = section(&state["background"], "Background")?;
    let border = section(&state["border"], "Border")?;
    let words = section(&state["text"], "Text")?;
    let image = &background["image"];
    if !image.is_null() && !image.as_str().is_some_and(valid_image) {
        return Err("Background picture is invalid.".into());
    }
    // None shows the widget's name; "" shows no text.
    let content = |content: &Value| if content.is_null() { Ok(Value::Null) } else { text(content, "Widget text", true).map(Value::from) };
    Ok(json!({
        "background": {
            "color": color(&background["color"], "Background colour")?,
            "opacity": amount(&background["opacity"], 100, "Background opacity")?,
            "pattern": choice(&background["pattern"], &PATTERNS, "Background pattern")?,
            "image": image,
        },
        "border": {
            "color": color(&border["color"], "Border colour")?,
            "width": amount(&border["width"], MAX_BORDER_WIDTH, "Border width")?,
            "corners": amount(&border["corners"], MAX_CORNERS, "Corner size")?,
            "glow": amount(&border["glow"], MAX_GLOW, "Border glow")?,
        },
        "text": {
            "content": content(&words["content"])?,
            "font": choice(&words["font"], &FONTS, "Font")?,
            "size": choice(&words["size"], &TEXT_SIZES, "Text size")?,
            "align": choice(&words["align"], &ALIGNS, "Text alignment")?,
            "color": color(&words["color"], "Text colour")?,
            "glow": amount(&words["glow"], MAX_GLOW, "Text glow")?,
        },
    }))
}

fn all_inherited(value: &Value) -> bool {
    value.as_object().map_or(value.is_null(), |items| items.values().all(all_inherited))
}

/// A widget's own look, or null when it only follows its style and the panel's theme.
fn validate_look(look: &Value) -> Checked {
    if look.is_null() {
        return Ok(Value::Null);
    }
    if !look.is_object() {
        return Err("Widget look is invalid.".into());
    }
    let mut cleaned = Map::new();
    for state in LOOK_STATES {
        cleaned.insert(state.into(), validate_look_state(&look[state])?);
    }
    let cleaned = Value::Object(cleaned);
    Ok(if all_inherited(&cleaned) { Value::Null } else { cleaned })
}

// --- widgets and panels -------------------------------------------------------------------------------------

/// A button drawn as a tile (since 2.1): an icon, and a second reading beside its state. The icon's name is not
/// checked against a list, so a newer version's panel still opens here, without that drawing.
fn validate_tile(tile: &Value) -> Checked {
    if !tile.is_object() {
        return Err("Button tile is invalid.".into());
    }
    let (icon, detail) = (&tile["icon"], &tile["detail"]);
    if !icon.is_null() && !icon.as_str().is_some_and(|icon| plain(icon, 24, "-")) {
        return Err("Button icon is invalid.".into());
    }
    if !detail.is_null() && !detail.as_str().is_some_and(|field| plain(field, 160, "_.")) {
        return Err("Button reading is invalid.".into());
    }
    Ok(json!({"icon": icon, "detail": detail}))
}

pub fn validate_button(button: &Value) -> Checked {
    validate_widget(button, &[])
}

/// The same, with cards of its own beside those of the cockpit.
fn validate_widget(button: &Value, more_cards: &[&str]) -> Checked {
    if !button.is_object() {
        return Err("Panel contains an invalid button.".into());
    }
    let kind = word_or(button, "type", "button", &WIDGET_TYPES, "Widget type is not supported.")?;
    let problem = "Button press must be 'tap', 'hold' or 'sequence'.";
    let press = word_or(button, "press", "tap", &["tap", "hold", "sequence"], problem)?;
    let key = validate_key(&button["key"])?;
    // A sequence presses its own steps' keys.
    let sends = if press == "sequence" { Value::Null } else { game_action(&button["gameAction"], "Button")? };
    let state = validate_state(&button["state"])?;
    let actions = validate_actions(&button["actions"])?;
    let presses = !key.is_null() || !sends.is_null() || press != "tap";
    if kind == "display" {
        if presses || !actions.is_empty() {
            return Err("A display cannot press a key.".into());
        }
        if state["field"].is_null() {
            return Err("A display needs a telemetry value to show.".into());
        }
    }
    let mut card = Value::Null;
    if kind == "card" {
        let problem = "Dashboard card is not supported.";
        card = word(&button["card"], more_cards, problem).or_else(|_| word(&button["card"], &CARDS, problem))?.into();
        if presses {
            return Err("A dashboard card has no key of its own: its zones have keys.".into());
        }
    }
    let mut decor = Value::Null;
    if kind == "decor" {
        decor = word(&button["decor"], &DECOR_KINDS, "Decoration is not supported.")?.into();
        if presses || !actions.is_empty() || !state["field"].is_null() {
            return Err("A decoration cannot press a key or show a value.".into());
        }
    }
    let mut control = Value::Null;
    if kind == "button" && !button["control"].is_null() {
        let name = word(&button["control"], &CONTROL_KINDS, "Control is not supported.")?;
        if ZONE_ONLY_CONTROLS.contains(&name.as_str()) && presses {
            return Err("This control has no key of its own: its zones have keys.".into());
        }
        control = name.into();
    }
    let tile = &button["tile"];
    let tile = if tile.is_null() || !TILE_TYPES.contains(&kind.as_str()) { None } else { Some(validate_tile(tile)?) };
    let mut cleaned = json!({
        "id": identifier(&button["id"], "Button")?,
        // A divider, a stripe or a plate may have no text.
        "label": text(&button["label"], "Button name", kind == "decor")?,
        "key": key,
        "holdMs": hold(button)?,
        "gameAction": sends,
        "steps": if press == "sequence" { validate_steps(&button["steps"])? } else { json!([]) },
        "state": state,
        "display": validate_display(&button["display"])?,
        "pos": validate_place(&button["pos"])?.map(Place::json),
        "style": validate_style(&button["style"])?,
        "look": validate_look(&button["look"])?,
        "actions": actions,
        "card": card,
        "decor": decor,
        "control": control,
        // Editor layers: a hidden widget is drawn only while editing; a locked one cannot be moved.
        "hidden": flag_or(button, "hidden", "Hidden must be true or false.")?,
        "locked": flag_or(button, "locked", "Locked must be true or false.")?,
        "type": kind,
        "press": press,
    });
    // Written only when there is one: the classic look is a widget without it, as the Python app saves them.
    if let Some(tile) = tile {
        cleaned["tile"] = tile;
    }
    Ok(cleaned)
}

/// A panel's SHOW WHEN rules, one per page, without the empty ones at the end.
fn page_show(panel: &Value) -> Checked<Vec<Value>> {
    // A test build kept one rule for the whole panel: it becomes its first page's.
    let single: Vec<Value> = Some(&panel["show"]).filter(|rule| !rule.is_null()).cloned().into_iter().collect();
    let rules = if panel["pageShow"].is_null() { Some(single) } else { panel["pageShow"].as_array().cloned() };
    let mut rules = rules.filter(|rules| rules.len() as i64 <= MAX_PAGES).ok_or("Panel page rules are invalid.")?;
    if !rules.iter().all(|rule| rule.is_null() || rule.as_str().is_some_and(|rule| PANEL_SHOW.contains(&rule))) {
        return Err("Panel show rule is not supported.".into());
    }
    while rules.last().is_some_and(Value::is_null) {
        rules.pop();
    }
    Ok(rules)
}

/// A clean copy of a whole cockpit.
pub fn validate_controls(data: &Value) -> Checked {
    validate_with(data, &[])
}

/// The same, for panels that may hold more than the cockpit's cards: a dashboard's instruments (`dashboards.rs`).
pub fn validate_with(data: &Value, more_cards: &[&str]) -> Checked {
    let panels = data["panels"].as_array().ok_or("Cockpit configuration is invalid.")?;
    if panels.len() > MAX_PANELS {
        return Err(format!("At most {MAX_PANELS} panels are allowed."));
    }
    let (mut panel_ids, mut button_ids) = (Vec::new(), std::collections::HashSet::new());
    let mut cleaned = Vec::new();
    for panel in panels {
        let raw = panel["buttons"].as_array().ok_or("Cockpit configuration contains an invalid panel.")?;
        let id = identifier(&panel["id"], "Panel")?;
        if panel_ids.contains(&id) {
            return Err("Two panels share the same identifier.".into());
        }
        panel_ids.push(id.clone());
        if raw.len() > MAX_BUTTONS {
            return Err(format!("A panel can hold at most {MAX_BUTTONS} buttons."));
        }
        let grid = or(panel, "grid", &DEFAULT_GRID.into()).as_str().and_then(|name| GRIDS.iter().find(|grid| grid.0 == name));
        let (grid, columns, rows) = *grid.ok_or("Panel grid is not supported.")?;
        let theme = word_or(panel, "theme", DEFAULT_THEME, &THEMES, "Panel theme is not supported.")?;
        let rules = page_show(panel)?;
        let mut buttons = Vec::new();
        for button in raw {
            let button = validate_widget(button, more_cards)?;
            if !button_ids.insert(button["id"].as_str().unwrap_or_default().to_owned()) {
                return Err("Two buttons share the same identifier.".into());
            }
            buttons.push(button);
        }
        check_places(&buttons, (columns, rows))?;
        let title = text(&panel["title"], "Panel name", false)?;
        cleaned.push(json!({"id": id, "title": title, "grid": grid, "theme": theme, "pageShow": rules, "buttons": buttons}));
    }
    Ok(json!({"version": 1, "panels": cleaned}))
}

/// The cockpit of a player who never saved one: the ready-made COMPLETE panel, with the game's default keys. The file is
/// written from `web/src/presets.ts` by `web/test/presets.test.mjs`, which also checks that it is up to date.
pub fn default_controls() -> Value {
    let panel: Value = serde_json::from_str(include_str!("default-cockpit.json")).expect("the default is JSON");
    validate_controls(&json!({"panels": [panel]})).expect("the default is valid")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_cockpit_is_the_complete_panel_as_it_is() {
        let file: Value = serde_json::from_str(include_str!("default-cockpit.json")).unwrap();
        let panel = &default_controls()["panels"][0];
        assert_eq!(panel["title"], "COMPLETE");
        // The check drops nothing of what the web side wrote.
        assert_eq!((&panel["grid"], &panel["theme"]), (&file["grid"], &file["theme"]));
        let (kept, written) = (panel["buttons"].as_array().unwrap(), file["buttons"].as_array().unwrap());
        assert_eq!(kept.len(), written.len());
        for (kept, written) in kept.iter().zip(written) {
            for field in ["id", "label", "type", "card", "control", "pos", "tile", "state", "press", "display"] {
                assert_eq!(kept[field], written[field], "{field}");
            }
            assert_eq!(kept["key"]["code"], written["key"]["code"]);
        }
    }

    #[test]
    fn a_double_tap_is_kept_on_the_key() {
        let key = validate_key(&json!({"code": "KeyC", "doubleTap": true})).unwrap();
        assert_eq!(key["doubleTap"], true);
        assert!(validate_key(&json!({"code": "KeyC", "doubleTap": false})).unwrap().get("doubleTap").is_none());
        assert!(validate_key(&json!({"code": "KeyC", "doubleTap": 2})).is_err());
    }

    #[test]
    fn tiles() {
        let check = |changes: Value| {
            let mut button = json!({"id": "b", "label": "GEAR"});
            button.as_object_mut().unwrap().extend(changes.as_object().unwrap().clone());
            validate_button(&button)
        };
        // Without one, nothing is added: the panels saved before 2.1 stay what they were.
        assert!(check(json!({})).unwrap().get("tile").is_none());
        assert!(check(json!({"tile": null})).unwrap().get("tile").is_none());
        let tile = json!({"icon": "gear", "detail": "vehicle.state.flight.state.is_landed"});
        for kind in ["button", "toggle", "guarded"] {
            assert_eq!(check(json!({"type": kind, "tile": tile})).unwrap()["tile"], tile);
        }
        assert_eq!(check(json!({"control": "rocker", "tile": {}})).unwrap()["tile"], json!({"icon": null, "detail": null}));
        // An icon of a newer version is kept; only a name that is not one is refused.
        assert_eq!(check(json!({"tile": {"icon": "not-drawn-yet"}})).unwrap()["tile"]["icon"], "not-drawn-yet");
        for (tile, problem) in [
            (json!(1), "Button tile is invalid."),
            (json!({"icon": "a b"}), "Button icon is invalid."),
            (json!({"icon": 3}), "Button icon is invalid."),
            (json!({"detail": "a b"}), "Button reading is invalid."),
        ] {
            assert_eq!(check(json!({"tile": tile})).unwrap_err(), problem);
        }
        // A decoration is never one.
        assert!(check(json!({"type": "decor", "decor": "plate", "tile": tile})).unwrap().get("tile").is_none());
    }

    /// Made-up cockpits, good and bad, with what the Python app's validate_controls() answered.
    #[test]
    fn same_answers_as_the_python_app() {
        let data: Value = serde_json::from_str(include_str!("../tests/data/controls.json")).unwrap();
        let cases = data["cases"].as_array().unwrap();
        assert!(cases.len() > 200);
        for case in cases {
            let answer = match validate_controls(&case["input"]) {
                Ok(cleaned) => json!({"ok": cleaned}),
                Err(problem) => json!({"error": problem}),
            };
            assert_eq!(answer, case["answer"], "{}", case["name"]);
        }
        let keys = data["scanCodes"].as_object().unwrap();
        assert_eq!(keys.len(), SCAN_CODES.len());
        for (code, expected) in keys {
            let (scan, extended) = scan_code(code).unwrap();
            assert_eq!(json!([scan, extended]), *expected, "{code}");
        }
    }
}
