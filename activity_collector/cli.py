from __future__ import annotations

import argparse
from dataclasses import replace
from pathlib import Path

from .agent import ActivityCollector, setup_logging
from .config import Settings
from .db import Database


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="activity-collector")
    parser.add_argument("--db-path", type=Path)
    parser.add_argument("--capture-root", type=Path)
    parser.add_argument("--log-path", type=Path)

    sub = parser.add_subparsers(dest="command", required=True)

    run_parser = sub.add_parser("run", help="start collector")
    run_parser.add_argument("--once", action="store_true", help="run a single poll loop for debugging")

    sub.add_parser("init-db", help="initialize collector database")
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
        if args.command == "run":
            return cmd_run(db, settings, once=bool(args.once))
        parser.error(f"unknown command: {args.command}")
        return 2
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
