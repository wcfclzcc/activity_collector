"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useElectron } from "@/components/electron-provider";

interface FilterSettingsProps {
  onConfigChange?: () => void;
}

interface RunningApplicationItem {
  pid: number;
  processName: string;
  displayName: string;
  windowTitle: string;
  path?: string;
}

function normalizeProcessName(name: string): string {
  const trimmed = name.trim();
  return trimmed.toLowerCase().endsWith(".exe") ? trimmed : `${trimmed}.exe`;
}

function uniqueProcessNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawName of names) {
    const name = normalizeProcessName(rawName);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(name);
  }
  return result.sort((a, b) => a.localeCompare(b, "en-US"));
}

export function FilterSettings({ onConfigChange }: FilterSettingsProps) {
  const { isElectron } = useElectron();
  const [ignoredProcessNames, setIgnoredProcessNames] = useState<string[]>([]);
  const [applications, setApplications] = useState<RunningApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const runningProcessNameSet = useMemo(
    () => new Set(applications.map((app) => app.processName.toLowerCase())),
    [applications],
  );

  const offlineProcessNames = useMemo(
    () => ignoredProcessNames.filter((name) => !runningProcessNameSet.has(name.toLowerCase())),
    [ignoredProcessNames, runningProcessNameSet],
  );

  const loadConfig = useCallback(async () => {
    const result = await window.electron!.collector.getConfig();
    if (!result.success || !result.data) {
      throw new Error(result.error || "加载配置失败");
    }
    setIgnoredProcessNames(uniqueProcessNames(result.data.ignore_process_names || []));
  }, []);

  const loadApplications = useCallback(async () => {
    const result = await window.electron!.collector.listApplications();
    if (!result.success || !result.data) {
      throw new Error(result.error || "读取进程列表失败");
    }
    setApplications(result.data);
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      await loadConfig();
      await loadApplications();
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载进程过滤配置失败");
    } finally {
      setLoading(false);
    }
  }, [loadApplications, loadConfig]);

  useEffect(() => {
    if (isElectron && window.electron) {
      loadInitialData();
    } else {
      setLoading(false);
    }
  }, [isElectron, loadInitialData]);

  const refreshApplications = async () => {
    if (!isElectron || !window.electron) {
      return;
    }
    try {
      setRefreshing(true);
      setError(null);
      await loadApplications();
    } catch (err) {
      setError(err instanceof Error ? err.message : "刷新进程列表失败");
    } finally {
      setRefreshing(false);
    }
  };

  const isIgnored = (processName: string) =>
    ignoredProcessNames.some((name) => name.toLowerCase() === processName.toLowerCase());

  const toggleProcessName = (processName: string, checked: boolean) => {
    const normalized = normalizeProcessName(processName);
    if (checked) {
      setIgnoredProcessNames((current) => uniqueProcessNames([...current, normalized]));
      return;
    }
    setIgnoredProcessNames((current) =>
      current.filter((name) => name.toLowerCase() !== normalized.toLowerCase()),
    );
  };

  const removeOfflineProcessName = (processName: string) => {
    setIgnoredProcessNames((current) =>
      current.filter((name) => name.toLowerCase() !== processName.toLowerCase()),
    );
  };

  const handleSave = async () => {
    if (!isElectron || !window.electron) {
      return;
    }
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);

      const result = await window.electron.collector.updateConfig("filter", {
        ignore_process_names: uniqueProcessNames(ignoredProcessNames),
        ignore_pids: [],
      });

      if (!result.success) {
        throw new Error(result.error || "保存失败");
      }

      setIgnoredProcessNames(uniqueProcessNames(ignoredProcessNames));
      setSuccess(true);
      onConfigChange?.();
      setTimeout(() => setSuccess(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存配置时出错");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!isElectron || !window.electron) {
      return;
    }
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);

      const result = await window.electron.collector.resetConfig("filter");
      if (!result.success) {
        throw new Error(result.error || "重置失败");
      }

      await loadConfig();
      setSuccess(true);
      onConfigChange?.();
      setTimeout(() => setSuccess(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "重置配置时出错");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-4 text-gray-500">加载中...</div>;
  }

  if (!isElectron) {
    return <div className="p-4 text-gray-500">进程过滤设置仅在桌面应用中可用。</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-medium text-gray-900">进程过滤列表</h3>
          <p className="mt-1 text-sm text-gray-500">
            勾选后按进程名过滤该应用的窗口、截图和交互采集。
          </p>
        </div>
        <button
          type="button"
          onClick={refreshApplications}
          disabled={refreshing || saving}
          className="inline-flex items-center gap-2 rounded-md bg-gray-100 px-3 py-2 text-sm text-gray-700 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
          刷新
        </button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="block text-sm font-medium text-gray-700">当前有窗口的应用</span>
          <span className="text-sm text-gray-500">已选 {ignoredProcessNames.length} 个</span>
        </div>

        <div className="max-h-96 overflow-y-auto rounded-md border border-gray-200">
          {applications.length === 0 ? (
            <div className="p-4 text-sm text-gray-500">未读取到当前有窗口的应用。</div>
          ) : (
            <div className="divide-y divide-gray-100">
              {applications.map((app) => {
                const checked = isIgnored(app.processName);
                return (
                  <label
                    key={`${app.processName}-${app.pid}`}
                    className="flex cursor-pointer items-start gap-3 p-3 hover:bg-gray-50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => toggleProcessName(app.processName, event.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-900">
                        {app.displayName}
                      </span>
                      <span className="mt-1 block truncate text-xs text-gray-500">
                        {app.processName} · PID {app.pid}
                        {app.windowTitle ? ` · ${app.windowTitle}` : ""}
                      </span>
                      {app.path && (
                        <span className="mt-1 block truncate text-xs text-gray-400">
                          {app.path}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {offlineProcessNames.length > 0 && (
        <div className="space-y-2">
          <span className="block text-sm font-medium text-gray-700">未运行但仍会过滤</span>
          <div className="flex flex-wrap gap-2">
            {offlineProcessNames.map((name) => (
              <span
                key={name}
                className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-800"
              >
                {name}
                <button
                  type="button"
                  onClick={() => removeOfflineProcessName(name)}
                  className="ml-2 text-gray-500 hover:text-gray-700"
                  aria-label={`移除 ${name}`}
                >
                  x
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          配置已保存
        </div>
      )}

      <div className="flex space-x-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "保存中..." : "保存"}
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={saving}
          className="rounded-md bg-gray-200 px-4 py-2 text-gray-700 hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          重置为默认值
        </button>
      </div>
    </div>
  );
}
