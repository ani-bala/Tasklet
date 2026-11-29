import assert from "node:assert/strict";
import test from "node:test";
import { applyDemoSubmission, applyDemoSubmissions, demoLeader, demoStrategyId, demoSubmissions } from "./demo-submissions.ts";
import { editTask, undoTaskChange, validateProposals } from "./task-records.ts";
import { getDailySummary } from "./daily-summary.ts";

const [slack, sync] = demoSubmissions;
const first = applyDemoSubmission([], slack);
const second = applyDemoSubmissions([]);
const strategy = second.find(({ id }) => id === demoStrategyId);
const approval = second.find(({ id }) => id === "demo-holiday-approval");

test("Slack creates three unique tasks and one approval for Pay", () => {
  assert.equal(demoLeader.name, "Pay");
  assert.deepEqual(first.map(({ title, owner, status, dueDate, priority }) => [title, owner, status, dueDate, priority]), [
    ["Finalize holiday marketing campaign strategy", "Mary", "in_progress", "2026-12-01", "high"],
    ["Complete holiday campaign ad copies", "Jordan", "in_progress", "2026-12-03", undefined],
    ["Approve proceeding with campaign ad copies", "Pay", "open", "2026-11-30", undefined],
  ]);
  assert.equal(new Set(first.map(({ id }) => id)).size, 3);
  assert.equal(approval.needsInputReason, "Requested by Jordan");
  assert.equal(first.every(({ evidence }) => evidence.every(({ quote }) => slack.note.includes(quote))), true);
});

test("the quick sync adds only John's high-priority supplier follow-up", () => {
  assert.equal(second.length, 4);
  assert.equal(new Set(second.map(({ id }) => id)).size, 4);
  assert.deepEqual(second.slice(0, 3), first);
  const supplier = second.at(-1);
  assert.deepEqual([supplier.title, supplier.owner, supplier.status, supplier.dueDate, supplier.priority, supplier.needsInputReason],
    ["Follow up on supplier issue", "John", "open", "2026-12-01", "high", undefined]);
  assert.equal(sync.note.includes(supplier.evidence[0].quote), true);
});

test("editing the strategy from High to Low keeps four tasks, evidence and one approval", () => {
  const edited = editTask(strategy, { title: strategy.title, priority: "low" });
  const board = second.map((task) => task.id === edited.id ? edited : task);
  assert.deepEqual([edited.id, edited.owner, edited.dueDate, edited.priority], [demoStrategyId, "Mary", "2026-12-01", "low"]);
  assert.deepEqual(edited.evidence, strategy.evidence);
  assert.deepEqual(undoTaskChange(edited), strategy);
  assert.strictEqual(board.find(({ id }) => id === approval.id), approval);
  assert.deepEqual([first, second, board].map(tasks => {
    const { outstanding, high, decisions } = getDailySummary(tasks, "2026-11-28", {}).counts;
    return [outstanding, high, decisions];
  }), [[3, 1, 1], [4, 2, 1], [4, 1, 1]]);
});

test("review is non-mutating and duplicate or unresolved submissions fail safely", () => {
  const before = structuredClone(first);
  assert.equal(validateProposals(sync.response, first, sync.note).success, true);
  assert.throws(() => applyDemoSubmission(first, slack), /already been applied/);
  assert.throws(() => applyDemoSubmission(second, sync), /already been applied/);
  assert.throws(() => applyDemoSubmission(first, {
    ...sync, response: { ...sync.response, questions: ["Who should contact the supplier?"] },
  }), /clarification/);
  assert.deepEqual(first, before);
});

test("replaying the demo starts fresh and reproduces the same task IDs", () => {
  assert.deepEqual(applyDemoSubmissions([]), second);
});

test("one combined confirmation attaches both sources and rejects repeats or invalid batches", () => {
  const initial = [];
  const confirmed = applyDemoSubmissions(initial);
  assert.deepEqual(confirmed.map(({ evidence }) => evidence[0].sourceId), [slack.source.id, slack.source.id, slack.source.id, sync.source.id]);
  assert.throws(() => applyDemoSubmissions(confirmed), /already been applied/);
  const invalid = { ...sync, note: "Missing supplier evidence." };
  assert.throws(() => applyDemoSubmissions(initial, [slack, invalid]));
  assert.deepEqual(initial, []);
  assert.deepEqual(confirmed, second);
});
