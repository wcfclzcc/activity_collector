import crypto from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { generateText } from "ai";
import type Database from "better-sqlite3";
import { nanoid } from "nanoid";
import { z } from "zod";
import { runWebMigrations } from "@/lib/db/migrations";
import { ocrImage } from "@/lib/ocr";
import { initDatabase } from "@/lib/repository";
import { requireExistingDirectoryEnv } from "@/lib/runtime-config";
import { formatLocalDate, formatLocalDateTime } from "@/lib/time-format";
import { getLlmConfig, getLlmTimeout, getModel, supportsTemperature } from "../ai/models";
import type {
  BuildDailyMemoryResult,
  ClassificationStatus,
  DailyMemoryDraft,
  DailyMemoryProjectDraft,
  DailyMemoryTaskDraft,
  MemoryDateRange,
  MemoryEvidenceRef,
  ProjectMemoryContext,
  TaskMemoryContext,
  TaskStatus,
  UserCorrection,
} from "./types";

const taskStatusSchema = z.enum(["discovered", "in_progress", "blocked", "done"]);
const classificationStatusSchema = z.enum(["auto", "confirmed", "rejected"]);

const dailyMemoryDraftSchema = z.object({
  summary: z.string().min(1),
  evidenceRefs: z.array(z.string().min(1)).min(1),
  projects: z
    .array(
      z.object({
        name: z.string().min(1),
        aliases: z.array(z.string().min(1)).default([]),
        summary: z.string().min(1),
        progress: z.string().min(1),
        implementationPoints: z.array(z.string().min(1)).default([]),
        blockers: z.array(z.string().min(1)).default([]),
        confidence: z.number().min(0).max(1),
        classificationStatus: classificationStatusSchema,
        evidenceRefs: z.array(z.string().min(1)).min(1),
        tasks: z
          .array(
            z.object({
              title: z.string().min(1),
              status: taskStatusSchema,
              summary: z.string().min(1),
              confidence: z.number().min(0).max(1),
              classificationStatus: classificationStatusSchema,
              evidenceRefs: z.array(z.string().min(1)).min(1),
            }),
          )
          .default([]),
      }),
    )
    .min(1),
});

interface MemoryEngineOptions {
  db?: Database.Database;
  now?: Date;
  captureRoot?: string;
  includeOcr?: boolean;
}

interface EvidenceCollection {
  date: string;
  start: string;
  end: string;
  stats: {
    rawEvents: number;
    interactionEvents: number;
    frames: number;
  };
  evidence: MemoryEvidenceRef[];
  projectHints: Array<{
    name: string;
    aliases: string[];
    evidenceRefs: string[];
    confidence: number;
  }>;
}

interface ProjectRow {
  id: string;
  name: string;
  aliases: string | null;
  memory_summary: string | null;
  memory_status: string | null;
  last_update_date: string | null;
  annotation_display_name: string | null;
  annotation_status: string | null;
  annotation_summary: string | null;
  annotation_aliases_json: string | null;
  annotation_updated_at: string | null;
}

interface ProjectUpdateRow {
  id: string;
  date: string;
  summary: string;
  progress: string;
  implementation_points_json: string;
  blockers_json: string;
}

interface TaskRow {
  id: string;
  title: string;
  status: TaskStatus;
  memory_summary: string | null;
  memory_status: TaskStatus | null;
  last_update_date: string | null;
}

interface TaskUpdateRow {
  id: string;
  date: string;
  status: TaskStatus;
  summary: string;
}

function stableId(prefix: string, value: string) {
  const hash = crypto.createHash("sha1").update(value.trim().toLowerCase()).digest("hex");
  return `${prefix}_${hash.slice(0, 20)}`;
}

function normalizeDate(input: string | Date) {
  if (input instanceof Date) return formatLocalDate(input);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    throw new Error(`date must be YYYY-MM-DD: ${input}`);
  }
  return input;
}

function localDayRange(date: string) {
  return {
    start: `${date}T00:00:00`,
    end: `${date}T23:59:59.999`,
  };
}

function nowString(now = new Date()) {
  return formatLocalDateTime(now).replace(" ", "T");
}

function json(value: unknown) {
  return JSON.stringify(value);
}

function parseJsonArray(value: string): string[] {
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new Error(`expected JSON array, got: ${value.slice(0, 100)}`);
  }
  return parsed.map(String);
}

export class MemoryEngine {
  private db: Database.Database;
  private now?: Date;
  private captureRoot: string | null;
  private includeOcr: boolean;

  constructor(options: MemoryEngineOptions = {}) {
    this.db = options.db ?? initDatabase();
    this.now = options.now;
    this.includeOcr = options.includeOcr ?? !options.db;
    this.captureRoot = this.includeOcr
      ? (options.captureRoot ?? requireExistingDirectoryEnv("CAPTURE_ROOT"))
      : null;
    runWebMigrations(this.db);
  }

  async buildDailyMemory(dateInput: string | Date): Promise<BuildDailyMemoryResult> {
    const date = normalizeDate(dateInput);
    const runId = `memory_run_${nanoid()}`;
    const startedAt = nowString(this.now);
    this.insertMemoryRun(runId, "daily_memory", date, "running", startedAt);

    try {
      const collection = await this.collectDailyEvidence(date);
      const draft = await this.summarizeDailyMemory(collection);
      this.validateDailyDraft(draft, collection.evidence);
      const result = this.writeDailyMemory(runId, collection, draft);
      this.finishMemoryRun(runId, "succeeded", {
        projectUpdates: result.projectUpdates,
        taskUpdates: result.taskUpdates,
        evidenceRefs: result.evidenceRefs,
      });
      return result;
    } catch (error) {
      this.finishMemoryRun(runId, "failed", undefined, error);
      throw error;
    }
  }

  getProjectContext(query: string, range: MemoryDateRange = {}): ProjectMemoryContext {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) throw new Error("getProjectContext requires a non-empty query");

    const rows = this.db
      .prepare(
        `
        SELECT
          p.id,
          p.name,
          group_concat(a.alias, '|||') as aliases,
          pm.summary as memory_summary,
          pm.status as memory_status,
          pm.last_update_date,
          pa.display_name as annotation_display_name,
          pa.status as annotation_status,
          pa.summary as annotation_summary,
          pa.aliases_json as annotation_aliases_json,
          pa.updated_at as annotation_updated_at
        FROM projects p
        LEFT JOIN entity_aliases a
          ON a.entity_type = 'project'
          AND a.entity_id = p.id
          AND a.classification_status != 'rejected'
        LEFT JOIN project_memory pm ON pm.project_id = p.id
        LEFT JOIN project_annotations pa ON pa.project_id = p.id
        WHERE p.classification_status != 'rejected'
          AND (
            p.name LIKE @query
            OR pa.display_name LIKE @query
            OR pa.aliases_json LIKE @query
            OR EXISTS (
              SELECT 1
              FROM entity_aliases aa
              WHERE aa.entity_type = 'project'
                AND aa.entity_id = p.id
                AND aa.classification_status != 'rejected'
                AND aa.alias LIKE @query
            )
          )
        GROUP BY p.id
        ORDER BY p.last_seen_at DESC, p.name ASC
        LIMIT 10
        `,
      )
      .all({ query: `%${normalizedQuery}%` }) as ProjectRow[];

    const projects = rows.map((row) => {
      const updates = this.getProjectUpdates(row.id, range);
      const annotationAliases = row.annotation_aliases_json
        ? parseJsonArray(row.annotation_aliases_json)
        : [];
      const memorySummary = row.annotation_summary ?? row.memory_summary;
      const memoryStatus = row.annotation_status ?? row.memory_status;
      const memoryDate = row.last_update_date ?? row.annotation_updated_at?.slice(0, 10) ?? null;
      return {
        id: row.id,
        name: row.annotation_display_name ?? row.name,
        aliases: Array.from(
          new Set([
            ...(row.aliases ? row.aliases.split("|||").filter(Boolean) : []),
            ...annotationAliases,
          ]),
        ),
        memory:
          memorySummary && memoryStatus && memoryDate
            ? {
                summary: memorySummary,
                status: memoryStatus,
                lastUpdateDate: memoryDate,
              }
            : null,
        updates,
      };
    });

    return {
      matched: projects.length > 0,
      query: normalizedQuery,
      range,
      projects,
    };
  }

  getTaskContext(projectId: string, range: MemoryDateRange = {}): TaskMemoryContext {
    if (!projectId.trim()) throw new Error("getTaskContext requires projectId");
    const tasks = this.db
      .prepare(
        `
        SELECT
          t.id,
          t.title,
          t.status,
          tm.summary as memory_summary,
          tm.status as memory_status,
          tm.last_update_date
        FROM tasks t
        LEFT JOIN task_memory tm ON tm.task_id = t.id
        WHERE t.project_id = ?
          AND t.classification_status != 'rejected'
        ORDER BY t.last_seen_at DESC, t.title ASC
        LIMIT 50
        `,
      )
      .all(projectId) as TaskRow[];

    return {
      matched: tasks.length > 0,
      projectId,
      range,
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        memory:
          task.memory_summary && task.memory_status && task.last_update_date
            ? {
                summary: task.memory_summary,
                status: task.memory_status,
                lastUpdateDate: task.last_update_date,
              }
            : null,
        updates: this.getTaskUpdates(task.id, range),
      })),
    };
  }

  getDailyMemory(dateInput: string | Date) {
    const date = normalizeDate(dateInput);
    const daily = this.db.prepare("SELECT * FROM daily_summaries WHERE date = ?").get(date) as
      | {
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
      | undefined;
    if (!daily) {
      return { matched: false, date, dailySummary: null, evidenceRefs: [] };
    }
    return {
      matched: true,
      date,
      dailySummary: {
        id: daily.id,
        summary: daily.summary,
        activityStart: daily.activity_start,
        activityEnd: daily.activity_end,
        rawEvents: daily.raw_events_count,
        interactionEvents: daily.interaction_events_count,
        frames: daily.frames_count,
        model: daily.model,
      },
      evidenceRefs: this.getEvidenceRefs("daily_summary", daily.id),
    };
  }

  searchMemoryEvidence(query: string, range: MemoryDateRange = {}) {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) throw new Error("searchMemoryEvidence requires a non-empty query");
    const conditions = ["(title LIKE @query OR content_preview LIKE @query)"];
    const params: Record<string, string> = { query: `%${normalizedQuery}%` };
    if (range.startDate) {
      conditions.push("substr(timestamp, 1, 10) >= @startDate");
      params.startDate = range.startDate;
    }
    if (range.endDate) {
      conditions.push("substr(timestamp, 1, 10) <= @endDate");
      params.endDate = range.endDate;
    }
    const refs = this.db
      .prepare(
        `
        SELECT *
        FROM memory_evidence_refs
        WHERE ${conditions.join(" AND ")}
        ORDER BY timestamp DESC
        LIMIT 50
        `,
      )
      .all(params) as Array<Record<string, unknown>>;
    return {
      matched: refs.length > 0,
      query: normalizedQuery,
      range,
      evidenceRefs: refs.map(mapEvidenceRow),
    };
  }

  updateProjectMemory(dailySummaryId: string) {
    const rows = this.db
      .prepare(
        `
        SELECT id, project_id, date, summary, progress, blockers_json
        FROM project_updates
        WHERE daily_summary_id = ?
        ORDER BY date ASC
        `,
      )
      .all(dailySummaryId) as Array<{
      project_id: string;
      date: string;
      summary: string;
      progress: string;
      blockers_json: string;
    }>;
    if (rows.length === 0) {
      throw new Error(`daily summary has no project updates: ${dailySummaryId}`);
    }
    for (const row of rows) {
      this.upsertProjectMemory(
        row.project_id,
        row.date,
        row.summary,
        row.progress,
        row.blockers_json,
      );
    }
  }

  applyUserCorrection(correction: UserCorrection) {
    if (!correction.incorrectAlias.trim()) {
      throw new Error("applyUserCorrection requires incorrectAlias");
    }
    if (!correction.correctProjectName.trim()) {
      throw new Error("applyUserCorrection requires correctProjectName");
    }
    if (!correction.correctionText.trim()) {
      throw new Error("applyUserCorrection requires correctionText");
    }

    const projectId = this.ensureProject({
      name: correction.correctProjectName,
      confidence: 1,
      classificationStatus: "confirmed",
      evidenceTimestamp: nowString(this.now),
    });
    this.upsertAlias({
      entityType: "project",
      entityId: projectId,
      alias: correction.incorrectAlias,
      source: "user_correction",
      classificationStatus: "confirmed",
      confidence: 1,
      metadata: { correctionText: correction.correctionText },
    });

    const evidence: MemoryEvidenceRef = {
      id: `user_correction:${stableId("alias", correction.incorrectAlias)}`,
      sourceTable: "user_correction",
      sourceId: stableId("correction", correction.correctionText),
      timestamp: nowString(this.now),
      title: correction.correctionText,
      contentPreview: `${correction.incorrectAlias} => ${correction.correctProjectName}`,
      metadata: { source: correction.source },
    };
    this.insertEvidenceRef("alias", stableId("alias", correction.incorrectAlias), evidence);
    return { projectId };
  }

  private async collectDailyEvidence(date: string): Promise<EvidenceCollection> {
    const range = localDayRange(date);
    const stats = this.db
      .prepare(
        `
        SELECT
          (SELECT COUNT(*) FROM raw_events WHERE ts_start >= @start AND ts_start <= @end) as rawEvents,
          (SELECT COUNT(*) FROM interaction_events WHERE ts >= @start AND ts <= @end) as interactionEvents,
          (SELECT COUNT(*) FROM frames WHERE ts >= @start AND ts <= @end) as frames
        `,
      )
      .get(range) as EvidenceCollection["stats"];

    if (stats.rawEvents === 0 && stats.interactionEvents === 0 && stats.frames === 0) {
      throw new Error(`no activity evidence found for ${date}`);
    }

    const evidence: MemoryEvidenceRef[] = [];
    const projectHints = new Map<
      string,
      { name: string; aliases: Set<string>; evidenceRefs: Set<string>; confidence: number }
    >();

    const windowRows = this.db
      .prepare(
        `
        SELECT
          MIN(id) as source_id,
          MIN(ts_start) as timestamp,
          process_name,
          window_title,
          COUNT(*) as event_count
        FROM raw_events
        WHERE ts_start >= @start
          AND ts_start <= @end
          AND process_name IS NOT NULL
          AND COALESCE(window_title, '') != ''
        GROUP BY process_name, window_title
        ORDER BY event_count DESC
        LIMIT 80
        `,
      )
      .all(range) as Array<{
      source_id: number;
      timestamp: string;
      process_name: string;
      window_title: string;
      event_count: number;
    }>;

    for (const row of windowRows) {
      const ref: MemoryEvidenceRef = {
        id: `raw_events:${row.source_id}`,
        sourceTable: "raw_events",
        sourceId: String(row.source_id),
        timestamp: row.timestamp,
        title: `${row.process_name}: ${row.window_title}`,
        contentPreview: `${row.event_count} foreground samples`,
        metadata: { processName: row.process_name, eventCount: row.event_count },
      };
      evidence.push(ref);
      for (const candidate of inferProjectCandidates(row.window_title, row.process_name)) {
        const existing = projectHints.get(candidate.name.toLowerCase()) ?? {
          name: candidate.name,
          aliases: new Set<string>(),
          evidenceRefs: new Set<string>(),
          confidence: candidate.confidence,
        };
        for (const alias of candidate.aliases) existing.aliases.add(alias);
        existing.evidenceRefs.add(ref.id);
        existing.confidence = Math.max(existing.confidence, candidate.confidence);
        projectHints.set(candidate.name.toLowerCase(), existing);
      }
    }

    const textRows = this.db
      .prepare(
        `
        SELECT id, ts, process_name, window_title, text
        FROM interaction_events
        WHERE ts >= @start
          AND ts <= @end
          AND text IS NOT NULL
          AND trim(text) != ''
        ORDER BY ts
        LIMIT 120
        `,
      )
      .all(range) as Array<{
      id: number;
      ts: string;
      process_name: string | null;
      window_title: string | null;
      text: string;
    }>;
    for (const row of textRows) {
      evidence.push({
        id: `interaction_events:${row.id}`,
        sourceTable: "interaction_events",
        sourceId: String(row.id),
        timestamp: row.ts,
        title: `${row.process_name ?? "unknown"}: ${row.window_title ?? ""}`.trim(),
        contentPreview: row.text.slice(0, 240),
        metadata: { processName: row.process_name },
      });
    }

    const frameRows = this.db
      .prepare(
        `
        SELECT id, ts, thumb_path, key_path, diff_score
        FROM frames
        WHERE ts >= @start
          AND ts <= @end
        ORDER BY diff_score DESC, ts ASC
        LIMIT 30
        `,
      )
      .all(range) as Array<{
      id: number;
      ts: string;
      thumb_path: string | null;
      key_path: string | null;
      diff_score: number | null;
    }>;
    for (const row of frameRows) {
      evidence.push({
        id: `frames:${row.id}`,
        sourceTable: "frames",
        sourceId: String(row.id),
        timestamp: row.ts,
        title: row.key_path ?? row.thumb_path ?? `frame ${row.id}`,
        contentPreview: `screenshot frame, diff_score=${row.diff_score ?? "unknown"}`,
        metadata: { keyPath: row.key_path, thumbPath: row.thumb_path, diffScore: row.diff_score },
      });
    }
    if (this.includeOcr) {
      if (!this.captureRoot)
        throw new Error("captureRoot is required when daily memory OCR is enabled");
      for (const row of frameRows.slice(0, 4)) {
        const storedPath = row.key_path ?? row.thumb_path;
        if (!storedPath) {
          throw new Error(`frame has no image path for OCR: ${row.id}`);
        }
        const imagePath = resolveCapturePath(this.captureRoot, storedPath);
        if (!existsSync(imagePath)) {
          throw new Error(`screenshot image not found for daily memory OCR: ${imagePath}`);
        }
        const ocr = await ocrImage(imagePath);
        if (!ocr.text.trim()) continue;
        evidence.push({
          id: `frames:${row.id}:ocr`,
          sourceTable: "frames",
          sourceId: String(row.id),
          timestamp: row.ts,
          title: `OCR ${storedPath}`,
          contentPreview: ocr.text.slice(0, 500),
          metadata: {
            keyPath: row.key_path,
            thumbPath: row.thumb_path,
            confidence: ocr.confidence,
          },
        });
      }
    }

    const uiaRows = this.db
      .prepare(
        `
        SELECT n.id, r.ts, n.name, n.control_type
        FROM frame_uia_nodes n
        JOIN frame_uia_runs r ON r.id = n.run_id
        WHERE r.ts >= @start
          AND r.ts <= @end
          AND n.name IS NOT NULL
          AND trim(n.name) != ''
        ORDER BY r.ts
        LIMIT 120
        `,
      )
      .all(range) as Array<{ id: number; ts: string; name: string; control_type: string | null }>;
    for (const row of uiaRows) {
      evidence.push({
        id: `frame_uia_nodes:${row.id}`,
        sourceTable: "frame_uia_nodes",
        sourceId: String(row.id),
        timestamp: row.ts,
        title: row.control_type ?? "uia_text",
        contentPreview: row.name.slice(0, 240),
        metadata: { controlType: row.control_type },
      });
    }

    if (evidence.length === 0) {
      throw new Error(`no usable memory evidence collected for ${date}`);
    }

    return {
      date,
      start: range.start,
      end: range.end,
      stats,
      evidence,
      projectHints: Array.from(projectHints.values()).map((hint) => ({
        name: hint.name,
        aliases: Array.from(hint.aliases),
        evidenceRefs: Array.from(hint.evidenceRefs),
        confidence: hint.confidence,
      })),
    };
  }

  private async summarizeDailyMemory(collection: EvidenceCollection): Promise<DailyMemoryDraft> {
    const llmConfig = getLlmConfig();
    const prompt = JSON.stringify({
      date: collection.date,
      stats: collection.stats,
      evidenceRefs: collection.evidence.map((item) => ({
        id: item.id,
        sourceTable: item.sourceTable,
        timestamp: item.timestamp,
        title: item.title,
        contentPreview: item.contentPreview,
      })),
      ruleProjectHints: collection.projectHints,
      requiredJsonShape: {
        summary: "string, concise daily activity summary",
        evidenceRefs: "string[], non-empty, ids from evidenceRefs",
        projects: [
          {
            name: "string",
            aliases: "string[]",
            summary: "string",
            progress: "string",
            implementationPoints: "string[] only; every item must be a plain string, not an object",
            blockers: "string[] only; empty array is allowed",
            confidence: "number 0..1",
            classificationStatus: "auto | confirmed | rejected",
            evidenceRefs: "string[], non-empty, ids from evidenceRefs",
            tasks: [
              {
                title: "string",
                status: "discovered | in_progress | blocked | done",
                summary: "string",
                confidence: "number 0..1, required",
                classificationStatus: "auto | confirmed | rejected, required",
                evidenceRefs: "string[], non-empty, ids from evidenceRefs",
              },
            ],
          },
        ],
      },
      validExample: {
        summary: "当天主要推进 activity_collector 的 agent evidence-loop。",
        evidenceRefs: ["raw_events:1", "interaction_events:2"],
        projects: [
          {
            name: "activity_collector",
            aliases: ["Activity Intelligence", "activity_collector"],
            summary: "围绕本地活动分析 agent 做开发。",
            progress: "实现了 memory-first 的项目进展查询路径。",
            implementationPoints: ["新增 getProjectMemory 工具", "调整 evidence-loop 初始探测"],
            blockers: [],
            confidence: 0.86,
            classificationStatus: "auto",
            evidenceRefs: ["raw_events:1"],
            tasks: [
              {
                title: "接入长期项目记忆",
                status: "in_progress",
                summary: "已有工具和 evidence-loop 接入证据。",
                confidence: 0.8,
                classificationStatus: "auto",
                evidenceRefs: ["interaction_events:2"],
              },
            ],
          },
        ],
      },
      instructions: [
        "只根据 evidenceRefs 里的真实证据归纳，不要使用外部知识。",
        "项目可以来自窗口标题、repo 名、路径、浏览器标题、UIA 文本、交互文本。",
        "每个 daily/project/task 结论都必须填写 evidenceRefs，且只能引用给定 id。",
        "implementationPoints 和 blockers 必须是字符串数组，不能是对象数组。",
        "每个 task 必须包含 confidence 和 classificationStatus。",
        "任务状态只能是 discovered、in_progress、blocked、done；没有证据不要编造任务。",
        "自动识别的项目和任务 classificationStatus 使用 auto；只有证据中明确来自用户修正时才用 confirmed。",
        "如果无法识别任何项目，不要输出空 projects；应输出证据中最明确的真实项目名。",
      ],
    });
    const call = () =>
      generateText({
        model: getModel(undefined, llmConfig),
        maxOutputTokens: 5000,
        timeout: getLlmTimeout(llmConfig),
        ...(supportsTemperature(llmConfig) ? { temperature: 0 } : {}),
        system:
          "你是个人工作智能体的长期记忆归纳器。只输出一个 JSON 对象，不要 Markdown。任何结论必须有 evidenceRefs 支撑，禁止臆测。",
        prompt,
      });
    const { text } = await call();
    return parseModelJson(text, dailyMemoryDraftSchema, "daily memory");
  }

  private validateDailyDraft(draft: DailyMemoryDraft, evidence: MemoryEvidenceRef[]) {
    const allowed = new Set(evidence.map((item) => item.id));
    validateEvidenceRefs("daily summary", draft.evidenceRefs, allowed);
    for (const project of draft.projects) {
      if (project.classificationStatus === "rejected") {
        throw new Error(`daily memory contains rejected project update: ${project.name}`);
      }
      validateEvidenceRefs(`project ${project.name}`, project.evidenceRefs, allowed);
      for (const task of project.tasks) {
        if (task.classificationStatus === "rejected") {
          throw new Error(`daily memory contains rejected task update: ${task.title}`);
        }
        validateEvidenceRefs(`task ${task.title}`, task.evidenceRefs, allowed);
      }
    }
  }

  private writeDailyMemory(
    runId: string,
    collection: EvidenceCollection,
    draft: DailyMemoryDraft,
  ): BuildDailyMemoryResult {
    const dailySummaryId = `daily_${collection.date}`;
    const model = getLlmConfig().model;
    const tx = this.db.transaction(() => {
      this.deleteExistingDailyMemory(dailySummaryId);
      this.db
        .prepare(
          `
          INSERT INTO daily_summaries (
            id, date, summary, activity_start, activity_end, raw_events_count,
            interaction_events_count, frames_count, model, created_at, updated_at
          )
          VALUES (@id, @date, @summary, @activityStart, @activityEnd, @rawEvents,
            @interactionEvents, @frames, @model, @now, @now)
          ON CONFLICT(date) DO UPDATE SET
            summary = excluded.summary,
            activity_start = excluded.activity_start,
            activity_end = excluded.activity_end,
            raw_events_count = excluded.raw_events_count,
            interaction_events_count = excluded.interaction_events_count,
            frames_count = excluded.frames_count,
            model = excluded.model,
            updated_at = excluded.updated_at
          `,
        )
        .run({
          id: dailySummaryId,
          date: collection.date,
          summary: draft.summary,
          activityStart: collection.start,
          activityEnd: collection.end,
          rawEvents: collection.stats.rawEvents,
          interactionEvents: collection.stats.interactionEvents,
          frames: collection.stats.frames,
          model,
          now: nowString(this.now),
        });
      const dailyEvidenceRefIds = new Set([
        ...draft.evidenceRefs,
        ...collection.evidence
          .filter((item) => item.id.endsWith(":ocr") && item.contentPreview.trim())
          .map((item) => item.id),
      ]);
      for (const refId of dailyEvidenceRefIds) {
        this.insertEvidenceRef(
          "daily_summary",
          dailySummaryId,
          this.requiredEvidence(collection, refId),
        );
      }

      for (const project of draft.projects) {
        this.writeProjectUpdate(collection, dailySummaryId, project);
      }
    });
    tx();
    return {
      runId,
      dailySummaryId,
      date: collection.date,
      projectUpdates: this.countByDaily("project_updates", dailySummaryId),
      taskUpdates: this.countByDaily("task_updates", dailySummaryId),
      evidenceRefs: this.countEvidenceForDaily(dailySummaryId),
    };
  }

  private writeProjectUpdate(
    collection: EvidenceCollection,
    dailySummaryId: string,
    project: DailyMemoryProjectDraft,
  ) {
    const projectId = this.ensureProject({
      name: project.name,
      confidence: project.confidence,
      classificationStatus: project.classificationStatus,
      evidenceTimestamp: collection.end,
    });
    for (const alias of new Set([project.name, ...project.aliases].map((item) => item.trim()))) {
      if (!alias) continue;
      this.upsertAlias({
        entityType: "project",
        entityId: projectId,
        alias,
        source: "daily_memory",
        classificationStatus: project.classificationStatus,
        confidence: project.confidence,
        metadata: { date: collection.date },
      });
    }

    const updateId = `project_update_${collection.date}_${projectId}`;
    this.db
      .prepare(
        `
        INSERT INTO project_updates (
          id, daily_summary_id, project_id, date, summary, progress,
          implementation_points_json, blockers_json, classification_status,
          confidence, created_at, updated_at
        )
        VALUES (@id, @dailySummaryId, @projectId, @date, @summary, @progress,
          @implementationPoints, @blockers, @classificationStatus, @confidence, @now, @now)
        ON CONFLICT(id) DO UPDATE SET
          summary = excluded.summary,
          progress = excluded.progress,
          implementation_points_json = excluded.implementation_points_json,
          blockers_json = excluded.blockers_json,
          classification_status = excluded.classification_status,
          confidence = excluded.confidence,
          updated_at = excluded.updated_at
        `,
      )
      .run({
        id: updateId,
        dailySummaryId,
        projectId,
        date: collection.date,
        summary: project.summary,
        progress: project.progress,
        implementationPoints: json(project.implementationPoints),
        blockers: json(project.blockers),
        classificationStatus: project.classificationStatus,
        confidence: project.confidence,
        now: nowString(this.now),
      });
    for (const refId of project.evidenceRefs) {
      this.insertEvidenceRef("project_update", updateId, this.requiredEvidence(collection, refId));
    }
    this.upsertProjectMemory(
      projectId,
      collection.date,
      project.summary,
      project.progress,
      json(project.blockers),
    );

    for (const task of project.tasks) {
      this.writeTaskUpdate(collection, dailySummaryId, projectId, task);
    }
  }

  private writeTaskUpdate(
    collection: EvidenceCollection,
    dailySummaryId: string,
    projectId: string,
    task: DailyMemoryTaskDraft,
  ) {
    const taskId = stableId("task", `${projectId}:${task.title}`);
    this.db
      .prepare(
        `
        INSERT INTO tasks (
          id, project_id, title, status, classification_status, confidence,
          created_at, updated_at, last_seen_at
        )
        VALUES (@id, @projectId, @title, @status, @classificationStatus, @confidence,
          @now, @now, @lastSeenAt)
        ON CONFLICT(project_id, title) DO UPDATE SET
          status = excluded.status,
          classification_status = excluded.classification_status,
          confidence = excluded.confidence,
          updated_at = excluded.updated_at,
          last_seen_at = excluded.last_seen_at
        `,
      )
      .run({
        id: taskId,
        projectId,
        title: task.title,
        status: task.status,
        classificationStatus: task.classificationStatus,
        confidence: task.confidence,
        now: nowString(this.now),
        lastSeenAt: collection.end,
      });

    this.upsertAlias({
      entityType: "task",
      entityId: taskId,
      alias: task.title,
      source: "daily_memory",
      classificationStatus: task.classificationStatus,
      confidence: task.confidence,
      metadata: { date: collection.date, projectId },
    });

    const updateId = `task_update_${collection.date}_${taskId}`;
    this.db
      .prepare(
        `
        INSERT INTO task_updates (
          id, daily_summary_id, task_id, project_id, date, status, summary,
          classification_status, confidence, created_at
        )
        VALUES (@id, @dailySummaryId, @taskId, @projectId, @date, @status, @summary,
          @classificationStatus, @confidence, @now)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          summary = excluded.summary,
          classification_status = excluded.classification_status,
          confidence = excluded.confidence
        `,
      )
      .run({
        id: updateId,
        dailySummaryId,
        taskId,
        projectId,
        date: collection.date,
        status: task.status,
        summary: task.summary,
        classificationStatus: task.classificationStatus,
        confidence: task.confidence,
        now: nowString(this.now),
      });
    for (const refId of task.evidenceRefs) {
      this.insertEvidenceRef("task_update", updateId, this.requiredEvidence(collection, refId));
    }
    this.upsertTaskMemory(taskId, collection.date, task.summary, task.status);
  }

  private ensureProject(input: {
    name: string;
    confidence: number;
    classificationStatus: ClassificationStatus;
    evidenceTimestamp: string;
  }) {
    const existing = this.findProjectByAlias(input.name);
    const projectId = existing ?? stableId("project", input.name);
    this.db
      .prepare(
        `
        INSERT INTO projects (
          id, name, classification_status, confidence, created_at, updated_at, last_seen_at
        )
        VALUES (@id, @name, @classificationStatus, @confidence, @now, @now, @lastSeenAt)
        ON CONFLICT(id) DO UPDATE SET
          classification_status = CASE
            WHEN projects.classification_status = 'confirmed' THEN projects.classification_status
            ELSE excluded.classification_status
          END,
          confidence = max(projects.confidence, excluded.confidence),
          updated_at = excluded.updated_at,
          last_seen_at = excluded.last_seen_at
        `,
      )
      .run({
        id: projectId,
        name: input.name,
        classificationStatus: input.classificationStatus,
        confidence: input.confidence,
        now: nowString(this.now),
        lastSeenAt: input.evidenceTimestamp,
      });
    return projectId;
  }

  private findProjectByAlias(alias: string): string | null {
    const row = this.db
      .prepare(
        `
        SELECT id as entity_id
        FROM projects
        WHERE name = ?
          AND classification_status != 'rejected'
        UNION ALL
        SELECT entity_id
        FROM entity_aliases
        WHERE entity_type = 'project'
          AND alias = ?
          AND classification_status IN ('confirmed', 'auto')
        LIMIT 1
        `,
      )
      .get(alias, alias) as { entity_id: string } | undefined;
    return row?.entity_id ?? null;
  }

  private upsertAlias(input: {
    entityType: "project" | "task";
    entityId: string;
    alias: string;
    source: string;
    classificationStatus: ClassificationStatus;
    confidence: number;
    metadata: Record<string, unknown>;
  }) {
    const alias = input.alias.trim();
    if (!alias) throw new Error("alias cannot be empty");
    this.db
      .prepare(
        `
        INSERT INTO entity_aliases (
          id, entity_type, entity_id, alias, source, classification_status, confidence,
          metadata_json, created_at, updated_at
        )
        VALUES (@id, @entityType, @entityId, @alias, @source, @classificationStatus, @confidence,
          @metadata, @now, @now)
        ON CONFLICT(entity_type, alias) DO UPDATE SET
          entity_id = CASE
            WHEN excluded.classification_status = 'confirmed' THEN excluded.entity_id
            ELSE entity_aliases.entity_id
          END,
          source = excluded.source,
          classification_status = CASE
            WHEN excluded.classification_status = 'confirmed' THEN excluded.classification_status
            ELSE entity_aliases.classification_status
          END,
          confidence = max(entity_aliases.confidence, excluded.confidence),
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at
        `,
      )
      .run({
        id: stableId(`alias_${input.entityType}`, alias),
        entityType: input.entityType,
        entityId: input.entityId,
        alias,
        source: input.source,
        classificationStatus: input.classificationStatus,
        confidence: input.confidence,
        metadata: json(input.metadata),
        now: nowString(this.now),
      });
  }

  private upsertProjectMemory(
    projectId: string,
    date: string,
    summary: string,
    progress: string,
    blockersJson: string,
  ) {
    const blockers = parseJsonArray(blockersJson);
    const status = blockers.length > 0 ? "blocked" : "active";
    this.db
      .prepare(
        `
        INSERT INTO project_memory (project_id, summary, status, last_update_date, updated_at)
        VALUES (@projectId, @summary, @status, @date, @now)
        ON CONFLICT(project_id) DO UPDATE SET
          summary = excluded.summary,
          status = excluded.status,
          last_update_date = excluded.last_update_date,
          updated_at = excluded.updated_at
        `,
      )
      .run({
        projectId,
        summary: `${summary}\n${progress}`.trim(),
        status,
        date,
        now: nowString(this.now),
      });
  }

  private upsertTaskMemory(taskId: string, date: string, summary: string, status: TaskStatus) {
    this.db
      .prepare(
        `
        INSERT INTO task_memory (task_id, summary, status, last_update_date, updated_at)
        VALUES (@taskId, @summary, @status, @date, @now)
        ON CONFLICT(task_id) DO UPDATE SET
          summary = excluded.summary,
          status = excluded.status,
          last_update_date = excluded.last_update_date,
          updated_at = excluded.updated_at
        `,
      )
      .run({ taskId, summary, status, date, now: nowString(this.now) });
  }

  private requiredEvidence(collection: EvidenceCollection, refId: string) {
    const evidence = collection.evidence.find((item) => item.id === refId);
    if (!evidence) throw new Error(`unknown evidence ref: ${refId}`);
    return evidence;
  }

  private insertEvidenceRef(
    memoryType: "daily_summary" | "project_update" | "task_update" | "project" | "task" | "alias",
    memoryId: string,
    evidence: MemoryEvidenceRef,
  ) {
    if (!evidence.sourceId || !evidence.sourceTable || !evidence.timestamp) {
      throw new Error(`invalid evidence ref for ${memoryType}:${memoryId}`);
    }
    this.db
      .prepare(
        `
        INSERT INTO memory_evidence_refs (
          id, memory_type, memory_id, source_table, source_id, timestamp, title,
          content_preview, metadata_json, created_at
        )
        VALUES (@id, @memoryType, @memoryId, @sourceTable, @sourceId, @timestamp,
          @title, @contentPreview, @metadata, @now)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          content_preview = excluded.content_preview,
          metadata_json = excluded.metadata_json
        `,
      )
      .run({
        id: stableId("evidence", `${memoryType}:${memoryId}:${evidence.id}`),
        memoryType,
        memoryId,
        sourceTable: evidence.sourceTable,
        sourceId: evidence.sourceId,
        timestamp: evidence.timestamp,
        title: evidence.title,
        contentPreview: evidence.contentPreview,
        metadata: evidence.metadata ? json(evidence.metadata) : null,
        now: nowString(this.now),
      });
  }

  private getProjectUpdates(projectId: string, range: MemoryDateRange) {
    const conditions = ["project_id = @projectId"];
    const params: Record<string, string> = { projectId };
    if (range.startDate) {
      conditions.push("date >= @startDate");
      params.startDate = range.startDate;
    }
    if (range.endDate) {
      conditions.push("date <= @endDate");
      params.endDate = range.endDate;
    }
    const rows = this.db
      .prepare(
        `
        SELECT id, date, summary, progress, implementation_points_json, blockers_json
        FROM project_updates
        WHERE ${conditions.join(" AND ")}
        ORDER BY date DESC
        LIMIT 30
        `,
      )
      .all(params) as ProjectUpdateRow[];
    return rows.map((row) => ({
      id: row.id,
      date: row.date,
      summary: row.summary,
      progress: row.progress,
      implementationPoints: parseJsonArray(row.implementation_points_json),
      blockers: parseJsonArray(row.blockers_json),
      evidenceRefs: this.getEvidenceRefs("project_update", row.id),
    }));
  }

  private getTaskUpdates(taskId: string, range: MemoryDateRange) {
    const conditions = ["task_id = @taskId"];
    const params: Record<string, string> = { taskId };
    if (range.startDate) {
      conditions.push("date >= @startDate");
      params.startDate = range.startDate;
    }
    if (range.endDate) {
      conditions.push("date <= @endDate");
      params.endDate = range.endDate;
    }
    const rows = this.db
      .prepare(
        `
        SELECT id, date, status, summary
        FROM task_updates
        WHERE ${conditions.join(" AND ")}
        ORDER BY date DESC
        LIMIT 50
        `,
      )
      .all(params) as TaskUpdateRow[];
    return rows.map((row) => ({
      id: row.id,
      date: row.date,
      status: row.status,
      summary: row.summary,
      evidenceRefs: this.getEvidenceRefs("task_update", row.id),
    }));
  }

  private getEvidenceRefs(memoryType: string, memoryId: string): MemoryEvidenceRef[] {
    const rows = this.db
      .prepare(
        `
        SELECT *
        FROM memory_evidence_refs
        WHERE memory_type = ?
          AND memory_id = ?
        ORDER BY timestamp ASC
        `,
      )
      .all(memoryType, memoryId) as Array<Record<string, unknown>>;
    return rows.map(mapEvidenceRow);
  }

  private deleteExistingDailyMemory(dailySummaryId: string) {
    const projectUpdateIds = this.db
      .prepare("SELECT id, project_id FROM project_updates WHERE daily_summary_id = ?")
      .all(dailySummaryId) as Array<{ id: string; project_id: string }>;
    const taskUpdateIds = this.db
      .prepare("SELECT id, task_id FROM task_updates WHERE daily_summary_id = ?")
      .all(dailySummaryId) as Array<{ id: string; task_id: string }>;
    const affectedProjectIds = new Set(projectUpdateIds.map((row) => row.project_id));
    const affectedTaskIds = new Set(taskUpdateIds.map((row) => row.task_id));
    const ids = [
      { type: "daily_summary", id: dailySummaryId },
      ...projectUpdateIds.map((row) => ({ type: "project_update", id: row.id })),
      ...taskUpdateIds.map((row) => ({ type: "task_update", id: row.id })),
    ];
    const deleteEvidence = this.db.prepare(
      "DELETE FROM memory_evidence_refs WHERE memory_type = ? AND memory_id = ?",
    );
    for (const item of ids) deleteEvidence.run(item.type, item.id);
    this.db.prepare("DELETE FROM task_updates WHERE daily_summary_id = ?").run(dailySummaryId);
    this.db.prepare("DELETE FROM project_updates WHERE daily_summary_id = ?").run(dailySummaryId);
    for (const projectId of affectedProjectIds) this.recomputeProjectMemory(projectId);
    for (const taskId of affectedTaskIds) this.recomputeTaskMemory(taskId);
  }

  private recomputeProjectMemory(projectId: string) {
    const latest = this.db
      .prepare(
        `
        SELECT date, summary, progress, blockers_json
        FROM project_updates
        WHERE project_id = ?
        ORDER BY date DESC, created_at DESC
        LIMIT 1
        `,
      )
      .get(projectId) as
      | { date: string; summary: string; progress: string; blockers_json: string }
      | undefined;
    if (!latest) {
      this.db.prepare("DELETE FROM project_memory WHERE project_id = ?").run(projectId);
      return;
    }
    this.upsertProjectMemory(
      projectId,
      latest.date,
      latest.summary,
      latest.progress,
      latest.blockers_json,
    );
  }

  private recomputeTaskMemory(taskId: string) {
    const latest = this.db
      .prepare(
        `
        SELECT date, summary, status
        FROM task_updates
        WHERE task_id = ?
        ORDER BY date DESC, created_at DESC
        LIMIT 1
        `,
      )
      .get(taskId) as { date: string; summary: string; status: TaskStatus } | undefined;
    if (!latest) {
      this.db.prepare("DELETE FROM task_memory WHERE task_id = ?").run(taskId);
      return;
    }
    this.upsertTaskMemory(taskId, latest.date, latest.summary, latest.status);
  }

  private countByDaily(table: "project_updates" | "task_updates", dailySummaryId: string) {
    const row = this.db
      .prepare(`SELECT COUNT(*) as count FROM ${table} WHERE daily_summary_id = ?`)
      .get(dailySummaryId) as { count: number };
    return row.count;
  }

  private countEvidenceForDaily(dailySummaryId: string) {
    const rows = this.db
      .prepare(
        `
        SELECT id, 'daily_summary' as type FROM daily_summaries WHERE id = ?
        UNION ALL
        SELECT id, 'project_update' as type FROM project_updates WHERE daily_summary_id = ?
        UNION ALL
        SELECT id, 'task_update' as type FROM task_updates WHERE daily_summary_id = ?
        `,
      )
      .all(dailySummaryId, dailySummaryId, dailySummaryId) as Array<{ id: string; type: string }>;
    const stmt = this.db.prepare(
      "SELECT COUNT(*) as count FROM memory_evidence_refs WHERE memory_type = ? AND memory_id = ?",
    );
    return rows.reduce((sum, row) => {
      const count = (stmt.get(row.type, row.id) as { count: number }).count;
      return sum + count;
    }, 0);
  }

  private insertMemoryRun(
    id: string,
    runType: string,
    date: string,
    status: "running",
    startedAt: string,
  ) {
    this.db
      .prepare(
        `
        INSERT INTO memory_runs (id, run_type, date, status, started_at)
        VALUES (?, ?, ?, ?, ?)
        `,
      )
      .run(id, runType, date, status, startedAt);
  }

  private finishMemoryRun(
    id: string,
    status: "succeeded" | "failed",
    stats?: Record<string, unknown>,
    error?: unknown,
  ) {
    this.db
      .prepare(
        `
        UPDATE memory_runs
        SET status = @status,
          completed_at = @completedAt,
          error = @error,
          stats_json = @stats
        WHERE id = @id
        `,
      )
      .run({
        id,
        status,
        completedAt: nowString(this.now),
        error: error instanceof Error ? error.message : error ? String(error) : null,
        stats: stats ? json(stats) : null,
      });
  }
}

function inferProjectCandidates(windowTitle: string, processName: string) {
  const candidates: Array<{
    name: string;
    aliases: string[];
    confidence: number;
  }> = [];
  const add = (name: string, aliases: string[], confidence: number) => {
    const normalized = name.trim();
    if (!normalized || normalized.length < 2) return;
    candidates.push({
      name: normalized,
      aliases: [...new Set([normalized, ...aliases])],
      confidence,
    });
  };

  const vscode = windowTitle.match(/\s-\s([^-]+?)\s-\sVisual Studio Code/i);
  if (vscode) add(vscode[1], [], 0.9);

  for (const match of windowTitle.matchAll(/[A-Za-z]:\\(?:Project|project26)\\([^\\\s]+)/g)) {
    add(match[1], [], 0.9);
  }

  const lower = `${processName} ${windowTitle}`.toLowerCase();
  if (
    lower.includes("微信开发者工具") ||
    lower.includes("miniprogram") ||
    lower.includes("小程序") ||
    lower.includes("homework-parent") ||
    lower.includes("homework-teacher")
  ) {
    const projectName = lower.includes("homework-teacher") ? "homework-teacher" : "homework-parent";
    add(projectName, ["小程序"], 0.75);
  }

  return candidates;
}

function resolveCapturePath(captureRoot: string, storedPath: string) {
  if (path.isAbsolute(storedPath)) return storedPath;
  const withoutCapturePrefix =
    storedPath.startsWith("captures/") || storedPath.startsWith("captures\\")
      ? storedPath.slice(9)
      : storedPath;
  return path.resolve(path.join(captureRoot, withoutCapturePrefix));
}

function validateEvidenceRefs(label: string, refs: string[], allowed: Set<string>) {
  if (refs.length === 0) {
    throw new Error(`${label} requires at least one evidence ref`);
  }
  const invalid = refs.filter((ref) => !allowed.has(ref));
  if (invalid.length > 0) {
    throw new Error(`${label} references unknown evidence refs: ${invalid.join(", ")}`);
  }
}

function parseModelJson<S extends z.ZodTypeAny>(
  text: string,
  schema: S,
  label: string,
): z.infer<S> {
  const trimmed = text.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(
      `LLM returned invalid JSON for ${label}: ${
        error instanceof Error ? error.message : String(error)
      }. Raw response: ${trimmed.slice(0, 800)}`,
    );
  }
  try {
    return schema.parse(parsed);
  } catch (error) {
    throw new Error(
      `LLM JSON failed schema validation for ${label}: ${
        error instanceof Error ? error.message : String(error)
      }. Raw JSON: ${trimmed.slice(0, 800)}`,
    );
  }
}

function mapEvidenceRow(row: Record<string, unknown>): MemoryEvidenceRef {
  return {
    id: `${String(row.source_table)}:${String(row.source_id)}`,
    sourceTable: row.source_table as MemoryEvidenceRef["sourceTable"],
    sourceId: String(row.source_id),
    timestamp: String(row.timestamp),
    title: String(row.title),
    contentPreview: String(row.content_preview),
    metadata:
      typeof row.metadata_json === "string" && row.metadata_json
        ? (JSON.parse(row.metadata_json) as Record<string, unknown>)
        : undefined,
  };
}

export async function buildDailyMemory(date: string | Date, options: MemoryEngineOptions = {}) {
  return new MemoryEngine(options).buildDailyMemory(date);
}

export function getProjectContext(
  query: string,
  range?: MemoryDateRange,
  options: MemoryEngineOptions = {},
) {
  return new MemoryEngine(options).getProjectContext(query, range);
}

export function getTaskContext(
  projectId: string,
  range?: MemoryDateRange,
  options: MemoryEngineOptions = {},
) {
  return new MemoryEngine(options).getTaskContext(projectId, range);
}

export function updateProjectMemory(dailySummaryId: string, options: MemoryEngineOptions = {}) {
  return new MemoryEngine(options).updateProjectMemory(dailySummaryId);
}

export function applyUserCorrection(correction: UserCorrection, options: MemoryEngineOptions = {}) {
  return new MemoryEngine(options).applyUserCorrection(correction);
}
