/**
 * Codex → ChatGPT tab fallback for one row (user, 2026-11-29).
 * When Codex fails to build a row's resume, that row is built in the ChatGPT tab instead.
 * The stored engine stays Codex, so the next row tries Codex again.
 */

import { AI_PROVIDERS, normalizeAiProvider } from "./ai-provider.js";

/** Batch / row control errors — never an AI generation failure. */
const CONTROL_SENTINEL_RE = /^__[A-Z_]+__/;
const STOP_OR_CLOSED_RE =
  /stop requested|batch stopped|skipped during run|inactive job|job (?:is )?(?:closed|no longer available)|posting (?:has been |is )?(?:closed|removed|expired)|no longer accepting applications|already applied/i;
/** Rate limits keep the batch's own cooldown + retry (the ChatGPT tab shares the account limit). */
const RATE_LIMIT_RE = /rate limit|too many requests|requests too quickly|temporarily limited/i;

/**
 * @param {unknown} err Error thrown by the Codex build of this row.
 * @param {{ aiProvider?: string } | null | undefined} backend `resolveApiDocsBackend()` result.
 * @param {{ stop?: boolean, skipCurrent?: boolean } | null | undefined} batchControl
 * @param {{ aiDone?: boolean }} [progress] `aiDone` = the resume JSON was already accepted
 *   (a later failure is saving files / sheet, not AI generation).
 */
export function shouldFallbackCodexToChatgpt(err, backend, batchControl, progress = {}) {
  if (!err) return false;
  if (!backend || normalizeAiProvider(backend.aiProvider) !== AI_PROVIDERS.CODEX) return false;
  if (batchControl?.stop || batchControl?.skipCurrent) return false;
  if (progress?.aiDone) return false;
  const msg = String(err?.message ?? err ?? "").trim();
  if (CONTROL_SENTINEL_RE.test(msg)) return false;
  if (STOP_OR_CLOSED_RE.test(msg)) return false;
  if (RATE_LIMIT_RE.test(msg)) return false;
  return true;
}

/** One-line reason for the status bar: "Codex failed (<reason>)". */
export function codexFailureReason(err, max = 80) {
  const raw = String(err?.message ?? err ?? "").trim();
  const line = (raw.split(/\r?\n/).find((l) => l.trim()) || "error").replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  return `${line.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}
