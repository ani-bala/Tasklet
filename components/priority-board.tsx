"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Task, TaskEdit } from "../lib/task-records";
import { editTask, emptyWorkspace, undoTaskChange, validateProposals } from "../lib/task-records";
import { useWorkspace } from "./workspace-provider";
import { localCalendarDate } from "../lib/update-input";
import { getDailySummary, isClosed, needsDecision, needsReview } from "../lib/daily-summary";
import { applyDemoSubmission, demoLeader, demoStrategyId, demoSubmissions } from "../lib/demo-submissions";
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

export function PriorityBoard({ date, initialAction }: { date: string; initialAction?: "workspace" | "demo" }) {
  const router = useRouter();
  const { workspace, started, loaded, storageMessage: workspaceMessage, saveWorkspace, startWorkspace } = useWorkspace();
  const [starting, setStarting] = useState(false);
  const [example, setExample] = useState({ tasks: sampleTasks, resolved: {} as Record<string, boolean> });
  const [confirmReset, setConfirmReset] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [preferences, setPreferences] = useState<WorkspacePreferences>();
  const [draft, setDraft] = useState<Partial<WorkspacePreferences>>({});
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [localTime, setLocalTime] = useState<Date>();
  const [storageMessage, setStorageMessage] = useState("");
  const [demoResolved, setDemoResolved] = useState<Record<string, boolean>>({});
  const [demo, setDemo] = useState<{ index: number; tasks: Task[] }>();
  const [reviewingDemo, setReviewingDemo] = useState(false);
  const [showDemoResult, setShowDemoResult] = useState(false);
  const [demoMessage, setDemoMessage] = useState("");
  const [taskEdit, setTaskEdit] = useState<TaskEdit>();
  const [taskMessage, setTaskMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const handledAction = useRef<typeof initialAction>(undefined);

  useEffect(() => {
    setLocalTime(new Date());
    const timer = window.setInterval(() => setLocalTime(new Date()), 60_000);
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
    return () => window.clearInterval(timer);
  }, []);

  const field = preferenceFields[step];

  function createWorkspace() {
    if (!loaded) return;
    if (started || preferences) {
      startWorkspace();
      router.push("/add-updates");
      return;
    }
    setDemo(undefined);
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
    if (initialAction === "demo") startDemo();
    else createWorkspace();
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
    setEditing(false);
    setStep(0);
    try {
      window.localStorage.setItem(preferenceKey, JSON.stringify(parsed.data));
      window.localStorage.removeItem("tasklet.preferred-name");
      setStorageMessage("");
    } catch {
      setStorageMessage("I’ll use these details for this visit. This browser couldn’t save them.");
    }
    if (starting) {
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
  const submission = demo ? demoSubmissions[demo.index] : undefined;
  const exerciseActive = Boolean(demo && !submission && !showDemoResult);
  const demoComplete = exerciseActive && tasks.some(({ id, priority }) => id === demoStrategyId && priority === "low");
  const visibleSources = demo ? demoSubmissions.slice(0, demo.index).map(({ source }) => source) : sampleView ? sampleSources : workspace.sources;

  function startDemo() {
    setStarting(false);
    setSelectedId(undefined);
    setDemoResolved({});
    setConfirmReset(false);
    setDemo({ index: 0, tasks: [] });
    setReviewingDemo(false);
    setShowDemoResult(false);
    setDemoMessage("");
  }

  function reviewDemo() {
    if (!submission) return;
    const result = validateProposals(submission.response, tasks, submission.note);
    setReviewingDemo(result.success);
    setDemoMessage(result.success ? "" : "This demo result couldn’t be validated.");
  }

  function confirmDemo() {
    if (!demo || !submission || !reviewingDemo) return;
    try {
      const nextTasks = applyDemoSubmission(tasks, submission);
      setDemo({ index: demo.index + 1, tasks: nextTasks });
      setReviewingDemo(false);
      setShowDemoResult(true);
      setDemoMessage("");
    } catch {
      setDemoMessage("The demo could not apply these changes. The board is intact.");
    }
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

  return (
    <div className="min-h-dvh">
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-8">
          <p className="text-xl font-semibold tracking-tight text-ink">Tasklet</p>
          <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-3">
            <p className="text-xs font-medium text-muted sm:text-sm">{demo ? "Demo workspace" : sampleView ? "Sample workspace" : "Your workspace"}</p>
            {started && !demo && <Link className="tasklet-button" href="/add-updates">Add updates</Link>}
            {demo ? <button type="button" className="tasklet-button" onClick={() => {
              setDemo(undefined); setReviewingDemo(false); setDemoMessage("");
              if (initialAction) router.replace("/");
            }}>Exit demo</button> : started && <button type="button" className="tasklet-button" onClick={startDemo}>Explore the demo</button>}
            <Link className="tasklet-button" href="/about">About</Link>
            {started && !demo && (
              <button type="button" onClick={() => { setDraft(preferences ?? {}); setStep(0); setEditing(true); }} className="tasklet-button">{preferences ? "Edit preferences" : "Set preferences"}</button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14">
        {sampleView ? (
          <section aria-labelledby="welcome-title" className="tasklet-surface rounded-panel bg-selected px-5 py-7 sm:px-9 sm:py-9">
            <h1 id="welcome-title" className="text-3xl font-semibold tracking-tight sm:text-[42px]">Know what matters. Know where you&apos;re needed.</h1>
            <p className="mt-2 text-lg font-medium text-ink">Your AI-powered leadership assistant.</p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">Turn meeting notes, sync calls and chats into one continuously updated priority board. Stay informed, make timely decisions and lead with greater clarity.</p>
            <div className="mt-5 flex flex-wrap gap-x-8 gap-y-4">
              <div className="min-w-0">
                <button type="button" className="tasklet-button tasklet-button-primary" onClick={startDemo}>Explore the demo</button>
                <p className="mt-1 text-sm text-muted">See how Tasklet works with a realistic three-day business scenario.</p>
              </div>
              <div className="min-w-0">
                <button type="button" className="tasklet-button bg-surface" disabled={!loaded || !localTime} onClick={createWorkspace}>Create your workspace</button>
                <p className="mt-1 text-sm text-muted">Build your own priority board using your conversations.</p>
              </div>
            </div>
          </section>
        ) : <section aria-labelledby="greeting-title" className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-medium text-muted">{localTime ? localDate.format(localTime) : "Today"}</p>
          <h1 id="greeting-title" className="mt-2 break-words text-[32px] leading-[1.12] font-semibold tracking-tight text-ink sm:text-[42px]">
            {demo ? "Guided demo" : `${greeting}${preferences ? `, ${preferences.name}` : ""}!`}
          </h1>
          {!demo && <div aria-live="polite" aria-atomic="true" className="mt-3 text-muted">
            <p className="text-base leading-relaxed sm:text-lg">{summary.headline}</p>
            {summary.detail && <p className="mt-1 text-sm leading-relaxed">{summary.detail}</p>}
          </div>}
          {!demo && preferences?.goal && (
            <p className="mt-3 text-sm leading-relaxed text-muted">
              <span className="min-w-0 break-words"><strong className="font-semibold text-ink">Business goal:</strong> {preferences.goal}</span>
            </p>
          )}
        </section>}

        {localTime && (starting || editing) && (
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
                ? <button type="button" onClick={() => setEditing(false)} className="tasklet-button">Cancel</button>
                : <button type="button" disabled={!draft.name?.trim()} onClick={() => savePreferences(draft)} className={`tasklet-button ${step === 0 ? "tasklet-button-primary" : ""}`}>Finish for now</button>}
            </div>
            {!editing && step > 0 && <div className="mt-1 flex gap-3 text-sm">
              <button type="button" onClick={() => setStep(step - 1)} className="tasklet-button px-2">Back</button>
              {step < preferenceFields.length - 1 && <button type="button" onClick={() => { setDraft({ ...draft, [field.key]: undefined }); setStep(step + 1); }} className="tasklet-button px-2">Skip this question</button>}
            </div>}
          </form>
        )}
        {storageMessage && <p role="status" className="mx-auto mt-2 max-w-2xl text-sm text-muted">{storageMessage}</p>}

        {demo && (
          <section aria-labelledby="demo-title" className="tasklet-surface mt-8 p-5 sm:p-6">
            <p className="text-sm text-muted">You’re Pay, the team leader. The conversations and suggestions are simulated with no connected services.</p>
            {demoMessage && <p role="status" className="mt-2 text-sm text-muted">{demoMessage}</p>}
            {showDemoResult ? (
              <div className="mt-3">
                <h2 id="demo-title" className="text-xl font-semibold">{demo.index === 1 ? "Step 1: Turn a conversation into tasks" : "Step 2: Keep your task board up to date"}</h2>
                <p role="status" className="mt-2 text-sm text-muted">{demo.index === 1
                  ? "Your tasks have been added to Business Priorities and Needs Input From You. Scroll down to see your updated board."
                  : "Your task board is now up to date. Scroll down to see John’s new task alongside your existing business priorities."}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="tasklet-button tasklet-button-primary" onClick={() => setShowDemoResult(false)}>Continue to Step {demo.index + 1}</button>
                  <a href="#tasks-title" className="tasklet-button">View updated board</a>
                </div>
              </div>
            ) : submission ? (
              <div className="mt-3">
                <h2 id="demo-title" className="text-xl font-semibold">{demo.index === 0 ? "Step 1: Turn a conversation into tasks" : "Step 2: Keep your task board up to date"}</h2>
                {!reviewingDemo && <p className="mt-2 text-sm text-muted">{demo.index === 0
                  ? "Imagine you have Slack connected to Tasklet. Below is a conversation from your team. Let’s see how Tasklet turns this conversation into actionable tasks."
                  : "Later, you have a quick sync with John about an urgent supplier issue. Below is your conversation. Let’s see how Tasklet adds this new action item to your existing task board."}</p>}
                <p className="mt-3 text-sm text-muted">{submission.source.label} · {shortDate.format(new Date(submission.source.date))}, {submission.source.date.slice(0, 4)}</p>
                <blockquote className="mt-2 whitespace-pre-wrap border-l-2 border-divider pl-3 text-sm leading-relaxed">{submission.note}</blockquote>
                {reviewingDemo ? (
                  <div className="mt-4 rounded-control bg-canvas p-4">
                    <h3 className="font-semibold">Review proposed changes</h3>
                    <p className="mt-2 text-sm text-muted">{demo.index === 0
                      ? "These are the changes Tasklet identified from your conversation. Review them and click Confirm Changes to update your task board."
                      : "Tasklet has identified a new action item from your quick sync. Click Confirm Changes to update your task board."}</p>
                    <ul className="mt-3 grid gap-3">
                      {submission.response.proposals.map((change, index) => {
                        const existing = change.kind === "update" ? tasks.find(({ id }) => id === change.taskId) : undefined;
                        const dueDate = change.dueDate ?? existing?.dueDate;
                        const status = change.status ?? existing?.status ?? "open";
                        const priority = change.priority ?? existing?.priority;
                        const formatPriority = (value?: Task["priority"]) => value
                          ? value.charAt(0).toUpperCase() + value.slice(1) : "Unassessed";
                        return <li key={index} className="min-w-0 rounded-control bg-surface p-3 text-sm">
                          <p className="font-medium">{change.kind === "update" ? "Update" : "Create"} · {existing?.title ?? change.title}</p>
                          <p className="mt-1 text-muted">{change.owner ?? existing?.owner ?? "Unassigned"} · {status === "open" ? "Open" : statusLabels[status]}{dueDate && ` · Due ${shortDate.format(new Date(dueDate))}`}</p>
                          <p className="mt-1 text-muted">Priority: {existing && change.priority ? `${formatPriority(existing.priority)} → ` : ""}{formatPriority(priority)}</p>
                        </li>;
                      })}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className="tasklet-button tasklet-button-primary" onClick={confirmDemo}>Confirm changes</button>
                      <button type="button" className="tasklet-button" onClick={() => { setReviewingDemo(false); setDemoMessage("Changes dismissed. The board is unchanged."); }}>Dismiss changes</button>
                    </div>
                  </div>
                ) : <div className="mt-3">
                  <p className="text-sm text-muted">{demo.index === 0
                    ? "Click Review Demo Submission to see the tasks and changes Tasklet proposes."
                    : "Click Review Demo Submission to see what Tasklet proposes."}</p>
                  <button type="button" className="tasklet-button tasklet-button-primary mt-2" onClick={reviewDemo}>Review demo submission</button>
                </div>}
              </div>
            ) : (
              <div className="mt-3">
                <h2 id="demo-title" className="text-xl font-semibold">Step 3: Adjust your priorities</h2>
                {demoComplete ? <>
                  <p role="status" className="mt-2 text-sm text-muted">Your priority has been updated. Notice how the task has moved from High Priority to Low Priority.</p>
                  <p className="mt-2 text-sm">You’ve just seen how Tasklet turns conversations into tasks, keeps your task board up to date, and helps you manage changing business priorities — all in one place.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="tasklet-button tasklet-button-primary" disabled={!loaded} onClick={createWorkspace}>Create your workspace</button>
                    <button type="button" className="tasklet-button" onClick={startDemo}>Replay demo</button>
                  </div>
                </> : <>
                  <p className="mt-2 text-sm text-muted">Business priorities can change throughout the day. Let’s say finalizing the holiday marketing campaign strategy is no longer a high priority. You can update it directly on your task board.</p>
                  <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                    <li>Find “Finalize holiday marketing campaign strategy” under High priority.</li>
                    <li>Select <strong>Edit</strong> on the right side of the task.</li>
                    <li>Change the priority from High to Low.</li>
                    <li>Select <strong>Save task changes</strong>.</li>
                  </ol>
                  <a href="#tasks-title" className="tasklet-button tasklet-button-primary mt-3">Go to Business Priorities</a>
                </>}
              </div>
            )}
          </section>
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
                      <span className="mt-0.5 block break-words text-sm leading-relaxed text-muted">{task.needsInputReason ?? task.reviewReason}{demo && task.dueDate && ` · Due ${shortDate.format(new Date(task.dueDate))}`}</span>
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
          {started && !demo && !tasks.length && <Link href="/add-updates" className="tasklet-button tasklet-button-primary mt-3">Add a conversation</Link>}
          <div className="mt-4 grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
            {priorityGroups.map(({ key, label, accent, panel }) => {
              const group = ranked.filter((task) => task.priority === key);
              return (
                <section key={label} aria-label={label} className={`tasklet-surface ring-1 ring-inset ${panel}`}>
                  <h3 className="flex items-center gap-2.5 px-5 pt-5 pb-3 text-base font-semibold text-ink">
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
                <p className="mt-1 text-sm leading-relaxed text-muted">{selected.needsInputReason}</p>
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
