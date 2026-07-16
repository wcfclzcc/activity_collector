"use client";

import { useCallback, useEffect, useState } from "react";
import { useElectron } from "@/components/electron-provider";

interface CaptureSettingsProps {
  onConfigChange?: () => void;
}

export function CaptureSettings({ onConfigChange }: CaptureSettingsProps) {
  const { isElectron } = useElectron();
  const [intervalSec, setIntervalSec] = useState(60);
  const [jpegQuality, setJpegQuality] = useState(75);
  const [scaleRatio, setScaleRatio] = useState(1.0);
  const [hashThreshold, setHashThreshold] = useState(6);
  const [thumbWidth, setThumbWidth] = useState(480);
  const [thumbHeight, setThumbHeight] = useState(270);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      const result = await window.electron!.collector.getConfig();
      if (result.success && result.data) {
        setIntervalSec(result.data.capture.interval_sec);
        setJpegQuality(result.data.capture.jpeg_quality);
        setScaleRatio(result.data.capture.scale_ratio);
        setHashThreshold(result.data.hash_threshold);
        setThumbWidth(result.data.thumb_width);
        setThumbHeight(result.data.thumb_height);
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

      const captureResult = await window.electron.collector.updateConfig("capture", {
        interval_sec: intervalSec,
        jpeg_quality: jpegQuality,
        scale_ratio: scaleRatio,
      });

      if (!captureResult.success) {
        setError(captureResult.error || "保存截图设置失败");
        return;
      }

      const thumbResult = await window.electron.collector.updateConfig("", {
        hash_threshold: hashThreshold,
        thumb_width: thumbWidth,
        thumb_height: thumbHeight,
      });

      if (!thumbResult.success) {
        setError(thumbResult.error || "保存缩略图设置失败");
        return;
      }

      setSuccess(true);
      onConfigChange?.();
      setTimeout(() => setSuccess(false), 2000);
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

      const result = await window.electron.collector.resetConfig("capture");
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
      <h3 className="text-lg font-medium text-gray-900">截图设置</h3>

      <div className="space-y-3">
        <div>
          <label
            htmlFor="capture-interval"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            截图间隔（秒）
          </label>
          <input
            id="capture-interval"
            type="number"
            min="1"
            max="3600"
            value={intervalSec}
            onChange={(e) => setIntervalSec(parseInt(e.target.value, 10) || 60)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1 text-sm text-gray-500">范围：1 - 3600 秒，默认 60 秒</p>
        </div>

        <div>
          <label
            htmlFor="capture-jpeg-quality"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            JPEG 质量
          </label>
          <input
            id="capture-jpeg-quality"
            type="range"
            min="40"
            max="95"
            value={jpegQuality}
            onChange={(e) => setJpegQuality(parseInt(e.target.value, 10))}
            className="w-full"
          />
          <div className="flex justify-between text-sm text-gray-500">
            <span>40（低质量）</span>
            <span className="font-medium">{jpegQuality}</span>
            <span>95（高质量）</span>
          </div>
        </div>

        <div>
          <label
            htmlFor="capture-scale-ratio"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            缩放比例
          </label>
          <input
            id="capture-scale-ratio"
            type="range"
            min="0.7"
            max="1.0"
            step="0.05"
            value={scaleRatio}
            onChange={(e) => setScaleRatio(parseFloat(e.target.value))}
            className="w-full"
          />
          <div className="flex justify-between text-sm text-gray-500">
            <span>0.7（70%）</span>
            <span className="font-medium">{scaleRatio}</span>
            <span>1.0（100%）</span>
          </div>
        </div>

        <div>
          <label
            htmlFor="capture-hash-threshold"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            哈希阈值
          </label>
          <input
            id="capture-hash-threshold"
            type="range"
            min="1"
            max="20"
            value={hashThreshold}
            onChange={(e) => setHashThreshold(parseInt(e.target.value, 10))}
            className="w-full"
          />
          <div className="flex justify-between text-sm text-gray-500">
            <span>1（敏感）</span>
            <span className="font-medium">{hashThreshold}</span>
            <span>20（宽松）</span>
          </div>
          <p className="mt-1 text-sm text-gray-500">值越大，去重越宽松</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="capture-thumb-width"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              缩略图宽度
            </label>
            <input
              id="capture-thumb-width"
              type="number"
              min="100"
              max="1920"
              value={thumbWidth}
              onChange={(e) => setThumbWidth(parseInt(e.target.value, 10) || 480)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label
              htmlFor="capture-thumb-height"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              缩略图高度
            </label>
            <input
              id="capture-thumb-height"
              type="number"
              min="100"
              max="1080"
              value={thumbHeight}
              onChange={(e) => setThumbHeight(parseInt(e.target.value, 10) || 270)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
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
