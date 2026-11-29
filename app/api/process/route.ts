import { createHash } from "node:crypto";
import { z } from "zod";
import { calendarDatesIn, reviewReferencedOutput, sourcePassages, sourceResponseFormat } from "../../../lib/source-reconciliation.ts";
import { overlapsQuote, savedClarificationSchema, sourceSchema, taskSchema } from "../../../lib/task-records.ts";
import { sourceTypes, updateInputSchema } from "../../../lib/update-input.ts";
import { preferencesSchema } from "../../../lib/workspace-preferences.ts";
import { aiAccess, maxOutputTokens, maxProviderBytes, providerTimeoutMs, reservePublicAi } from "../../../lib/ai-usage.ts";

export const maxDuration = 60;

const model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const limit = 160_000;
const timeoutMessage = "Cloudflare AI took too long to respond. Your board is unchanged. Try again or use the demo.";
const requestSchema = z.strictObject({
  input: updateInputSchema,
  tasks: taskSchema.array().max(60),
  sources: sourceSchema.array().max(180),
  preferences: preferencesSchema.optional(),
  clarifications: z.array(z.strictObject({ question: z.string().max(240), answer: z.string().trim().min(1).max(300) })).max(8),
  deferred: z.strictObject({ item: savedClarificationSchema, targetId: z.string().max(160) }).optional(),
});

const instructions = `Turn conversation data into reviewable task changes. Read passages in order, including replies and corrections. Return proposals and questions.
- Cite numeric passageIds, with the action first and only relevant support. Use their calendarDates for dueDate. Cite datePassageId to identify the work deadline. Prefer the latest agreed date and omit vague or unrelated dates. Put supported facts in their fields, including owner, status, dates, priority and decisionMaker.
- Use each passage's speaker to interpret I, I'm and my, including sentences after a label. First-person progress or commitments establish ownership unless an explicit assignment or transfer says otherwise. A speaker reporting someone else's work isn't its owner. Preserve existing ownership without evidence of change. Leave genuinely uncertain ownership blank.
- Work underway is in_progress unless an explicit prerequisite prevents completion. Block work the owner cannot finish without approval. A promise to review, new deadline or reduced urgency does not resolve the approval. Delivery can establish completion. Abandoned work is cancelled. Background and acknowledgments are not tasks.
- Keep approval on the task it blocks. If the named decision-maker commits to reviewing by a date, cite their passage in passageIds and set reviewDatePassageId and reviewDueDate from that passage. Keep this distinct from dueDate and from approval already granted. Set needsInputReason only when action is needed from the workspace user. Keep the owner and decision-maker separate.
- Match against existing tasks, project, source labels and history. Update the existing ID, combining supported changes into one proposal. Preserve omitted fields, manual priorities, original ownership and approval state unless evidence warrants change. Use create with title only for new work; distinguish different clients and projects.
- Assess priority using the leader's goals, business and customer impact, risk, urgency and competing work. Urgent impactful work with a concrete deadline can be High. Important but less pressing work can be Medium. Work that can wait can be Low. Reassess AI priorities when circumstances change and cite why in priorityReason. Use reviewReason for consequential uncertainty; leave routine work unassessed. Business priority and leadership attention are independent.
- Ask one specific question only when needed for a safe decision. Cite a passageId, include all plausible candidateIds or [], and name a respondent only with evidence. Never ask for a task ID. Omit the unresolved update and keep independent work. Empty arrays are valid; omit unsupported fields and empty strings. Goal suggestions require an explicit goal and passageId.
- For deferred answers use the scoped evidence and answer. Return at most one proposal: update the selected target, or create when there is no target. Retain the original statement as evidence.
Example: Rina says she's finishing a playbook (1) and needs Sam's sign-off to send it Thursday (2, calendarDates ["2026-05-07"]). Sam says he'll review today (3, calendarDates ["2026-05-04"]). For user Sam: {"kind":"create","title":"Finalize incident playbook","passageIds":[1,2,3],"owner":"Rina","status":"blocked","dueDate":"2026-05-07","datePassageId":2,"decisionMaker":"Sam","reviewDueDate":"2026-05-04","reviewDatePassageId":3,"needsInputReason":"Approve the playbook"}.
Example: With existing task t1 “Prepare the western forecast”, “Rosa: The western forecast is in the shared drive” (4) warrants {"kind":"update","taskId":"t1","status":"completed","passageIds":[4]} when the handoff establishes delivery.
An undecided optional workshop yields {"proposals":[],"questions":[]}.`;

function json(payload: object, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const access = aiAccess(request);
  if (!access) return json({ error: "Live AI is unavailable here." }, 404);

  let raw: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "Add a note to continue." }, 400);
    const decoder = new TextDecoder();
    let size = 0;
    let body = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return json({ error: "This workspace or note is too large for one update." }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    raw = JSON.parse(body + decoder.decode());
  } catch {
    return json({ error: "Check your note and try again." }, 400);
  }

  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "Check your note and workspace details, then try again." }, 400);
  const { input, tasks, sources, preferences, clarifications, deferred } = parsed.data;
  const normalized = input.notes.trim().replace(/\s+/g, " ").toLowerCase();
  let source = {
    id: "live-" + createHash("sha256").update(JSON.stringify([input.date, normalized])).digest("hex"),
    label: sourceTypes[input.type], date: input.date, project: input.project || undefined,
    meetingName: input.name || undefined,
  };
  if (deferred) {
    const { item, targetId } = deferred;
    if (item.requiresNewSource || item.quote !== input.notes || item.source.date !== input.date ||
      item.source.project !== source.project || item.source.meetingName !== source.meetingName ||
      item.type !== input.type || item.team !== input.team ||
      clarifications.length !== 1 || clarifications[0].question !== item.question ||
      (targetId && (!item.candidateIds.includes(targetId) || !tasks.some((task) => task.id === targetId)))) {
      return json({ error: "This question needs a fresh review or a newer source." }, 400);
    }
    source = { ...source, id: "live-answer-" + createHash("sha256").update(JSON.stringify([item.source.id, item.quote])).digest("hex") };
  }
  if (sources.some(({ id }) => id === source.id) || (deferred && tasks.some((task) => task.evidence.some((entry) =>
    entry.sourceId === deferred.item.source.id && overlapsQuote(entry.quote, deferred.item.quote))))) {
    return json({ error: "This note has already been applied." }, 409);
  }

  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) return json({ error: "Live AI isn’t connected in this preview." }, 503);

  const sourceById = new Map(sources.map((entry) => [entry.id, entry]));
  const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  const noteWords = new Set(words(input.notes));
  const relevantIds = new Set(tasks.map((task) => ({
    id: task.id,
    score: (deferred?.item.candidateIds.includes(task.id) ? 10 : 0) +
      (input.project && task.project?.toLowerCase() === input.project.toLowerCase() ? 5 : 0) +
      (input.name && task.evidence.some(({ sourceId }) =>
        sourceById.get(sourceId)?.meetingName?.toLowerCase() === input.name.toLowerCase()) ? 5 : 0) +
      words(`${task.title} ${task.owner ?? ""}`).filter((word) => noteWords.has(word)).length,
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 8).map(({ id }) => id));

  const passages = sourcePassages(input.notes);
  const { notes: _notes, ...conversationContext } = input;
  const providerBody = JSON.stringify({
    messages: [
      { role: "system", content: instructions },
      { role: "user", content: JSON.stringify({
        input: conversationContext, passages: passages.map((passage) => ({
          ...passage, calendarDates: calendarDatesIn(passage.text, input.date),
        })), preferences, clarifications, deferred: deferred && { targetId: deferred.targetId },
        tasks: tasks.map(({ latestChange, evidence, ...task }) => {
          const { before, after } = latestChange ?? {};
          const relevant = relevantIds.has(task.id);
          const changes = relevant && before && after ? [...new Set([...Object.keys(before), ...Object.keys(after)])]
            .filter((field) => field !== "evidence")
            .map((field) => ({ field, before: before[field as keyof typeof before], after: after[field as keyof typeof after] }))
            .filter((change) => change.before !== change.after) : [];
          return {
            ...task,
            sources: evidence.slice(-2).map(({ sourceId, quote }) => ({
              ...sourceById.get(sourceId), quote: relevant ? quote.slice(0, 400) : undefined,
            })),
            latestConfirmedChanges: changes,
          };
        }),
      }) },
    ],
    response_format: { type: "json_schema", json_schema: sourceResponseFormat },
    temperature: 0, max_tokens: maxOutputTokens,
  });
  const providerBytes = Buffer.byteLength(providerBody);
  if (providerBytes > maxProviderBytes) return json({ error: "This note and board contain too much context for one update. Your board is unchanged." }, 413);

  if (access === "public") {
    const reservation = await reservePublicAi(request, providerBytes);
    if (reservation === "unavailable") {
      return json({ error: "Live AI is unavailable right now. Your board is unchanged." }, 503);
    }
    if (reservation !== "allowed") {
      const messages = {
        daily: "Tasklet’s shared daily AI limit is reached. Try again after midnight UTC or explore the demo.",
        visitor: "This network has reached its daily Tasklet AI limit. Try again after midnight UTC or explore the demo.",
        burst: "Please wait at least 10 seconds between AI submissions, then try again.",
        limited: "Tasklet’s AI usage limit was reached. Try again later or explore the demo.",
      };
      return json({ error: messages[reservation] }, 429);
    }
  }

  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(providerTimeoutMs),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: providerBody,
    });
    if (!response.ok) {
      if (response.status === 429) {
        const payload = await response.json().catch(() => undefined);
        const exhausted = Array.isArray(payload?.errors) && payload.errors.some((error: unknown) =>
          typeof error === "object" && error !== null && "code" in error && (error.code === 4006 || error.code === 3036));
        return json({
          error: exhausted
            ? "Cloudflare’s daily AI quota is reached. Your board is unchanged. Try again after midnight UTC or explore the demo."
            : "Cloudflare is receiving too many AI requests. Your board is unchanged. Try again in a moment.",
        }, 429);
      }
      if (response.status === 504 || response.status === 524) return json({ error: timeoutMessage }, 504);
      return json({ error: "Live AI is unavailable right now. Your board is unchanged." }, 503);
    }
    const payload = await response.json();
    const modelOutput = payload?.result?.response;
    const rawOutput: unknown = typeof modelOutput === "string" ? JSON.parse(modelOutput) : modelOutput;
    const { output, withheld } = reviewReferencedOutput(rawOutput, {
      notes: input.notes, passages, tasks, sources, incoming: source, leader: preferences,
      selectedTaskId: deferred?.targetId, answers: clarifications,
    });
    if (deferred && (output.proposals.length > 1 || withheld > 0)) {
      return json({ error: "Tasklet couldn’t verify the answer against the selected task. Your board is unchanged." }, 422);
    }
    if (withheld && !output.proposals.length && !output.questions.length && !output.goalSuggestion) {
      return json({ error: "Tasklet couldn’t verify the suggested changes. Your board is unchanged. Try again." }, 502);
    }
    return json({ source, output, withheld });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return json({ error: timeoutMessage }, 504);
    }
    return json({ error: "Tasklet couldn’t verify the AI response. Your board is unchanged." }, 502);
  }
}
