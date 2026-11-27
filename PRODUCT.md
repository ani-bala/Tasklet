# Tasklet product brief

## Product and audience

Tasklet is an AI-powered web app for business leaders who manage a team across daily syncs, scheduled meetings, and chat threads. Decisions and action items are scattered across those conversations. Owners and dates go missing, tasks are dropped or delayed, and leaders spend time moving notes into trackers and finding decisions that need their input.

Tasklet brings pasted conversations into one trusted, goal-based priority board. When a newer conversation explicitly changes a decision, Tasklet updates the same task and shows what changed and where both decisions came from. The board reflects the conversations the visitor has added.

## MVP experience

- A visitor opens the public production URL and chooses **Load demo** or **Use my own text**. Demo mode fills in the context. Custom mode asks for the team goal and whose input to look for, with an optional target deadline. Each submission includes pasted text, a source label or type, and a conversation date.
- The one-screen board shows the goal, ranked tasks, a daily priority summary, and a **Needs your input** panel. Rank tasks by goal alignment, urgency, and impact. Show a short reason for priority.
- Live AI extracts tasks, owners, due dates, and decisions from custom text. It compares each new submission against the current tasks and proposes additions or updates. A newer, explicit decision updates an unambiguous match and retains its task ID. Older, repeated, or merely proposed changes cannot overwrite a newer confirmed decision. Ask for confirmation when the match, date, or decision is unclear.
- A task drawer shows current values, exact source quotes, and change history. Each update records the previous and new values and supporting sources. Visitors can edit tasks and undo changes. Undo restores the previous values and adds a history entry.
- Flag missing owners, missing dates, vague actions, and decisions that need the leader. Leave unknown fields blank. Offer a one-click fix when the input supports it. Otherwise, ask a short question so the visitor can supply or confirm the answer.
- Calculate the **daily priority summary** from the current workspace on opening and as tasks change. Count active high-priority tasks, tasks with Open status, unfinished tasks with a due date before today in the visitor's local calendar, and tasks with unresolved input requests. The summary appears on the board.
- Save the workspace in the current browser and provide Reset with confirmation. Show loading, validation, and retry states. Ask visitors to use synthetic or redacted content and disclose that live submissions are sent to the AI provider.
- Use the supplied design references to guide the visual style when available. File uploads, live integrations, scheduled notifications, advanced filters, and cross-device sync are later work.

## Standard demo

Use this synthetic workspace with the goal **Ship v1** and **Jordan** as the leader. Load Demo starts the guided sequence. The judge submits each source in order using clearly labelled, bundled demo results.

| Input | Source and exact text | Expected outcome |
|---|---|---|
| Day 1 | Standup, Thursday, November 26, 2026. “Ravi ships v1 Friday.” | Create one high-priority **Ship v1** task owned by Ravi, due Friday, November 27. Show the standup quote. |
| Day 2 | Slack, Friday, November 27, 2026. “Push the v1 release to Monday, Priya takes over.” | Update the same task to Priya and Monday, November 30. Preserve the old values and both quotes. Undo restores Ravi and Friday and records the reversal. |
| Day 3 | Sync notes, Saturday, November 28, 2026. “Follow up on launch readiness. Jordan needs to decide who owns it.” | Flag a vague action and missing owner and date. Surface the ownership decision in **Needs your input**. The judge can supply an owner and confirm the fix. Clear resolved flags and preserve unresolved ones. |

## Final acceptance criteria

- [ ] A signed-out judge can open the production URL on another device with the developer's Mac off, without installing anything or supplying an API key.
- [ ] The judge can run all three demo submissions, see the same task change, inspect both sources, resolve a gap, and edit or undo a change.
- [ ] Demo results are labelled as bundled results and work when live AI is unavailable. Live failures preserve the board and offer a retry or a way to open the demo.
- [ ] Two fresh, non-demo inputs submitted to the hosted app use live AI. The newer custom conversation changes the owner and deadline on the same task with evidence from both sources. Repeated, older, and ambiguous inputs preserve confirmed decisions.
- [ ] The summary counts match actual task data and update after an edit, resolution, completion, or undo. A completed task no longer counts as overdue.
- [ ] A refresh preserves the workspace. Independent browser sessions remain isolated, and resetting one leaves the other intact.
- [ ] The public AI endpoint enforces server-side input limits and request throttling before calling the provider. Invalid input, quota exhaustion, and provider failures produce clear feedback. The key stays server-side.
