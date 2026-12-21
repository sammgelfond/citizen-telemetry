/**
 * Build the plugin: node stream-deck/build.mjs (after npm ci in web/, whose esbuild it uses).
 * → stream-deck/dist/com.citizentelemetry.cockpit.sdPlugin/          the folder the Stream Deck software runs
 *   stream-deck/dist/CitizenTelemetry.streamDeckPlugin               goes into the app (stream_deck.rs), which installs it
 */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";
import { build } from "../web/node_modules/esbuild/lib/main.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const { version } = JSON.parse(readFileSync(join(here, "../web/package.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(here, "plugin/manifest.json"), "utf8"));
const dist = join(here, "dist");
const folder = join(dist, `${manifest.UUID}.sdPlugin`);

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(join(here, "plugin"), folder, { recursive: true });
// The app's version, in four numbers: 2.3.0-rc.1 is 2.3.0.0.
writeFileSync(join(folder, "manifest.json"), `${JSON.stringify({ ...manifest, Version: `${version.split("-")[0]}.0` }, null, 2)}\n`);
await build({ entryPoints: [join(here, "src/plugin.ts")], outfile: join(folder, "bin/plugin.js"), bundle: true, platform: "node", format: "cjs", target: "node24", minifySyntax: true, define: { PLUGIN_VERSION: JSON.stringify(version) }, legalComments: "none" });

/** A zip file: names with "/", no dates (the same sources give the same file). */
function zip(files) {
  const parts = [];
  const index = [];
  let offset = 0;
  for (const { name, data } of files) {
    const title = Buffer.from(name);
    const packed = deflateRawSync(data, { level: 9 });
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version needed
    common.writeUInt16LE(0x800, 2); // UTF-8 names
    common.writeUInt16LE(8, 4); // deflate
    common.writeUInt16LE(0x21, 8); // 1980-01-01
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), common, title, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, tail, title);
    offset += 30 + title.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .sort()
  .map((path) => ({ name: relative(dist, path).replaceAll("\\", "/"), data: readFileSync(path) }));
const file = join(dist, "CitizenTelemetry.streamDeckPlugin");
writeFileSync(file, zip(files));
console.log(`→ ${file}`);
