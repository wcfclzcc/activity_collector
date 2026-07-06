import { ipcMain, BrowserWindow, app, dialog } from 'electron';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { ProcessManager } from './process-manager';
import { ConfigManager } from './config';
import { Logger } from './logger';
import { getCollectorConfigPath, getDefaultCollectorConfig, getLegacyCollectorConfigPath, resolveCollectorStoragePaths } from './paths';
import { AppConfig, CollectorConfig, LogEntry, RunningApplication, UpdateInfo } from '../shared/types';

const execFileAsync = promisify(execFile);

function mergeCollectorConfig(partial: Partial<CollectorConfig>): CollectorConfig {
  const defaults = getDefaultCollectorConfig();
  return {
    ...defaults,
    ...partial,
    capture: { ...defaults.capture, ...partial.capture },
    uia: { ...defaults.uia, ...partial.uia },
    interaction: { ...defaults.interaction, ...partial.interaction },
  };
}

export function loadCollectorConfig(): CollectorConfig {
  const configPath = getCollectorConfigPath();
  const legacyConfigPath = getLegacyCollectorConfigPath();
  const sourcePath = fs.existsSync(configPath)
    ? configPath
    : fs.existsSync(legacyConfigPath)
      ? legacyConfigPath
      : configPath;

  if (fs.existsSync(sourcePath)) {
    const data = fs.readFileSync(sourcePath, 'utf-8');
    const config = mergeCollectorConfig(JSON.parse(data));
    const resolvedStoragePaths = resolveCollectorStoragePaths(config);
    const normalizedConfig = {
      ...config,
      storage_root: resolvedStoragePaths.dataRoot,
      db_path: resolvedStoragePaths.dbPath,
      capture_root: resolvedStoragePaths.captureRoot,
      log_path: resolvedStoragePaths.logPath,
    };
    if (sourcePath !== configPath ||
      config.storage_root !== normalizedConfig.storage_root ||
      config.db_path !== normalizedConfig.db_path ||
      config.capture_root !== normalizedConfig.capture_root ||
      config.log_path !== normalizedConfig.log_path) {
      if (!saveCollectorConfig(normalizedConfig)) {
        throw new Error('配置保存失败');
      }
    }
    return normalizedConfig;
  }

  const config = mergeCollectorConfig({});
  if (!saveCollectorConfig(config)) {
    throw new Error('配置保存失败');
  }
  return config;
}

function saveCollectorConfig(config: CollectorConfig): boolean {
  const configPath = getCollectorConfigPath();
  try {
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    return true;
  } catch (error) {
    console.error('Failed to save collector config:', error);
    return false;
  }
}

function normalizeProcessName(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) {
    throw new Error('进程名称为空');
  }
  return text.toLowerCase().endsWith('.exe') ? text : `${text}.exe`;
}

function normalizeDisplayName(value: unknown, processName: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || processName;
}

function parseRunningApplications(raw: string): RunningApplication[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('进程列表返回格式错误：期望数组');
  }

  const appsByProcessName = new Map<string, RunningApplication>();

  for (const item of parsed) {
    if (!item || typeof item !== 'object') {
      throw new Error('进程列表包含无效条目');
    }
    const record = item as Record<string, unknown>;
    const pid = Number(record.pid);
    if (!Number.isInteger(pid) || pid <= 0) {
      throw new Error('进程列表包含无效 PID');
    }

    const processName = normalizeProcessName(record.processName);
    const displayName = normalizeDisplayName(record.displayName, processName);
    const windowTitle = typeof record.windowTitle === 'string' ? record.windowTitle : '';
    const processPath = typeof record.path === 'string' && record.path.trim() ? record.path.trim() : undefined;

    const app = {
      pid,
      processName,
      displayName,
      windowTitle,
      ...(processPath ? { path: processPath } : {}),
    };

    const key = processName.toLowerCase();
    const existing = appsByProcessName.get(key);
    if (!existing || (!existing.windowTitle && app.windowTitle)) {
      appsByProcessName.set(key, app);
    }
  }

  const apps = Array.from(appsByProcessName.values());

  return apps.sort((a, b) => {
    const display = a.displayName.localeCompare(b.displayName, 'zh-Hans-CN');
    if (display !== 0) {
      return display;
    }
    const processName = a.processName.localeCompare(b.processName, 'en-US');
    if (processName !== 0) {
      return processName;
    }
    return a.pid - b.pid;
  });
}

async function listRunningApplications(): Promise<RunningApplication[]> {
  if (process.platform !== 'win32') {
    throw new Error('当前仅支持 Windows 进程列表读取');
  }

  const script = `
$ErrorActionPreference = "Stop"
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$apps = Get-Process |
  Where-Object { $_.MainWindowHandle -ne 0 } |
  ForEach-Object {
    $displayName = $null
    $path = $null
    try {
      $path = $_.Path
      $fileInfo = $_.MainModule.FileVersionInfo
      if ($fileInfo.FileDescription) {
        $displayName = $fileInfo.FileDescription
      } elseif ($fileInfo.ProductName) {
        $displayName = $fileInfo.ProductName
      }
    } catch {
      throw
    }
    if (-not $displayName) {
      $displayName = $_.ProcessName
    }
    [PSCustomObject]@{
      pid = $_.Id
      processName = $_.ProcessName
      displayName = $displayName
      windowTitle = $_.MainWindowTitle
      path = $path
    }
  }
@($apps) | ConvertTo-Json -Depth 3
`;

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { windowsHide: true, maxBuffer: 1024 * 1024 },
  );

  const trimmed = stdout.trim();
  if (!trimmed) {
    return [];
  }
  return parseRunningApplications(trimmed);
}

export function registerIPCHandlers(
  getProcessManager: () => ProcessManager,
  configManager: ConfigManager,
  logger: Logger,
  getWindow: () => BrowserWindow | null,
  autoLaunchManager?: { isEnabled(): boolean; toggle(): boolean },
  updater?: { checkForUpdates(): Promise<UpdateInfo | null> },
): void {
  // Collector control
  ipcMain.handle('collector:start', async () => {
    const pm = getProcessManager();
    if (!pm) {
      return { name: 'collector', status: 'error', uptime: 0, restartCount: 0, lastError: 'ProcessManager not initialized' };
    }
    return pm.start('collector');
  });

  ipcMain.handle('collector:stop', async () => {
    const pm = getProcessManager();
    if (!pm) {
      return { name: 'collector', status: 'error', uptime: 0, restartCount: 0, lastError: 'ProcessManager not initialized' };
    }
    await pm.stop('collector');
    return pm.getState('collector');
  });

  ipcMain.handle('collector:restart', async () => {
    const pm = getProcessManager();
    if (!pm) {
      return { name: 'collector', status: 'error', uptime: 0, restartCount: 0, lastError: 'ProcessManager not initialized' };
    }
    await pm.stop('collector');
    return pm.start('collector');
  });

  ipcMain.handle('collector:status', () => {
    const pm = getProcessManager();
    if (!pm) {
      return { name: 'collector', status: 'error', uptime: 0, restartCount: 0, lastError: 'ProcessManager not initialized' };
    }
    return pm.getState('collector');
  });

  // Config management
  ipcMain.handle('config:get', () => {
    return configManager.get();
  });

  ipcMain.handle('config:update', (_event, patch: Partial<AppConfig>) => {
    return configManager.update(patch);
  });

  // Window control
  ipcMain.handle('window:minimize-to-tray', () => {
    const window = getWindow();
    if (window) {
      window.hide();
    }
  });

  // Logs
  ipcMain.handle('log:get-recent', (_event, count?: number) => {
    return logger.getRecent(count ?? 100);
  });

  // App info
  ipcMain.handle('app:version', () => {
    return app.getVersion();
  });

  ipcMain.handle('app:check-update', async () => {
    if (updater) {
      return updater.checkForUpdates();
    }
    return null;
  });

  // Auto-launch (US3 - T029)
  ipcMain.handle('auto-launch:status', () => {
    return autoLaunchManager?.isEnabled() ?? false;
  });

  ipcMain.handle('auto-launch:toggle', () => {
    if (autoLaunchManager) {
      return autoLaunchManager.toggle();
    }
    return false;
  });

  // Collector configuration
  ipcMain.handle('collector:getConfig', () => {
    try {
      const config = loadCollectorConfig();
      return { success: true, data: config };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('collector:listApplications', async () => {
    try {
      return { success: true, data: await listRunningApplications() };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('collector:updateConfig', (_event, args: { section: string; config: Partial<CollectorConfig> }) => {
    try {
      const { section, config: updates } = args;
      const currentConfig = loadCollectorConfig();
      let newConfig = { ...currentConfig };

      // Apply updates based on section
      if (section === 'capture' || section === 'uia' || section === 'interaction') {
        const sectionConfig = { ...(currentConfig[section as keyof CollectorConfig] as any), ...updates };
        (newConfig as any)[section] = sectionConfig;
      } else if (section === 'filter') {
        newConfig.ignore_pids = updates.ignore_pids ?? currentConfig.ignore_pids;
        newConfig.ignore_process_names = updates.ignore_process_names ?? currentConfig.ignore_process_names;
      } else if (section === 'path') {
        newConfig.storage_root = updates.storage_root ?? currentConfig.storage_root;
        const resolvedStoragePaths = resolveCollectorStoragePaths(newConfig);
        newConfig.storage_root = resolvedStoragePaths.dataRoot;
        newConfig.db_path = resolvedStoragePaths.dbPath;
        newConfig.capture_root = resolvedStoragePaths.captureRoot;
        newConfig.log_path = resolvedStoragePaths.logPath;
      } else {
        // Root level updates
        Object.assign(newConfig, updates);
      }

      const saved = saveCollectorConfig(newConfig);
      if (!saved) {
        return { success: false, error: '配置保存失败' };
      }

      // Check if restart is required (path changes)
      const requiresRestart = section === 'path';

      return { success: true, requiresRestart };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('collector:selectStorageRoot', async (_event, args?: { defaultPath?: string }) => {
    try {
      const window = getWindow();
      const options = {
        title: '选择数据目录',
        defaultPath: args?.defaultPath,
        properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>,
      };
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) {
        return { success: true, canceled: true };
      }
      return { success: true, path: result.filePaths[0] };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('collector:resetConfig', (_event, args: { section?: string }) => {
    try {
      const { section } = args;
      let newConfig: CollectorConfig;

      if (!section || section === 'all') {
        newConfig = { ...getDefaultCollectorConfig() };
      } else if (section === 'capture') {
        newConfig = { ...loadCollectorConfig(), capture: { ...getDefaultCollectorConfig().capture } };
      } else if (section === 'uia') {
        newConfig = { ...loadCollectorConfig(), uia: { ...getDefaultCollectorConfig().uia } };
      } else if (section === 'interaction') {
        newConfig = { ...loadCollectorConfig(), interaction: { ...getDefaultCollectorConfig().interaction } };
      } else if (section === 'filter') {
        newConfig = { ...loadCollectorConfig(), ignore_pids: [], ignore_process_names: [] };
      } else if (section === 'path') {
        const defaultConfig = getDefaultCollectorConfig();
        newConfig = {
          ...loadCollectorConfig(),
          storage_root: defaultConfig.storage_root,
          db_path: defaultConfig.db_path,
          capture_root: defaultConfig.capture_root,
          log_path: defaultConfig.log_path,
        };
      } else {
        return { success: false, error: `未知的配置部分: ${section}` };
      }

      const saved = saveCollectorConfig(newConfig);
      if (!saved) {
        return { success: false, error: '配置重置失败' };
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });
}

// Send log entries to renderer
export function setupLogForwarding(
  logger: Logger,
  getWindow: () => BrowserWindow | null,
): void {
  const originalWrite = logger['write'].bind(logger);
  logger['write'] = (entry: LogEntry) => {
    originalWrite(entry);
    const window = getWindow();
    if (window && !window.isDestroyed()) {
      window.webContents.send('log:entry', entry);
    }
  };
}
