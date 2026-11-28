import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "About Tasklet" };

export default function About() {
  return (
    <>
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-8">
          <Link href="/" className="text-xl font-semibold tracking-tight text-ink">Tasklet</Link>
          <Link href="/" className="tasklet-button">Back to board</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[42px]">About Tasklet</h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">Tasklet is an AI-powered leadership assistant that turns scattered conversations into a continuously updated priority board.</p>
        <p className="mt-2 leading-relaxed text-muted">See what matters to the business, where your intervention is needed, and what you can confidently leave to your team.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/?start=workspace" className="tasklet-button tasklet-button-primary">Create your workspace</Link>
          <Link href="/?start=demo" className="tasklet-button bg-surface">Explore the demo</Link>
        </div>

        <section className="tasklet-surface mt-7 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">Key capabilities</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
            <li>Find tasks, stated deadlines and ownership in notes from meetings, sync calls and chats. Speaker labels help interpret first-person commitments.</li>
            <li>Use your optional business goal to assess priorities and surface decisions, risks and milestones that may need attention.</li>
            <li>Review proposed updates to existing tasks as new conversations come in. Answer unclear questions now or save them for later.</li>
            <li>Check source quotes, edit details and undo the latest task change.</li>
          </ul>
        </section>

        <section className="tasklet-surface mt-5 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">Getting started</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted">
            <li>Create your workspace with your name. Add your role and business goals if they help.</li>
            <li>Paste notes from a meeting, sync call or chat in Add updates.</li>
            <li>Review AI suggestions and confirm the tasks and changes you want.</li>
            <li>Check Business Priorities and Needs Your Input.</li>
            <li>Add later conversations to keep your board current.</li>
          </ol>
        </section>

        <section className="tasklet-surface mt-5 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">How Tasklet works</h2>
          <dl className="mt-3 space-y-3 text-sm leading-relaxed">
            <div><dt className="font-semibold">Business Priorities</dt><dd className="text-muted">Work grouped by what matters to the business.</dd></div>
            <div><dt className="font-semibold">Needs Your Input</dt><dd className="text-muted">Decisions, approvals or feedback that need your involvement.</dd></div>
            <div><dt className="font-semibold">Review Recommended</dt><dd className="text-muted">A potentially significant risk or milestone with details worth checking.</dd></div>
            <div><dt className="font-semibold">Clarification</dt><dd className="text-muted">A focused question when the available information leaves a change uncertain.</dd></div>
          </dl>
        </section>

        <section className="tasklet-surface mt-5 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">Your data and control</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">This browser stores your preferences, structured tasks, saved questions and source excerpts. During live processing, the submitted text and relevant workspace context are sent to the AI provider. Use sample or redacted notes. You can review, decline or correct suggestions before confirming changes.</p>
        </section>

        <section className="tasklet-surface mt-5 p-5 sm:p-7">
          <h2 className="text-xl font-semibold">Current limitations</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">Paste conversations yourself. Tasklet has no automatic connection to meeting platforms, Slack, Teams or email. AI suggestions may need your review. The demo uses bundled examples. Public live AI is currently disabled.</p>
        </section>
      </main>
    </>
  );
}
