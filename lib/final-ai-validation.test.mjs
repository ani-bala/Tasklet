import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/process/route.ts";
import { getDailySummary } from "./daily-summary.ts";
import { confirmWorkspaceUpdate, editTask, undoTaskChange, workspaceSchema } from "./task-records.ts";

const origin = "http://127.0.0.1:3000";

const standard = {
  name: "Launch budget",
  preferences: {
    name: "John", role: "Head of Operations", teams: "Product, Finance, Client Services",
    focus: "Product launch and client delivery", decisions: "Budget approvals, business priorities",
    goal: "Successful launch, timely delivery, customer satisfaction",
  },
  first: {
    date: "2026-11-29", taskDate: "2026-12-01", owner: "Alex", title: "Finalize launch budget",
    notes: "Alex: I'm almost done with the launch budget. I need your approval ASAP to finalize it by Dec 1. It's urgent.\n\nJohn: Sure, I'll review it today.",
  },
  second: {
    date: "2026-11-30", movedDate: "2026-12-10", newTaskDate: "2026-12-02", otherOwner: "Daniel",
    urgent: "Prepare for client delivery meeting", important: "Prepare customer onboarding plan",
    notes: "Alex: The launch budget is now due Dec 10, so it can wait. I'm preparing for an urgent client delivery meeting on Dec 2.\n\nDaniel: I'm working on the customer onboarding plan, due Wednesday. It's important but not urgent. Client meeting prep comes first.",
  },
};

const equivalent = {
  name: "Warehouse staffing",
  preferences: {
    name: "Morgan", role: "Warehouse manager", teams: "Dispatch, Facilities",
    focus: "Site opening and reliable dispatch", decisions: "Staffing authorization",
    goal: "On-time shipments and a safe site opening",
  },
  first: {
    date: "2026-11-19", taskDate: "2026-11-23", owner: "Samira", title: "Finalize dock staffing roster",
    notes: "Samira - The dock staffing roster is nearly ready. I need your sign-off to send it by Nov 23. This is time-sensitive.\n\nMorgan — I'll review it today.",
  },
  second: {
    date: "2026-11-20", movedDate: "2026-11-30", newTaskDate: "2026-11-24", otherOwner: "Reed",
    urgent: "Prepare the carrier briefing", important: "Update the safety checklist",
    notes: "Samira— The dock staffing roster moved to Nov 30, so it can wait. I'm preparing the urgent carrier briefing by Nov 24.\n\nReed - I'm updating the safety checklist by Tuesday. It's important, but the carrier briefing comes first.",
  },
};

async function replay(t, fixture, overriddenPriority) {
  const { first, second, preferences } = fixture;
  const empty = { tasks: [], sources: [], resolved: {}, includesSampleData: false };
  const submit = (entry, type, board) => POST(new Request(origin + "/api/process", {
    method: "POST", headers: { host: "127.0.0.1:3000", origin },
    body: JSON.stringify({
      input: { type, date: entry.date, name: "", team: "", project: "", targetDeadline: "", notes: entry.notes },
      tasks: board.tasks, sources: board.sources, preferences, clarifications: [],
    }),
  }));
  const mock = t.mock.method(globalThis, "fetch", async (_url, options) => {
    const { messages } = JSON.parse(options.body);
    const context = JSON.parse(messages[1].content);
    assert.deepEqual(context.preferences, preferences);
    const { passages } = context;
    const idsFor = (name) => passages.filter(({ speaker }) => speaker === name).map(({ id }) => id);
    const dateFor = (name, day) => passages.find(({ speaker, calendarDates }) =>
      speaker === name && calendarDates.includes(day)).id;

    if (context.input.date === first.date) {
      assert.deepEqual(context.tasks, []);
      return Response.json({ result: { response: { questions: [], proposals: [{
        kind: "create", title: first.title, owner: first.owner, decisionMaker: preferences.name,
        status: "blocked", priority: "high", priorityReason: "Urgent work deadline and outstanding sign-off",
        needsInputReason: "Review and approve the work so the owner can finish",
        dueDate: first.taskDate, datePassageId: dateFor(first.owner, first.taskDate),
        reviewDueDate: first.date, reviewDatePassageId: dateFor(preferences.name, first.date),
        passageIds: [...idsFor(first.owner), ...idsFor(preferences.name)],
      }] } } });
    }

    assert.equal(context.input.date, second.date);
    assert.equal(context.tasks.length, 1);
    const [existing] = context.tasks;
    assert.equal(existing.owner, first.owner);
    assert.equal(existing.decisionMaker, preferences.name);
    assert.equal(existing.reviewDueDate, first.date);
    assert.equal(existing.status, "blocked");
    assert.equal(existing.sources[0].label, "Chat messages");
    const moved = dateFor(first.owner, second.movedDate);
    const urgent = dateFor(first.owner, second.newTaskDate);
    const important = dateFor(second.otherOwner, second.newTaskDate);
    return Response.json({ result: { response: { questions: [], proposals: [
      { kind: "update", taskId: existing.id, dueDate: second.movedDate, datePassageId: moved, passageIds: [moved],
        priority: "low", priorityReason: "Later deadline and more pressing work take precedence" },
      { kind: "create", title: second.urgent, owner: first.owner, dueDate: second.newTaskDate, datePassageId: urgent,
        passageIds: [urgent], status: "in_progress", priority: "high", priorityReason: "Urgent work supports the leader's delivery goal" },
      { kind: "create", title: second.important, owner: second.otherOwner, dueDate: second.newTaskDate, datePassageId: important,
        passageIds: idsFor(second.otherOwner), status: "in_progress", priority: "medium", priorityReason: "Important work follows the urgent preparation" },
    ] } } });
  });

  const confirm = (board, input, response, id) =>
    confirmWorkspaceUpdate(board, board, response.source, input.notes, response.output, id);
  const firstReply = await submit(first, "chat", empty);
  assert.equal(firstReply.status, 200);
  const firstResult = await firstReply.json();
  assert.equal(firstResult.withheld, 0);
  assert.deepEqual(firstResult.output.questions, []);
  assert.deepEqual(empty.tasks, []);
  let board = confirm(empty, first, firstResult, () => "blocked-work");
  assert.equal(board.tasks.length, 1);
  const initial = board.tasks[0];
  assert.deepEqual(
    [initial.id, initial.title, initial.owner, initial.decisionMaker, initial.status, initial.dueDate, initial.reviewDueDate, initial.priority],
    ["blocked-work", first.title, first.owner, preferences.name, "blocked", first.taskDate, first.date, "high"],
  );
  assert.equal(initial.waitingOnLeader, true);
  assert.match(initial.needsInputReason, /approve/i);
  assert.equal(getDailySummary(board.tasks, first.date, board.resolved).counts.decisions, 1);
  assert.ok(initial.evidence.every(({ quote }) => first.notes.includes(quote)));
  assert.ok(initial.evidence.some(({ quote }) => quote.includes("review it today")));
  assert.equal((await submit(first, "chat", board)).status, 409);

  if (overriddenPriority) {
    board = { ...board, tasks: [editTask(initial, { title: initial.title, priority: overriddenPriority })] };
  }
  const before = board.tasks[0];
  const secondReply = await submit(second, "scheduled", board);
  assert.equal(secondReply.status, 200);
  const secondResult = await secondReply.json();
  assert.equal(secondResult.withheld, 0);
  assert.deepEqual(secondResult.output.questions, []);
  assert.deepEqual(secondResult.output.proposals.map(({ kind }) => kind), ["update", "create", "create"]);
  assert.deepEqual(board.tasks, [before]);

  const taskIds = ["urgent", "important"].values();
  const final = confirm(board, second, secondResult, () => taskIds.next().value);
  const [budget, urgent, important] = final.tasks;
  assert.deepEqual(final.tasks.map(({ id }) => id), ["blocked-work", "urgent", "important"]);
  assert.deepEqual(final.tasks.map(({ owner, dueDate, status, priority }) => [owner, dueDate, status, priority]), [
    [first.owner, second.movedDate, "blocked", overriddenPriority ?? "low"],
    [first.owner, second.newTaskDate, "in_progress", "high"],
    [second.otherOwner, second.newTaskDate, "in_progress", "medium"],
  ]);
  for (const field of ["decisionMaker", "reviewDueDate", "waitingOnLeader", "needsInputReason"]) {
    assert.equal(budget[field], initial[field]);
  }
  assert.equal(getDailySummary(final.tasks, second.date, final.resolved).counts.decisions, 1);
  assert.ok([urgent, important].every(({ priorityReason }) => priorityReason));
  assert.equal(Boolean(budget.priorityReason), !overriddenPriority);
  assert.deepEqual(budget.evidence.slice(0, initial.evidence.length), initial.evidence);
  assert.deepEqual(final.sources.map(({ label }) => label), ["Chat messages", "Scheduled meeting"]);
  assert.ok([budget.evidence.at(-1), ...urgent.evidence, ...important.evidence].every(({ quote }) => second.notes.includes(quote)));
  assert.equal(budget.latestChange.before.dueDate, first.taskDate);
  assert.equal(budget.latestChange.before.priority, before.priority);
  const undone = undoTaskChange(budget);
  assert.deepEqual([undone.id, undone.dueDate, undone.priority, undone.reviewDueDate],
    [budget.id, first.taskDate, before.priority, first.date]);
  assert.deepEqual(undone.evidence, budget.evidence);
  const saved = JSON.parse(JSON.stringify(final));
  assert.deepEqual(workspaceSchema.parse(saved), saved);
  assert.equal((await submit(second, "scheduled", final)).status, 409);
  assert.equal(mock.mock.callCount(), 2);
  t.diagnostic(JSON.stringify({
    provider: "mock",
    first: firstResult.output,
    second: secondResult.output,
    final: final.tasks.map(({ id, owner, dueDate, reviewDueDate, status, priority }) => ({ id, owner, dueDate, reviewDueDate, status, priority })),
    confirmedReplay: 409,
  }));
}

test("protected reconciliation preserves one approval and reorders work across consecutive notes", async (t) => {
  const previousEnv = { ...process.env };
  try {
    process.env.NODE_ENV = "development";
    process.env.CLOUDFLARE_ACCOUNT_ID = "0".repeat(32);
    process.env.CLOUDFLARE_API_TOKEN = "mock-test-only";
    for (let run = 1; run <= 3; run++) {
      await t.test(`supplied fixture, offline run ${run}`, (child) => replay(child, standard));
    }
    await t.test("equivalent fixture with new speakers, labels and dates", (child) => replay(child, equivalent));
    await t.test("manual priority override survives reduced urgency", (child) => replay(child, standard, "medium"));
  } finally {
    process.env = previousEnv;
  }
});
