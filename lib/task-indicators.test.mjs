import test from "node:test";
import assert from "node:assert/strict";
import { taskIndicators, statusLabels } from "./task-indicators.ts";
import { applyConfirmedProposals, editTask, workspaceSchema } from "./task-records.ts";

const today = "2026-11-28";
const task = { id: "x", title: "Confirm stock", status: "open", evidence: [] };

test("all workflow states have visible labels and a semantic tone", () => {
  for (const [status, label] of Object.entries(statusLabels)) {
    assert.equal(taskIndicators({ ...task, status }, today).status.label, label);
    assert.match(taskIndicators({ ...task, status }, today).status.tone, /^text-/);
  }
});

test("deadlines reflect the calendar and closed tasks never appear overdue or due today", () => {
  for (const [dueDate, label] of [["2026-11-27", "Overdue · Nov 27"], [today, "Due today"], ["2026-11-30", "Due Nov 30"]]) {
    assert.equal(taskIndicators({ ...task, dueDate }, today).deadline.label, label);
    for (const status of ["completed", "cancelled"]) {
      assert.doesNotMatch(taskIndicators({ ...task, dueDate, status }, today).deadline.label, /overdue|due today/i);
    }
  }
});

test("confirmed and edited personal tasks keep their indicators through workspace serialization", () => {
  const note = "Stock is blocked until Anisha approves it.";
  const source = { id: "s", date: today, label: "Chat" };
  const tasks = applyConfirmedProposals([], source, note, {
    proposals: [{ kind: "create", title: task.title, quote: note, status: "blocked", dueDate: today,
      decisionMaker: "Anisha", waitingOnLeader: true, needsClarification: true }], questions: [],
  }, () => task.id);
  const workspace = workspaceSchema.parse(JSON.parse(JSON.stringify({ tasks, sources: [source], resolved: {}, includesSampleData: false })));
  const current = workspace.tasks[0];
  assert.deepEqual(taskIndicators(current, today, { name: "Anisha" }).flags.map(x => x.label), ["Waiting on You", "Needs Clarification"]);
  assert.deepEqual(taskIndicators(current, today, { name: "Jordan" }).flags.map(x => x.label), ["Needs Clarification"]);
  assert.deepEqual(taskIndicators(current, today, { name: "Anisha" }, true).flags.map(x => x.label), ["Needs Clarification"]);
  const updated = editTask(current, { title: current.title, status: "completed", dueDate: "2026-11-27" });
  assert.deepEqual(taskIndicators(updated, today, { name: "Anisha" }).flags, []);
  assert.equal(taskIndicators(updated, today).deadline.label, "Nov 27");
});
