import assert from "node:assert/strict";
import test from "node:test";
import { reviewReferencedOutput, sourcePassages } from "./source-reconciliation.ts";
import { confirmWorkspaceUpdate, validateProposals } from "./task-records.ts";

const notes = "Inez: yep, i can check it.\r\n\r\nNora: Tuesday would work for the delivery.\nInez: Please leave the west access gate alone.";
const incoming = { id: "new", label: "Chat messages", date: "2026-11-28" };
const task = { id: "delivery", title: "Check delivery", owner: "Inez", status: "open", priority: "low", priorityOverridden: true, evidence: [] };
const context = { notes, passages: sourcePassages(notes), incoming, tasks: [task], sources: [] };

test("speaker labels with colons, hyphens or dashes stay attached to exact source sentences", () => {
  for (const label of ["Alex:", "Alex -", "Alex-", "Alex –", "Alex—"]) {
    const line = `${label} I'm almost done with the launch budget.`;
    const passages = sourcePassages(`${line} I need your approval.\n\nJohn: Sure, I'll review it today.`);
    assert.deepEqual(passages.map(({ speaker }) => speaker), ["Alex", "Alex", "John"]);
    assert.deepEqual(passages.map(({ text }) => text), [line, "I need your approval.", "John: Sure, I'll review it today."]);
  }
  assert.equal(sourcePassages("Mary-Jane - I'll finish the budget.")[0].speaker, "Mary-Jane");
  assert.equal(sourcePassages("The report is due by mid-week.")[0].speaker, undefined);
});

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

test("deadline recovery leaves another speaker's review date and conflicting dates unset", () => {
  for (const [transcript, passageIds] of [
    ["Inez: I'm drafting the report.\nNora: I'll review it by December 1.", [1, 2]],
    ["Inez: I'll draft the report by December 1. I could send it by December 3.", [1, 2]],
    ["Inez: I'm drafting the report. I'll send it by December 1.", [1]],
  ]) {
    const { output } = reviewReferencedOutput({ questions: [], proposals: [
      { kind: "create", title: "Draft report", owner: "Inez", passageIds },
    ] }, { ...context, notes: transcript, passages: sourcePassages(transcript) });
    assert.equal(output.proposals.length, 1);
    assert.equal(output.proposals[0].dueDate, undefined);
  }
});

test("the named reviewer's cited date cannot replace the task deadline", () => {
  const transcript = "Inez: I'll deliver the report by December 1.\nNora: I'll review it today.";
  const request = { kind: "create", title: "Deliver report", owner: "Inez", decisionMaker: "Nora",
    status: "blocked", passageIds: [1, 2], reviewDatePassageId: 2, reviewDueDate: incoming.date };
  const input = { ...context, notes: transcript, passages: sourcePassages(transcript) };
  const swapped = reviewReferencedOutput({ questions: [], proposals: [{ ...request, dueDate: incoming.date, datePassageId: 2 }] }, input);
  assert.equal(swapped.output.proposals[0].dueDate, undefined);
  assert.equal(swapped.output.proposals[0].reviewDueDate, incoming.date);
  const wrongSpeaker = reviewReferencedOutput({ questions: [], proposals: [{ ...request, reviewDatePassageId: 1, reviewDueDate: "2026-12-01" }] }, input);
  assert.equal(wrongSpeaker.output.proposals[0].reviewDueDate, undefined);
  assert.equal(wrongSpeaker.output.proposals[0].dueDate, "2026-12-01");
  assert.equal(swapped.withheld, 1);
  assert.equal(wrongSpeaker.withheld, 1);
});

test("work reported by a speaker stays with the named owner, including explicit handoffs", () => {
  const transcript = "Alex - Emma is working on the budget.\nAlex: Jordan will take over the delivery check from Inez.";
  const { output, withheld } = reviewReferencedOutput({ questions: [], proposals: [
    { kind: "create", title: "Finalize budget", owner: "Emma", passageIds: [1] },
    { kind: "update", taskId: "delivery", owner: "Jordan", passageIds: [2] },
  ] }, { ...context, notes: transcript, passages: sourcePassages(transcript) });
  const board = { tasks: [task], sources: [], resolved: {}, includesSampleData: false };
  const next = confirmWorkspaceUpdate(board, board, incoming, transcript, output, () => "budget");
  assert.equal(withheld, 0);
  assert.deepEqual(next.tasks.map(({ id, owner }) => [id, owner]), [["delivery", "Jordan"], ["budget", "Emma"]]);
  assert.equal(next.tasks[0].priority, "low");
  assert.equal(board.tasks[0].owner, "Inez");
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
