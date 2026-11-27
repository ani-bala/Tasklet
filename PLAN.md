# Tasklet MVP development plan

Use [PRODUCT.md](PRODUCT.md) for product requirements and [AGENTS.md](AGENTS.md) for the approval and testing workflow. The build budget is **8 hours**, with **2 additional hours reserved for contingency**. Estimates include step-level tests.

## Approved technology stack

| Technology | Role |
|---|---|
| Node.js 24 LTS and npm | Local development and hosted Node runtime. |
| Next.js, React, TypeScript, and Tailwind CSS | One application with one board page and one server-side AI route. |
| Zod | Validate incoming submissions and AI proposals before applying changes. |
| Browser localStorage | Save each visitor's workspace after refresh. |
| Git and GitHub | Track the project and provide the deployment source. |
| Vercel Hobby | Host the eligible hackathon app at a stable public production URL. |
| One hosted AI provider | Use a suitable Gemini Free model if the audience and usage qualify. Otherwise verify Cloudflare Workers AI Free before selecting it. Keep paid billing and top-ups disabled. |

Keep the page and AI route in `app/`, the input form, board, and drawer in `components/`, and validation, workspace updates, and bundled demo data in `lib/`. Store tasks with stable IDs, sources with dates and exact quotes, and history with before/after values. Keep AI credentials in local and hosting environment variables that are accessible only to the server.

## Phase 1 — Foundation and hosted AI check · 60 minutes

- [x] **1.1 Starter and Git setup · 25 min.** Initialize the approved stack, preserve the project documents, and configure ignored files for secrets and local artifacts. **Accept when** the starter opens locally and staged files contain no secrets.
  - **Verified:** Project-local Node.js 24.22.3, successful production build and TypeScript check, and the starter text and Tailwind stylesheet over HTTP at `http://127.0.0.1:3000`. Git's ignore rules exclude local runtime files, generated files, and environment files. The Git index is empty and the existing GitHub remote is intact.
  - **Pre-deployment review:** The project owner verified localhost. The production build, standalone TypeScript check, and smoke check of the generated page and Tailwind stylesheet passed. This skeleton has no configured linter or automated test suite. The files selected for the initial commit exclude local runtime files, dependencies, build output, and environment files.
- [ ] **1.2 Public starter deployment · 20 min.** Push the starter and import it into Vercel. **Accept when** the production URL opens from a signed-out browser on another device.
- [ ] **1.3 Protected hosted AI check · 15 min.** Verify provider eligibility, free quota, and hosting credentials. Test one AI request locally or through a protected preview. **Accept when** valid structured output is returned and anonymous production AI access remains disabled.

## Phase 2 — Board and task records · 60 minutes

- [ ] **2.1 Define task, source, and change records · 25 min.** Include stable IDs, optional owner and due date, priority, status, needs-input reason, evidence, and history. **Accept when** a valid fixture passes validation and a malformed one is rejected.
- [ ] **2.2 Build the priority board and task drawer · 35 min.** Show the goal, sorted tasks, Needs your input, and source quotes. **Accept when** a sample task displays the correct details and the drawer shows its supporting source.

## Phase 3 — Guided demo, human controls, and daily summary · 90 minutes

- [ ] **3.1 Add the first two demo submissions · 35 min.** Apply bundled results through the same validated board update logic used for live proposals. **Accept when** Day 2 updates the same task from Ravi/Friday to Priya/Monday and preserves both sources.
- [ ] **3.2 Add Day 3, gap resolution, editing, and Undo · 30 min.** Record manual changes and reversals in history. **Accept when** fixing the owner clears the owner flag, other gaps remain visible, and Undo restores previous values.
- [ ] **3.3 Calculate the daily priority summary · 25 min.** Use actual task data for active high-priority, open, overdue, and needs-input counts. **Accept when** counts match a sample board and respond to completion, gap resolution, and undo.

## Phase 4 — Live custom reconciliation and public release · 90 minutes

- [ ] **4.1 Add onboarding, dated paste input, and persistence · 25 min.** Ask for goal and leader, with an optional target deadline. **Accept when** a refresh preserves the workspace and a second browser session starts independently.
- [ ] **4.2 Reconcile fresh custom inputs through live AI · 40 min.** Send dated input and relevant current tasks. Validate proposed task IDs, dates, and evidence before applying changes. **Accept when** two different, non-demo inputs update the same task in a protected test, preserve both sources, and leave ambiguous changes for confirmation.
- [ ] **4.3 Enforce limits, then enable public live AI · 25 min.** Apply server-side limits to input and workspace context, set a request timeout, and configure hosting-level request throttling for the AI route. **Accept when** oversized and burst requests are blocked before reaching the provider, the key stays server-side, and a signed-out visitor can run the two-input custom reconciliation test on production after the controls pass.

## Phase 5 — Reliability and independent testing · 90 minutes

- [ ] **5.1 Check chronology, duplicates, and ambiguity · 30 min.** **Accept when** a duplicate, an older source, and an uncertain proposal each leave the newer confirmed task intact.
- [ ] **5.2 Test failures and recovery · 30 min.** Check empty input, invalid responses, timeouts, and depleted quota. **Accept when** failures preserve the board, feedback explains the available options, and the labelled demo works without the provider.
- [ ] **5.3 Verify summary, persistence, and reset · 30 min.** **Accept when** counts remain accurate after edit, completion, and undo, and one browser's reset leaves another browser's workspace intact.

## Phase 6 — Polish and submit · 90 minutes

- [ ] **6.1 Apply reference styling and check mobile layout · 30 min.** **Accept when** the goal, board, drawer, and input controls are readable and usable on desktop and a phone.
- [ ] **6.2 Rerun the final acceptance checks and deploy · 35 min.** **Accept when** the signed-out production URL passes guided demo and fresh custom reconciliation on a second device and works with the local dev server stopped.
- [ ] **6.3 Rehearse and verify the submission URL · 25 min.** **Accept when** a first-time visitor can complete the demo without coaching and the production link is verified with the developer's Mac off.

## Additional contingency — 120 minutes

- [ ] **C.1 Recover from hosting, credential, or quota blockers if needed · Up to 60 min.** **Accept when** the affected production check passes within the free-plan budget.
- [ ] **C.2 Fix release-blocking workflow issues if needed · Up to 60 min.** Prioritize custom reconciliation, demo reliability, and independent access. **Accept when** the failing check and relevant prior checks pass on the final deployment.

The contingency is outside the eight-hour build. If it is unused, record that at handoff. Keep uploads, advanced filters, and scheduled notifications outside this MVP.
