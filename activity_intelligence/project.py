"""项目识别与管理。"""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any

from .models import ProjectConfig

logger = logging.getLogger("activity_intelligence.project")


class ProjectManager:
    """项目识别管理器。"""

    def __init__(self, config_path: Path | None = None):
        self.projects: list[ProjectConfig] = []
        if config_path and config_path.exists():
            self.load_config(config_path)

    def load_config(self, config_path: Path) -> None:
        """从 projects.json 加载项目配置。"""
        try:
            data = json.loads(config_path.read_text(encoding="utf-8"))
            for item in data.get("projects", []):
                self.projects.append(
                    ProjectConfig(
                        name=item["name"],
                        aliases=tuple(item.get("aliases", [])),
                        path_patterns=tuple(item.get("path_patterns", [])),
                        domain_patterns=tuple(item.get("domain_patterns", [])),
                        app_patterns=tuple(item.get("app_patterns", [])),
                    )
                )
            logger.info("Loaded %d project configs", len(self.projects))
        except Exception as exc:
            logger.exception("Failed to load project config: %s", config_path)

    def identify_project(
        self,
        window_title: str = "",
        process_name: str = "",
        url: str = "",
        file_path: str = "",
        hints: list[str] | None = None,
    ) -> str | None:
        """按优先级匹配项目：用户别名 > 文件路径 > 窗口标题/URL > 应用名。"""
        # 1. 用户提示中的别名匹配
        if hints:
            for hint in hints:
                for project in self.projects:
                    if self._match_alias(hint, project):
                        return project.name

        # 2. 文件路径匹配
        if file_path:
            for project in self.projects:
                if self._match_path(file_path, project):
                    return project.name

        # 3. URL 和域名匹配
        if url:
            for project in self.projects:
                if self._match_domain(url, project):
                    return project.name

        # 4. 窗口标题匹配
        if window_title:
            for project in self.projects:
                if self._match_alias(window_title, project):
                    return project.name

        # 5. 应用名匹配
        if process_name:
            for project in self.projects:
                if self._match_app(process_name, project):
                    return project.name

        return None

    def _match_alias(self, text: str, project: ProjectConfig) -> bool:
        lower = text.lower()
        return any(alias.lower() in lower for alias in project.aliases)

    def _match_path(self, file_path: str, project: ProjectConfig) -> bool:
        for pattern in project.path_patterns:
            # 简化模式匹配：将 glob 模式转为正则
            regex = pattern.replace("*", ".*").replace("?", ".")
            if re.search(regex, file_path, re.IGNORECASE):
                return True
        return False

    def _match_domain(self, url: str, project: ProjectConfig) -> bool:
        lower = url.lower()
        return any(d in lower for d in project.domain_patterns)

    def _match_app(self, process_name: str, project: ProjectConfig) -> bool:
        lower = process_name.lower()
        return any(app.lower() in lower for app in project.app_patterns)


__all__ = ["ProjectManager"]
