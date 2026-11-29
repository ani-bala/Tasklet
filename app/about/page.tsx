import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "About Tasklet" };

const gettingStarted = [
  ["Create your workspace", "Start with your name. Share your role, responsibilities and business goals for more relevant suggestions."],
  ["Add your conversations", "Use Add Updates to provide meeting notes, quick sync conversations or chat messages."],
  ["Review the suggestions", "Confirm what looks right, correct anything that doesn't and answer or save questions for later."],
  ["Focus on what matters", "Visit your dashboard to see your business priorities and where your attention is needed."],
  ["Keep your board current", "Add new conversations as plans, responsibilities and priorities change."],
] as const;

const capabilities = [
  ["Understand what matters to you", "Tasklet uses your role, responsibilities and business goals to understand what matters to you and your team."],
  ["Turn conversations into tasks", "Tasklet uses your conversations and business context to identify what needs to be done, who owns it and when it's due."],
  ["Help you prioritize", "Not every task deserves the same attention. Tasklet considers your goals, business impact, deadlines, risks and how tasks affect others to help you prioritize."],
  ["Know where you're needed", "See where your team needs your input and what you can confidently leave to them."],
  ["Stay ahead of potential problems", "Spot upcoming deadlines, unclear responsibilities and potential risks before important work gets overlooked."],
  ["Keep your tasks up to date", "Plans change. Tasklet connects new conversations to existing tasks and suggests updates instead of creating duplicates."],
  ["Ask rather than assume", "When something important is unclear, Tasklet asks rather than guesses. It suggests who may be able to answer the question. You can respond now or later."],
  ["Adapt as your priorities change", "You know your business best. Easily change task details, owners, deadlines, status and priorities as needed."],
  ["Stay informed and in control", "See where information came from, why a task was prioritized, what changed and undo updates when needed."],
] as const;

const priorities = [
  ["High", "Important work with significant business impact or relevance.", "bg-priority-high-panel"],
  ["Medium", "Meaningful work that needs to be managed.", "bg-priority-medium-panel"],
  ["Low", "Less pressing work.", "bg-priority-low-panel"],
  ["Unassessed", "More information is needed to determine its importance.", "bg-priority-unassessed-panel"],
] as const;

function AboutActions({ centered = false }: { centered?: boolean }) {
  return (
    <div className={`mt-5 flex flex-wrap gap-2 ${centered ? "justify-center" : ""}`}>
      <Link href="/?start=workspace" className="tasklet-button tasklet-button-primary">Create your workspace</Link>
      <Link href="/?start=demo" className="tasklet-button bg-surface">Explore the demo</Link>
    </div>
  );
}

export default function About() {
  return (
    <>
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-8">
          <Link href="/" className="text-xl font-semibold tracking-tight text-ink">Tasklet</Link>
          <Link href="/" className="tasklet-button">Back to board</Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
        <div>
          <h1 className="text-sm font-semibold text-muted">About Tasklet</h1>
          <p className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight sm:text-[42px]">Know what matters. Know where you&apos;re needed.</p>
          <p className="mt-3 text-lg leading-relaxed"><strong className="font-semibold">Your AI-powered leadership assistant.</strong></p>
          <div className="mt-3 max-w-2xl space-y-2 leading-relaxed text-muted">
            <p>As a leader, you juggle meetings, conversations and messages every day. Keeping track of every task, deadline and decision can be overwhelming.</p>
            <p>Tasklet brings these conversations together into one simple priority board, helping you focus on what matters to you, what impacts your business and where you&apos;re needed most.</p>
          </div>
          <AboutActions />
        </div>

        <section aria-labelledby="getting-started" className="tasklet-surface p-5 sm:p-7">
          <h2 id="getting-started" className="text-xl font-semibold tracking-tight">Getting started</h2>
          <ol className="mt-3 list-decimal space-y-3 pl-6 marker:font-semibold marker:text-action">
            {gettingStarted.map(([title, description]) => (
              <li key={title} className="pl-1">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-0.5 leading-relaxed text-muted">{description}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 italic text-muted">Want to see how it works first? <Link href="/?start=demo" className="font-medium text-action underline underline-offset-2">Explore the guided demo.</Link></p>
        </section>

        <section aria-labelledby="capabilities" className="tasklet-surface p-5 sm:p-7">
          <h2 id="capabilities" className="text-xl font-semibold tracking-tight">What Tasklet can do for you</h2>
          <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
            {capabilities.map(([title, description]) => (
              <div key={title}>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-0.5 leading-relaxed text-muted">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="dashboard" className="tasklet-surface p-5 sm:p-7">
          <h2 id="dashboard" className="text-xl font-semibold tracking-tight">Understanding your dashboard</h2>
          <div className="mt-4 space-y-4">
            <div>
              <h3 className="font-semibold">Needs Your Input</h3>
              <p className="mt-0.5 italic text-muted">Where can your involvement make a difference?</p>
              <p className="mt-1 leading-relaxed text-muted">See decisions, approvals and team issues that need your attention.</p>
            </div>
            <div>
              <h3 className="font-semibold">Business Priorities</h3>
              <p className="mt-0.5 italic text-muted">What matters most to your business?</p>
              <p className="mt-1 leading-relaxed text-muted">See your own tasks and your team&apos;s tasks organized by their importance to your business goals.</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {priorities.map(([name, description, color]) => (
                  <li key={name} className={`rounded-control px-3 py-2.5 leading-relaxed ${color}`}><strong className="font-semibold">{name}</strong> — {description}</li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="font-semibold">Review Recommended</h3>
                <p className="mt-0.5 leading-relaxed text-muted">Spot potentially important commitments or risks that are worth checking.</p>
              </div>
              <div>
                <h3 className="font-semibold">Needs Clarification</h3>
                <p className="mt-0.5 leading-relaxed text-muted">Answer questions when important information is missing or unclear.</p>
              </div>
            </div>
            <p className="leading-relaxed text-muted">An important business task does not always require your personal involvement. A simple decision from you, however, could help your team move forward.</p>
            <p className="leading-relaxed text-muted">Tasklet helps you understand the difference.</p>
          </div>
        </section>

        <section aria-labelledby="your-data" className="tasklet-surface p-5 sm:p-7">
          <h2 id="your-data" className="text-xl font-semibold tracking-tight">Your data and control</h2>
          <div className="mt-3 space-y-2 leading-relaxed text-muted">
            <p>Your workspace is saved in your browser, so you can return to it as long as your browser data is retained.</p>
            <p>Your personal workspace and demo are kept separate.</p>
            <p>When using live AI, relevant information is sent to the AI service for processing. Use sample notes or remove confidential information before submitting.</p>
            <p>AI can make mistakes. You can review, correct or decline its suggestions before confirming changes.</p>
            <p><strong className="font-semibold text-ink">Tasklet supports your judgment. It does not replace it.</strong></p>
          </div>
        </section>

        <section aria-labelledby="future-vision" className="tasklet-surface bg-selected p-5 sm:p-7">
          <h2 id="future-vision" className="text-xl font-semibold tracking-tight">Current version and future vision</h2>
          <div className="mt-3 space-y-2 leading-relaxed text-ink">
            <p>The current version demonstrates Tasklet&apos;s intelligence using manually submitted meeting notes, sync conversations and chat messages.</p>
            <p>Our vision is to connect with the tools you already use and automatically keep your priority board up to date, giving you more time to lead.</p>
            <p className="text-sm font-medium">Live AI is available in the local development preview. The public site offers the guided demo.</p>
          </div>
        </section>

        <section aria-labelledby="closing-tagline" className="py-2 text-center">
          <h2 id="closing-tagline" className="text-2xl font-semibold tracking-tight sm:text-3xl">Less tracking. More leading.</h2>
          <AboutActions centered />
        </section>
      </main>
    </>
  );
}
