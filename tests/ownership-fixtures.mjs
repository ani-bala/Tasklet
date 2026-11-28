import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { POST } from "../app/api/process/route.ts";
import { applyConfirmedProposals } from "../lib/task-records.ts";

const preferences = { name: "Anisha", role: "Operations director", decisions: "Approvals and escalations" };
const existing = { id: "report", title: "Send stock report", owner: "Jordan", status: "in_progress", priority: "medium", evidence: [] };
const cases = [
  {
    name: "Speaker owns first-person work",
    notes: "Priya: I am still working on the ad copy.", tasks: [],
    expected: "Priya owns in-progress ad copy; no leadership request or inferred priority.",
    check({ proposals: [item] }) {
      assert.equal(item?.owner, "Priya");
      assert.equal(item.status, "in_progress");
      assert.equal(item.needsInputReason, undefined);
      assert.equal(item.priority, undefined);
    },
  },
  {
    name: "Owner and decision-maker stay separate",
    notes: "Jordan: I need Anisha's permission to complete the work.", tasks: [],
    expected: "Jordan owns the blocked task; Anisha is decision-maker; Waiting on You and clarify the work.",
    check({ proposals: [item] }) {
      assert.equal(item?.owner, "Jordan");
      assert.equal(item.decisionMaker, "Anisha");
      assert.equal(item.status, "blocked");
      assert.equal(item.waitingOnLeader, true);
      assert.equal(item.needsClarification, true);
    },
  },
  {
    name: "Unlabelled first-person statement is clarified",
    notes: "I’ll finish the report.", tasks: [],
    expected: "Ask who will do the work; no proposal assigns ownership.",
    check({ proposals, questions }) {
      assert.equal(proposals.length, 0);
      assert.match(questions[0] ?? "", /who/i);
    },
  },
  {
    name: "An approval update retains the existing owner",
    notes: "Jordan: The stock report is blocked until Anisha approves it.", tasks: [existing],
    expected: "Update the same task; retain Jordan and priority; Anisha is the decision-maker and task is waiting on her.",
    check(output, source, input) {
      const changed = applyConfirmedProposals([existing], source, input.input.notes, output, () => "unexpected");
      assert.equal(changed.length, 1);
      assert.equal(changed[0].id, "report");
      assert.equal(changed[0].owner, "Jordan");
      assert.equal(changed[0].priority, "medium");
      assert.equal(changed[0].decisionMaker, "Anisha");
      assert.equal(changed[0].waitingOnLeader, true);
    },
  },
];

process.env.NODE_ENV = "development";
const call = globalThis.fetch;
let raw;
globalThis.fetch = async (...args) => {
  const result = await call(...args);
  const payload = await result.clone().json().catch(() => ({}));
  raw = { http: result.status, output: payload.result?.response ?? null };
  return result;
};
const records = [];
for (const { name, notes, tasks, expected, check } of cases) {
  raw = undefined;
  const input = {
    input: { type: "sync", name: "Synthetic check-in", date: "2026-11-28", team: "", project: "", targetDeadline: "", notes },
    tasks, sources: [], preferences, clarifications: [],
  };
  const response = await POST(new Request("http://127.0.0.1:3000/api/process", {
    method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" }, body: JSON.stringify(input),
  }));
  const actual = await response.json();
  const record = { name, input, expected, raw, status: response.status, actual, result: "pass" };
  try {
    assert.equal(response.status, 200);
    check(actual.output, actual.source, input);
  } catch (error) {
    record.result = "fail";
    record.reason = error.message;
  }
  records.push(record);
  console.log(record.result + ": " + name);
}
await writeFile(new URL("./ownership-evidence.json", import.meta.url), JSON.stringify({ model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", cases: records }, null, 2) + "\n");
if (records.some(({ result }) => result === "fail")) process.exitCode = 1;
