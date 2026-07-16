"use client";

import { useCallback, useEffect, useState } from "react";
import { useElectron } from "@/components/electron-provider";

interface InteractionSettingsProps {
  onConfigChange?: () => void;
}

export function InteractionSettings({ onConfigChange }: InteractionSettingsProps) {
  const { isElectron } = useElectron();
  const [enabled, setEnabled] = useState(true);
  const [mouseMoveEnabled, setMouseMoveEnabled] = useState(true);
  const [mouseClickEnabled, setMouseClickEnabled] = useState(true);
  const [mouseScrollEnabled, setMouseScrollEnabled] = useState(true);
  const [keyboardEnabled, setKeyboardEnabled] = useState(true);
  const [focusEnabled, setFocusEnabled] = useState(true);
  const [mouseMoveMinIntervalMs, setMouseMoveMinIntervalMs] = useState(250);
  const [keyboardCaptureText, setKeyboardCaptureText] = useState(true);
  const [flushIntervalSec, setFlushIntervalSec] = useState(1.0);
  const [maxBatchSize, setMaxBatchSize] = useState(200);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      const result = await window.electron!.collector.getConfig();
      if (result.success && result.data) {
        const interaction = result.data.interaction;
        setEnabled(interaction.enabled);
        setMouseMoveEnabled(interaction.mouse_move_enabled);
        setMouseClickEnabled(interaction.mouse_click_enabled);
        setMouseScrollEnabled(interaction.mouse_scroll_enabled);
        setKeyboardEnabled(interaction.keyboard_enabled);
        setFocusEnabled(interaction.focus_enabled);
        setMouseMoveMinIntervalMs(interaction.mouse_move_min_interval_ms);
        setKeyboardCaptureText(interaction.keyboard_capture_text);
        setFlushIntervalSec(interaction.flush_interval_sec);
        setMaxBatchSize(interaction.max_batch_size);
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

      const result = await window.electron.collector.updateConfig("interaction", {
        enabled,
        mouse_move_enabled: mouseMoveEnabled,
        mouse_click_enabled: mouseClickEnabled,
        mouse_scroll_enabled: mouseScrollEnabled,
        keyboard_enabled: keyboardEnabled,
        focus_enabled: focusEnabled,
        mouse_move_min_interval_ms: mouseMoveMinIntervalMs,
        keyboard_capture_text: keyboardCaptureText,
        flush_interval_sec: flushIntervalSec,
        max_batch_size: maxBatchSize,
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

      const result = await window.electron.collector.resetConfig("interaction");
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
      <h3 className="text-lg font-medium text-gray-900">交互事件追踪</h3>

      <div className="space-y-3">
        <div className="flex items-center">
          <input
            type="checkbox"
            id="interaction-enabled"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
          />
          <label htmlFor="interaction-enabled" className="ml-2 block text-sm text-gray-900">
            启用交互事件追踪
          </label>
        </div>

        {enabled && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="mouse-move"
                  checked={mouseMoveEnabled}
                  onChange={(e) => setMouseMoveEnabled(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="mouse-move" className="ml-2 block text-sm text-gray-900">
                  鼠标移动
                </label>
              </div>
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="mouse-click"
                  checked={mouseClickEnabled}
                  onChange={(e) => setMouseClickEnabled(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="mouse-click" className="ml-2 block text-sm text-gray-900">
                  鼠标点击
                </label>
              </div>
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="mouse-scroll"
                  checked={mouseScrollEnabled}
                  onChange={(e) => setMouseScrollEnabled(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="mouse-scroll" className="ml-2 block text-sm text-gray-900">
                  鼠标滚动
                </label>
              </div>
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="keyboard"
                  checked={keyboardEnabled}
                  onChange={(e) => setKeyboardEnabled(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="keyboard" className="ml-2 block text-sm text-gray-900">
                  键盘事件
                </label>
              </div>
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="focus"
                  checked={focusEnabled}
                  onChange={(e) => setFocusEnabled(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="focus" className="ml-2 block text-sm text-gray-900">
                  焦点事件
                </label>
              </div>
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="keyboard-text"
                  checked={keyboardCaptureText}
                  onChange={(e) => setKeyboardCaptureText(e.target.checked)}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="keyboard-text" className="ml-2 block text-sm text-gray-900">
                  键盘文本捕获
                </label>
              </div>
            </div>

            {mouseMoveEnabled && (
              <div>
                <label
                  htmlFor="interaction-mouse-move-interval"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  鼠标移动最小间隔（毫秒）
                </label>
                <input
                  id="interaction-mouse-move-interval"
                  type="number"
                  min="50"
                  max="5000"
                  value={mouseMoveMinIntervalMs}
                  onChange={(e) => setMouseMoveMinIntervalMs(parseInt(e.target.value, 10) || 250)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1 text-sm text-gray-500">范围：50 - 5000 毫秒，默认 250 毫秒</p>
              </div>
            )}

            <div>
              <label
                htmlFor="interaction-flush-interval"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                刷新间隔（秒）
              </label>
              <input
                id="interaction-flush-interval"
                type="number"
                min="0.1"
                max="60.0"
                step="0.1"
                value={flushIntervalSec}
                onChange={(e) => setFlushIntervalSec(parseFloat(e.target.value) || 1.0)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="mt-1 text-sm text-gray-500">范围：0.1 - 60.0 秒，默认 1.0 秒</p>
            </div>

            <div>
              <label
                htmlFor="interaction-max-batch-size"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                最大批处理大小
              </label>
              <input
                id="interaction-max-batch-size"
                type="number"
                min="10"
                max="1000"
                value={maxBatchSize}
                onChange={(e) => setMaxBatchSize(parseInt(e.target.value, 10) || 200)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="mt-1 text-sm text-gray-500">范围：10 - 1000，默认 200</p>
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
