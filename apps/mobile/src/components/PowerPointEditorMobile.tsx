import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  ImagePlus,
  Play,
  Plus,
  Printer,
  Save,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';
import type { SlideItem, SlideLayout } from '../types';
import { isSafeImageDataUrl, readAndResizeImageFile } from '../utils/image';
import { exportPptToPptxBase64 } from '../utils/ooxml';
import { buildSlidesPrintableHtml, printHtmlDocument } from '../utils/print';

interface PowerPointEditorMobileProps {
  title: string;
  fileName: string;
  initialSlides: SlideItem[];
  autoSaveEnabled?: boolean;
  autoSaveIntervalSec?: number;
  onBack: () => void;
  onSaveDraft: (title: string, slides: SlideItem[]) => Promise<void> | void;
  onRegisterBackHandler?: (fn: (() => void) | null) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

const ACCENTS = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#38bdf8'];

const GRADIENT_PRESETS: Array<{ label: string; bgColor: string; gradient: string }> = [
  { label: 'Đêm xanh', bgColor: '#0f172a', gradient: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)' },
  { label: 'Tím vũ trụ', bgColor: '#1e1b4b', gradient: 'linear-gradient(135deg, #1e1b4b 0%, #581c87 100%)' },
  { label: 'Ngọc lục', bgColor: '#064e3b', gradient: 'linear-gradient(135deg, #064e3b 0%, #0f766e 100%)' },
  { label: 'Hoàng hôn', bgColor: '#431407', gradient: 'linear-gradient(135deg, #7c2d12 0%, #9a3412 55%, #1e1b4b 100%)' },
  { label: 'Đại dương', bgColor: '#0c4a6e', gradient: 'linear-gradient(135deg, #0f172a 0%, #0369a1 100%)' },
  { label: 'Hồng đậm', bgColor: '#500724', gradient: 'linear-gradient(135deg, #500724 0%, #9d174d 100%)' },
  { label: 'Than chì', bgColor: '#111827', gradient: 'linear-gradient(135deg, #111827 0%, #334155 100%)' },
];

const LAYOUT_OPTIONS: Array<{ id: SlideLayout; label: string }> = [
  { id: 'title', label: 'Tiêu đề' },
  { id: 'bullets', label: 'Gạch đầu dòng' },
  { id: 'two-column', label: '2 cột' },
  { id: 'quote', label: 'Trích dẫn' },
];

const DEFAULT_SLIDE: SlideItem = {
  id: 'sl_default_1',
  title: 'Slide 1',
  body: 'Nhấn để chỉnh sửa nội dung...',
  layout: 'bullets',
  bgColor: '#0f172a',
  bgGradient: GRADIENT_PRESETS[0].gradient,
  accentColor: '#f97316',
};

export default function PowerPointEditorMobile({
  title: initialTitle,
  fileName,
  initialSlides,
  autoSaveEnabled = true,
  autoSaveIntervalSec = 30,
  onBack,
  onSaveDraft,
  onRegisterBackHandler,
  onOpenAi,
  onToast,
}: PowerPointEditorMobileProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(initialTitle);
  const [slides, setSlides] = useState<SlideItem[]>(
    initialSlides.length > 0 ? initialSlides : [DEFAULT_SLIDE],
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');
  const [presenting, setPresenting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editSeqRef = useRef(0);
  const markDirty = () => {
    editSeqRef.current += 1;
    setDirty(true);
  };

  const safeIdx = Math.min(Math.max(0, activeIdx), Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIdx] || DEFAULT_SLIDE;
  const activeLayout: SlideLayout = activeSlide.layout || 'bullets';
  const activeBgStyle =
    activeSlide.bgGradient || `linear-gradient(135deg, ${activeSlide.bgColor || '#0f172a'}, #020617)`;

  // Auto-save timer
  useEffect(() => {
    if (!autoSaveEnabled || !dirty) return;
    const ms = Math.max(5, autoSaveIntervalSec) * 1000;
    const timer = window.setTimeout(async () => {
      const capturedSeq = editSeqRef.current;
      await onSaveDraft(title, slides);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [autoSaveEnabled, autoSaveIntervalSec, dirty, title, slides, onSaveDraft]);

  const updateSlide = (patch: Partial<SlideItem>) => {
    markDirty();
    setSlides((prev) => prev.map((s, i) => (i === safeIdx ? { ...s, ...patch } : s)));
  };

  const addSlide = () => {
    markDirty();
    const accent = ACCENTS[slides.length % ACCENTS.length];
    const preset = GRADIENT_PRESETS[slides.length % GRADIENT_PRESETS.length];
    const next: SlideItem = {
      id: `sl_${Date.now()}`,
      title: `Slide ${slides.length + 1}`,
      body: '• Ý chính 1\n• Ý chính 2',
      layout: 'bullets',
      bgColor: preset.bgColor,
      bgGradient: preset.gradient,
      accentColor: accent,
    };
    setSlides((prev) => [...prev, next]);
    setActiveIdx(slides.length);
  };

  const duplicateSlide = () => {
    markDirty();
    const copy: SlideItem = {
      ...activeSlide,
      id: `sl_${Date.now()}_dup`,
      title: `${activeSlide.title} (bản sao)`,
    };
    setSlides((prev) => {
      const next = [...prev];
      next.splice(safeIdx + 1, 0, copy);
      return next;
    });
    setActiveIdx(safeIdx + 1);
    onToast('Đã nhân bản slide.');
  };

  const moveSlide = (delta: -1 | 1) => {
    const target = safeIdx + delta;
    if (target < 0 || target >= slides.length) return;
    markDirty();
    setSlides((prev) => {
      const next = [...prev];
      const [moved] = next.splice(safeIdx, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setActiveIdx(target);
  };

  const deleteSlide = () => {
    if (slides.length <= 1) {
      onToast('Cần ít nhất 1 slide.');
      return;
    }
    markDirty();
    setSlides((prev) => prev.filter((_, i) => i !== safeIdx));
    setActiveIdx((i) => Math.max(0, i - 1));
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImageFile(file, 960, 0.8);
      if (!isSafeImageDataUrl(dataUrl)) {
        onToast('Ảnh không hợp lệ.');
        return;
      }
      updateSlide({ imageDataUrl: dataUrl });
      onToast('Đã chèn ảnh vào slide.');
    } catch (err: any) {
      onToast(err?.message || 'Không chèn được ảnh.');
    }
  };

  const handlePrintPdf = () => {
    const html = buildSlidesPrintableHtml(title || 'TalosSlides', slides);
    const mode = printHtmlDocument(title || 'TalosSlides', html);
    onToast(mode === 'native' ? 'Đang mở hộp thoại In / Lưu PDF...' : 'Đang mở cửa sổ in trình duyệt...');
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
    onRegisterBackHandler?.(() => {
      void handleBack();
    });
    return () => onRegisterBackHandler?.(null);
  });

  const handleSave = async () => {
    try {
      const capturedSeq = editSeqRef.current;
      await onSaveDraft(title, slides);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
      onToast('Đã lưu bài thuyết trình.');
    } catch (err: any) {
      onToast(`Lỗi lưu bài thuyết trình: ${err?.message || err}`);
    }
  };

  const handleExport = async () => {
    try {
      setBusy(true);
      const capturedSeq = editSeqRef.current;
      await onSaveDraft(title, slides);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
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

  const renderSlidePreviewContent = (sl: SlideItem, presentMode: boolean) => {
    const layout = sl.layout || 'bullets';
    const hasImg = Boolean(sl.imageDataUrl && isSafeImageDataUrl(sl.imageDataUrl));

    if (layout === 'title') {
      return (
        <div className="flex flex-col items-center justify-center text-center flex-1 gap-3">
          <div className="w-16 h-1.5 rounded-full" style={{ background: sl.accentColor }} />
          <h1 className={presentMode ? 'text-4xl sm:text-5xl font-extrabold leading-tight' : 'text-2xl font-extrabold'}>
            {sl.title}
          </h1>
          <div className={`${presentMode ? 'text-xl sm:text-2xl' : 'text-sm'} text-slate-200 whitespace-pre-line`}>
            {sl.body}
          </div>
          {hasImg && (
            <img
              src={sl.imageDataUrl}
              alt=""
              className={`${presentMode ? 'max-h-56' : 'max-h-24'} rounded-xl object-contain mt-2`}
            />
          )}
        </div>
      );
    }

    if (layout === 'quote') {
      return (
        <div className="flex flex-col justify-center flex-1 gap-4">
          <div
            className="border-l-4 pl-4 italic text-slate-100 whitespace-pre-line leading-relaxed"
            style={{ borderColor: sl.accentColor, fontSize: presentMode ? '1.65rem' : '1rem' }}
          >
            “{sl.body}”
          </div>
          <div className={`${presentMode ? 'text-lg' : 'text-xs'} font-bold text-slate-300`}>— {sl.title}</div>
          {hasImg && (
            <img src={sl.imageDataUrl} alt="" className={`${presentMode ? 'max-h-40' : 'max-h-20'} rounded-xl object-contain`} />
          )}
        </div>
      );
    }

    if (layout === 'two-column') {
      return (
        <div className="flex flex-col flex-1 gap-3">
          <div className="w-14 h-1.5 rounded-full" style={{ background: sl.accentColor }} />
          <h1 className={presentMode ? 'text-3xl sm:text-4xl font-extrabold' : 'text-xl font-extrabold'}>{sl.title}</h1>
          <div className="grid grid-cols-2 gap-4 flex-1">
            <div className={`${presentMode ? 'text-lg sm:text-xl' : 'text-xs'} text-slate-200 whitespace-pre-line leading-relaxed`}>
              {sl.body}
            </div>
            <div className={`${presentMode ? 'text-lg sm:text-xl' : 'text-xs'} text-slate-200 whitespace-pre-line leading-relaxed border-l border-white/15 pl-3`}>
              {sl.bodyRight || ''}
            </div>
          </div>
          {hasImg && (
            <img src={sl.imageDataUrl} alt="" className={`${presentMode ? 'max-h-36' : 'max-h-16'} rounded-lg object-contain self-center`} />
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col justify-center flex-1 gap-3">
        <div className="w-14 h-1.5 rounded-full" style={{ background: sl.accentColor }} />
        <h1 className={presentMode ? 'text-3xl sm:text-5xl font-extrabold leading-tight' : 'text-xl font-extrabold'}>
          {sl.title}
        </h1>
        <div className={`flex ${hasImg ? 'flex-row items-center gap-4' : 'flex-col'} flex-1`}>
          <div className={`${presentMode ? 'text-lg sm:text-2xl' : 'text-sm'} text-slate-200 whitespace-pre-line leading-relaxed flex-1`}>
            {sl.body}
          </div>
          {hasImg && (
            <img
              src={sl.imageDataUrl}
              alt=""
              className={`${presentMode ? 'max-h-56 max-w-[40%]' : 'max-h-24 max-w-[38%]'} rounded-xl object-contain shrink-0`}
            />
          )}
        </div>
      </div>
    );
  };

  if (presenting) {
    return (
      <div
        className="slide-surface fixed inset-0 z-50 flex flex-col justify-between p-6 text-white overflow-hidden"
        style={{ background: activeBgStyle }}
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

        <div
          key={`${activeSlide.id}_${safeIdx}`}
          className={`my-auto max-w-4xl mx-auto w-full px-4 flex flex-col min-h-[55vh] justify-center ${
            slideDir === 'next' ? 'slide-anim-next' : 'slide-anim-prev'
          }`}
        >
          {renderSlidePreviewContent(activeSlide, true)}
        </div>

        <div className="safe-bottom flex items-center justify-center gap-6">
          <button
            disabled={safeIdx === 0}
            onClick={() => {
              setSlideDir('prev');
              setActiveIdx((i) => Math.max(0, i - 1));
            }}
            className="p-3 rounded-full bg-white/10 disabled:opacity-30 active:scale-95 transition"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            disabled={safeIdx === slides.length - 1}
            onClick={() => {
              setSlideDir('next');
              setActiveIdx((i) => Math.min(slides.length - 1, i + 1));
            }}
            className="p-3 rounded-full bg-white/10 disabled:opacity-30 active:scale-95 transition"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#090d16]">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleImagePick}
      />

      {/* Header */}
      <div className="safe-top bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-1.5">
        <button onClick={handleBack} className="p-2 rounded-xl hover:bg-slate-800 text-slate-200">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <input
          value={title}
          onChange={(e) => {
            markDirty();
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
          onClick={() => onOpenAi(`${activeSlide.title}\n${activeSlide.body}\n${activeSlide.bodyRight || ''}`)}
          className="p-2 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30"
          title="Talos AI"
        >
          <Sparkles className="w-4 h-4" />
        </button>
        <button
          onClick={handlePrintPdf}
          className="p-2 rounded-xl bg-slate-800 text-slate-200"
          title="In / Xuất PDF"
        >
          <Printer className="w-4 h-4" />
        </button>
        <button
          onClick={handleSave}
          className="p-2 rounded-xl bg-orange-600/20 text-orange-300 border border-orange-500/30"
          title="Lưu nháp"
        >
          <Save className="w-4 h-4" />
        </button>
        <button
          onClick={handleExport}
          disabled={busy}
          className="p-2 rounded-xl bg-slate-800 text-white disabled:opacity-50"
          title="Xuất PPTX"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Main slide editor */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        <div
          className="slide-surface aspect-video w-full rounded-2xl border border-slate-700/80 shadow-2xl p-4 flex flex-col relative overflow-hidden"
          style={{ background: activeBgStyle }}
        >
          <div className="w-12 h-1 rounded-full mb-2 shrink-0" style={{ background: activeSlide.accentColor }} />
          <input
            value={activeSlide.title}
            onChange={(e) => updateSlide({ title: e.target.value })}
            placeholder={activeLayout === 'quote' ? 'Tác giả / nguồn trích dẫn...' : 'Tiêu đề slide...'}
            className={`bg-transparent font-extrabold text-white outline-none mb-2 ${
              activeLayout === 'title' ? 'text-center text-xl sm:text-2xl' : 'text-lg sm:text-xl'
            }`}
          />
          {activeLayout === 'two-column' ? (
            <div className="grid grid-cols-2 gap-3 flex-1 min-h-0">
              <textarea
                value={activeSlide.body}
                onChange={(e) => updateSlide({ body: e.target.value })}
                placeholder="Cột trái..."
                className="bg-white/5 rounded-lg p-2 text-xs text-slate-100 outline-none resize-none leading-relaxed"
              />
              <textarea
                value={activeSlide.bodyRight || ''}
                onChange={(e) => updateSlide({ bodyRight: e.target.value })}
                placeholder="Cột phải..."
                className="bg-white/5 rounded-lg p-2 text-xs text-slate-100 outline-none resize-none leading-relaxed"
              />
            </div>
          ) : (
            <div className="flex gap-2.5 flex-1 min-h-0 items-center">
              <textarea
                value={activeSlide.body}
                onChange={(e) => updateSlide({ body: e.target.value })}
                placeholder={activeLayout === 'quote' ? 'Nhập câu trích dẫn nổi bật...' : 'Nội dung slide...'}
                className={`bg-transparent text-sm text-slate-100 outline-none resize-none leading-relaxed flex-1 h-full ${
                  activeLayout === 'title' ? 'text-center' : ''
                } ${activeLayout === 'quote' ? 'italic text-base border-l-2 border-white/40 pl-2.5' : ''}`}
              />
              {activeSlide.imageDataUrl && isSafeImageDataUrl(activeSlide.imageDataUrl) && (
                <div className="relative shrink-0 h-full max-w-[36%] flex items-center">
                  <img
                    src={activeSlide.imageDataUrl}
                    alt="Slide"
                    className="max-h-full max-w-full rounded-lg object-contain border border-white/20"
                  />
                  <button
                    onClick={() => updateSlide({ imageDataUrl: undefined })}
                    className="absolute -top-1 -right-1 p-1 rounded-full bg-red-600 text-white shadow"
                    title="Gỡ ảnh"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}
          <span className="absolute bottom-2 right-3 text-[10px] text-slate-300/80">
            {safeIdx + 1} / {slides.length}
          </span>
        </div>

        {/* Layout selector */}
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="text-[11px] font-semibold text-slate-400">Bố cục slide</div>
          <div className="grid grid-cols-4 gap-1.5">
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                onClick={() => updateSlide({ layout: opt.id })}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                  activeLayout === opt.id
                    ? 'bg-orange-600 text-white border-orange-500'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Gradient background presets */}
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="text-[11px] font-semibold text-slate-400">Nền gradient</div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {GRADIENT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() => updateSlide({ bgColor: preset.bgColor, bgGradient: preset.gradient })}
                title={preset.label}
                className={`w-12 h-8 rounded-lg border-2 shrink-0 transition ${
                  activeSlide.bgGradient === preset.gradient ? 'border-white scale-105' : 'border-slate-700'
                }`}
                style={{ background: preset.gradient }}
              />
            ))}
          </div>
        </div>

        {/* Accent colors + image & slide actions */}
        <div className="bg-[#111827] border border-slate-800 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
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
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => imageInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-slate-800 text-slate-200 border border-slate-700"
              title="Chèn ảnh"
            >
              <ImagePlus className="w-3.5 h-3.5" /> Ảnh
            </button>
            <button
              onClick={duplicateSlide}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700"
              title="Nhân bản slide"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              disabled={safeIdx === 0}
              onClick={() => moveSlide(-1)}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 disabled:opacity-30"
              title="Chuyển lên trước"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              disabled={safeIdx === slides.length - 1}
              onClick={() => moveSlide(1)}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 disabled:opacity-30"
              title="Chuyển xuống sau"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={deleteSlide}
              className="p-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-500/20"
              title="Xóa slide"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal slide strip */}
      <div className="safe-bottom bg-[#111827] border-t border-slate-800 p-2.5 flex items-center gap-2.5 overflow-x-auto no-scrollbar">
        {slides.map((sl, i) => (
          <button
            key={sl.id}
            onClick={() => {
              setSlideDir(i >= safeIdx ? 'next' : 'prev');
              setActiveIdx(i);
            }}
            className={`slide-surface w-28 aspect-video rounded-lg border-2 p-2 text-left shrink-0 flex flex-col justify-between transition ${
              i === safeIdx ? 'border-orange-500 scale-[1.03]' : 'border-slate-700 opacity-75'
            }`}
            style={{ background: sl.bgGradient || sl.bgColor }}
          >
            <div className="w-6 h-0.5 rounded-full" style={{ background: sl.accentColor }} />
            <div className="text-[10px] font-bold text-white line-clamp-2">{sl.title || `Slide ${i + 1}`}</div>
            <div className="text-[9px] text-slate-300">#{i + 1}</div>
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
