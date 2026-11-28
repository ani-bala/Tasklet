import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/process/route.ts";
import { verifyReconciliation } from "./reconciliation-policy.ts";
import { applyConfirmedProposals, undoTaskChange } from "./task-records.ts";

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
  assert.equal(stale.proposals.length, 0);
  assert.match(stale.questions[0], /newer source/);
  const duplicate = verifyReconciliation({ proposals: [{ kind: "create", title: "Publish report", project: "Atlas", quote: "Eli takes the report." }], questions: [] }, tasks, [], source, note);
  assert.equal(duplicate.proposals.length, 0);
  assert.match(duplicate.questions[0], /existing one/);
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
  assert.match(result.questions[0], /Who said/);
  const answered = verifyReconciliation(response, [], [], source, notes, undefined, [{ question: result.questions[0], answer: "Priya" }]);
  assert.equal(answered.proposals[0].owner, "Priya");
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
