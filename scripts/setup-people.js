#!/usr/bin/env node
/**
 * Person data lives in people/<id>.js (gitignored, one file per person) and
 * people/index.js lists them. On a fresh clone that folder is missing, so the
 * extension and the tests would fail to load profiles.js. This copies the
 * committed people.example/ files into people/ — only when people/index.js
 * does not exist yet; real data is never overwritten.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "people");
const source = path.join(root, "people.example");

if (fs.existsSync(path.join(target, "index.js"))) {
  process.exit(0);
}
fs.mkdirSync(target, { recursive: true });
for (const name of fs.readdirSync(source)) {
  const dest = path.join(target, name);
  if (!fs.existsSync(dest)) fs.copyFileSync(path.join(source, name), dest);
}
console.log("setup-people: people/ created from people.example/ (example data only)");
