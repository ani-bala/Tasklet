# Working on Tasklet

Use [PRODUCT.md](PRODUCT.md) for product requirements and [PLAN.md](PLAN.md) for the development sequence. The user approves each development step individually.

## Approval and testing

1. Implement only the current approved step in PLAN.md. Before implementation, explain in beginner-friendly language what will change, why it matters, and how it will be tested.
2. Keep the architecture simple. Use the approved stack and existing project logic. Ask before expanding scope.
3. Run the step's acceptance checks and rerun relevant earlier checks after changes. Describe what passed and flag anything that remains unverified.
4. Update PLAN.md after verification. Check off steps only when their acceptance criteria pass. Record blockers on incomplete steps.
5. Ask for approval before moving to the next development step.

## Usability in every milestone

Review each user-facing change from the perspective of someone new to Tasklet. Within the milestone’s existing acceptance checks, verify that visitors can understand the purpose, discover available actions, and complete the workflow without outside instructions. Use concise, conversational labels and add contextual guidance only when it makes the next action clearer. Reuse the approved design and keep the existing scope and timeline.

## Data, AI, and deployment

- Keep keys and other secrets server-side in environment variables. Never expose them in the browser, logs, screenshots, or Git commits.
- Validate inputs and AI output. Enforce input and request limits before allowing anonymous traffic to the live AI endpoint.
- Propose incremental creates and updates for review. Apply only confirmed changes, preserve existing task IDs and unaffected tasks, and keep exact source snippets and the latest before-and-after values for Undo.
- Use project or initiative labels, meeting names, and source evidence to distinguish existing tasks. Titles alone cannot resolve competing matches. Keep missing context unknown. When the target is unclear, ask a specific question before proposing an update. Require clarification, supporting evidence, and user confirmation before applying the change. Keep project and meeting context as simple labels within the MVP.
- Use transcript speaker labels and explicit commitments to assign ownership. Keep approvers separate, preserve existing owners without evidence of reassignment, and ask when ownership is unclear. Reserve Waiting on You for explicit blockers tied to the current visitor.
- Use the locally saved role, teams, focus, decision responsibilities, and optional goal when assessing priorities, personal involvement, or ambiguous references. Keep priority, blocker status, and Needs Your Input separate. Show goal suggestions for explicit approval and preserve user-defined goals by default.
- Clearly label bundled demo results and live AI results. Verify that fresh custom inputs can reconcile an existing task through live AI on the deployed app.
- Retain synthetic AI test inputs, expected proposals, and actual outputs with pass/fail comparisons. Record model and run conditions when available. Keep credentials and real visitor content out of test evidence.
- After the core AI workflow is functional, verify the first-time journeys with an independent visitor who receives no walkthrough. Reuse completed features and record where they need help.
- Keep structured workspaces in browser storage and handle write failures gracefully. Avoid retaining full transcripts or caching or logging private submissions. Keep paid billing and automatic top-ups disabled.
- Follow [DESIGN.md](DESIGN.md) for the decision workspace layout, visual hierarchy, and interaction patterns.
- Use responsive Tailwind layouts and touch-friendly controls. Check desktop and mobile sizes at every UI milestone, check tablet layouts, and test all core workflows on a real phone before release. Keep one codebase and production URL.
- Keep the public app independent of the user's Mac. Test its production URL signed out on a separate device and verify the final demo can run with the Mac off.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
