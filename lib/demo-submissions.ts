import { applyConfirmedProposals } from "./task-records.ts";
import type { ProposalResponse, Source, Task } from "./task-records.ts";

type DemoSubmission = {
  source: Source;
  note: string;
  response: ProposalResponse;
  newTaskIds: readonly string[];
};

export const demoLeader = { name: "Pay", role: "Team leader" };
export const demoTaskId = "demo-holiday-ad-copies";

const strategy = "Hey Jordan, the holiday marketing campaign is pretty critical right now. I'm working on the campaign strategy and should have it ready by December 1.";
const adCopies = "Yeah, I'm working on the ad copies. I can have them ready by December 3, but I need Pay's approval before we move ahead.";
const approval = "Right, let's get Pay's approval by November 30 so we can stay on track.";
const standupUpdate = "Yeah, I'm still working on those, but I'm also working on the Verizon campaign report, which is a high priority and needs to be ready by December 2. So I'd move the holiday ad copies to medium priority for now.";
const launch = "Yeah, that works. Oh, and I have a new product launch event next Thursday, December 3. I absolutely need to be there. I can't miss it.";
const supplier = "Yeah, absolutely. I'll follow up with the supplier by tomorrow, December 1, and see where things stand.";

export const demoSubmissions: readonly DemoSubmission[] = [
  {
    source: { id: "demo-slack", label: "Slack conversation", project: "Marketing", date: "2026-11-28" },
    note: `Mary — 9:30 AM\n${strategy}\n\nJordan — 9:32 AM\n${adCopies}\n\nMary — 9:34 AM\n${approval}`,
    newTaskIds: ["demo-holiday-strategy", demoTaskId, "demo-holiday-approval"],
    response: {
      proposals: [
        { kind: "create", title: "Finalize holiday marketing campaign strategy", project: "Marketing", owner: "Mary",
          status: "in_progress", dueDate: "2026-12-01", priority: "high", quote: strategy },
        { kind: "create", title: "Complete holiday campaign ad copies", project: "Marketing", owner: "Jordan",
          status: "in_progress", dueDate: "2026-12-03", quote: adCopies },
        { kind: "create", title: "Approve proceeding with campaign ad copies", project: "Marketing", owner: demoLeader.name,
          status: "open", dueDate: "2026-11-30", needsInputReason: "Requested by Jordan", quote: approval },
      ],
      questions: [],
    },
  },
  {
    source: { id: "demo-standup", label: "Weekly stand-up meeting", project: "Marketing", date: "2026-11-29" },
    note: `Mary: Hey Jordan, how are we looking with the holiday campaign ad copies?\n\nJordan: ${standupUpdate}\n\nPay: ${launch}`,
    newTaskIds: ["demo-verizon-report", "demo-product-launch"],
    response: {
      proposals: [
        { kind: "update", taskId: demoTaskId, priority: "medium", quote: standupUpdate },
        { kind: "create", title: "Prepare Verizon campaign report", project: "Marketing", owner: "Jordan",
          status: "in_progress", dueDate: "2026-12-02", priority: "high", quote: standupUpdate },
        { kind: "create", title: "Attend new product launch event", owner: demoLeader.name,
          status: "open", dueDate: "2026-12-03", priority: "high", quote: launch },
      ],
      questions: [],
    },
  },
  {
    source: { id: "demo-sync", label: "Quick sync", project: "Operations", date: "2026-11-30" },
    note: `Pay: Hey John, can you follow up on that supplier issue? It's been pending for several days now, and if we don't resolve it soon, it's going to have a huge impact on the business. This is urgent.\n\nJohn: ${supplier}`,
    newTaskIds: ["demo-supplier-issue"],
    response: {
      proposals: [{ kind: "create", title: "Follow up on supplier issue", project: "Operations", owner: "John",
        status: "open", dueDate: "2026-12-01", priority: "high", quote: supplier }],
      questions: [],
    },
  },
];

export function applyDemoSubmission(tasks: readonly Task[], submission: DemoSubmission) {
  let next = 0;
  return applyConfirmedProposals(tasks, submission.source, submission.note, submission.response, () => {
    const id = submission.newTaskIds[next++];
    if (!id) throw new Error("Missing demo task ID.");
    return id;
  });
}
