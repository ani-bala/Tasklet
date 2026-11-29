import { applyConfirmedProposals } from "./task-records.ts";
import type { ProposalResponse, Source, Task } from "./task-records.ts";

type DemoSubmission = {
  source: Source;
  note: string;
  response: ProposalResponse;
  newTaskIds: readonly string[];
};

export const demoLeader = { name: "Pay", role: "Team leader" };
export const demoStrategyId = "demo-holiday-strategy";

const strategy = "The holiday marketing campaign is pretty critical right now. I'm working on the campaign strategy and should have it ready by December 1.";
const adCopies = "Yeah, I'm working on the ad copies. I can have them ready by December 3, but I need Pay's approval before we move ahead.";
const approval = "Let's get Pay's approval by November 30.";
const supplier = "Yeah, absolutely. I'll follow up with the supplier by tomorrow, December 1, and see where things stand.";

export const demoSubmissions: readonly DemoSubmission[] = [
  {
    source: { id: "demo-slack", label: "Slack conversation", project: "Marketing", date: "2026-11-28" },
    note: `Mary — 9:30 AM\n${strategy}\n\nJordan — 9:32 AM\n${adCopies}\n\nMary — 9:34 AM\n${approval}`,
    newTaskIds: [demoStrategyId, "demo-holiday-ad-copies", "demo-holiday-approval"],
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
    source: { id: "demo-sync", label: "Quick sync", project: "Operations", date: "2026-11-30" },
    note: `Pay: Hey John, can you follow up on that supplier issue? If we don't resolve it soon, it's going to have a huge impact on the business. This is urgent.\n\nJohn: ${supplier}`,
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

export function applyDemoSubmissions(tasks: readonly Task[], submissions = demoSubmissions) {
  let nextTasks = [...tasks];
  for (const submission of submissions) nextTasks = applyDemoSubmission(nextTasks, submission);
  return nextTasks;
}
