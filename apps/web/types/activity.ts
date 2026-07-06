export interface TimeRange {
  start: Date;
  end: Date;
  label: string;
}

export interface TimeParseResult {
  timeRange: TimeRange;
  explicit: boolean;
}

export interface ActivityEvent {
  id: number;
  ts: Date;
  eventType: string;
  appName: string | null;
  windowTitle: string | null;
  url: string | null;
  filePath: string | null;
  processName: string | null;
  extraJson: Record<string, unknown> | null;
}

export interface Frame {
  id: number;
  ts: Date;
  appName: string | null;
  windowTitle: string | null;
  thumbPath: string | null;
  keyPath: string | null;
  phash: string | null;
  diffScore: number | null;
  mergedCount: number;
  mergedUntil: Date | null;
  lastDiffScore: number | null;
  ocrStatus: string | null;
  ocrText: string | null;
}

export interface WindowAggregate {
  processName: string;
  windowTitle: string;
  firstSeen: Date;
  lastSeen: Date;
  durationSeconds: number;
  eventCount: number;
  keyboardEvents: number;
  mouseEvents: number;
}

export interface TimelineSegment {
  start: Date;
  end: Date;
  durationSeconds: number;
  processName: string;
  windowTitle: string;
  activityType: string;
  topicHints: string[];
  eventCount: number;
}

export interface DataProfile {
  dateLabel: string;
  start: Date | null;
  end: Date | null;
  rawEvents: number;
  interactionEvents: number;
  frames: number;
}

export interface Evidence {
  type: "screenshot" | "window" | "url" | "file" | "git" | "terminal" | "keyboard" | "ocr";
  timestamp: Date;
  title: string;
  contentPreview: string;
  sourceId: string | null;
}

export type ActivityType =
  | "coding"
  | "research"
  | "writing"
  | "communication"
  | "meeting"
  | "debugging"
  | "browsing"
  | "idle"
  | "other";
