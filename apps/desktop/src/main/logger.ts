import fs from 'fs';
import path from 'path';
import { LogEntry } from '../shared/types';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

export class Logger {
  private logDir: string;
  private logStream: fs.WriteStream | null = null;
  private minLevel: LogLevel;
  private recentLogs: LogEntry[] = [];
  private maxRecentLogs = 1000;

  constructor(logDir: string, level: LogLevel = 'info') {
    this.logDir = logDir;
    this.minLevel = level;
    this.ensureLogDir();
    this.openLogStream();
  }

  private ensureLogDir(): void {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  private openLogStream(): void {
    const logFile = path.join(this.logDir, 'main.log');
    this.logStream = fs.createWriteStream(logFile, { flags: 'a' });
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVELS[level] >= LOG_LEVELS[this.minLevel];
  }

  private formatEntry(entry: LogEntry): string {
    const date = new Date(entry.timestamp);
    const timeStr = date.toISOString();
    return `[${timeStr}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}\n`;
  }

  private write(entry: LogEntry): void {
    // Add to recent logs buffer
    this.recentLogs.push(entry);
    if (this.recentLogs.length > this.maxRecentLogs) {
      this.recentLogs.shift();
    }

    // Write to file
    if (this.logStream) {
      this.logStream.write(this.formatEntry(entry));
    }
  }

  debug(source: LogEntry['source'], message: string, details?: unknown): void {
    if (!this.shouldLog('debug')) return;
    this.write({ timestamp: Date.now(), level: 'debug', source, message, details });
  }

  info(source: LogEntry['source'], message: string, details?: unknown): void {
    if (!this.shouldLog('info')) return;
    this.write({ timestamp: Date.now(), level: 'info', source, message, details });
  }

  warn(source: LogEntry['source'], message: string, details?: unknown): void {
    if (!this.shouldLog('warn')) return;
    this.write({ timestamp: Date.now(), level: 'warn', source, message, details });
  }

  error(source: LogEntry['source'], message: string, details?: unknown): void {
    if (!this.shouldLog('error')) return;
    this.write({ timestamp: Date.now(), level: 'error', source, message, details });
  }

  getRecent(count: number = 100): LogEntry[] {
    return this.recentLogs.slice(-count);
  }

  close(): void {
    if (this.logStream) {
      this.logStream.end();
      this.logStream = null;
    }
  }
}
