"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";

interface LlmSettingsProps {
  onConfigChange?: () => void;
}

interface LlmConfig {
  api_key: string;
  model: string;
  base_url: string;
  provider: string;
  timeout_sec: number;
  temperature: number;
  max_tool_rounds: number;
  permissions: {
    ocr: {
      enabled: boolean;
      allowSensitiveApps: boolean;
      deniedAppPatterns: string[];
    };
    tools: {
      screenshotEvidence: boolean;
      browserContext: boolean;
      devContext: boolean;
      interactionText: boolean;
    };
  };
}

const DEFAULT_FORM: LlmConfig = {
  api_key: "",
  model: "gpt-5.5",
  base_url: "https://socheap.ai/v1",
  provider: "openai_compatible",
  timeout_sec: 180,
  temperature: 0.2,
  max_tool_rounds: 30,
  permissions: {
    ocr: {
      enabled: true,
      allowSensitiveApps: true,
      deniedAppPatterns: [],
    },
    tools: {
      screenshotEvidence: true,
      browserContext: true,
      devContext: true,
      interactionText: true,
    },
  },
};

export function LlmSettings({ onConfigChange }: LlmSettingsProps) {
  const [config, setConfig] = useState<LlmConfig>(DEFAULT_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);

  const updateField = <K extends keyof LlmConfig>(key: K, value: LlmConfig[K]) => {
    setConfig((current) => ({ ...current, [key]: value }));
  };

  const updatePermission = (group: "ocr" | "tools", key: string, value: boolean | string[]) => {
    setConfig((current) => ({
      ...current,
      permissions: {
        ...current.permissions,
        [group]: {
          ...current.permissions[group],
          [key]: value,
        },
      },
    }));
  };

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await authFetch("/api/settings/llm", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Failed to load settings");
      }
      setConfig({ ...DEFAULT_FORM, ...payload.data });
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);

      if (!config.api_key.trim()) {
        throw new Error("请填写 API 密钥");
      }
      if (!config.model.trim()) {
        throw new Error("请填写模型名称");
      }
      if (!config.base_url.trim()) {
        throw new Error("请填写 API 基础 URL");
      }

      const response = await authFetch("/api/settings/llm", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Failed to save settings");
      }

      setConfig({ ...DEFAULT_FORM, ...payload.data });
      setSuccess(true);
      onConfigChange?.();
      setTimeout(() => setSuccess(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存配置时出错");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-4 text-gray-500">加载中...</div>;
  }

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium text-gray-900">LLM 分析参数</h3>

      <div className="space-y-3">
        <div>
          <label htmlFor="llm-api-key" className="block text-sm font-medium text-gray-700 mb-1">
            API 密钥
          </label>
          <div className="relative">
            <input
              id="llm-api-key"
              type={showApiKey ? "text" : "password"}
              value={config.api_key}
              onChange={(e) => updateField("api_key", e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2 pr-16 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute inset-y-0 right-0 px-3 text-gray-500 hover:text-gray-700"
            >
              {showApiKey ? "隐藏" : "显示"}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="llm-model" className="block text-sm font-medium text-gray-700 mb-1">
            模型名称
          </label>
          <input
            id="llm-model"
            type="text"
            value={config.model}
            onChange={(e) => updateField("model", e.target.value)}
            placeholder="例如: gpt-5.5"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="llm-base-url" className="block text-sm font-medium text-gray-700 mb-1">
            API 基础 URL
          </label>
          <input
            id="llm-base-url"
            type="text"
            value={config.base_url}
            onChange={(e) => updateField("base_url", e.target.value)}
            placeholder="例如: https://api.openai.com/v1"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="llm-provider" className="block text-sm font-medium text-gray-700 mb-1">
            提供商
          </label>
          <input
            id="llm-provider"
            type="text"
            value={config.provider}
            onChange={(e) => updateField("provider", e.target.value)}
            placeholder="例如: openai_compatible"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="llm-timeout-sec" className="block text-sm font-medium text-gray-700 mb-1">
            超时时间（秒）
          </label>
          <input
            id="llm-timeout-sec"
            type="number"
            min="10"
            max="300"
            value={config.timeout_sec}
            onChange={(e) => updateField("timeout_sec", Number.parseInt(e.target.value, 10) || 180)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1 text-sm text-gray-500">范围：10 - 300 秒，默认 180 秒</p>
        </div>

        <div>
          <label htmlFor="llm-temperature" className="block text-sm font-medium text-gray-700 mb-1">
            温度
          </label>
          <input
            id="llm-temperature"
            type="range"
            min="0"
            max="2"
            step="0.1"
            value={config.temperature}
            onChange={(e) => updateField("temperature", Number.parseFloat(e.target.value))}
            className="w-full"
          />
          <div className="flex justify-between text-sm text-gray-500">
            <span>0.0（精确）</span>
            <span className="font-medium">{config.temperature}</span>
            <span>2.0（发散）</span>
          </div>
        </div>

        <div>
          <label
            htmlFor="llm-max-tool-rounds"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            最大工具轮次
          </label>
          <input
            id="llm-max-tool-rounds"
            type="number"
            min="1"
            max="100"
            value={config.max_tool_rounds}
            onChange={(e) =>
              updateField("max_tool_rounds", Number.parseInt(e.target.value, 10) || 30)
            }
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1 text-sm text-gray-500">范围：1 - 100，默认 30</p>
        </div>

        <div className="border-t pt-4 space-y-3">
          <h4 className="font-medium text-gray-900">分析权限</h4>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-700">允许截图 OCR</span>
            <input
              type="checkbox"
              checked={config.permissions.ocr.enabled}
              onChange={(e) => updatePermission("ocr", "enabled", e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-700">允许微信/聊天工具 OCR</span>
            <input
              type="checkbox"
              checked={config.permissions.ocr.allowSensitiveApps}
              onChange={(e) => updatePermission("ocr", "allowSensitiveApps", e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-700">允许截图证据采样</span>
            <input
              type="checkbox"
              checked={config.permissions.tools.screenshotEvidence}
              onChange={(e) => updatePermission("tools", "screenshotEvidence", e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-700">允许浏览器上下文</span>
            <input
              type="checkbox"
              checked={config.permissions.tools.browserContext}
              onChange={(e) => updatePermission("tools", "browserContext", e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-700">允许开发上下文</span>
            <input
              type="checkbox"
              checked={config.permissions.tools.devContext}
              onChange={(e) => updatePermission("tools", "devContext", e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-700">允许文本上下文分析</span>
            <input
              type="checkbox"
              checked={config.permissions.tools.interactionText}
              onChange={(e) => updatePermission("tools", "interactionText", e.target.checked)}
            />
          </label>
          <div>
            <label
              htmlFor="denied-app-patterns"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              OCR 禁止应用关键词
            </label>
            <input
              id="denied-app-patterns"
              type="text"
              value={config.permissions.ocr.deniedAppPatterns.join(", ")}
              onChange={(e) =>
                updatePermission(
                  "ocr",
                  "deniedAppPatterns",
                  e.target.value
                    .split(",")
                    .map((item) => item.trim())
                    .filter(Boolean),
                )
              }
              placeholder="例如: 银行, password manager"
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
          配置已保存，下一次对话生效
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
          onClick={loadConfig}
          disabled={saving}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:opacity-50"
        >
          重新加载
        </button>
      </div>
    </div>
  );
}
