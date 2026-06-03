"""工具结果缓存管理。"""

from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

logger = logging.getLogger("activity_intelligence.cache")


class CacheManager:
    """SQLite 工具结果缓存管理器。"""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def create_cache_table(self) -> None:
        """创建缓存表（如果不存在）。"""
        with self._connect() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS tool_result_cache (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cache_key TEXT NOT NULL UNIQUE,
                    tool_name TEXT NOT NULL,
                    input_hash TEXT NOT NULL,
                    time_range_start TEXT,
                    time_range_end TEXT,
                    query_conditions_json TEXT,
                    result_json TEXT NOT NULL,
                    source_data_version TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    expires_at TEXT,
                    hit_count INTEGER NOT NULL DEFAULT 0
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_tool_cache_key ON tool_result_cache(cache_key)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_tool_cache_tool_name ON tool_result_cache(tool_name)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_tool_cache_expires ON tool_result_cache(expires_at)")
            conn.commit()

    @staticmethod
    def generate_cache_key(
        tool_name: str,
        input_data: dict[str, Any],
        time_range_start: str | None = None,
        time_range_end: str | None = None,
        conditions: dict[str, Any] | None = None,
    ) -> str:
        """计算 SHA1 缓存键。"""
        input_hash = hashlib.sha1(
            json.dumps(input_data, sort_keys=True, ensure_ascii=False).encode()
        ).hexdigest()
        key_data = {
            "tool_name": tool_name,
            "input_hash": input_hash,
            "time_range": [time_range_start or "", time_range_end or ""],
            "conditions": sorted((conditions or {}).items()),
        }
        return hashlib.sha1(
            json.dumps(key_data, sort_keys=True, ensure_ascii=False).encode()
        ).hexdigest()

    def fetch(self, cache_key: str) -> dict[str, Any] | None:
        """查询缓存，命中则返回结果并更新命中次数。"""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT result_json, expires_at FROM tool_result_cache WHERE cache_key = ?",
                (cache_key,),
            ).fetchone()
            if row is None:
                return None
            if row["expires_at"]:
                try:
                    expires = datetime.fromisoformat(row["expires_at"])
                    if expires < datetime.now():
                        return None
                except ValueError:
                    pass
            conn.execute(
                "UPDATE tool_result_cache SET hit_count = hit_count + 1 WHERE cache_key = ?",
                (cache_key,),
            )
            conn.commit()
            return json.loads(row["result_json"])

    def upsert(
        self,
        cache_key: str,
        tool_name: str,
        result: dict[str, Any],
        input_hash: str = "",
        time_range_start: str | None = None,
        time_range_end: str | None = None,
        conditions: dict[str, Any] | None = None,
        source_data_version: str | None = None,
        ttl_seconds: int | None = None,
    ) -> None:
        """写入或更新缓存条目。"""
        now = datetime.now().isoformat()
        expires = (datetime.now() + timedelta(seconds=ttl_seconds)).isoformat() if ttl_seconds else None
        conditions_json = json.dumps(conditions or {}, ensure_ascii=False)
        result_json = json.dumps(result, ensure_ascii=False, default=str)
        with self._connect() as conn:
            conn.execute(
                """INSERT INTO tool_result_cache
                   (cache_key, tool_name, input_hash, time_range_start, time_range_end,
                    query_conditions_json, result_json, source_data_version,
                    created_at, updated_at, expires_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(cache_key) DO UPDATE SET
                       result_json = excluded.result_json,
                       source_data_version = excluded.source_data_version,
                       updated_at = excluded.updated_at,
                       expires_at = excluded.expires_at""",
                (cache_key, tool_name, input_hash, time_range_start, time_range_end,
                 conditions_json, result_json, source_data_version, now, now, expires),
            )
            conn.commit()

    def invalidate(self, cache_key: str) -> None:
        """删除指定缓存条目。"""
        with self._connect() as conn:
            conn.execute("DELETE FROM tool_result_cache WHERE cache_key = ?", (cache_key,))
            conn.commit()

    def invalidate_by_tool(self, tool_name: str) -> int:
        """按工具名删除所有缓存条目，返回删除数量。"""
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM tool_result_cache WHERE tool_name = ?", (tool_name,)
            )
            conn.commit()
            return cursor.rowcount

    def cleanup_expired(self) -> int:
        """清理过期缓存条目，返回删除数量。"""
        now = datetime.now().isoformat()
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM tool_result_cache WHERE expires_at IS NOT NULL AND expires_at < ?",
                (now,),
            )
            conn.commit()
            return cursor.rowcount


__all__ = ["CacheManager"]
