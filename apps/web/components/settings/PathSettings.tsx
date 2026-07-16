"use client";

import { useCallback, useEffect, useState } from "react";
import { useElectron } from "@/components/electron-provider";

interface PathSettingsProps {
  onConfigChange?: () => void;
}

function joinStoragePath(root: string, ...parts: string[]): string {
  const separator = root.includes("\\") ? "\\" : "/";
  const trimmedRoot = root.replace(/[\\/]+$/, "");
  return [trimmedRoot, ...parts].filter(Boolean).join(separator);
}

export function PathSettings({ onConfigChange }: PathSettingsProps) {
  const { isElectron } = useElectron();
  const [storageRoot, setStorageRoot] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [restartRequired, setRestartRequired] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      const result = await window.electron!.collector.getConfig();
      if (result.success && result.data) {
        setStorageRoot(result.data.storage_root);
      }
    } catch (_err) {
      setError("加载配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isElectron && window.electron) {
      loadConfig();
    } else {
      setLoading(false);
    }
  }, [isElectron, loadConfig]);

  const handleSelectDirectory = async () => {
    if (!isElectron || !window.electron) return;
    try {
      setSelecting(true);
      setError(null);
      const result = await window.electron.collector.selectStorageRoot(storageRoot);
      if (!result.success) {
        setError(result.error || "选择目录失败");
        return;
      }
      if (!result.canceled && result.path) {
        setStorageRoot(result.path);
      }
    } catch (_err) {
      setError("选择目录时出错");
    } finally {
      setSelecting(false);
    }
  };

  const handleSave = async () => {
    if (!isElectron || !window.electron) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);
      setRestartRequired(false);

      const result = await window.electron.collector.updateConfig("path", {
        storage_root: storageRoot,
      });

      if (result.success) {
        await loadConfig();
        setSuccess(true);
        if (result.requiresRestart) {
          setRestartRequired(true);
        }
        onConfigChange?.();
        setTimeout(() => setSuccess(false), 2000);
      } else {
        setError(result.error || "保存失败");
      }
    } catch (_err) {
      setError("保存配置时出错");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!isElectron || !window.electron) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);
      setRestartRequired(false);

      const result = await window.electron.collector.resetConfig("path");
      if (result.success) {
        await loadConfig();
        setSuccess(true);
        setRestartRequired(true);
        onConfigChange?.();
        setTimeout(() => setSuccess(false), 2000);
      } else {
        setError(result.error || "重置失败");
      }
    } catch (_err) {
      setError("重置配置时出错");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-4 text-gray-500">加载中...</div>;
  }

  const dbPath = joinStoragePath(storageRoot, "data", "activity.sqlite");
  const captureRoot = joinStoragePath(storageRoot, "captures");
  const logPath = joinStoragePath(storageRoot, "logs", "collector.log");

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium text-gray-900">存储路径</h3>

      <div>
        <label htmlFor="storage-root" className="block text-sm font-medium text-gray-700 mb-1">
          数据目录
        </label>
        <div className="flex gap-2">
          <input
            id="storage-root"
            type="text"
            value={storageRoot}
            onChange={(e) => setStorageRoot(e.target.value)}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={handleSelectDirectory}
            disabled={saving || selecting}
            className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {selecting ? "选择中..." : "选择目录"}
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-500">
          应用会在该目录下自动创建数据库、截图和日志子目录。打包版默认位于 %LOCALAPPDATA%\Activity
          Intelligence。
        </p>
      </div>

      <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 space-y-1">
        <div>数据库：{dbPath}</div>
        <div>截图：{captureRoot}</div>
        <div>日志：{logPath}</div>
      </div>

      {restartRequired && (
        <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-700 text-sm">
          存储目录已更改，需要重启应用后才能完全生效。
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-red-700 text-sm">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-green-700 text-sm">
          配置已保存
        </div>
      )}

      <div className="flex space-x-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || selecting}
          className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? "保存中..." : "保存"}
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={saving || selecting}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          重置为默认值
        </button>
      </div>
    </div>
  );
}
