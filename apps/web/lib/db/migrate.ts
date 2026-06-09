import Database from "better-sqlite3";
import { resolve } from "path";
import { runWebMigrations } from "./migrations";

const dbPath = process.env.DATABASE_PATH || resolve(process.cwd(), "../data/activity.sqlite");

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
