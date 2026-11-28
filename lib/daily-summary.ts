import type { Task } from "./task-records";

export function isClosed(task: Pick<Task, "status">) {
  return task.status === "completed" || task.status === "cancelled";
}

export function needsDecision(
  task: Pick<Task, "id" | "status" | "needsInputReason">,
  resolved: Readonly<Record<string, boolean>>,
) {
  return !isClosed(task) && Boolean(task.needsInputReason) && !resolved[task.id];
}

export function needsReview(task: Pick<Task, "status" | "reviewRecommended">) {
  return !isClosed(task) && task.reviewRecommended === true;
}

type SummaryTask = Pick<Task, "id" | "status" | "priority" | "dueDate" | "needsInputReason" | "reviewRecommended">;

export function getDailySummary(
  tasks: readonly SummaryTask[],
  today: string,
  resolved: Readonly<Record<string, boolean>>,
  pendingLeaderDecisions = 0,
) {
  const counts = { outstanding: 0, high: 0, decisions: pendingLeaderDecisions, blocked: 0, open: 0, overdue: 0 };
  for (const task of tasks) {
    if (isClosed(task)) continue;
    counts.outstanding++;
    if (task.priority === "high") counts.high++;
    if (needsDecision(task, resolved)) counts.decisions++;
    if (task.status === "blocked") counts.blocked++;
    if (task.status === "open") counts.open++;
    if (task.dueDate && task.dueDate < today) counts.overdue++;
  }

  if (!counts.outstanding && !counts.decisions) {
    return {
      counts,
      headline: tasks.length ? "You’re all caught up. No outstanding tasks." : "Your board is clear. New tasks will show up here.",
      detail: "",
    };
  }

  const highlights = [
    counts.high ? countLabel(counts.high, "high-priority task") : "",
    counts.decisions ? `${countLabel(counts.decisions, "decision")} for you` : "",
    counts.blocked ? countLabel(counts.blocked, "blocked task") : "",
  ].filter(Boolean);
  const headline = `You have ${new Intl.ListFormat("en-US").format(highlights.length ? highlights : [countLabel(counts.outstanding, "outstanding task")])}.`;
  const detail = [
    counts.open ? `${countLabel(counts.open, "open task")}.` : "",
    counts.overdue ? `${countLabel(counts.overdue, "overdue task")}.` : "",
    tasks.some((task) => needsReview(task) && !needsDecision(task, resolved)) ? "Review is recommended for some work." : "",
  ].filter(Boolean).join(" ");

  return { counts, headline, detail };
}

function countLabel(count: number, label: string) {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}
