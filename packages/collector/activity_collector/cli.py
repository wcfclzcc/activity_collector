from __future__ import annotations

import argparse
import logging
import sys
from dataclasses import replace
from pathlib import Path

from .collector import ActivityCollector
from .config import Settings
from .db import Database


def init_web_schema(db: Database) -> None:
    db.conn.executescript(
        """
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
        );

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
        );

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
        );

        CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
        CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON conversations(created_at);
        CREATE INDEX IF NOT EXISTS idx_analysis_cache_key ON analysis_cache(cache_key);
        """
    )


def setup_logging(log_path: Path) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    file_handler = logging.FileHandler(log_path, encoding="utf-8")
    console_handler = logging.StreamHandler()
    console_handler.setLevel(logging.WARNING)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s - %(message)s",
        handlers=[file_handler, console_handler],
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="activity-collector")
    parser.add_argument("--db-path", type=Path)
    parser.add_argument("--capture-root", type=Path)
    parser.add_argument("--log-path", type=Path)

    sub = parser.add_subparsers(dest="command", required=True)

    run_parser = sub.add_parser("run", help="start collector")
    run_parser.add_argument("--once", action="store_true", help="run a single poll loop for debugging")

    sub.add_parser("init-db", help="initialize collector database")
    sub.add_parser("init-runtime-db", help="initialize collector and web runtime database")
    return parser


def resolve_settings(args: argparse.Namespace) -> Settings:
    settings = Settings.from_env()
    if args.db_path is not None:
        settings = replace(settings, db_path=args.db_path)
    if args.capture_root is not None:
        settings = replace(settings, capture_root=args.capture_root)
    if args.log_path is not None:
        settings = replace(settings, log_path=args.log_path)
    return settings


def cmd_init_db(db: Database) -> int:
    db.init_schema()
    print(f"initialized database at {db.db_path}")
    return 0


def cmd_init_runtime_db(db: Database) -> int:
    db.init_schema()
    with db.transaction():
        init_web_schema(db)
    print(f"initialized runtime database at {db.db_path}")
    return 0


def cmd_run(db: Database, settings: Settings, once: bool) -> int:
    db.init_schema()
    setup_logging(settings.log_path)
    collector = ActivityCollector(db=db, settings=settings)
    collector.run(once=once)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    settings = resolve_settings(args)

    db = Database(settings.db_path)
    try:
        if args.command == "init-db":
            return cmd_init_db(db)
        if args.command == "init-runtime-db":
            return cmd_init_runtime_db(db)
        if args.command == "run":
            return cmd_run(db, settings, once=bool(args.once))
        parser.error(f"unknown command: {args.command}")
        return 2
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
