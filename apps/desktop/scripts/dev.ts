/**
 * Development script for Electron app
 *
 * This script:
 * 1. Starts the Next.js dev server (or uses existing standalone build)
 * 2. Compiles TypeScript for the main process
 * 3. Launches Electron pointing to the dev server
 */

import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import fs from 'fs';

const ELECTRON_DIR = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(ELECTRON_DIR, '../..');
const WEB_DIR = path.resolve(ELECTRON_DIR, '../web');

let nextProcess: ChildProcess | null = null;
let electronProcess: ChildProcess | null = null;

function log(prefix: string, message: string) {
  console.log(`[${prefix}] ${message}`);
}

async function findAvailablePort(startPort: number): Promise<number> {
  const net = require('net');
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

async function startNextDev(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    log('next', `Starting Next.js dev server on port ${port}...`);

    nextProcess = spawn('npx', ['next', 'dev', '-p', port.toString()], {
      cwd: WEB_DIR,
      stdio: 'pipe',
      shell: true,
    });

    nextProcess.stdout?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) log('next', msg);
      // Wait for "Ready" message
      if (msg.includes('Ready') || msg.includes('ready')) {
        resolve();
      }
    });

    nextProcess.stderr?.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) log('next', msg);
    });

    nextProcess.on('error', (err) => {
      log('next', `Failed to start: ${err}`);
      reject(err);
    });

    // Timeout after 30 seconds
    setTimeout(() => resolve(), 30000);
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

function startElectron(port: number): void {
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
      ELECTRON_USER_DATA: PROJECT_ROOT,
      DATABASE_PATH: path.join(PROJECT_ROOT, 'data', 'activity.sqlite'),
      CAPTURE_ROOT: path.join(PROJECT_ROOT, 'captures'),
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
    cleanup();
    process.exit(code ?? 0);
  });
}

function cleanup() {
  if (nextProcess) {
    nextProcess.kill();
    nextProcess = null;
  }
  if (electronProcess) {
    electronProcess.kill();
    electronProcess = null;
  }
}

process.on('SIGINT', () => {
  log('main', 'Shutting down...');
  cleanup();
  process.exit(0);
});

process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});

async function main() {
  console.log('=== Activity Intelligence Desktop - Development Mode ===\n');

  // Step 1: Find available port for Next.js
  const port = await findAvailablePort(3000);
  log('main', `Using port ${port} for Next.js`);

  // Step 2: Start Next.js dev server
  try {
    await startNextDev(port);
    log('main', 'Next.js dev server ready');
  } catch (err) {
    log('main', `Warning: Next.js may not be fully ready: ${err}`);
  }

  // Step 3: Compile TypeScript
  try {
    await compileTypeScript();
  } catch (err) {
    log('main', `Warning: TypeScript compilation had issues: ${err}`);
  }

  // Step 4: Start Electron
  startElectron(port);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  cleanup();
  process.exit(1);
});
