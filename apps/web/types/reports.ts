import type { TaskStatus } from "@/lib/memory/types";

export type ReportPeriodKind = "daily" | "weekly" | "monthly";

export type ProjectAnnotationStatus = "active" | "blocked" | "paused" | "done";

export interface ProjectAnnotationView {
  displayName: string | null;
  status: ProjectAnnotationStatus | null;
  summary: string | null;
  aliases: string[];
  correctionNote: string;
  updatedAt: string;
}

export interface ProjectAnnotationInput {
  displayName?: string | null;
  status?: ProjectAnnotationStatus | null;
  summary?: string | null;
  aliases?: string[];
  correctionNote: string;
}

export interface EvidenceRefView {
  id: string;
  memoryType: string;
  memoryId: string;
  sourceTable: string;
  sourceId: string;
  timestamp: string;
  title: string;
  contentPreview: string;
  metadata: Record<string, unknown> | null;
}

export interface DailyReportItem {
  id: string;
  date: string;
  summary: string;
  activityStart: string;
  activityEnd: string;
  rawEvents: number;
  interactionEvents: number;
  frames: number;
  model: string;
  evidenceRefs: EvidenceRefView[];
}

export interface ProjectUpdateView {
  id: string;
  date: string;
  summary: string;
  progress: string;
  implementationPoints: string[];
  blockers: string[];
  confidence: number;
  evidenceRefs: EvidenceRefView[];
}

export interface ProjectProgressSummary {
  id: string;
  name: string;
  originalName: string;
  aliases: string[];
  annotation: ProjectAnnotationView | null;
  memory: {
    summary: string;
    status: string;
    lastUpdateDate: string;
  } | null;
  updateCount: number;
  latestUpdateDate: string | null;
  updates: ProjectUpdateView[];
}

export interface TaskUpdateView {
  id: string;
  date: string;
  status: TaskStatus;
  summary: string;
  confidence: number;
  evidenceRefs: EvidenceRefView[];
}

export interface TaskProgressSummary {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  memory: {
    summary: string;
    status: TaskStatus;
    lastUpdateDate: string;
  } | null;
  updateCount: number;
  latestUpdateDate: string | null;
  updates: TaskUpdateView[];
}

export interface ReportPeriodSummary {
  kind: ReportPeriodKind;
  anchorDate: string;
  startDate: string;
  endDate: string;
  dates: string[];
  stats: {
    totalRawEvents: number;
    totalInteractionEvents: number;
    totalFrames: number;
    days: number;
    projects: number;
    tasks: number;
    blockedTasks: number;
    completedTasks: number;
  };
  dailyReports: DailyReportItem[];
  projects: ProjectProgressSummary[];
  tasks: TaskProgressSummary[];
}

export interface ProjectOverviewItem {
  id: string;
  name: string;
  originalName: string;
  aliases: string[];
  annotation: ProjectAnnotationView | null;
  memory: {
    summary: string;
    status: string;
    lastUpdateDate: string;
  } | null;
  taskCount: number;
  blockedTaskCount: number;
  latestUpdateDate: string | null;
}

export interface ProjectDetail {
  project: ProjectOverviewItem;
  updates: ProjectUpdateView[];
  tasks: TaskProgressSummary[];
  evidenceRefs: EvidenceRefView[];
}
