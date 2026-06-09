import { app, dialog, BrowserWindow, powerMonitor, Menu } from 'electron';
import { spawn } from 'child_process';
import path from 'path';
import net from 'net';
import crypto from 'crypto';
import { ConfigManager } from './config';
import { Logger } from './logger';
import { ProcessManager, ProcessConfig } from './process-manager';
import { WindowManager } from './window';
import { TrayManager } from './tray';
import { AutoLaunchManager } from './autostart';
import { Updater } from './updater';
import { loadCollectorConfig, registerIPCHandlers, setupLogForwarding } from './ipc';
import {
  ensureCollectorStoragePaths,
  getAppConfigRoot,
  getCollectorConfigPath,
  getProjectRoot,
  getRuntimeDataRoot,
  resolveCollectorStoragePaths,
} from './paths';

let configManager: ConfigManager;
let logger: Logger;
let processManager: ProcessManager;
let windowManager: WindowManager;
let trayManager: TrayManager;
let autoLaunchManager: AutoLaunchManager;
let updater: Updater;
let nextJsPort = 13000;
let authToken: string;

function generateAuthToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function getDataDir(): string {
  return getAppConfigRoot();
}

function getResourcesPath(): string {
  if (app.isPackaged) {
    return process.resourcesPath;
  }
  return path.join(__dirname, '../..');
}

function getCollectorPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'collector', 'activity-collector.exe');
  }
  // Dev mode: use venv python if available, otherwise system python
  const venvPython = path.join(getProjectRoot(), '.venv/Scripts/python.exe');
  if (require('fs').existsSync(venvPython)) {
    return venvPython;
  }
  return 'python';
}

function getCollectorArgs(command = 'run'): string[] {
  if (app.isPackaged) {
    return [command];
  }
  return ['-m', 'activity_collector.cli', command];
}

function getCollectorCwd(): string {
  if (app.isPackaged) {
    return getRuntimeDataRoot();
  }
  return path.join(getProjectRoot(), 'packages/collector');
}

function getStandalonePath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'standalone');
  }
  return path.join(__dirname, '../../../web/.next/standalone');
}

function getDevPort(): number | null {
  const envPort = process.env.NEXTJS_PORT;
  if (envPort) {
    return parseInt(envPort, 10);
  }
  return null;
}

async function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(startPort, '127.0.0.1', () => {
      const addr = server.address();
      const port = addr && typeof addr === 'object' ? addr.port : startPort;
      server.close(() => resolve(port));
    });
    server.on('error', () => {
      resolve(findAvailablePort(startPort + 1));
    });
  });
}

async function waitForPort(port: number, timeout: number = 30000): Promise<void> {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - startTime > timeout) {
        reject(new Error(`Port ${port} not ready within ${timeout}ms`));
        return;
      }
      const socket = new net.Socket();
      socket.connect(port, '127.0.0.1', () => {
        socket.destroy();
        resolve();
      });
      socket.on('error', () => {
        socket.destroy();
        setTimeout(check, 500);
      });
    };
    check();
  });
}

function getCollectorEnv(storagePaths: ReturnType<typeof resolveCollectorStoragePaths>): Record<string, string> {
  return {
    ACTIVITY_COLLECTOR_CONFIG_PATH: getCollectorConfigPath(),
    ACTIVITY_DB_PATH: storagePaths.dbPath,
    ACTIVITY_CAPTURE_ROOT: storagePaths.captureRoot,
    ACTIVITY_LOG_PATH: storagePaths.logPath,
  };
}

async function initRuntimeDb(): Promise<void> {
  const collectorPath = getCollectorPath();
  const collectorCwd = getCollectorCwd();
  const collectorConfig = loadCollectorConfig();
  const storagePaths = resolveCollectorStoragePaths(collectorConfig);
  ensureCollectorStoragePaths(storagePaths);

  logger.info('main', `Initializing runtime database at ${storagePaths.dbPath}...`);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(collectorPath, getCollectorArgs('init-runtime-db'), {
      cwd: collectorCwd,
      env: { ...process.env, ...getCollectorEnv(storagePaths) },
      stdio: 'pipe',
      windowsHide: true,
    });

    child.stdout?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        logger.info('collector', msg);
      }
    });

    child.stderr?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        logger.warn('collector', msg);
      }
    });

    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (code === 0) {
        logger.info('main', 'Runtime database initialized');
        resolve();
        return;
      }
      reject(new Error(`init-runtime-db exited with code ${code}, signal ${signal}`));
    });
  });
}

async function startNextServer(): Promise<number> {
  const port = await findAvailablePort(configManager.get().web.port ?? 0);
  const standalonePath = getStandalonePath();
  const collectorConfig = loadCollectorConfig();
  const storagePaths = resolveCollectorStoragePaths(collectorConfig);
  ensureCollectorStoragePaths(storagePaths);

  logger.info('main', `Starting Next.js server on port ${port}...`);

  processManager = new ProcessManager(
    [
      {
        name: 'nextjs',
        command: 'node',
        args: ['server.js'],
        cwd: standalonePath,
        env: {
          PORT: port.toString(),
          HOSTNAME: '127.0.0.1',
          AUTH_TOKEN: authToken,
          ELECTRON_USER_DATA: storagePaths.dataRoot,
          DATABASE_PATH: storagePaths.dbPath,
          CAPTURE_ROOT: storagePaths.captureRoot,
        },
        maxRestarts: 2,
      },
    ],
    logger,
  );

  await processManager.start('nextjs');

  try {
    await waitForPort(port);
    logger.info('main', `Next.js server ready on port ${port}`);
  } catch (err) {
    logger.error('main', `Next.js server failed to start: ${err}`);
  }

  nextJsPort = port;
  return port;
}

async function startCollector(): Promise<void> {
  const collectorPath = getCollectorPath();
  const collectorArgs = getCollectorArgs();
  const collectorCwd = getCollectorCwd();
  const loadedCollectorConfig = loadCollectorConfig();
  const storagePaths = resolveCollectorStoragePaths(loadedCollectorConfig);
  ensureCollectorStoragePaths(storagePaths);

  console.log('[startCollector] Command:', collectorPath);
  console.log('[startCollector] Args:', collectorArgs);
  console.log('[startCollector] Cwd:', collectorCwd);
  console.log('[startCollector] Command exists:', require('fs').existsSync(collectorPath));

  const processConfig: ProcessConfig = {
    name: 'collector',
    command: collectorPath,
    args: collectorArgs,
    cwd: collectorCwd,
    env: getCollectorEnv(storagePaths),
    maxRestarts: 3,
  };

  console.log('[startCollector] Creating ProcessManager...');
  processManager = new ProcessManager(
    [processConfig],
    logger,
  );

  // Listen for state changes to update tray (US4 - T033)
  processManager.onStatusChange((state) => {
    if (state.name === 'collector' && trayManager) {
      trayManager.setState(processManager.getTrayIconState());
      // Notify renderer
      const window = windowManager.getWindow();
      if (window && !window.isDestroyed()) {
        window.webContents.send('process:status-change', state);
      }
    }
  });

  logger.info('main', 'Starting collector...');
  console.log('[startCollector] Calling processManager.start...');
  await processManager.start('collector');
  console.log('[startCollector] processManager.start returned');
  logger.info('main', 'Collector started');
}

function setupTray(): void {
  trayManager = new TrayManager(getResourcesPath());
  const window = windowManager.getWindow();
  if (window) {
    trayManager.create(
      window,
      async () => {
        // Toggle collection (US2 - T025)
        if (processManager.isRunning('collector')) {
          await processManager.pause('collector');
          trayManager.setState('paused');
        } else {
          await processManager.resume('collector');
          trayManager.setState('running');
        }
      },
      async () => {
        // Exit (US2 - T026)
        windowManager.setQuitting(true);
        await processManager.stopAll();
        app.quit();
      },
    );
  }
}

async function checkForUpdates(): Promise<void> {
  try {
    const updateInfo = await updater.checkForUpdates();
    if (updateInfo) {
      const result = dialog.showMessageBoxSync({
        type: 'info',
        title: '发现新版本',
        message: `新版本 ${updateInfo.version} 已可用`,
        buttons: ['立即下载', '稍后提醒'],
        defaultId: 0,
      });
      if (result === 0) {
        const { shell } = require('electron');
        shell.openExternal(updateInfo.downloadUrl);
      }
    }
  } catch (err) {
    logger.warn('main', `Update check failed: ${err}`);
  }
}

async function initialize(): Promise<void> {
  Menu.setApplicationMenu(null);

  // Generate auth token for this session
  authToken = generateAuthToken();

  // Initialize config and logger
  const dataDir = getDataDir();
  configManager = new ConfigManager(dataDir);
  const config = configManager.get();

  const logDir = path.join(dataDir, 'logs');
  logger = new Logger(logDir, config.preferences.logLevel);

  // Initialize managers
  autoLaunchManager = new AutoLaunchManager();
  updater = new Updater(logger);

  // Initialize processManager with empty config first
  processManager = new ProcessManager([], logger);

  logger.info('main', 'Application starting...');

  // Create window
  windowManager = new WindowManager(configManager);
  const mainWindow = windowManager.createWindow();

  // Register IPC handlers - use getter to always get current processManager
  registerIPCHandlers(() => processManager, configManager, logger, () => windowManager.getWindow());
  setupLogForwarding(logger, () => windowManager.getWindow());

  try {
    await initRuntimeDb();
  } catch (err) {
    logger.error('main', `Failed to initialize runtime database: ${err}`);
    dialog.showErrorBox(
      '数据库初始化失败',
      `运行时数据库初始化失败: ${err}\n\n请检查数据目录权限和日志文件。`,
    );
  }

  // Check if in dev mode with external Next.js server
  const devPort = getDevPort();
  if (devPort) {
    // Dev mode: Next.js is already running externally
    nextJsPort = devPort;
    logger.info('main', `Dev mode: Using external Next.js server on port ${devPort}`);
  } else {
    // Production mode: Start Next.js server
    try {
      await startNextServer();
    } catch (err) {
      logger.error('main', `Failed to start Next.js: ${err}`);
      dialog.showErrorBox(
        '启动错误',
        `Next.js 服务启动失败: ${err}\n\n请检查日志文件获取详细信息。`,
      );
    }
  }

  // Always start collector (both dev and production mode)
  try {
    console.log('[main] Starting collector...');
    console.log('[main] Collector path:', getCollectorPath());
    console.log('[main] Collector args:', getCollectorArgs());
    console.log('[main] Collector cwd:', getCollectorCwd());
    await startCollector();
    console.log('[main] Collector started successfully');
  } catch (err) {
    console.error('[main] Failed to start collector:', err);
    logger.error('main', `Failed to start collector: ${err}`);
  }

  // Setup tray after collector is started (so processManager is properly initialized)
  setupTray();

  // Load web UI
  const initialPath = config.onboarding.completed ? '' : '/onboarding';
  const url = `http://127.0.0.1:${nextJsPort}${initialPath}?token=${authToken}`;
  logger.info('main', `Loading web UI: ${url}`);
  windowManager.loadUrl(url);

  // Check for updates (US5 - T040)
  checkForUpdates();

  // If launched at startup, minimize to tray (US3 - T030)
  if (autoLaunchManager.isLaunchedAtStartup()) {
    mainWindow.minimize();
  }
}

// App lifecycle - Single instance lock (US2 - T027)
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  // Second instance handler
  app.on('second-instance', () => {
    if (windowManager) {
      windowManager.showWindow();
    }
  });

  app.whenReady().then(initialize);

  app.on('window-all-closed', () => {
    // Don't quit - keep running in tray (US2)
  });

  app.on('activate', () => {
    if (windowManager) {
      windowManager.showWindow();
    }
  });
}

// Graceful shutdown (US2 - T026)
app.on('before-quit', async (event) => {
  if (!processManager.isShuttingDown) {
    event.preventDefault();
    windowManager.setQuitting(true);
    await processManager.stopAll();
    logger.info('main', 'Application shutting down');
    logger.close();
    app.quit();
  }
});

// Sleep/resume handler (Polish - T044)
powerMonitor.on('resume', () => {
  logger.info('main', 'System resumed from sleep');
  if (processManager && !processManager.isRunning('collector')) {
    logger.info('main', 'Restarting collector after sleep...');
    processManager.start('collector').catch((err) => {
      logger.error('main', `Failed to restart collector after sleep: ${err}`);
    });
  }
});
