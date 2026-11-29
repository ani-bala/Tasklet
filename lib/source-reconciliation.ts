import { z } from "zod";
import { overlapsQuote, sameTaskTitle, validateProposals } from "./task-records.ts";
import type { Source, Task, ProposalResponse } from "./task-records.ts";

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const speakerLabel = /^([\p{L}][\p{L} .’'-]{0,59}?)(?::\s*|\s*[–—]\s*|\s+-\s*|-\s+)(?=\S)/u;
const modelRowLimit = 12;

export function sourcePassages(notes: string) {
  return notes.split(/\r?\n/).flatMap((line) => {
    const speaker = speakerLabel.exec(line.trim())?.[1].trim();
    return [...sentences.segment(line)].flatMap(({ segment }) => {
      const text = segment.trim();
      return text ? [{ text, speaker }] : [];
    });
  }).map((passage, index) => ({ id: index + 1, ...passage }));
}

const textField = { type: "string" };
const idsField = { type: "array", items: { type: "integer" }, minItems: 1, maxItems: 8 };
const row = <T extends object>(required: string[], properties: T) => ({ type: "object", additionalProperties: false, required, properties });
export const sourceResponseFormat = row(["proposals", "questions"], {
  proposals: { type: "array", maxItems: modelRowLimit, items: row(["kind", "passageIds"], {
    kind: { enum: ["create", "update"] }, taskId: textField, title: textField,
    passageIds: idsField, datePassageId: { type: "integer" },
    owner: textField, project: textField, dueDate: textField, reviewDueDate: textField, reviewDatePassageId: { type: "integer" },
    status: { enum: ["open", "in_progress", "blocked", "completed", "cancelled"] },
    priority: { enum: ["high", "medium", "low"] }, priorityReason: textField,
    decisionMaker: textField, needsInputReason: textField, statedTimeline: textField, reviewReason: textField,
  }) },
  questions: { type: "array", maxItems: modelRowLimit, items: row(["question", "passageId", "candidateIds"], {
    question: textField, passageId: { type: "integer" }, candidateIds: { type: "array", items: textField, maxItems: 8 },
    respondent: textField, leaderDecision: { type: "boolean" }, taskMatch: { type: "boolean" },
  }) },
  goalSuggestion: row(["goal", "passageId"], { goal: textField, passageId: { type: "integer" } }),
});

const envelope = z.strictObject({ proposals: z.array(z.unknown()).max(modelRowLimit), questions: z.array(z.unknown()).max(modelRowLimit), goalSuggestion: z.unknown().optional() });
const record = z.record(z.string(), z.unknown());
const passageIds = z.array(z.number().int().positive()).min(1).max(8);
const calendarDate = z.iso.date();
const proposalKeys = new Set(Object.keys(sourceResponseFormat.properties.proposals.items.properties));
const questionKeys = new Set(Object.keys(sourceResponseFormat.properties.questions.items.properties));
const key = (value?: string) => value?.trim().toLocaleLowerCase("en");
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthPattern = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const explicitByDate = new RegExp(`\\bby\\s+((?:${monthPattern})\\.?\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2})[.!?]?$`, "i");

export function calendarDatesIn(text: string, sourceDate: string) {
  const origin = new Date(sourceDate + "T00:00:00Z");
  const dates = new Set<string>();
  const addOffset = (days: number) => dates.add(new Date(origin.getTime() + days * 86_400_000).toISOString().slice(0, 10));
  for (const date of text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? []) {
    if (calendarDate.safeParse(date).success) dates.add(date);
  }
  for (const [, qualifier, day] of text.matchAll(/\b(?:(next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tomorrow)\b/gi)) {
    const name = day.toLowerCase();
    if (name === "today" || name === "tomorrow") addOffset(name === "today" ? 0 : 1);
    else {
      const days = (weekdays.indexOf(name) - origin.getUTCDay() + 7) % 7;
      addOffset(days || (qualifier?.toLowerCase() === "next" ? 7 : 0));
    }
  }
  const writtenDate = new RegExp(`\\b(?:(${monthPattern})\\.?\\s+(\\d{1,2})|(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthPattern}))(?:(?:st|nd|rd|th)?(?:,?\\s+)(\\d{4}))?\\b`, "gi");
  for (const [, monthFirst, daySecond, dayFirst, monthSecond, year] of text.matchAll(writtenDate)) {
    const month = months.indexOf((monthFirst ?? monthSecond).slice(0, 3).toLowerCase()) + 1;
    const date = `${year ?? origin.getUTCFullYear()}-${String(month).padStart(2, "0")}-${(dayFirst ?? daySecond).padStart(2, "0")}`;
    if (calendarDate.safeParse(date).success) dates.add(date);
  }
  return [...dates];
}

function sameWork(a: { title: string; project?: string }, b: { title: string; project?: string }) {
  return sameTaskTitle(a.title, b.title) && (!a.project || !b.project || key(a.project) === key(b.project));
}

export function reviewReferencedOutput(raw: unknown, context: {
  notes: string; passages: ReturnType<typeof sourcePassages>; tasks: readonly Task[]; sources: readonly Source[];
  incoming: Source; leader?: { name: string; role?: string }; selectedTaskId?: string;
  answers?: readonly { answer: string }[];
}): { output: ProposalResponse; withheld: number } {
  const { notes, passages, tasks, sources, incoming, leader, selectedTaskId } = context;
  const parsed = envelope.parse(raw);
  const byPassage = new Map(passages.map((passage) => [passage.id, passage]));
  const byTask = new Map(tasks.map((task) => [task.id, task]));
  const bySource = new Map(sources.map((source) => [source.id, source]));
  let withheld = 0;
  const reject = () => { withheld++; return []; };
  const resolve = (id: unknown) => typeof id === "number" ? byPassage.get(id)?.text : undefined;
  const quotes = (ids: unknown) => {
    const result = passageIds.safeParse(ids);
    if (!result.success) return;
    const resolved = [...new Set(result.data)].map(resolve);
    if (resolved.every((excerpt): excerpt is string => excerpt !== undefined)) return resolved;
  };
  const blockedTargets = new Set<string>();
  const proposalRows = parsed.proposals.map((item) => record.safeParse(item).data);
  const timesTargeted = new Map<string, number>();
  for (const item of proposalRows) if (item?.kind === "update" && typeof item.taskId === "string") {
    timesTargeted.set(item.taskId, (timesTargeted.get(item.taskId) ?? 0) + 1);
  }

  const questions: ProposalResponse["questions"] = parsed.questions.flatMap((item) => {
    const fields = record.safeParse(item).data;
    if (!fields) return reject();
    const { passageId, ...question } = fields;
    if (Array.isArray(question.candidateIds)) {
      for (const id of question.candidateIds) if (typeof id === "string" && byTask.has(id)) blockedTargets.add(id);
    }
    const quote = resolve(passageId);
    if (!quote || Object.keys(fields).some((field) => !questionKeys.has(field))) return reject();
    if (question.candidateIds instanceof Array && question.candidateIds.length > 1) delete question.leaderDecision;
    const result = validateProposals({ proposals: [], questions: [{ ...question, quote }] }, tasks, notes);
    return result.success ? result.data.questions : reject();
  });

  const candidates: ProposalResponse["proposals"] = proposalRows.flatMap((item) => {
    if (!item) return reject();
    const { passageIds, datePassageId, reviewDatePassageId, ...fields } = item;
    const evidence = quotes(passageIds);
    if (!evidence || Object.keys(item).some((field) => !proposalKeys.has(field))) return reject();
    const [primary, ...support] = evidence;
    const current = typeof fields.taskId === "string" && fields.kind === "update" ? byTask.get(fields.taskId) : undefined;
    if (fields.kind === "update" && (!current || (timesTargeted.get(current.id) ?? 0) > 1 || blockedTargets.has(current.id))) return reject();
    if (selectedTaskId !== undefined && (selectedTaskId ? current?.id !== selectedTaskId : fields.kind !== "create")) return reject();

    for (const [field, value] of Object.entries(fields)) {
      if (typeof value === "string" && !value.trim() && field !== "title" && field !== "taskId") delete fields[field];
    }
    const decisionMaker = fields.decisionMaker ?? current?.decisionMaker;
    const reviewPassage = typeof reviewDatePassageId === "number" ? byPassage.get(reviewDatePassageId) : undefined;
    const reviewDate = calendarDate.safeParse(fields.reviewDueDate);
    const reviewEvidence = reviewPassage && Array.isArray(passageIds) && passageIds.includes(reviewPassage.id) &&
      typeof decisionMaker === "string" && key(reviewPassage.speaker) === key(decisionMaker) &&
      reviewDate.success && calendarDatesIn(reviewPassage.text, incoming.date).includes(reviewDate.data)
      ? reviewPassage.text : undefined;
    if (fields.reviewDueDate !== undefined && !reviewEvidence) {
      delete fields.reviewDueDate;
      withheld++;
    }
    if (fields.kind === "create" && fields.dueDate === undefined && typeof fields.owner === "string" && Array.isArray(passageIds)) {
      const owner = key(fields.owner);
      if (key(byPassage.get(passageIds[0])?.speaker) === owner) {
        // Only recover an explicit dated deadline from the owner's own cited words.
        const dates = new Set(passages.filter(({ id, speaker }) => passageIds.includes(id) && key(speaker) === owner)
          .flatMap(({ text }) => calendarDatesIn(explicitByDate.exec(text)?.[1] ?? "", incoming.date)));
        if (dates.size === 1) [fields.dueDate] = dates;
      }
    }
    if (fields.dueDate !== undefined) {
      const date = calendarDate.safeParse(fields.dueDate);
      const cited = resolve(datePassageId);
      const dateEvidence = (datePassageId === undefined ? evidence : cited && evidence.includes(cited) ? [cited] : [])
        .filter((excerpt) => excerpt !== reviewEvidence);
      const answerText = selectedTaskId !== undefined ? context.answers?.map(({ answer }) => answer).join("\n") ?? "" : "";
      const supportedDates = calendarDatesIn([...dateEvidence, answerText].join("\n"), incoming.date);
      if (!date.success || !dateEvidence.length || !supportedDates.includes(date.data)) {
        delete fields.dueDate;
        withheld++;
      }
    }
    if (current?.priorityOverridden) {
      delete fields.priority;
      delete fields.priorityReason;
    }
    if (fields.reviewReason && !current?.priorityOverridden && !["completed", "cancelled"].includes(String(fields.status ?? current?.status))) {
      fields.reviewRecommended = true;
      fields.potentialSignificance = true;
      fields.assessmentConfidence = "limited";
    }
    if (fields.status === "completed" || fields.status === "cancelled") {
      if (current?.reviewRecommended) fields.reviewRecommended = false;
      delete fields.needsInputReason;
    }
    const isLeader = leader && typeof decisionMaker === "string" &&
      [key(leader.name), key(leader.role)].includes(key(decisionMaker));
    if (fields.needsInputReason && isLeader && (fields.status ?? current?.status) === "blocked") fields.waitingOnLeader = true;
    else if (fields.needsInputReason && !isLeader) delete fields.needsInputReason;
    if (fields.kind === "create" && incoming.project) fields.project ??= incoming.project;

    const quote = selectedTaskId === undefined ? primary : notes;
    const result = validateProposals({
      proposals: [{ ...fields, quote, ...(support.length > 0 && selectedTaskId === undefined && { supportingQuotes: support }) }],
      questions: [],
    }, tasks, notes);
    if (!result.success) return reject();
    const [proposal] = result.data.proposals;

    if (current && selectedTaskId === undefined) {
      if (current.project && incoming.project && key(current.project) !== key(incoming.project)) return reject();
      if (current.evidence.some(({ sourceId }) => (bySource.get(sourceId)?.date ?? "") > incoming.date)) {
        questions.push({ question: `Do you have a newer update for “${current.title.slice(0, 100)}”?`, quote, candidateIds: [current.id], requiresNewSource: true });
        return reject();
      }
      const sameTitle = tasks.filter((task) => sameTaskTitle(task.title, current.title));
      if (sameTitle.length > 1) {
        const explicitProject = incoming.project || (proposal.project && evidence.some((passage) =>
          key(passage)?.includes(key(proposal.project) ?? "")) ? proposal.project : undefined);
        const matches = sameTitle.filter((task) => explicitProject
          ? key(task.project) === key(explicitProject)
          : incoming.meetingName && task.evidence.some(({ sourceId }) => key(bySource.get(sourceId)?.meetingName) === key(incoming.meetingName)));
        if (matches.length !== 1 || matches[0].id !== current.id) {
          questions.push({ question: `Which “${current.title.slice(0, 100)}” does this refer to?`, quote, candidateIds: sameTitle.slice(0, 8).map(({ id }) => id), taskMatch: true });
          return reject();
        }
      }
    }
    if (proposal.kind === "create") {
      const matches = tasks.filter((task) => sameWork(task, proposal));
      if (matches.length) {
        questions.push({ question: `Is “${proposal.title.slice(0, 100)}” a separate task?`, quote, candidateIds: matches.slice(0, 8).map(({ id }) => id), taskMatch: true });
        return reject();
      }
    }
    return [proposal];
  });

  const proposals = candidates.filter((proposal) => {
    const relatedQuestion = questions.some((question) => typeof question !== "string" &&
      (overlapsQuote(question.quote, proposal.quote) || (proposal.kind === "update" && question.candidateIds.includes(proposal.taskId))));
    const duplicate = proposal.kind === "create" && candidates.some((other) => other !== proposal && other.kind === "create" && sameWork(other, proposal));
    if (relatedQuestion || duplicate) withheld++;
    return !relatedQuestion && !duplicate;
  });

  let goalSuggestion: ProposalResponse["goalSuggestion"];
  if (parsed.goalSuggestion !== undefined && selectedTaskId === undefined) {
    const goal = record.safeParse(parsed.goalSuggestion).data;
    const quote = resolve(goal?.passageId);
    const result = validateProposals({ proposals: [], questions: [], goalSuggestion: { goal: goal?.goal, quote } }, tasks, notes);
    if (result.success) goalSuggestion = result.data.goalSuggestion;
    else withheld++;
  }
  const uniqueQuestions = [...new Map(questions.map((question) => [
    typeof question === "string" ? question : question.quote, question,
  ])).values()].slice(0, modelRowLimit);
  const output = validateProposals({ proposals, questions: uniqueQuestions, goalSuggestion }, tasks, notes);
  if (!output.success) throw new Error("invalid_proposal");
  return { output: output.data, withheld };
}
