"use client";

import {
  Activity,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  FolderKanban,
  Loader2,
  RefreshCw,
  SquareStack,
} from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth";
import type { ReportPeriodKind, ReportPeriodSummary } from "@/types/reports";

interface ApiErrorBody {
  error: string;
  message?: string;
  missingDates?: string[];
}

const periodOptions: Array<{ kind: ReportPeriodKind; label: string }> = [
  { kind: "daily", label: "日报" },
  { kind: "weekly", label: "最近 7 天" },
  { kind: "monthly", label: "最近 30 天" },
];

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T;
  if (!response.ok) {
    const error = data as ApiErrorBody;
    throw Object.assign(new Error(error.message || error.error), error);
  }
  return data;
}

export default function ReportsPage() {
  const [kind, setKind] = useState<ReportPeriodKind>("daily");
  const [anchorDate, setAnchorDate] = useState(today);
  const [report, setReport] = useState<ReportPeriodSummary | null>(null);
  const [missingDates, setMissingDates] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setMissingDates([]);
    try {
      const response = await authFetch(`/api/reports/period?kind=${kind}&anchorDate=${anchorDate}`);
      const data = await readJson<ReportPeriodSummary>(response);
      setReport(data);
    } catch (err) {
      setReport(null);
      const apiError = err as Error & ApiErrorBody;
      if (apiError.error === "MISSING_DAILY_MEMORY") {
        setMissingDates(apiError.missingDates ?? []);
      }
      setError(apiError.message || String(err));
    } finally {
      setIsLoading(false);
    }
  }, [anchorDate, kind]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const buildMissing = async () => {
    if (missingDates.length === 0) return;
    setIsBuilding(true);
    setError(null);
    try {
      const response = await authFetch("/api/reports/build-daily", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dates: missingDates, force: false }),
      });
      await readJson(response);
      await loadReport();
    } catch (err) {
      const apiError = err as Error & ApiErrorBody;
      setError(apiError.message || String(err));
    } finally {
      setIsBuilding(false);
    }
  };

  const topTasks = useMemo(() => report?.tasks.slice(0, 8) ?? [], [report]);
  const maxRawEvents = useMemo(
    () => Math.max(1, ...(report?.dailyReports.map((item) => item.rawEvents) ?? [1])),
    [report],
  );
  const activePeriod = periodOptions.find((option) => option.kind === kind)?.label ?? kind;

  return (
    <AppShell title="活动报表">
      <div className="space-y-6">
        <section className="overflow-hidden rounded-md border bg-background shadow-sm">
          <div className="border-b bg-muted/45 px-5 py-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CalendarDays className="size-4 text-emerald-600" />
                  <span>{activePeriod}</span>
                </div>
                <div className="mt-2 truncate text-2xl font-semibold">
                  {report ? `${report.startDate} 至 ${report.endDate}` : anchorDate}
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="inline-flex rounded-md border bg-background p-1 shadow-sm">
                  {periodOptions.map((option) => (
                    <Button
                      key={option.kind}
                      type="button"
                      variant={kind === option.kind ? "default" : "ghost"}
                      size="sm"
                      onClick={() => setKind(option.kind)}
                      className="shadow-none"
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={anchorDate}
                    onChange={(event) => setAnchorDate(event.target.value)}
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={loadReport}
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <RefreshCw className="size-4" />
                    )}
                    刷新
                  </Button>
                </div>
              </div>
            </div>
          </div>
          <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              icon={<Clock3 className="size-4" />}
              label="活动天数"
              value={report ? `${report.stats.days}` : "--"}
              tone="emerald"
            />
            <Metric
              icon={<Activity className="size-4" />}
              label="原始活动"
              value={report ? `${report.stats.totalRawEvents}` : "--"}
              tone="sky"
            />
            <Metric
              icon={<FolderKanban className="size-4" />}
              label="项目"
              value={report ? `${report.stats.projects}` : "--"}
              tone="violet"
            />
            <Metric
              icon={<CheckCircle2 className="size-4" />}
              label="任务"
              value={report ? `${report.stats.tasks}` : "--"}
              tone="amber"
            />
          </div>
        </section>

        {error && (
          <section className="rounded-md border border-destructive/35 bg-background p-4 text-sm shadow-sm">
            <div className="flex items-start gap-2 text-destructive">
              <AlertTriangle className="mt-0.5 size-4" />
              <div className="min-w-0">
                <div className="font-medium">报表不可用</div>
                <div className="mt-1 break-words">{error}</div>
              </div>
            </div>
            {missingDates.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {missingDates.map((date) => (
                  <Badge key={date} variant="outline">
                    {date}
                  </Badge>
                ))}
                <Button type="button" size="sm" onClick={buildMissing} disabled={isBuilding}>
                  {isBuilding && <Loader2 className="size-4 animate-spin" />}
                  生成缺失日报
                </Button>
              </div>
            )}
          </section>
        )}

        {isLoading && !report ? (
          <div className="rounded-md border bg-background py-16 text-center text-sm text-muted-foreground shadow-sm">
            加载报表...
          </div>
        ) : report ? (
          <>
            <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
              <div className="rounded-md border bg-background shadow-sm">
                <SectionHeader
                  icon={<SquareStack className="size-4 text-emerald-600" />}
                  title="每日活动"
                  meta={`${report.dailyReports.length} 天`}
                />
                <div className="divide-y">
                  {report.dailyReports.map((item, index) => (
                    <article
                      key={item.id}
                      className="grid gap-3 px-4 py-4 transition-colors hover:bg-muted/25 sm:grid-cols-[96px_1fr]"
                    >
                      <div className="flex items-start gap-3 sm:block">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-100">
                          {index + 1}
                        </div>
                        <div className="mt-0 sm:mt-3">
                          <div className="font-medium">{item.date.slice(5)}</div>
                          <div className="text-xs text-muted-foreground">
                            {item.activityStart.slice(11, 16)} - {item.activityEnd.slice(11, 16)}
                          </div>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="break-words text-sm leading-6 text-foreground">
                          {item.summary}
                        </p>
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{
                              width: `${Math.max(6, (item.rawEvents / maxRawEvents) * 100)}%`,
                            }}
                          />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{item.rawEvents} 事件</Badge>
                          <Badge variant="outline">{item.interactionEvents} 输入</Badge>
                          <Badge variant="outline">{item.frames} 截图</Badge>
                          <EvidenceLine count={item.evidenceRefs.length} />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              <div className="rounded-md border bg-background shadow-sm">
                <SectionHeader
                  icon={<CheckCircle2 className="size-4 text-amber-600" />}
                  title="任务状态"
                  meta={`${report.stats.blockedTasks} 阻塞 / ${report.stats.completedTasks} 完成`}
                />
                <div className="divide-y">
                  {topTasks.map((task) => (
                    <article
                      key={task.id}
                      className="px-4 py-4 text-sm transition-colors hover:bg-muted/25"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate font-medium">{task.title}</div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {task.latestUpdateDate ?? "无更新日期"}
                          </div>
                        </div>
                        <StatusBadge status={task.status} />
                      </div>
                      {task.memory && (
                        <p className="mt-2 break-words leading-6 text-muted-foreground">
                          {task.memory.summary}
                        </p>
                      )}
                    </article>
                  ))}
                  {topTasks.length === 0 && (
                    <div className="px-4 py-8 text-sm text-muted-foreground">
                      没有已生成的任务记忆。
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-md border bg-background shadow-sm">
              <SectionHeader
                icon={<FolderKanban className="size-4 text-violet-600" />}
                title="项目进展"
                meta={`${report.projects.length} 个项目`}
              />
              <div className="grid gap-px bg-border md:grid-cols-2">
                {report.projects.map((project) => (
                  <article
                    key={project.id}
                    className="bg-background p-4 transition-colors hover:bg-muted/25"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-medium">{project.name}</div>
                      <Badge variant="outline">{project.updateCount} 更新</Badge>
                    </div>
                    {project.memory && (
                      <p className="mt-2 break-words text-sm leading-6 text-muted-foreground">
                        {project.memory.summary}
                      </p>
                    )}
                    <div className="mt-4 grid gap-2">
                      {project.updates.slice(0, 3).map((update) => (
                        <div
                          key={update.id}
                          className="border-l-2 border-violet-300 bg-muted/35 py-2 pl-3 text-sm"
                        >
                          <div className="font-medium">{update.date}</div>
                          <div className="mt-1 break-words text-muted-foreground">
                            {update.progress}
                          </div>
                          {update.blockers.length > 0 && (
                            <div className="mt-2 text-destructive">
                              阻塞：{update.blockers.join("；")}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
                {report.projects.length === 0 && (
                  <div className="bg-background px-4 py-8 text-sm text-muted-foreground">
                    没有已生成的项目记忆。
                  </div>
                )}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

function Metric({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tone: "emerald" | "sky" | "violet" | "amber";
}) {
  const toneClass = {
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    sky: "bg-sky-50 text-sky-700 ring-sky-100",
    violet: "bg-violet-50 text-violet-700 ring-violet-100",
    amber: "bg-amber-50 text-amber-700 ring-amber-100",
  }[tone];

  return (
    <div className="bg-background px-5 py-4 transition-colors hover:bg-muted/20">
      <div
        className={`inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs ring-1 ${toneClass}`}
      >
        {icon}
        {label}
      </div>
      <div className="mt-3 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function SectionHeader({ icon, title, meta }: { icon: ReactNode; title: string; meta: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b bg-muted/30 px-4 py-3">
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

function EvidenceLine({ count }: { count: number }) {
  return (
    <Badge variant="outline" className="gap-1">
      <FileText className="size-3" />
      证据 {count}
    </Badge>
  );
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    blocked: "阻塞",
    done: "完成",
    in_progress: "进行中",
    discovered: "已发现",
    active: "活跃",
  };
  return labels[status] ?? status;
}
