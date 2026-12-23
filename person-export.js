/**
 * Person export / import format, shared by the popup (Export / Import buttons) and
 * scripts/people.js (`npm run people:import` / `people:export`). Pure — no chrome.* or fs.
 *
 * { format: "brightstar-person", version: 1, exportedAt, basedOn: "<built-in id or ''>", person: {…} }
 * Passwords are never exported; empty = the bot's DEFAULT_ATS_PASSWORD.
 */

export const EXPORT_FORMAT = "brightstar-person";
export const EXPORT_VERSION = 1;

/** Never written to an export or a person folder. */
export const NON_EXPORT_FIELDS = ["password", "builtin", "kind"];

function stripped(person) {
  const out = { ...(person || {}) };
  for (const k of NON_EXPORT_FIELDS) delete out[k];
  return out;
}

export function makeExport(person, { basedOn = "", now = new Date() } = {}) {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    basedOn: String(basedOn || ""),
    person: stripped(person)
  };
}

/** Accepts an export object/JSON (or a bare person object). Returns { person, basedOn }. */
export function parseExport(json) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const person = data?.format === EXPORT_FORMAT ? data.person : data;
  if (!person || typeof person !== "object" || Array.isArray(person)) throw new Error("Not a person export file.");
  if (data?.format === EXPORT_FORMAT && Number(data.version) > EXPORT_VERSION) {
    throw new Error(`Person export version ${data.version} is newer than this bot supports.`);
  }
  if (!String(person.label || person.name || "").trim()) throw new Error("Person export has no name.");
  return { person: stripped(person), basedOn: String(data?.basedOn || "").trim() };
}

/**
 * Built-in person a profile belongs to: itself when built-in, else the built-in with the
 * same legal name and track (custom copies saved from a built-in), else "".
 */
export function guessBasedOn(person, builtins = []) {
  if (!person) return "";
  if (person.builtin && person.id) return person.id;
  const name = String(person.name || "").trim().toLowerCase();
  if (!name) return "";
  const same = builtins.filter((b) => String(b.name || "").trim().toLowerCase() === name);
  const track = String(person.roleTrack || "");
  return (same.find((b) => String(b.roleTrack || "") === track) || (same.length === 1 ? same[0] : null))?.id || "";
}

/** File name for a download: "<id or label>.person.json". */
export function exportFileName(person) {
  const base = String(person?.id || person?.label || person?.name || "person")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "person"}.person.json`;
}
