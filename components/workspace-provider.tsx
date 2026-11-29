"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { emptyWorkspace, removeSampleData, workspaceSchema } from "../lib/task-records";
import type { Workspace } from "../lib/task-records";
import type { WorkspacePreferences } from "../lib/workspace-preferences";

const workspaceKey = "tasklet.workspace.v2";
const legacyKey = "tasklet.workspace.v1";

type WorkspaceContext = {
  workspace: Workspace;
  started: boolean;
  loaded: boolean;
  storageMessage: string;
  saveWorkspace: (workspace: Workspace) => void;
  startWorkspace: () => void;
  visitPreferences?: WorkspacePreferences;
  setVisitPreferences: (preferences?: WorkspacePreferences) => void;
};

const Context = createContext<WorkspaceContext | null>(null);

export function WorkspaceProvider({ initialWorkspace, children }: {
  initialWorkspace: Workspace;
  children: ReactNode;
}) {
  const [personal, setPersonal] = useState<Workspace>();
  const [loaded, setLoaded] = useState(false);
  const [visitPreferences, setVisitPreferences] = useState<WorkspacePreferences>();
  const [storageMessage, setStorageMessage] = useState("");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(workspaceKey);
      const legacy = stored ? null : window.localStorage.getItem(legacyKey);
      if (stored || legacy) {
        const parsed = workspaceSchema.parse(JSON.parse((stored ?? legacy)!));
        const clean = removeSampleData(parsed, initialWorkspace);
        if (stored || !parsed.includesSampleData || clean.tasks.length || clean.sources.length || clean.pendingClarifications?.length) {
          setPersonal(clean);
        }
      }
    } catch {
      setStorageMessage("Your saved workspace couldn’t be opened. You can still work here, but this browser may not retain your changes.");
    } finally {
      setLoaded(true);
    }
  }, [initialWorkspace]);

  function saveWorkspace(next: Workspace) {
    const clean = removeSampleData(next, initialWorkspace);
    setPersonal(clean);
    try {
      window.localStorage.setItem(workspaceKey, JSON.stringify(clean));
      setStorageMessage("");
    } catch {
      setStorageMessage("Changes are available for this visit. This browser couldn’t save them.");
    }
  }

  function startWorkspace() {
    if (loaded && !personal) saveWorkspace(emptyWorkspace);
  }

  return (
    <Context.Provider value={{ workspace: personal ?? emptyWorkspace, started: Boolean(personal), loaded, storageMessage, saveWorkspace, startWorkspace, visitPreferences, setVisitPreferences }}>
      {children}
    </Context.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error("WorkspaceProvider is required.");
  return context;
}
