import assert from "node:assert/strict";
import test from "node:test";
import { localCalendarDate, sourceTypes, updateInputSchema } from "./update-input.ts";
import { editTask, removeSampleData, workspaceSchema } from "./task-records.ts";

const note = {
  type: "scheduled", date: "2026-11-27", name: "Operations sync", team: "Operations",
  project: "Supplier review", targetDeadline: "", notes: "Alex will confirm the delivery date.",
};

test("each source type accepts a dated note with optional context", () => {
  for (const type of Object.keys(sourceTypes)) {
    assert.deepEqual(updateInputSchema.parse({ ...note, type }), { ...note, type });
  }
  assert.equal(updateInputSchema.safeParse({ ...note, name: "", team: "", project: "" }).success, true);
});

test("rejects blank notes, invalid date and recurring notes without a series name", () => {
  for (const patch of [{ notes: "   " }, { date: "2026-02-30" }, { type: "recurring", name: "" }]) {
    assert.equal(updateInputSchema.safeParse({ ...note, ...patch }).success, false);
  }
});

test("workspace round-trip keeps task status, edit snapshot, and source evidence", () => {
  const source = { id: "sync", label: "Sync", date: note.date };
  const task = { id: "supplier", title: "Confirm the delivery date", status: "open", evidence: [{ sourceId: source.id, quote: note.notes }] };
  const completed = editTask(task, { title: task.title, status: "completed", owner: "Alex" });
  const workspace = { tasks: [completed], sources: [source], resolved: { supplier: true }, includesSampleData: false };
  assert.deepEqual(workspaceSchema.parse(JSON.parse(JSON.stringify(workspace))), workspace);
  assert.equal(workspaceSchema.safeParse({ ...workspace, tasks: [{ ...task, status: "broken" }] }).success, false);
});

test("local calendar date uses the local day and pads month and day", () => {
  assert.equal(localCalendarDate(new Date(2026, 0, 2, 23, 0)), "2026-01-02");
});
test("starting a personal workspace keeps custom tasks and leaves bundled records out", () => {
  const sampleTask = { id: "brochure", title: "Update product brochure", status: "open", evidence: [{ sourceId: "sample", quote: "Update the brochure." }] };
  const customTask = { id: "ad-copy", title: "Complete ad copy", owner: "Priya", status: "open", evidence: [{ sourceId: "personal", quote: "Priya will complete the ad copy." }] };
  const sampleSource = { id: "sample", label: "Example", date: "2026-11-27" };
  const customSource = { id: "personal", label: "Morning stand-up", date: "2026-12-03" };
  const sample = { tasks: [sampleTask], sources: [sampleSource], resolved: { brochure: true }, includesSampleData: true };
  const mixed = { ...sample, tasks: [sampleTask, customTask], sources: [sampleSource, customSource], pendingClarifications: [{
    id: "q", question: "Is this new?", taskMatch: true, quote: customTask.evidence[0].quote, candidateIds: ["brochure"],
    source: customSource, type: "scheduled", team: "",
  }] };
  const personal = removeSampleData(mixed, sample);
  assert.deepEqual(personal.tasks, [customTask]);
  assert.deepEqual(personal.sources, [customSource]);
  assert.deepEqual(personal.resolved, {});
  assert.deepEqual(personal.pendingClarifications[0].candidateIds, []);
  assert.equal(personal.includesSampleData, false);
  assert.deepEqual(mixed.tasks, [sampleTask, customTask]);
  assert.equal(removeSampleData(personal, sample), personal);
});
