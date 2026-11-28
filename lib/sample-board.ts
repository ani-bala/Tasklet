import { sourceSchema, taskSchema } from "./task-records";

export const sampleDate = "2026-11-27";
export const sampleSources = sourceSchema.array().parse([
  { id: "sales-sync", label: "Meeting notes", meetingName: "Weekly sales check-in", project: "Sales", date: "2026-11-27" },
  { id: "marketing-sync", label: "Meeting notes", meetingName: "Campaign planning", project: "Marketing", date: "2026-11-27" },
  { id: "ops-sync", label: "Meeting notes", meetingName: "Operations huddle", project: "Operations", date: "2026-11-26" },
]);

export const sampleTasks = taskSchema.array().parse([
  {
    id: "complaint", title: "Resolve customer complaint", project: "Sales", owner: "Maya Chen",
    dueDate: "2026-11-27", priority: "high", status: "in_progress",
    priorityReason: "A customer is waiting for a replacement after receiving a damaged order.",
    evidence: [{ sourceId: "sales-sync", quote: "Maya will call the customer today and arrange a replacement for the damaged order." }],
  },
  {
    id: "budget", title: "Approve marketing budget", project: "Marketing", owner: "Priya Shah",
    dueDate: "2026-11-27", priority: "high", status: "open",
    priorityReason: "The campaign booking window closes this week.",
    needsInputReason: "Marketing needs your approval to launch the campaign.",
    evidence: [{ sourceId: "marketing-sync", quote: "Priya sent the revised campaign budget. We need your approval by Friday to book next week's placements." }],
  },
  {
    id: "shortage", title: "Resolve stock shortage", project: "Operations", owner: "Alex Morgan",
    dueDate: "2026-11-26", priority: "high", status: "blocked",
    priorityReason: "Orders are waiting on a revised delivery date from the supplier.",
    evidence: [{ sourceId: "ops-sync", quote: "Alex is waiting on the supplier's delivery date before we can clear the stock shortage." }],
  },
  {
    id: "sales-review", title: "Review weekly sales", project: "Sales", owner: "Maya Chen",
    dueDate: "2026-11-30", priority: "medium", status: "open",
    needsInputReason: "Sales needs your guidance on next month's targets.",
    evidence: [{ sourceId: "sales-sync", quote: "Maya will bring the weekly sales figures on Monday. We need your guidance on next month's targets." }],
  },
  {
    id: "campaign-results", title: "Review campaign results", project: "Marketing", owner: "Priya Shah",
    dueDate: "2026-12-01", priority: "medium", status: "in_progress",
    evidence: [{ sourceId: "marketing-sync", quote: "Priya will compare campaign sign-ups and spending on Tuesday." }],
  },
  {
    id: "suppliers", title: "Update supplier list", project: "Operations", owner: "Alex Morgan",
    dueDate: "2026-12-02", priority: "medium", status: "open",
    evidence: [{ sourceId: "ops-sync", quote: "Alex will update the supplier list with phone numbers and lead times by Wednesday." }],
  },
  {
    id: "brochure", title: "Update product brochure", project: "Marketing", owner: "Priya Shah",
    dueDate: "2026-12-03", priority: "low", status: "open",
    evidence: [{ sourceId: "marketing-sync", quote: "Priya will refresh the pricing and photos in the product brochure by Thursday." }],
  },
  {
    id: "files", title: "Organize team files", project: "Operations", owner: "Alex Morgan",
    dueDate: "2026-11-26", priority: "low", status: "completed",
    evidence: [{ sourceId: "ops-sync", quote: "Alex finished moving the current operations documents into the shared folder." }],
  },
  {
    id: "lunch", title: "Plan team lunch", project: "Sales", owner: "Maya Chen",
    priority: "low", status: "open",
    evidence: [{ sourceId: "sales-sync", quote: "Maya offered to collect lunch suggestions for the next team get-together." }],
  },
]);
