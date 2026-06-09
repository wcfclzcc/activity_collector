export const LOCAL_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "local";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatLocalTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatLocalDateTime(date: Date): string {
  return `${formatLocalDate(date)} ${formatLocalTime(date)}:${pad(date.getSeconds())}`;
}

export function formatLocalRange(start: Date, end: Date): string {
  return `${formatLocalTime(start)} - ${formatLocalTime(end)}`;
}

export function maybeFormatLocalDateTime(date: Date | null): string | null {
  return date ? formatLocalDateTime(date) : null;
}

