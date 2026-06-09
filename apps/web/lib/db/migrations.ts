import type Database from "better-sqlite3";

export function runWebMigrations(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      question TEXT NOT NULL,
      answer TEXT,
      intent TEXT,
      time_range_start TEXT,
      time_range_end TEXT,
      tool_calls_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending' NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      role TEXT NOT NULL,
      type TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_name TEXT,
      tool_input TEXT,
      tool_output TEXT,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS analysis_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cache_key TEXT UNIQUE NOT NULL,
      cache_type TEXT NOT NULL,
      input_hash TEXT,
      time_range_start TEXT,
      time_range_end TEXT,
      query_conditions TEXT,
      result TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      version TEXT DEFAULT '1.0'
    )
  `);

  db.exec(`CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON conversations(created_at)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_analysis_cache_key ON analysis_cache(cache_key)`);
}
