import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { CollectorConfig, DEFAULT_COLLECTOR_CONFIG } from '../shared/types';

const APP_DATA_DIR_NAME = 'Activity Intelligence';
const LEGACY_CONFIG_DIR_NAME = 'activity-intelligence';
const COLLECTOR_CONFIG_FILE = 'activity_collector.config.json';

export interface CollectorStoragePaths {
  dataRoot: string;
  dbPath: string;
  captureRoot: string;
  logPath: string;
}

export function getProjectRoot(): string {
  return path.join(__dirname, '../../../..');
}

function getLocalAppDataBase(): string {
  if (process.env.LOCALAPPDATA) {
    return process.env.LOCALAPPDATA;
  }
  if (process.env.USERPROFILE) {
    return path.join(process.env.USERPROFILE, 'AppData', 'Local');
  }
  return app.getPath('userData');
}

function getRoamingAppDataBase(): string {
  if (process.env.APPDATA) {
    return process.env.APPDATA;
  }
  if (process.env.USERPROFILE) {
    return path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
  }
  return path.dirname(app.getPath('userData'));
}

export function getRuntimeDataRoot(): string {
  if (!app.isPackaged) {
    return getProjectRoot();
  }
  return path.join(getLocalAppDataBase(), APP_DATA_DIR_NAME);
}

export function getAppConfigRoot(): string {
  return app.getPath('userData');
}

export function getCollectorConfigPath(): string {
  return path.join(getAppConfigRoot(), COLLECTOR_CONFIG_FILE);
}

export function getLegacyCollectorConfigPath(): string {
  return path.join(getRoamingAppDataBase(), LEGACY_CONFIG_DIR_NAME, COLLECTOR_CONFIG_FILE);
}

function deriveStoragePaths(dataRoot: string): CollectorStoragePaths {
  return {
    dataRoot,
    dbPath: path.join(dataRoot, 'data', 'activity.sqlite'),
    captureRoot: path.join(dataRoot, 'captures'),
    logPath: path.join(dataRoot, 'logs', 'collector.log'),
  };
}

export function getDefaultStoragePaths(): CollectorStoragePaths {
  return deriveStoragePaths(getRuntimeDataRoot());
}

export function getDefaultCollectorConfig(): CollectorConfig {
  const paths = getDefaultStoragePaths();
  return {
    ...DEFAULT_COLLECTOR_CONFIG,
    capture: { ...DEFAULT_COLLECTOR_CONFIG.capture },
    uia: { ...DEFAULT_COLLECTOR_CONFIG.uia },
    interaction: { ...DEFAULT_COLLECTOR_CONFIG.interaction },
    ignore_pids: [...DEFAULT_COLLECTOR_CONFIG.ignore_pids],
    ignore_process_names: [...DEFAULT_COLLECTOR_CONFIG.ignore_process_names],
    storage_root: paths.dataRoot,
    db_path: paths.dbPath,
    capture_root: paths.captureRoot,
    log_path: paths.logPath,
  };
}

export function resolveRuntimePath(value: string | undefined, fallback: string): string {
  const raw = value?.trim() || fallback;
  if (path.isAbsolute(raw)) {
    return path.normalize(raw);
  }
  return path.resolve(getRuntimeDataRoot(), raw);
}

function inferStorageRootFromLegacyPath(value: string | undefined, expectedParts: string[]): string | null {
  if (!value?.trim()) {
    return null;
  }
  const resolved = resolveRuntimePath(value, '');
  const normalizedParts = path.normalize(resolved).split(path.sep);
  if (normalizedParts.length <= expectedParts.length) {
    return null;
  }
  const tail = normalizedParts.slice(-expectedParts.length);
  const matches = tail.every((part, index) => part.toLowerCase() === expectedParts[index].toLowerCase());
  if (!matches) {
    return null;
  }
  return normalizedParts.slice(0, -expectedParts.length).join(path.sep) || path.parse(resolved).root;
}

export function resolveStorageRoot(
  config: Partial<Pick<CollectorConfig, 'storage_root' | 'db_path' | 'capture_root' | 'log_path'>>,
): string {
  const defaults = getDefaultStoragePaths();
  if (config.storage_root?.trim()) {
    return resolveRuntimePath(config.storage_root, defaults.dataRoot);
  }
  return (
    inferStorageRootFromLegacyPath(config.db_path, ['data', 'activity.sqlite']) ??
    inferStorageRootFromLegacyPath(config.capture_root, ['captures']) ??
    inferStorageRootFromLegacyPath(config.log_path, ['logs', 'collector.log']) ??
    defaults.dataRoot
  );
}

export function resolveCollectorStoragePaths(
  config: Partial<Pick<CollectorConfig, 'storage_root' | 'db_path' | 'capture_root' | 'log_path'>>,
): CollectorStoragePaths {
  return deriveStoragePaths(resolveStorageRoot(config));
}

export function ensureCollectorStoragePaths(paths: CollectorStoragePaths): void {
  fs.mkdirSync(path.dirname(paths.dbPath), { recursive: true });
  fs.mkdirSync(paths.captureRoot, { recursive: true });
  fs.mkdirSync(path.dirname(paths.logPath), { recursive: true });
}
