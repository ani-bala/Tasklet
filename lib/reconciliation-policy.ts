import { overlapsQuote, validateProposals } from "./task-records.ts";
import type { Clarification, Source, Task, ProposalResponse } from "./task-records.ts";

const canonical = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";

const firstPersonWork = /^(?:I['’](?:ll|m)\s|I\s+(?:am|will|need)\s)/i;
const approvalDependency = /\b(?:blocked|waiting|until|before proceeding|need(?:s|ed)?\b[^.!?]*\b(?:permission|approval|sign[- ]off))\b/i;
const speakerLabel = /^([\p{L}][\p{L} .’'-]{0,59}):\s*(.+)$/u;
const namedPermission = /\bneeds?\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})['’]s\s+(?:approval|permission|sign[- ]off)\b/u;
const namedDependency = /\b(?:blocked until|waiting for)\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:to approve|approves?|to sign off|signs off)\b/u;
const namedOwner = /^([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:now owns|owns|is taking over)\b/u;
const significantSignal = /\b(?:launch(?:ing|es)?|strategic milestone|customer escalation|escalated customer|(?:major|critical) customer (?:issue|complaint)|financial risk|material loss|critical dependenc(?:y|ies)|unresolved (?:strategic|budget) decision)\b/i;
const relativeTimeline = /\b(?:next (?:week|month|quarter)|later this (?:week|month|quarter)|this (?:week|month|quarter))\b/i;
const authority = /\b(?:approv\w*|permission|sign[- ]off|signs off|decid\w*|decision|authoriz\w*)\b/i;
const undecided = /\b(?:no decision|not yet decided|undecided|which (?:phase|option|proposal|approach|vendor|supplier|project)\b)/i;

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
  const candidate = raw as { proposals?: unknown[] } | null;
  const optionalText = ["owner", "project", "decisionMaker", "priorityReason", "needsInputReason", "reviewReason", "statedTimeline"];
  const normalized = candidate && Array.isArray(candidate.proposals) ? {
    ...candidate,
    proposals: candidate.proposals.map((entry) => {
      if (!entry || typeof entry !== "object") return entry;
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
      return fields;
    }),
  } : raw;
  const result = validateProposals(normalized, tasks, notes);
  if (!result.success) throw new Error("invalid_proposal");
  if (result.data.questions.some((question) => typeof question === "string")) {
    return { proposals: [], questions: result.data.questions };
  }
  const questions = result.data.questions.flatMap((question) =>
    typeof question === "string" ? [] : [groundRespondent(question, tasks, leader)]);
  const proposals: ProposalResponse["proposals"] = [];
  const sourceById = new Map(sources.map((entry) => [entry.id, entry]));
  const ids = new Map(tasks.map((task) => [task.id, task]));
  const titles = new Set(tasks.map((task) => `${canonical(task.project)}:\u0000${canonical(task.title)}`));
  for (const proposal of result.data.proposals) {
    const lines = notes.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.includes(proposal.quote.trim()));
    const labelled = lines.length === 1 ? speakerLabel.exec(lines[0]) : null;
    const speech = labelled?.[2] ?? proposal.quote.trim();
    const previous = proposal.kind === "update" ? ids.get(proposal.taskId) : undefined;
    if (previous && selectedTaskId === undefined) {
      const sameTitle = tasks.filter((task) => canonical(task.title) === canonical(previous.title));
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
            candidateIds: [...new Set([previous.id, ...sameTitle.map((task) => task.id)])].slice(0, 8),
          }, tasks, leader));
          continue;
        }
      }
    }
    const explicitOwner = namedOwner.exec(speech)?.[1];
    if (explicitOwner) proposal.owner = explicitOwner;
    if (previous?.priorityOverridden) {
      delete proposal.priority;
      delete proposal.priorityReason;
    }
    if (firstPersonWork.test(speech) && !/\b(?:ask|assign|delegate)\b/i.test(speech)) {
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
      const key = `${canonical(proposal.project)}:\u0000${canonical(proposal.title)}`;
      if (titles.has(key) || (!proposal.project && tasks.some((task) => canonical(task.title) === canonical(proposal.title)))) {
        const possible = tasks.filter((task) => canonical(task.title) === canonical(proposal.title) &&
          (!proposal.project || canonical(task.project) === canonical(proposal.project)));
        if (possible.length) questions.push(groundRespondent({
          question: `Is “${proposal.title.slice(0, 120)}” a separate task or an update?`,
          quote: proposal.quote, candidateIds: possible.slice(0, 8).map((task) => task.id),
        }, tasks, leader));
        continue;
      }
      titles.add(key);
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
