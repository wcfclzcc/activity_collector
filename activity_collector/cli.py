from __future__ import annotations

import argparse
import logging
import sys
from dataclasses import replace
from pathlib import Path

from activity_intelligence0 import ActivityIntelligenceAgent
from activity_intelligence0.agent import AgentPlanningError, LLMConfigurationError, LLMRequestError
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

    ask_parser = sub.add_parser("ask", help="ask the activity intelligence agent")
    ask_parser.add_argument("question", nargs="+", help="natural-language activity question")
    ask_parser.add_argument("--output", type=Path, help="write the answer to a markdown file")
    ask_parser.add_argument("--llm-provider")
    ask_parser.add_argument("--llm-model")
    ask_parser.add_argument("--llm-base-url")
    ask_parser.add_argument("--llm-api-key-env")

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
    llm = settings.llm
    if getattr(args, "llm_provider", None):
        llm = replace(llm, provider=args.llm_provider)
    if getattr(args, "llm_model", None):
        llm = replace(llm, model=args.llm_model)
    if getattr(args, "llm_base_url", None):
        llm = replace(llm, base_url=args.llm_base_url)
    if getattr(args, "llm_api_key_env", None):
        llm = replace(llm, api_key_env=args.llm_api_key_env)
    if llm != settings.llm:
        settings = replace(settings, llm=llm)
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


def cmd_ask(settings: Settings, question: str, output: Path | None) -> int:
    setup_logging(settings.log_path)
    logger = logging.getLogger("activity_collector.cli")
    logger.info("ask command started question_length=%s output=%s", len(question), output)
    agent = ActivityIntelligenceAgent(
        db_path=settings.db_path,
        capture_root=settings.capture_root,
        llm_settings=settings.llm,
    )
    try:
        result = agent.ask(question)
    except (LLMConfigurationError, LLMRequestError, AgentPlanningError) as exc:
        logger.exception("ask command failed")
        sys.stderr.buffer.write(f"Activity Intelligence Agent failed: {exc}\n".encode("utf-8"))
        return 1
    sys.stdout.buffer.write(result.answer.encode("utf-8"))
    sys.stdout.buffer.write(b"\n")
    if output is not None:
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(result.answer, encoding="utf-8")
        logger.info("ask command wrote output path=%s", output)
    logger.info("ask command finished answer_length=%s", len(result.answer))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    settings = resolve_settings(args)
    if args.command == "ask":
        return cmd_ask(settings, " ".join(args.question), args.output)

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
