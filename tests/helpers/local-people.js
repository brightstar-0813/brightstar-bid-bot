/**
 * Person data is local (people/<id>/ folders, gitignored). Tests that check one real
 * person's data skip when that file is absent (fresh clone = example person only).
 */
import { BUILTIN_PROFILES } from "../../profiles.js";

export function localPerson(id) {
  return BUILTIN_PROFILES.find((p) => p.id === id && p.kind !== "coverLetter") || null;
}

export function masterOf(id) {
  return localPerson(id)?.masterResume || "";
}

/** node:test options: skip unless every listed person is present locally. */
export function needPeople(...ids) {
  const missing = ids.filter((id) => !localPerson(id));
  return missing.length ? { skip: `local person data missing: ${missing.join(", ")}` } : {};
}
