"use client";

import {
  AlertTriangle,
  ArrowRight,
  Blocks,
  CalendarDays,
  CheckCircle2,
  FileText,
  FolderKanban,
  Loader2,
  PencilLine,
  RefreshCw,
  Save,
} from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth";
import type {
  ProjectAnnotationInput,
  ProjectAnnotationStatus,
  ProjectDetail,
  ProjectOverviewItem,
} from "@/types/reports";

interface ProjectsResponse {
  projects: ProjectOverviewItem[];
}

interface ApiErrorBody {
  error: string;
  message?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T;
  if (!response.ok) {
    const error = data as ApiErrorBody;
    throw new Error(error.message || error.error);
  }
  return data;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectOverviewItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setIsLoadingList(true);
    setError(null);
    try {
      const response = await authFetch("/api/projects");
      const data = await readJson<ProjectsResponse>(response);
      setProjects(data.projects);
      setSelectedProjectId((current) => current ?? data.projects[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  const loadProjectDetail = useCallback(async (projectId: string) => {
    setIsLoadingDetail(true);
    setError(null);
    try {
      const response = await authFetch(`/api/projects/${encodeURIComponent(projectId)}`);
      setDetail(await readJson<ProjectDetail>(response));
    } catch (err) {
      setDetail(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  const refreshCurrentProject = useCallback(async () => {
    await loadProjects();
    if (selectedProjectId) {
      await loadProjectDetail(selectedProjectId);
    }
  }, [loadProjectDetail, loadProjects, selectedProjectId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (selectedProjectId) {
      void loadProjectDetail(selectedProjectId);
    } else {
      setDetail(null);
    }
  }, [loadProjectDetail, selectedProjectId]);

  return (
    <AppShell title="项目与任务">
      <div className="space-y-6">
        <section className="rounded-md border bg-background p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <FolderKanban className="size-4 text-violet-600" />
                <span>项目记忆</span>
              </div>
              <div className="mt-2 text-2xl font-semibold">项目进展和任务状态</div>
            </div>
            <Button type="button" variant="outline" onClick={loadProjects} disabled={isLoadingList}>
              {isLoadingList ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              刷新
            </Button>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <MetricCard
              icon={<FolderKanban className="size-4" />}
              label="项目"
              value={projects.length}
            />
            <MetricCard
              icon={<CheckCircle2 className="size-4" />}
              label="任务"
              value={projects.reduce((sum, item) => sum + item.taskCount, 0)}
            />
            <MetricCard
              icon={<Blocks className="size-4" />}
              label="阻塞"
              value={projects.reduce((sum, item) => sum + item.blockedTaskCount, 0)}
              danger
            />
          </div>
        </section>

        {error && (
          <section className="rounded-md border border-destructive/35 bg-background p-4 text-sm text-destructive shadow-sm">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4" />
              <span className="break-words">{error}</span>
            </div>
          </section>
        )}

        {isLoadingList ? (
          <div className="rounded-md border bg-background py-16 text-center text-sm text-muted-foreground shadow-sm">
            加载项目...
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-md border bg-background px-4 py-10 text-center text-sm text-muted-foreground shadow-sm">
            没有已生成的项目记忆。
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
            <section className="order-2 overflow-hidden rounded-md border bg-background shadow-sm lg:order-1">
              <div className="border-b bg-muted/35 px-4 py-3 font-medium">项目列表</div>
              <div className="divide-y">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => setSelectedProjectId(project.id)}
                    className={`block w-full border-l-2 px-4 py-4 text-left transition-colors hover:bg-muted/45 ${
                      selectedProjectId === project.id
                        ? "border-violet-500 bg-violet-50/70"
                        : "border-transparent"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{project.name}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {project.latestUpdateDate ?? "无更新日期"}
                        </div>
                      </div>
                      <ArrowRight
                        className={`mt-0.5 size-4 shrink-0 ${
                          selectedProjectId === project.id
                            ? "text-violet-700"
                            : "text-muted-foreground"
                        }`}
                      />
                    </div>
                    {project.memory && (
                      <p className="mt-3 line-clamp-2 break-words text-sm leading-6 text-muted-foreground">
                        {project.memory.summary}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{project.taskCount} 任务</Badge>
                      {project.blockedTaskCount > 0 && (
                        <Badge variant="destructive">{project.blockedTaskCount} 阻塞</Badge>
                      )}
                      {project.aliases.slice(0, 2).map((alias) => (
                        <Badge key={alias} variant="outline" className="max-w-full break-all">
                          {alias}
                        </Badge>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="order-1 min-w-0 lg:order-2">
              {isLoadingDetail ? (
                <div className="flex items-center justify-center gap-2 rounded-md border bg-background py-16 text-sm text-muted-foreground shadow-sm">
                  <Loader2 className="size-4 animate-spin" />
                  加载项目详情...
                </div>
              ) : detail ? (
                <ProjectDetailView detail={detail} onAnnotationSaved={refreshCurrentProject} />
              ) : (
                <div className="rounded-md border bg-background px-4 py-10 text-center text-sm text-muted-foreground shadow-sm">
                  选择一个项目查看最新进展。
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function ProjectDetailView({
  detail,
  onAnnotationSaved,
}: {
  detail: ProjectDetail;
  onAnnotationSaved: () => Promise<void>;
}) {
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-md border bg-background shadow-sm">
        <div className="border-b bg-muted/35 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{detail.project.name}</h2>
            {detail.project.memory && <MemoryStatusBadge status={detail.project.memory.status} />}
            {detail.project.blockedTaskCount > 0 && (
              <Badge variant="destructive">{detail.project.blockedTaskCount} 阻塞</Badge>
            )}
          </div>
          {detail.project.memory && (
            <p className="mt-3 max-w-3xl break-words text-sm leading-6 text-muted-foreground">
              {detail.project.memory.summary}
            </p>
          )}
        </div>
        <div className="grid gap-px bg-border sm:grid-cols-3">
          <DetailMetric label="最近更新" value={detail.project.latestUpdateDate ?? "--"} />
          <DetailMetric label="任务数量" value={`${detail.project.taskCount}`} />
          <DetailMetric label="证据引用" value={`${detail.evidenceRefs.length}`} />
        </div>
      </section>

      <ProjectAnnotationEditor detail={detail} onSaved={onAnnotationSaved} />

      <section className="overflow-hidden rounded-md border bg-background shadow-sm">
        <SectionHeader
          icon={<CalendarDays className="size-4 text-violet-600" />}
          title="最新进展"
          meta={`${detail.updates.length} 条`}
        />
        <div className="divide-y">
          {detail.updates.map((update) => (
            <article key={update.id} className="px-5 py-4 transition-colors hover:bg-muted/25">
              <div className="flex flex-wrap items-center gap-2">
                <div className="font-medium">{update.date}</div>
                <Badge variant="secondary">{Math.round(update.confidence * 100)}%</Badge>
                <Evidence count={update.evidenceRefs.length} />
              </div>
              <p className="mt-2 break-words text-sm leading-6 text-muted-foreground">
                {update.progress}
              </p>
              {update.implementationPoints.length > 0 && (
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {update.implementationPoints.map((point) => (
                    <div
                      key={point}
                      className="break-words rounded-md border bg-muted/25 px-3 py-2 text-sm"
                    >
                      {point}
                    </div>
                  ))}
                </div>
              )}
              {update.blockers.length > 0 && (
                <div className="mt-4 rounded-md border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  阻塞：{update.blockers.join("；")}
                </div>
              )}
            </article>
          ))}
          {detail.updates.length === 0 && (
            <div className="px-5 py-8 text-sm text-muted-foreground">没有已生成的项目更新。</div>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-md border bg-background shadow-sm">
        <SectionHeader
          icon={<CheckCircle2 className="size-4 text-emerald-600" />}
          title="任务"
          meta={`${detail.tasks.length} 个`}
        />
        <div className="grid gap-px bg-border md:grid-cols-2">
          {detail.tasks.map((task) => (
            <article
              key={task.id}
              className="bg-background p-4 transition-colors hover:bg-muted/25"
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="font-medium">{task.title}</div>
                <StatusBadge status={task.status} />
              </div>
              {task.memory && (
                <p className="mt-2 break-words text-sm leading-6 text-muted-foreground">
                  {task.memory.summary}
                </p>
              )}
              <div className="mt-4 grid gap-2">
                {task.updates.slice(0, 3).map((update) => (
                  <div
                    key={update.id}
                    className="border-l-2 border-emerald-300 bg-muted/35 py-2 pl-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{update.date}</span>
                      <StatusBadge status={update.status} />
                      <Evidence count={update.evidenceRefs.length} />
                    </div>
                    <p className="mt-1 break-words text-muted-foreground">{update.summary}</p>
                  </div>
                ))}
              </div>
            </article>
          ))}
          {detail.tasks.length === 0 && (
            <div className="bg-background px-5 py-8 text-sm text-muted-foreground">
              没有已生成的任务记忆。
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ProjectAnnotationEditor({
  detail,
  onSaved,
}: {
  detail: ProjectDetail;
  onSaved: () => Promise<void>;
}) {
  const annotation = detail.project.annotation;
  const [displayName, setDisplayName] = useState(annotation?.displayName ?? detail.project.name);
  const [status, setStatus] = useState<ProjectAnnotationStatus | "">(annotation?.status ?? "");
  const [summary, setSummary] = useState(
    annotation?.summary ?? detail.project.memory?.summary ?? "",
  );
  const [aliases, setAliases] = useState(annotation?.aliases.join(", ") ?? "");
  const [correctionNote, setCorrectionNote] = useState(annotation?.correctionNote ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(annotation?.displayName ?? detail.project.name);
    setStatus(annotation?.status ?? "");
    setSummary(annotation?.summary ?? detail.project.memory?.summary ?? "");
    setAliases(annotation?.aliases.join(", ") ?? "");
    setCorrectionNote(annotation?.correctionNote ?? "");
  }, [annotation, detail.project.memory?.summary, detail.project.name]);

  const saveAnnotation = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const input: ProjectAnnotationInput = {
        displayName,
        status: status || null,
        summary,
        aliases: splitAliasInput(aliases),
        correctionNote,
      };
      const response = await authFetch(
        `/api/projects/${encodeURIComponent(detail.project.id)}/annotation`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      await readJson(response);
      await onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-md border bg-background shadow-sm">
      <SectionHeader
        icon={<PencilLine className="size-4 text-sky-600" />}
        title="人工标注"
        meta={annotation ? `已更新 ${annotation.updatedAt.slice(0, 10)}` : "未标注"}
      />
      <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">项目名称</span>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">项目状态</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as ProjectAnnotationStatus | "")}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          >
            <option value="">沿用自动状态</option>
            <option value="active">活跃</option>
            <option value="blocked">阻塞</option>
            <option value="paused">暂停</option>
            <option value="done">完成</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm lg:col-span-2">
          <span className="font-medium">项目摘要</span>
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            rows={3}
            className="resize-y rounded-md border bg-background px-3 py-2 text-sm leading-6"
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">别名</span>
          <input
            value={aliases}
            onChange={(event) => setAliases(event.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">纠正说明</span>
          <input
            value={correctionNote}
            onChange={(event) => setCorrectionNote(event.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          />
        </label>
        {saveError && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive lg:col-span-2">
            {saveError}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-2">
          <div className="text-xs text-muted-foreground">
            原始名称：{detail.project.originalName}
          </div>
          <Button type="button" onClick={saveAnnotation} disabled={isSaving}>
            {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            保存标注
          </Button>
        </div>
      </div>
    </section>
  );
}

function MetricCard({
  icon,
  label,
  value,
  danger = false,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  danger?: boolean;
}) {
  return (
    <div className="rounded-md border bg-muted/25 px-4 py-3 transition-colors hover:bg-muted/40">
      <div className={danger ? "text-destructive" : "text-muted-foreground"}>
        <div className="flex items-center gap-2 text-sm">
          {icon}
          {label}
        </div>
      </div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function DetailMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-background px-5 py-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-2 truncate font-semibold">{value}</div>
    </div>
  );
}

function SectionHeader({ icon, title, meta }: { icon: ReactNode; title: string; meta: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b bg-muted/30 px-5 py-3">
      <div className="flex items-center gap-2 font-medium">
        {icon}
        {title}
      </div>
      <Badge variant="outline">{meta}</Badge>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const label = statusLabel(status);
  if (status === "blocked") {
    return <Badge variant="destructive">{label}</Badge>;
  }
  if (status === "done") {
    return <Badge className="border-transparent bg-emerald-600 text-white">{label}</Badge>;
  }
  if (status === "in_progress") {
    return <Badge className="border-transparent bg-sky-100 text-sky-800">{label}</Badge>;
  }
  if (status === "discovered") {
    return <Badge className="border-transparent bg-violet-100 text-violet-800">{label}</Badge>;
  }
  return <Badge variant="secondary">{label}</Badge>;
}

function MemoryStatusBadge({ status }: { status: string }) {
  const label = statusLabel(status);
  if (status === "active") {
    return <Badge className="border-transparent bg-emerald-100 text-emerald-800">{label}</Badge>;
  }
  return <Badge variant="outline">{label}</Badge>;
}

function Evidence({ count }: { count: number }) {
  return (
    <Badge variant="outline" className="gap-1">
      <FileText className="size-3" />
      证据 {count}
    </Badge>
  );
}

function splitAliasInput(value: string) {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    active: "活跃",
    blocked: "阻塞",
    paused: "暂停",
    done: "完成",
    in_progress: "进行中",
    discovered: "已发现",
  };
  return labels[status] ?? status;
}
