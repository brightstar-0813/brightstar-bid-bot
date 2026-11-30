/**
 * Row "Mark skipped" by hand (mark_queue_job_skipped) and its undo (undo_queue_job_skip,
 * popup row button "Undo skip", 2026-11-29). A hand skip uses up the row's apply attempts
 * (`skippedByHand: true`, applyAttempts = max) so Start never re-opens it; the undo puts a
 * built, not-applied row back into the Generate + Apply backlog without rebuilding it.
 */

/**
 * Built, not-applied row with a job link and apply attempts left — the row-state part of
 * background.js `isHostedApplyBacklogJob` (which adds the board / inactive / person checks).
 * A cover letter is not required (resume-only apply, 2026-11-29).
 */
export function builtRowHasApplyAttemptsLeft(j = {}, maxAttempts = 3, { ignoreAttempts = false } = {}) {
  if (!j || j.status !== "done" || j.applied) return false;
  if (!(j.jobDir || j.hasFiles)) return false;
  if (!String(j.jdLink || "").trim()) return false;
  if (ignoreAttempts) return true;
  // Legacy rows only had applyAttempted — count as one try.
  const n = Number(j.applyAttempts || 0) > 0 ? Number(j.applyAttempts) : j.applyAttempted ? 1 : 0;
  return n < maxAttempts;
}

/** Row the user skipped by hand that is not Applied — "Undo skip" is offered. */
export function canUndoHandSkip(j = {}) {
  return Boolean(j && j.skippedByHand && !j.applied && j.status !== "running");
}

/**
 * Queue patch that undoes a hand skip. Throws a user-facing error when the row cannot be
 * restored. Built rows stay `done` (files kept → backlog applies them); unbuilt rows go back
 * to `pending`.
 */
export function undoHandSkipPatch(j) {
  if (!j) throw new Error("Row was not found.");
  if (j.applied) throw new Error(`Row ${j.csvRow} is already Applied.`);
  if (j.status === "running") throw new Error("Row is still running — pause first.");
  if (!j.skippedByHand) throw new Error(`Row ${j.csvRow} was not skipped by hand.`);
  const built = j.status === "done" || Boolean(j.jobDir || j.hasFiles);
  return {
    status: built ? "done" : "pending",
    skippedByHand: false,
    handSkipUndoneAt: new Date().toISOString(),
    applyAttempted: false,
    applyAttempts: 0,
    error: ""
  };
}
