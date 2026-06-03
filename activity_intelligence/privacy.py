"""隐私脱敏和敏感数据过滤。"""

from __future__ import annotations

import re
from typing import Any


# 默认敏感应用黑名单
DEFAULT_SENSITIVE_APPS: frozenset[str] = frozenset({
    "1password", "lastpass", "bitwarden", "keepass", "dashlane",
    "KeePassXC", "PasswordManager",
})

# 默认敏感域名黑名单
DEFAULT_SENSITIVE_DOMAINS: frozenset[str] = frozenset({
    "bank", "alipay", "pay.weixin.qq.com",
})

# 密码相关窗口标题模式
_PASSWORD_TITLE_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"密码|password|passwd|口令|登录|login|sign.?in", re.IGNORECASE),
    re.compile(r"解锁|unlock|验证|verify|认证|auth", re.IGNORECASE),
]


class PrivacyFilter:
    """隐私数据过滤器。"""

    def __init__(
        self,
        sensitive_apps: frozenset[str] | None = None,
        sensitive_domains: frozenset[str] | None = None,
    ):
        self.sensitive_apps = sensitive_apps or DEFAULT_SENSITIVE_APPS
        self.sensitive_domains = sensitive_domains or DEFAULT_SENSITIVE_DOMAINS

    def is_sensitive_app(self, process_name: str) -> bool:
        """检查是否为敏感应用。"""
        lower = process_name.lower()
        return any(app.lower() in lower for app in self.sensitive_apps)

    def is_sensitive_domain(self, domain: str) -> bool:
        """检查是否为敏感域名。"""
        lower = domain.lower()
        return any(d in lower for d in self.sensitive_domains)

    def is_password_window(self, window_title: str) -> bool:
        """检查窗口标题是否暗示密码输入。"""
        return any(pattern.search(window_title) for pattern in _PASSWORD_TITLE_PATTERNS)

    def mask_sensitive_text(self, text: str) -> str:
        """对敏感文本进行脱敏处理。"""
        # 邮箱脱敏
        text = re.sub(
            r"([a-zA-Z0-9._%+-]{1,3})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})",
            r"***\2",
            text,
        )
        # 手机号脱敏
        text = re.sub(r"(\d{3})\d{4}(\d{4})", r"****\2", text)
        # 身份证号脱敏
        text = re.sub(r"(\d{6})\d{8}(\d{3}[\dXx])", r"******\2", text)
        return text

    def filter_sensitive_data(self, data: dict[str, Any]) -> dict[str, Any]:
        """过滤发送给 LLM 的数据，移除敏感信息。"""
        filtered: dict[str, Any] = {}
        for key, value in data.items():
            if isinstance(value, str):
                if self.is_password_window(value):
                    continue
                filtered[key] = self.mask_sensitive_text(value)
            elif isinstance(value, dict):
                filtered[key] = self.filter_sensitive_data(value)
            elif isinstance(value, list):
                filtered[key] = [
                    self.filter_sensitive_data(item) if isinstance(item, dict) else item
                    for item in value
                ]
            else:
                filtered[key] = value
        return filtered


__all__ = ["PrivacyFilter"]
