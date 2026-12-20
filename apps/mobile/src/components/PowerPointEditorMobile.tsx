import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Play,
  Plus,
  Save,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';
import type { SlideItem } from '../types';
import { exportPptToPptxBase64 } from '../utils/ooxml';

interface PowerPointEditorMobileProps {
  title: string;
  fileName: string;
  initialSlides: SlideItem[];
  onBack: () => void;
  onSaveDraft: (title: string, slides: SlideItem[]) => Promise<void> | void;
  onRegisterBackHandler?: (fn: (() => void) | null) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

const ACCENTS = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#38bdf8'];
const DEFAULT_SLIDE: SlideItem = {
  id: 'sl_default_1',
  title: 'Slide 1',
  body: 'Nhấn để chỉnh sửa nội dung...',
  bgColor: '#0f172a',
  accentColor: '#f97316',
};

export default function PowerPointEditorMobile({
  title: initialTitle,
  fileName,
  initialSlides,
  onBack,
  onSaveDraft,
  onRegisterBackHandler,
  onOpenAi,
  onToast,
}: PowerPointEditorMobileProps) {
  const [title, setTitle] = useState(initialTitle);
  const [slides, setSlides] = useState<SlideItem[]>(
    initialSlides.length > 0 ? initialSlides : [DEFAULT_SLIDE],
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const safeIdx = Math.min(Math.max(0, activeIdx), Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIdx] || DEFAULT_SLIDE;

  const updateSlide = (patch: Partial<SlideItem>) => {
    setDirty(true);
    setSlides((prev) => prev.map((s, i) => (i === safeIdx ? { ...s, ...patch } : s)));
  };

  const addSlide = () => {
    setDirty(true);
    const accent = ACCENTS[slides.length % ACCENTS.length];
    const next: SlideItem = {
      id: `sl_${Date.now()}`,
      title: `Slide ${slides.length + 1}`,
      body: '• Ý chính 1\n• Ý chính 2',
      bgColor: '#0f172a',
      accentColor: accent,
    };
    setSlides((prev) => [...prev, next]);
    setActiveIdx(slides.length);
  };

  const deleteSlide = () => {
    if (slides.length <= 1) {
      onToast('Cần ít nhất 1 slide.');
      return;
    }
    setDirty(true);
    setSlides((prev) => prev.filter((_, i) => i !== safeIdx));
    setActiveIdx((i) => Math.max(0, i - 1));
  };

  const handleBack = async () => {
    if (presenting) {
      setPresenting(false);
      return;
    }
    if (dirty) {
      await onSaveDraft(title, slides);
      onToast('Đã tự động lưu bản nháp bài thuyết trình.');
    }
    onBack();
  };

  React.useEffect(() => {
    onRegisterBackHandler?.(() => { void handleBack(); });
    return () => onRegisterBackHandler?.(null);
  });

  const handleExport = async () => {
    try {
      setBusy(true);
      await onSaveDraft(title, slides);
      setDirty(false);
      const b64 = await exportPptToPptxBase64(slides);
      const base = (title || fileName.replace(/\.pptx$/i, '') || 'TalosSlides').trim();
      const outName = base.toLowerCase().endsWith('.pptx') ? base : `${base}.pptx`;
      await PlatformBridge.files.saveBinaryAndShare(
        outName,
        b64,
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        true,
      );
      onToast(`Đã xuất ${outName}`);
    } catch (err: any) {
      if (/cancel/i.test(String(err?.message || err))) return;
      onToast(`Lỗi xuất PPTX: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  if (presenting) {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col justify-between p-6 text-white"
        style={{ background: `linear-gradient(135deg, ${activeSlide.bgColor}, #020617)` }}
      >
        <div className="safe-top flex items-center justify-between">
          <span className="text-xs px-3 py-1 rounded-full bg-white/10">
            Slide {safeIdx + 1} / {slides.length}
          </span>
          <button
            onClick={() => setPresenting(false)}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="my-auto max-w-3xl mx-auto w-full px-4">
          <div className="w-16 h-1.5 rounded-full mb-5" style={{ background: activeSlide.accentColor }} />
          <h1 className="text-3xl sm:text-5xl font-extrabold mb-6 leading-tight">
            {activeSlide.title}
          </h1>
          <div className="text-lg sm:text-2xl text-slate-200 whitespace-pre-line leading-relaxed">
            {activeSlide.body}
          </div>
        </div>

        <div className="safe-bottom flex items-center justify-center gap-6">
          <button
            disabled={safeIdx === 0}
            onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            className="p-3 rounded-full bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            disabled={safeIdx === slides.length - 1}
            onClick={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))}
            className="p-3 rounded-full bg-white/10 disabled:opacity-30"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#090d16]">
      {/* Header */}
      <div className="safe-top bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-2">
        <button onClick={handleBack} className="p-2 rounded-xl hover:bg-slate-800 text-slate-200">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <input
          value={title}
          onChange={(e) => {
            setDirty(true);
            setTitle(e.target.value);
          }}
          className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white outline-none truncate"
        />
        <button
          onClick={() => setPresenting(true)}
          className="p-2 rounded-xl bg-orange-600 text-white"
          title="Trình chiếu"
        >
          <Play className="w-4 h-4" />
        </button>
        <button
          onClick={() => onOpenAi(`${activeSlide.title}\n${activeSlide.body}`)}
          className="p-2 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30"
        >
          <Sparkles className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            onSaveDraft(title, slides);
            setDirty(false);
            onToast('Đã lưu bài thuyết trình.');
          }}
          className="p-2 rounded-xl bg-orange-600/20 text-orange-300 border border-orange-500/30"
        >
          <Save className="w-4 h-4" />
        </button>
        <button
          onClick={handleExport}
          disabled={busy}
          className="p-2 rounded-xl bg-slate-800 text-white disabled:opacity-50"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main slide editor */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        <div
          className="aspect-video w-full rounded-2xl border border-slate-700/80 shadow-2xl p-5 flex flex-col justify-center relative overflow-hidden"
          style={{ background: `linear-gradient(135deg, ${activeSlide.bgColor}, #020617)` }}
        >
          <div className="w-12 h-1 rounded-full mb-3" style={{ background: activeSlide.accentColor }} />
          <input
            value={activeSlide.title}
            onChange={(e) => updateSlide({ title: e.target.value })}
            placeholder="Tiêu đề slide..."
            className="bg-transparent text-xl sm:text-2xl font-extrabold text-white outline-none mb-2"
          />
          <textarea
            value={activeSlide.body}
            onChange={(e) => updateSlide({ body: e.target.value })}
            placeholder="Nội dung slide..."
            rows={5}
            className="bg-transparent text-sm text-slate-200 outline-none resize-none leading-relaxed flex-1"
          />
          <span className="absolute bottom-2 right-3 text-[10px] text-slate-400">
            {safeIdx + 1} / {slides.length}
          </span>
        </div>

        {/* Accent picker + actions */}
        <div className="flex items-center justify-between bg-[#111827] border border-slate-800 rounded-xl px-3 py-2">
          <div className="flex items-center gap-2">
            {ACCENTS.map((c) => (
              <button
                key={c}
                onClick={() => updateSlide({ accentColor: c })}
                className={`w-6 h-6 rounded-full border-2 ${
                  activeSlide.accentColor === c ? 'border-white scale-110' : 'border-transparent'
                }`}
                style={{ background: c }}
              />
            ))}
          </div>
          <button
            onClick={deleteSlide}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-red-500/15 text-red-300 border border-red-500/20"
          >
            <Trash2 className="w-3.5 h-3.5" /> Xóa
          </button>
        </div>
      </div>

      {/* Horizontal slide strip */}
      <div className="safe-bottom bg-[#111827] border-t border-slate-800 p-2.5 flex items-center gap-2.5 overflow-x-auto no-scrollbar">
        {slides.map((sl, i) => (
          <button
            key={sl.id}
            onClick={() => setActiveIdx(i)}
            className={`w-28 aspect-video rounded-lg border-2 p-2 text-left shrink-0 flex flex-col justify-between transition ${
              i === safeIdx ? 'border-orange-500 scale-[1.03]' : 'border-slate-700 opacity-75'
            }`}
            style={{ background: sl.bgColor }}
          >
            <div className="w-6 h-0.5 rounded-full" style={{ background: sl.accentColor }} />
            <div className="text-[10px] font-bold text-white line-clamp-2">{sl.title || `Slide ${i + 1}`}</div>
            <div className="text-[9px] text-slate-400">#{i + 1}</div>
          </button>
        ))}
        <button
          onClick={addSlide}
          className="w-20 aspect-video rounded-lg border border-dashed border-slate-600 flex flex-col items-center justify-center gap-1 text-slate-300 shrink-0 hover:border-orange-500"
        >
          <Plus className="w-5 h-5" />
          <span className="text-[10px]">Thêm</span>
        </button>
      </div>
    </div>
  );
}
