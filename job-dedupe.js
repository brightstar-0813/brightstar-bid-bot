/**
 * Same job reached through different listing sites (Himalayas, Jobgether, SkipTheDrive, direct ATS)
 * has different jdLinks, so link dedupe misses it. FormativGroup 2026-11-16: one Greenhouse job came in
 * as rows 75 (applied), 132, 137 and 145; the bot started a second application from row 132.
 *
 * Pure helpers — no chrome.* — so tests can import them.
 */

const COMPANY_SUFFIX_RE =
  /\b(inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|group|plc|gmbh|lp|llp)\b\.?/g;

export function normalizeCompanyName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(COMPANY_SUFFIX_RE, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeJobTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/\((remote|contract|ongoing|full[- ]time|part[- ]time|hybrid|us|usa)[^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True when two titles name the same role: equal after normalizing, or the shorter (>= 4 words)
 * is the leading part of the longer ("senior salesforce certified developer" vs
 * "senior salesforce certified developer government cloud").
 */
export function titlesMatch(a, b) {
  const x = normalizeJobTitle(a);
  const y = normalizeJobTitle(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.split(" ").length < 4) return false;
  return long.startsWith(`${short} `);
}

/** Same employer + matching title → treat as the same job. */
export function isSameJobByCompanyTitle(a = {}, b = {}) {
  const ca = normalizeCompanyName(a.company ?? a.companyName);
  const cb = normalizeCompanyName(b.company ?? b.companyName);
  if (!ca || !cb || ca !== cb) return false;
  return titlesMatch(a.title ?? a.jobTitle, b.title ?? b.jobTitle);
}

/**
 * Requisition ids named by the link or the JD ("…/Salesforce-Business-Analyst_R2618936",
 * "Req ID: 398253", "job requisition id JR11186"). Upper-case, no dashes.
 * Ids that are only digits need 5+ digits so years / zip codes never count.
 */
export function extractRequisitionIds({ jdLink = "", jdText = "" } = {}) {
  const out = new Set();
  const add = (raw) => {
    const id = String(raw || "").toUpperCase().replace(/[-\s]/g, "");
    if (!id) return;
    if (/^\d+$/.test(id) ? id.length < 5 : !/^[A-Z]{1,4}\d{4,}$/.test(id)) return;
    out.add(id);
  };
  let path = "";
  try {
    path = decodeURIComponent(new URL(String(jdLink || "").trim()).pathname);
  } catch {
    path = "";
  }
  // Workday-style slug suffix: …/Job-Title_R2618936 (optionally -1 for reposts).
  const wd = path.match(/_([A-Z]{1,4}-?\d{4,})(?:-\d+)?\/?$/i);
  if (wd) add(wd[1]);
  const text = String(jdText || "");
  const re = /\b(?:job\s+)?req(?:uisition)?(?:\s*(?:id|#|no\.?|number))?\s*[:#]?\s*([A-Z]{0,4}-?\d{4,})\b/gi;
  let m;
  while ((m = re.exec(text))) add(m[1]);
  return [...out];
}

function companyNamedInText(company, text) {
  const c = normalizeCompanyName(company);
  if (!c || c.length < 4) return false;
  const hay = ` ${String(text || "")
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")} `;
  return hay.includes(` ${c} `);
}

/**
 * Same employer, allowing an old / parent name: equal normalized names, or one row's company
 * named in the other row's JD ("Allscripts" listing whose JD says "Veradigm").
 */
export function isSameEmployer(a = {}, b = {}) {
  const ca = normalizeCompanyName(a.company ?? a.companyName);
  const cb = normalizeCompanyName(b.company ?? b.companyName);
  if (ca && cb && ca === cb) return true;
  return (
    companyNamedInText(a.company ?? a.companyName, b.jdText) ||
    companyNamedInText(b.company ?? b.companyName, a.jdText)
  );
}

/**
 * Row (other than excludeCsvRow) that already covers `job`, for the pre-generate check:
 * - same requisition id at the same employer, or
 * - same employer (incl. old/parent name) + matching title,
 * where the other row is Applied, or (when includeBuilt) already built (status done).
 * @returns {{ row: object, reason: string } | null}
 */
export function findCoveringJob(job, queue, { excludeCsvRow, belongs, includeBuilt = false } = {}) {
  const ids = extractRequisitionIds(job);
  for (const j of Array.isArray(queue) ? queue : []) {
    if (!j) continue;
    if (excludeCsvRow != null && Number(j.csvRow) === Number(excludeCsvRow)) continue;
    const built = includeBuilt && String(j.status || "") === "done";
    if (!j.applied && !built) continue;
    if (belongs && !belongs(j)) continue;
    const state = j.applied ? "applied" : "built";
    if (ids.length && isSameEmployer(job, j)) {
      const other = extractRequisitionIds(j);
      const hit = ids.find((id) => other.includes(id));
      if (hit) return { row: j, reason: `same requisition ${hit} as ${state} row ${j.csvRow}` };
    }
    if (titlesMatch(job.title ?? job.jobTitle, j.title ?? j.jobTitle) && isSameEmployer(job, j)) {
      return { row: j, reason: `same employer and title as ${state} row ${j.csvRow}` };
    }
  }
  return null;
}

/**
 * First already-applied row (other than excludeCsvRow) that is the same job as `job`.
 * @param {{company?:string,companyName?:string,title?:string,jobTitle?:string}} job
 * @param {Array<object>} queue
 * @param {{ excludeCsvRow?: number|string, belongs?: (j:object)=>boolean }} [opts]
 */
export function findAppliedSameJob(job, queue, { excludeCsvRow, belongs } = {}) {
  for (const j of Array.isArray(queue) ? queue : []) {
    if (!j || !j.applied) continue;
    if (excludeCsvRow != null && Number(j.csvRow) === Number(excludeCsvRow)) continue;
    if (belongs && !belongs(j)) continue;
    if (isSameJobByCompanyTitle(job, j)) return j;
  }
  return null;
}

/**
 * Blank / placeholder employer names that do not identify one company (many queue rows say
 * "Company" or "Confidential" for unrelated employers). Never used for company-level matching.
 */
const PLACEHOLDER_COMPANY_RE =
  /^(?:company|the company|employer|client|our client|a client|confidential|confidential company|confidential employer|undisclosed|undisclosed company|unknown|unknown company|n a|na|none|null|undefined|not specified|not available|tbd|hiring company|stealth|stealth startup|stealth mode|private|anonymous|various|multiple|[0-9 ]*)$/;

export function isPlaceholderCompany(name) {
  const c = normalizeCompanyName(name);
  if (!c || c.length < 2) return true;
  return PLACEHOLDER_COMPANY_RE.test(c);
}

/**
 * Opt-in "Skip other titles at companies already applied to" (`skip_same_company_any_title`):
 * first Applied row (other than excludeCsvRow) at the same normalized employer as `job`, any
 * title. Placeholder / blank employers never match.
 * @returns {{ row: object, reason: string } | null}
 */
export function findAppliedSameCompany(job = {}, queue, { excludeCsvRow, belongs } = {}) {
  const name = job.company ?? job.companyName;
  if (isPlaceholderCompany(name)) return null;
  const key = normalizeCompanyName(name);
  for (const j of Array.isArray(queue) ? queue : []) {
    if (!j || !j.applied) continue;
    if (excludeCsvRow != null && Number(j.csvRow) === Number(excludeCsvRow)) continue;
    if (belongs && !belongs(j)) continue;
    const other = j.company ?? j.companyName;
    if (isPlaceholderCompany(other) || normalizeCompanyName(other) !== key) continue;
    const label = String(other || name).trim();
    return { row: j, reason: `already applied ${label} (row ${j.csvRow}, other title)` };
  }
  return null;
}

/* ------------------------------------------------------------------------------------------
 * Applied-company history (2026-12-01). A fresh Load from sheet replaces the queue, so Applied
 * rows that are no longer on the capture sheet drop out and the same-company skip above forgot
 * them (TechniPros, Saltbox Mgmt, Peraton, DaVita, Veeam, Codeforce 360, Growth Acceleration
 * Partners came back as new rows). background.js keeps a per-person map in storage
 * (`applied_companies`: { [profileId]: { [companyHistoryKey]: { name, at, src, link } } }) that
 * no queue load or clear touches; these helpers build and read one person's map.
 * ---------------------------------------------------------------------------------------- */

/** Abbreviations that are the same word in a company name. */
const HISTORY_WORD_ALIASES = new Map([
  ["mgmt", "management"],
  ["intl", "international"],
  ["svcs", "services"]
]);

/** "Gaggle Net, Inc." / "Gaggle.Net" → "gaggle": a trailing domain word is not part of the name. */
const HISTORY_DOMAIN_TAIL_RE = / (?:net|com|io)$/;

/**
 * Key for the applied-company history: normalizeCompanyName plus a few safe equivalences
 * (leading "The", Mgmt / Intl / Svcs, a trailing Net / Com / io when at least 5 characters are
 * left). Matching is by equal keys only — never by prefix or partial name, so "Delta" and
 * "Delta Dental" stay different companies. "" for blank / placeholder employers.
 */
export function companyHistoryKey(name) {
  if (isPlaceholderCompany(name)) return "";
  let key = normalizeCompanyName(name)
    .split(" ")
    .map((w) => HISTORY_WORD_ALIASES.get(w) || w)
    .join(" ")
    .replace(/^the (?=..)/, "");
  const cut = key.replace(HISTORY_DOMAIN_TAIL_RE, "");
  if (cut !== key && cut.length >= 5) key = cut;
  if (key.length < 2 || key === "the" || isPlaceholderCompany(key)) return "";
  return key;
}

/**
 * Add employers to one person's history map (first entry for a key wins; placeholders are
 * never stored).
 * @param {object} map
 * @param {Array<string | { company?: string, companyName?: string, link?: string }>} rows
 * @returns {{ map: object, added: number }} a new map — the input is not changed
 */
export function addAppliedCompanies(map, rows, { at = "", src = "" } = {}) {
  const out = map && typeof map === "object" && !Array.isArray(map) ? { ...map } : {};
  let added = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const isText = typeof row === "string";
    const name = String((isText ? row : row?.company ?? row?.companyName) || "").trim();
    const key = companyHistoryKey(name);
    if (!key || Object.hasOwn(out, key)) continue;
    out[key] = { name, at, src, link: String((isText ? "" : row?.link) || "").trim() };
    added += 1;
  }
  return { map: out, added };
}

/**
 * Same-company check against the history map (same opt-in toggle as findAppliedSameCompany).
 * `linkKey` = this job's normalized link: when the recorded application IS this job (its
 * Applied mark was undone) it is not "another title" and nothing is returned.
 * @returns {{ name: string, reason: string } | null}
 */
export function findAppliedCompanyInHistory(job = {}, map, { linkKey = "" } = {}) {
  if (!map || typeof map !== "object") return null;
  const key = companyHistoryKey(job.company ?? job.companyName);
  if (!key || !Object.hasOwn(map, key)) return null;
  const entry = map[key] || {};
  if (linkKey && entry.link && entry.link === linkKey) return null;
  const name = String(entry.name || job.company || job.companyName || "").trim();
  return { name, reason: `already applied ${name} (applied history, other title)` };
}
