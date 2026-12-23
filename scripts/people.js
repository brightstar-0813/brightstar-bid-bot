#!/usr/bin/env node
/**
 * Person folders → people/index.js, plus import / export. See scripts/people-lib.js for the layout.
 *
 *   npm run people                         build people/index.js from people/<id>/ folders
 *   npm run people -- migrate              one-time: old people/<id>.js files → folders (old files kept in people/.legacy-js/)
 *   npm run people:import -- <file.json> [--as <id>]
 *                                          popup Export file → people/<id>/ (updates the built-in person)
 *   npm run people:export -- <id> [out]    people/<id>/ → JSON the popup can Import (no password)
 *
 * After build / import, reload the extension so it picks up the change.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  addToOrder,
  buildIndex,
  loadSharedCoverLetters,
  makeExport,
  parseExport,
  readPersonFolder,
  slugifyId,
  writePersonFolder
} from "./people-lib.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const peopleDir = path.join(root, "people");
const [cmd = "build", ...args] = process.argv.slice(2);

function flag(name) {
  const i = args.indexOf(name);
  if (i < 0) return "";
  const v = args[i + 1] || "";
  args.splice(i, 2);
  return v;
}

async function build() {
  const { count, missing, extra } = await buildIndex(root);
  if (missing.length) console.warn(`people: order.json lists missing folders: ${missing.join(", ")}`);
  if (extra.length) console.warn(`people: not in order.json (added at the end): ${extra.join(", ")}`);
  console.log(`people: index.js built for ${count} person(s)`);
}

/** Loaded profile with the cover letter as its text, for comparisons. */
function resolved(p, shared) {
  const c = p.coverLetterPrompt;
  return { ...p, coverLetterPrompt: typeof c === "object" && c?.ref ? shared[c.ref] : c };
}
const norm = (p) => {
  const o = { ...p };
  for (const k of ["password", "builtin", "kind"]) delete o[k];
  for (const k of ["masterResume", "promptTemplate", "coverLetterPrompt"]) o[k] = String(o[k] || "").replace(/\r\n/g, "\n").trimEnd();
  return o;
};

async function migrate() {
  if (fs.existsSync(path.join(peopleDir, "order.json"))) throw new Error("people/order.json exists — already migrated");
  const legacyIndex = path.join(peopleDir, "index.js");
  if (!fs.existsSync(legacyIndex)) throw new Error("no people/index.js to migrate");
  const { default: old } = await import(pathToFileURL(legacyIndex).href);
  const shared = await loadSharedCoverLetters(root);
  for (const p of old) {
    if (String(p.password || "").trim()) console.warn(`people: ${p.id} had a password in its file — not copied`);
    writePersonFolder(peopleDir, p, shared);
  }
  fs.writeFileSync(path.join(peopleDir, "order.json"), `${JSON.stringify(old.map((p) => p.id), null, 2)}\n`);
  for (const p of old) {
    const back = norm(resolved(readPersonFolder(path.join(peopleDir, p.id), shared), shared));
    if (!isDeepStrictEqual(back, norm(p))) throw new Error(`people: ${p.id} does not round-trip — old files left in place`);
  }
  const legacyDir = path.join(peopleDir, ".legacy-js");
  fs.mkdirSync(legacyDir, { recursive: true });
  for (const name of fs.readdirSync(peopleDir).filter((n) => n.endsWith(".js"))) {
    fs.renameSync(path.join(peopleDir, name), path.join(legacyDir, name));
  }
  await build();
  console.log(`people: migrated ${old.length} person(s); old files in people/.legacy-js/ (delete once you're happy)`);
}

async function importPerson() {
  const as = flag("--as");
  const file = args[0];
  if (!file) throw new Error("usage: npm run people:import -- <file.json> [--as <id>]");
  const { person, basedOn } = parseExport(fs.readFileSync(path.resolve(file), "utf8"));
  const existing = (id) => id && fs.existsSync(path.join(peopleDir, id, "person.json"));
  const id = as || (existing(basedOn) ? basedOn : existing(person.id) ? person.id : slugifyId(person.label || person.name));
  const shared = await loadSharedCoverLetters(root);
  const prev = existing(id) ? readPersonFolder(path.join(peopleDir, id), shared) : {};
  writePersonFolder(peopleDir, { ...prev, ...person, id }, shared);
  addToOrder(peopleDir, id);
  console.log(`people: ${existing(id) && prev.id ? "updated" : "created"} people/${id}/`);
  await build();
}

async function exportPerson() {
  const id = args[0];
  if (!id) throw new Error("usage: npm run people:export -- <id> [out.json]");
  const shared = await loadSharedCoverLetters(root);
  const person = resolved(readPersonFolder(path.join(peopleDir, id), shared), shared);
  const out = path.resolve(args[1] || `${id}.person.json`);
  fs.writeFileSync(out, `${JSON.stringify(makeExport(person, { basedOn: id }), null, 2)}\n`);
  console.log(`people: wrote ${out}`);
}

const commands = { build, migrate, import: importPerson, export: exportPerson };
if (!commands[cmd]) {
  console.error(`people: unknown command "${cmd}" (build | migrate | import | export)`);
  process.exit(2);
}
commands[cmd]().catch((err) => {
  console.error(`people: ${err.message}`);
  process.exit(1);
});
