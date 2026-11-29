import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "About Tasklet" };

const gettingStarted = [
  ["Create your workspace", "Start with your name. Share your role, responsibilities and business goals for more relevant suggestions."],
  ["Add Updates", "Use Add Updates to provide meeting notes, transcripts, quick sync conversations, or chat messages, and confirm."],
  ["Focus on what matters", "Visit your dashboard to see the tasks AI has created from the notes, transcripts, and conversations you've provided."],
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

function AboutSection({ title, children, highlighted = false }: { title: string; children: ReactNode; highlighted?: boolean }) {
  return (
    <details className={`tasklet-surface group ${highlighted ? "bg-selected" : ""}`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-panel p-5 text-xl font-semibold tracking-tight group-open:pb-0 sm:p-7 sm:group-open:pb-0 [&::-webkit-details-marker]:hidden">
        <h2>{title}</h2>
        <span aria-hidden="true" className="mr-1 size-2 shrink-0 rotate-45 border-r border-b border-muted group-open:rotate-225" />
      </summary>
      <div className="flow-root px-5 pb-5 sm:px-7 sm:pb-7">{children}</div>
    </details>
  );
}

export default function About() {
  return (
    <>
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
        <div>
          <h1 className="text-sm font-semibold text-muted">About Tasklet</h1>
          <p className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight sm:text-[42px]">Know what matters. Know where you&apos;re needed.</p>
          <p className="mt-3 text-lg leading-relaxed"><strong className="font-semibold">Your AI-powered leadership assistant.</strong></p>
          <div className="mt-3 max-w-2xl space-y-2 leading-relaxed text-muted">
            <p>As a leader, you juggle meetings, conversations and messages every day. Keeping track of every task, deadline and decision can be overwhelming.</p>
            <p>Tasklet brings these conversations together into one simple priority board, helping you focus on what matters to you, what impacts your business and where you&apos;re needed most.</p>
          </div>
        </div>

        <AboutSection title="Getting Started">
          <ol className="mt-3 list-decimal space-y-3 pl-6 marker:font-semibold marker:text-action">
            {gettingStarted.map(([title, description]) => (
              <li key={title} className="pl-1">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-0.5 leading-relaxed text-muted">{description}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 italic text-muted">Want to see how it works first? <Link href="/demo" className="inline-block font-medium text-action underline underline-offset-2">Explore the guided demo.</Link></p>
        </AboutSection>

        <AboutSection title="What Tasklet Can Do for You">
          <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
            {capabilities.map(([title, description]) => (
              <div key={title}>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-0.5 leading-relaxed text-muted">{description}</p>
              </div>
            ))}
          </div>
        </AboutSection>

        <AboutSection title="Understanding Your Dashboard">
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
        </AboutSection>

        <AboutSection title="Current Version and Future Version" highlighted>
          <div className="mt-3 space-y-2 leading-relaxed text-ink">
            <p>The current version demonstrates Tasklet&apos;s intelligence using manually submitted meeting notes, sync conversations and chat messages.</p>
            <p>Our vision is to connect with the tools you already use and automatically keep your priority board up to date, giving you more time to lead.</p>
            <p className="text-sm font-medium">Live AI is available in the local development preview. The public site offers the guided demo.</p>
          </div>
        </AboutSection>

        <section aria-labelledby="closing-tagline" className="py-2 text-center">
          <h2 id="closing-tagline" className="text-2xl font-semibold tracking-tight sm:text-3xl">Less tracking. More leading.</h2>
        </section>
      </main>
    </>
  );
}
