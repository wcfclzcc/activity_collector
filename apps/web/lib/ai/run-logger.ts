import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { nanoid } from "nanoid";

export type AgentLogLevel = "info" | "warn" | "error";

export interface AgentRunLogger {
  runId: string;
  logPath: string;
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, error: unknown, data?: Record<string, unknown>): void;
}

interface AgentLogEntry {
  ts: string;
  level: AgentLogLevel;
  runId: string;
  event: string;
  data?: Record<string, unknown>;
  error?: SerializedError;
}

interface SerializedError {
  name?: string;
  message: string;
  stack?: string;
  cause?: unknown;
}

function localAppDataRoot() {
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) return localAppData;

  const userProfile = process.env.USERPROFILE;
  if (userProfile) return path.join(userProfile, "AppData", "Local");

  return os.tmpdir();
}

export function getAgentLogRoot() {
  const dataRoot =
    process.env.ELECTRON_USER_DATA?.trim() ||
    path.join(localAppDataRoot(), "Activity Intelligence");
  return path.join(dataRoot, "logs", "agent-runs");
}

export function createAgentRunLogger(conversationId: string): AgentRunLogger {
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${nanoid(8)}`;
  const logRoot = getAgentLogRoot();
  fs.mkdirSync(logRoot, { recursive: true });
  const logPath = path.join(logRoot, `${conversationId}-${runId}.jsonl`);

  const write = (entry: Omit<AgentLogEntry, "ts" | "runId">) => {
    const payload: AgentLogEntry = {
      ts: new Date().toISOString(),
      runId,
      ...entry,
    };
    fs.appendFileSync(logPath, `${JSON.stringify(payload)}\n`, "utf-8");
  };

  return {
    runId,
    logPath,
    info(event, data) {
      write({ level: "info", event, data: sanitizeData(data) });
    },
    warn(event, data) {
      write({ level: "warn", event, data: sanitizeData(data) });
    },
    error(event, error, data) {
      write({
        level: "error",
        event,
        data: sanitizeData(data),
        error: serializeError(error),
      });
    },
  };
}

export async function logStage<T>(
  logger: AgentRunLogger,
  event: string,
  data: Record<string, unknown>,
  work: () => Promise<T>,
): Promise<T> {
  const startedAt = Date.now();
  logger.info(`${event}:start`, data);
  try {
    const result = await work();
    logger.info(`${event}:success`, { ...data, elapsedMs: Date.now() - startedAt });
    return result;
  } catch (error) {
    logger.error(`${event}:error`, error, { ...data, elapsedMs: Date.now() - startedAt });
    throw error;
  }
}

export function summarizeQuestion(question: string) {
  const text = question.replace(/\s+/g, " ").trim();
  return text.length > 160 ? `${text.slice(0, 160)}...` : text;
}

function sanitizeData(data: Record<string, unknown> | undefined) {
  if (!data) return undefined;
  return compactValue(redactKeys(data), 0) as Record<string, unknown>;
}

function redactKeys(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(redactKeys);

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => {
      if (/api[_-]?key|token|authorization|password|secret/i.test(key)) {
        return [key, "[redacted]"];
      }
      return [key, redactKeys(item)];
    }),
  );
}

function compactValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}...` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => compactValue(item, depth + 1));
  if (depth >= 4) return "[object]";

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 40)
      .map(([key, item]) => [key, compactValue(item, depth + 1)]),
  );
}

export function serializeError(error: unknown): SerializedError {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      cause: error.cause ? serializeError(error.cause) : undefined,
    };
  }
  return { message: String(error) };
}
