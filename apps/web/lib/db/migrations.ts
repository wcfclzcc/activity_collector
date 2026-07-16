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

  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      classification_status TEXT DEFAULT 'auto' NOT NULL,
      confidence REAL DEFAULT 0 NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT,
      last_seen_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_aliases (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      alias TEXT NOT NULL,
      source TEXT NOT NULL,
      classification_status TEXT DEFAULT 'auto' NOT NULL,
      confidence REAL DEFAULT 0 NOT NULL,
      metadata_json TEXT,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id),
      title TEXT NOT NULL,
      status TEXT DEFAULT 'discovered' NOT NULL,
      classification_status TEXT DEFAULT 'auto' NOT NULL,
      confidence REAL DEFAULT 0 NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT,
      last_seen_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_summaries (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL UNIQUE,
      summary TEXT NOT NULL,
      activity_start TEXT NOT NULL,
      activity_end TEXT NOT NULL,
      raw_events_count INTEGER NOT NULL,
      interaction_events_count INTEGER NOT NULL,
      frames_count INTEGER NOT NULL,
      model TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS project_memory (
      project_id TEXT PRIMARY KEY REFERENCES projects(id),
      summary TEXT NOT NULL,
      status TEXT NOT NULL,
      last_update_date TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now')) NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS project_annotations (
      project_id TEXT PRIMARY KEY REFERENCES projects(id),
      display_name TEXT,
      status TEXT,
      summary TEXT,
      aliases_json TEXT NOT NULL DEFAULT '[]',
      correction_note TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT DEFAULT (datetime('now')) NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS task_memory (
      task_id TEXT PRIMARY KEY REFERENCES tasks(id),
      summary TEXT NOT NULL,
      status TEXT NOT NULL,
      last_update_date TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now')) NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS project_updates (
      id TEXT PRIMARY KEY,
      daily_summary_id TEXT NOT NULL REFERENCES daily_summaries(id),
      project_id TEXT NOT NULL REFERENCES projects(id),
      date TEXT NOT NULL,
      summary TEXT NOT NULL,
      progress TEXT NOT NULL,
      implementation_points_json TEXT NOT NULL,
      blockers_json TEXT NOT NULL,
      classification_status TEXT DEFAULT 'auto' NOT NULL,
      confidence REAL DEFAULT 0 NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL,
      updated_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS task_updates (
      id TEXT PRIMARY KEY,
      daily_summary_id TEXT NOT NULL REFERENCES daily_summaries(id),
      task_id TEXT NOT NULL REFERENCES tasks(id),
      project_id TEXT NOT NULL REFERENCES projects(id),
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      classification_status TEXT DEFAULT 'auto' NOT NULL,
      confidence REAL DEFAULT 0 NOT NULL,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS memory_evidence_refs (
      id TEXT PRIMARY KEY,
      memory_type TEXT NOT NULL,
      memory_id TEXT NOT NULL,
      source_table TEXT NOT NULL,
      source_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      title TEXT NOT NULL,
      content_preview TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT DEFAULT (datetime('now')) NOT NULL
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS memory_runs (
      id TEXT PRIMARY KEY,
      run_type TEXT NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      error TEXT,
      stats_json TEXT
    )
  `);

  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_entity_aliases_unique ON entity_aliases(entity_type, alias)`,
  );
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_project_title ON tasks(project_id, title)`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_project_updates_project_date ON project_updates(project_id, date)`,
  );
  db.exec(`CREATE INDEX IF NOT EXISTS idx_task_updates_task_date ON task_updates(task_id, date)`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_memory_evidence_memory ON memory_evidence_refs(memory_type, memory_id)`,
  );
  db.exec(`CREATE INDEX IF NOT EXISTS idx_memory_runs_date_status ON memory_runs(date, status)`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_project_annotations_updated ON project_annotations(updated_at)`,
  );
}
