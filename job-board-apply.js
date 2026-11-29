/**
 * Job boards whose listing links out to the employer's application (SkipTheDrive,
 * SimplyHired, Built In). In batch "Generate + Apply" these rows paused on the listing
 * ("Filled the form. No Next/Submit button detected"); the runner now reads the listing's
 * apply-labelled anchors, picks the employer URL here and opens it directly — like the
 * Jobgether flow — so an adapter ATS (Greenhouse, Lever, Ashby, Workday, …) is handled by
 * its own adapter and the unchanged submit policy (ats/adapters.js). Other employer pages
 * fill and pause as before.
 *
 * Never followed: LinkedIn (rows are never batch-applied), the board's own host (its
 * sign-in / sign-up walls), Indeed (SimplyHired's "Apply Now" opens an Indeed sign-in).
 * The one same-host exception is Built In's `?handler=ApplyRedirect`, which redirects a
 * signed-in user straight to the employer ATS; the runner stops if it lands back on
 * builtin.com (signed-out "applyRequired" sign-up bar) instead of filling it.
 */

const BOARDS = [
  { id: "skipthedrive", label: "SkipTheDrive", host: /(^|\.)skipthedrive\.com$/i },
  { id: "simplyhired", label: "SimplyHired", host: /(^|\.)simplyhired\.(com|ca|co\.uk|com\.au)$/i },
  { id: "builtin", label: "Built In", host: /(^|\.)builtin\.com$/i }
];

/** Hosts a board apply link must never lead to. */
const NEVER_FOLLOW_HOSTS = [/(^|\.)linkedin\.com$/i, /(^|\.)indeed\.com$/i, /(^|\.)lnkd\.in$/i];

const APPLY_TEXT_RE = /\bapply\b/i;
const NOT_APPLY_TEXT_RE =
  /auto[-\s]?apply|easy apply|1-?click|quick apply|save|share|alert|similar|sign\s*(in|up)|log\s*in|how to apply|applied\b/i;

function parseHttpUrl(raw, base) {
  try {
    const u = base ? new URL(String(raw || ""), base) : new URL(String(raw || ""));
    return /^https?:$/i.test(u.protocol) ? u : null;
  } catch {
    return null;
  }
}

/** @returns {{id: string, label: string} | null} */
export function jobBoardFromUrl(url) {
  const u = parseHttpUrl(url);
  if (!u) return null;
  const board = BOARDS.find((b) => b.host.test(u.hostname));
  return board ? { id: board.id, label: board.label } : null;
}

export function isLinkedInUrl(url) {
  const u = parseHttpUrl(url);
  return Boolean(u && /(^|\.)(linkedin\.com|lnkd\.in)$/i.test(u.hostname));
}

function isApplyLabel(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return false;
  return APPLY_TEXT_RE.test(t) && !NOT_APPLY_TEXT_RE.test(t);
}

/**
 * Pick the employer application URL from a board listing's anchors.
 * @param {string} pageUrl listing URL (must be a known board)
 * @param {{text?: string, href?: string, visible?: boolean}[]} anchors
 * @returns {{url: string, via: "external" | "redirect"} | {blocked: "linkedin", url: string} | null}
 */
export function pickBoardApplyUrl(pageUrl, anchors) {
  const page = parseHttpUrl(pageUrl);
  const board = page ? BOARDS.find((b) => b.host.test(page.hostname)) : null;
  if (!board) return null;

  const external = [];
  const redirects = [];
  let linkedIn = "";
  for (const a of anchors || []) {
    if (!a || !isApplyLabel(a.text)) continue;
    const rawHref = String(a.href || "").trim();
    if (!rawHref) continue; // href-less "Apply" buttons — JS handlers, never followed
    const u = parseHttpUrl(rawHref, page.href);
    if (!u) continue;
    const entry = { url: u.toString(), visible: a.visible !== false };
    if (board.host.test(u.hostname)) {
      if (board.id === "builtin" && /[?&]handler=ApplyRedirect\b/i.test(u.search)) redirects.push(entry);
      continue;
    }
    if (isLinkedInUrl(u.toString())) {
      linkedIn = linkedIn || entry.url;
      continue;
    }
    if (NEVER_FOLLOW_HOSTS.some((re) => re.test(u.hostname))) continue;
    external.push(entry);
  }
  const first = (list) => (list.find((e) => e.visible) || list[0])?.url || "";
  const ext = first(external);
  if (ext) return { url: ext, via: "external" };
  const red = first(redirects);
  if (red) return { url: red, via: "redirect" };
  if (linkedIn) return { blocked: "linkedin", url: linkedIn };
  return null;
}
