import React, { useState, useEffect } from 'react';
import { DownloadCloud, CheckCircle2, X } from 'lucide-react';
import { motion } from 'framer-motion';

export default function App() {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Đang kiểm tra bản cập nhật từ máy chủ Talos Office...');
  const [readyToRestart, setReadyToRestart] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [upToDate, setUpToDate] = useState(false);

  useEffect(() => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;

    const handleProgress = (data: any) => {
      if (typeof data?.progress === 'number') setProgress(data.progress);
      if (data?.status) setStatus(data.status);
      if (data?.readyToRestart) setReadyToRestart(true);
      if (data?.upToDate) setUpToDate(true);
      if (data?.error) setHasError(true);
    };

    const notifyReady = () => {
      try {
        if (ipc?.invoke) void ipc.invoke('updater:ready');
        else if (api?.invoke) void api.invoke('updater:ready');
      } catch {}
    };

    let unsub: (() => void) | undefined;
    if (api?.onUpdateProgress) {
      unsub = api.onUpdateProgress(handleProgress);
      notifyReady();
      return unsub;
    } else if (ipc?.on) {
      unsub = ipc.on('update-progress', handleProgress);
      notifyReady();
      return unsub;
    } else {
      const interval = setInterval(() => {
        setProgress((p) => {
          if (p >= 100) {
            clearInterval(interval);
            setStatus('Cập nhật hoàn tất! Sẵn sàng khởi động lại.');
            setReadyToRestart(true);
            return 100;
          }
          setStatus('Đang tải xuống bản cập nhật...');
          return p + 10;
        });
      }, 250);
      return () => clearInterval(interval);
    }
  }, []);

  const handleClose = () => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;
    if (api?.closeWindow) api.closeWindow();
    else if (ipc?.invoke) ipc.invoke('window-close');
    else window.close();
  };

  const handleRestartNow = () => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;
    if (api?.quitAndInstall) api.quitAndInstall();
    else if (ipc?.invoke) ipc.invoke('quit-and-install');
  };

  return (
    <div
      className="h-screen w-screen flex flex-col items-center justify-center bg-[#09090d] text-white font-sans overflow-hidden relative"
      style={{ WebkitAppRegion: 'drag' } as any}
    >
      <button
        className="absolute top-4 right-4 p-2 hover:bg-white/10 rounded-full transition-colors cursor-pointer"
        style={{ WebkitAppRegion: 'no-drag' } as any}
        onClick={handleClose}
        title="Đóng"
      >
        <X size={20} />
      </button>

      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="flex flex-col items-center gap-5 w-full max-w-md px-8"
      >
        <div className="p-4 bg-cyan-500/15 text-cyan-400 rounded-full border border-cyan-500/30">
          {readyToRestart || upToDate ? (
            <CheckCircle2 size={48} className="text-emerald-400" />
          ) : (
            <DownloadCloud size={48} />
          )}
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">Talos Office Updater</h1>
          <p className={`text-sm ${hasError ? 'text-rose-400' : 'text-zinc-300'}`}>{status}</p>
        </div>

        <div className="w-full bg-zinc-800 rounded-full h-3 overflow-hidden mt-1">
          <motion.div
            className="bg-gradient-to-r from-cyan-400 to-emerald-400 h-full rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ ease: 'linear', duration: 0.25 }}
          />
        </div>

        <div className="text-sm font-medium text-zinc-400">{Math.round(progress)}%</div>

        {readyToRestart && (
          <button
            onClick={handleRestartNow}
            style={{ WebkitAppRegion: 'no-drag' } as any}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-sm shadow-lg cursor-pointer transition-all"
          >
            🔄 Khởi động lại ngay để áp dụng
          </button>
        )}

        {(upToDate || hasError) && !readyToRestart && (
          <button
            onClick={handleClose}
            style={{ WebkitAppRegion: 'no-drag' } as any}
            className="px-5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-sm cursor-pointer transition-all"
          >
            Đóng
          </button>
        )}
      </motion.div>
    </div>
  );
}
