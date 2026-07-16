"use client";

import { useCallback, useEffect, useState } from "react";
import { useElectron } from "@/components/electron-provider";

interface CollectorSettingsProps {
  onConfigChange?: () => void;
}

export function CollectorSettings({ onConfigChange }: CollectorSettingsProps) {
  const { isElectron } = useElectron();
  const [pollInterval, setPollInterval] = useState(0.5);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      const result = await window.electron!.collector.getConfig();
      if (result.success && result.data) {
        setPollInterval(result.data.poll_interval);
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

  const handleSave = async () => {
    if (!isElectron || !window.electron) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);

      const result = await window.electron.collector.updateConfig("", {
        poll_interval: pollInterval,
      });

      if (result.success) {
        setSuccess(true);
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

      const result = await window.electron.collector.resetConfig("");
      if (result.success) {
        await loadConfig();
        setSuccess(true);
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

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium text-gray-900">基础采集设置</h3>

      <div className="space-y-3">
        <div>
          <label
            htmlFor="collector-poll-interval"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            轮询间隔（秒）
          </label>
          <input
            id="collector-poll-interval"
            type="number"
            min="0.1"
            max="5.0"
            step="0.1"
            value={pollInterval}
            onChange={(e) => setPollInterval(parseFloat(e.target.value) || 0.5)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1 text-sm text-gray-500">范围：0.1 - 5.0 秒，默认 0.5 秒</p>
        </div>
      </div>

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
          disabled={saving}
          className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? "保存中..." : "保存"}
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={saving}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          重置为默认值
        </button>
      </div>
    </div>
  );
}
