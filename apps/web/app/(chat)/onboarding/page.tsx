"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useElectron } from "@/components/electron-provider";
import { authFetch } from "@/lib/auth";

interface LlmConfig {
  api_key: string;
  model: string;
  base_url: string;
  provider: string;
  timeout_sec: number;
  temperature: number;
  max_tool_rounds: number;
}

const DEFAULT_LLM_FORM: LlmConfig = {
  api_key: "",
  model: "gpt-5.5",
  base_url: "https://socheap.ai/v1",
  provider: "openai_compatible",
  timeout_sec: 60,
  temperature: 0.2,
  max_tool_rounds: 30,
};

function joinStoragePath(root: string, ...parts: string[]): string {
  const separator = root.includes("\\") ? "\\" : "/";
  const trimmedRoot = root.replace(/[\\/]+$/, "");
  return [trimmedRoot, ...parts].filter(Boolean).join(separator);
}

export default function OnboardingPage() {
  const router = useRouter();
  const { isElectron, isReady } = useElectron();
  const [step, setStep] = useState<1 | 2>(1);
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(DEFAULT_LLM_FORM);
  const [storageRoot, setStorageRoot] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) {
      sessionStorage.setItem("auth_token", token);
    }
  }, []);

  useEffect(() => {
    if (!isReady) return;
    if (!isElectron || !window.electron) {
      setLoading(false);
      return;
    }

    async function loadInitialConfig() {
      try {
        setLoading(true);
        setError(null);

        const [llmResponse, collectorResult] = await Promise.all([
          authFetch("/api/settings/llm", { cache: "no-store" }),
          window.electron!.collector.getConfig(),
        ]);

        const llmPayload = await llmResponse.json();
        if (!llmResponse.ok || !llmPayload.success) {
          throw new Error(llmPayload.error || "加载大模型配置失败");
        }
        setLlmConfig({ ...DEFAULT_LLM_FORM, ...llmPayload.data });

        if (!collectorResult.success || !collectorResult.data) {
          throw new Error(collectorResult.error || "加载存储配置失败");
        }
        setStorageRoot(collectorResult.data.storage_root);
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载引导配置失败");
      } finally {
        setLoading(false);
      }
    }

    loadInitialConfig();
  }, [isElectron, isReady]);

  const derivedPaths = useMemo(
    () => ({
      dbPath: joinStoragePath(storageRoot, "data", "activity.sqlite"),
      captureRoot: joinStoragePath(storageRoot, "captures"),
      logPath: joinStoragePath(storageRoot, "logs", "collector.log"),
    }),
    [storageRoot],
  );

  const updateLlmField = <K extends keyof LlmConfig>(key: K, value: LlmConfig[K]) => {
    setLlmConfig((current) => ({ ...current, [key]: value }));
  };

  const saveLlmAndContinue = async () => {
    try {
      setSaving(true);
      setError(null);

      if (!llmConfig.api_key.trim()) {
        throw new Error("请填写 API 密钥");
      }
      if (!llmConfig.model.trim()) {
        throw new Error("请填写模型名称");
      }
      if (!llmConfig.base_url.trim()) {
        throw new Error("请填写 API 基础 URL");
      }

      const response = await authFetch("/api/settings/llm", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(llmConfig),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "保存大模型配置失败");
      }
      setLlmConfig({ ...DEFAULT_LLM_FORM, ...payload.data });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存大模型配置时出错");
    } finally {
      setSaving(false);
    }
  };

  const selectStorageRoot = async () => {
    if (!window.electron) return;
    try {
      setSelecting(true);
      setError(null);
      const result = await window.electron.collector.selectStorageRoot(storageRoot);
      if (!result.success) {
        throw new Error(result.error || "选择目录失败");
      }
      if (!result.canceled && result.path) {
        setStorageRoot(result.path);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "选择目录时出错");
    } finally {
      setSelecting(false);
    }
  };

  const completeOnboarding = async () => {
    if (!window.electron) return;
    try {
      setSaving(true);
      setError(null);

      if (!storageRoot.trim()) {
        throw new Error("请确认数据目录");
      }

      const pathResult = await window.electron.collector.updateConfig("path", {
        storage_root: storageRoot,
      });
      if (!pathResult.success) {
        throw new Error(pathResult.error || "保存存储目录失败");
      }

      await window.electron.config.update({
        onboarding: {
          completed: true,
          completedAt: new Date().toISOString(),
        },
      });

      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "完成引导时出错");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !isReady) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-500">
        正在加载引导配置...
      </main>
    );
  }

  if (!isElectron) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md rounded-lg border bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-gray-900">需要桌面应用环境</h1>
          <p className="mt-3 text-sm text-gray-600">
            首次引导需要访问本地配置和目录选择能力，请从 Electron 桌面端打开。
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 px-6 py-10">
      <div className="mx-auto max-w-3xl rounded-xl border bg-white p-8 shadow-sm">
        <div className="mb-8">
          <p className="text-sm font-medium text-blue-600">Activity Intelligence 首次引导</p>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">完成必要配置后开始使用</h1>
          <p className="mt-2 text-sm text-gray-600">
            先配置大模型接口，再确认本地数据存储目录。完成后会进入首页。
          </p>
        </div>

        <div className="mb-8 flex gap-3">
          <div
            className={`flex-1 rounded-lg border p-3 ${step === 1 ? "border-blue-500 bg-blue-50" : "border-gray-200"}`}
          >
            <div className="text-sm font-medium text-gray-900">1. 大模型配置</div>
            <div className="mt-1 text-xs text-gray-500">API Key、模型和 Base URL</div>
          </div>
          <div
            className={`flex-1 rounded-lg border p-3 ${step === 2 ? "border-blue-500 bg-blue-50" : "border-gray-200"}`}
          >
            <div className="text-sm font-medium text-gray-900">2. 数据目录</div>
            <div className="mt-1 text-xs text-gray-500">默认地址或手动选择</div>
          </div>
        </div>

        {step === 1 ? (
          <section className="space-y-4">
            <div>
              <label
                htmlFor="onboarding-api-key"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                API 密钥
              </label>
              <div className="relative">
                <input
                  id="onboarding-api-key"
                  type={showApiKey ? "text" : "password"}
                  value={llmConfig.api_key}
                  onChange={(e) => updateLlmField("api_key", e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-md border border-gray-300 px-3 py-2 pr-16 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((value) => !value)}
                  className="absolute inset-y-0 right-0 px-3 text-sm text-gray-500 hover:text-gray-700"
                >
                  {showApiKey ? "隐藏" : "显示"}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="onboarding-model"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                模型名称
              </label>
              <input
                id="onboarding-model"
                type="text"
                value={llmConfig.model}
                onChange={(e) => updateLlmField("model", e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="onboarding-base-url"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                API 基础 URL
              </label>
              <input
                id="onboarding-base-url"
                type="text"
                value={llmConfig.base_url}
                onChange={(e) => updateLlmField("base_url", e.target.value)}
                className="w-full rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            <div>
              <label
                htmlFor="onboarding-storage-root"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                数据目录
              </label>
              <div className="flex gap-2">
                <input
                  id="onboarding-storage-root"
                  type="text"
                  value={storageRoot}
                  onChange={(e) => setStorageRoot(e.target.value)}
                  className="flex-1 rounded-md border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={selectStorageRoot}
                  disabled={saving || selecting}
                  className="rounded-md bg-gray-200 px-4 py-2 text-gray-700 hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {selecting ? "选择中..." : "选择目录"}
                </button>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                可以直接使用默认目录，也可以选择其它磁盘目录。
              </p>
            </div>

            <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 space-y-1">
              <div>数据库：{derivedPaths.dbPath}</div>
              <div>截图：{derivedPaths.captureRoot}</div>
              <div>日志：{derivedPaths.logPath}</div>
            </div>

            <div className="rounded-md border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-700">
              如果选择了非默认数据目录，完成引导后建议重启应用，确保 Web 和采集器都使用新的目录。
            </div>
          </section>
        )}

        {error && (
          <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-8 flex justify-between">
          <button
            type="button"
            onClick={() => setStep(1)}
            disabled={step === 1 || saving}
            className="rounded-md bg-gray-200 px-4 py-2 text-gray-700 hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            上一步
          </button>
          {step === 1 ? (
            <button
              type="button"
              onClick={saveLlmAndContinue}
              disabled={saving}
              className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "保存中..." : "保存并继续"}
            </button>
          ) : (
            <button
              type="button"
              onClick={completeOnboarding}
              disabled={saving || selecting}
              className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "完成中..." : "完成并进入首页"}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
