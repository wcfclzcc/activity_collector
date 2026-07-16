// Electron API type declarations

interface ProcessState {
  name: string;
  status: "starting" | "running" | "paused" | "error" | "stopped";
  pid?: number;
  port?: number;
  uptime: number;
  restartCount: number;
  lastError?: string;
  lastErrorTime?: number;
}

interface AppConfig {
  version: string;
  window: {
    x?: number;
    y?: number;
    width: number;
    height: number;
    maximized: boolean;
  };
  collector: {
    enabled: boolean;
    dataDir: string;
  };
  web: {
    port: number;
  };
  preferences: {
    autoLaunch: boolean;
    minimizeToTray: boolean;
    logLevel: "debug" | "info" | "warn" | "error";
  };
  onboarding: {
    completed: boolean;
    completedAt?: string;
  };
}

interface CollectorConfig {
  poll_interval: number;
  hash_threshold: number;
  thumb_width: number;
  thumb_height: number;
  capture: {
    interval_sec: number;
    jpeg_quality: number;
    scale_ratio: number;
  };
  uia: {
    enabled: boolean;
    timeout_ms: number;
    max_nodes: number;
    min_content_area_ratio: number;
    detector_version: string;
  };
  interaction: {
    enabled: boolean;
    mouse_move_enabled: boolean;
    mouse_click_enabled: boolean;
    mouse_scroll_enabled: boolean;
    keyboard_enabled: boolean;
    focus_enabled: boolean;
    mouse_move_min_interval_ms: number;
    keyboard_capture_text: boolean;
    flush_interval_sec: number;
    max_batch_size: number;
  };
  data_retention_days: number;
  cleanup_interval_sec: number;
  ignore_pids: number[];
  ignore_process_names: string[];
  storage_root: string;
  db_path: string;
  capture_root: string;
  log_path: string;
}

interface RunningApplication {
  pid: number;
  processName: string;
  displayName: string;
  windowTitle: string;
  path?: string;
}

interface UpdateInfo {
  version: string;
  downloadUrl: string;
}

interface LogEntry {
  timestamp: number;
  level: "debug" | "info" | "warn" | "error";
  source: "main" | "collector" | "nextjs";
  message: string;
  details?: unknown;
}

interface ElectronAPI {
  collector: {
    start: () => Promise<ProcessState>;
    stop: () => Promise<ProcessState>;
    restart: () => Promise<ProcessState>;
    status: () => Promise<ProcessState>;
    getConfig: () => Promise<{ success: boolean; data?: CollectorConfig; error?: string }>;
    listApplications: () => Promise<{
      success: boolean;
      data?: RunningApplication[];
      error?: string;
    }>;
    updateConfig: (
      section: string,
      config: Record<string, any>,
    ) => Promise<{ success: boolean; requiresRestart?: boolean; error?: string }>;
    resetConfig: (section?: string) => Promise<{ success: boolean; error?: string }>;
    selectStorageRoot: (
      defaultPath?: string,
    ) => Promise<{ success: boolean; canceled?: boolean; path?: string; error?: string }>;
    validateConfig: (
      section: string,
      key: string,
      value: any,
    ) => Promise<{ success: boolean; valid?: boolean; error?: string; clampedValue?: any }>;
  };
  config: {
    get: () => Promise<AppConfig>;
    update: (patch: Partial<AppConfig>) => Promise<AppConfig>;
  };
  window: {
    minimizeToTray: () => Promise<void>;
  };
  log: {
    getRecent: (count?: number) => Promise<LogEntry[]>;
    onEntry: (callback: (entry: LogEntry) => void) => () => void;
  };
  app: {
    version: () => Promise<string>;
    checkUpdate: () => Promise<UpdateInfo | null>;
  };
  autoLaunch: {
    status: () => Promise<boolean>;
    toggle: () => Promise<boolean>;
  };
  on: {
    processStatusChange: (callback: (state: ProcessState) => void) => () => void;
    toggleCollection: (callback: () => void) => () => void;
  };
}

declare global {
  interface Window {
    electron?: ElectronAPI;
  }
}

export {};
