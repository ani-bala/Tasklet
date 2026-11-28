import { validateProposals } from "./task-records.ts";
import type { Source, Task, ProposalResponse } from "./task-records.ts";

const canonical = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";

const firstPersonWork = /^(?:I['’](?:ll|m)\s|I\s+(?:am|will|need)\s)/i;
const approvalDependency = /\b(?:blocked|waiting|until|before proceeding|need(?:s|ed)?\b[^.!?]*\b(?:permission|approval|sign[- ]off))\b/i;
const speakerLabel = /^([\p{L}][\p{L} .’'-]{0,59}):\s*(.+)$/u;
const namedPermission = /\bneeds?\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})['’]s\s+(?:approval|permission|sign[- ]off)\b/u;
const namedDependency = /\b(?:blocked until|waiting for)\s+([\p{Lu}][\p{L}-]*(?:\s+[\p{Lu}][\p{L}-]*){0,3})\s+(?:to approve|approves?|to sign off|signs off)\b/u;

export function verifyReconciliation(
  raw: unknown,
  tasks: readonly Task[],
  sources: readonly Source[],
  incoming: Source,
  notes: string,
  leader?: { name: string; role?: string },
  clarifications: readonly { question: string; answer: string }[] = [],
): ProposalResponse {
  const result = validateProposals(raw, tasks, notes);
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
