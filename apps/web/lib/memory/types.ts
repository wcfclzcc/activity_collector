export type ClassificationStatus = "auto" | "confirmed" | "rejected";
export type TaskStatus = "discovered" | "in_progress" | "blocked" | "done";

export interface MemoryEvidenceRef {
  id: string;
  sourceTable:
    | "raw_events"
    | "interaction_events"
    | "frames"
    | "frame_uia_nodes"
    | "user_correction";
  sourceId: string;
  timestamp: string;
  title: string;
  contentPreview: string;
  metadata?: Record<string, unknown>;
}

export interface DailyMemoryTaskDraft {
  title: string;
  status: TaskStatus;
  summary: string;
  confidence: number;
  classificationStatus: ClassificationStatus;
  evidenceRefs: string[];
}

export interface DailyMemoryProjectDraft {
  name: string;
  aliases: string[];
  summary: string;
  progress: string;
  implementationPoints: string[];
  blockers: string[];
  confidence: number;
  classificationStatus: ClassificationStatus;
  evidenceRefs: string[];
  tasks: DailyMemoryTaskDraft[];
}

export interface DailyMemoryDraft {
  summary: string;
  evidenceRefs: string[];
  projects: DailyMemoryProjectDraft[];
}

export interface BuildDailyMemoryResult {
  runId: string;
  dailySummaryId: string;
  date: string;
  projectUpdates: number;
  taskUpdates: number;
  evidenceRefs: number;
}

export interface MemoryDateRange {
  startDate?: string;
  endDate?: string;
}

export interface ProjectMemoryContext {
  matched: boolean;
  query: string;
  range: MemoryDateRange;
  projects: Array<{
    id: string;
    name: string;
    aliases: string[];
    memory: {
      summary: string;
      status: string;
      lastUpdateDate: string;
    } | null;
    updates: Array<{
      id: string;
      date: string;
      summary: string;
      progress: string;
      implementationPoints: string[];
      blockers: string[];
      evidenceRefs: MemoryEvidenceRef[];
    }>;
  }>;
}

export interface TaskMemoryContext {
  matched: boolean;
  projectId: string;
  range: MemoryDateRange;
  tasks: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    memory: {
      summary: string;
      status: TaskStatus;
      lastUpdateDate: string;
    } | null;
    updates: Array<{
      id: string;
      date: string;
      status: TaskStatus;
      summary: string;
      evidenceRefs: MemoryEvidenceRef[];
    }>;
  }>;
}

export interface UserCorrection {
  incorrectAlias: string;
  correctProjectName: string;
  correctionText: string;
  source: "user";
}
