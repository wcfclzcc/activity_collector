/**
 * Development script for Electron app
 *
 * This script:
 * 1. Starts the Next.js dev server (or uses existing standalone build)
 * 2. Compiles TypeScript for the main process
 * 3. Launches Electron pointing to the dev server
 */

import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';
import treeKill from 'tree-kill';

const ELECTRON_DIR = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(ELECTRON_DIR, '../..');
const WEB_DIR = path.resolve(ELECTRON_DIR, '../web');
const COLLECTOR_CONFIG_FILE = 'activity_collector.config.json';
const LOCAL_APP_DATA_DIR_NAME = 'Activity Intelligence';

let nextProcess: ChildProcess | null = null;
let electronProcess: ChildProcess | null = null;

interface CollectorStoragePaths {
  dataRoot: string;
  dbPath: string;
  captureRoot: string;
  logPath: string;
}

interface StartNextDevOptions {
  command?: string;
  args?: string[];
  timeoutMs?: number;
}

function log(prefix: string, message: string) {
  console.log(`[${prefix}] ${message}`);
}

function getAppDataBase(): string {
  if (process.env.APPDATA) {
    return process.env.APPDATA;
  }
  if (process.env.USERPROFILE) {
    return path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
  }
  throw new Error('APPDATA is not set');
}

function getLocalAppDataBase(): string {
  if (process.env.LOCALAPPDATA) {
    return process.env.LOCALAPPDATA;
  }
  if (process.env.USERPROFILE) {
    return path.join(process.env.USERPROFILE, 'AppData', 'Local');
  }
  throw new Error('LOCALAPPDATA is not set');
}

function resolveRuntimePath(value: string | undefined, fallback: string): string {
  const raw = value?.trim() || fallback;
  if (path.isAbsolute(raw)) {
    return path.normalize(raw);
  }
  return path.resolve(PROJECT_ROOT, raw);
}

function inferStorageRootFromPath(value: string | undefined, expectedParts: string[]): string | null {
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

function deriveStoragePaths(dataRoot: string): CollectorStoragePaths {
  return {
    dataRoot,
    dbPath: path.join(dataRoot, 'data', 'activity.sqlite'),
    captureRoot: path.join(dataRoot, 'captures'),
    logPath: path.join(dataRoot, 'logs', 'collector.log'),
  };
}

function loadCollectorStoragePaths(): CollectorStoragePaths {
  const defaultPaths = deriveStoragePaths(PROJECT_ROOT);
  const configPath = path.join(getAppDataBase(), 'Electron', COLLECTOR_CONFIG_FILE);

  if (!fs.existsSync(configPath)) {
    return defaultPaths;
  }

  const config = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
    storage_root?: string;
    db_path?: string;
    capture_root?: string;
    log_path?: string;
  };

  const configuredRoot =
    config.storage_root?.trim()
      ? resolveRuntimePath(config.storage_root, defaultPaths.dataRoot)
      : inferStorageRootFromPath(config.db_path, ['data', 'activity.sqlite']) ??
        inferStorageRootFromPath(config.capture_root, ['captures']) ??
        inferStorageRootFromPath(config.log_path, ['logs', 'collector.log']) ??
        path.join(getLocalAppDataBase(), LOCAL_APP_DATA_DIR_NAME);

  return deriveStoragePaths(configuredRoot);
}

async function findAvailablePort(startPort: number): Promise<number> {
  try {
    await waitForTcpPort(startPort, 250);
    return findAvailablePort(startPort + 1);
  } catch {
    // No process accepted a connection on this port; verify that we can bind it.
  }

  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(startPort, '127.0.0.1', () => {
      const addr = server.address();
      const port = addr && typeof addr === 'object' ? addr.port : startPort;
      server.close(() => resolve(port));
    });
    server.on('error', () => resolve(findAvailablePort(startPort + 1)));
  });
}

function waitForTcpPort(port: number, timeoutMs: number): Promise<void> {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - startTime > timeoutMs) {
        reject(new Error(`Next.js dev server did not listen on 127.0.0.1:${port} within ${timeoutMs}ms`));
        return;
      }

      const socket = new net.Socket();
      socket.setTimeout(1000);
      socket.connect(port, '127.0.0.1', () => {
        socket.destroy();
        resolve();
      });
      socket.on('timeout', () => {
        socket.destroy();
        setTimeout(check, 250);
      });
      socket.on('error', () => {
        socket.destroy();
        setTimeout(check, 250);
      });
    };

    check();
  });
}

async function startNextDev(
  port: number,
  storagePaths: CollectorStoragePaths,
  options: StartNextDevOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    log('next', `Starting Next.js dev server on port ${port}...`);
    log('next', `Using activity database ${storagePaths.dbPath}`);

    const command = options.command ?? 'npx';
    const args = options.args ?? ['next', 'dev', '-p', port.toString()];
    const timeoutMs = options.timeoutMs ?? 30000;
    const recentOutput: string[] = [];
    let settled = false;
    let readyCheckStarted = false;

    const rememberOutput = (message: string) => {
      recentOutput.push(message);
      if (recentOutput.length > 20) {
        recentOutput.shift();
      }
    };

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      callback();
    };

    const fail = (message: string) => {
      finish(() => {
        if (nextProcess?.pid) {
          treeKill(nextProcess.pid, 'SIGTERM');
        }
        reject(new Error(message));
      });
    };

    const confirmReady = () => {
      if (readyCheckStarted) return;
      readyCheckStarted = true;
      waitForTcpPort(port, timeoutMs)
        .then(() => {
          finish(resolve);
        })
        .catch((err) => {
          fail(`${err.message}\nRecent output:\n${recentOutput.join('\n')}`);
        });
    };

    const timeout = setTimeout(() => {
      fail(
        `Next.js dev server was not ready within ${timeoutMs}ms on port ${port}.\nRecent output:\n${recentOutput.join('\n')}`,
      );
    }, timeoutMs);

    nextProcess = spawn(command, args, {
      cwd: WEB_DIR,
      stdio: 'pipe',
      shell: true,
      env: {
        ...process.env,
        ELECTRON_USER_DATA: storagePaths.dataRoot,
        DATABASE_PATH: storagePaths.dbPath,
        CAPTURE_ROOT: storagePaths.captureRoot,
      },
    });

    nextProcess.stdout?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        rememberOutput(msg);
        log('next', msg);
        if (msg.includes('Ready') || msg.includes('ready')) {
          confirmReady();
        }
      }
    });

    nextProcess.stderr?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        rememberOutput(msg);
        log('next', msg);
        if (msg.includes('Another next dev server is already running')) {
          fail(`Next.js refused to start because another dev server is already running.\n${msg}`);
        }
        if (msg.includes('Ready') || msg.includes('ready')) {
          confirmReady();
        }
      }
    });

    nextProcess.on('error', (err) => {
      log('next', `Failed to start: ${err}`);
      fail(`Failed to start Next.js dev server: ${err.message}`);
    });

    nextProcess.on('close', (code, signal) => {
      fail(
        `Next.js dev server exited before listening on port ${port} (code ${code}, signal ${signal}).\nRecent output:\n${recentOutput.join('\n')}`,
      );
    });

  });
}

function compileTypeScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    log('tsc', 'Compiling TypeScript...');

    const tsc = spawn('npx', ['tsc', '--project', path.join(ELECTRON_DIR, 'tsconfig.json')], {
      cwd: ELECTRON_DIR,
      stdio: 'pipe',
      shell: true,
    });

    tsc.stdout?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) log('tsc', msg);
    });

    tsc.stderr?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) log('tsc', msg);
    });

    tsc.on('close', (code) => {
      if (code === 0) {
        log('tsc', 'Compilation successful');
        resolve();
      } else {
        log('tsc', `Compilation failed with code ${code}`);
        reject(new Error(`TypeScript compilation failed`));
      }
    });
  });
}

function startElectron(port: number, storagePaths: CollectorStoragePaths): void {
  log('electron', 'Starting Electron...');

  const mainScript = path.join(ELECTRON_DIR, 'dist', 'main', 'index.js');

  // CRITICAL: Remove ELECTRON_RUN_AS_NODE to prevent Electron from running in Node.js mode
  // VS Code sets this variable because it's an Electron app, but it breaks our Electron app
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  // On Windows with VS Code, ELECTRON_RUN_AS_NODE=1 is injected by VS Code's Electron runtime
  // This MUST be removed or electron will run in Node.js mode (no GUI, no app API)
  // Setting it to empty string or undefined doesn't work - must delete from env object
  delete env.ELECTRON_RUN_AS_NODE;

  // Use direct path to electron.exe to avoid npx wrapper issues
  const electronPath = path.join(ELECTRON_DIR, 'node_modules', 'electron', 'dist', 'electron.exe');

  electronProcess = spawn(electronPath, [mainScript], {
    cwd: ELECTRON_DIR,
    stdio: 'pipe',
    shell: true,
    env: {
      ...env,
      NEXTJS_PORT: port.toString(),
      NODE_ENV: 'development',
      ELECTRON_USER_DATA: storagePaths.dataRoot,
      DATABASE_PATH: storagePaths.dbPath,
      CAPTURE_ROOT: storagePaths.captureRoot,
    },
  });

  electronProcess.stdout?.on('data', (data) => {
    const msg = data.toString().trim();
    if (msg) log('electron', msg);
  });

  electronProcess.stderr?.on('data', (data) => {
    const msg = data.toString().trim();
    if (msg) log('electron', msg);
  });

  electronProcess.on('close', (code) => {
    log('electron', `Exited with code ${code}`);
    cleanup().finally(() => process.exit(code ?? 0));
  });
}

function killProcessTree(child: ChildProcess | null): Promise<void> {
  if (!child?.pid) return Promise.resolve();

  return new Promise((resolve) => {
    treeKill(child.pid!, 'SIGTERM', () => resolve());
  });
}

async function cleanup() {
  const next = nextProcess;
  const electron = electronProcess;
  nextProcess = null;
  electronProcess = null;

  await Promise.all([killProcessTree(next), killProcessTree(electron)]);
}

process.on('SIGINT', () => {
  log('main', 'Shutting down...');
  cleanup().finally(() => process.exit(0));
});

process.on('SIGTERM', () => {
  cleanup().finally(() => process.exit(0));
});

async function main() {
  console.log('=== Activity Intelligence Desktop - Development Mode ===\n');

  // Step 1: Find available port for Next.js
  const port = await findAvailablePort(3002);
  const storagePaths = loadCollectorStoragePaths();
  log('main', `Using port ${port} for Next.js`);
  log('main', `Using storage root ${storagePaths.dataRoot}`);

  // Step 2: Start Next.js dev server
  await startNextDev(port, storagePaths);
  log('main', 'Next.js dev server ready');

  // Step 3: Compile TypeScript
  await compileTypeScript();

  // Step 4: Start Electron
  startElectron(port, storagePaths);
}

if (typeof require !== 'undefined' && require.main === module) {
  main().catch((err) => {
    console.error('Fatal error:', err);
    cleanup().finally(() => process.exit(1));
  });
}

export {
  findAvailablePort,
  startNextDev,
  waitForTcpPort,
  type CollectorStoragePaths,
};
