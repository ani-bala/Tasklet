import { z } from "zod";

const text = z.string().trim().min(1);
const date = z.iso.date();
const quote = z.string().refine((value) => value.trim().length > 0, {
  message: "A source quote must contain text.",
});

const taskFields = z.strictObject({
  title: text,
  project: text.optional(),
  owner: text.optional(),
  decisionMaker: text.optional(),
  waitingOnLeader: z.boolean().optional(),
  dueDate: date.optional(),
  reviewDueDate: date.optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  priorityReason: text.optional(),
  potentialSignificance: z.boolean().optional(),
  assessmentConfidence: z.enum(["limited", "supported"]).optional(),
  reviewRecommended: z.boolean().optional(),
  reviewReason: text.max(240).optional(),
  statedTimeline: text.max(120).optional(),
  status: z.enum(["open", "in_progress", "blocked", "completed", "cancelled"]),
  needsInputReason: text.optional(),
  needsInputFor: z.literal("owner").optional(),
  needsClarification: z.boolean().optional(),
});

export const sourceSchema = z.strictObject({
  id: text,
  label: text,
  date,
  project: text.optional(),
  meetingName: text.optional(),
});

const evidenceSchema = z.strictObject({ sourceId: text, quote });
const taskSnapshot = taskFields.extend({ evidence: z.array(evidenceSchema), priorityOverridden: z.boolean().optional() });

export const taskSchema = taskSnapshot.extend({
  id: text,
  latestChange: z.strictObject({ before: taskSnapshot, after: taskSnapshot }).optional(),
});

export const clarificationSchema = z.strictObject({
  question: text.max(240),
  quote: text.max(1_200),
  candidateIds: z.array(text).max(8),
  respondent: text.max(120).optional(),
  leaderDecision: z.boolean().optional(),
  requiresNewSource: z.boolean().optional(),
  taskMatch: z.boolean().optional(),
});

export const savedClarificationSchema = clarificationSchema.extend({
  id: text,
  source: sourceSchema,
  type: z.enum(["scheduled", "recurring", "sync", "chat", "email", "other"]),
  team: z.string().max(120),
});

export const workspaceSchema = z.strictObject({
  tasks: z.array(taskSchema),
  sources: z.array(sourceSchema),
  resolved: z.record(text, z.boolean()),
  includesSampleData: z.boolean(),
  pendingClarifications: savedClarificationSchema.array().optional(),
});

const createProposal = taskFields.partial().extend({
  kind: z.literal("create"),
  title: text,
  quote,
  supportingQuotes: z.array(quote).max(7).optional(),
});

const updateFields = taskFields.partial();
const updateProposal = updateFields.extend({
  kind: z.literal("update"),
  taskId: text,
  quote,
  supportingQuotes: z.array(quote).max(7).optional(),
});

export const responseSchema = z.strictObject({
  proposals: z.array(z.discriminatedUnion("kind", [createProposal, updateProposal])).max(12),
  questions: z.array(z.union([clarificationSchema, text.max(240)])).max(12),
  goalSuggestion: z.strictObject({ goal: text.max(200), quote }).optional(),
});

export type ProposalResponse = z.infer<typeof responseSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type Clarification = z.infer<typeof clarificationSchema>;
export type SavedClarification = z.infer<typeof savedClarificationSchema>;

export const emptyWorkspace: Workspace = { tasks: [], sources: [], resolved: {}, includesSampleData: false };

export function removeSampleData(workspace: Workspace, sample: Workspace): Workspace {
  if (!workspace.includesSampleData) return workspace;
  const sampleTasks = new Set(sample.tasks.map(({ id }) => id));
  const sampleSources = new Set(sample.sources.map(({ id }) => id));
  const tasks = workspace.tasks.filter(({ id }) => !sampleTasks.has(id));
  const taskIds = new Set(tasks.map(({ id }) => id));
  return {
    tasks,
    sources: workspace.sources.filter(({ id }) => !sampleSources.has(id)),
    resolved: Object.fromEntries(Object.entries(workspace.resolved).filter(([id]) => taskIds.has(id))),
    pendingClarifications: workspace.pendingClarifications?.map((item) => ({
      ...item,
      taskMatch: item.taskMatch ?? (item.candidateIds.length > 0 && !item.leaderDecision && !item.requiresNewSource),
      candidateIds: item.candidateIds.filter((id) => taskIds.has(id)),
    })),
    includesSampleData: false,
  };
}

export function overlapsQuote(left: string, right: string) {
  const a = left.trim();
  const b = right.trim();
  return a.includes(b) || b.includes(a);
}

const taskContextWords = /^(?:about|after|before|blocked|cancel\w*|complet\w*|contin\w*|could|deadline|decid\w*|done|due|finish\w*|for|from|has|have|into|monday|tuesday|wednesday|thursday|friday|saturday|sunday|move|need\w*|now|open|over|own\w*|please|progress|publish\w*|review\w*|send\w*|should|speak\w*|said|take|taking|task|that|the|their|them|then|this|today|tomorrow|update\w*|was|were|will|with|work\w*)$/i;

export function taskContextWordsIn(value: string) {
  return (value.toLowerCase().match(/[\p{L}\p{N}]{2,}|\p{N}/gu) ?? []).filter((word) => !taskContextWords.test(word));
}

export function sameTaskTitle(left: string, right: string) {
  if (left.trim().toLowerCase() === right.trim().toLowerCase()) return true;
  const keywords = (title: string) => [...new Set(taskContextWordsIn(title))].sort();
  const a = keywords(left);
  const b = keywords(right);
  return a.length >= 2 && a.join(" ") === b.join(" ");
}

const editFields = taskFields.pick({ title: true, owner: true, dueDate: true, priority: true, status: true, project: true }).partial({ status: true });
export type TaskEdit = z.infer<typeof editFields>;

export function editTask(task: Task, input: TaskEdit): Task {
  const fields = editFields.parse(input);
  const { id, latestChange: _latestChange, ...before } = task;
  const after = { ...before, ...fields, status: fields.status ?? before.status };
  if (Object.hasOwn(fields, "priority") && fields.priority !== before.priority) {
    after.priorityOverridden = true;
    delete after.priorityReason;
  }
  if (after.reviewRecommended && after.owner && after.priority && (fields.owner !== before.owner || fields.priority !== before.priority)) {
    after.reviewRecommended = false;
  }
  if (fields.status && fields.status !== "blocked") delete after.waitingOnLeader;
  if (fields.owner && after.needsInputFor === "owner") {
    delete after.needsInputReason;
    delete after.needsInputFor;
  }
  if (fields.title !== before.title) delete after.needsClarification;
  if (JSON.stringify(after) === JSON.stringify(before)) return task;
  return taskSchema.parse({ ...after, id, latestChange: { before, after } });
}

export function undoTaskChange(task: Task): Task {
  if (!task.latestChange) return task;
  const { before } = task.latestChange;
  return taskSchema.parse({ ...before, id: task.id, evidence: task.evidence });
}

export function validateProposals(
  response: unknown,
  tasks: readonly Pick<Task, "id">[],
  sourceText: string,
) {
  const taskIds = new Set(tasks.map((task) => task.id));

  return responseSchema.superRefine(({ proposals, questions, goalSuggestion }, context) => {
    const targets = new Set<string>();
    for (const question of questions) {
      if (typeof question !== "string" &&
        (!sourceText.includes(question.quote) || question.candidateIds.some((id) => !taskIds.has(id)))) {
        context.addIssue({ code: "custom", path: ["questions"], message: "The question must cite the note and existing task IDs." });
      }
    }
    if (goalSuggestion && !sourceText.includes(goalSuggestion.quote)) {
      context.addIssue({ code: "custom", path: ["goalSuggestion", "quote"], message: "The goal quote must appear verbatim in the submitted source." });
    }
    for (const [index, proposal] of proposals.entries()) {
      if (![proposal.quote, ...proposal.supportingQuotes ?? []].every((excerpt) => sourceText.includes(excerpt))) {
        context.addIssue({
          code: "custom",
          path: ["proposals", index, "quote"],
          message: "The quote must appear verbatim in the submitted source.",
        });
      }

      if (proposal.kind === "update") {
        const { kind: _kind, taskId, quote: _quote, supportingQuotes: _support, ...changes } = proposal;

        if (targets.has(taskId)) {
          context.addIssue({ code: "custom", path: ["proposals", index, "taskId"], message: "Propose at most one update per task." });
        }
        targets.add(taskId);
        if (!taskIds.has(taskId)) {
          context.addIssue({
            code: "custom",
            path: ["proposals", index, "taskId"],
            message: "An update must target an existing task ID.",
          });
        }

        if (Object.values(changes).every((value) => value === undefined)) {
          context.addIssue({
            code: "custom",
            path: ["proposals", index],
            message: "An update must contain at least one changed field.",
          });
        }
      }
    }
  }).safeParse(response);
}

export function applyConfirmedProposals(
  tasks: readonly Task[],
  source: Source,
  sourceText: string,
  response: unknown,
  newTaskId: () => string,
  continuingSource = false,
): Task[] {
  const validated = validateProposals(response, tasks, sourceText);
  if (!validated.success) {
    throw new Error("The proposed changes could not be validated.");
  }
  const { proposals, questions } = validated.data;

  if (questions.some((question) => typeof question === "string" || proposals.some((proposal) =>
    overlapsQuote(question.quote, proposal.quote) ||
    (proposal.kind === "update" && question.candidateIds.includes(proposal.taskId))))) {
    throw new Error("Answer the clarification questions before applying changes.");
  }
  if (tasks.some((task) => task.evidence.some((entry) => entry.sourceId === source.id) &&
    (!continuingSource || proposals.some((proposal) =>
      proposal.kind === "update" ? proposal.taskId === task.id
        : sameTaskTitle(task.title, proposal.title) && (!proposal.project || !task.project || task.project.toLowerCase() === proposal.project.toLowerCase()))))) {
    throw new Error("This source has already been applied.");
  }

  const nextTasks = [...tasks];
  for (const proposal of proposals) {
    const entries = [proposal.quote, ...proposal.supportingQuotes ?? []].map((quote) => ({ sourceId: source.id, quote }));
    if (proposal.kind === "create") {
      const { kind: _kind, quote: _quote, supportingQuotes: _support, ...fields } = proposal;
      const id = newTaskId();
      if (nextTasks.some((task) => task.id === id)) {
        throw new Error("New tasks must have a unique ID.");
      }
      nextTasks.push(taskSchema.parse({ status: "open", ...fields, id, evidence: entries }));
    } else {
      const { kind: _kind, taskId, quote: _quote, supportingQuotes: _support, ...changes } = proposal;
      const index = nextTasks.findIndex((task) => task.id === taskId);
      const { id, latestChange: _latestChange, ...before } = nextTasks[index];
      if (before.priorityOverridden) {
        delete changes.priority;
        delete changes.priorityReason;
      }
      const after = { ...before, ...changes, evidence: [...before.evidence, ...entries] };
      if (changes.status && changes.status !== "blocked") delete after.waitingOnLeader;
      nextTasks[index] = taskSchema.parse({ ...after, id, latestChange: { before, after } });
    }
  }

  return nextTasks;
}

export function confirmWorkspaceUpdate(
  workspace: Workspace, baseline: Workspace, source: Source, notes: string, output: ProposalResponse,
  newTaskId: () => string, answered?: SavedClarification, continuingSource = false,
): Workspace {
  if (answered && !workspace.pendingClarifications?.some(({ id }) => id === answered.id)) {
    throw new Error("This question is no longer pending.");
  }
  for (const proposal of output.proposals) {
    if (proposal.kind === "update") {
      const current = workspace.tasks.find(({ id }) => id === proposal.taskId);
      const reviewed = baseline.tasks.find(({ id }) => id === proposal.taskId);
      if (!current || (current !== reviewed && JSON.stringify(current) !== JSON.stringify(reviewed))) {
        throw new Error("This task changed while you were reviewing.");
      }
    } else if (workspace.tasks.some((task) => sameTaskTitle(task.title, proposal.title) &&
      (!proposal.project || task.project?.toLowerCase() === proposal.project.toLowerCase()))) {
      throw new Error("A matching task is already on your board.");
    }
  }
  const tasks = applyConfirmedProposals(workspace.tasks, source, notes, output, newTaskId, continuingSource);
  const resolved = { ...workspace.resolved };
  for (const change of output.proposals) {
    if (change.kind === "update" && change.needsInputReason &&
      workspace.tasks.find(({ id }) => id === change.taskId)?.needsInputReason !== change.needsInputReason) {
      delete resolved[change.taskId];
    }
  }
  const sources = new Map(workspace.sources.map((entry) => [entry.id, entry]));
  if (answered) sources.set(answered.source.id, answered.source);
  if (output.proposals.length) sources.set(source.id, source);
  return { ...workspace, tasks, resolved, sources: [...sources.values()],
    pendingClarifications: workspace.pendingClarifications?.filter(({ id }) => id !== answered?.id) };
}

export function rememberClarifications(workspace: Workspace, items: readonly SavedClarification[]) {
  const merged = new Map(workspace.pendingClarifications?.map((item) => [item.id, item]));
  for (const item of items) merged.set(item.id, item);
  return { ...workspace, pendingClarifications: [...merged.values()] };
}
