import type { Task } from "./task-records";

export const statusLabels: Record<Task["status"], string> = {
  open: "Not Started",
  in_progress: "In Progress",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};

const statusTones: Record<Task["status"], string> = {
  open: "text-muted", in_progress: "text-action", blocked: "text-alert",
  completed: "text-task-success", cancelled: "text-muted",
};

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function taskIndicators(
  task: Task,
  today: string,
  visitor?: { name: string; role?: string },
  resolved = false,
) {
  const closed = task.status === "completed" || task.status === "cancelled";
  const date = task.dueDate ? shortDate.format(new Date(task.dueDate)) : "";
  let deadline = { label: date || "No deadline", tone: "text-muted" };
  if (!closed && task.dueDate) {
    deadline = task.dueDate < today ? { label: `Overdue · ${date}`, tone: "text-alert" }
      : task.dueDate === today ? { label: "Due today", tone: "text-action" }
      : { label: `Due ${date}`, tone: "text-task-upcoming" };
  }

  const decisionMaker = task.decisionMaker?.toLowerCase();
  const waiting = task.status === "blocked" && task.waitingOnLeader && decisionMaker && !resolved
    && [visitor?.name, visitor?.role].some((identity) => identity?.toLowerCase() === decisionMaker);
  const flags = [
    ...(waiting ? [{ label: "Waiting on You", tone: "text-action" }] : []),
    ...(!closed && task.needsClarification ? [{ label: "Needs Clarification", tone: "text-task-review" }] : []),
  ];

  return { status: { label: statusLabels[task.status], tone: statusTones[task.status] }, deadline, flags };
}
