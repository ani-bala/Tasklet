"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { localCalendarDate, sourceTypes, updateInputSchema } from "../lib/update-input";
import type { UpdateInput } from "../lib/update-input";

const contextFields = [
  { key: "team", label: "Team", placeholder: "e.g. Operations" },
  { key: "project", label: "Project or initiative", placeholder: "e.g. Supplier review" },
] as const;

export function AddUpdateForm() {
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
          <p className="text-sm leading-relaxed text-muted">Use sample or redacted notes. The text stays on this page for now. When live processing is enabled, submitted notes will be sent to the AI provider.</p>
          {error && <p role="alert" className="text-sm font-medium text-alert">{error}</p>}
          <button type="submit" className="tasklet-button tasklet-button-primary">Review update</button>
        </form>

        {review && (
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
            <p className="mt-4 text-sm text-muted">Live processing is coming next. Your board is unchanged, and this draft is cleared when you leave the page.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="tasklet-button tasklet-button-primary" onClick={() => setReview(undefined)}>Edit update</button>
              <Link href="/" className="tasklet-button">Back to board</Link>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
