import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { resolve, join, dirname } from "path";
import { existsSync, mkdirSync } from "fs";
import { runWebMigrations } from "./migrations";

let db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let sqlite: Database.Database | null = null;

function getDefaultDbPath(): string {
  // Electron 通过环境变量传递已解析的数据根目录。
  const electronDataRoot = process.env.ELECTRON_USER_DATA;
  if (electronDataRoot) {
    const dataDir = join(electronDataRoot, "data");
    if (!existsSync(dataDir)) {
      mkdirSync(dataDir, { recursive: true });
    }
    return join(dataDir, "activity.sqlite");
  }

  // 开发模式或非 Electron 环境，使用相对路径。
  return resolve(process.cwd(), "../data/activity.sqlite");
}

export function getDb() {
  if (db) return db;

  const dbPath = process.env.DATABASE_PATH || getDefaultDbPath();

  // 确保数据库目录存在
  const dir = dirname(dbPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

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
