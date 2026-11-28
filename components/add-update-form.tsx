"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { localCalendarDate, sourceTypes, updateInputSchema } from "../lib/update-input";
import type { UpdateInput } from "../lib/update-input";
import { applyConfirmedProposals, responseSchema, sourceSchema } from "../lib/task-records";
import type { ProposalResponse, Source, Workspace } from "../lib/task-records";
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

export function AddUpdateForm({ liveEnabled }: { liveEnabled: boolean }) {
  const { workspace, loaded, saveWorkspace, storageMessage } = useWorkspace();
  const [proposal, setProposal] = useState<{ source: Source; output: ProposalResponse; baseline: Workspace }>();
  const [clarifications, setClarifications] = useState<{ question: string; answer: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [acceptGoal, setAcceptGoal] = useState(false);
  const [today, setToday] = useState("");
  const [type, setType] = useState<UpdateInput["type"]>("scheduled");
  const [review, setReview] = useState<UpdateInput>();
  const [error, setError] = useState("");

  useEffect(() => setToday(localCalendarDate(new Date())), []);

  function prepareUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const result = updateInputSchema.safeParse(Object.fromEntries(fields));
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setError("");
    setReview(result.data);
    setProposal(undefined);
    setClarifications([]);
    setAcceptGoal(false);
  }

  async function processUpdate(answers = clarifications) {
    if (!review || !loaded || busy) return;
    setBusy(true);
    setError("");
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
        body: JSON.stringify({ input: review, tasks: tasks.map(({ latestChange: _previous, ...task }) => task), sources, preferences, clarifications: answers }),
        signal: AbortSignal.timeout(25_000),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(typeof payload.error === "string" ? payload.error : "AI is unavailable. Your board is unchanged.");
        return;
      }
      setProposal({ source: sourceSchema.parse(payload.source), output: responseSchema.parse(payload.output), baseline: workspace });
      setClarifications(answers);
      setAcceptGoal(false);
    } catch {
      setError("AI couldn’t finish this update. Your board is unchanged. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function answerQuestions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proposal) return;
    const values = new FormData(event.currentTarget);
    const answers = proposal.output.questions.map((question, index) => ({ question, answer: String(values.get(String(index)) ?? "").trim() }));
    if (answers.some(({ answer }) => !answer)) {
      setError("Answer each question to continue.");
      return;
    }
    void processUpdate([...clarifications, ...answers]);
  }

  function confirmProposal() {
    if (!review || !proposal || busy) return;
    if (workspace !== proposal.baseline) {
      setProposal(undefined);
      setError("Your board changed while you were reviewing. Get fresh suggestions before saving.");
      return;
    }
    try {
      const { source, output } = proposal;
      const tasks = applyConfirmedProposals(workspace.tasks, source, review.notes, output, () => crypto.randomUUID());
      const resolved = { ...workspace.resolved };
      for (const change of output.proposals) {
        if (change.kind === "update" && change.needsInputReason && workspace.tasks.find(({ id }) => id === change.taskId)?.needsInputReason !== change.needsInputReason) {
          delete resolved[change.taskId];
        }
      }
      if (acceptGoal && output.goalSuggestion) {
        const stored = localStorage.getItem("tasklet.workspace-preferences");
        const current = preferencesSchema.safeParse(stored ? JSON.parse(stored) : undefined);
        if (!current.success) {
          setError("Set your name in preferences before saving a suggested goal.");
          return;
        }
        localStorage.setItem("tasklet.workspace-preferences", JSON.stringify({ ...current.data, goal: output.goalSuggestion.goal }));
      }
      if (output.proposals.length) saveWorkspace({ ...workspace, tasks, resolved, sources: [...workspace.sources, source] });
      setSaved(true);
      setError("");
    } catch {
      setError("Tasklet couldn’t save those changes. Review the note and try again.");
    }
  }

  return (
    <>
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link className="text-xl font-semibold tracking-tight text-ink" href="/">Tasklet</Link>
          <Link href="/" className="tasklet-button">Back to board</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14">
        <h1 className="text-[32px] leading-tight font-semibold tracking-tight sm:text-[42px]">Add updates</h1>
        <p className="mt-3 text-base leading-relaxed text-muted sm:text-lg">Paste a conversation and tell Tasklet where it came from.</p>

        <form hidden={Boolean(review)} onSubmit={prepareUpdate} className="tasklet-surface mt-6 space-y-5 p-5 sm:p-7">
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
          <button type="submit" className="tasklet-button tasklet-button-primary">Review update</button>
        </form>

        {review && !saved && (
          <section aria-labelledby="update-review-title" className="tasklet-surface mt-6 p-5 sm:p-7">
            <h2 id="update-review-title" tabIndex={-1} ref={(heading) => { heading?.focus(); }} className="text-xl font-semibold tracking-tight">Your update is ready to review</h2>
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
            {!liveEnabled && <p className="mt-4 text-sm text-muted">Live processing is available only in the local preview. Your board is unchanged.</p>}
            {proposal?.output.questions.length ? (
              <form key={JSON.stringify(proposal.output.questions)} onSubmit={answerQuestions} className="mt-4 grid gap-3">
                <h3 className="font-semibold">One more detail</h3>
                {proposal.output.questions.map((question, index) => (
                  <label className="grid gap-1.5 text-sm" key={index}>{question}
                    <input name={String(index)} className="tasklet-field w-full" required maxLength={300} />
                  </label>
                ))}
                <button type="submit" disabled={busy} className="tasklet-button tasklet-button-primary justify-self-start">Send answers</button>
              </form>
            ) : proposal && (
              <div className="mt-4 grid gap-4">
                <h3 className="font-semibold">Proposed changes</h3>
                {!proposal.output.proposals.length && <p className="text-sm text-muted">No task changes found.</p>}
                {proposal.output.proposals.map((change, index) => {
                  const existing = change.kind === "update" ? workspace.tasks.find(({ id }) => id === change.taskId) : undefined;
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
                })}
                {proposal.output.goalSuggestion && (
                  <label className="flex min-h-11 items-start gap-3 text-sm">
                    <input type="checkbox" className="mt-1 size-4" checked={acceptGoal} onChange={(event) => setAcceptGoal(event.currentTarget.checked)} />
                    <span>Use this suggested goal: <strong>{proposal.output.goalSuggestion.goal}</strong><br />“{proposal.output.goalSuggestion.quote}”</span>
                  </label>
                )}
                {(proposal.output.proposals.length > 0 || acceptGoal) && <button type="button" onClick={confirmProposal} className="tasklet-button tasklet-button-primary justify-self-start">Confirm changes</button>}
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {liveEnabled && !proposal && <button type="button" disabled={busy || !loaded} onClick={() => void processUpdate()} className="tasklet-button tasklet-button-primary">Find task changes</button>}
              <button type="button" disabled={busy} className="tasklet-button" onClick={() => { setReview(undefined); setProposal(undefined); setError(""); }}>{proposal ? "Dismiss changes" : "Edit update"}</button>
              <Link href="/" className="tasklet-button">Back to board</Link>
            </div>
          </section>
        )}
        {saved && <section className="tasklet-surface mt-6 p-5" aria-live="polite">
          <h2 className="text-xl font-semibold">Changes applied</h2>
          {storageMessage && <p className="mt-2 text-sm text-muted">{storageMessage}</p>}
          <Link href="/" className="tasklet-button tasklet-button-primary mt-3">See your board</Link>
        </section>}
      </main>
    </>
  );
}
