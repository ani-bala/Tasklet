# Tasklet product brief

## Product and audience

Tasklet is an AI-powered web app for business leaders who manage a team across daily syncs, scheduled meetings, and chat threads. Decisions and action items are scattered across those conversations. Owners and dates go missing, tasks are dropped or delayed, and leaders spend time moving notes into trackers and finding decisions that need their input.

Tasklet brings pasted conversations into one trusted, goal-based priority board. When a newer conversation explicitly changes a decision, Tasklet updates the same task and shows what changed and where both decisions came from. The board reflects the conversations the visitor has added.

## MVP experience

Assume every visitor is new to Tasklet. Across all pages and features, visitors should be able to understand the product’s purpose, find what they need, and complete the workflow independently. Use short, conversational wording, make the next action obvious, and offer guidance only where it helps the visitor continue.

- Personal setup asks for a preferred name and optionally asks about role, teams, current focus, decisions that need the visitor, and a business goal. These editable preferences stay in the browser. Custom mode can accept an optional target deadline. Each submission includes pasted text, a source label or type, and a conversation date. Visitors can also enter a project or initiative and a meeting name when available.
- The one-screen board opens with a local-time greeting and a preferred name after lightweight first-time setup. Visitors can change the name later. The board shows the goal, a conversational overview of active high-priority tasks and requests for the visitor, a daily priority summary, and a **Needs Your Input** panel. Group tasks by priority and rank them by urgency and impact. Use the visitor’s role, teams, focus, decision responsibilities, and optional goal as context for later AI prioritization, personal involvement, and task disambiguation. A task can relate to a different goal or to no goal. Show a dashboard goal only when the visitor has supplied or explicitly accepted one. Later AI processing may suggest goals from evidence for review, while an existing goal stays in place unless the visitor changes it. Show a short reason for priority in the task drawer.
- Each live submission is compared with the visitor's current board. AI proposes genuinely new tasks and changes to existing tasks, including ownership, deadlines, priority, and status. Supported status changes include blocked, completed, and cancelled. An update references the existing task ID. Tasks untouched by the new conversation stay as they are.
- Match tasks using available context such as the project or initiative, meeting name, and details in the source. Identical or similar titles can belong to different projects. A meeting name helps when it identifies the work, while a generic name such as “Weekly sync” is insufficient on its own. Keep missing context unknown. If the reference is unclear or two tasks plausibly match, ask a specific question before proposing an update to that task.
- Visitors review and confirm proposals before the board changes. A newer explicit decision can supersede an older one after confirmation. Repeated inputs should produce no duplicate tasks. Older, vague, or conflicting material calls for clarification. Apply an ambiguous change only after the visitor clarifies the target and confirms the resulting proposal.
- A task drawer shows current values and short, exact source quotes with their labels and dates. Keep enough before-and-after evidence to explain the latest applied change and support Undo. Visitors can also edit a task.
- **Needs Your Input** shows “Decisions, approvals and feedback your team needs from you.” Explain what the team needs and why. Items link to the same records as the priority board, and a request can be resolved without completing the task. Priority, blocker status, and involvement are separate.
- Flag missing owners, missing dates, vague actions, and decisions that need the leader. Leave unknown fields blank. Offer a one-click fix when the input supports it. Otherwise, ask a short question so the visitor can supply or confirm the answer.
- Calculate the **daily priority summary** from the current workspace on opening and as tasks change. Count active high-priority tasks, blocked tasks, tasks with Open status, overdue tasks based on the visitor's local calendar, and tasks with unresolved input requests. Exclude completed and cancelled work from outstanding counts. Show a distinct, friendly message for an empty board and a board with no outstanding work. The summary appears on the board.
- Save structured tasks, source references, and short evidence excerpts in each visitor's browser. Avoid retaining full transcripts in storage. Handle storage limits or unavailable storage with a clear message and keep the current board usable in memory. Provide Reset with confirmation. The MVP needs no login or permanent backend database.
- Ask for synthetic or redacted content and disclose that live submissions are sent to the AI provider. Keep API keys server-side, avoid shared caching or logging of visitor transcripts, and enforce server-side usage limits before enabling public AI. Keep paid billing and automatic top-ups disabled. Offer the labelled bundled demo when live quota is exhausted.
- Use responsive Tailwind layouts and touch-friendly controls so the same public URL supports desktop, tablet, and mobile. Core workflows fit the screen without horizontal scrolling, overlapping controls, or unreadable text.
- Use the supplied design references to guide the visual style when available. File uploads, meeting-series detection, external integrations, detailed audit history, scheduled notifications, advanced filters, and cross-device sync are later work.

## First-time experience

Open on the populated dashboard, labelled **Sample workspace**. Let visitors explore team priorities, **Needs Your Input**, and the daily summary before onboarding. Place a compact, subtle light-blue welcome banner above the dashboard with the heading **New to Tasklet?** and the message “Explore this sample workspace or create your own personalized priority board.”

- **Create your own** guides the visitor to submit their meeting notes using the existing Add updates flow. Reuse any onboarding answers already provided. Keep the existing questions for context that still needs collecting.
- **Demo with existing examples** starts the existing guided sample conversations. Show how new conversations create tasks or update the same task and its source evidence. Make the next action clear at each step.
- Use the existing dashboard as the visitor progresses. Remove the banner when they enter their personal workspace. Keep sample and demo data separate from personal work, and preserve personal tasks, preferences, and goals when switching.
- Keep the approved layout and responsive behavior, with no extra screens for these journeys.

## Leadership and ownership

Tasklet helps leaders see what they need to act on and what work matters across their teams. A new visitor should understand the purpose within 10 seconds and reach useful task ownership, priorities, and leadership insights within 60 seconds under normal conditions. Use calm, actionable language and measure the targets during independent review.

Use transcript speaker labels to interpret first-person commitments. Keep the owner accountable for the work and store the decision-maker separately. Preserve the existing owner unless a source supports a reassignment. Show uncertain owners as Unassigned and ask a specific question. **Waiting on You** is a task indicator for work explicitly blocked on the current leader’s action or decision. **Needs Your Input** is the broader dashboard section, including approvals, feedback, clarification, and other actions.

Assess confirmed business priority, potential business significance, need for leadership attention, and confidence in the available information separately. Look for upcoming launches, strategic milestones, customer escalations, financial risks, unresolved decisions, dependencies, and unclear accountability. When significant work lacks enough context, surface it under **Needs Your Input** as **Review Recommended**. Explain the signal, ask only for the missing information that matters, and let the leader confirm ownership and priority. A launch, deadline, or missing owner alone does not establish High priority. Routine unassessed work and duplicate signals should not generate extra alerts.

## Standard demo

Use this synthetic workspace with the example goal **Increase sales and improve customer satisfaction** and **Jordan** as the leader. **Demo with existing examples** starts the guided sequence. The judge reviews and confirms proposals from each source in order using clearly labelled, bundled demo results.

| Input | Source and exact text | Expected outcome |
|---|---|---|
| Day 1 | Standup, Thursday, November 26, 2026. “Ravi will resolve the customer complaint by Friday.” | Create one high-priority **Resolve customer complaint** task owned by Ravi, due Friday, November 27. Show the standup quote. |
| Day 2 | Slack, Friday, November 27, 2026. “Priya is taking over the customer complaint. The customer agreed to a Monday follow-up.” | Update the same task to Priya and Monday, November 30. Preserve the old values and both quotes. Undo restores Ravi and Friday with their supporting evidence. |
| Day 3 | Sync notes, Saturday, November 28, 2026. “Follow up on the supplier issue. Jordan needs to decide who owns it.” | Flag a vague action and missing owner and date. Surface the ownership decision in **Needs Your Input**. The judge can supply an owner and confirm the fix. Clear resolved flags and preserve unresolved ones. |

## Final acceptance criteria

- [ ] A signed-out judge can open the production URL on another device with the developer's Mac off, without installing anything or supplying an API key.
- [ ] The judge can run all three demo submissions, see the same task change, inspect both sources, resolve a gap, and edit or undo a change.
- [ ] Demo results are labelled as bundled results and work when live AI is unavailable. Live failures preserve the board and offer a retry or a way to open the demo.
- [ ] Two fresh, non-demo inputs submitted to the hosted app use live AI. After review and confirmation, the newer custom conversation updates the same task ID with evidence from both sources. Test ownership, deadlines, priority, blocked, completed, and cancelled status, plus a genuinely new task. Verify unrelated tasks stay intact, rejected proposals make no changes, and repeated, older, and ambiguous inputs preserve confirmed decisions.
- [ ] The summary counts match actual task data and update after an edit, resolution, completion, or undo. Completed and cancelled tasks no longer count as overdue.
- [ ] A refresh preserves the workspace. Independent browser sessions remain isolated, Reset affects only the current workspace, and simulated storage exhaustion leaves the board usable with a clear message.
- [ ] The public AI endpoint enforces server-side input limits and request throttling before calling the provider. Invalid input, quota exhaustion, and provider failures produce clear feedback. The key stays server-side.
- [ ] Run the guided demo, custom input, review and confirmation, and task drawer on desktop and a real phone, then check tablet layout. Verify readable text, touch-friendly controls, and no horizontal overflow or overlaps.
- [ ] Run the project and meeting context cases in [PLAN.md](PLAN.md). Same-title tasks in different projects stay distinct, and ambiguous references leave the board unchanged until clarified and confirmed.
- [ ] Name is the only required onboarding answer. Optional context and the goal can be skipped or edited locally. With no user-supplied goal, no goal appears. A saved goal can change only through explicit visitor approval or editing.
- [ ] A high-priority task and a medium-priority task can both be waiting on the visitor without being blocked. Resolving a request removes it from Needs Your Input and updates the summary while leaving the task and its status intact.
- [ ] A first-time visitor can navigate every core workflow independently on desktop and mobile. The next action is clear at each stage, including the transitions between demo days. Brief, conversational feedback explains what changed and why. The greeting summary makes priorities, decisions, and blockers understandable within five seconds without scanning the board.
- [ ] In unassisted testing before submission, a new visitor can explain Tasklet’s purpose, inspect the sample board, and complete the demo. They can then choose **Create your own**, reuse saved onboarding answers, enter a personal workspace where the welcome banner is hidden, submit their own notes, review and confirm a new task, and use a later conversation to update it in place. They can explain how the board was personalized and return after reload to find their actual workspace intact.
