import assert from "node:assert/strict";
import test from "node:test";
import { reviewReferencedOutput, sourcePassages } from "./source-reconciliation.ts";
import { confirmWorkspaceUpdate, validateProposals } from "./task-records.ts";

const notes = "Inez: yep, i can check it.\r\n\r\nNora: Tuesday would work for the delivery.\nInez: Please leave the west access gate alone.";
const incoming = { id: "new", label: "Chat messages", date: "2026-11-28" };
const task = { id: "delivery", title: "Check delivery", owner: "Inez", status: "open", priority: "low", priorityOverridden: true, evidence: [] };
const context = { notes, passages: sourcePassages(notes), incoming, tasks: [task], sources: [] };

test("source references store exact text from multiple passages and enforce confirmation", () => {
  const review = reviewReferencedOutput({ questions: [], proposals: [{
    kind: "update", taskId: "delivery", passageIds: [2, 1], datePassageId: 2, dueDate: "2026-12-01", priority: "high",
  }] }, context);
  assert.equal(context.passages[0].text, "Inez: yep, i can check it.");
  assert.equal(review.withheld, 0);
  assert.deepEqual(review.output.proposals[0].supportingQuotes, [context.passages[0].text]);
  const board = { tasks: [task], sources: [], resolved: {}, includesSampleData: false };
  const next = confirmWorkspaceUpdate(board, board, incoming, notes, review.output, () => "unexpected");
  assert.equal(next.tasks[0].id, task.id);
  assert.equal(next.tasks[0].priority, "low");
  assert.equal(next.tasks[0].dueDate, "2026-12-01");
  assert.equal(board.tasks[0].dueDate, undefined);
  assert.deepEqual(next.tasks[0].evidence.map(({ quote }) => quote), [context.passages[1].text, context.passages[0].text]);
  assert.throws(() => confirmWorkspaceUpdate(next, next, incoming, notes, review.output, () => "unexpected"), /already been applied/);
  assert.equal(validateProposals({
    questions: [], proposals: [{ ...review.output.proposals[0], supportingQuotes: ["invented text"] }],
  }, [task], notes).success, false);
});

test("malformed rows and conflicting updates do not block independent supported changes", () => {
  const { output, withheld } = reviewReferencedOutput({ questions: [], proposals: [
    { kind: "update", taskId: "delivery", passageIds: [2], owner: "Nora" },
    { kind: "update", taskId: "delivery", passageIds: [1], owner: "Inez" },
    { kind: "create", title: "Fictional work", passageIds: [999] },
    { kind: "create", title: "Inspect delivery", owner: "Inez", passageIds: [1], dueDate: "2026-12-02", datePassageId: 1 },
  ] }, context);
  assert.equal(withheld, 4);
  assert.deepEqual(output.proposals.map(({ title, dueDate }) => [title, dueDate]), [["Inspect delivery", undefined]]);
});

test("invalid questions cannot authorize the update they call into doubt or suppress independent work", () => {
  const { output } = reviewReferencedOutput({
    questions: [{ question: "Which delivery?", candidateIds: ["delivery"], passageId: 999 }],
    proposals: [
      { kind: "update", taskId: "delivery", status: "completed", passageIds: [2] },
      { kind: "create", title: "Check paperwork", passageIds: [1] },
    ],
  }, context);
  assert.deepEqual(output.proposals.map(({ title }) => title), ["Check paperwork"]);
  assert.deepEqual(output.questions, []);
});

test("unknown task IDs and malformed envelopes fail safely", () => {
  assert.throws(() => reviewReferencedOutput({ proposals: [] }, context));
  const review = reviewReferencedOutput({
    questions: [], proposals: [{ kind: "update", taskId: "unknown", status: "completed", passageIds: [1] }],
  }, context);
  assert.equal(review.withheld, 1);
  assert.deepEqual(review.output.proposals, []);
});
