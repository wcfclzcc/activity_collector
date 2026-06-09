"""Windows activity collector — captures foreground window events, screenshots, and UIA metadata."""

from .collector import ActivityCollector
from .config import Settings
from .db import Database

__all__ = [
    "ActivityCollector",
    "Database",
    "Settings",
]
