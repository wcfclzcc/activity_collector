'use client';

import React, { useState, useEffect } from 'react';
import { useElectron } from '@/components/electron-provider';

interface FilterSettingsProps {
  onConfigChange?: () => void;
}

export function FilterSettings({ onConfigChange }: FilterSettingsProps) {
  const { isElectron } = useElectron();
  const [ignoreProcessNames, setIgnoreProcessNames] = useState<string[]>([]);
  const [ignorePids, setIgnorePids] = useState<number[]>([]);
  const [newProcessName, setNewProcessName] = useState('');
  const [newPid, setNewPid] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (isElectron && window.electron) {
      loadConfig();
    } else {
      setLoading(false);
    }
  }, [isElectron]);

  const loadConfig = async () => {
    try {
      setLoading(true);
      const result = await window.electron!.collector.getConfig();
      if (result.success && result.data) {
        setIgnoreProcessNames(result.data.ignore_process_names || []);
        setIgnorePids(result.data.ignore_pids || []);
      }
    } catch (err) {
      setError('加载配置失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!isElectron || !window.electron) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);

      const result = await window.electron.collector.updateConfig('filter', {
        ignore_process_names: ignoreProcessNames,
        ignore_pids: ignorePids,
      });

      if (result.success) {
        setSuccess(true);
        onConfigChange?.();
        setTimeout(() => setSuccess(false), 2000);
      } else {
        setError(result.error || '保存失败');
      }
    } catch (err) {
      setError('保存配置时出错');
    } finally {
      setSaving(false);
    }
  };

  const addProcessName = () => {
    const name = newProcessName.trim();
    if (name && !ignoreProcessNames.includes(name)) {
      setIgnoreProcessNames([...ignoreProcessNames, name]);
      setNewProcessName('');
    }
  };

  const removeProcessName = (name: string) => {
    setIgnoreProcessNames(ignoreProcessNames.filter((n) => n !== name));
  };

  const addPid = () => {
    const pid = parseInt(newPid);
    if (!isNaN(pid) && pid > 0 && !ignorePids.includes(pid)) {
      setIgnorePids([...ignorePids, pid]);
      setNewPid('');
    }
  };

  const removePid = (pid: number) => {
    setIgnorePids(ignorePids.filter((p) => p !== pid));
  };

  const handleReset = async () => {
    if (!isElectron || !window.electron) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(false);

      const result = await window.electron.collector.resetConfig('filter');
      if (result.success) {
        await loadConfig();
        setSuccess(true);
        onConfigChange?.();
        setTimeout(() => setSuccess(false), 2000);
      } else {
        setError(result.error || '重置失败');
      }
    } catch (err) {
      setError('重置配置时出错');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-4 text-gray-500">加载中...</div>;
  }

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-medium text-gray-900">进程过滤列表</h3>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            忽略的进程名称
          </label>
          <div className="flex space-x-2 mb-2">
            <input
              type="text"
              value={newProcessName}
              onChange={(e) => setNewProcessName(e.target.value)}
              placeholder="例如: notepad.exe"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === 'Enter' && addProcessName()}
            />
            <button
              onClick={addProcessName}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
            >
              添加
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {ignoreProcessNames.map((name) => (
              <span
                key={name}
                className="inline-flex items-center px-3 py-1 rounded-full text-sm bg-gray-100 text-gray-800"
              >
                {name}
                <button
                  onClick={() => removeProcessName(name)}
                  className="ml-2 text-gray-500 hover:text-gray-700"
                >
                  ×
                </button>
              </span>
            ))}
            {ignoreProcessNames.length === 0 && (
              <span className="text-sm text-gray-500">暂无忽略的进程</span>
            )}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            忽略的进程 PID
          </label>
          <div className="flex space-x-2 mb-2">
            <input
              type="number"
              value={newPid}
              onChange={(e) => setNewPid(e.target.value)}
              placeholder="例如: 1234"
              min="1"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === 'Enter' && addPid()}
            />
            <button
              onClick={addPid}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
            >
              添加
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {ignorePids.map((pid) => (
              <span
                key={pid}
                className="inline-flex items-center px-3 py-1 rounded-full text-sm bg-gray-100 text-gray-800"
              >
                PID: {pid}
                <button
                  onClick={() => removePid(pid)}
                  className="ml-2 text-gray-500 hover:text-gray-700"
                >
                  ×
                </button>
              </span>
            ))}
            {ignorePids.length === 0 && (
              <span className="text-sm text-gray-500">暂无忽略的 PID</span>
            )}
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
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? '保存中...' : '保存'}
        </button>
        <button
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
