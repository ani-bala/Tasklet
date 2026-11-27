# Working on Tasklet

Use [PRODUCT.md](PRODUCT.md) for product requirements and [PLAN.md](PLAN.md) for the development sequence. The user approves each development step individually.

## Approval and testing

1. Implement only the current approved step in PLAN.md. Before implementation, explain in beginner-friendly language what will change, why it matters, and how it will be tested.
2. Keep the architecture simple. Use the approved stack and existing project logic. Ask before expanding scope.
3. Run the step's acceptance checks and rerun relevant earlier checks after changes. Describe what passed and flag anything that remains unverified.
4. Update PLAN.md after verification. Check off steps only when their acceptance criteria pass. Record blockers on incomplete steps.
5. Ask for approval before moving to the next development step.

## Data, AI, and deployment

- Keep keys and other secrets server-side in environment variables. Never expose them in the browser, logs, screenshots, or Git commits.
- Validate inputs and AI output. Enforce input and request limits before allowing anonymous traffic to the live AI endpoint.
- Preserve exact source evidence, stable task IDs, and task change history. Record previous and new values. Record undo as a history entry.
- Leave missing information unknown. Ask for clarification when a task match, date, or decision is uncertain. Require a newer explicit decision and supporting evidence to update a confirmed task automatically.
- Clearly label bundled demo results and live AI results. Verify that fresh custom inputs can reconcile an existing task through live AI on the deployed app.
- Keep the public app independent of the user's Mac. Test its production URL signed out on a separate device and verify the final demo can run with the Mac off.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
