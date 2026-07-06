import { contextBridge, ipcRenderer } from 'electron';
import { AppConfig, CollectorConfig, LogEntry, ProcessState, RunningApplication, UpdateInfo } from '../shared/types';

const electronAPI = {
  collector: {
    start: (): Promise<ProcessState> => ipcRenderer.invoke('collector:start'),
    stop: (): Promise<ProcessState> => ipcRenderer.invoke('collector:stop'),
    restart: (): Promise<ProcessState> => ipcRenderer.invoke('collector:restart'),
    status: (): Promise<ProcessState> => ipcRenderer.invoke('collector:status'),
    getConfig: (): Promise<{ success: boolean; data?: CollectorConfig; error?: string }> =>
      ipcRenderer.invoke('collector:getConfig'),
    listApplications: (): Promise<{ success: boolean; data?: RunningApplication[]; error?: string }> =>
      ipcRenderer.invoke('collector:listApplications'),
    updateConfig: (section: string, config: Partial<CollectorConfig>): Promise<{ success: boolean; requiresRestart?: boolean; error?: string }> =>
      ipcRenderer.invoke('collector:updateConfig', { section, config }),
    resetConfig: (section?: string): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke('collector:resetConfig', { section }),
    selectStorageRoot: (defaultPath?: string): Promise<{ success: boolean; canceled?: boolean; path?: string; error?: string }> =>
      ipcRenderer.invoke('collector:selectStorageRoot', { defaultPath }),
    validateConfig: (section: string, key: string, value: any): Promise<{ success: boolean; valid?: boolean; error?: string; clampedValue?: any }> =>
      ipcRenderer.invoke('collector:validateConfig', { section, key, value }),
  },
  config: {
    get: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
    update: (patch: Partial<AppConfig>): Promise<AppConfig> =>
      ipcRenderer.invoke('config:update', patch),
  },
  window: {
    minimizeToTray: (): Promise<void> =>
      ipcRenderer.invoke('window:minimize-to-tray'),
  },
  log: {
    getRecent: (count?: number): Promise<LogEntry[]> =>
      ipcRenderer.invoke('log:get-recent', count),
    onEntry: (callback: (entry: LogEntry) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, entry: LogEntry) =>
        callback(entry);
      ipcRenderer.on('log:entry', handler);
      return () => ipcRenderer.removeListener('log:entry', handler);
    },
  },
  app: {
    version: (): Promise<string> => ipcRenderer.invoke('app:version'),
    checkUpdate: (): Promise<UpdateInfo | null> =>
      ipcRenderer.invoke('app:check-update'),
  },
  autoLaunch: {
    status: (): Promise<boolean> => ipcRenderer.invoke('auto-launch:status'),
    toggle: (): Promise<boolean> => ipcRenderer.invoke('auto-launch:toggle'),
  },
  on: {
    processStatusChange: (
      callback: (state: ProcessState) => void,
    ): (() => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        state: ProcessState,
      ) => callback(state);
      ipcRenderer.on('process:status-change', handler);
      return () =>
        ipcRenderer.removeListener('process:status-change', handler);
    },
    toggleCollection: (callback: () => void): (() => void) => {
      const handler = () => callback();
      ipcRenderer.on('tray:toggle-collection', handler);
      return () =>
        ipcRenderer.removeListener('tray:toggle-collection', handler);
    },
  },
};

contextBridge.exposeInMainWorld('electron', electronAPI);

export type ElectronAPI = typeof electronAPI;
