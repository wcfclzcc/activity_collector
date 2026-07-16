"use client";

import type React from "react";
import { createContext, useContext, useEffect, useState } from "react";

interface ProcessState {
  name: string;
  status: string;
  pid?: number;
  uptime: number;
  restartCount: number;
  lastError?: string;
}

interface ElectronContextType {
  isElectron: boolean;
  collectorState: ProcessState | null;
  isReady: boolean;
}

const ElectronContext = createContext<ElectronContextType>({
  isElectron: false,
  collectorState: null,
  isReady: true,
});

export function useElectron() {
  return useContext(ElectronContext);
}

export function ElectronProvider({ children }: { children: React.ReactNode }) {
  const [collectorState, setCollectorState] = useState<ProcessState | null>(null);
  const [isReady, setIsReady] = useState(false);

  const isElectron = typeof window !== "undefined" && !!window.electron;

  useEffect(() => {
    if (!isElectron || !window.electron) {
      setIsReady(true);
      return;
    }

    // Get initial status
    window.electron.collector
      .status()
      .then((state) => {
        setCollectorState(state);
        setIsReady(true);
      })
      .catch(() => {
        setIsReady(true);
      });

    // Listen for status changes
    const unsubscribe = window.electron.on.processStatusChange((state) => {
      if (state.name === "collector") {
        setCollectorState(state);
      }
    });

    return unsubscribe;
  }, [isElectron]);

  return (
    <ElectronContext.Provider value={{ isElectron, collectorState, isReady }}>
      {children}
    </ElectronContext.Provider>
  );
}
