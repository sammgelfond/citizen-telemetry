// Writes the licences of everything inside CitizenTelemetry.exe into OUT_DIR/licenses.
//
//     node tools/collect_licenses.mjs OUT_DIR        (run by tools/build_app.sh)
//
// The Rust packages are listed by Cargo itself, so the list is never out of date; one without a licence file
// stops the build: add it to SAME_AS or to tools/licenses. The rest is in THIRD_PARTY_NOTICES.md.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OWN = path.join(ROOT, "tools", "licenses");
/** Published without its licence file: the text is in another package of the same project, or kept here. */
const SAME_AS = { "tonic-prost": "tonic", "alloc-stdlib": "alloc-no-stdlib", selectors: "cssparser" };
const KEPT_HERE = { "webview2-com": "webview2-com", "webview2-com-sys": "webview2-com" };

const run = (command, ...options) =>
  execFileSync(command, options, { cwd: path.join(ROOT, "src-tauri"), encoding: "utf8", maxBuffer: 1 << 30 });
const metadata = JSON.parse(run("cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", "x86_64-pc-windows-msvc"));
const packages = new Map(metadata.packages.map((item) => [item.id, item]));
const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));

/** What ends up in the .exe: not what only builds it (build scripts, macros). */
const used = new Map();
const todo = [metadata.resolve.root];
while (todo.length) {
  const id = todo.pop();
  const item = packages.get(id);
  if (used.has(id) || item.targets.some((target) => target.kind.includes("proc-macro"))) continue;
  used.set(id, item);
  todo.push(...nodes.get(id).deps.filter((dep) => dep.dep_kinds.some(({ kind }) => kind === null)).map((dep) => dep.pkg));
}
used.delete(metadata.resolve.root);
const crates = [...used.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

function licenceFiles(folder) {
  const files = fs.readdirSync(folder).filter((name) => /^(licen[sc]e|copying|copyright|notice|unlicense)/i.test(name));
  return files.map((name) => path.join(folder, name)).filter((file) => fs.statSync(file).isFile());
}

/** Text → the packages that come with it: most share a few. */
const texts = new Map();
for (const item of crates) {
  const other = crates.find(({ name }) => name === SAME_AS[item.name]);
  const kept = KEPT_HERE[item.name];
  const files = [
    ...licenceFiles(path.dirname(item.manifest_path)),
    ...(other ? licenceFiles(path.dirname(other.manifest_path)) : []),
    ...(kept ? licenceFiles(path.join(OWN, kept)) : [])
  ];
  if (!files.length) throw new Error(`No licence file for ${item.name} ${item.version} (${item.license}, ${item.repository}).`);
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();
    texts.set(text, (texts.get(text) ?? new Set()).add(`${item.name} ${item.version}`));
  }
}

const out = path.join(path.resolve(process.argv[2]), "licenses");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const rows = crates.map((item) => `| [${item.name}](https://crates.io/crates/${item.name}/${item.version}) | ${item.version} | ${item.license} |`);
fs.writeFileSync(
  path.join(out, "rust-packages.md"),
  `# Rust packages in CitizenTelemetry.exe\n\nUnmodified. Their source code is at the links; their licences are in rust-packages-licenses.txt.\n\n| Package | Version | License |\n| --- | --- | --- |\n${rows.join("\n")}\n`
);
const line = "=".repeat(100);
const blocks = [...texts].map(([text, names]) => `${line}\n${[...names].join(", ")}\n${line}\n\n${text}\n`);
fs.writeFileSync(path.join(out, "rust-packages-licenses.txt"), blocks.join("\n"));

const rust = path.join(run("rustc", "--print", "sysroot").trim(), "share", "doc", "rust");
fs.mkdirSync(path.join(out, "rust"));
for (const name of ["COPYRIGHT-library.html", "licenses/Apache-2.0.txt", "licenses/MIT.txt"]) {
  fs.copyFileSync(path.join(rust, name), path.join(out, "rust", path.basename(name)));
}
fs.cpSync(path.join(OWN, "microsoft-webview2-sdk"), path.join(out, "microsoft-webview2-sdk"), { recursive: true });
console.log(`→ ${out} (${crates.length} Rust packages, ${texts.size} texts)`);
