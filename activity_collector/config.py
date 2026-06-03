from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any


def _parse_int_set(raw: str) -> frozenset[int]:
    values: set[int] = set()
    for part in raw.split(","):
        text = part.strip()
        if not text:
            continue
        try:
            values.add(int(text))
        except ValueError:
            continue
    return frozenset(values)


def _parse_name_set(raw: str) -> frozenset[str]:
    return frozenset(part.strip().lower() for part in raw.split(",") if part.strip())


def _to_int_set(value: object) -> frozenset[int]:
    if value is None:
        return frozenset()
    if isinstance(value, str):
        return _parse_int_set(value)
    if isinstance(value, list):
        parsed: set[int] = set()
        for item in value:
            try:
                parsed.add(int(item))
            except (TypeError, ValueError):
                continue
        return frozenset(parsed)
    return frozenset()


def _to_name_set(value: object) -> frozenset[str]:
    if value is None:
        return frozenset()
    if isinstance(value, str):
        return _parse_name_set(value)
    if isinstance(value, list):
        return frozenset(str(item).strip().lower() for item in value if str(item).strip())
    return frozenset()


def _load_file_config(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for raw_line in lines:
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if not key or key in os.environ:
            continue
        os.environ[key] = _strip_dotenv_value(value.strip())


def _to_bool(value: object, *, default: bool) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value != 0
    if isinstance(value, str):
        text = value.strip().lower()
        if text in {"1", "true", "yes", "on"}:
            return True
        if text in {"0", "false", "no", "off"}:
            return False
    return default


def _strip_dotenv_value(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        value = value[1:-1]
    return value.replace("\\n", "\n").replace("\\r", "\r").replace("\\t", "\t")


def _to_positive_int(value: object, *, default: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return parsed if parsed > 0 else default


def _to_bounded_int(value: object, *, default: int, minimum: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        parsed = default
    return max(minimum, min(parsed, maximum))


def _to_bounded_float(value: object, *, default: float, minimum: float, maximum: float) -> float:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        parsed = default
    return max(minimum, min(parsed, maximum))


@dataclass(frozen=True)
class LLMSettings:
    provider: str = "openai_compatible"
    model: str = ""
    base_url: str = ""
    api_key_env: str = "OPENAI_API_KEY"
    timeout_sec: float = 60.0
    max_retries: int = 2
    temperature: float = 0.2
    max_tool_rounds: int = 4


@dataclass(frozen=True)
class Settings:
    poll_interval: float = 0.5
    capture_interval: int = 60
    hash_threshold: int = 6
    thumb_width: int = 480
    thumb_height: int = 270
    jpeg_quality: int = 75
    capture_scale_ratio: float = 1.0
    uia_enabled: int = 1
    uia_timeout_ms: int = 350
    uia_max_nodes: int = 800
    uia_min_content_area_ratio: float = 0.25
    uia_detector_version: str = "uia_v1"
    interaction_enabled: int = 1
    interaction_mouse_move_enabled: int = 1
    interaction_mouse_click_enabled: int = 1
    interaction_mouse_scroll_enabled: int = 1
    interaction_keyboard_enabled: int = 1
    interaction_focus_enabled: int = 1
    interaction_mouse_move_min_interval_ms: int = 250
    interaction_keyboard_capture_text: int = 1
    interaction_flush_interval_sec: float = 1.0
    interaction_max_batch_size: int = 200
    ignore_pids: frozenset[int] = frozenset()
    ignore_process_names: frozenset[str] = frozenset()
    db_path: Path = Path("data/activity.sqlite")
    capture_root: Path = Path("captures")
    log_path: Path = Path("logs/collector.log")
    llm: LLMSettings = LLMSettings()

    @property
    def thumb_size(self) -> tuple[int, int]:
        return (self.thumb_width, self.thumb_height)

    @classmethod
    def from_env(cls) -> "Settings":
        _load_dotenv(Path(".env"))
        config_path = Path(os.getenv("ACTIVITY_COLLECTOR_CONFIG_PATH", "activity_collector.config.json"))
        file_cfg = _load_file_config(config_path)
        capture_cfg = file_cfg.get("capture") if isinstance(file_cfg.get("capture"), dict) else {}
        uia_cfg = file_cfg.get("uia") if isinstance(file_cfg.get("uia"), dict) else {}
        interaction_cfg = file_cfg.get("interaction") if isinstance(file_cfg.get("interaction"), dict) else {}
        llm_cfg = file_cfg.get("llm") if isinstance(file_cfg.get("llm"), dict) else {}
        llm_settings = LLMSettings(
            provider=str(os.getenv("ACTIVITY_LLM_PROVIDER", llm_cfg.get("provider", "openai_compatible"))),
            model=str(os.getenv("ACTIVITY_LLM_MODEL", llm_cfg.get("model", ""))),
            base_url=str(os.getenv("ACTIVITY_LLM_BASE_URL", llm_cfg.get("base_url", ""))),
            api_key_env=str(os.getenv("ACTIVITY_LLM_API_KEY_ENV", llm_cfg.get("api_key_env", "OPENAI_API_KEY"))),
            timeout_sec=_to_bounded_float(
                os.getenv("ACTIVITY_LLM_TIMEOUT_SEC", llm_cfg.get("timeout_sec", 60.0)),
                default=60.0,
                minimum=1.0,
                maximum=1200.0,
            ),
            max_retries=_to_bounded_int(
                os.getenv("ACTIVITY_LLM_MAX_RETRIES", llm_cfg.get("max_retries", 2)),
                default=2,
                minimum=0,
                maximum=10,
            ),
            temperature=_to_bounded_float(
                os.getenv("ACTIVITY_LLM_TEMPERATURE", llm_cfg.get("temperature", 0.2)),
                default=0.2,
                minimum=0.0,
                maximum=2.0,
            ),
            max_tool_rounds=_to_positive_int(
                os.getenv("ACTIVITY_LLM_MAX_TOOL_ROUNDS", llm_cfg.get("max_tool_rounds", 4)),
                default=4,
            ),
        )

        return cls(
            poll_interval=float(os.getenv("ACTIVITY_POLL_INTERVAL", file_cfg.get("poll_interval", 0.5))),
            capture_interval=_to_positive_int(
                os.getenv("ACTIVITY_CAPTURE_INTERVAL", capture_cfg.get("interval_sec", 60)),
                default=60,
            ),
            hash_threshold=int(os.getenv("ACTIVITY_HASH_THRESHOLD", file_cfg.get("hash_threshold", 6))),
            thumb_width=int(os.getenv("ACTIVITY_THUMB_WIDTH", file_cfg.get("thumb_width", 480))),
            thumb_height=int(os.getenv("ACTIVITY_THUMB_HEIGHT", file_cfg.get("thumb_height", 270))),
            jpeg_quality=_to_bounded_int(
                os.getenv("ACTIVITY_JPEG_QUALITY", capture_cfg.get("jpeg_quality", 75)),
                default=75,
                minimum=40,
                maximum=95,
            ),
            capture_scale_ratio=_to_bounded_float(
                os.getenv("ACTIVITY_CAPTURE_SCALE_RATIO", capture_cfg.get("scale_ratio", 1.0)),
                default=1.0,
                minimum=0.7,
                maximum=1.0,
            ),
            uia_enabled=int(_to_bool(os.getenv("ACTIVITY_UIA_ENABLED", uia_cfg.get("enabled", True)), default=True)),
            uia_timeout_ms=int(os.getenv("ACTIVITY_UIA_TIMEOUT_MS", uia_cfg.get("timeout_ms", 350))),
            uia_max_nodes=int(os.getenv("ACTIVITY_UIA_MAX_NODES", uia_cfg.get("max_nodes", 800))),
            uia_min_content_area_ratio=float(
                os.getenv("ACTIVITY_UIA_MIN_CONTENT_AREA_RATIO", uia_cfg.get("min_content_area_ratio", 0.25))
            ),
            uia_detector_version=str(
                os.getenv("ACTIVITY_UIA_DETECTOR_VERSION", uia_cfg.get("detector_version", "uia_v1"))
            ),
            interaction_enabled=int(
                _to_bool(os.getenv("ACTIVITY_INTERACTION_ENABLED", interaction_cfg.get("enabled", True)), default=True)
            ),
            interaction_mouse_move_enabled=int(
                _to_bool(
                    os.getenv("ACTIVITY_INTERACTION_MOUSE_MOVE_ENABLED", interaction_cfg.get("mouse_move_enabled", True)),
                    default=True,
                )
            ),
            interaction_mouse_click_enabled=int(
                _to_bool(
                    os.getenv("ACTIVITY_INTERACTION_MOUSE_CLICK_ENABLED", interaction_cfg.get("mouse_click_enabled", True)),
                    default=True,
                )
            ),
            interaction_mouse_scroll_enabled=int(
                _to_bool(
                    os.getenv("ACTIVITY_INTERACTION_MOUSE_SCROLL_ENABLED", interaction_cfg.get("mouse_scroll_enabled", True)),
                    default=True,
                )
            ),
            interaction_keyboard_enabled=int(
                _to_bool(
                    os.getenv("ACTIVITY_INTERACTION_KEYBOARD_ENABLED", interaction_cfg.get("keyboard_enabled", True)),
                    default=True,
                )
            ),
            interaction_focus_enabled=int(
                _to_bool(
                    os.getenv("ACTIVITY_INTERACTION_FOCUS_ENABLED", interaction_cfg.get("focus_enabled", True)),
                    default=True,
                )
            ),
            interaction_mouse_move_min_interval_ms=_to_positive_int(
                os.getenv(
                    "ACTIVITY_INTERACTION_MOUSE_MOVE_MIN_INTERVAL_MS",
                    interaction_cfg.get("mouse_move_min_interval_ms", 250),
                ),
                default=250,
            ),
            interaction_keyboard_capture_text=int(
                _to_bool(
                    os.getenv(
                        "ACTIVITY_INTERACTION_KEYBOARD_CAPTURE_TEXT",
                        interaction_cfg.get("keyboard_capture_text", True),
                    ),
                    default=True,
                )
            ),
            interaction_flush_interval_sec=_to_bounded_float(
                os.getenv(
                    "ACTIVITY_INTERACTION_FLUSH_INTERVAL_SEC",
                    interaction_cfg.get("flush_interval_sec", 1.0),
                ),
                default=1.0,
                minimum=0.1,
                maximum=60.0,
            ),
            interaction_max_batch_size=_to_positive_int(
                os.getenv(
                    "ACTIVITY_INTERACTION_MAX_BATCH_SIZE",
                    interaction_cfg.get("max_batch_size", 200),
                ),
                default=200,
            ),
            ignore_pids=_to_int_set(file_cfg.get("ignore_pids")),
            ignore_process_names=_to_name_set(file_cfg.get("ignore_process_names")),
            db_path=Path(os.getenv("ACTIVITY_DB_PATH", file_cfg.get("db_path", "data/activity.sqlite"))),
            capture_root=Path(os.getenv("ACTIVITY_CAPTURE_ROOT", file_cfg.get("capture_root", "captures"))),
            log_path=Path(os.getenv("ACTIVITY_LOG_PATH", file_cfg.get("log_path", "logs/collector.log"))),
            llm=llm_settings,
        )
