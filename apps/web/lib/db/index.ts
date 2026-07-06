import { existsSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { requireExistingFileEnv } from "../runtime-config";
import { runWebMigrations } from "./migrations";
import * as schema from "./schema";

let db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let sqlite: Database.Database | null = null;

function getDefaultDbPath(): string {
  // Electron 通过环境变量传递已解析的数据根目录。
  const electronDataRoot = process.env.ELECTRON_USER_DATA;
  if (electronDataRoot) {
    const dbPath = join(electronDataRoot, "data", "activity.sqlite");
    if (!existsSync(dbPath)) {
      throw new Error(`ELECTRON_USER_DATA does not contain activity database: ${dbPath}`);
    }
    return dbPath;
  }

  return requireExistingFileEnv("DATABASE_PATH");
}

export function getDb() {
  if (db) return db;

  const dbPath = process.env.DATABASE_PATH
    ? requireExistingFileEnv("DATABASE_PATH")
    : getDefaultDbPath();

  sqlite = new Database(dbPath);

  // 启用 WAL 模式，支持更好的并发读写
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  runWebMigrations(sqlite);

  db = drizzle(sqlite, { schema });
  return db;
}

// 用于 repository.ts 的原始 SQLite 连接
export function getRawDb(): Database.Database {
  if (sqlite) return sqlite;
  getDb(); // 确保初始化
  return sqlite!;
}
