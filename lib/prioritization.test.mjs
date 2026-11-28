import assert from "node:assert/strict";
import test from "node:test";
import { verifyReconciliation } from "./reconciliation-policy.ts";
import { applyConfirmedProposals, editTask, undoTaskChange, workspaceSchema } from "./task-records.ts";
import { needsDecision, needsReview } from "./daily-summary.ts";

const source = { id: "s", date: "2026-11-28", label: "Meeting" };
const notes = "Jordan: We are launching the new Orchestrator Program Cohort 2 next week.";
const create = (note, fields = {}) => ({ proposals: [{ kind: "create", title: "Launch Cohort 2", quote: note, ...fields }], questions: [] });
test("a launch with uncertain ownership is visible for review without a manufactured high priority", () => {
  const result = verifyReconciliation(create(notes, { priority: "high", priorityReason: "It is a launch." }), [], [], source, notes);
  const [task] = applyConfirmedProposals([], source, notes, result, () => "cohort");
  assert.equal(task.owner, undefined);
  assert.equal(task.priority, undefined);
  assert.equal(task.statedTimeline, "next week");
  assert.equal(task.assessmentConfidence, "limited");
  assert.equal(task.potentialSignificance, true);
  assert.equal(needsReview(task), true);
  assert.equal(needsDecision(task, {}), false);
  assert.match(task.reviewReason, /Confirm who owns it and its priority/);
});

test("routine due or unassigned work is not escalated", () => {
  const note = "Someone should organize the files by Tuesday.";
  const result = verifyReconciliation(create(note, { title: "Organize files", potentialSignificance: true, reviewRecommended: true }), [], [], source, note);
  assert.equal(needsReview({ status: "open", ...result.proposals[0] }), false);
});

test("confirmed new context clears review while manual priority, source evidence, and Undo survive serialization", () => {
  const output = verifyReconciliation(create(notes), [], [], source, notes);
  const [before] = applyConfirmedProposals([], source, notes, output, () => "cohort");
  const edited = editTask(before, { title: before.title, priority: "low" });
  assert.equal(edited.priorityOverridden, true);
  assert.equal(undoTaskChange(edited).priorityOverridden, undefined);
  const followUp = "Ava owns Cohort 2 now. Set it to high priority.";
  const nextSource = { ...source, id: "later", date: "2026-11-29" };
  const update = { proposals: [{ kind: "update", taskId: before.id, owner: "Ava", priority: "high", priorityReason: "Explicit priority.", quote: followUp }], questions: [] };
  const verified = verifyReconciliation(update, [edited], [source], nextSource, followUp);
  const [next] = applyConfirmedProposals([edited], nextSource, followUp, verified, () => "unexpected");
  const saved = workspaceSchema.parse(JSON.parse(JSON.stringify({ tasks: [next], sources: [source, nextSource], resolved: {}, includesSampleData: false }))).tasks[0];
  assert.equal(saved.owner, "Ava");
  assert.equal(saved.priority, "low");
  assert.equal(saved.reviewRecommended, false);
  assert.equal(saved.evidence.length, 2);
  assert.equal(undoTaskChange(saved).owner, undefined);
  assert.equal(undoTaskChange(saved).reviewRecommended, true);
});
