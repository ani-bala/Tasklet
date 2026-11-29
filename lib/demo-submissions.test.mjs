import assert from "node:assert/strict";
import test from "node:test";
import { applyDemoSubmission, demoLeader, demoSubmissions, demoTaskId } from "./demo-submissions.ts";
import { editTask, undoTaskChange, validateProposals } from "./task-records.ts";
import { getDailySummary } from "./daily-summary.ts";

const [slack, standup, sync] = demoSubmissions;
const first = applyDemoSubmission([], slack);
const second = applyDemoSubmission(first, standup);
const third = applyDemoSubmission(second, sync);
const adCopies = (tasks) => tasks.find(({ id }) => id === demoTaskId);
const approval = (tasks) => tasks.find(({ id }) => id === "demo-holiday-approval");

test("Day 1 creates three tasks and Pay owns only one approval", () => {
  assert.equal(demoLeader.name, "Pay");
  assert.deepEqual(first.map(({ title, owner, status, dueDate, priority }) => [title, owner, status, dueDate, priority]), [
    ["Finalize holiday marketing campaign strategy", "Mary", "in_progress", "2026-12-01", "high"],
    ["Complete holiday campaign ad copies", "Jordan", "in_progress", "2026-12-03", undefined],
    ["Approve proceeding with campaign ad copies", "Pay", "open", "2026-11-30", undefined],
  ]);
  assert.equal(new Set(first.map(({ id }) => id)).size, 3);
  assert.equal(approval(first).needsInputReason, "Requested by Jordan");
});

test("Day 2 updates Jordan’s existing task, retains both sources and adds two tasks", () => {
  const updated = adCopies(second);
  assert.equal(second.length, 5);
  assert.equal(new Set(second.map(({ id }) => id)).size, 5);
  assert.deepEqual([updated.id, updated.owner, updated.status, updated.dueDate, updated.priority],
    [demoTaskId, "Jordan", "in_progress", "2026-12-03", "medium"]);
  assert.deepEqual(updated.evidence.map(({ sourceId }) => sourceId), [slack.source.id, standup.source.id]);
  assert.strictEqual(approval(second), approval(first));
  assert.strictEqual(second[0], first[0]);
  assert.deepEqual(second.slice(3).map(({ title, owner, status, dueDate, priority }) => [title, owner, status, dueDate, priority]), [
    ["Prepare Verizon campaign report", "Jordan", "in_progress", "2026-12-02", "high"],
    ["Attend new product launch event", "Pay", "open", "2026-12-03", "high"],
  ]);
});

test("Day 3 leaves five prior tasks and the one approval intact, and a fresh run replays exactly", () => {
  assert.equal(third.length, 6);
  assert.equal(new Set(third.map(({ id }) => id)).size, 6);
  second.forEach((task, index) => assert.strictEqual(third[index], task));
  const supplier = third.at(-1);
  assert.deepEqual([supplier.title, supplier.owner, supplier.status, supplier.dueDate, supplier.priority, supplier.needsInputReason],
    ["Follow up on supplier issue", "John", "open", "2026-12-01", "high", undefined]);
  for (const [tasks, totals] of [[first, [3, 1]], [second, [5, 3]], [third, [6, 4]]]) {
    const { outstanding, high, decisions } = getDailySummary(tasks, "2026-11-28", {}).counts;
    assert.deepEqual([outstanding, high, decisions], [...totals, 1]);
  }
  assert.deepEqual(third.map(({ priority }) => priority).toSorted(), ["high", "high", "high", "high", "medium", undefined]);
  assert.deepEqual(demoSubmissions.reduce(applyDemoSubmission, []), third);
});

test("review never changes a board and duplicate, missing-target and unresolved updates fail safely", () => {
  const before = structuredClone(first);
  assert.equal(validateProposals(standup.response, first, standup.note).success, true);
  assert.throws(() => applyDemoSubmission(first, slack), /already been applied/);
  assert.throws(() => applyDemoSubmission([], standup), /could not be validated/);
  assert.throws(() => applyDemoSubmission(first, {
    ...standup, response: { ...standup.response, questions: ["Which ad copies?"] },
  }), /clarification/);
  assert.deepEqual(first, before);
});

test("Undo restores the original priority, keeps both sources and preserves edit behavior", () => {
  const updated = adCopies(third);
  const restored = undoTaskChange(updated);
  assert.equal(restored.id, demoTaskId);
  assert.equal(restored.priority, undefined);
  assert.equal(restored.owner, "Jordan");
  assert.deepEqual(restored.evidence, updated.evidence);
  const supplier = third.at(-1);
  assert.deepEqual(undoTaskChange(editTask(supplier, { title: supplier.title, owner: "Alex" })), supplier);
  assert.throws(() => applyDemoSubmission(third, sync), /already been applied/);
});
