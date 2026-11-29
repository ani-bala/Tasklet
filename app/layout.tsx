import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader } from "../components/site-header";
import { WorkspaceProvider } from "../components/workspace-provider";
import { sampleSources, sampleTasks } from "../lib/sample-board";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tasklet",
  description: "Your conversations. One trusted priority list.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WorkspaceProvider initialWorkspace={{ tasks: sampleTasks, sources: sampleSources, resolved: {}, includesSampleData: true }}>
          <SiteHeader />
          {children}
        </WorkspaceProvider>
      </body>
    </html>
  );
}
