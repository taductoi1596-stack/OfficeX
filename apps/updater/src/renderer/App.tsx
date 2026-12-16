import React, { useState, useEffect } from 'react';
import { DownloadCloud, CheckCircle2, X } from 'lucide-react';
import { motion } from 'framer-motion';

export default function App() {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Đang kiểm tra bản cập nhật...');

  useEffect(() => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;

    if (api?.onUpdateProgress) {
      api.onUpdateProgress((data: any) => {
        if (typeof data?.progress === 'number') setProgress(data.progress);
        if (data?.status) setStatus(data.status);
      });
    } else if (ipc?.on) {
      return ipc.on('update-progress', (data: any) => {
        if (typeof data?.progress === 'number') setProgress(data.progress);
        if (data?.status) setStatus(data.status);
      });
    } else {
      const interval = setInterval(() => {
        setProgress((p) => {
          if (p >= 100) {
            clearInterval(interval);
            setStatus('Cập nhật hoàn tất! Đang khởi động lại...');
            return 100;
          }
          setStatus('Đang tải xuống bản cập nhật...');
          return p + 5;
        });
      }, 400);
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

  return (
    <div
      className="h-screen w-screen flex flex-col items-center justify-center bg-zinc-900 text-white font-sans overflow-hidden relative"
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
        className="flex flex-col items-center gap-6 w-full max-w-md px-8"
      >
        <div className="p-4 bg-blue-500/20 text-blue-400 rounded-full">
          {progress >= 100 ? (
            <CheckCircle2 size={48} className="text-green-400" />
          ) : (
            <DownloadCloud size={48} />
          )}
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">OfficeX Updater</h1>
          <p className="text-zinc-400 text-sm">{status}</p>
        </div>

        <div className="w-full bg-zinc-800 rounded-full h-3 overflow-hidden mt-2">
          <motion.div
            className="bg-blue-500 h-full rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ ease: 'linear', duration: 0.3 }}
          />
        </div>

        <div className="text-sm font-medium text-zinc-400">{Math.round(progress)}%</div>
      </motion.div>
    </div>
  );
}
