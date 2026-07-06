// Shared types for Electron main process and preload

export interface AppConfig {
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
    logLevel: 'debug' | 'info' | 'warn' | 'error';
  };
  onboarding: {
    completed: boolean;
    completedAt?: string;
  };
}

export const DEFAULT_CONFIG: AppConfig = {
  version: '1.0.0',
  window: {
    width: 1200,
    height: 800,
    maximized: false,
  },
  collector: {
    enabled: true,
    dataDir: '',
  },
  web: {
    port: 0, // 0 = 随机端口
  },
  preferences: {
    autoLaunch: false,
    minimizeToTray: true,
    logLevel: 'info',
  },
  onboarding: {
    completed: false,
  },
};

export type ProcessStatus = 'starting' | 'running' | 'paused' | 'error' | 'stopped';

export interface ProcessState {
  name: string;
  status: ProcessStatus;
  pid?: number;
  port?: number;
  uptime: number;
  restartCount: number;
  lastError?: string;
  lastErrorTime?: number;
}

export type TrayIconState = 'running' | 'paused' | 'error';

export interface LogEntry {
  timestamp: number;
  level: 'debug' | 'info' | 'warn' | 'error';
  source: 'main' | 'collector' | 'nextjs';
  message: string;
  details?: unknown;
}

export interface IPCError {
  code: string;
  message: string;
  fields?: string[];
}

export interface UpdateInfo {
  version: string;
  downloadUrl: string;
}

export interface RunningApplication {
  pid: number;
  processName: string;
  displayName: string;
  windowTitle: string;
  path?: string;
}

// Collector Configuration Types

export interface CaptureConfig {
  interval_sec: number;
  jpeg_quality: number;
  scale_ratio: number;
}

export interface UiaConfig {
  enabled: boolean;
  timeout_ms: number;
  max_nodes: number;
  min_content_area_ratio: number;
  detector_version: string;
}

export interface InteractionConfig {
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
}

export interface FilterConfig {
  ignore_pids: number[];
  ignore_process_names: string[];
}

export interface PathConfig {
  storage_root: string;
  db_path: string;
  capture_root: string;
  log_path: string;
}

export interface LlmConfig {
  api_key: string;
  model: string;
  base_url: string;
  provider: string;
  timeout_sec: number;
  temperature: number;
  max_tool_rounds: number;
}

export interface CollectorConfig {
  poll_interval: number;
  hash_threshold: number;
  thumb_width: number;
  thumb_height: number;
  capture: CaptureConfig;
  uia: UiaConfig;
  interaction: InteractionConfig;
  data_retention_days: number;
  cleanup_interval_sec: number;
  ignore_pids: number[];
  ignore_process_names: string[];
  storage_root: string;
  db_path: string;
  capture_root: string;
  log_path: string;
}

export const DEFAULT_COLLECTOR_CONFIG: CollectorConfig = {
  poll_interval: 0.5,
  hash_threshold: 6,
  thumb_width: 480,
  thumb_height: 270,
  capture: {
    interval_sec: 60,
    jpeg_quality: 75,
    scale_ratio: 1.0,
  },
  uia: {
    enabled: true,
    timeout_ms: 350,
    max_nodes: 800,
    min_content_area_ratio: 0.25,
    detector_version: 'uia_v1',
  },
  interaction: {
    enabled: true,
    mouse_move_enabled: true,
    mouse_click_enabled: true,
    mouse_scroll_enabled: true,
    keyboard_enabled: true,
    focus_enabled: true,
    mouse_move_min_interval_ms: 250,
    keyboard_capture_text: true,
    flush_interval_sec: 1.0,
    max_batch_size: 200,
  },
  data_retention_days: 30,
  cleanup_interval_sec: 86400,
  ignore_pids: [],
  ignore_process_names: [],
  storage_root: '',
  db_path: 'data/activity.sqlite',
  capture_root: 'captures',
  log_path: 'logs/collector.log',
};
