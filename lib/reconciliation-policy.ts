import { overlapsQuote, sameTaskTitle, taskContextWordsIn, validateProposals } from "./task-records.ts";
import type { Clarification, Source, Task, ProposalResponse } from "./task-records.ts";

const canonical = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";

const firstPersonWork = /^(?:I['’](?:ll|m)\s|I\s+(?:am|will|need)\s)/i;
const workUnderway = /^(?:(?:I['’]m|I am)\s+)?(?:still\s+)?working on\b/i;
const approvalDependency = /\b(?:blocked|waiting|until|before proceeding|need(?:s|ed)?\b[^.!?]*\b(?:permission|approval|sign[- ]off))\b/i;
const speakerLabel = /^([\p{L}][\p{L} .’'-]{0,59}):\s*(.+)$/u;
const namedPermission = /\bneeds?\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})['’]s\s+(?:approval|permission|sign[- ]off)\b/u;
const namedDependency = /\b(?:blocked until|waiting for)\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:to approve|approves?|to sign off|signs off)\b/u;
const namedOwner = /^([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:now owns|owns|is taking over|will take over)\b/u;
const significantSignal = /\b(?:launch(?:ing|es)?|strategic milestone|customer escalation|escalated customer|(?:major|critical) customer (?:issue|complaint)|financial risk|material loss|critical dependenc(?:y|ies)|unresolved (?:strategic|budget) decision)\b/i;
const relativeTimeline = /\b(?:next (?:week|month|quarter)|later this (?:week|month|quarter)|this (?:week|month|quarter))\b/i;
const authority = /\b(?:approv\w*|permission|sign[- ]off|signs off|decid\w*|decision|authoriz\w*)\b/i;
const undecided = /\b(?:no decision|not yet decided|undecided|which (?:phase|option|proposal|approach|vendor|supplier|project)\b)/i;
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const explicitHandoff = /\b(?:will take over|is taking over)\b/i;
const deadlineMove = /^(?:move|change|push back|extend)\s+.*\bdeadline\b/i;

function statedWeekdayDeadline(quote: string, sourceDate: string) {
  const matches = [...quote.matchAll(/\b(?:by\s+|due\s+(?:on\s+)?|deadline\s+(?:to|is|on)\s+)(?:(this|next)\s+)?(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b(?!\s*,?\s*(?:\d|Jan\w*|Feb\w*|Mar\w*|Apr\w*|May\b|Jun\w*|Jul\w*|Aug\w*|Sep\w*|Oct\w*|Nov\w*|Dec\w*))/gi)];
  if (matches.length !== 1 || /\b(?:originally|was due|no longer)\b/i.test(quote)) return undefined;
  const date = new Date(`${sourceDate}T00:00:00Z`);
  const [, qualifier, name] = matches[0];
  const weekday = weekdays.indexOf(name.toLowerCase());
  const days = (weekday - date.getUTCDay() + 7) % 7;
  date.setUTCDate(date.getUTCDate() + (!days && qualifier?.toLowerCase() === "next" ? 7 : days));
  return date.toISOString().slice(0, 10);
}

function hasTaskContext(task: Task, quote: string, project?: string) {
  const words = new Set(taskContextWordsIn(quote));
  const names = new Set(taskContextWordsIn(`${task.owner ?? ""} ${task.decisionMaker ?? ""}`));
  const inQuote = (text: string) => taskContextWordsIn(text).filter((word) => words.has(word) && !names.has(word));
  if (project && task.project && canonical(project) !== canonical(task.project)) return false;
  const titleWords = new Set(taskContextWordsIn(task.title).filter((word) => !names.has(word)));
  return new Set(inQuote(task.title)).size >= Math.min(Math.max(titleWords.size, 1), 2) ||
    task.evidence.slice(-2).some((entry) => new Set(inQuote(entry.quote)).size >= 2);
}

function groundRespondent(question: Clarification, tasks: readonly Task[], leader?: { name: string; role?: string }): Clarification {
  const { respondent, leaderDecision, requiresNewSource: _requiresNewSource, ...scoped } = question;
  const speaker = speakerLabel.exec(question.quote)?.[1];
  const candidates = tasks.filter((task) => question.candidateIds.includes(task.id));
  const sharedOwner = candidates[0]?.owner;
  const owner = sharedOwner && candidates.every((task) => canonical(task.owner) === canonical(sharedOwner)) ? sharedOwner : undefined;
  if (leaderDecision && leader && authority.test(question.quote)) {
    const named = (namedPermission.exec(question.quote) ?? namedDependency.exec(question.quote))?.[1];
    const statement = canonical(question.quote);
    const identity = [leader.name, leader.role].find((value) => value &&
      (canonical(named) === canonical(value) ||
        [" must approve", " must decide", " needs to approve", " needs to decide", " to approve", " to decide"].some((action) =>
          ` ${statement.replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${canonical(value)}${action} `))));
    if (identity) return { ...scoped, leaderDecision: true, respondent: leader.name };
  }
  const supported = [owner, speaker].find((name) => name && canonical(name) === canonical(respondent)) ?? owner ?? speaker;
  return supported ? { ...scoped, respondent: supported } : scoped;
}

type GroundedCommitment = {
  quote: string;
  title: string;
  fields: Partial<Pick<Task, "owner" | "decisionMaker" | "status" | "dueDate" | "statedTimeline">>;
};

function namedCommitments(notes: string, sourceDate: string): GroundedCommitment[] {
  const commitments: GroundedCommitment[] = [];
  const topic = (value: string) => value.trim().replace(/^(?:the|a|an|my)\s+/i, "").replace(/[.!?]+$/, "").replace(/\bad-copy\b/gi, "ad copy");
  for (const line of notes.split(/\r?\n/).map((entry) => entry.trim())) {
    const labelled = speakerLabel.exec(line);
    if (!labelled) continue;
    const [, owner, speech] = labelled;
    const dueDate = statedWeekdayDeadline(line, sourceDate);
    const work = workUnderway.exec(speech);
    if (work && dueDate && !/[.!?]\s+\S/.test(speech)) {
      const subject = topic(speech.slice(work[0].length).replace(/\s+(?:which\s+is\s+)?(?:by|due)\b.*$/i, ""));
      if (taskContextWordsIn(subject).length >= 2) {
        const building = /^building\s+/i.exec(subject);
        const title = building ? `Build ${topic(subject.slice(building[0].length))}` : `Complete ${subject}`;
        commitments.push({ quote: line, title, fields: { owner, dueDate, status: "in_progress" } });
      }
      continue;
    }
    const attendance = /^I have\s+(.+?)\s+to attend\s+((?:this|next)\s+(?:week|month|quarter))[.!]?$/i.exec(speech);
    if (attendance && taskContextWordsIn(attendance[1]).length) {
      commitments.push({ quote: line, title: `Attend ${topic(attendance[1])}`, fields: { owner, status: "open", statedTimeline: attendance[2] } });
      continue;
    }
    const approval = namedPermission.exec(speech);
    if (!approval || !/\b(?:go ahead|move to the next step|proceed|before|until)\b/i.test(speech)) continue;
    const ready = /^(.+?)\s+is ready[.!]\s+(I\s+need\s+.+)$/i.exec(speech);
    if (ready && taskContextWordsIn(ready[1]).length >= 2) {
      const subject = topic(ready[1]);
      const approvalQuote = ready[2];
      const readinessQuote = speech.slice(0, speech.lastIndexOf(approvalQuote)).trimEnd();
      commitments.push({ quote: readinessQuote, title: `Complete ${subject}`, fields: { status: "completed" } });
      commitments.push({ quote: approvalQuote, title: `Get approval for next steps on ${subject}`, fields: { owner, decisionMaker: approval[1], status: "blocked" } });
      continue;
    }
    const approvedWork = /\b(finalize|complete|finish|submit|publish)\s+(.+?)[.!]?$/i.exec(speech);
    if (approvedWork && taskContextWordsIn(approvedWork[2]).length >= 2) {
      const subject = topic(approvedWork[2]).replace(/^programs from (.+)$/i, "$1 programs");
      const verb = approvedWork[1][0].toUpperCase() + approvedWork[1].slice(1).toLowerCase();
      commitments.push({ quote: line, title: `${verb} ${subject}`, fields: { owner, decisionMaker: approval[1], status: "blocked" } });
    }
  }
  return commitments;
}

function reconcileCommitment(commitment: GroundedCommitment, tasks: readonly Task[], source: Source): {
  quote: string; proposal?: ProposalResponse["proposals"][number]; question?: Clarification;
} {
  const { title, quote, fields } = commitment;
  const titleWords = new Set(taskContextWordsIn(title));
  const matches = tasks.filter((task) => {
    if (source.project && task.project && canonical(source.project) !== canonical(task.project)) return false;
    if (sameTaskTitle(task.title, title)) return true;
    if (fields.status !== "completed" || /\b(?:approval|approve|next steps)\b/i.test(task.title)) return false;
    const words = taskContextWordsIn(task.title);
    return words.length >= 2 && words.every((word) => titleWords.has(word));
  });
  if (matches.length > 1) {
    const projectMatches = matches.filter(({ project }) => project && canonical(quote).includes(canonical(project)));
    if (projectMatches.length === 1) matches.splice(0, matches.length, projectMatches[0]);
  }
  if (matches.length > 1) return { quote, question: {
    question: `Which task does “${title.slice(0, 120)}” refer to?`, quote, candidateIds: matches.slice(0, 8).map(({ id }) => id), taskMatch: true,
  } };
  const [existing] = matches;
  if (existing) return { quote, proposal: { kind: "update", taskId: existing.id, quote, ...fields } };
  return { quote, proposal: { kind: "create", title, quote, ...fields } };
}

export function verifyReconciliation(
  raw: unknown,
  tasks: readonly Task[],
  sources: readonly Source[],
  incoming: Source,
  notes: string,
  leader?: { name: string; role?: string },
  clarifications: readonly { question: string; answer: string }[] = [],
  selectedTaskId?: string,
): ProposalResponse {
  const candidate = raw as { proposals?: unknown[]; questions?: unknown[] } | null;
  const grounded = selectedTaskId === undefined && Array.isArray(candidate?.questions)
    ? namedCommitments(notes, incoming.date).map((commitment) => reconcileCommitment(commitment, tasks, incoming)) : [];
  const groundedScope = (quote: unknown) => typeof quote === "string" && quote.trim() && notes.includes(quote) &&
    grounded.some((entry) => overlapsQuote(entry.quote, quote));
  const optionalText = ["owner", "project", "decisionMaker", "priorityReason", "needsInputReason", "reviewReason", "statedTimeline"];
  const normalized = candidate && Array.isArray(candidate.proposals) ? {
    ...candidate,
    proposals: [...candidate.proposals.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [entry];
      const fields = Object.fromEntries(Object.entries(entry).filter(([key, value]) =>
        !(optionalText.includes(key) && typeof value === "string" && !value.trim())));
      // An answer can corroborate the scoped excerpt. Keep the original conversation quote on the task.
      if (selectedTaskId !== undefined && typeof fields.quote === "string") {
        const citation = fields.quote.trim();
        if (/\p{L}{2}/u.test(citation) &&
          (notes.includes(citation) || clarifications.some(({ answer }) => answer.includes(citation)))) {
          fields.quote = notes;
        }
      }
      const validTarget = fields.kind !== "update" || fields.taskId === "" || tasks.some(({ id }) => id === fields.taskId);
      return groundedScope(fields.quote) && validTarget ? [] : [fields];
    }), ...grounded.flatMap(({ proposal }) => proposal ? [proposal] : [])],
    questions: Array.isArray(candidate.questions) ? [
      ...candidate.questions.filter((entry) => !entry || typeof entry !== "object" || !("quote" in entry) || !groundedScope(entry.quote)),
      ...grounded.flatMap(({ question }) => question ? [question] : []),
    ] : candidate.questions,
  } : raw;
  const result = validateProposals(normalized, tasks, notes);
  if (!result.success) throw new Error("invalid_proposal");
  if (result.data.questions.some((question) => typeof question === "string")) {
    return { proposals: [], questions: result.data.questions };
  }
  const questions = result.data.questions.flatMap((question) => {
    if (typeof question === "string") return [];
    if (question.taskMatch || (!question.leaderDecision && question.candidateIds.length > 0)) {
      const candidateIds = tasks.filter((task) => question.candidateIds.includes(task.id) &&
        hasTaskContext(task, question.quote, incoming.project)).map(({ id }) => id);
      return [groundRespondent({ ...question, taskMatch: true, candidateIds }, tasks, leader)];
    }
    return [groundRespondent(question, tasks, leader)];
  });
  const proposals: ProposalResponse["proposals"] = [];
  const sourceById = new Map(sources.map((entry) => [entry.id, entry]));
  const ids = new Map(tasks.map((task) => [task.id, task]));
  const newTasks: { title: string; project?: string }[] = [];
  const reviewed = [...result.data.proposals];
  if (selectedTaskId === undefined && !reviewed.length) {
    const quote = notes.trim();
    const owner = explicitHandoff.test(quote) ? namedOwner.exec(quote)?.[1] : undefined;
    const dueDate = deadlineMove.test(quote) ? statedWeekdayDeadline(quote, incoming.date) : undefined;
    if ((owner || dueDate) && !/[\r\n]|[.!?]\s+\S/.test(quote)) {
      const matching = tasks.filter((task) => hasTaskContext(task, quote, incoming.project));
      if (matching.length === 1 && questions.every((question) => question.taskMatch &&
        overlapsQuote(question.quote, quote) && question.candidateIds.every((id) => id === matching[0].id))) {
        questions.length = 0;
        reviewed.push({ kind: "update", taskId: matching[0].id, quote, ...(owner && { owner }), ...(dueDate && { dueDate }) });
      }
      if (matching.length > 1 && !questions.length) questions.push(groundRespondent({
        question: "Which task should this update?", quote,
        candidateIds: matching.slice(0, 8).map(({ id }) => id), taskMatch: true,
      }, tasks, leader));
    }
  }
  for (const proposal of reviewed) {
    const lines = notes.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.includes(proposal.quote.trim()));
    const labelled = lines.length === 1 ? speakerLabel.exec(lines[0]) : null;
    const speech = labelled?.[2] ?? proposal.quote.trim();
    const previous = proposal.kind === "update" ? ids.get(proposal.taskId) : undefined;
    const groundedUpdate = grounded.some(({ proposal: explicit }) =>
      explicit?.kind === "update" && explicit.taskId === previous?.id && explicit.quote === proposal.quote);
    if (previous && selectedTaskId === undefined && !groundedUpdate) {
      if (!hasTaskContext(previous, proposal.quote, incoming.project)) {
        const candidateIds = tasks.filter((task) => hasTaskContext(task, proposal.quote, incoming.project)).slice(0, 8).map(({ id }) => id);
        questions.push(groundRespondent({
          question: "Is this a new task or an update to an existing task?", quote: proposal.quote, candidateIds, taskMatch: true,
        }, tasks, leader));
        continue;
      }
      const sameTitle = tasks.filter((task) => sameTaskTitle(task.title, previous.title));
      if (sameTitle.length > 1) {
        const projectInQuote = (task: Task) => {
          const project = canonical(task.project);
          return project && ` ${canonical(proposal.quote).replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${project} `);
        };
        const projectMatches = sameTitle.filter((task) => (incoming.project && canonical(task.project) === canonical(incoming.project)) || projectInQuote(task));
        const meetingMatches = incoming.meetingName && sameTitle.filter((task) => task.evidence.some(({ sourceId }) =>
          canonical(sourceById.get(sourceId)?.meetingName) === canonical(incoming.meetingName)));
        const matches = projectMatches.length || !meetingMatches ? projectMatches : meetingMatches;
        if (matches.length !== 1 || matches[0].id !== previous.id) {
          questions.push(groundRespondent({
            question: `Which “${previous.title.slice(0, 120)}” does this refer to?`, quote: proposal.quote,
            candidateIds: [...new Set([previous.id, ...sameTitle.map((task) => task.id)])].slice(0, 8), taskMatch: true,
          }, tasks, leader));
          continue;
        }
      }
    }
    const explicitOwner = namedOwner.exec(speech)?.[1];
    if (explicitOwner) proposal.owner = explicitOwner;
    const explicitDeadline = statedWeekdayDeadline(proposal.quote, incoming.date);
    if (explicitDeadline) proposal.dueDate = explicitDeadline;
    if (previous?.priorityOverridden) {
      delete proposal.priority;
      delete proposal.priorityReason;
    }
    const readyStatement = proposal.status === "completed" && /\bis ready\b/i.test(proposal.quote);
    if (!readyStatement && (firstPersonWork.test(speech) || (labelled && workUnderway.test(speech))) && !/\b(?:ask|assign|delegate)\b/i.test(speech)) {
      const speakerAnswer = clarifications.find(({ question }) => /\bwho (?:said|spoke|will|is responsible)\b/i.test(question))?.answer;
      if (labelled) {
        if (previous?.owner === labelled[1]) delete proposal.owner;
        else proposal.owner = labelled[1];
      } else if (speakerAnswer && /^[\p{L}][\p{L} .’'-]{0,59}$/u.test(speakerAnswer)) {
        proposal.owner = speakerAnswer;
      } else if (!previous?.owner || (proposal.owner && canonical(proposal.owner) !== canonical(previous.owner))) {
        questions.push({ question: "Who said they would do this work?", quote: proposal.quote,
          candidateIds: previous ? [previous.id] : [] });
        continue;
      } else {
        delete proposal.owner;
      }
    }
    const namedApprover = (namedPermission.exec(proposal.quote) ?? namedDependency.exec(proposal.quote))?.[1];
    if (selectedTaskId === undefined && proposal.needsClarification && undecided.test(proposal.quote)) {
      const question = groundRespondent({
        question: `What’s your decision on “${(proposal.title ?? previous?.title ?? "this item").slice(0, 120)}”?`,
        quote: proposal.quote, candidateIds: previous ? [previous.id] : [], leaderDecision: true,
      }, tasks, leader);
      if (question.leaderDecision) {
        questions.push(question);
        continue;
      }
    }
    if (namedApprover) proposal.decisionMaker = namedApprover;
    if (workUnderway.test(speech) && proposal.status !== "blocked") proposal.status = "in_progress";
    if (proposal.decisionMaker && canonical(proposal.owner) === canonical(proposal.decisionMaker)
      && approvalDependency.test(proposal.quote)) {
      delete proposal.owner;
    }
    if ((proposal.owner ?? previous?.owner) && proposal.needsInputFor === "owner") delete proposal.needsInputFor;
    if (namedApprover && (proposal.status ?? previous?.status) === "blocked"
      && canonical(namedApprover) === canonical(leader?.name)) {
      proposal.needsInputReason ??= "Review the approval needed to continue.";
      proposal.waitingOnLeader = true;
    } else if (namedApprover && canonical(namedApprover) !== canonical(leader?.name)) {
      delete proposal.needsInputReason;
      if (previous?.waitingOnLeader) proposal.waitingOnLeader = false;
    }
    if (proposal.waitingOnLeader) {
      const approver = canonical(proposal.decisionMaker);
      if ((proposal.status ?? previous?.status) !== "blocked" || !proposal.needsInputReason
        || !approver || !canonical(proposal.quote).includes(approver)
        || ![canonical(leader?.name), canonical(leader?.role)].includes(approver)
        || !approvalDependency.test(proposal.quote)) {
        delete proposal.waitingOnLeader;
      }
    }
    const signal = significantSignal.exec(proposal.quote);
    if (proposal.statedTimeline && !proposal.quote.includes(proposal.statedTimeline)) delete proposal.statedTimeline;
    if (signal) {
      proposal.potentialSignificance = true;
      proposal.statedTimeline ??= relativeTimeline.exec(proposal.quote)?.[0];
      if (/^(?:we\b|we['’])/i.test(speech) && !/\b(?:owns|assigned to|taking over)\b/i.test(speech)) {
        delete proposal.owner;
      }
      if (!previous?.priority && !previous?.priorityOverridden && /launch/i.test(signal[0])
        && !/\b(?:critical|high priority|urgent|customer impact|revenue|risk|blocked)\b/i.test(proposal.quote)) {
        delete proposal.priority;
        delete proposal.priorityReason;
      }
    } else if (proposal.potentialSignificance) {
      delete proposal.potentialSignificance;
    }
    const status = proposal.status ?? previous?.status;
    const priority = proposal.priority ?? previous?.priority;
    const owner = proposal.owner ?? previous?.owner;
    if (status === "completed" || status === "cancelled") {
      if (previous?.reviewRecommended || proposal.reviewRecommended) proposal.reviewRecommended = false;
    } else if (signal && (!owner || !priority || proposal.assessmentConfidence === "limited")) {
      proposal.assessmentConfidence = "limited";
      proposal.reviewRecommended = true;
      const missing = [!owner ? "who owns it" : "", !priority ? "its priority" : ""].filter(Boolean).join(" and ");
      proposal.reviewReason = missing
        ? `The note mentions a ${signal[0].toLowerCase().startsWith("launch") ? "launch" : signal[0].toLowerCase()}. Confirm ${missing}.`
        : "The note flags potentially significant work. Check its impact before setting the priority.";
    } else if (proposal.reviewRecommended || (previous?.reviewRecommended && owner && priority)) {
      proposal.reviewRecommended = false;
      delete proposal.reviewReason;
      if (owner && priority && proposal.assessmentConfidence !== "limited") proposal.assessmentConfidence = "supported";
    }
    if (proposal.kind === "update") {
      const task = ids.get(proposal.taskId)!;
      if (task.evidence.some((entry) => (sourceById.get(entry.sourceId)?.date ?? "") > incoming.date)) {
        questions.push({ question: `“${task.title.slice(0, 100)}” has a newer update. Is there a more recent note confirming this change?`,
          quote: proposal.quote, candidateIds: [task.id], requiresNewSource: true });
        continue;
      }
    } else {
      proposal.project ??= incoming.project;
      const matches = (task: { title: string; project?: string }) => sameTaskTitle(task.title, proposal.title) &&
        (!proposal.project || !task.project || canonical(task.project) === canonical(proposal.project));
      const possible = tasks.filter(matches);
      if (possible.length || newTasks.some(matches)) {
        if (possible.length) questions.push(groundRespondent({
          question: `Is “${proposal.title.slice(0, 120)}” a separate task or an update?`,
          quote: proposal.quote, candidateIds: possible.slice(0, 8).map((task) => task.id), taskMatch: true,
        }, tasks, leader));
        continue;
      }
      newTasks.push(proposal);
    }
    proposals.push(proposal);
  }
  const byQuote = new Map<string, Clarification>();
  for (const question of questions) {
    const earlier = byQuote.get(question.quote);
    if (!earlier) byQuote.set(question.quote, question);
    else byQuote.set(question.quote, { ...(question.requiresNewSource || question.leaderDecision ? question : earlier),
      requiresNewSource: earlier.requiresNewSource || question.requiresNewSource,
      candidateIds: [...new Set([...earlier.candidateIds, ...question.candidateIds])].slice(0, 8) });
  }
  const rechecked = validateProposals({
    ...result.data,
    questions: [...byQuote.values()],
    proposals: proposals.filter((proposal) => !questions.some((question) =>
      overlapsQuote(question.quote, proposal.quote) ||
      (proposal.kind === "update" && question.candidateIds.includes(proposal.taskId)))),
  }, tasks, notes);
  if (!rechecked.success) throw new Error("invalid_proposal");
  return rechecked.data;
}
