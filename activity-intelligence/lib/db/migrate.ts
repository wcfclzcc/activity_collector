import postgres from "postgres";

const connectionString = process.env.DATABASE_URL || "postgresql://postgres:pass@localhost:5432/activity_intelligence";

async function main() {
  console.log(`Running migrations on ${connectionString}...`);

  const client = postgres(connectionString);

  // Create tables one by one
  await client`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      question TEXT NOT NULL,
      answer TEXT,
      intent TEXT,
      time_range_start TEXT,
      time_range_end TEXT,
      tool_calls_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending' NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP
    )
  `;

  await client`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      role TEXT NOT NULL,
      type TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_name TEXT,
      tool_input JSONB,
      tool_output JSONB,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    )
  `;

  await client`
    CREATE TABLE IF NOT EXISTS analysis_cache (
      id INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      cache_key TEXT UNIQUE NOT NULL,
      cache_type TEXT NOT NULL,
      input_hash TEXT,
      time_range_start TEXT,
      time_range_end TEXT,
      query_conditions JSONB,
      result JSONB NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      version TEXT DEFAULT '1.0'
    )
  `;

  await client`CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id)`;
  await client`CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON conversations(created_at)`;
  await client`CREATE INDEX IF NOT EXISTS idx_analysis_cache_key ON analysis_cache(cache_key)`;

  await client.end();

  console.log("Migrations completed successfully!");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
