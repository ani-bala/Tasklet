"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { workspaceSchema } from "../lib/task-records";
import type { Workspace } from "../lib/task-records";

const workspaceKey = "tasklet.workspace.v1";

type WorkspaceContext = {
  workspace: Workspace;
  loaded: boolean;
  storageMessage: string;
  saveWorkspace: (workspace: Workspace) => void;
};

const Context = createContext<WorkspaceContext | null>(null);

export function WorkspaceProvider({ initialWorkspace, children }: {
  initialWorkspace: Workspace;
  children: ReactNode;
}) {
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [loaded, setLoaded] = useState(false);
  const [storageMessage, setStorageMessage] = useState("");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(workspaceKey);
      if (stored) setWorkspace(workspaceSchema.parse(JSON.parse(stored)));
    } catch {
      setStorageMessage("Your saved workspace couldn’t be opened. You can still work here, but this browser may not retain your changes.");
    } finally {
      setLoaded(true);
    }
  }, []);

  function saveWorkspace(next: Workspace) {
    setWorkspace(next);
    try {
      window.localStorage.setItem(workspaceKey, JSON.stringify(next));
      setStorageMessage("");
    } catch {
      setStorageMessage("Changes are available for this visit. This browser couldn’t save them.");
    }
  }

  return <Context.Provider value={{ workspace, loaded, storageMessage, saveWorkspace }}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error("WorkspaceProvider is required.");
  return context;
}
