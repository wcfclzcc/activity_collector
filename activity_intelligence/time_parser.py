from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from .models import TimeRange


@dataclass(frozen=True)
class TimeParseResult:
    time_range: TimeRange
    explicit: bool


_DATE_RE = re.compile(r"(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?")
_DAY_RE = re.compile(r"(?<!\d)(\d{1,2})[号日]")
_RECENT_DAYS_RE = re.compile(r"最近(\d+)?[天日]")


def day_range(day: date, label: str | None = None) -> TimeRange:
    start = datetime.combine(day, time.min)
    end = datetime.combine(day, time.max).replace(microsecond=0)
    return TimeRange(start=start, end=end, label=label or day.isoformat())


def parse_time_range(text: str, *, now: datetime | None = None, default_recent_days: int = 7) -> TimeParseResult:
    current = now or datetime.now()
    normalized = text.strip()

    if "今天" in normalized:
        return TimeParseResult(day_range(current.date(), "今天"), True)
    if "昨天" in normalized:
        target = current.date() - timedelta(days=1)
        return TimeParseResult(day_range(target, "昨天"), True)
    if "前天" in normalized:
        target = current.date() - timedelta(days=2)
        return TimeParseResult(day_range(target, "前天"), True)

    recent_match = _RECENT_DAYS_RE.search(normalized)
    if recent_match:
        days = int(recent_match.group(1) or default_recent_days)
        days = max(1, min(days, 31))
        start_day = current.date() - timedelta(days=days - 1)
        return TimeParseResult(
            TimeRange(
                start=datetime.combine(start_day, time.min),
                end=datetime.combine(current.date(), time.max).replace(microsecond=0),
                label=f"最近{days}天",
            ),
            True,
        )

    if "这周" in normalized or "本周" in normalized:
        start_day = current.date() - timedelta(days=current.weekday())
        return TimeParseResult(
            TimeRange(
                start=datetime.combine(start_day, time.min),
                end=datetime.combine(current.date(), time.max).replace(microsecond=0),
                label="本周",
            ),
            True,
        )

    date_match = _DATE_RE.search(normalized)
    if date_match:
        year = int(date_match.group(1) or current.year)
        month = int(date_match.group(2))
        day = int(date_match.group(3))
        target = date(year, month, day)
        return TimeParseResult(day_range(target, target.isoformat()), True)

    day_match = _DAY_RE.search(normalized)
    if day_match:
        day = int(day_match.group(1))
        target = date(current.year, current.month, day)
        return TimeParseResult(day_range(target, target.isoformat()), True)

    start_day = current.date() - timedelta(days=default_recent_days - 1)
    return TimeParseResult(
        TimeRange(
            start=datetime.combine(start_day, time.min),
            end=datetime.combine(current.date(), time.max).replace(microsecond=0),
            label=f"默认最近{default_recent_days}天",
        ),
        False,
    )
