import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { POST } from "../app/api/process/route.ts";
import { applyConfirmedProposals } from "../lib/task-records.ts";

process.env.NODE_ENV = "development";
const realFetch = globalThis.fetch;
let raw;
globalThis.fetch = async (...args) => {
  const response = await realFetch(...args);
  const payload = await response.clone().json().catch(() => ({}));
  raw = { status: response.status, output: payload.result?.response ?? null };
  return response;
};
const fixtures = [
  {
    name: "Collective launch with incomplete ownership",
    notes: "Jordan: We are launching the new Orchestrator Program Cohort 2 next week.",
    expected: "One Cohort 2 task, no owner or High priority, next week as stated timing, and a reason to review.",
    check(out) {
      const [item] = out.proposals;
      assert.equal(out.proposals.length, 1);
      assert.match(item.title, /Cohort 2/i);
      assert.equal(item.owner, undefined);
      assert.equal(item.priority, undefined);
      assert.equal(item.statedTimeline, "next week");
      assert.equal(item.reviewRecommended, true);
    },
  },
  {
    name: "Routine deadline does not create leadership alert",
    notes: "Priya: I will organize the routine shared files by December 3, 2026.",
    expected: "One task owned by Priya, with no review or leadership alert.",
    check(out) {
      assert.equal(out.proposals.length, 1);
      assert.equal(out.proposals[0].owner, "Priya");
      assert.notEqual(out.proposals[0].reviewRecommended, true);
      assert.equal(out.proposals[0].needsInputReason, undefined);
    },
  },
  {
    name: "Critical owned work can proceed independently",
    notes: "Priya owns the critical product launch. It is high priority because customers are waiting. Everything is on track.",
    expected: "One high-priority task owned by Priya, with a priority reason and no leadership request.",
    check(out) {
      assert.equal(out.proposals.length, 1);
      assert.equal(out.proposals[0].owner, "Priya");
      assert.equal(out.proposals[0].priority, "high");
      assert.ok(out.proposals[0].priorityReason);
      assert.equal(out.proposals[0].needsInputReason, undefined);
      assert.notEqual(out.proposals[0].reviewRecommended, true);
    },
  },
  {
    name: "New ownership evidence does not override a manual priority",
    notes: "Ava owns the Orchestrator Program Cohort 2 launch now. Raise it to high priority.",
    tasks: [{ id: "cohort", title: "Launch Orchestrator Program Cohort 2", status: "open", priority: "medium", priorityOverridden: true, reviewRecommended: true, evidence: [] }],
    expected: "Ava owns the same task, manual Medium remains, and the resolved review indicator clears.",
    check(out, input, source) {
      const tasks = applyConfirmedProposals(input.tasks, source, input.input.notes, out, () => "unexpected");
      assert.equal(tasks.length, 1);
      assert.equal(tasks[0].id, "cohort");
      assert.equal(tasks[0].owner, "Ava");
      assert.equal(tasks[0].priority, "medium");
      assert.equal(tasks[0].reviewRecommended, false);
    },
  },
];
const records = [];
for (const { name, notes, tasks = [], expected, check } of fixtures) {
  raw = null;
  const input = {
    input: { type: "sync", name: "Synthetic operations sync", date: "2026-11-28", team: "Operations", project: "", targetDeadline: "", notes },
    tasks, sources: [], preferences: { name: "Anisha", role: "Operations director", goal: "Deliver reliable launches and meet customer commitments" },
    clarifications: [],
  };
  const response = await POST(new Request("http://127.0.0.1:3000/api/process", {
    method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" }, body: JSON.stringify(input),
  }));
  const actual = await response.json();
  const record = { name, input, expected, raw, status: response.status, actual, result: "pass" };
  try { assert.equal(response.status, 200); check(actual.output, input, actual.source); } catch (error) {
    record.result = "fail";
    record.reason = error.message;
  }
  records.push(record);
  console.log(record.result + ": " + name);
}
await writeFile(new URL("./prioritization-evidence.json", import.meta.url), JSON.stringify({ model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", cases: records }, null, 2) + "\n");
if (records.some(({ result }) => result === "fail")) process.exitCode = 1;
