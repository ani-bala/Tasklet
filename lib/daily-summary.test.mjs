import assert from "node:assert/strict";
import test from "node:test";
import { getDailySummary } from "./daily-summary.ts";
import { applyDemoSubmission, demoSubmissions, demoStrategyId } from "./demo-submissions.ts";
import { editTask, undoTaskChange } from "./task-records.ts";

const today = "2026-11-27";
const tasks = [
  { id: "a", status: "open", priority: "high", dueDate: today },
  { id: "b", status: "blocked", priority: "high", dueDate: "2026-11-26" },
  { id: "c", status: "in_progress", priority: "high", needsInputReason: "Approve budget" },
  { id: "d", status: "open", priority: "medium", needsInputReason: "Review targets" },
];
const summary = (board = tasks, resolved = {}) => getDailySummary(board, today, resolved);
const changed = (id, fields) => tasks.map((task) => task.id === id ? { ...task, ...fields } : task);

test("priority, involvement, blocks, open status and overdue dates are independent", () => {
  const result = summary();
  assert.deepEqual(result.counts, { outstanding: 4, high: 3, decisions: 2, blocked: 1, open: 2, overdue: 1 });
  assert.equal(result.headline, "You have 3 high-priority tasks, 2 decisions for you, and 1 blocked task.");
  assert.equal(result.detail, "2 open tasks. 1 overdue task.");
});

test("completing a high-priority task and editing priority both decrease the active high count", () => {
  assert.equal(summary(changed("a", { status: "completed" })).counts.high, 2);
  assert.equal(summary(changed("c", { priority: "low" })).counts.high, 2);
  assert.equal(summary(changed("c", { priority: "low" })).counts.decisions, 2);
});

test("resolving involvement and unblocking are independent changes", () => {
  const resolved = summary(tasks, { d: true });
  assert.equal(resolved.counts.decisions, 1);
  assert.equal(resolved.counts.blocked, 1);
  assert.match(resolved.headline, /1 decision for you/);
  const unblocked = summary(changed("b", { status: "open" }));
  assert.equal(unblocked.counts.blocked, 0);
  assert.equal(unblocked.counts.high, 3);
  assert.equal(unblocked.counts.open, 3);
  assert.equal(unblocked.counts.overdue, 1);
});

test("demo submissions, manual reprioritization, resolving input and Undo recalculate the board", () => {
  const first = applyDemoSubmission([], demoSubmissions[0]);
  assert.equal(summary(first).headline, "You have 1 high-priority task and 1 decision for you.");
  const second = applyDemoSubmission(first, demoSubmissions[1]);
  assert.equal(summary(second).counts.outstanding, 4);
  assert.equal(summary(second).counts.high, 2);
  const strategy = second.find(({ id }) => id === demoStrategyId);
  const edited = editTask(strategy, { title: strategy.title, priority: "low" });
  const final = second.map((task) => task.id === edited.id ? edited : task);
  assert.equal(summary(final).counts.outstanding, 4);
  assert.equal(summary(final).counts.high, 1);
  assert.equal(summary(final).counts.decisions, 1);
  assert.equal(summary(final, { "demo-holiday-approval": true }).counts.decisions, 0);
  assert.equal(undoTaskChange(edited).priority, "high");
});

test("an empty board and an all-complete or cancelled board get distinct friendly messages", () => {
  const empty = summary([]);
  assert.equal(empty.headline, "Your board is clear. New tasks will show up here.");
  const closed = summary(tasks.map((task, index) => ({ ...task, status: index === 0 ? "cancelled" : "completed" })));
  assert.equal(closed.headline, "You’re all caught up. No outstanding tasks.");
  assert.deepEqual(closed.counts, { outstanding: 0, high: 0, decisions: 0, blocked: 0, open: 0, overdue: 0 });
  assert.equal(closed.detail, "");
});
