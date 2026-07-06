from __future__ import annotations

import json
import os
from dataclasses import dataclass, replace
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
            raise ValueError(f"invalid PID in ignore_pids: {text}") from None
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
                raise ValueError(f"invalid PID in ignore_pids: {item!r}") from None
        return frozenset(parsed)
    raise TypeError("ignore_pids must be a list, string, or null")


def _to_name_set(value: object) -> frozenset[str]:
    if value is None:
        return frozenset()
    if isinstance(value, str):
        return _parse_name_set(value)
    if isinstance(value, list):
        names: set[str] = set()
        for item in value:
            if not isinstance(item, str):
                raise TypeError(f"invalid process name in ignore_process_names: {item!r}")
            text = item.strip().lower()
            if text:
                names.add(text)
        return frozenset(names)
    raise TypeError("ignore_process_names must be a list, string, or null")


def _load_file_config(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    parsed = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(parsed, dict):
        raise TypeError(f"collector config must be a JSON object: {path}")
    return parsed


def _default_config_path() -> Path:
    appdata = os.getenv("APPDATA")
    if appdata:
        return Path(appdata) / "Activity Intelligence" / "activity_collector.config.json"
    userprofile = os.getenv("USERPROFILE")
    if userprofile:
        return Path(userprofile) / "AppData" / "Roaming" / "Activity Intelligence" / "activity_collector.config.json"
    return Path.home() / ".activity-intelligence" / "activity_collector.config.json"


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


def _to_non_negative_int(value: object, *, default: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return parsed if parsed >= 0 else default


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
    data_retention_days: int = 30
    cleanup_interval_sec: int = 86400
    ignore_pids: frozenset[int] = frozenset()
    ignore_process_names: frozenset[str] = frozenset()
    config_path: Path | None = None
    db_path: Path = Path("data/activity.sqlite")
    capture_root: Path = Path("captures")
    log_path: Path = Path("logs/collector.log")

    @property
    def thumb_size(self) -> tuple[int, int]:
        return (self.thumb_width, self.thumb_height)

    @classmethod
    def from_env(cls) -> "Settings":
        _load_dotenv(Path(".env"))
        config_path = Path(os.getenv("ACTIVITY_COLLECTOR_CONFIG_PATH", str(_default_config_path())))
        file_cfg = _load_file_config(config_path)
        capture_cfg = file_cfg.get("capture") if isinstance(file_cfg.get("capture"), dict) else {}
        uia_cfg = file_cfg.get("uia") if isinstance(file_cfg.get("uia"), dict) else {}
        interaction_cfg = file_cfg.get("interaction") if isinstance(file_cfg.get("interaction"), dict) else {}
        storage_root_raw = os.getenv("ACTIVITY_STORAGE_ROOT", file_cfg.get("storage_root"))
        storage_root = Path(storage_root_raw) if storage_root_raw else None
        default_db_path = storage_root / "data" / "activity.sqlite" if storage_root else Path("data/activity.sqlite")
        default_capture_root = storage_root / "captures" if storage_root else Path("captures")
        default_log_path = storage_root / "logs" / "collector.log" if storage_root else Path("logs/collector.log")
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
            data_retention_days=_to_non_negative_int(
                os.getenv("ACTIVITY_DATA_RETENTION_DAYS", file_cfg.get("data_retention_days", 30)),
                default=30,
            ),
            cleanup_interval_sec=_to_positive_int(
                os.getenv("ACTIVITY_CLEANUP_INTERVAL_SEC", file_cfg.get("cleanup_interval_sec", 86400)),
                default=86400,
            ),
            ignore_pids=_to_int_set(file_cfg.get("ignore_pids")),
            ignore_process_names=_to_name_set(file_cfg.get("ignore_process_names")),
            config_path=config_path,
            db_path=Path(os.getenv("ACTIVITY_DB_PATH", file_cfg.get("db_path", default_db_path))),
            capture_root=Path(os.getenv("ACTIVITY_CAPTURE_ROOT", file_cfg.get("capture_root", default_capture_root))),
            log_path=Path(os.getenv("ACTIVITY_LOG_PATH", file_cfg.get("log_path", default_log_path))),
        )

    def reload_filter_config(self) -> "Settings":
        if self.config_path is None:
            raise RuntimeError("collector config path is not set")
        file_cfg = _load_file_config(self.config_path)
        return replace(
            self,
            data_retention_days=_to_non_negative_int(file_cfg.get("data_retention_days"), default=self.data_retention_days),
            cleanup_interval_sec=_to_positive_int(file_cfg.get("cleanup_interval_sec"), default=self.cleanup_interval_sec),
            ignore_pids=_to_int_set(file_cfg.get("ignore_pids")),
            ignore_process_names=_to_name_set(file_cfg.get("ignore_process_names")),
        )
