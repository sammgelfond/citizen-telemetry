// The server's own lists and limits, read from the Rust code: the interface must use the same.
import { readFileSync } from "node:fs";

export const source = (file) => readFileSync(new URL(`../../src-tauri/src/${file}.rs`, import.meta.url), "utf-8");

const value = (file, name, pattern) => {
  const found = source(file).match(new RegExp(`const ${name}: [^=]+= (${pattern});`));
  if (!found) throw new Error(`${name} is not in ${file}.rs`);
  return found[1];
};

export const number = (file, name) => Number(value(file, name, "[\\d_]+").replaceAll("_", ""));
export const text = (file, name) => value(file, name, '"[^"]*"').slice(1, -1);
/** Every text in a list, in order. */
export const list = (file, name) => [...value(file, name, "&?\\[[^;]*\\]").matchAll(/"([^"]+)"/g)].map((item) => item[1]);
export const body = (file, name) => value(file, name, "&?\\[[^;]*\\]");
