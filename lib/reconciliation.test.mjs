import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/process/route.ts";
import { verifyReconciliation } from "./reconciliation-policy.ts";
import { applyConfirmedProposals, confirmWorkspaceUpdate, rememberClarifications, undoTaskChange, workspaceSchema } from "./task-records.ts";
import { getDailySummary } from "./daily-summary.ts";

const note = "Eli takes the report. Open a launch checklist.";
const source = { id: "new", label: "Chat", date: "2026-11-28" };
const tasks = [
  { id: "report", title: "Publish report", owner: "Nora", dueDate: "2026-12-03", project: "Atlas", priority: "high", status: "open", evidence: [] },
  { id: "other", title: "Order stock", status: "open", evidence: [] },
];
const proposals = { proposals: [
  { kind: "update", taskId: "report", owner: "Eli", quote: "Eli takes the report." },
  { kind: "create", title: "Open a launch checklist", quote: "Open a launch checklist." },
], questions: [] };

test("confirmation of a mixed proposal preserves omitted fields and unrelated tasks", () => {
  const valid = verifyReconciliation(proposals, tasks, [], source, note);
  const next = applyConfirmedProposals(tasks, source, note, valid, () => "checklist");
  assert.deepEqual(next.map(({ id }) => id), ["report", "other", "checklist"]);
  assert.equal(next[0].owner, "Eli");
  for (const field of ["dueDate", "project", "priority", "status"]) assert.equal(next[0][field], tasks[0][field]);
  assert.strictEqual(next[1], tasks[1]);
  assert.equal(tasks[0].owner, "Nora");
});

test("unknown IDs and fabricated quotes are rejected; duplicates and stale sources get withheld", () => {
  for (const patch of [{ taskId: "unknown" }, { quote: "Fake quote" }]) {
    assert.throws(() => verifyReconciliation({ ...proposals, proposals: [{ ...proposals.proposals[0], ...patch }] }, tasks, [], source, note), /invalid_proposal/);
  }
  const stale = verifyReconciliation(proposals, [{ ...tasks[0], evidence: [{ sourceId: "later", quote: "Report is open" }] }], [{ ...source, id: "later", date: "2026-12-01" }], source, note);
  assert.deepEqual(stale.proposals.map(({ kind, title }) => [kind, title]), [["create", "Open a launch checklist"]]);
  assert.match(stale.questions[0].question, /newer update/);
  assert.equal(stale.questions[0].requiresNewSource, true);
  const duplicate = verifyReconciliation({ proposals: [{ kind: "create", title: "Publish report", project: "Atlas", quote: "Eli takes the report." }], questions: [] }, tasks, [], source, note);
  assert.equal(duplicate.proposals.length, 0);
  assert.match(duplicate.questions[0].question, /separate task/);
});

test("protected endpoint rejects public origins and handles provider outage, timeout and invalid JSON safely", async () => {
  const previousEnv = { ...process.env };
  const originalFetch = globalThis.fetch;
  const makeRequest = (origin = "http://127.0.0.1:3000") => new Request("http://127.0.0.1:3000/api/process", {
    method: "POST", headers: { host: "127.0.0.1:3000", origin },
    body: JSON.stringify({ input: { type: "chat", date: source.date, name: "", team: "", project: "", targetDeadline: "", notes: note }, tasks, sources: [], clarifications: [] }),
  });
  try {
    process.env.CLOUDFLARE_ACCOUNT_ID = "0".repeat(32);
    process.env.CLOUDFLARE_API_TOKEN = "test-only";
    globalThis.fetch = async () => { assert.fail("Provider called from an unprotected request"); };
    process.env.NODE_ENV = "production";
    assert.equal((await POST(makeRequest())).status, 404);
    process.env.NODE_ENV = "development";
    assert.equal((await POST(makeRequest("https://external.example"))).status, 404);

    for (const [errors, message] of [
      [[{ code: 4006, message: "private provider details" }], /Cloudflare.*daily AI quota.*midnight UTC/],
      [[], /too many AI requests.*try again in a moment/i],
    ]) {
      globalThis.fetch = async () => Response.json({ errors }, { status: 429 });
      const res = await POST(makeRequest());
      assert.equal(res.status, 429);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      const body = await res.json();
      assert.match(body.error, message);
      assert.match(body.error, /board is unchanged/);
      assert.doesNotMatch(body.error, /private provider details/);
      assert.equal(body.output, undefined);
    }

    for (const [failure, expected] of [
      [async () => new Response(null, { status: 503 }), 503],
      [async () => new Response(null, { status: 524 }), 504],
      [async () => { throw new DOMException("test", "TimeoutError"); }, 504],
      [async () => Response.json({ result: { response: "not JSON" } }), 502],
    ]) {
      globalThis.fetch = failure;
      const res = await POST(makeRequest());
      assert.equal(res.status, expected);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      const body = await res.json();
      assert.match(body.error, /unchanged/);
      assert.equal(body.output, undefined);
      assert.equal(tasks[0].owner, "Nora");
    }
  } finally {
    globalThis.fetch = originalFetch;
    process.env = previousEnv;
  }
});

test("speaker evidence overrides a wrongly inferred leader and keeps an approver separate", () => {
  const notes = "Jordan: I need Anisha's permission to complete the work.";
  const proposal = { kind: "create", title: "Complete the work", owner: "Anisha", decisionMaker: "Anisha",
    status: "blocked", needsInputReason: "Grant permission", waitingOnLeader: true, needsClarification: true, quote: notes };
  const result = verifyReconciliation({ proposals: [proposal], questions: [] }, [], [], source, notes, { name: "Anisha" });
  assert.equal(result.proposals[0].owner, "Jordan");
  assert.equal(result.proposals[0].decisionMaker, "Anisha");
  assert.equal(result.proposals[0].waitingOnLeader, true);
  const differentLeader = verifyReconciliation({ proposals: [proposal], questions: [] }, [], [], source, notes, { name: "Priya" });
  assert.equal(differentLeader.proposals[0].waitingOnLeader, undefined);
});

test("the live route carries first-person progress and a separate approval through confirmation", async (t) => {
  const notes = "Alex: I'm almost done with the launch budget. I need your approval ASAP to finalize it by Dec 1. It's urgent.\n\nJohn: Sure, I'll review it today.";
  const starting = { tasks: [], sources: [], resolved: {}, includesSampleData: false };
  const run = (name) => POST(new Request("http://127.0.0.1:3000/api/process", {
    method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
    body: JSON.stringify({
      input: { type: "chat", date: "2026-11-29", name: "", team: "", project: "", targetDeadline: "", notes },
      tasks: [], sources: [], preferences: { name }, clarifications: [],
    }),
  }));
  const previousEnv = { ...process.env };
  try {
    process.env.NODE_ENV = "development";
    process.env.CLOUDFLARE_ACCOUNT_ID = "0".repeat(32);
    process.env.CLOUDFLARE_API_TOKEN = "test-only";
    t.mock.method(globalThis, "fetch", async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      const { passages } = JSON.parse(messages[1].content);
      assert.deepEqual(passages.map(({ speaker }) => speaker), ["Alex", "Alex", "Alex", "John"]);
      assert.deepEqual(passages[1].calendarDates, ["2026-12-01"]);
      return Response.json({ result: { response: { questions: [], proposals: [{
        kind: "create", title: "Finalize launch budget", owner: "Alex", decisionMaker: "John", status: "in_progress",
        priority: "high", needsInputReason: "Approve the launch budget", passageIds: [1, 2, 3, 4],
      }] } } });
    });
    const reply = await run("John");
    assert.equal(reply.status, 200);
    const { source: inputSource, output, withheld } = await reply.json();
    const confirmed = confirmWorkspaceUpdate(starting, starting, inputSource, notes, output, () => "launch-budget");
    const [budget] = confirmed.tasks;
    assert.deepEqual([budget.title, budget.owner, budget.decisionMaker, budget.dueDate, budget.priority, budget.status],
      ["Finalize launch budget", "Alex", "John", "2026-12-01", "high", "in_progress"]);
    assert.equal(withheld, 0);
    assert.equal(output.questions.length, 0);
    assert.equal(getDailySummary(confirmed.tasks, "2026-11-29", {}).counts.decisions, 1);
    assert.deepEqual(budget.evidence.map(({ quote }) => quote), [
      "Alex: I'm almost done with the launch budget.", "I need your approval ASAP to finalize it by Dec 1.",
      "It's urgent.", "John: Sure, I'll review it today.",
    ]);
    const otherLeader = await (await run("Taylor")).json();
    assert.equal(otherLeader.output.proposals[0].decisionMaker, "John");
    assert.equal(otherLeader.output.proposals[0].needsInputReason, undefined);
  } finally {
    process.env = previousEnv;
  }
});

test("unknown speaker requires clarification, and a supplied name can identify the owner", () => {
  const notes = "I’ll finish the report.";
  const response = { proposals: [{ kind: "create", title: "Finish the report", owner: "Anisha", quote: notes }], questions: [] };
  const result = verifyReconciliation(response, [], [], source, notes);
  assert.equal(result.proposals.length, 0);
  assert.match(result.questions[0].question, /Who said/);
  const answered = verifyReconciliation(response, [], [], source, notes, undefined, [{ question: result.questions[0].question, answer: "Priya" }]);
  assert.equal(answered.proposals[0].owner, "Priya");
});

test("a mixed conversation saves clear work, persists team and leader questions, and resumes one task without replay", async (t) => {
  const clear = "Lee will organize the old files.";
  const uncertain = "Priya: The inventory report is complete.";
  const authority = "Jordan: Anisha must approve the budget before we know which phase to fund.";
  const notes = [clear, uncertain, authority].join("\n");
  const prior = { ...source, id: "previous", date: "2026-11-25", meetingName: "Inventory review" };
  const report = (id, project) => ({
    id, title: "Inventory report", project, status: "open", owner: "Priya",
    evidence: [{ sourceId: prior.id, quote: `Priya owns the ${project} inventory report.` }],
  });
  const starting = { tasks: [report("oak", "Oak Street"), report("pine", "Pine Street"), tasks[1]],
    sources: [prior], resolved: {}, includesSampleData: false };
  const { id: _id, ...snapshot } = starting.tasks[0];
  starting.tasks[0].latestChange = { before: { ...snapshot, owner: "Jordan" }, after: snapshot };
  const modelOutput = {
    proposals: [
      { kind: "create", title: "Organize old files", owner: "Lee", quote: clear },
      { kind: "update", taskId: "pine", status: "completed", quote: uncertain },
    ],
    questions: [
      { question: "Which inventory report is complete, Oak Street or Pine Street?", quote: uncertain, candidateIds: ["oak", "pine"], respondent: "Priya", leaderDecision: true },
      { question: "Which phase should the budget fund?", quote: authority, candidateIds: [], respondent: "Jordan", leaderDecision: true },
    ],
  };
  const prefs = { name: "Anisha", goal: "Reduce stockouts" };
  const guessed = verifyReconciliation({
    proposals: [...modelOutput.proposals, { kind: "create", title: "Approve budget", owner: "Anisha", needsClarification: true, quote: authority }],
    questions: [],
  }, starting.tasks, starting.sources, source, notes, prefs);
  assert.deepEqual(guessed.proposals.map(({ title }) => title), ["Organize old files"]);
  assert.deepEqual(guessed.questions.map(({ respondent, leaderDecision }) => [respondent, leaderDecision]), [["Priya", undefined], ["Anisha", true]]);
  const disambiguated = verifyReconciliation({ proposals: [modelOutput.proposals[1]], questions: [] },
    starting.tasks, starting.sources, { ...source, project: "Pine Street" }, notes, prefs);
  assert.equal(disambiguated.questions.length, 0);
  assert.equal(disambiguated.proposals[0].taskId, "pine");
  const input = { type: "chat", date: source.date, name: "Inventory review", team: "Operations", project: "", targetDeadline: "", notes };
  const request = (body) => new Request("http://127.0.0.1:3000/api/process", {
    method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" }, body: JSON.stringify(body),
  });
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const context = JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.equal(context.preferences.goal, prefs.goal);
    assert.equal(context.tasks.find(({ id }) => id === "oak").sources[0].quote, "Priya owns the Oak Street inventory report.");
    assert.deepEqual(context.tasks.find(({ id }) => id === "oak").latestConfirmedChanges, [{ field: "owner", before: "Jordan", after: "Priya" }]);
    const passageId = (quote) => context.passages.find(({ text }) => text === quote).id;
    let response = context.deferred ? undefined : {
      proposals: modelOutput.proposals.map(({ quote, ...proposal }) => ({ ...proposal, passageIds: [passageId(quote)] })),
      questions: modelOutput.questions.map(({ quote, ...question }) => ({
        ...question, passageId: passageId(quote),
        ...(question.candidateIds.length && { taskMatch: true }),
        respondent: question.candidateIds.length ? "Priya" : "Anisha",
      })),
    };
    if (context.deferred) {
      assert.equal(context.passages[0].text, uncertain);
      assert.equal(context.deferred.targetId, "oak");
      const target = context.clarifications[0].answer === "wrong-target test" ? "pine" : "oak";
      response = { questions: [], proposals: [{ kind: "update", taskId: target, status: "completed", passageIds: [context.passages[0].id] }] };
    }
    return Response.json({ result: { response } });
  });
  const previousEnv = { ...process.env };
  try {
    process.env.NODE_ENV = "development";
    process.env.CLOUDFLARE_ACCOUNT_ID = "0".repeat(32);
    process.env.CLOUDFLARE_API_TOKEN = "test-only";
    const baseRequest = { input, tasks: starting.tasks, sources: starting.sources, preferences: prefs, clarifications: [] };
    const first = await POST(request(baseRequest));
    assert.equal(first.status, 200);
    const { source: conversation, output } = await first.json();
    assert.deepEqual(output.proposals.map(({ title }) => title), ["Organize old files"]);
    assert.deepEqual(output.questions.map(({ respondent, leaderDecision }) => [respondent, leaderDecision]), [["Priya", undefined], ["Anisha", true]]);
    const saved = output.questions.map((item, index) => ({ ...item, id: String(index), source: conversation, type: input.type, team: input.team }));
    const confirmed = confirmWorkspaceUpdate(starting, starting, conversation, notes, output, () => "files");
    const reloaded = workspaceSchema.parse(JSON.parse(JSON.stringify(rememberClarifications(confirmed, saved))));
    assert.equal(reloaded.pendingClarifications.length, 2);
    assert.deepEqual(reloaded.tasks.map(({ id, status }) => [id, status]), [["oak", "open"], ["pine", "open"], ["other", "open"], ["files", "open"]]);
    const leaderCount = reloaded.pendingClarifications.filter((item) => item.leaderDecision).length;
    assert.equal(getDailySummary(reloaded.tasks, source.date, {}, leaderCount).counts.decisions, 1);
    const [item] = reloaded.pendingClarifications;
    const answerRequest = {
      ...baseRequest, input: { ...input, notes: item.quote }, tasks: reloaded.tasks, sources: reloaded.sources,
      clarifications: [{ question: item.question, answer: "Oak Street" }], deferred: { item, targetId: "oak" },
    };
    const wrong = await POST(request({ ...answerRequest, clarifications: [{ question: item.question, answer: "wrong-target test" }] }));
    assert.equal(wrong.status, 422);
    const answer = await POST(request(answerRequest));
    assert.equal(answer.status, 200);
    const response = await answer.json();
    const final = confirmWorkspaceUpdate(reloaded, reloaded, response.source, item.quote, response.output, () => assert.fail("duplicate create"), item);
    assert.deepEqual(final.tasks.map(({ id, status }) => [id, status]), [["oak", "completed"], ["pine", "open"], ["other", "open"], ["files", "open"]]);
    assert.equal(final.tasks[0].evidence.at(-1).quote, uncertain);
    assert.deepEqual(final.pendingClarifications.map(({ respondent }) => respondent), ["Anisha"]);
    assert.equal((await POST(request({ ...answerRequest, tasks: final.tasks, sources: final.sources }))).status, 409);
    assert.equal((await POST(request({ ...baseRequest, tasks: final.tasks, sources: final.sources }))).status, 409);
    assert.throws(() => confirmWorkspaceUpdate(final, reloaded, response.source, item.quote, response.output, () => "", item), /no longer pending/);
  } finally {
    process.env = previousEnv;
  }
});

test("reopening a task clears the leader blocker indicator without removing its owner", () => {
  const existing = { id: "t", title: "Send report", owner: "Jordan", status: "blocked", waitingOnLeader: true, evidence: [] };
  const notes = "The report is ready to proceed.";
  const response = { proposals: [{ kind: "update", taskId: "t", status: "in_progress", quote: notes }], questions: [] };
  const [updated] = applyConfirmedProposals([existing], source, notes, response, () => "unused");
  assert.equal(updated.owner, "Jordan");
  assert.equal(updated.waitingOnLeader, undefined);
  assert.equal(undoTaskChange(updated).waitingOnLeader, true);
  assert.equal(undoTaskChange(updated).owner, "Jordan");
});

test("an unrelated candidate is rejected and the new-task answer cannot duplicate confirmed work", () => {
  const quote = "Priya will complete the ad copy by Friday.";
  const brochure = { id: "brochure", title: "Update product brochure", owner: "Priya Shah", status: "open", evidence: [] };
  const wronglyMatched = { proposals: [{ kind: "update", taskId: brochure.id, dueDate: "2026-12-04", quote }], questions: [] };
  const checked = verifyReconciliation(wronglyMatched, [brochure], [], source, quote);
  assert.deepEqual(checked.proposals, []);
  assert.deepEqual(checked.questions[0].candidateIds, []);
  assert.equal(checked.questions[0].respondent, undefined);
  assert.equal(checked.questions[0].taskMatch, true);

  const answer = [{ question: checked.questions[0].question, answer: "This is a new task." }];
  const create = { proposals: [{ kind: "create", title: "Complete ad copy", owner: "Priya", dueDate: "2026-12-04", quote }], questions: [] };
  const reviewed = verifyReconciliation(create, [brochure], [], source, quote, undefined, answer, "");
  const confirmed = applyConfirmedProposals([brochure], source, quote, reviewed, () => "copy");
  assert.strictEqual(confirmed[0], brochure);
  assert.equal(confirmed[1].owner, "Priya");

  const duplicate = verifyReconciliation({ ...create, proposals: [{ ...create.proposals[0], title: "Finish ad copy" }] },
    confirmed, [source], { ...source, id: "next" }, quote, undefined, answer, "");
  assert.deepEqual(duplicate.proposals, []);
  assert.deepEqual(duplicate.questions[0].candidateIds, ["copy"]);
});

test("three conversation types preserve one task, its handoff, and the exact weekday deadlines", () => {
  const updates = [
    ["Morning stand-up", "Priya will complete the ad copy by Friday.", { kind: "create", title: "Complete ad copy", owner: "Priya", dueDate: "2026-12-05" }],
    ["Afternoon sync", "Jordan will take over the ad copy from Priya.", { kind: "update", taskId: "copy", owner: "Priya" }],
    ["Evening Slack", "Move the ad copy deadline to Monday.", { kind: "update", taskId: "copy", dueDate: "2026-12-08" }],
  ];
  let board = [tasks[1]];
  const sources = [];
  for (const [index, [label, quote, proposal]] of updates.entries()) {
    const incoming = { id: String(index), label, date: "2026-12-03" };
    const questions = index === 2 ? [{ question: "Which ad copy should I update?", quote, candidateIds: ["copy"], taskMatch: true }] : [];
    const checked = verifyReconciliation({ proposals: index ? [] : [{ ...proposal, quote }], questions }, board, sources, incoming, quote);
    assert.equal(checked.questions.length, 0);
    board = applyConfirmedProposals(board, incoming, quote, checked, () => "copy");
    sources.push(incoming);
    assert.equal(board[1].owner, index === 0 ? "Priya" : "Jordan");
    assert.equal(board[1].dueDate, index < 2 ? "2026-12-04" : "2026-12-07");
  }
  assert.strictEqual(board[0], tasks[1]);
  assert.deepEqual(board.map(({ id }) => id), ["other", "copy"]);
  assert.deepEqual(board[1].evidence.map(({ quote }) => quote), updates.map(([, quote]) => quote));
  assert.equal(board[1].latestChange.before.dueDate, "2026-12-04");

  const ambiguousNote = "Move the ad copy deadline to Monday.";
  const anotherCampaign = { ...board[1], id: "another-copy", project: "Another campaign", evidence: [] };
  const ambiguous = verifyReconciliation({ proposals: [], questions: [] }, [...board, anotherCampaign], sources,
    { ...source, id: "ambiguous", date: "2026-12-04" }, ambiguousNote);
  assert.deepEqual(ambiguous.proposals, []);
  assert.deepEqual(ambiguous.questions[0].candidateIds, ["copy", "another-copy"]);
});

test("clear speaker commitments survive overbroad questions and preserve explicit relative dates", () => {
  const lines = [
    "Priya: I am working on Ad-copy which is due next Tuesday.",
    "Jordan: I need Anisha's permission to move to the next step to finalize my programs from Walmart.",
    "Anisha: I have a product launch to attend this week.",
  ];
  const text = lines.join("\n\n");
  const existing = { id: "ad", title: "Complete ad copy", owner: "Priya", status: "open", evidence: [] };
  const result = verifyReconciliation({
    proposals: [{ kind: "update", taskId: "ad", quote: lines[1], status: "blocked" }],
    questions: [{ question: "What is Priya's deadline?", quote: lines[0], candidateIds: ["ad"] }],
  }, [existing], [], source, text, { name: "Anisha" });
  assert.deepEqual(result.questions, []);
  const [copy, walmart, launch] = result.proposals;
  assert.deepEqual([copy.taskId, copy.status, copy.dueDate], ["ad", "in_progress", "2026-12-01"]);
  assert.deepEqual([walmart.title, walmart.owner, walmart.status, walmart.decisionMaker, walmart.waitingOnLeader],
    ["Finalize Walmart programs", "Jordan", "blocked", "Anisha", true]);
  assert.deepEqual([launch.title, launch.owner, launch.statedTimeline, launch.dueDate, launch.priority],
    ["Attend product launch", "Anisha", "this week", undefined, undefined]);
});

test("blank-ID model rows can be recovered only from exact supported speaker statements", () => {
  const first = "Geeta: Working on building the digital claims examiner due next Wednesday.";
  const ready = "The ad-copy for the marketing material is ready.";
  const approval = "I need Anisha's approval to go ahead with next steps.";
  const text = `${first}\n\nPei: ${ready} ${approval}`;
  const raw = {
    proposals: [first, ready, approval].map((quote) => ({ kind: "update", taskId: "", quote, status: "in_progress" })),
    questions: [{ question: "What is the task ID?", quote: first, candidateIds: [] }],
  };
  const result = verifyReconciliation(raw, [], [], source, text, { name: "Anisha" });
  assert.deepEqual(result.questions, []);
  const [claims, copy, followup] = result.proposals;
  assert.deepEqual([claims.title, claims.owner, claims.status, claims.dueDate],
    ["Build digital claims examiner", "Geeta", "in_progress", "2026-12-02"]);
  assert.deepEqual([copy.status, copy.owner, copy.needsInputReason, copy.quote], ["completed", undefined, undefined, ready]);
  assert.deepEqual([followup.status, followup.owner, followup.decisionMaker, followup.waitingOnLeader, followup.quote],
    ["blocked", "Pei", "Anisha", true, approval]);
  assert.throws(() => verifyReconciliation({
    ...raw, proposals: [...raw.proposals, { kind: "update", taskId: "invented", quote: "Invented text", status: "completed" }],
  }, [], [], source, text), /invalid_proposal/);
});

test("individual confirmation keeps one source and rejects replay of an already confirmed task", () => {
  const starting = { tasks, sources: [], resolved: {}, includesSampleData: false };
  const output = verifyReconciliation(proposals, tasks, [], source, note);
  const first = { ...output, proposals: [output.proposals[0]] };
  const remaining = { ...output, proposals: [output.proposals[1]] };
  const partial = confirmWorkspaceUpdate(starting, starting, source, note, first, () => "unused");
  assert.equal(partial.tasks.length, tasks.length);
  const finished = confirmWorkspaceUpdate(partial, starting, source, note, remaining, () => "checklist", undefined, true);
  assert.deepEqual(finished.sources, [source]);
  assert.deepEqual(finished.tasks.map(({ id }) => id), ["report", "other", "checklist"]);
  assert.throws(() => confirmWorkspaceUpdate(finished, finished, source, note, first, () => "unused", undefined, true), /already been applied/);
});
