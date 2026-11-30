import test from "node:test";
import assert from "node:assert/strict";
import { builtRowHasApplyAttemptsLeft, canUndoHandSkip, undoHandSkipPatch } from "../hand-skip.js";
import { NO_COVER_RESUME_ONLY_NOTE } from "../resume-only-apply.js";

const MAX = 3;

// #179 DaVita after "Mark skipped" (2026-11-29): built, not applied, attempts used up.
const handSkipped = {
  csvRow: 179,
  company: "DaVita",
  title: "Salesforce Developer",
  status: "done",
  jobDir: "Avash-SF/179 - DaVita - Salesforce Developer",
  jdLink: "https://careers.davita.com/job/123",
  applied: false,
  applyAttempted: true,
  applyAttempts: MAX,
  skippedByHand: true,
  error: "Skipped — cover letter not created"
};

test("built row without a cover letter is in the apply backlog (resume-only apply)", () => {
  const row = { ...handSkipped, skippedByHand: false, applyAttempts: 0, applyAttempted: false, error: NO_COVER_RESUME_ONLY_NOTE };
  assert.equal(builtRowHasApplyAttemptsLeft(row, MAX), true);
});

test("hand-skipped row is out of the backlog; Undo skip is offered", () => {
  assert.equal(builtRowHasApplyAttemptsLeft(handSkipped, MAX), false);
  assert.equal(canUndoHandSkip(handSkipped), true);
  assert.equal(canUndoHandSkip({ ...handSkipped, applied: true }), false);
  assert.equal(canUndoHandSkip({ ...handSkipped, skippedByHand: false }), false);
});

test("undo_queue_job_skip patch puts a built row back into the backlog", () => {
  const patch = undoHandSkipPatch(handSkipped);
  assert.equal(patch.status, "done");
  assert.equal(patch.skippedByHand, false);
  assert.equal(patch.applyAttempts, 0);
  assert.equal(patch.applyAttempted, false);
  assert.equal(patch.error, "");
  assert.ok(patch.handSkipUndoneAt);
  const restored = { ...handSkipped, ...patch };
  assert.equal(builtRowHasApplyAttemptsLeft(restored, MAX), true);
  assert.equal(canUndoHandSkip(restored), false);
});

test("undo on an unbuilt hand-skipped row sends it back to pending", () => {
  const patch = undoHandSkipPatch({ csvRow: 5, status: "skipped", skippedByHand: true, jdLink: "https://x.y/1" });
  assert.equal(patch.status, "pending");
});

test("undo refuses Applied, running and not-hand-skipped rows", () => {
  assert.throws(() => undoHandSkipPatch({ ...handSkipped, applied: true }), /already Applied/);
  assert.throws(() => undoHandSkipPatch({ ...handSkipped, status: "running" }), /still running/);
  assert.throws(() => undoHandSkipPatch({ ...handSkipped, skippedByHand: false }), /not skipped by hand/);
  assert.throws(() => undoHandSkipPatch(null), /not found/);
});

test("backlog rule keeps the old row-state checks", () => {
  assert.equal(builtRowHasApplyAttemptsLeft({ ...handSkipped, ...undoHandSkipPatch(handSkipped), jdLink: "" }, MAX), false);
  assert.equal(builtRowHasApplyAttemptsLeft({ ...handSkipped, applyAttempts: 0, jobDir: "", hasFiles: false }, MAX), false);
  assert.equal(builtRowHasApplyAttemptsLeft({ ...handSkipped, applyAttempts: 0, status: "pending" }, MAX), false);
  // Legacy rows with only applyAttempted count as one try.
  assert.equal(builtRowHasApplyAttemptsLeft({ ...handSkipped, applyAttempts: 0, applyAttempted: true }, MAX), true);
  // Retriable sheet-duplicate skips ignore the attempt ceiling.
  assert.equal(builtRowHasApplyAttemptsLeft(handSkipped, MAX, { ignoreAttempts: true }), true);
});
