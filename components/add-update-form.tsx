"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { localCalendarDate, sourceTypes, updateInputSchema } from "../lib/update-input";
import type { UpdateInput } from "../lib/update-input";
import { confirmWorkspaceUpdate, rememberClarifications, responseSchema, sourceSchema } from "../lib/task-records";
import type { ProposalResponse, SavedClarification, Source, Workspace } from "../lib/task-records";
import { preferencesSchema } from "../lib/workspace-preferences";
import { useWorkspace } from "./workspace-provider";

const labels: Record<string, string> = {
  title: "Title", owner: "Owner", dueDate: "Deadline", project: "Project",
  statedTimeline: "Stated timing", reviewReason: "Review Recommended", priority: "Priority", priorityReason: "Why this priority", status: "Status",
  decisionMaker: "Decision-maker", waitingOnLeader: "Blocked pending your input", needsInputReason: "Needs Your Input", needsInputFor: "Input needed", needsClarification: "Needs clarification",
};

const contextFields = [
  { key: "team", label: "Team", placeholder: "e.g. Operations" },
  { key: "project", label: "Project or initiative", placeholder: "e.g. Supplier review" },
] as const;

type Review = { source: Source; output: ProposalResponse; baseline: Workspace };

function ProposalList({ proposals, tasks }: { proposals: ProposalResponse["proposals"]; tasks: Workspace["tasks"] }) {
  return proposals.map((change, index) => {
    const existing = change.kind === "update" ? tasks.find(({ id }) => id === change.taskId) : undefined;
    return <div key={index} className="rounded-control bg-canvas p-4 text-sm">
      <p className="font-semibold">{existing ? "Update" : "New task"} · {existing?.title ?? change.title}</p>
      <dl className="mt-2 grid gap-1">
        {Object.entries(change).filter(([key]) => key in labels).map(([key, value]) => {
          const before = existing?.[key as keyof typeof existing];
          return <div key={key}><dt className="inline font-medium">{labels[key]}: </dt><dd className="inline break-words">{typeof before === "string" ? `${before} → ` : ""}{String(value).replaceAll("_", " ")}</dd></div>;
        })}
      </dl>
      <p className="mt-2 break-words text-muted">“{change.quote}”</p>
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
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [acceptGoal, setAcceptGoal] = useState(false);
  const [today, setToday] = useState("");
  const [type, setType] = useState<UpdateInput["type"]>("scheduled");
  const [review, setReview] = useState<UpdateInput>();
  const [error, setError] = useState("");
  const [activeQuestion, setActiveQuestion] = useState<string>();
  const [answerReview, setAnswerReview] = useState<Review>();
  const [questionMessage, setQuestionMessage] = useState("");
  const pending = workspace.pendingClarifications ?? [];
  const legacyQuestions = proposal?.output.questions.filter((question) => typeof question === "string") ?? [];
  const newQuestions = review && proposal ? proposal.output.questions.flatMap((question): SavedClarification[] =>
    typeof question === "string" ? [] : [{ ...question, source: proposal.source,
      type: review.type, team: review.team, id: JSON.stringify([proposal.source.id, question.quote]) }]) : [];

  useEffect(() => setToday(localCalendarDate(new Date())), []);
  useEffect(() => {
    if (activeQuestion) document.getElementById("active-question-title")?.focus();
  }, [activeQuestion]);

  function prepareUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const result = updateInputSchema.safeParse(Object.fromEntries(fields));
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setError("");
    setSaved(false);
    setReview(result.data);
    setProposal(undefined);
    setClarifications([]);
    setAcceptGoal(false);
  }

  async function requestReview(input: UpdateInput, answers: typeof clarifications,
    deferred?: { item: SavedClarification; targetId: string }): Promise<Review | undefined> {
    if (!loaded || busy) return;
    setBusy(true);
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
        signal: AbortSignal.timeout(25_000),
      });
      const payload = await response.json();
      if (!response.ok) {
        report(typeof payload.error === "string" ? payload.error : "AI is unavailable. Your board is unchanged.");
        return;
      }
      return { source: sourceSchema.parse(payload.source), output: responseSchema.parse(payload.output), baseline: workspace };
    } catch {
      report("AI couldn’t finish this update. Your board is unchanged. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function processUpdate(answers = clarifications) {
    if (!review) return;
    const result = await requestReview(review, answers);
    if (!result) return;
    setProposal(result);
    setClarifications(answers);
    setAcceptGoal(false);
  }

  function answerQuestions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proposal) return;
    const values = new FormData(event.currentTarget);
    const answers = legacyQuestions.map((question, index) => ({ question, answer: String(values.get(String(index)) ?? "").trim() }));
    if (answers.some(({ answer }) => !answer)) {
      setError("Answer each question to continue.");
      return;
    }
    void processUpdate([...clarifications, ...answers]);
  }

  function confirmProposal() {
    if (!review || !proposal || busy) return;
    try {
      const { source, output } = proposal;
      const next = confirmWorkspaceUpdate(workspace, proposal.baseline, source, review.notes, output, () => crypto.randomUUID());
      if (acceptGoal && output.goalSuggestion) {
        const stored = localStorage.getItem("tasklet.workspace-preferences");
        const current = preferencesSchema.safeParse(stored ? JSON.parse(stored) : undefined);
        if (!current.success) {
          setError("Set your name in preferences before saving a suggested goal.");
          return;
        }
        localStorage.setItem("tasklet.workspace-preferences", JSON.stringify({ ...current.data, goal: output.goalSuggestion.goal }));
      }
      if (output.proposals.length || newQuestions.length) saveWorkspace(rememberClarifications(next, newQuestions));
      setSaved(true);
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
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-8">
          <Link className="text-xl font-semibold tracking-tight text-ink" href="/">Tasklet</Link>
          <nav aria-label="Main" className="flex flex-wrap">
            <Link href="/" className="tasklet-button">Back to board</Link>
            <Link href="/about" className="tasklet-button">About</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14">
        <h1 className="text-[32px] leading-tight font-semibold tracking-tight sm:text-[42px]">Add updates</h1>
        <p className="mt-3 text-base leading-relaxed text-muted sm:text-lg">Paste a conversation to find new tasks or update work already on your board.</p>
        {!liveEnabled && <p className="mt-3 text-sm text-muted">Live AI is unavailable here. <Link href="/?start=demo" className="font-medium text-action underline">Explore the demo</Link> to see how proposals work.</p>}

        <form method="post" hidden={Boolean(review)} onSubmit={prepareUpdate} className="tasklet-surface mt-6 space-y-5 p-5 sm:p-7">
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
          <label className="grid gap-1.5 text-sm font-medium">
            <span>{type === "recurring" ? "Meeting series name" : "Conversation name"}{type !== "recurring" && <span className="ml-2 font-normal text-muted">Optional</span>}</span>
            <input name="name" className="tasklet-field w-full" maxLength={120} required={type === "recurring"} placeholder="e.g. Weekly operations sync" />
          </label>
          <details className="border-y border-divider py-2">
            <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-action">Add team, project, or deadline <span className="font-normal text-muted">· Optional</span></summary>
            <div className="grid gap-4 pt-2 pb-3 sm:grid-cols-2">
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
          <label className="grid gap-1.5 text-sm font-medium">Notes or message text
            <textarea name="notes" className="tasklet-field min-h-36 w-full resize-y py-3" required maxLength={12_000} placeholder="Paste meeting notes, a chat thread, or an email…" />
          </label>
          <p className="text-sm leading-relaxed text-muted">Use sample or redacted notes. Live review sends this note and relevant board context to the AI provider.</p>
          {error && <p role="alert" className="text-sm font-medium text-alert">{error}</p>}
          <button type="submit" disabled={!loaded || !today} className="tasklet-button tasklet-button-primary">Preview notes</button>
        </form>

        {review && !saved && (
          <section aria-labelledby="update-review-title" className="tasklet-surface mt-6 p-5 sm:p-7">
            <h2 id="update-review-title" tabIndex={-1} ref={(heading) => { heading?.focus(); }} className="text-xl font-semibold tracking-tight">Conversation preview</h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              {[
                ["Source", sourceTypes[review.type]], ["Conversation date", review.date], ["Conversation name", review.name],
                ["Team", review.team], ["Project or initiative", review.project], ["Target deadline", review.targetDeadline],
              ].filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="min-w-0"><dt className="text-muted">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>
              ))}
            </dl>
            <blockquote className="mt-4 max-h-64 overflow-auto rounded-control bg-canvas p-4 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{review.notes}</blockquote>
            {error && <p role="alert" className="mt-3 text-sm text-alert">{error}</p>}
            {busy && <p role="status" className="mt-3 text-sm text-muted">Reviewing your note…</p>}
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
                <h3 className="font-semibold">Proposed changes</h3>
                {!proposal.output.proposals.length && <p className="text-sm text-muted">{newQuestions.length ? "Some details still need an answer." : "No task changes found."}</p>}
                <ProposalList proposals={proposal.output.proposals} tasks={workspace.tasks} />
                {proposal.output.goalSuggestion && (
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input type="checkbox" className="mt-1 size-4" checked={acceptGoal} onChange={(event) => setAcceptGoal(event.currentTarget.checked)} />
                    <span>Use this suggested goal: <strong>{proposal.output.goalSuggestion.goal}</strong><br />“{proposal.output.goalSuggestion.quote}”</span>
                  </label>
                )}
                {(proposal.output.proposals.length > 0 || acceptGoal) && <button type="button" disabled={busy} onClick={confirmProposal} className="tasklet-button tasklet-button-primary justify-self-start">{newQuestions.length ? "Confirm clear changes" : "Confirm changes"}</button>}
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
              {liveEnabled && !proposal && <button type="button" disabled={busy || !loaded} onClick={() => void processUpdate()} className="tasklet-button tasklet-button-primary">Find tasks with AI</button>}
              <button type="button" disabled={busy} className="tasklet-button" onClick={() => { setReview(undefined); setProposal(undefined); setError(""); }}>{proposal ? "Dismiss changes" : "Edit notes"}</button>
              <Link href="/" className="tasklet-button">Back to board</Link>
            </div>
          </section>
        )}
        {saved && <section className="tasklet-surface mt-6 p-5" aria-live="polite">
          <h2 className="text-xl font-semibold">Changes applied</h2>
          {storageMessage && <p className="mt-2 text-sm text-muted">{storageMessage}</p>}
          <Link href="/" className="tasklet-button tasklet-button-primary mt-3">See your board</Link>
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
