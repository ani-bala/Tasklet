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

export const workspaceSchema = z.strictObject({
  tasks: z.array(taskSchema),
  sources: z.array(sourceSchema),
  resolved: z.record(text, z.boolean()),
  includesSampleData: z.boolean(),
});

const createProposal = taskFields.partial().extend({
  kind: z.literal("create"),
  title: text,
  quote,
});

const updateFields = taskFields.partial();
const updateProposal = updateFields.extend({
  kind: z.literal("update"),
  taskId: text,
  quote,
});

export const responseSchema = z.strictObject({
  proposals: z.array(z.discriminatedUnion("kind", [createProposal, updateProposal])).max(12),
  questions: z.array(text.max(240)).max(4),
  goalSuggestion: z.strictObject({ goal: text.max(200), quote }).optional(),
});

export type ProposalResponse = z.infer<typeof responseSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;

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

  return responseSchema.superRefine(({ proposals, goalSuggestion }, context) => {
    const targets = new Set<string>();
    if (goalSuggestion && !sourceText.includes(goalSuggestion.quote)) {
      context.addIssue({ code: "custom", path: ["goalSuggestion", "quote"], message: "The goal quote must appear verbatim in the submitted source." });
    }
    for (const [index, proposal] of proposals.entries()) {
      if (!sourceText.includes(proposal.quote)) {
        context.addIssue({
          code: "custom",
          path: ["proposals", index, "quote"],
          message: "The quote must appear verbatim in the submitted source.",
        });
      }

      if (proposal.kind === "update") {
        const { kind: _kind, taskId, quote: _quote, ...changes } = proposal;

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
): Task[] {
  const validated = validateProposals(response, tasks, sourceText);
  if (!validated.success) {
    throw new Error("The proposed changes could not be validated.");
  }
  const { proposals, questions } = validated.data;

  if (questions.length > 0) {
    throw new Error("Answer the clarification questions before applying changes.");
  }
  if (tasks.some((task) => task.evidence.some((entry) => entry.sourceId === source.id))) {
    throw new Error("This source has already been applied.");
  }

  const nextTasks = [...tasks];
  for (const proposal of proposals) {
    const entry = { sourceId: source.id, quote: proposal.quote };
    if (proposal.kind === "create") {
      const { kind: _kind, quote: _quote, ...fields } = proposal;
      const id = newTaskId();
      if (nextTasks.some((task) => task.id === id)) {
        throw new Error("New tasks must have a unique ID.");
      }
      nextTasks.push(taskSchema.parse({ status: "open", ...fields, id, evidence: [entry] }));
    } else {
      const { kind: _kind, taskId, quote: _quote, ...changes } = proposal;
      const index = nextTasks.findIndex((task) => task.id === taskId);
      const { id, latestChange: _latestChange, ...before } = nextTasks[index];
      if (before.priorityOverridden) {
        delete changes.priority;
        delete changes.priorityReason;
      }
      const after = { ...before, ...changes, evidence: [...before.evidence, entry] };
      if (changes.status && changes.status !== "blocked") delete after.waitingOnLeader;
      nextTasks[index] = taskSchema.parse({ ...after, id, latestChange: { before, after } });
    }
  }

  return nextTasks;
}
