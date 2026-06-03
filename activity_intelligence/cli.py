from __future__ import annotations

import argparse
import sys
from dataclasses import replace
from pathlib import Path

from activity_collector.config import Settings

from .agent import ActivityIntelligenceAgent, AgentPlanningError, LLMConfigurationError, LLMRequestError


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="activity-intelligence")
    parser.add_argument("question", nargs="*", help="自然语言问题，例如：给我 5-18 的日报")
    parser.add_argument("--db-path", type=Path)
    parser.add_argument("--capture-root", type=Path)
    parser.add_argument("--output", type=Path, help="把回答保存到 Markdown 文件")
    parser.add_argument("--llm-provider")
    parser.add_argument("--llm-model")
    parser.add_argument("--llm-base-url")
    parser.add_argument("--llm-api-key-env")
    return parser


def resolve_settings(args: argparse.Namespace) -> Settings:
    settings = Settings.from_env()
    if args.db_path is not None:
        settings = replace(settings, db_path=args.db_path)
    if args.capture_root is not None:
        settings = replace(settings, capture_root=args.capture_root)
    llm = settings.llm
    if args.llm_provider:
        llm = replace(llm, provider=args.llm_provider)
    if args.llm_model:
        llm = replace(llm, model=args.llm_model)
    if args.llm_base_url:
        llm = replace(llm, base_url=args.llm_base_url)
    if args.llm_api_key_env:
        llm = replace(llm, api_key_env=args.llm_api_key_env)
    if llm != settings.llm:
        settings = replace(settings, llm=llm)
    return settings


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    question = " ".join(args.question).strip()
    if not question:
        parser.error("请提供一个自然语言问题，例如：给我 5-18 的日报")
    settings = resolve_settings(args)
    agent = ActivityIntelligenceAgent(
        db_path=settings.db_path,
        capture_root=settings.capture_root,
        llm_settings=settings.llm,
    )
    try:
        result = agent.ask(question)
    except (LLMConfigurationError, LLMRequestError, AgentPlanningError) as exc:
        sys.stderr.buffer.write(f"Activity Intelligence Agent failed: {exc}\n".encode("utf-8"))
        return 1
    sys.stdout.buffer.write(result.answer.encode("utf-8"))
    sys.stdout.buffer.write(b"\n")
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(result.answer, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
