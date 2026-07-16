"use client";

import { useCallback, useEffect, useState } from "react";
import { useElectron } from "@/components/electron-provider";

interface UiaSettingsProps {
  onConfigChange?: () => void;
}

export function UiaSettings({ onConfigChange }: UiaSettingsProps) {
  const { isElectron } = useElectron();
  const [enabled, setEnabled] = useState(true);
  const [timeoutMs, setTimeoutMs] = useState(350);
  const [maxNodes, setMaxNodes] = useState(800);
  const [minContentAreaRatio, setMinContentAreaRatio] = useState(0.25);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      const result = await window.electron!.collector.getConfig();
      if (result.success && result.data) {
        setEnabled(result.data.uia.enabled);
        setTimeoutMs(result.data.uia.timeout_ms);
        setMaxNodes(result.data.uia.max_nodes);
        setMinContentAreaRatio(result.data.uia.min_content_area_ratio);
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

      const result = await window.electron.collector.updateConfig("uia", {
        enabled,
        timeout_ms: timeoutMs,
        max_nodes: maxNodes,
        min_content_area_ratio: minContentAreaRatio,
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

      const result = await window.electron.collector.resetConfig("uia");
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
      <h3 className="text-lg font-medium text-gray-900">UIA 自动化设置</h3>

      <div className="space-y-3">
        <div className="flex items-center">
          <input
            type="checkbox"
            id="uia-enabled"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
          />
          <label htmlFor="uia-enabled" className="ml-2 block text-sm text-gray-900">
            启用 UIA 功能
          </label>
        </div>

        {enabled && (
          <>
            <div>
              <label htmlFor="uia-timeout" className="block text-sm font-medium text-gray-700 mb-1">
                超时时间（毫秒）
              </label>
              <input
                id="uia-timeout"
                type="number"
                min="50"
                max="5000"
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(parseInt(e.target.value, 10) || 350)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="mt-1 text-sm text-gray-500">范围：50 - 5000 毫秒，默认 350 毫秒</p>
            </div>

            <div>
              <label
                htmlFor="uia-max-nodes"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                最大节点数
              </label>
              <input
                id="uia-max-nodes"
                type="number"
                min="100"
                max="5000"
                value={maxNodes}
                onChange={(e) => setMaxNodes(parseInt(e.target.value, 10) || 800)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="mt-1 text-sm text-gray-500">范围：100 - 5000，默认 800</p>
            </div>

            <div>
              <label
                htmlFor="uia-min-content-area-ratio"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                最小内容区域比例
              </label>
              <input
                id="uia-min-content-area-ratio"
                type="range"
                min="0.1"
                max="1.0"
                step="0.05"
                value={minContentAreaRatio}
                onChange={(e) => setMinContentAreaRatio(parseFloat(e.target.value))}
                className="w-full"
              />
              <div className="flex justify-between text-sm text-gray-500">
                <span>0.1（10%）</span>
                <span className="font-medium">{minContentAreaRatio}</span>
                <span>1.0（100%）</span>
              </div>
            </div>
          </>
        )}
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
