"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Task, TaskEdit } from "../lib/task-records";
import { editTask, emptyWorkspace, undoTaskChange } from "../lib/task-records";
import { useWorkspace } from "./workspace-provider";
import { localCalendarDate } from "../lib/update-input";
import { getDailySummary, isClosed, needsDecision, needsReview } from "../lib/daily-summary";
import { applyDemoSubmissions, demoLeader, demoStrategyId, demoSubmissions } from "../lib/demo-submissions";
import { preferenceFields, preferencesSchema } from "../lib/workspace-preferences";
import type { WorkspacePreferences } from "../lib/workspace-preferences";
import { sampleSources, sampleTasks } from "../lib/sample-board";

import { statusLabels, taskIndicators } from "../lib/task-indicators";

const priorityGroups = [
  { key: "high", label: "High priority", accent: "bg-priority-high", panel: "bg-priority-high-panel ring-priority-high/30" },
  { key: "medium", label: "Medium priority", accent: "bg-priority-medium", panel: "bg-priority-medium-panel ring-priority-medium/30" },
  { key: "low", label: "Low priority", accent: "bg-priority-low", panel: "bg-priority-low-panel ring-priority-low/30" },
  { key: undefined, label: "Unassessed", accent: "bg-control", panel: "bg-priority-unassessed-panel ring-control/60" },
] as const;
const preferenceKey = "tasklet.workspace-preferences";
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const localDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

function timeGreeting(date: Date) {
  const hour = date.getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function PriorityBoard({ date, initialAction, view = "workspace" }: {
  date: string;
  initialAction?: "workspace";
  view?: "workspace" | "demo" | "preferences";
}) {
  const router = useRouter();
  const { workspace, started, loaded, storageMessage: workspaceMessage, saveWorkspace, startWorkspace, visitPreferences, setVisitPreferences } = useWorkspace();
  const [starting, setStarting] = useState(false);
  const [example, setExample] = useState({ tasks: sampleTasks, resolved: {} as Record<string, boolean> });
  const [confirmReset, setConfirmReset] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [preferences, setPreferences] = useState<WorkspacePreferences>();
  const [draft, setDraft] = useState<Partial<WorkspacePreferences>>({});
  const [step, setStep] = useState(0);
  const editing = view === "preferences";
  const [localTime, setLocalTime] = useState<Date>();
  const [storageMessage, setStorageMessage] = useState("");
  const [demoResolved, setDemoResolved] = useState<Record<string, boolean>>({});
  const [demo, setDemo] = useState<{ confirmed: boolean; tasks: Task[] } | undefined>(() => view === "demo" ? { confirmed: false, tasks: [] } : undefined);
  const highPriorityHeading = useRef<HTMLHeadingElement>(null);
  const [demoMessage, setDemoMessage] = useState("");
  const [taskEdit, setTaskEdit] = useState<TaskEdit>();
  const [taskMessage, setTaskMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const handledAction = useRef<typeof initialAction>(undefined);

  useEffect(() => {
    setLocalTime(new Date());
    const timer = window.setInterval(() => setLocalTime(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (visitPreferences) {
      setPreferences(visitPreferences);
      setDraft(visitPreferences);
      setStorageMessage("I’ll use these details for this visit. This browser couldn’t save them.");
      return;
    }
    try {
      const saved = window.localStorage.getItem(preferenceKey);
      const parsed = preferencesSchema.safeParse(saved ? JSON.parse(saved) : undefined);
      if (parsed.success) {
        setPreferences(parsed.data);
        setDraft(parsed.data);
      } else {
        const previousName = window.localStorage.getItem("tasklet.preferred-name");
        if (previousName?.trim()) setDraft({ name: previousName.trim().slice(0, 40) });
      }
    } catch {
      setStorageMessage("I couldn’t load saved preferences. You can still set them for this visit.");
    }
  }, [visitPreferences]);

  const field = preferenceFields[step];

  function createWorkspace() {
    if (!loaded) return;
    if (started || preferences) {
      startWorkspace();
      router.push("/add-updates");
      return;
    }
    if (view === "demo") {
      router.push("/?start=workspace");
      return;
    }
    setStarting(true);
    setStep(0);
  }

  useEffect(() => {
    if (!initialAction) {
      handledAction.current = undefined;
      return;
    }
    if (!localTime || !loaded || handledAction.current === initialAction) return;
    handledAction.current = initialAction;
    createWorkspace();
  }, [initialAction, loaded, localTime, preferences, started]);

  function savePreferences(values: Partial<WorkspacePreferences>) {
    const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => value?.trim()));
    const parsed = preferencesSchema.safeParse(filled);
    if (!parsed.success) {
      setStep(0);
      return;
    }
    setPreferences(parsed.data);
    setDraft(parsed.data);
    setStep(0);
    try {
      window.localStorage.setItem(preferenceKey, JSON.stringify(parsed.data));
      window.localStorage.removeItem("tasklet.preferred-name");
      setVisitPreferences(undefined);
      setStorageMessage("");
    } catch {
      setVisitPreferences(parsed.data);
      setStorageMessage("I’ll use these details for this visit. This browser couldn’t save them.");
    }
    if (editing) {
      router.push("/");
    } else if (starting) {
      startWorkspace();
      router.push("/add-updates");
    }
  }

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing || step === preferenceFields.length - 1) savePreferences(draft);
    else setStep(step + 1);
  }

  const sampleView = !demo && !started;
  const tasks = demo?.tasks ?? (sampleView ? example.tasks : workspace.tasks);
  const resolved = demo ? demoResolved : sampleView ? example.resolved : workspace.resolved;
  const ranked = tasks.toSorted((a, b) =>
    Number(isClosed(a)) - Number(isClosed(b)) ||
    (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
  );
  const today = localTime ? localCalendarDate(localTime) : date;
  const decisions = ranked.filter((task) => needsDecision(task, resolved) || needsReview(task));
  const leaderQuestions = demo ? [] : (workspace.pendingClarifications ?? []).filter((item) => item.leaderDecision);
  const summary = getDailySummary(tasks, today, resolved, leaderQuestions.length);
  const greeting = localTime ? timeGreeting(localTime) : "Hello";
  const selected = tasks.find((task) => task.id === selectedId);
  const selectedIndicators = selected && taskIndicators(selected, today, demo ? demoLeader : preferences, resolved[selected.id]);
  const exerciseActive = Boolean(demo?.confirmed);
  const demoComplete = exerciseActive && tasks.some(({ id, priority }) => id === demoStrategyId && priority === "low");
  const visibleSources = demo
    ? (demo.confirmed ? demoSubmissions.map(({ source }) => source) : [])
    : sampleView ? sampleSources : workspace.sources;

  function startDemo() {
    setStarting(false);
    setSelectedId(undefined);
    setDemoResolved({});
    setConfirmReset(false);
    setDemo({ confirmed: false, tasks: [] });
    setDemoMessage("");
  }

  function confirmDemo() {
    if (!demo || demo.confirmed) return;
    try {
      const nextTasks = applyDemoSubmissions(demo.tasks);
      setDemo({ confirmed: true, tasks: nextTasks });
      setDemoMessage("Your task board is updated.");
    } catch {
      setDemoMessage("The demo couldn’t apply these changes. Your board is unchanged.");
    }
  }

  function goToHighPriority() {
    highPriorityHeading.current?.focus({ preventScroll: true });
    highPriorityHeading.current?.scrollIntoView({ block: "start" });
  }

  function taskEditFields(task: Task): TaskEdit {
    const { title, owner, dueDate, priority, status, project } = task;
    return { title, owner, dueDate, priority, status, project };
  }

  function openTask(task: Task, button: HTMLButtonElement, editImmediately = false) {
    opener.current = button;
    setSelectedId(task.id);
    setTaskEdit(editImmediately ? taskEditFields(task) : undefined);
    setTaskMessage("");
    dialog.current?.showModal();
  }

  function replaceTask(next: Task) {
    if (demo) {
      setDemo((workspace) => workspace && {
        ...workspace, tasks: workspace.tasks.map((task) => task.id === next.id ? next : task),
      });
    } else if (sampleView) {
      setExample((current) => ({ ...current, tasks: current.tasks.map((task) => task.id === next.id ? next : task) }));
    } else {
      saveWorkspace({ ...workspace, tasks: workspace.tasks.map((task) => task.id === next.id ? next : task) });
    }
  }

  function saveTaskEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !taskEdit) return;
    try {
      const next = editTask(selected, {
        title: taskEdit.title,
        project: taskEdit.project?.trim() || undefined,
        owner: taskEdit.owner?.trim() || undefined,
        dueDate: taskEdit.dueDate || undefined,
        priority: taskEdit.priority,
        status: taskEdit.status,
      });
      replaceTask(next);
      setTaskEdit(undefined);
      setTaskMessage(exerciseActive && selected.id === demoStrategyId && selected.priority !== "low" && next.priority === "low"
        ? "Your priority has been updated. Notice how the task has moved from High Priority to Low Priority."
        : "Task changes saved.");
    } catch {
      setTaskMessage("Check the task details before saving.");
    }
  }

  const preferenceForm = (
    <form onSubmit={advance} className="tasklet-surface mx-auto mt-8 max-w-2xl p-5 sm:p-6">
      {editing ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="preference-field" className="font-semibold text-ink">Edit details</label>
          <select id="preference-field" value={step} onChange={(event) => setStep(Number(event.currentTarget.value))} className="tasklet-field max-w-full">
            {["Name", "Role", "Teams", "Current focus", "Decisions", "Business goal"].map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </div>
      ) : <p className="mb-2 text-sm font-semibold text-ink">Start with your name. Everything else is optional.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <label htmlFor="preference-answer" className="block text-sm font-semibold text-ink">
            {field.label}{step > 0 && <span className="ml-2 font-normal text-muted">(optional)</span>}
          </label>
          <input key={field.key} id="preference-answer" autoComplete={field.key === "name" ? "given-name" : "off"} autoFocus required={step === 0} maxLength={field.maxLength} value={draft[field.key] ?? ""} onChange={(event) => setDraft({ ...draft, [field.key]: event.currentTarget.value })} className="tasklet-field mt-2 w-full" placeholder={field.placeholder} />
        </div>
        <button type="submit" disabled={step === 0 && !draft.name?.trim()} className={`tasklet-button px-5 ${editing || step > 0 ? "tasklet-button-primary" : ""}`}>
          {editing ? "Save changes" : step === preferenceFields.length - 1 ? "Finish setup" : step === 0 ? "Add optional details" : "Continue"}
        </button>
        {editing
          ? <Link href="/" className="tasklet-button">Cancel</Link>
          : <button type="button" disabled={!draft.name?.trim()} onClick={() => savePreferences(draft)} className={`tasklet-button ${step === 0 ? "tasklet-button-primary" : ""}`}>Finish for now</button>}
      </div>
      {!editing && step > 0 && <div className="mt-1 flex gap-3 text-sm">
        <button type="button" onClick={() => setStep(step - 1)} className="tasklet-button px-2">Back</button>
        {step < preferenceFields.length - 1 && <button type="button" onClick={() => { setDraft({ ...draft, [field.key]: undefined }); setStep(step + 1); }} className="tasklet-button px-2">Skip this question</button>}
      </div>}
    </form>
  );

  if (editing) {
    return (
      <main className="mx-auto max-w-6xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight">Edit preferences</h1>
        {localTime && preferenceForm}
        {storageMessage && <p role="status" className="mx-auto mt-2 max-w-2xl text-sm text-muted">{storageMessage}</p>}
      </main>
    );
  }

  return (
    <div className="min-h-dvh">
      <main className="mx-auto max-w-6xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14">
        {sampleView ? (
          <section aria-labelledby="welcome-title" className="tasklet-surface rounded-panel bg-selected px-5 py-7 sm:px-9 sm:py-9">
            <h1 id="welcome-title" className="text-3xl font-semibold tracking-tight sm:text-[42px]">Know what matters. Know where you&apos;re needed.</h1>
            <p className="mt-2 text-lg font-medium text-ink">Your AI-powered leadership assistant.</p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">Turn meeting notes, sync calls and chats into one continuously updated priority board. Stay informed, make timely decisions and lead with greater clarity.</p>
            <div className="mt-5 flex flex-wrap gap-x-8 gap-y-4">
              <div className="min-w-0">
                <Link className="tasklet-button tasklet-button-primary" href="/demo">Explore the demo</Link>
                <p className="mt-1 text-sm text-muted">See how Tasklet works with a realistic three-day business scenario.</p>
              </div>
              <div className="min-w-0">
                <button type="button" className="tasklet-button bg-surface" disabled={!loaded || !localTime} onClick={createWorkspace}>Create your workspace</button>
                <p className="mt-1 text-sm text-muted">Build your own priority board using your conversations.</p>
              </div>
            </div>
          </section>
        ) : demo ? null : <section aria-labelledby="greeting-title" className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-medium text-muted">{localTime ? localDate.format(localTime) : "Today"}</p>
          <h1 id="greeting-title" className="mt-2 break-words text-[32px] leading-[1.12] font-semibold tracking-tight text-ink sm:text-[42px]">
            {`${greeting}${preferences ? `, ${preferences.name}` : ""}!`}
          </h1>
          <div aria-live="polite" aria-atomic="true" className="mt-3 text-muted">
            <p className="text-base leading-relaxed sm:text-lg">{summary.headline}</p>
            {summary.detail && <p className="mt-1 text-sm leading-relaxed">{summary.detail}</p>}
          </div>
          {preferences?.goal && (
            <p className="mt-3 text-sm leading-relaxed text-muted">
              <span className="min-w-0 break-words"><strong className="font-semibold text-ink">Business goal:</strong> {preferences.goal}</span>
            </p>
          )}
        </section>}

        {localTime && starting && preferenceForm}
        {storageMessage && <p role="status" className="mx-auto mt-2 max-w-2xl text-sm text-muted">{storageMessage}</p>}

        {demo && (
          <>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">You’re Pay, a team leader.</h1>
            <section aria-labelledby="demo-conversations" className="tasklet-surface mt-5 p-5 sm:p-6">
              <h2 id="demo-conversations" className="text-xl font-semibold">Turn conversations into tasks</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">Imagine Tasklet is connected to your communication tools and can turn meeting notes, transcripts, and chat conversations into actionable tasks.</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">For the purpose of the demo, paste conversations into Add updates.</p>
              {demoSubmissions.map(({ source, note }, index) => (
                <div key={source.id} className="mt-5">
                  <h3 className="text-base font-semibold">{index === 0 ? "Source 1: Slack" : "Source 2: Quick Sync"}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{index === 0
                    ? "Below is a Slack conversation with your team. In your own workspace, you would paste this conversation into Add updates and provide any additional details, if available."
                    : "You also had a quick sync with John. Below is your conversation, which you would similarly add to Add updates."}</p>
                  <p className="mt-2 text-sm text-muted">{shortDate.format(new Date(source.date))}, {source.date.slice(0, 4)}</p>
                  <blockquote className="mt-2 whitespace-pre-wrap border-l-2 border-divider pl-3 text-sm leading-relaxed">{note}</blockquote>
                </div>
              ))}
              <div className="mt-5 rounded-control bg-canvas p-4">
                <h3 className="font-semibold">Proposed changes</h3>
                <p className="mt-2 text-sm text-muted">Once you provide these conversations, Tasklet identifies the tasks and proposed changes.</p>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {demoSubmissions.flatMap(({ source, response }) => response.proposals.map((change, index) => (
                    <li key={`${source.id}-${index}`} className="min-w-0 rounded-control bg-surface p-3 text-sm">
                      <p className="font-medium">{change.title}</p>
                      <p className="mt-1 text-muted">{change.owner} · {statusLabels[change.status ?? "open"]}{change.dueDate && ` · Due ${shortDate.format(new Date(change.dueDate))}`}</p>
                      <p className="mt-1 text-muted">Priority: <span className="capitalize">{change.priority ?? "Unassessed"}</span>{change.needsInputReason && ` · ${change.needsInputReason}`}</p>
                    </li>
                  )))}
                </ul>
                <button type="button" className="tasklet-button tasklet-button-primary mt-3" disabled={!localTime || demo.confirmed} onClick={confirmDemo}>Confirm</button>
                <p className="mt-2 text-sm text-muted">Once you confirm, Tasklet will automatically create these tasks and it will reflect on your Business Priorities and Needs Input from you section in your workspace.</p>
                {demoMessage && <p role="status" className="mt-2 text-sm font-medium text-ink">{demoMessage}</p>}
              </div>
            </section>
            <section aria-labelledby="demo-priorities" className="tasklet-surface mt-5 p-5 sm:p-6">
              <h2 id="demo-priorities" className="text-xl font-semibold">Manage changing business priorities</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">Business priorities can change throughout the day. Let’s say finalizing the holiday marketing campaign strategy is no longer a high priority. You can update it directly on your task board.</p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                <li>Find “Finalize holiday marketing campaign strategy” under High Priority.</li>
                <li>Click <strong>Edit</strong> on the right side of the task.</li>
                <li>Change the priority from High to Low.</li>
                <li>Click <strong>Save task changes</strong>.</li>
              </ol>
              <p className="mt-3 text-sm text-muted">Once you save the change, the task will automatically move from High Priority to Low Priority.</p>
              <button type="button" className="tasklet-button tasklet-button-primary mt-3" disabled={!demo.confirmed} onClick={goToHighPriority}>Go to Business Priorities</button>
              {demoComplete && (
                <>
                  <p role="status" className="mt-3 text-sm text-muted">The strategy moved from High Priority to Low Priority.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="tasklet-button" disabled={!loaded} onClick={createWorkspace}>Create your workspace</button>
                    <button type="button" className="tasklet-button" onClick={startDemo}>Replay demo</button>
                  </div>
                </>
              )}
            </section>
          </>
        )}

        <aside aria-labelledby="input-title" className="tasklet-surface mt-10 px-5 py-5 sm:px-6">
          <h2 id="input-title" tabIndex={-1} className="text-xl font-semibold tracking-tight text-ink">
            {demo ? "Needs Input From You" : "Needs Your Input"}
          </h2>
          <p className="mt-1 text-sm text-muted">{sampleView || demo ? "Example decisions, approvals and feedback that need a leader." : "Decisions, approvals and feedback your team needs from you."}</p>
          {decisions.length === 0 && leaderQuestions.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No decisions waiting.</p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 sm:gap-4">
              {decisions.map((task) => (
                <li key={task.id} className="min-w-0">
                  <button type="button" onClick={(event) => openTask(task, event.currentTarget)} className="tasklet-row flex min-h-11 w-full items-center justify-between gap-3 bg-canvas px-4 py-3 text-left hover:bg-selected">
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-semibold text-ink">{task.title}</span>
                      <span className="mt-0.5 block break-words text-sm leading-relaxed text-muted">{task.needsInputReason ?? task.reviewReason}{task.reviewDueDate && task.needsInputReason && ` · Review due ${shortDate.format(new Date(task.reviewDueDate))}`}{demo && task.dueDate && ` · Due ${shortDate.format(new Date(task.dueDate))}`}</span>
                      {needsReview(task) && <span className="mt-1 block text-sm font-medium text-task-review">Review Recommended</span>}
                    </span>
                    <span aria-hidden="true" className="tasklet-chevron" />
                  </button>
                </li>
              ))}
              {leaderQuestions.map((item) => (
                <li key={item.id} className="min-w-0">
                  <Link href="/add-updates#saved-questions" className="tasklet-row flex min-h-11 items-center justify-between gap-3 bg-canvas px-4 py-3 text-sm hover:bg-selected">
                    <span className="min-w-0 break-words">
                      <span className="block font-semibold text-ink">{item.question}</span>
                      <span className="mt-0.5 block text-muted">Your decision · {item.source.meetingName ?? item.source.label}</span>
                    </span>
                    <span aria-hidden="true" className="tasklet-chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section aria-labelledby="tasks-title" className="mt-9">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h2 id="tasks-title" className="text-2xl font-semibold tracking-tight text-ink">Business Priorities</h2>
            {!demo && started && loaded && (tasks.length > 0 || visibleSources.length > 0 || workspace.pendingClarifications?.length) ? <button type="button" className="tasklet-button" onClick={() => setConfirmReset(true)}>Reset workspace</button> : null}
          </div>
          {workspaceMessage && <p role="status" className="mt-2 text-sm text-muted">{workspaceMessage}</p>}
          {!demo && confirmReset && (
            <div className="tasklet-surface mt-3 p-4">
              <p className="text-sm">Clear this browser’s tasks, source evidence, saved questions, and task changes? Your preferences will stay saved.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="tasklet-button tasklet-button-primary" onClick={() => { saveWorkspace(emptyWorkspace); setConfirmReset(false); }}>Clear workspace</button>
                <button type="button" className="tasklet-button" onClick={() => setConfirmReset(false)}>Keep workspace</button>
              </div>
            </div>
          )}
          <p className="mt-1 text-sm text-muted">Work across your teams, grouped by what matters to the business. Open a task to see its details and sources.</p>
          {started && !demo && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link href="/add-updates" className="tasklet-button tasklet-button-primary">Add updates</Link>
              <Link href="/demo" className="tasklet-button">Explore the demo</Link>
              <Link href="/preferences" className="tasklet-button">Edit preferences</Link>
            </div>
          )}
          <div className="mt-4 grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
            {priorityGroups.map(({ key, label, accent, panel }) => {
              const group = ranked.filter((task) => task.priority === key);
              return (
                <section key={label} aria-label={label} className={`tasklet-surface ring-1 ring-inset ${panel}`}>
                  <h3 ref={demo && key === "high" ? highPriorityHeading : undefined} tabIndex={demo && key === "high" ? -1 : undefined}
                    className="flex scroll-mt-4 items-center gap-2.5 px-5 pt-5 pb-3 text-base font-semibold text-ink">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${accent}`} />{label}
                  </h3>
                  {!key && <p className="px-5 pb-3 text-sm text-muted">Priority not yet determined.</p>}
                  {group.length === 0 ? <p className="px-4 pt-2 pb-4 text-sm text-muted">No tasks here.</p> : (
                    <ul className="divide-y divide-divider px-2 pb-2">
                      {group.map((task) => {
                        const indicators = taskIndicators(task, today, demo ? demoLeader : preferences, resolved[task.id]);
                        return (
                        <li key={task.id} className="tasklet-row flex min-w-0 items-start bg-surface py-2">
                          <label className={`tasklet-check ${task.status === "cancelled" ? "cursor-default" : "cursor-pointer"}`}>
                            <input type="checkbox" checked={task.status === "completed"} disabled={task.status === "cancelled"}
                              aria-label={`${task.status === "completed" ? "Reopen" : "Complete"} ${task.title}${task.project ? ` · ${task.project}` : ""}`}
                              onChange={(event) => {
                                const status = event.currentTarget.checked ? "completed" : task.latestChange?.before.status;
                                replaceTask(editTask(task, { title: task.title, status: status && status !== "completed" && status !== "cancelled" ? status : event.currentTarget.checked ? "completed" : "open" }));
                              }} />
                          </label>
                          <button type="button" aria-label={`Open task details: ${task.title}${task.project ? ` · ${task.project}` : ""}`} onClick={(event) => openTask(task, event.currentTarget)} className="min-h-11 min-w-0 flex-1 rounded-control py-2 pr-2 text-left">
                            <span className="flex min-w-0 items-start justify-between gap-2">
                              <span className={`min-w-0 break-words font-semibold leading-snug ${task.status === "completed" ? "text-muted line-through" : "text-ink"}`}>{task.title}</span>
                              <span aria-hidden="true" className="tasklet-chevron" />
                            </span>
                            <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-sm">
                              {task.project && <span className="break-words font-medium text-ink">{task.project}</span>}
                              <span className="break-words text-muted">{task.owner ?? "Unassigned"}</span>
                            </span>
                            <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-sm text-muted">
                              {task.dueDate && <span className={indicators.deadline.tone}>{indicators.deadline.label}</span>}
                              {[indicators.status, ...indicators.flags].map(({ label, tone }) => <span key={label} className={tone}>{label}</span>)}
                            </span>
                          </button>
                          {exerciseActive && !demoComplete && task.id === demoStrategyId && (
                            <button type="button" aria-label={`Edit ${task.title}`} className="tasklet-button tasklet-button-primary mr-2 self-center"
                              onClick={(event) => openTask(task, event.currentTarget, true)}>Edit</button>
                          )}
                        </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </section>
      </main>

      <dialog ref={dialog} aria-labelledby="drawer-title" onClose={() => { if (opener.current?.isConnected) opener.current.focus(); else document.getElementById("input-title")?.focus(); }} className="task-drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-lg overflow-y-auto bg-surface p-0 text-ink">
        {selected && selectedIndicators && (
          <div className="px-6 py-6 sm:px-8">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm font-semibold text-muted">{selected.project ?? "Task details"}</p>
              <button type="button" autoFocus onClick={() => dialog.current?.close()} className="tasklet-button">Close</button>
            </div>
            <h2 id="drawer-title" className="mt-4 break-words text-3xl font-semibold tracking-tight">{selected.title}</h2>
            {(
              <div className="mt-3">
                {taskMessage && <p role="status" className="mb-2 text-sm text-muted">{taskMessage}</p>}
                {taskEdit ? (
                  <form onSubmit={saveTaskEdit} className="grid gap-3 rounded-control bg-canvas p-4">
                    <label className="grid gap-1 text-sm font-medium">Title
                      <input className="tasklet-field w-full" required autoFocus value={taskEdit.title} onChange={(event) => setTaskEdit({ ...taskEdit, title: event.currentTarget.value })} />
                    </label>
                    <label className="grid gap-1 text-sm font-medium">Owner
                      <input className="tasklet-field w-full" value={taskEdit.owner ?? ""} onChange={(event) => setTaskEdit({ ...taskEdit, owner: event.currentTarget.value })} />
                    </label>
                    <label className="grid gap-1 text-sm font-medium">Deadline
                      <input type="date" className="tasklet-field w-full" value={taskEdit.dueDate ?? ""} onChange={(event) => setTaskEdit({ ...taskEdit, dueDate: event.currentTarget.value })} />
                    </label>
                    <label className="grid gap-1 text-sm font-medium">Priority
                      <select className="tasklet-field w-full" value={taskEdit.priority ?? ""} onChange={(event) => setTaskEdit({ ...taskEdit, priority: (event.currentTarget.value || undefined) as TaskEdit["priority"] })}>
                        <option value="">Unassessed</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-medium">Status
                      <select className="tasklet-field w-full" value={taskEdit.status ?? selected.status} onChange={(event) => setTaskEdit({ ...taskEdit, status: event.currentTarget.value as TaskEdit["status"] })}>
                        {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-medium">Project
                      <input className="tasklet-field w-full" value={taskEdit.project ?? ""} onChange={(event) => setTaskEdit({ ...taskEdit, project: event.currentTarget.value })} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button className="tasklet-button tasklet-button-primary" type="submit">Save task changes</button>
                      <button className="tasklet-button" type="button" onClick={() => setTaskEdit(undefined)}>Cancel edit</button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button className="tasklet-button" type="button" onClick={() => { setTaskEdit(taskEditFields(selected)); setTaskMessage(""); }}>
                      {selected.needsInputFor === "owner" ? "Assign owner" : "Edit task"}
                    </button>
                    {selected.latestChange && <button className="tasklet-button" type="button" onClick={() => { replaceTask(undoTaskChange(selected)); setTaskMessage("Previous task values restored."); }}>Undo last change</button>}
                  </div>
                )}
              </div>
            )}
            <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 rounded-2xl bg-canvas p-5 text-sm">
              {[
                { label: "Owner", value: selected.owner ?? "Unassigned" },
                ...(selected.decisionMaker ? [{ label: "Decision-maker", value: selected.decisionMaker }] : []),
                { label: "Deadline", value: selectedIndicators.deadline.label, tone: selectedIndicators.deadline.tone },
                { label: "Status", value: selectedIndicators.status.label, tone: selectedIndicators.status.tone },
                { label: "Priority", value: selected.priority ? selected.priority[0].toUpperCase() + selected.priority.slice(1) : "Unassessed" },
              ].map(({ label, value, tone }) => (
                <div key={label}><dt className="text-muted">{label}</dt><dd className={`mt-1 break-words font-semibold ${tone ?? ""}`}>{value}</dd></div>
              ))}
            </dl>
            {selectedIndicators.flags.length > 0 && <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-sm">
              {selectedIndicators.flags.map(({ label, tone }) => <span className={tone} key={label}>{label}</span>)}
            </div>}
            {(!selected.owner || !selected.dueDate || selected.needsClarification) && (
              <section className="mt-6">
                <h3 className="font-semibold">Gaps to resolve</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                  {!selected.owner && <li>Missing owner</li>}
                  {!selected.dueDate && <li>Missing deadline</li>}
                  {selected.needsClarification && <li>Next action needs clarification</li>}
                </ul>
              </section>
            )}
            {selected.needsInputReason && (
              <section className="mt-7">
                <h3 className="font-semibold">{resolved[selected.id] ? "Input resolved" : demo ? "Needs Input From You" : "Needs Your Input"}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{selected.needsInputReason}{selected.reviewDueDate && ` · Review due ${shortDate.format(new Date(selected.reviewDueDate))}`}</p>
                {selected.needsInputFor !== "owner" && <button type="button" onClick={() => {
                  const next = { ...resolved, [selected.id]: !resolved[selected.id] };
                  if (demo) setDemoResolved(next);
                  else if (sampleView) setExample((current) => ({ ...current, resolved: next }));
                  else saveWorkspace({ ...workspace, resolved: next });
                }} className="tasklet-button mt-2 bg-canvas">
                  {resolved[selected.id] ? "Restore request" : "Mark input resolved"}
                </button>}
              </section>
            )}
            {selected.statedTimeline && <p className="mt-4 text-sm text-muted"><strong>Stated timing:</strong> {selected.statedTimeline}</p>}
            {needsReview(selected) && (
              <section className="mt-7">
                <h3 className="font-semibold text-task-review">Review Recommended</h3>
                <p className="mt-1 text-sm text-muted">{selected.reviewReason}</p>
              </section>
            )}
            {(selected.priorityOverridden || selected.priorityReason) && (
              <section className="mt-7"><h3 className="font-semibold">Why it matters</h3><p className="mt-1 text-sm leading-relaxed text-muted">{selected.priorityOverridden ? "Priority set manually." : selected.priorityReason}</p></section>
            )}
            {selected.evidence.length > 0 && (
              <section className="mt-7">
                <h3 className="font-semibold">Source evidence</h3>
                {selected.evidence.map((entry) => {
                  const source = visibleSources.find((item) => item.id === entry.sourceId);
                  return (
                    <figure key={JSON.stringify([entry.sourceId, entry.quote])} className="mt-3 border-l-2 border-divider pl-4">
                      <blockquote className="break-words text-sm leading-relaxed text-ink">“{entry.quote}”</blockquote>
                      {source && <figcaption className="mt-2 text-xs font-medium text-muted">{source.meetingName ?? source.label} · {shortDate.format(new Date(source.date))}</figcaption>}
                    </figure>
                  );
                })}
              </section>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
