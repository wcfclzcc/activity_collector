"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useElectron } from "@/components/electron-provider";
import { CaptureSettings } from "@/components/settings/CaptureSettings";
import { CollectorSettings } from "@/components/settings/CollectorSettings";
import { FilterSettings } from "@/components/settings/FilterSettings";
import { InteractionSettings } from "@/components/settings/InteractionSettings";
import { LlmSettings } from "@/components/settings/LlmSettings";
import { PathSettings } from "@/components/settings/PathSettings";
import { UiaSettings } from "@/components/settings/UiaSettings";

interface AccordionItemProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function AccordionItem({ title, isOpen, onToggle, children }: AccordionItemProps) {
  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-3 flex items-center justify-between bg-gray-50 hover:bg-gray-100 transition-colors"
      >
        <span className="font-medium text-gray-900">{title}</span>
        <svg
          aria-hidden="true"
          className={`w-5 h-5 text-gray-500 transform transition-transform ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {isOpen && <div className="p-4 bg-white">{children}</div>}
    </div>
  );
}

export default function SettingsPage() {
  const { isElectron, collectorState, isReady } = useElectron();
  const [autoLaunch, setAutoLaunch] = useState(false);
  const [version, setVersion] = useState("");
  const [updateInfo, setUpdateInfo] = useState<{ version: string; downloadUrl: string } | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(["collector", "capture"]));

  // 从 URL 或 sessionStorage 获取 token
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token") || sessionStorage.getItem("auth_token");
    if (token) {
      sessionStorage.setItem("auth_token", token);
    }
  }, []);

  useEffect(() => {
    if (!isElectron || !window.electron) return;

    window.electron.autoLaunch.status().then(setAutoLaunch).catch(console.error);
    window.electron.app.version().then(setVersion).catch(console.error);
  }, [isElectron]);

  const toggleSection = (section: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  };

  const handleToggleAutoLaunch = async () => {
    if (!isElectron || !window.electron) return;
    const newState = await window.electron.autoLaunch.toggle();
    setAutoLaunch(newState);
  };

  const handleToggleCollector = async () => {
    if (!isElectron || !window.electron) return;
    if (collectorState?.status === "running") {
      await window.electron.collector.stop();
    } else {
      await window.electron.collector.start();
    }
  };

  const handleCheckUpdate = async () => {
    if (!isElectron || !window.electron) return;
    setChecking(true);
    try {
      const info = await window.electron.app.checkUpdate();
      setUpdateInfo(info);
    } finally {
      setChecking(false);
    }
  };

  const handleConfigChange = () => {
    console.log("Config updated");
  };

  // Show loading state until hydrated
  if (!isReady) {
    return (
      <AppShell title="设置">
        <p className="text-gray-500">加载中...</p>
      </AppShell>
    );
  }

  if (!isElectron) {
    return (
      <AppShell title="设置">
        <p className="text-gray-500">设置页面仅在桌面应用中可用。</p>
      </AppShell>
    );
  }

  return (
    <AppShell title="设置">
      <div className="space-y-8">
        {/* Collector Status */}
        <section className="border rounded-lg p-4">
          <h2 className="text-lg font-semibold mb-3">采集器状态</h2>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div
                className={`w-3 h-3 rounded-full ${
                  collectorState?.status === "running"
                    ? "bg-green-500"
                    : collectorState?.status === "paused"
                      ? "bg-yellow-500"
                      : "bg-red-500"
                }`}
              />
              <span className="capitalize">{collectorState?.status ?? "unknown"}</span>
            </div>
            <button
              type="button"
              onClick={handleToggleCollector}
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              {collectorState?.status === "running" ? "暂停" : "启动"}
            </button>
          </div>
          {collectorState?.lastError && (
            <p className="text-red-500 text-sm mt-2">{collectorState.lastError}</p>
          )}
        </section>

        {/* Auto Launch */}
        <section className="border rounded-lg p-4">
          <h2 className="text-lg font-semibold mb-3">开机自启</h2>
          <div className="flex items-center justify-between">
            <span>开机时自动启动应用</span>
            <button
              type="button"
              onClick={handleToggleAutoLaunch}
              className={`px-4 py-2 rounded ${
                autoLaunch
                  ? "bg-green-500 text-white hover:bg-green-600"
                  : "bg-gray-300 text-gray-700 hover:bg-gray-400"
              }`}
            >
              {autoLaunch ? "已启用" : "已禁用"}
            </button>
          </div>
        </section>

        {/* Collector Configuration */}
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">采集器配置</h2>

          <AccordionItem
            title="基础采集设置"
            isOpen={openSections.has("collector")}
            onToggle={() => toggleSection("collector")}
          >
            <CollectorSettings onConfigChange={handleConfigChange} />
          </AccordionItem>

          <AccordionItem
            title="截图设置"
            isOpen={openSections.has("capture")}
            onToggle={() => toggleSection("capture")}
          >
            <CaptureSettings onConfigChange={handleConfigChange} />
          </AccordionItem>

          <AccordionItem
            title="UIA 自动化设置"
            isOpen={openSections.has("uia")}
            onToggle={() => toggleSection("uia")}
          >
            <UiaSettings onConfigChange={handleConfigChange} />
          </AccordionItem>

          <AccordionItem
            title="交互事件追踪"
            isOpen={openSections.has("interaction")}
            onToggle={() => toggleSection("interaction")}
          >
            <InteractionSettings onConfigChange={handleConfigChange} />
          </AccordionItem>

          <AccordionItem
            title="进程过滤列表"
            isOpen={openSections.has("filter")}
            onToggle={() => toggleSection("filter")}
          >
            <FilterSettings onConfigChange={handleConfigChange} />
          </AccordionItem>

          <AccordionItem
            title="存储路径"
            isOpen={openSections.has("path")}
            onToggle={() => toggleSection("path")}
          >
            <PathSettings onConfigChange={handleConfigChange} />
          </AccordionItem>

          <AccordionItem
            title="LLM 分析参数"
            isOpen={openSections.has("llm")}
            onToggle={() => toggleSection("llm")}
          >
            <LlmSettings onConfigChange={handleConfigChange} />
          </AccordionItem>
        </div>

        {/* Update */}
        <section className="border rounded-lg p-4">
          <h2 className="text-lg font-semibold mb-3">版本更新</h2>
          <div className="flex items-center justify-between">
            <span>当前版本: {version}</span>
            <button
              type="button"
              onClick={handleCheckUpdate}
              disabled={checking}
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50"
            >
              {checking ? "检查中..." : "检查更新"}
            </button>
          </div>
          {updateInfo && (
            <div className="mt-3 p-3 bg-blue-50 rounded">
              <p>新版本 {updateInfo.version} 已可用</p>
              <a
                href={updateInfo.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-500 underline"
              >
                前往下载
              </a>
            </div>
          )}
        </section>

        {/* Logs */}
        <section className="border rounded-lg p-4">
          <h2 className="text-lg font-semibold mb-3">日志</h2>
          <a href="/logs" className="text-blue-500 underline">
            查看运行日志
          </a>
        </section>
      </div>
    </AppShell>
  );
}
