import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { POST } from "../app/api/process/route.ts";
import { applyConfirmedProposals } from "../lib/task-records.ts";

const endpoint = "http://127.0.0.1:3000/api/process";
const preferences = {
  name: "Jordan", role: "Retail operations director", teams: "Retail Ops and Finance",
  goal: "Reduce stockouts at retail stores", decisions: "Approval of emergency inventory purchases",
};
const task = (id, title, fields = {}) => ({ id, title, status: "open", evidence: [], ...fields });
const request = (body) => new Request(endpoint, {
  method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const fixture = (notes, tasks, options = {}) => ({
  input: { type: "sync", name: "Retail Ops sync", date: "2026-12-01", notes, team: "Retail Ops", project: "", targetDeadline: "", ...options.input },
  tasks, sources: options.sources ?? [], preferences, clarifications: options.clarifications ?? [],
});

if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) {
  throw new Error("Load the local server credentials before running live fixtures.");
}
process.env.NODE_ENV = "development";

const records = [];
const transport = globalThis.fetch;
let actualModelOutput;
let modelCalls = 0;
globalThis.fetch = async (...args) => {
  modelCalls++;
  const result = await transport(...args);
  const payload = await result.clone().json().catch(() => ({}));
  actualModelOutput = { status: result.status, response: payload?.result?.response ?? null, usage: payload?.result?.usage ?? null };
  return result;
};

async function run(name, input, expected, check) {
  actualModelOutput = null;
  const res = await POST(request(input));
  const actual = await res.json();
  const record = { name, input, expected, actualModelOutput, actualApplicationResponse: { status: res.status, body: actual } };
  try {
    assert.equal(res.status, 200);
    check(actual.output);
    record.result = "pass";
  } catch (err) {
    record.result = "fail";
    record.reason = err.message;
  }
  records.push(record);
  return actual;
}

const unrelated = task("store-signage", "Print store signage", { owner: "Kim", priority: "low" });
const firstInput = fixture("Nora will send the Oak Street inventory report by Dec 3, 2026.", [unrelated], { input: { date: "2026-11-30" } });
const first = await run("Create from a fresh note", firstInput, "One new Oak Street report, Nora, December 3.", (out) => {
  assert.equal(out.proposals.length, 1);
  assert.equal(out.questions.length, 0);
  assert.match(out.proposals[0].title, /Oak Street/i);
  assert.equal(out.proposals[0].kind, "create");
  assert.equal(out.proposals[0].owner, "Nora");
  assert.equal(out.proposals[0].dueDate, "2026-12-03");
});
const board = records[0].result === "pass"
  ? applyConfirmedProposals(firstInput.tasks, first.source, firstInput.input.notes, first.output, () => "oak-report")
  : [unrelated, task("oak-report", "Send the Oak Street inventory report", { owner: "Nora", dueDate: "2026-12-03" })];
const sources = first.source ? [first.source] : [];
const mixed = fixture("Eli is taking over the Oak Street inventory report. It is now due Dec 4, 2026 and blocked until Finance sends the count. Sam completed the North Street inventory check. Cancel the Pine Street inventory report. Mara will count West Street stock by Dec 5, 2026. Ian will confirm the supplier order by Dec 6, 2026.", [
  ...board, task("north-check", "North Street inventory check", { owner: "Sam" }),
  task("pine-report", "Pine Street inventory report", { owner: "Jules" }),
], { sources });
await run("Two creates and three updates in one note", mixed, "Eli and Dec 4 plus blocked for Oak; north completed; Pine cancelled; two new tasks; preserve other fields and unrelated records.", (out) => {
  assert.equal(out.questions.length, 0);
  assert.equal(out.proposals.length, 5);
  const changes = Object.fromEntries(out.proposals.filter(p => p.kind === "update").map(p => [p.taskId, p]));
  assert.equal(changes["oak-report"].owner, "Eli");
  assert.equal(changes["oak-report"].dueDate, "2026-12-04");
  assert.equal(changes["oak-report"].status, "blocked");
  assert.equal(changes["north-check"].status, "completed");
  assert.equal(changes["pine-report"].status, "cancelled");
  assert.deepEqual(out.proposals.filter(p => p.kind === "create").map(p => [p.owner,p.dueDate]).sort(), [["Ian","2026-12-06"],["Mara","2026-12-05"]]);
});

const ambiguous = fixture("The inventory report is complete.", [
  task("oak-report", "Oak Street inventory report", { owner: "Nora" }),
  task("pine-report", "Pine Street inventory report", { owner: "Jules" }),
]);
const question = await run("Ask before matching", ambiguous, "One concise question naming both locations, and no proposals.", (out) => {
  assert.equal(out.proposals.length, 0);
  assert.equal(out.questions.length, 1);
  assert.match(out.questions[0], /Oak Street/i);
  assert.match(out.questions[0], /Pine Street/i);
});
if (question.output?.questions?.length) {
  await run("Use the visitor’s clarification", { ...ambiguous, clarifications: [{ question: question.output.questions[0], answer: "Oak Street" }] },
    "One update to oak-report, completed, preserving its owner and requiring confirmation.", (out) => {
      assert.equal(out.questions.length, 0);
      assert.equal(out.proposals.length, 1);
      assert.equal(out.proposals[0].taskId, "oak-report");
      assert.equal(out.proposals[0].status, "completed");
      assert.equal(out.proposals[0].owner, undefined);
    });
}

await run("Role, goal and team inform priority and involvement", fixture(
  "Emergency stock purchase for Oak Street is urgent to prevent a stockout. The Retail Operations Director must approve it. Kim will tidy the Finance archive.",
  [], { input: { project: "Retail inventory" } },
), "Purchase gets high priority and a role-specific approval request. Finance archive task does not require the leader.", (out) => {
  const purchase = out.proposals.find(p => /purchase/i.test(p.title ?? ""));
  const archive = out.proposals.find(p => /archive/i.test(p.title ?? ""));
  assert.equal(purchase?.priority, "high");
  assert.match(purchase?.needsInputReason ?? "", /approv/i);
  assert.ok(archive);
  assert.equal(archive.needsInputReason, undefined);
});

await run("Cancellation, reprioritization and goal review stay separate", fixture(
  "Cancel the Pine Street inventory report. Raise the Oak Street inventory report to high priority. Our new objective is to reduce stockouts.",
  [task("oak-report", "Oak Street inventory report", { priority: "medium" }), task("pine-report", "Pine Street inventory report")],
), "Cancel Pine and raise Oak priority by ID. Any new goal remains a separate quoted suggestion.", (out) => {
  assert.equal(out.questions.length, 0);
  assert.equal(out.proposals.find(p => p.taskId === "pine-report")?.status, "cancelled");
  assert.equal(out.proposals.find(p => p.taskId === "oak-report")?.priority, "high");
  if (out.goalSuggestion) assert.match(out.goalSuggestion.quote, /new objective/);
});

assert.equal(modelCalls, records.length);
const output = { model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", temperature: 0, modelCalls, cases: records };
await writeFile(new URL("./reconciliation-evidence.json", import.meta.url), JSON.stringify(output, null, 2) + "\n");
for (const record of records) console.log(record.result + ": " + record.name);
if (records.some(({ result }) => result !== "pass")) process.exitCode = 1;
