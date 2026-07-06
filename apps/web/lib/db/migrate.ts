import Database from "better-sqlite3";
import { loadProjectEnvConfig, requireExistingFileEnv } from "../runtime-config";
import { runWebMigrations } from "./migrations";

loadProjectEnvConfig();

const dbPath = requireExistingFileEnv("DATABASE_PATH");

function main() {
  console.log(`Running migrations on ${dbPath}...`);
  const db = new Database(dbPath);

  // 启用 WAL 模式，支持更好的并发读写
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");

  runWebMigrations(db);

  db.close();

  console.log("Migrations completed successfully!");
}

main();
