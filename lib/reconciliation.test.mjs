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

    for (const [failure, expected] of [
      [async () => new Response(null, { status: 503 }), 503],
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
    let response = modelOutput;
    if (context.deferred) {
      assert.equal(context.input.notes, uncertain);
      assert.equal(context.deferred.targetId, "oak");
      const target = context.clarifications[0].answer === "wrong-target test" ? "pine" : "oak";
      response = { questions: [], proposals: [{ kind: "update", taskId: target, status: "completed", quote: context.clarifications[0].answer }] };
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
