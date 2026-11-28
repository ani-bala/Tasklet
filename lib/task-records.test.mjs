import assert from "node:assert/strict";
import test from "node:test";
import { sourceSchema, taskSchema, validateProposals } from "./task-records.ts";

const atlas = taskSchema.parse({
  id: "atlas-notes",
  title: "Publish release notes",
  project: "Atlas",
  status: "open",
  evidence: [],
});
const beacon = taskSchema.parse({ ...atlas, id: "beacon-notes", project: "Beacon" });
const tasks = Object.freeze([Object.freeze(atlas), Object.freeze(beacon)]);

function checkResponse(note, response, expected, { source, board = tasks } = {}) {
  const actual = validateProposals(response, board, note);
  console.log(JSON.stringify({
    note,
    source,
    tasks: board,
    input: response,
    expected,
    actual: actual.success
      ? actual.data
      : actual.error.issues.map(({ path, message }) => ({ path, message })),
  }));
  if (expected === "reject") {
    assert.equal(actual.success, false);
  } else {
    assert.equal(actual.success, true);
    assert.deepEqual(actual.data, expected);
  }
}

test("same-title records retain their IDs and project context", () => {
  const expected = [["atlas-notes", "Atlas"], ["beacon-notes", "Beacon"]];
  const actual = tasks.map(({ id, project }) => [id, project]);
  console.log(JSON.stringify({ input: tasks, expected, actual }));
  assert.equal(atlas.title, beacon.title);
  assert.deepEqual(actual, expected);
});

test("a named meeting is retained; missing context stays unknown", () => {
  const input = { id: "source-1", label: "Standup", date: "2026-11-27" };
  const named = { ...input, meetingName: "Atlas launch standup" };
  const expected = { named, unnamed: input };
  const actual = { named: sourceSchema.parse(named), unnamed: sourceSchema.parse(input) };
  console.log(JSON.stringify({ input: [named, input], expected, actual }));
  assert.deepEqual(actual, expected);
  assert.equal(taskSchema.parse({ id: "new", title: "Check readiness", status: "open", evidence: [] }).owner, undefined);
});

test("a checklist create and a Beacon-only update pass without mutating the board", () => {
  const note = "Publish release notes for Beacon is blocked. Open a launch support checklist.";
  const response = {
    proposals: [
      { kind: "update", taskId: beacon.id, status: "blocked", quote: "Publish release notes for Beacon is blocked." },
      { kind: "create", title: "Open a launch support checklist", quote: "Open a launch support checklist." },
    ],
    questions: [],
  };
  checkResponse(note, response, response);
  assert.deepEqual(tasks.map(({ id, status }) => [id, status]), [
    ["atlas-notes", "open"],
    ["beacon-notes", "open"],
  ]);
});

test("a clarification-only response can leave an ambiguous reference unapplied", () => {
  const response = { proposals: [], questions: ["Which project’s release notes are done, Atlas or Beacon?"] };
  checkResponse("Publish release notes is done.", response, response, {
    source: sourceSchema.parse({ id: "weekly", label: "Meeting", date: "2026-11-27", meetingName: "Weekly sync" }),
  });
});

test("an Atlas meeting fixture can carry an Atlas update for review", () => {
  const note = "Publish release notes is done.";
  const response = {
    proposals: [{ kind: "update", taskId: atlas.id, status: "completed", quote: note }],
    questions: [],
  };
  checkResponse(note, response, response, {
    source: sourceSchema.parse({ id: "standup", label: "Meeting", date: "2026-11-27", meetingName: "Atlas launch standup" }),
  });
});

test("an ambiguous reference within Atlas can carry a specific question without an update", () => {
  const checklist = taskSchema.parse({ ...atlas, id: "atlas-checklist", title: "Publish rollout checklist" });
  const response = {
    proposals: [],
    questions: ["Do you mean Publish release notes or Publish rollout checklist?"],
  };
  checkResponse("The publishing task is blocked.", response, response, {
    source: sourceSchema.parse({ id: "atlas-sync", label: "Meeting", date: "2026-11-27", project: "Atlas" }),
    board: [...tasks, checklist],
  });
});

const note = "Publish release notes is done.";
const update = { kind: "update", taskId: atlas.id, status: "completed", quote: note };
for (const [name, proposal] of [
  ["unknown task ID", { ...update, taskId: "unknown" }],
  ["unsupported status", { ...update, status: "archived" }],
  ["malformed date", { ...update, dueDate: "2026-02-30" }],
  ["invented quote", { ...update, quote: "Invented evidence." }],
  ["update with no changed fields", { kind: "update", taskId: atlas.id, quote: note }],
]) {
  test("rejects " + name, () => checkResponse(note, { proposals: [proposal], questions: [] }, "reject"));
}

test("latest reversible change preserves previous and current evidence", () => {
  const { id, ...before } = atlas;
  before.evidence = [{ sourceId: "source-1", quote: "Release notes are open." }];
  const after = { ...before, status: "completed", evidence: [{ sourceId: "source-2", quote: note }] };
  const expected = { ...after, id, latestChange: { before, after } };
  const actual = taskSchema.parse(expected);
  console.log(JSON.stringify({ input: expected, expected, actual }));
  assert.deepEqual(actual, expected);
});
