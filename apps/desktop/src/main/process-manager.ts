import { spawn, ChildProcess } from 'child_process';
import treeKill from 'tree-kill';
import { ProcessState, ProcessStatus, TrayIconState } from '../shared/types';
import { Logger } from './logger';

export interface ProcessConfig {
  name: string;
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  maxRestarts?: number;
  restartDelay?: number;
}

export type StatusChangeCallback = (state: ProcessState) => void;

export class ProcessManager {
  private processes: Map<string, ChildProcess> = new Map();
  private states: Map<string, ProcessState> = new Map();
  private restartCounts: Map<string, number> = new Map();
  private startTimes: Map<string, number> = new Map();
  private configs: Map<string, ProcessConfig> = new Map();
  private statusCallbacks: StatusChangeCallback[] = [];
  private _isShuttingDown = false;

  constructor(
    private configsList: ProcessConfig[],
    private logger: Logger,
  ) {
    for (const config of configsList) {
      this.configs.set(config.name, config);
    }
  }

  get isShuttingDown(): boolean {
    return this._isShuttingDown;
  }

  onStatusChange(callback: StatusChangeCallback): void {
    this.statusCallbacks.push(callback);
  }

  private notifyStatusChange(state: ProcessState): void {
    this.states.set(state.name, state);
    for (const cb of this.statusCallbacks) {
      cb(state);
    }
  }

  async start(name: string): Promise<ProcessState> {
    const config = this.configs.get(name);
    if (!config) {
      throw new Error(`Process config not found: ${name}`);
    }

    // If already running, return current state
    const existing = this.processes.get(name);
    if (existing && !existing.killed) {
      return this.getState(name);
    }

    const state: ProcessState = {
      name,
      status: 'starting',
      uptime: 0,
      restartCount: this.restartCounts.get(name) ?? 0,
    };
    this.notifyStatusChange(state);

    return new Promise((resolve, reject) => {
      const child = spawn(config.command, config.args, {
        cwd: config.cwd,
        env: { ...process.env, ...config.env },
        stdio: 'pipe',
        windowsHide: true,
      });

      const startTime = Date.now();
      this.startTimes.set(name, startTime);
      this.processes.set(name, child);

      child.stdout?.on('data', (data) => {
        const msg = data.toString().trim();
        console.log(`[ProcessManager:${name}] stdout: ${msg}`);
        if (msg) {
          this.logger.info(name as 'collector' | 'nextjs', msg);
        }
      });

      child.stderr?.on('data', (data) => {
        const msg = data.toString().trim();
        console.log(`[ProcessManager:${name}] stderr: ${msg}`);
        if (msg) {
          this.logger.warn(name as 'collector' | 'nextjs', msg);
        }
      });

      child.on('error', (error) => {
        console.error(`[ProcessManager] ERROR starting ${name}:`, error.message);
        this.logger.error('main', `Failed to start ${name}: ${error.message}`);
        this.processes.delete(name);
        const errorState: ProcessState = {
          ...state,
          status: 'error',
          lastError: error.message,
          lastErrorTime: Date.now(),
        };
        this.notifyStatusChange(errorState);
        reject(error);
      });

      child.on('exit', (code, signal) => {
        console.log(`[ProcessManager] ${name} exited with code ${code}, signal ${signal}`);
        this.logger.info(
          'main',
          `${name} exited with code ${code}, signal ${signal}`,
        );
        this.processes.delete(name);

        if (!this._isShuttingDown) {
          const current = this.getState(name);
          if (current.status !== 'paused') {
            this.handleRestart(name, config);
          }
        }
      });

      // Consider process started after a short delay
      setTimeout(() => {
        const runningState: ProcessState = {
          name,
          status: 'running',
          pid: child.pid ?? undefined,
          uptime: 0,
          restartCount: this.restartCounts.get(name) ?? 0,
        };
        this.notifyStatusChange(runningState);
        resolve(runningState);
      }, 1000);
    });
  }

  private handleRestart(name: string, config: ProcessConfig): void {
    const maxRestarts = config.maxRestarts ?? 3;
    const baseDelay = config.restartDelay ?? 1000;
    const count = this.restartCounts.get(name) ?? 0;

    if (count >= maxRestarts) {
      this.logger.error(
        'main',
        `${name}: Max restart attempts (${maxRestarts}) reached`,
      );
      const errorState: ProcessState = {
        name,
        status: 'error',
        uptime: 0,
        restartCount: count,
        lastError: `Max restart attempts (${maxRestarts}) reached`,
        lastErrorTime: Date.now(),
      };
      this.notifyStatusChange(errorState);
      return;
    }

    const delay = baseDelay * Math.pow(2, count);
    this.logger.info(
      'main',
      `${name}: Restarting in ${delay}ms (attempt ${count + 1}/${maxRestarts})`,
    );

    setTimeout(() => {
      this.restartCounts.set(name, count + 1);
      this.start(name).catch((err) => {
        this.logger.error('main', `${name} restart failed: ${err}`);
      });
    }, delay);
  }

  async stop(name: string): Promise<void> {
    const child = this.processes.get(name);
    if (!child || child.killed) {
      return;
    }

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        if (child.pid) {
          treeKill(child.pid, 'SIGKILL', () => resolve());
        } else {
          resolve();
        }
      }, 5000);

      child.on('exit', () => {
        clearTimeout(timeout);
        this.processes.delete(name);
        const stoppedState: ProcessState = {
          name,
          status: 'stopped',
          uptime: 0,
          restartCount: this.restartCounts.get(name) ?? 0,
        };
        this.notifyStatusChange(stoppedState);
        resolve();
      });

      if (child.pid) {
        treeKill(child.pid, 'SIGTERM');
      }
    });
  }

  async pause(name: string): Promise<ProcessState> {
    const config = this.configs.get(name);
    if (config) {
      config.maxRestarts = 0; // Prevent auto-restart when pausing
    }
    await this.stop(name);
    const pausedState: ProcessState = {
      name,
      status: 'paused',
      uptime: 0,
      restartCount: 0,
    };
    this.notifyStatusChange(pausedState);
    return pausedState;
  }

  async resume(name: string): Promise<ProcessState> {
    const config = this.configs.get(name);
    if (config) {
      config.maxRestarts = 3; // Restore restart limit
    }
    this.restartCounts.set(name, 0);
    return this.start(name);
  }

  async stopAll(): Promise<void> {
    this._isShuttingDown = true;
    const names = Array.from(this.processes.keys());
    await Promise.all(names.map((name) => this.stop(name)));
  }

  async addProcess(config: ProcessConfig): Promise<void> {
    this.configs.set(config.name, config);
    this.configsList.push(config);
    this.restartCounts.set(config.name, 0);
  }

  getState(name: string): ProcessState {
    return (
      this.states.get(name) ?? {
        name,
        status: 'stopped',
        uptime: 0,
        restartCount: 0,
      }
    );
  }

  getUptime(name: string): number {
    const startTime = this.startTimes.get(name);
    if (!startTime) return 0;
    return Date.now() - startTime;
  }

  isRunning(name: string): boolean {
    const child = this.processes.get(name);
    return child !== undefined && !child.killed;
  }

  getTrayIconState(): TrayIconState {
    const collectorState = this.getState('collector');
    if (collectorState.status === 'error' || collectorState.status === 'stopped') {
      return 'error';
    }
    if (collectorState.status === 'paused') {
      return 'paused';
    }
    return 'running';
  }
}
