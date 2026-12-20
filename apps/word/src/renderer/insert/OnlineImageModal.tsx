import React, { useState } from 'react';
import { InsertPictureEngine } from './InsertPictureEngine';
import { sanitizeImageUrl } from '../utils/sanitize';

export function OnlineImageModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [width, setWidth] = useState('420');
  const [height, setHeight] = useState('280');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const safePreviewUrl = sanitizeImageUrl(url);

  const handleInsert = () => {
    const safeUrl = sanitizeImageUrl(url);
    if (!safeUrl) {
      setError('URL phải là http://, https:// hợp lệ hoặc data:image/(png|jpeg|gif|webp);base64,... (không chứa SVG, khoảng trắng hoặc ký tự đặc biệt).');
      return;
    }
    const rawW = Number(width);
    const rawH = Number(height);
    const clampedW = Math.min(700, Math.max(40, Number.isFinite(rawW) && rawW > 0 ? Math.round(rawW) : 420));
    const clampedH = Math.min(900, Math.max(40, Number.isFinite(rawH) && rawH > 0 ? Math.round(rawH) : 280));
    InsertPictureEngine.insertFromUrl(safeUrl, clampedW, clampedH);
    setUrl('');
    setWidth('420');
    setHeight('280');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden font-sans">
        <div className="flex items-center justify-between px-4 py-3 bg-[#2b579a] text-white">
          <span className="font-semibold text-sm">Chèn ảnh từ URL</span>
          <button onClick={onClose} className="hover:bg-white/20 rounded px-2 py-0.5 text-sm">✕</button>
        </div>
        <div className="p-4 flex flex-col gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Đường dẫn ảnh (URL)</label>
            <input
              autoFocus
              value={url}
              onChange={(e) => { setUrl(e.target.value); setError(''); }}
              onKeyDown={(e) => e.key === 'Enter' && handleInsert()}
              placeholder="https://example.com/image.png"
              className="w-full px-2.5 py-2 border border-slate-300 rounded outline-none focus:border-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Rộng (px)</label>
              <input
                type="number"
                min={40}
                max={700}
                value={width}
                onChange={(e) => setWidth(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Cao (px)</label>
              <input
                type="number"
                min={40}
                max={900}
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
          </div>
          {error && <div className="text-red-600 text-[11px]">{error}</div>}
          {safePreviewUrl && (
            <div className="border border-slate-200 rounded p-2 bg-slate-50 flex justify-center">
              <img
                src={safePreviewUrl}
                alt="Preview"
                className="max-h-36 object-contain rounded"
                onError={() => setError('Không tải được ảnh xem trước từ URL này.')}
              />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50">
          <button onClick={onClose} className="px-3 py-1.5 rounded border border-slate-300 bg-white text-xs hover:bg-slate-100">Hủy</button>
          <button onClick={handleInsert} className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">Chèn ảnh</button>
        </div>
      </div>
    </div>
  );
}
