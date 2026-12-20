import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Moon,
  Save,
  Sun,
  Trash2,
  Type,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { APP_VERSION, PlatformBridge } from '../bridge/PlatformBridge';
import type { AppSettings, MobileVersionInfo } from '../types';

interface SettingsTabProps {
  settings: AppSettings;
  draftCount: number;
  versionInfo: MobileVersionInfo | null;
  onChangeSettings: (next: AppSettings) => void;
  onClearDrafts: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onToast: (msg: string) => void;
}

const INTERVAL_OPTIONS = [15, 30, 60, 120];

export default function SettingsTab({
  settings,
  draftCount,
  versionInfo,
  onChangeSettings,
  onClearDrafts,
  onCheckUpdate,
  onToast,
}: SettingsTabProps) {
  const [health, setHealth] = useState<{ ok: boolean; latencyMs: number; error?: string } | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleCheckHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await PlatformBridge.shell.checkHealthWithLatency();
      setHealth(res);
      onToast(
        res.ok
          ? `Server hoạt động tốt (${res.latencyMs} ms)`
          : `Mất kết nối server (${res.latencyMs} ms)`,
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearDrafts();
      setConfirmClearOpen(false);
      onToast('Đã xóa toàn bộ bản nháp lưu trên máy.');
    } catch {
      onToast('Không thể xóa cache bản nháp.');
    } finally {
      setClearing(false);
    }
  };

  const handleUpdateClick = async () => {
    setCheckingUpdate(true);
    try {
      await onCheckUpdate();
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div className="p-4 pb-24 space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-white">Cài đặt</h2>
        <p className="text-xs text-slate-400">Tùy chỉnh giao diện, tự động lưu, dữ liệu cục bộ & kết nối.</p>
      </div>

      {/* Appearance */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-4">
        <div className="text-xs font-bold text-slate-400 uppercase tracking-wide">Giao diện</div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {settings.theme === 'dark' ? (
              <Moon className="w-4 h-4 text-blue-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
            <div>
              <div className="text-sm font-semibold text-white">Chế độ màu</div>
              <div className="text-[11px] text-slate-400">
                {settings.theme === 'dark' ? 'Giao diện tối (Dark)' : 'Giao diện sáng (Light)'}
              </div>
            </div>
          </div>
          <div className="flex rounded-xl bg-slate-800 p-1 gap-1">
            <button
              onClick={() => onChangeSettings({ ...settings, theme: 'dark' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                settings.theme === 'dark' ? 'bg-blue-600 text-white' : 'text-slate-300'
              }`}
            >
              <Moon className="w-3 h-3" /> Tối
            </button>
            <button
              onClick={() => onChangeSettings({ ...settings, theme: 'light' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                settings.theme === 'light' ? 'bg-blue-600 text-white' : 'text-slate-300'
              }`}
            >
              <Sun className="w-3 h-3" /> Sáng
            </button>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Type className="w-4 h-4 text-emerald-400" />
            <div>
              <div className="text-sm font-semibold text-white">Cỡ chữ hiển thị</div>
              <div className="text-[11px] text-slate-400">Áp dụng tức thì toàn ứng dụng</div>
            </div>
          </div>
          <div className="flex rounded-xl bg-slate-800 p-1 gap-1">
            {([
              { id: 'small', label: 'Nhỏ' },
              { id: 'medium', label: 'Vừa' },
              { id: 'large', label: 'Lớn' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                onClick={() => onChangeSettings({ ...settings, fontSize: opt.id })}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  settings.fontSize === opt.id ? 'bg-blue-600 text-white' : 'text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Auto-save */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
        <div className="text-xs font-bold text-slate-400 uppercase tracking-wide">Tự động lưu</div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Save className="w-4 h-4 text-orange-400" />
            <div>
              <div className="text-sm font-semibold text-white">Tự động lưu bản nháp</div>
              <div className="text-[11px] text-slate-400">Lưu ngầm khi chỉnh sửa Word, Excel, PPT</div>
            </div>
          </div>
          <button
            onClick={() => onChangeSettings({ ...settings, autoSave: !settings.autoSave })}
            className={`w-12 h-6 rounded-full transition relative ${
              settings.autoSave ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-label="Toggle auto-save"
          >
            <span
              className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                settings.autoSave ? 'translate-x-6' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
        {settings.autoSave && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-xs text-slate-300">Chu kỳ tự lưu</span>
            <div className="flex gap-1.5">
              {INTERVAL_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  onClick={() => onChangeSettings({ ...settings, autoSaveIntervalSec: sec })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    settings.autoSaveIntervalSec === sec
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Storage & cache */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
        <div className="text-xs font-bold text-slate-400 uppercase tracking-wide">Bộ nhớ cục bộ</div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300">Số bản nháp đang lưu trên máy</span>
          <span className="font-bold text-white">{draftCount} tệp</span>
        </div>
        <button
          onClick={() => setConfirmClearOpen(true)}
          disabled={draftCount === 0}
          className="w-full py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <Trash2 className="w-3.5 h-3.5" /> Xóa bộ nhớ đệm bản nháp
        </button>
      </div>

      {/* Server & Updates */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
        <div className="text-xs font-bold text-slate-400 uppercase tracking-wide">Hệ thống & Cập nhật</div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300">Trạng thái server API</span>
          {health ? (
            <span
              className={`font-bold flex items-center gap-1 ${
                health.ok ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {health.ok ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {health.ok ? `Online • ${health.latencyMs} ms` : `Offline • ${health.latencyMs} ms`}
            </span>
          ) : (
            <span className="text-slate-400">Chưa kiểm tra</span>
          )}
        </div>

        <button
          onClick={handleCheckHealth}
          disabled={checkingHealth}
          className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
          {checkingHealth ? 'Đang kiểm tra /api/v1/health...' : 'Kiểm tra kết nối server'}
        </button>

        <div className="border-t border-slate-800 pt-3 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Phiên bản ứng dụng</span>
            <span className="font-bold text-white">v{APP_VERSION}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Bản mới nhất trên server</span>
            <span className="text-slate-200">{versionInfo ? `v${versionInfo.version}` : '—'}</span>
          </div>
          <button
            onClick={handleUpdateClick}
            disabled={checkingUpdate}
            className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {versionInfo && versionInfo.version !== APP_VERSION ? (
              <Download className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {checkingUpdate ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật'}
          </button>
        </div>
      </div>

      {/* Confirmation dialog */}
      {confirmClearOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-[#111827] border border-slate-700 rounded-3xl p-5 space-y-4">
            <h3 className="text-base font-extrabold text-white">Xóa toàn bộ bản nháp?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Thao tác này sẽ xóa {draftCount} bản nháp lưu cục bộ trên thiết bị. Các tệp đã đồng bộ lên Cloud hoặc đã xuất ra máy sẽ không bị ảnh hưởng.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmClearOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                onClick={handleConfirmClear}
                disabled={clearing}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50"
              >
                {clearing ? 'Đang xóa...' : 'Xóa tất cả'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
