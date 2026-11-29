"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { localCalendarDate, sourceTypes, updateInputSchema } from "../lib/update-input";
import type { UpdateInput } from "../lib/update-input";
import { confirmWorkspaceUpdate, rememberClarifications, responseSchema, sourceSchema } from "../lib/task-records";
import type { ProposalResponse, SavedClarification, Source, Workspace } from "../lib/task-records";
import { preferencesSchema } from "../lib/workspace-preferences";
import { useWorkspace } from "./workspace-provider";

const labels: Record<string, string> = {
  title: "Title", owner: "Owner", dueDate: "Deadline", reviewDueDate: "Review due", project: "Project",
  statedTimeline: "Stated timing", reviewReason: "Review Recommended", priority: "Priority", priorityReason: "Why this priority", status: "Status",
  decisionMaker: "Decision-maker", waitingOnLeader: "Blocked pending your input", needsInputReason: "Needs Your Input", needsInputFor: "Input needed", needsClarification: "Needs clarification",
};

const contextFields = [
  { key: "team", label: "Team", placeholder: "e.g. Operations" },
  { key: "project", label: "Project or initiative", placeholder: "e.g. Supplier review" },
] as const;

type Review = { source: Source; output: ProposalResponse; baseline: Workspace; withheld?: number };

function ProposalList({ proposals, tasks, confirmOne, busy }: {
  proposals: ProposalResponse["proposals"];
  tasks: Workspace["tasks"];
  confirmOne?: (index: number) => void;
  busy?: boolean;
}) {
  return proposals.map((change, index) => {
    const existing = change.kind === "update" ? tasks.find(({ id }) => id === change.taskId) : undefined;
    const title = existing?.title ?? change.title;
    const action = change.kind === "create" ? "New task" : change.status === "completed" ? "Complete task"
      : change.status === "cancelled" ? "Cancel task" : "Update task";
    return <div key={index} className="rounded-control bg-canvas p-4 text-sm">
      <p className="font-semibold">{action} · {title}</p>
      <dl className="mt-2 grid gap-1">
        {Object.entries(change).filter(([key]) => key in labels).map(([key, value]) => {
          const before = existing?.[key as keyof typeof existing];
          return <div key={key}><dt className="inline font-medium">{labels[key]}: </dt><dd className="inline break-words">{typeof before === "string" ? `${before} → ` : ""}{String(value).replaceAll("_", " ")}</dd></div>;
        })}
      </dl>
      <p className="mt-2 break-words text-muted">“{change.quote}”</p>
      {change.supportingQuotes?.map((quote) => <p key={quote} className="mt-1 break-words text-muted">“{quote}”</p>)}
      {confirmOne && <button type="button" disabled={busy} onClick={() => confirmOne(index)} aria-label={`Confirm ${title}`} className="tasklet-button mt-2 bg-surface">Confirm</button>}
    </div>;
  });
}

function respondentLabel(item: SavedClarification) {
  return item.leaderDecision ? "Your decision" : item.respondent ? `Ask ${item.respondent}` : "Respondent unknown";
}

export function AddUpdateForm({ liveEnabled }: { liveEnabled: boolean }) {
  const { workspace, loaded, saveWorkspace, storageMessage } = useWorkspace();
  const [proposal, setProposal] = useState<Review>();
  const [clarifications, setClarifications] = useState<{ question: string; answer: string }[]>([]);
  const [pendingRequest, setPendingRequest] = useState<"conversation" | "answer">();
  const [saved, setSaved] = useState(false);
  const [acceptGoal, setAcceptGoal] = useState(false);
  const [confirmedIndividually, setConfirmedIndividually] = useState(false);
  const [today, setToday] = useState("");
  const [type, setType] = useState<UpdateInput["type"]>("scheduled");
  const [conversationName, setConversationName] = useState("");
  const [review, setReview] = useState<UpdateInput>();
  const [error, setError] = useState("");
  const [activeQuestion, setActiveQuestion] = useState<string>();
  const [answerReview, setAnswerReview] = useState<Review>();
  const [questionMessage, setQuestionMessage] = useState("");
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const requestPending = useRef(false);
  const busy = Boolean(pendingRequest);
  const pending = workspace.pendingClarifications ?? [];
  const legacyQuestions = proposal?.output.questions.filter((question) => typeof question === "string") ?? [];
  const newQuestions = review && proposal ? proposal.output.questions.flatMap((question): SavedClarification[] =>
    typeof question === "string" ? [] : [{ ...question, source: proposal.source,
      type: review.type, team: review.team, id: JSON.stringify([proposal.source.id, question.quote]) }]) : [];
  const hasReviewResults = proposal && (proposal.output.proposals.length || proposal.output.questions.length || proposal.output.goalSuggestion);

  useEffect(() => setToday(localCalendarDate(new Date())), []);
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  useEffect(() => {
    if (activeQuestion) document.getElementById("active-question-title")?.focus();
  }, [activeQuestion]);

  function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaded || requestPending.current) return;
    const fields = new FormData(event.currentTarget);
    const result = updateInputSchema.safeParse(Object.fromEntries(fields));
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setError("");
    setSaved(false);
    setConfirmedIndividually(false);
    setProposal(undefined);
    setClarifications([]);
    setAcceptGoal(false);
    if (liveEnabled) void processUpdate(result.data, []);
    else setReview(result.data);
  }

  async function requestReview(input: UpdateInput, answers: typeof clarifications,
    deferred?: { item: SavedClarification; targetId: string }): Promise<Review | undefined> {
    if (!liveEnabled || !loaded || requestPending.current) return;
    requestPending.current = true;
    setPendingRequest(deferred ? "answer" : "conversation");
    const report = deferred ? setQuestionMessage : setError;
    report("");
    try {
      let preferences;
      try {
        const stored = localStorage.getItem("tasklet.workspace-preferences");
        preferences = preferencesSchema.safeParse(stored ? JSON.parse(stored) : undefined).data;
      } catch {
        // The note can still be processed when browser preferences are unavailable.
      }

      const { tasks, sources } = workspace;
      const response = await fetch("/api/process", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({
          input,
          tasks: tasks.map(({ latestChange, ...task }) => ({
            ...task,
            latestChange: latestChange && {
              before: { ...latestChange.before, evidence: [] },
              after: { ...latestChange.after, evidence: [] },
            },
          })),
          sources, preferences, clarifications: answers, deferred,
        }),
        signal: AbortSignal.timeout(55_000),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => undefined);
        report(typeof payload?.error === "string" ? payload.error : response.status === 429
          ? "Too many requests. Wait a minute, then try again."
          : response.status === 504 ? "AI timed out. Your board is unchanged. Try again or use the demo."
            : "AI is unavailable. Your board is unchanged.");
        return;
      }
      const payload = await response.json();
      return { source: sourceSchema.parse(payload.source), output: responseSchema.parse(payload.output), baseline: workspace,
        withheld: Number.isSafeInteger(payload.withheld) && payload.withheld > 0 ? payload.withheld : undefined };
    } catch (error) {
      report(error instanceof Error && error.name === "TimeoutError"
        ? "AI timed out. Your board is unchanged. Try again or use the demo."
        : "AI couldn’t finish this update. Your board is unchanged. Try again.");
    } finally {
      requestPending.current = false;
      setPendingRequest(undefined);
    }
  }

  async function processUpdate(input: UpdateInput, answers: typeof clarifications) {
    const result = await requestReview(input, answers);
    if (!result) return;
    setReview(input);
    setProposal(result);
    setClarifications(answers);
    setAcceptGoal(false);
  }

  function answerQuestions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || !proposal) return;
    const values = new FormData(event.currentTarget);
    const answers = legacyQuestions.map((question, index) => ({ question, answer: String(values.get(String(index)) ?? "").trim() }));
    if (answers.some(({ answer }) => !answer)) {
      setError("Answer each question to continue.");
      return;
    }
    void processUpdate(review, [...clarifications, ...answers]);
  }

  function confirmProposal(index?: number) {
    if (!review || !proposal || busy) return;
    try {
      const { source, output } = proposal;
      const selected = index === undefined ? output : { proposals: [output.proposals[index]], questions: output.questions };
      const next = confirmWorkspaceUpdate(workspace, proposal.baseline, source, review.notes, selected,
        () => crypto.randomUUID(), undefined, confirmedIndividually);
      if (index === undefined && acceptGoal && output.goalSuggestion) {
        const stored = localStorage.getItem("tasklet.workspace-preferences");
        const current = preferencesSchema.safeParse(stored ? JSON.parse(stored) : undefined);
        if (!current.success) {
          setError("Set your name in preferences before saving a suggested goal.");
          return;
        }
        localStorage.setItem("tasklet.workspace-preferences", JSON.stringify({ ...current.data, goal: output.goalSuggestion.goal }));
      }
      if (selected.proposals.length || newQuestions.length) saveWorkspace(rememberClarifications(next, newQuestions));
      if (index === undefined || (output.proposals.length === 1 && !output.goalSuggestion)) {
        setSaved(true);
      } else {
        setConfirmedIndividually(true);
        setProposal({ ...proposal, output: { ...output, proposals: output.proposals.filter((_, position) => position !== index) } });
      }
      setError("");
    } catch {
      setError("Tasklet couldn’t save those changes. Check your board and review the note again.");
    }
  }

  function openQuestion(item: SavedClarification) {
    if (!pending.some(({ id }) => id === item.id)) saveWorkspace(rememberClarifications(workspace, [item]));
    setActiveQuestion(item.id);
    setAnswerReview(undefined);
    setQuestionMessage("");
  }

  async function reviewAnswer(event: FormEvent<HTMLFormElement>, item: SavedClarification) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const choice = String(fields.get("targetId") ?? "");
    const isNew = choice === "__new";
    const targetId = isNew ? "" : choice;
    const target = workspace.tasks.find(({ id }) => id === targetId);
    const detail = String(fields.get("answer") ?? "").trim();
    const answer = isNew ? `This is a new task.${detail ? ` ${detail}` : ""}`
      : detail || (target ? `${target.title} · ${target.project ?? ""}` : "");
    if (!answer) {
      setQuestionMessage("Add an answer to review this question.");
      return;
    }
    setAnswerReview(undefined);
    const input = { type: item.type, date: item.source.date, name: item.source.meetingName ?? "",
      team: item.team, project: item.source.project ?? "", targetDeadline: "", notes: item.quote };
    const result = await requestReview(input, [{ question: item.question, answer: answer.slice(0, 300) }], { item, targetId });
    if (!result) return;
    if (!result.output.proposals.length || result.output.questions.length) {
      const nextQuestion = result.output.questions[0];
      setQuestionMessage(typeof nextQuestion === "string" ? nextQuestion :
        nextQuestion?.question ?? "Tasklet still needs more detail. Try another answer or come back later.");
      return;
    }
    setAnswerReview(result);
  }

  function confirmAnswer(item: SavedClarification) {
    if (!answerReview || busy) return;
    try {
      const { source, output, baseline } = answerReview;
      saveWorkspace(confirmWorkspaceUpdate(workspace, baseline, source, item.quote, output, () => crypto.randomUUID(), item));
      setProposal((current) => current?.source.id === item.source.id ? {
        ...current, output: { ...current.output,
          questions: current.output.questions.filter((entry) => typeof entry === "string" || entry.quote !== item.quote) },
      } : current);
      setActiveQuestion(undefined);
      setAnswerReview(undefined);
      setQuestionMessage("Change applied.");
    } catch {
      setAnswerReview(undefined);
      setQuestionMessage("The board changed before this could be saved. Review your answer again.");
    }
  }

  return (
    <>
      <main className="mx-auto max-w-3xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14">
        <h1 className="text-[32px] leading-tight font-semibold tracking-tight sm:text-[42px]">Add updates</h1>
        <p className="mt-3 text-base leading-relaxed text-muted sm:text-lg">Paste a conversation to create new tasks or update existing tasks on your board.</p>
        {!liveEnabled && <p className="mt-3 text-sm text-muted">Live AI is unavailable here. <Link href="/demo" className="font-medium text-action underline">Explore the demo</Link> to see how proposals work.</p>}

        <form method="post" hidden={Boolean(review)} onSubmit={submitUpdate} className="tasklet-surface mt-6 p-5 sm:p-7">
          <fieldset disabled={busy} className="min-w-0 space-y-5">
            <label className="grid gap-1.5 text-sm font-medium">Notes or message text
              <textarea name="notes" className="tasklet-field min-h-40 w-full resize-y py-3" required maxLength={12_000} placeholder="Paste meeting notes, a chat thread, or an email…" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium">Source type
                <select name="type" className="tasklet-field w-full" value={type} onChange={(event) => setType(event.currentTarget.value as UpdateInput["type"])}>
                  {Object.entries(sourceTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">Conversation date
                <input name="date" className="tasklet-field w-full" type="date" key={today} defaultValue={today} required />
              </label>
            </div>
            {type === "recurring" && <label className="grid gap-1.5 text-sm font-medium">Meeting series name
              <input name="name" value={conversationName} onChange={(event) => setConversationName(event.currentTarget.value)} className="tasklet-field w-full" maxLength={120} required placeholder="e.g. Weekly operations sync" />
            </label>}
            <details className="border-y border-divider py-2">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-action">Add more context <span className="font-normal text-muted">· Optional</span></summary>
              <div className="grid gap-4 pt-2 pb-3 sm:grid-cols-2">
                {type !== "recurring" && <label className="grid gap-1.5 text-sm font-medium">Conversation name
                  <input name="name" value={conversationName} onChange={(event) => setConversationName(event.currentTarget.value)} className="tasklet-field w-full" maxLength={120} placeholder="e.g. Weekly operations sync" />
                </label>}
                {contextFields.map(({ key, label, placeholder }) => (
                  <label key={key} className="grid gap-1.5 text-sm font-medium">{label}
                    <input name={key} className="tasklet-field w-full" maxLength={120} placeholder={placeholder} />
                  </label>
                ))}
                <label className="grid gap-1.5 text-sm font-medium">Target deadline
                  <input name="targetDeadline" type="date" className="tasklet-field w-full" />
                </label>
              </div>
            </details>
            <p className="text-sm leading-relaxed text-muted">Use sample or redacted notes. Live review sends this note and relevant board context to the AI provider.</p>
            {error && <p role="alert" className="text-sm font-medium text-alert">{error}{liveEnabled && error.includes("Your board is unchanged") && <> <Link href="/demo" className="font-medium text-action underline">Explore the demo</Link></>}</p>}
            <button type="submit" disabled={busy || !loaded || !today} className="tasklet-button tasklet-button-primary">{liveEnabled ? "Confirm to create/update tasks" : "Preview notes"}</button>
          </fieldset>
          {pendingRequest === "conversation" && <p role="status" className="mt-2 text-sm text-muted">Reviewing your conversation…</p>}
        </form>

        {review && !saved && (
          <section aria-labelledby="update-review-title" className="tasklet-surface mt-6 p-5 sm:p-7">
            <h2 id="update-review-title" tabIndex={-1} ref={reviewHeading} className="text-xl font-semibold tracking-tight">{proposal ? "Review suggested changes" : "Conversation preview"}</h2>
            <details open={!proposal} className="mt-3">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-action">Conversation details</summary>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                {[
                  ["Source", sourceTypes[review.type]], ["Conversation date", review.date], ["Conversation name", review.name],
                  ["Team", review.team], ["Project or initiative", review.project], ["Target deadline", review.targetDeadline],
                ].filter(([, value]) => value).map(([label, value]) => (
                  <div key={label} className="min-w-0"><dt className="text-muted">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>
                ))}
              </dl>
              <blockquote className="mt-4 max-h-64 overflow-auto rounded-control bg-canvas p-4 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{review.notes}</blockquote>
            </details>
            {error && <p role="alert" className="mt-3 text-sm text-alert">{error}</p>}
            {pendingRequest === "conversation" && <p role="status" className="mt-3 text-sm text-muted">Reviewing your conversation…</p>}
            {legacyQuestions.length ? (
              <form key={JSON.stringify(legacyQuestions)} onSubmit={answerQuestions} className="mt-4 grid gap-3">
                <h3 className="font-semibold">One more detail</h3>
                {legacyQuestions.map((question, index) => (
                  <label className="grid gap-1.5 text-sm" key={index}>{question}
                    <input name={String(index)} className="tasklet-field w-full" required maxLength={300} />
                  </label>
                ))}
                <button type="submit" disabled={busy} className="tasklet-button tasklet-button-primary justify-self-start">Send answers</button>
              </form>
            ) : proposal && (
              <div className="mt-4 grid gap-4">
                {!!proposal.withheld && <p role="status" className="text-sm text-muted">Some details couldn’t be verified. Review the supported changes below.</p>}
                {!proposal.output.proposals.length && <p className="text-sm text-muted">{newQuestions.length ? "Some details still need an answer." : "No task changes found."}</p>}
                <ProposalList proposals={proposal.output.proposals} tasks={workspace.tasks} confirmOne={proposal.output.proposals.length > 1 ? confirmProposal : undefined} busy={busy} />
                {proposal.output.goalSuggestion && (
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input type="checkbox" className="mt-1 size-4" checked={acceptGoal} onChange={(event) => setAcceptGoal(event.currentTarget.checked)} />
                    <span>Use this suggested goal: <strong>{proposal.output.goalSuggestion.goal}</strong><br />“{proposal.output.goalSuggestion.quote}”</span>
                  </label>
                )}
                {(proposal.output.proposals.length > 0 || acceptGoal) && <button type="button" disabled={busy} onClick={() => confirmProposal()} className="tasklet-button tasklet-button-primary justify-self-start">{newQuestions.length ? "Confirm clear changes" : proposal.output.proposals.length > 1 ? "Confirm all changes" : "Confirm changes"}</button>}
              </div>
            )}
            {newQuestions.filter((item) => !pending.some(({ id }) => id === item.id)).map((item) => (
              <div key={item.id} className="mt-4 rounded-control bg-canvas p-4 text-sm">
                <p className="font-semibold">{item.question}</p>
                <p className="mt-1 text-muted">{respondentLabel(item)}</p>
                <div className="mt-2 flex flex-wrap">
                  {!item.requiresNewSource && <button type="button" disabled={busy} className="tasklet-button" onClick={() => openQuestion(item)}>Answer now</button>}
                  <button type="button" disabled={busy} className="tasklet-button" onClick={() => {
                    saveWorkspace(rememberClarifications(workspace, [item]));
                    setQuestionMessage("Question saved for later.");
                  }}>Save for later</button>
                </div>
              </div>
            ))}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} className="tasklet-button" onClick={() => { setReview(undefined); setProposal(undefined); setError(""); }}>{hasReviewResults ? "Dismiss changes" : "Edit notes"}</button>
              <Link href="/" className="tasklet-button">Your workspace</Link>
            </div>
          </section>
        )}
        {saved && <section className="tasklet-surface mt-6 p-5" aria-live="polite">
          <h2 className="text-xl font-semibold">Changes applied</h2>
          {storageMessage && <p className="mt-2 text-sm text-muted">{storageMessage}</p>}
          <Link href="/" className="tasklet-button tasklet-button-primary mt-3">Your workspace</Link>
        </section>}
        {(pending.length > 0 || questionMessage) && (
          <section id="saved-questions" aria-labelledby="saved-questions-title" className="tasklet-surface mt-6 p-5 sm:p-7">
            <h2 id="saved-questions-title" className="text-xl font-semibold tracking-tight">Saved questions</h2>
            {questionMessage && <p role="status" className="mt-2 text-sm text-muted">{questionMessage}</p>}
            {storageMessage && <p role="status" className="mt-2 text-sm text-muted">{storageMessage}</p>}
            {pending.map((item) => (
              <div key={item.id} className="mt-3 rounded-control bg-canvas p-4 text-sm">
                <p id={activeQuestion === item.id ? "active-question-title" : undefined}
                  tabIndex={activeQuestion === item.id ? -1 : undefined} className="font-semibold">{item.question}</p>
                <p className="mt-1 text-muted">{respondentLabel(item)} · {item.source.meetingName ?? item.source.label} · {item.source.date}</p>
                {activeQuestion !== item.id ? (
                  <div className="mt-2 flex flex-wrap">
                    {liveEnabled && !item.requiresNewSource && <button type="button" disabled={busy} className="tasklet-button" onClick={() => openQuestion(item)}>Answer now</button>}
                    <button type="button" disabled={busy} className="tasklet-button" onClick={() => {
                      saveWorkspace({ ...workspace, pendingClarifications: pending.filter(({ id }) => id !== item.id) });
                      setProposal((current) => current?.source.id === item.source.id ? {
                        ...current, output: { ...current.output,
                          questions: current.output.questions.filter((entry) => typeof entry === "string" || entry.quote !== item.quote) },
                      } : current);
                      setQuestionMessage("Question dismissed.");
                    }}>Dismiss question</button>
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3">
                    <blockquote className="break-words text-muted">“{item.quote}”</blockquote>
                    {answerReview ? <>
                      <ProposalList proposals={answerReview.output.proposals} tasks={workspace.tasks} />
                      <button type="button" disabled={busy} className="tasklet-button tasklet-button-primary justify-self-start" onClick={() => confirmAnswer(item)}>Confirm answer and change</button>
                      <button type="button" className="tasklet-button justify-self-start" onClick={() => setAnswerReview(undefined)}>Change answer</button>
                    </> : (
                      <form className="grid gap-3" onSubmit={(event) => void reviewAnswer(event, item)}>
                        {(item.taskMatch || item.candidateIds.length > 0) && <label className="grid gap-1.5">Which task does this refer to?
                          <select name="targetId" defaultValue="" required className="tasklet-field w-full">
                            <option value="" disabled>Choose a task</option>
                            {workspace.tasks.filter(({ id }) => item.candidateIds.includes(id)).map((task) => (
                              <option key={task.id} value={task.id}>{[task.title, task.project, task.owner].filter(Boolean).join(" · ")}</option>
                            ))}
                            {(item.taskMatch ?? !item.leaderDecision) && <option value="__new">This is a new task</option>}
                          </select>
                        </label>}
                        <label className="grid gap-1.5">{item.taskMatch || item.candidateIds.length > 1 ? "Anything to add? (optional)" : "Your answer"}
                          <input name="answer" maxLength={300} required={!item.taskMatch && item.candidateIds.length <= 1} className="tasklet-field w-full" />
                        </label>
                        <button type="submit" disabled={busy} className="tasklet-button tasklet-button-primary justify-self-start">{busy ? "Reviewing…" : "Review answer"}</button>
                      </form>
                    )}
                    <button type="button" disabled={busy} className="tasklet-button justify-self-start" onClick={() => {
                      setActiveQuestion(undefined);
                      setAnswerReview(undefined);
                    }}>Come back later</button>
                  </div>
                )}
              </div>
            ))}
          </section>
        )}
      </main>
    </>
  );
}
