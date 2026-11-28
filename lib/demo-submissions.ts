import type { Source } from "./task-records";

type DemoSubmission = {
  source: Source;
  note: string;
  response: {
    proposals: Array<{
      kind: "create" | "update";
      taskId?: string;
      title?: string;
      project?: string;
      owner?: string;
      dueDate?: string;
      priority?: "high" | "medium";
      needsInputReason?: string;
      needsInputFor?: "owner";
      needsClarification?: boolean;
      quote: string;
    }>;
    questions: string[];
  };
};

const standupNote = "Ravi will resolve the customer complaint by Friday.";
const slackNote = "Priya is taking over the customer complaint. The customer agreed to a Monday follow-up.";
const syncNote = "Follow up on the supplier issue. Jordan needs to decide who owns it.";

export const demoTaskId = "demo-customer-complaint";
export const demoSupplierTaskId = "demo-supplier-issue";
export const demoSubmissions: readonly DemoSubmission[] = [
  {
    source: { id: "demo-standup", label: "Standup", project: "Sales", date: "2026-11-26" },
    note: standupNote,
    response: {
      proposals: [{
        kind: "create", title: "Resolve customer complaint", project: "Sales",
        owner: "Ravi", dueDate: "2026-11-27", priority: "high", quote: standupNote,
      }],
      questions: [],
    },
  },
  {
    source: { id: "demo-slack", label: "Slack", project: "Sales", date: "2026-11-27" },
    note: slackNote,
    response: {
      proposals: [{
        kind: "update", taskId: demoTaskId, owner: "Priya", dueDate: "2026-11-30", quote: slackNote,
      }],
      questions: [],
    },
  },
  {
    source: { id: "demo-sync", label: "Sync notes", project: "Operations", date: "2026-11-28" },
    note: syncNote,
    response: {
      proposals: [{
        kind: "create", title: "Follow up on the supplier issue", project: "Operations",
        priority: "medium", quote: syncNote, needsInputFor: "owner",
        needsInputReason: "Decide who should follow up on the supplier issue.",
        needsClarification: true,
      }],
      questions: [],
    },
  },
];
