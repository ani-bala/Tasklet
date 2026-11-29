"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWorkspace } from "./workspace-provider";

export function SiteHeader() {
  const pathname = usePathname();
  const { started } = useWorkspace();
  const label = pathname === "/demo" ? "Demo workspace" : pathname === "/" && !started ? "Sample workspace" : undefined;

  return (
    <header className="border-b border-divider bg-surface">
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-2">
          <p className="text-xl font-semibold tracking-tight text-ink">Tasklet</p>
          {label && <p className="text-xs font-medium text-muted sm:text-sm">{label}</p>}
        </div>
        <nav aria-label="Main" className="flex flex-wrap">
          <Link href="/" aria-current={pathname === "/" ? "page" : undefined} className="tasklet-button">Your workspace</Link>
          <Link href="/about" aria-current={pathname === "/about" ? "page" : undefined} className="tasklet-button">About</Link>
        </nav>
      </div>
    </header>
  );
}
