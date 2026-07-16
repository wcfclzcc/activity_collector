import type Database from "better-sqlite3";
import type { TaskStatus } from "@/lib/memory/types";
import { formatLocalDate } from "@/lib/time-format";
import type {
  DailyReportItem,
  EvidenceRefView,
  ProjectAnnotationInput,
  ProjectAnnotationStatus,
  ProjectAnnotationView,
  ProjectDetail,
  ProjectOverviewItem,
  ProjectProgressSummary,
  ProjectUpdateView,
  ReportPeriodKind,
  ReportPeriodSummary,
  TaskProgressSummary,
  TaskUpdateView,
} from "@/types/reports";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PROJECT_ANNOTATION_STATUSES: ProjectAnnotationStatus[] = [
  "active",
  "blocked",
  "paused",
  "done",
];

export class MissingDailyMemoryError extends Error {
  readonly code = "MISSING_DAILY_MEMORY";
  readonly missingDates: string[];

  constructor(missingDates: string[]) {
    super(`missing daily memory for dates: ${missingDates.join(", ")}`);
    this.name = "MissingDailyMemoryError";
    this.missingDates = missingDates;
  }
}

export class ReportNotFoundError extends Error {
  readonly code = "NOT_FOUND";
}

export function normalizeReportDate(input: string): string {
  if (!DATE_RE.test(input)) {
    throw new Error(`date must be YYYY-MM-DD: ${input}`);
  }
  const [year, month, day] = input.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`invalid calendar date: ${input}`);
  }
  return input;
}

export function resolvePeriodDates(kind: ReportPeriodKind, anchorDateInput: string): string[] {
  const anchorDate = normalizeReportDate(anchorDateInput);
  const days = kind === "daily" ? 1 : kind === "weekly" ? 7 : kind === "monthly" ? 30 : null;
  if (!days) {
    throw new Error(`unsupported report period kind: ${String(kind)}`);
  }

  const [year, month, day] = anchorDate.split("-").map(Number);
  const anchor = new Date(year, month - 1, day);
  const dates: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(anchor);
    date.setDate(anchor.getDate() - offset);
    dates.push(formatLocalDate(date));
  }
  return dates;
}

export function getReportPeriod(
  db: Database.Database,
  kind: ReportPeriodKind,
  anchorDate: string,
): ReportPeriodSummary {
  const dates = resolvePeriodDates(kind, anchorDate);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const dailyReports = getDailyReports(db, dates);
  const foundDates = new Set(dailyReports.map((item) => item.date));
  const missingDates = dates.filter((date) => !foundDates.has(date));
  if (missingDates.length > 0) {
    throw new MissingDailyMemoryError(missingDates);
  }

  const projects = getProjectProgress(db, startDate, endDate);
  const tasks = getTaskProgress(db, startDate, endDate);

  return {
    kind,
    anchorDate: normalizeReportDate(anchorDate),
    startDate,
    endDate,
    dates,
    stats: {
      totalRawEvents: dailyReports.reduce((sum, item) => sum + item.rawEvents, 0),
      totalInteractionEvents: dailyReports.reduce((sum, item) => sum + item.interactionEvents, 0),
      totalFrames: dailyReports.reduce((sum, item) => sum + item.frames, 0),
      days: dailyReports.length,
      projects: projects.length,
      tasks: tasks.length,
      blockedTasks: tasks.filter((task) => task.status === "blocked").length,
      completedTasks: tasks.filter((task) => task.status === "done").length,
    },
    dailyReports,
    projects,
    tasks,
  };
}

export function listProjectOverviews(db: Database.Database): ProjectOverviewItem[] {
  const rows = db
    .prepare(
      `
      SELECT
        p.id,
        p.name,
        group_concat(a.alias, '|||') AS aliases,
        pm.summary AS memory_summary,
        pm.status AS memory_status,
        pm.last_update_date AS memory_last_update_date,
        pa.display_name AS annotation_display_name,
        pa.status AS annotation_status,
        pa.summary AS annotation_summary,
        pa.aliases_json AS annotation_aliases_json,
        pa.correction_note AS annotation_correction_note,
        pa.updated_at AS annotation_updated_at,
        COUNT(DISTINCT t.id) AS task_count,
        COUNT(DISTINCT CASE WHEN t.status = 'blocked' THEN t.id END) AS blocked_task_count,
        MAX(pu.date) AS latest_update_date
      FROM projects p
      LEFT JOIN entity_aliases a
        ON a.entity_type = 'project'
        AND a.entity_id = p.id
        AND a.classification_status != 'rejected'
      LEFT JOIN project_memory pm ON pm.project_id = p.id
      LEFT JOIN project_annotations pa ON pa.project_id = p.id
      LEFT JOIN tasks t
        ON t.project_id = p.id
        AND t.classification_status != 'rejected'
      LEFT JOIN project_updates pu
        ON pu.project_id = p.id
        AND pu.classification_status != 'rejected'
      WHERE p.classification_status != 'rejected'
      GROUP BY p.id
      ORDER BY latest_update_date DESC, p.last_seen_at DESC, p.name ASC
      `,
    )
    .all() as ProjectOverviewRow[];

  return rows.map(mapProjectOverviewRow);
}

export function getProjectDetail(
  db: Database.Database,
  projectId: string,
  range: { startDate?: string; endDate?: string } = {},
): ProjectDetail {
  if (!projectId.trim()) {
    throw new Error("projectId is required");
  }
  const project = listProjectOverviews(db).find((item) => item.id === projectId);
  if (!project) {
    throw new ReportNotFoundError(`project not found: ${projectId}`);
  }

  const updates = getProjectUpdates(db, projectId, range.startDate, range.endDate);
  const tasks = getTaskProgress(db, range.startDate, range.endDate, projectId);
  const evidenceRefs = getEvidenceRefs(db, "project", [projectId]);

  return { project, updates, tasks, evidenceRefs };
}

export function upsertProjectAnnotation(
  db: Database.Database,
  projectId: string,
  input: ProjectAnnotationInput,
): ProjectAnnotationView {
  if (!projectId.trim()) {
    throw new Error("projectId is required");
  }
  const project = db
    .prepare("SELECT id FROM projects WHERE id = ? AND classification_status != 'rejected'")
    .get(projectId) as { id: string } | undefined;
  if (!project) {
    throw new ReportNotFoundError(`project not found: ${projectId}`);
  }

  const correctionNote = input.correctionNote.trim();
  if (!correctionNote) {
    throw new Error("correctionNote is required");
  }

  const displayName = normalizeOptionalText(input.displayName);
  const summary = normalizeOptionalText(input.summary);
  const status = input.status ?? null;
  if (status && !PROJECT_ANNOTATION_STATUSES.includes(status)) {
    throw new Error(`unsupported project annotation status: ${status}`);
  }
  const aliases = uniqueNonEmpty(input.aliases ?? []);
  if (!displayName && !summary && !status && aliases.length === 0) {
    throw new Error("project annotation requires at least one corrected field");
  }

  const now = new Date().toISOString();
  db.prepare(
    `
    INSERT INTO project_annotations (
      project_id, display_name, status, summary, aliases_json, correction_note, created_at, updated_at
    )
    VALUES (@projectId, @displayName, @status, @summary, @aliasesJson, @correctionNote, @createdAt, @updatedAt)
    ON CONFLICT(project_id) DO UPDATE SET
      display_name = excluded.display_name,
      status = excluded.status,
      summary = excluded.summary,
      aliases_json = excluded.aliases_json,
      correction_note = excluded.correction_note,
      updated_at = excluded.updated_at
    `,
  ).run({
    projectId,
    displayName,
    status,
    summary,
    aliasesJson: JSON.stringify(aliases),
    correctionNote,
    createdAt: now,
    updatedAt: now,
  });

  return {
    displayName,
    status,
    summary,
    aliases,
    correctionNote,
    updatedAt: now,
  };
}

function getDailyReports(db: Database.Database, dates: string[]): DailyReportItem[] {
  if (dates.length === 0) {
    throw new Error("dates must not be empty");
  }
  const placeholders = dates.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `
      SELECT
        id,
        date,
        summary,
        activity_start,
        activity_end,
        raw_events_count,
        interaction_events_count,
        frames_count,
        model
      FROM daily_summaries
      WHERE date IN (${placeholders})
      ORDER BY date ASC
      `,
    )
    .all(...dates) as DailySummaryRow[];

  const evidenceByMemoryId = groupEvidenceRefs(
    getEvidenceRefs(
      db,
      "daily_summary",
      rows.map((row) => row.id),
    ),
  );

  return rows.map((row) => ({
    id: row.id,
    date: row.date,
    summary: row.summary,
    activityStart: row.activity_start,
    activityEnd: row.activity_end,
    rawEvents: row.raw_events_count,
    interactionEvents: row.interaction_events_count,
    frames: row.frames_count,
    model: row.model,
    evidenceRefs: evidenceByMemoryId.get(row.id) ?? [],
  }));
}

function getProjectProgress(
  db: Database.Database,
  startDate?: string,
  endDate?: string,
): ProjectProgressSummary[] {
  const rows = db
    .prepare(
      `
      SELECT
        p.id,
        p.name,
        group_concat(a.alias, '|||') AS aliases,
        pm.summary AS memory_summary,
        pm.status AS memory_status,
        pm.last_update_date AS memory_last_update_date,
        pa.display_name AS annotation_display_name,
        pa.status AS annotation_status,
        pa.summary AS annotation_summary,
        pa.aliases_json AS annotation_aliases_json,
        pa.correction_note AS annotation_correction_note,
        pa.updated_at AS annotation_updated_at,
        pu.id AS update_id,
        pu.date,
        pu.summary AS update_summary,
        pu.progress,
        pu.implementation_points_json,
        pu.blockers_json,
        pu.confidence
      FROM project_updates pu
      JOIN projects p ON p.id = pu.project_id
      LEFT JOIN entity_aliases a
        ON a.entity_type = 'project'
        AND a.entity_id = p.id
        AND a.classification_status != 'rejected'
      LEFT JOIN project_memory pm ON pm.project_id = p.id
      LEFT JOIN project_annotations pa ON pa.project_id = p.id
      WHERE pu.classification_status != 'rejected'
        AND p.classification_status != 'rejected'
        ${dateSql("pu.date", startDate, endDate)}
      GROUP BY pu.id
      ORDER BY pu.date DESC, p.name ASC
      `,
    )
    .all(...dateParams(startDate, endDate)) as ProjectProgressRow[];

  const evidenceByMemoryId = groupEvidenceRefs(
    getEvidenceRefs(
      db,
      "project_update",
      rows.map((row) => row.update_id),
    ),
  );

  const byProject = new Map<string, ProjectProgressSummary>();
  for (const row of rows) {
    const annotation = annotationFromRow(row);
    const existing =
      byProject.get(row.id) ??
      ({
        id: row.id,
        name: annotation?.displayName ?? row.name,
        originalName: row.name,
        aliases: mergeAliases(splitAliases(row.aliases), annotation?.aliases ?? []),
        annotation,
        memory: memoryFromRow(
          annotation?.summary ?? row.memory_summary,
          annotation?.status ?? row.memory_status,
          row.memory_last_update_date,
          annotation?.updatedAt,
        ),
        updateCount: 0,
        latestUpdateDate: null,
        updates: [],
      } satisfies ProjectProgressSummary);
    const update = mapProjectUpdate(row, evidenceByMemoryId.get(row.update_id) ?? []);
    existing.updates.push(update);
    existing.updateCount += 1;
    if (!existing.latestUpdateDate || update.date > existing.latestUpdateDate) {
      existing.latestUpdateDate = update.date;
    }
    byProject.set(row.id, existing);
  }

  return Array.from(byProject.values()).sort(compareLatestThenName);
}

function getProjectUpdates(
  db: Database.Database,
  projectId: string,
  startDate?: string,
  endDate?: string,
): ProjectUpdateView[] {
  const rows = db
    .prepare(
      `
      SELECT
        pu.id AS update_id,
        pu.date,
        pu.summary AS update_summary,
        pu.progress,
        pu.implementation_points_json,
        pu.blockers_json,
        pu.confidence
      FROM project_updates pu
      WHERE pu.project_id = ?
        AND pu.classification_status != 'rejected'
        ${dateSql("pu.date", startDate, endDate)}
      ORDER BY pu.date DESC
      `,
    )
    .all(projectId, ...dateParams(startDate, endDate)) as ProjectUpdateOnlyRow[];
  const evidenceByMemoryId = groupEvidenceRefs(
    getEvidenceRefs(
      db,
      "project_update",
      rows.map((row) => row.update_id),
    ),
  );
  return rows.map((row) => mapProjectUpdate(row, evidenceByMemoryId.get(row.update_id) ?? []));
}

function getTaskProgress(
  db: Database.Database,
  startDate?: string,
  endDate?: string,
  projectId?: string,
): TaskProgressSummary[] {
  const rows = db
    .prepare(
      `
      SELECT
        t.id,
        t.project_id,
        t.title,
        t.status,
        tm.summary AS memory_summary,
        tm.status AS memory_status,
        tm.last_update_date AS memory_last_update_date,
        tu.id AS update_id,
        tu.date,
        tu.status AS update_status,
        tu.summary AS update_summary,
        tu.confidence
      FROM task_updates tu
      JOIN tasks t ON t.id = tu.task_id
      LEFT JOIN task_memory tm ON tm.task_id = t.id
      WHERE tu.classification_status != 'rejected'
        AND t.classification_status != 'rejected'
        ${projectId ? "AND tu.project_id = ?" : ""}
        ${dateSql("tu.date", startDate, endDate)}
      ORDER BY tu.date DESC, t.title ASC
      `,
    )
    .all(
      ...(projectId
        ? [projectId, ...dateParams(startDate, endDate)]
        : dateParams(startDate, endDate)),
    ) as TaskProgressRow[];

  const evidenceByMemoryId = groupEvidenceRefs(
    getEvidenceRefs(
      db,
      "task_update",
      rows.map((row) => row.update_id),
    ),
  );

  const byTask = new Map<string, TaskProgressSummary>();
  for (const row of rows) {
    const existing =
      byTask.get(row.id) ??
      ({
        id: row.id,
        projectId: row.project_id,
        title: row.title,
        status: row.status,
        memory:
          row.memory_summary && row.memory_status && row.memory_last_update_date
            ? {
                summary: row.memory_summary,
                status: row.memory_status,
                lastUpdateDate: row.memory_last_update_date,
              }
            : null,
        updateCount: 0,
        latestUpdateDate: null,
        updates: [],
      } satisfies TaskProgressSummary);
    const update: TaskUpdateView = {
      id: row.update_id,
      date: row.date,
      status: row.update_status,
      summary: row.update_summary,
      confidence: row.confidence,
      evidenceRefs: evidenceByMemoryId.get(row.update_id) ?? [],
    };
    existing.updates.push(update);
    existing.updateCount += 1;
    if (!existing.latestUpdateDate || update.date > existing.latestUpdateDate) {
      existing.latestUpdateDate = update.date;
    }
    byTask.set(row.id, existing);
  }

  return Array.from(byTask.values()).sort((a, b) => {
    const dateCompare = (b.latestUpdateDate ?? "").localeCompare(a.latestUpdateDate ?? "");
    return dateCompare || a.title.localeCompare(b.title);
  });
}

function getEvidenceRefs(
  db: Database.Database,
  memoryType: string,
  memoryIds: string[],
): EvidenceRefView[] {
  if (memoryIds.length === 0) return [];
  const placeholders = memoryIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `
      SELECT
        id,
        memory_type,
        memory_id,
        source_table,
        source_id,
        timestamp,
        title,
        content_preview,
        metadata_json
      FROM memory_evidence_refs
      WHERE memory_type = ?
        AND memory_id IN (${placeholders})
      ORDER BY timestamp DESC
      `,
    )
    .all(memoryType, ...memoryIds) as EvidenceRefRow[];
  return rows.map(mapEvidenceRef);
}

function dateSql(column: string, startDate?: string, endDate?: string): string {
  const conditions: string[] = [];
  if (startDate) {
    normalizeReportDate(startDate);
    conditions.push(`${column} >= ?`);
  }
  if (endDate) {
    normalizeReportDate(endDate);
    conditions.push(`${column} <= ?`);
  }
  return conditions.length ? `AND ${conditions.join(" AND ")}` : "";
}

function dateParams(startDate?: string, endDate?: string): string[] {
  const params: string[] = [];
  if (startDate) params.push(normalizeReportDate(startDate));
  if (endDate) params.push(normalizeReportDate(endDate));
  return params;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim() ?? "";
  return normalized ? normalized : null;
}

function uniqueNonEmpty(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function parseJsonArray(value: string, label: string): string[] {
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON array`);
  }
  return parsed.map(String);
}

function parseMetadata(value: string | null): Record<string, unknown> | null {
  if (!value) return null;
  const parsed = JSON.parse(value);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`metadata_json must be a JSON object: ${value.slice(0, 80)}`);
  }
  return parsed as Record<string, unknown>;
}

function splitAliases(value: string | null): string[] {
  return value ? Array.from(new Set(value.split("|||").filter(Boolean))) : [];
}

function mergeAliases(base: string[], annotations: string[]): string[] {
  return Array.from(new Set([...base, ...annotations].filter(Boolean)));
}

function memoryFromRow(
  summary: string | null,
  status: string | null,
  lastUpdateDate: string | null,
  annotationUpdatedAt?: string | null,
) {
  const resolvedDate = lastUpdateDate ?? annotationUpdatedAt?.slice(0, 10) ?? null;
  return summary && status && resolvedDate
    ? { summary, status, lastUpdateDate: resolvedDate }
    : null;
}

function annotationFromRow(row: ProjectAnnotationColumns): ProjectAnnotationView | null {
  if (!row.annotation_correction_note || !row.annotation_updated_at) return null;
  return {
    displayName: row.annotation_display_name,
    status: row.annotation_status as ProjectAnnotationStatus | null,
    summary: row.annotation_summary,
    aliases: parseJsonArray(row.annotation_aliases_json ?? "[]", "annotation_aliases_json"),
    correctionNote: row.annotation_correction_note,
    updatedAt: row.annotation_updated_at,
  };
}

function groupEvidenceRefs(refs: EvidenceRefView[]): Map<string, EvidenceRefView[]> {
  const grouped = new Map<string, EvidenceRefView[]>();
  for (const ref of refs) {
    grouped.set(ref.memoryId, [...(grouped.get(ref.memoryId) ?? []), ref]);
  }
  return grouped;
}

function mapEvidenceRef(row: EvidenceRefRow): EvidenceRefView {
  return {
    id: row.id,
    memoryType: row.memory_type,
    memoryId: row.memory_id,
    sourceTable: row.source_table,
    sourceId: row.source_id,
    timestamp: row.timestamp,
    title: row.title,
    contentPreview: row.content_preview,
    metadata: parseMetadata(row.metadata_json),
  };
}

function mapProjectOverviewRow(row: ProjectOverviewRow): ProjectOverviewItem {
  const annotation = annotationFromRow(row);
  return {
    id: row.id,
    name: annotation?.displayName ?? row.name,
    originalName: row.name,
    aliases: mergeAliases(splitAliases(row.aliases), annotation?.aliases ?? []),
    annotation,
    memory: memoryFromRow(
      annotation?.summary ?? row.memory_summary,
      annotation?.status ?? row.memory_status,
      row.memory_last_update_date,
      annotation?.updatedAt,
    ),
    taskCount: row.task_count,
    blockedTaskCount: row.blocked_task_count ?? 0,
    latestUpdateDate: row.latest_update_date,
  };
}

function mapProjectUpdate(
  row: ProjectProgressRow | ProjectUpdateOnlyRow,
  evidenceRefs: EvidenceRefView[],
): ProjectUpdateView {
  return {
    id: row.update_id,
    date: row.date,
    summary: row.update_summary,
    progress: row.progress,
    implementationPoints: parseJsonArray(
      row.implementation_points_json,
      "implementation_points_json",
    ),
    blockers: parseJsonArray(row.blockers_json, "blockers_json"),
    confidence: row.confidence,
    evidenceRefs,
  };
}

function compareLatestThenName(a: ProjectProgressSummary, b: ProjectProgressSummary): number {
  const dateCompare = (b.latestUpdateDate ?? "").localeCompare(a.latestUpdateDate ?? "");
  return dateCompare || a.name.localeCompare(b.name);
}

interface DailySummaryRow {
  id: string;
  date: string;
  summary: string;
  activity_start: string;
  activity_end: string;
  raw_events_count: number;
  interaction_events_count: number;
  frames_count: number;
  model: string;
}

interface EvidenceRefRow {
  id: string;
  memory_type: string;
  memory_id: string;
  source_table: string;
  source_id: string;
  timestamp: string;
  title: string;
  content_preview: string;
  metadata_json: string | null;
}

interface ProjectAnnotationColumns {
  annotation_display_name: string | null;
  annotation_status: string | null;
  annotation_summary: string | null;
  annotation_aliases_json: string | null;
  annotation_correction_note: string | null;
  annotation_updated_at: string | null;
}

interface ProjectOverviewRow extends ProjectAnnotationColumns {
  id: string;
  name: string;
  aliases: string | null;
  memory_summary: string | null;
  memory_status: string | null;
  memory_last_update_date: string | null;
  task_count: number;
  blocked_task_count: number | null;
  latest_update_date: string | null;
}

interface ProjectProgressRow extends ProjectAnnotationColumns {
  id: string;
  name: string;
  aliases: string | null;
  memory_summary: string | null;
  memory_status: string | null;
  memory_last_update_date: string | null;
  update_id: string;
  date: string;
  update_summary: string;
  progress: string;
  implementation_points_json: string;
  blockers_json: string;
  confidence: number;
}

type ProjectUpdateOnlyRow = Omit<
  ProjectProgressRow,
  | "id"
  | "name"
  | "aliases"
  | "memory_summary"
  | "memory_status"
  | "memory_last_update_date"
  | keyof ProjectAnnotationColumns
>;

interface TaskProgressRow {
  id: string;
  project_id: string;
  title: string;
  status: TaskStatus;
  memory_summary: string | null;
  memory_status: TaskStatus | null;
  memory_last_update_date: string | null;
  update_id: string;
  date: string;
  update_status: TaskStatus;
  update_summary: string;
  confidence: number;
}
