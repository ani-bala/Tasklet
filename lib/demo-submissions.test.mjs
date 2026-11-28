import assert from "node:assert/strict";
import test from "node:test";
import { applyConfirmedProposals, validateProposals } from "./task-records.ts";
import { demoSubmissions, demoTaskId } from "./demo-submissions.ts";

const [standup, slack] = demoSubmissions;
const apply = (tasks, submission) =>
  applyConfirmedProposals(tasks, submission.source, submission.note, submission.response, () => demoTaskId);

test("Day 1 creates Ravi’s task and Day 2 updates its existing ID with both quotes", () => {
  const first = apply([], standup);
  assert.equal(first.length, 1);
  assert.equal(first[0].id, demoTaskId);
  assert.equal(first[0].owner, "Ravi");
  assert.equal(first[0].dueDate, "2026-11-27");

  const unrelated = { id: "other", title: "Review weekly sales", status: "open", evidence: [] };
  const board = [first[0], unrelated];
  const second = apply(board, slack);
  assert.equal(second.length, 2);
  assert.equal(second[0].id, demoTaskId);
  assert.equal(second[0].owner, "Priya");
  assert.equal(second[0].dueDate, "2026-11-30");
  assert.equal(second[0].latestChange.before.owner, "Ravi");
  assert.equal(second[0].latestChange.before.dueDate, "2026-11-27");
  assert.deepEqual(second[0].evidence, [
    { sourceId: standup.source.id, quote: standup.note },
    { sourceId: slack.source.id, quote: slack.note },
  ]);
  assert.strictEqual(second[1], unrelated);
  assert.equal(board[0].owner, "Ravi");
});

test("review alone leaves the board unchanged, and replaying a source is rejected", () => {
  const board = apply([], standup);
  const before = structuredClone(board);
  assert.equal(validateProposals(slack.response, board, slack.note).success, true);
  assert.deepEqual(board, before);
  assert.throws(() => apply(board, standup), /already been applied/);
  assert.deepEqual(board, before);
});

test("an invalid update or an unresolved clarification leaves the original board intact", () => {
  const board = apply([], standup);
  const before = structuredClone(board);
  assert.throws(() => apply([], slack), /could not be validated/);
  assert.throws(() => apply(board, {
    ...slack,
    response: { ...slack.response, questions: ["Which customer complaint?"] },
  }), /clarification/);
  assert.deepEqual(board, before);
});

test("Day 3 records unknowns, assigning an owner resolves only ownership, and Undo restores it", async () => {
  const { editTask, undoTaskChange } = await import("./task-records.ts");
  const [,, sync] = demoSubmissions;
  const existing = apply(apply([], standup), slack);
  const board = applyConfirmedProposals(existing, sync.source, sync.note, sync.response, () => "demo-supplier-issue");
  const supplier = board[1];
  assert.strictEqual(board[0], existing[0]);
  assert.equal(supplier.owner, undefined);
  assert.equal(supplier.dueDate, undefined);
  assert.equal(supplier.needsInputFor, "owner");
  assert.equal(supplier.needsClarification, true);
  const assigned = editTask(supplier, { title: supplier.title, owner: "Alex", dueDate: undefined });
  assert.equal(assigned.owner, "Alex");
  assert.equal(assigned.needsInputReason, undefined);
  assert.equal(assigned.dueDate, undefined);
  assert.equal(assigned.needsClarification, true);
  assert.deepEqual(undoTaskChange(assigned), supplier);
  const edited = editTask(assigned, { title: "Call the supplier", owner: "Alex", dueDate: "2026-12-01" });
  assert.equal(edited.needsClarification, undefined);
  assert.equal(edited.dueDate, "2026-12-01");
  assert.deepEqual(undoTaskChange(edited).evidence, supplier.evidence);
});

test("undoing the Day 2 update restores Ravi and Friday while retaining both source quotes", async () => {
  const { undoTaskChange } = await import("./task-records.ts");
  const current = apply(apply([], standup), slack)[0];
  const restored = undoTaskChange(current);
  assert.equal(restored.id, demoTaskId);
  assert.equal(restored.owner, "Ravi");
  assert.equal(restored.dueDate, "2026-11-27");
  assert.deepEqual(restored.evidence, current.evidence);
  assert.equal(restored.latestChange, undefined);
});
