import { validateProposals } from "./task-records.ts";
import type { Source, Task, ProposalResponse } from "./task-records.ts";

const canonical = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";

const firstPersonWork = /^(?:I['’](?:ll|m)\s|I\s+(?:am|will|need)\s)/i;
const approvalDependency = /\b(?:blocked|waiting|until|before proceeding|need(?:s|ed)?\b[^.!?]*\b(?:permission|approval|sign[- ]off))\b/i;
const speakerLabel = /^([\p{L}][\p{L} .’'-]{0,59}):\s*(.+)$/u;
const namedPermission = /\bneeds?\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})['’]s\s+(?:approval|permission|sign[- ]off)\b/u;
const namedDependency = /\b(?:blocked until|waiting for)\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:to approve|approves?|to sign off|signs off)\b/u;
const namedOwner = /^([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:now owns|owns|is taking over)\b/u;
const significantSignal = /\b(?:launch(?:ing|es)?|strategic milestone|customer escalation|escalated customer|(?:major|critical) customer (?:issue|complaint)|financial risk|material loss|critical dependenc(?:y|ies)|unresolved (?:strategic|budget) decision)\b/i;
const relativeTimeline = /\b(?:next (?:week|month|quarter)|later this (?:week|month|quarter)|this (?:week|month|quarter))\b/i;

export function verifyReconciliation(
  raw: unknown,
  tasks: readonly Task[],
  sources: readonly Source[],
  incoming: Source,
  notes: string,
  leader?: { name: string; role?: string },
  clarifications: readonly { question: string; answer: string }[] = [],
): ProposalResponse {
  const candidate = raw as { proposals?: unknown[] } | null;
  const optionalText = ["owner", "project", "decisionMaker", "priorityReason", "needsInputReason", "reviewReason", "statedTimeline"];
  const normalized = candidate && Array.isArray(candidate.proposals) ? {
    ...candidate,
    proposals: candidate.proposals.map((entry) => entry && typeof entry === "object"
      ? Object.fromEntries(Object.entries(entry).filter(([key, value]) => !(optionalText.includes(key) && typeof value === "string" && !value.trim())))
      : entry),
  } : raw;
  const result = validateProposals(normalized, tasks, notes);
  if (!result.success) throw new Error("invalid_proposal");
  if (result.data.questions.length) return { proposals: [], questions: result.data.questions };
  const dated = new Map(sources.map(({ id, date }) => [id, date]));
  const ids = new Map(tasks.map((task) => [task.id, task]));
  const titles = new Set(tasks.map((task) => `${canonical(task.project)}:\u0000${canonical(task.title)}`));
  for (const proposal of result.data.proposals) {
    const lines = notes.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.includes(proposal.quote.trim()));
    const labelled = lines.length === 1 ? speakerLabel.exec(lines[0]) : null;
    const speech = labelled?.[2] ?? proposal.quote.trim();
    const previous = proposal.kind === "update" ? ids.get(proposal.taskId) : undefined;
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
        return { proposals: [], questions: ["Who said they would do this work?"] };
      } else {
        delete proposal.owner;
      }
    }
    const namedApprover = (namedPermission.exec(proposal.quote) ?? namedDependency.exec(proposal.quote))?.[1];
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
      if (task.evidence.some((entry) => (dated.get(entry.sourceId) ?? "") > incoming.date)) {
        return { proposals: [], questions: [`“${task.title}” already has a newer source. Can you provide a more recent note confirming this change?`] };
      }
    } else {
      const key = `${canonical(proposal.project)}:\u0000${canonical(proposal.title)}`;
      if (titles.has(key) || (!proposal.project && tasks.some((task) => canonical(task.title) === canonical(proposal.title)))) {
        return { proposals: [], questions: [`Is “${proposal.title}” a separate task or a change to the existing one?`] };
      }
      titles.add(key);
    }
  }
  const rechecked = validateProposals(result.data, tasks, notes);
  if (!rechecked.success) throw new Error("invalid_proposal");
  return rechecked.data;
}
