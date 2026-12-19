// Stops a build that names whoever made it: their Windows user name or their PC's name, in any file of FOLDER.
//
//     node tools/check_names.mjs FOLDER
import fs from "node:fs";
import path from "node:path";

const { USERNAME, USERPROFILE, COMPUTERNAME } = process.env;
const names = [USERNAME, path.basename(USERPROFILE ?? ""), COMPUTERNAME].filter((name) => name?.length >= 2);
const files = fs.readdirSync(process.argv[2], { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
let found = false;
for (const entry of files) {
  const file = path.join(entry.parentPath, entry.name);
  const data = fs.readFileSync(file);
  // Latin-1 keeps each byte; without its zeros, Windows' UTF-16 reads the same.
  const texts = [data.toString("latin1"), data.filter((byte) => byte).toString("latin1")];
  for (const name of names) {
    // Whole words: a short name may be a part of one.
    const escaped = Buffer.from(name).toString("latin1").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const word = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i");
    if (texts.some((text) => word.test(text))) {
      console.error(`STOP: ${file} holds this PC's or its user's name.`);
      found = true;
    }
  }
}
process.exit(found ? 1 : 0);
