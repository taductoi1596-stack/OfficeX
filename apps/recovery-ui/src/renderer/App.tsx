import React, { useState, useEffect } from 'react';
import { AlertCircle, FileText, Check, Trash2, X } from 'lucide-react';

interface RecoveryItem {
  id: string;
  appName: string;
  fileName: string;
  timestamp: number;
}

export default function App() {
  const [items, setItems] = useState<RecoveryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;

    if (api?.getRecoveryItems) {
      api.getRecoveryItems()
        .then((res: RecoveryItem[]) => setItems(Array.isArray(res) ? res : []))
        .finally(() => setLoading(false));
    } else if (ipc?.invoke) {
      ipc.invoke('get-recovery-items')
        .then((res: RecoveryItem[]) => setItems(Array.isArray(res) ? res : []))
        .finally(() => setLoading(false));
    } else {
      setTimeout(() => {
        setItems([]);
        setLoading(false);
      }, 300);
    }
  }, []);

  const handleClose = () => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;
    if (api?.closeWindow) api.closeWindow();
    else if (ipc?.invoke) ipc.invoke('window-close');
    else window.close();
  };

  const handleResolve = async (action: 'recover' | 'discard') => {
    const api = (window as any).electronAPI;
    const ipc = (window as any).ipc;
    if (api?.resolveRecovery) {
      await api.resolveRecovery(action);
      handleClose();
    } else if (ipc?.invoke) {
      await ipc.invoke('resolve-recovery', action);
      handleClose();
    } else {
      window.close();
    }
  };

  return (
    <div
      className="h-screen w-screen flex flex-col bg-zinc-950 text-white font-sans relative"
      style={{ WebkitAppRegion: 'drag' } as any}
    >
      <button
        className="absolute top-4 right-4 p-2 hover:bg-white/10 rounded-full transition-colors cursor-pointer"
        style={{ WebkitAppRegion: 'no-drag' } as any}
        onClick={() => handleResolve('discard')}
        title="Đóng"
      >
        <X size={18} />
      </button>

      <div className="flex flex-col items-center justify-center p-8 border-b border-zinc-800">
        <div className="w-12 h-12 bg-red-500/20 text-red-500 rounded-full flex items-center justify-center mb-4">
          <AlertCircle size={28} />
        </div>
        <h1 className="text-2xl font-bold">Trung tâm Khôi phục (Recovery Center)</h1>
        <p className="text-zinc-400 mt-2 text-center text-sm">
          OfficeX đã đóng đột ngột. Các tài liệu sau đã được tự động sao lưu cho bạn.
        </p>
      </div>

      <div
        className="flex-1 overflow-y-auto p-4 space-y-3"
        style={{ WebkitAppRegion: 'no-drag' } as any}
      >
        {loading ? (
          <div className="text-center text-zinc-500 mt-10">Đang quét dữ liệu khôi phục...</div>
        ) : items.length === 0 ? (
          <div className="text-center text-zinc-500 mt-10">Không có tài liệu nào cần khôi phục.</div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="bg-zinc-900 border border-zinc-800 p-4 rounded-lg flex items-center gap-4 hover:border-zinc-700 transition-colors"
            >
              <div className="text-blue-400">
                <FileText size={24} />
              </div>
              <div className="flex-1">
                <h3 className="font-medium">{item.fileName}</h3>
                <p className="text-sm text-zinc-500">
                  {item.appName} • {new Date(item.timestamp).toLocaleTimeString('vi-VN')}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      <div
        className="p-4 border-t border-zinc-800 flex justify-end gap-3 bg-zinc-950"
        style={{ WebkitAppRegion: 'no-drag' } as any}
      >
        <button
          onClick={() => handleResolve('discard')}
          className="px-4 py-2 text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
        >
          <Trash2 size={16} /> Bỏ qua
        </button>
        <button
          onClick={() => handleResolve('recover')}
          className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
        >
          <Check size={16} /> Khôi phục tất cả
        </button>
      </div>
    </div>
  );
}
