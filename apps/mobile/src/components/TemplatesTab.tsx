import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Search, X } from 'lucide-react';
import {
  buildExcelTemplateSheets,
  buildPptTemplateSlides,
  buildWordTemplateHtml,
  TEMPLATE_TOPICS,
  TEMPLATES_CATALOG,
} from '../data/templatesCatalog';
import type { AppKind, TemplateItem } from '../types';

interface TemplatesTabProps {
  onUseTemplate: (tpl: TemplateItem) => void;
  onRegisterBackHandler?: (fn: (() => void) | null) => void;
}

const APP_FILTERS: Array<{ id: 'all' | AppKind; label: string }> = [
  { id: 'all', label: 'Tất cả (36)' },
  { id: 'word', label: 'Word (12)' },
  { id: 'excel', label: 'Excel (12)' },
  { id: 'powerpoint', label: 'PPT (12)' },
];

interface WordPreviewBlock {
  tag: 'h1' | 'h2' | 'p';
  text: string;
}

function extractWordBlocks(templateId: string, maxBlocks = 6): WordPreviewBlock[] {
  const html = buildWordTemplateHtml(templateId);
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const blocks: WordPreviewBlock[] = [];
    for (const el of Array.from(doc.body.children)) {
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) continue;
      const t = el.tagName.toLowerCase();
      blocks.push({
        tag: t === 'h1' ? 'h1' : t === 'h2' ? 'h2' : 'p',
        text: txt,
      });
      if (blocks.length >= maxBlocks) break;
    }
    return blocks;
  } catch {
    return [];
  }
}

function TemplateMiniPreview({ tpl }: { tpl: TemplateItem }) {
  const wordBlocks = useMemo(
    () => (tpl.app === 'word' ? extractWordBlocks(tpl.id, 5) : []),
    [tpl.app, tpl.id],
  );
  const excelPreview = useMemo(() => {
    if (tpl.app !== 'excel') return null;
    const sheet = buildExcelTemplateSheets(tpl.id)[0];
    if (!sheet) return null;
    const nonEmptyRows = sheet.rows.filter((r) => r.some((c) => c.trim() !== '')).slice(0, 5);
    let maxCol = 3;
    for (const r of nonEmptyRows) {
      for (let c = r.length - 1; c >= 0; c--) {
        if (r[c]?.trim()) {
          if (c + 1 > maxCol) maxCol = Math.min(4, c + 1);
          break;
        }
      }
    }
    return nonEmptyRows.map((r) => r.slice(0, maxCol));
  }, [tpl.app, tpl.id]);
  const pptFirstSlide = useMemo(
    () => (tpl.app === 'powerpoint' ? buildPptTemplateSlides(tpl.id)[0] : null),
    [tpl.app, tpl.id],
  );

  if (tpl.app === 'word') {
    return (
      <div className="w-full h-full bg-white text-slate-800 rounded-lg p-2 overflow-hidden shadow-inner flex flex-col gap-0.5">
        {wordBlocks.length === 0 ? (
          <div className="text-[7px] text-slate-400 italic">Trang trắng A4...</div>
        ) : (
          wordBlocks.map((b, i) => (
            <div
              key={i}
              className={
                b.tag === 'h1'
                  ? 'text-[7.5px] font-extrabold text-blue-900 leading-tight truncate'
                  : b.tag === 'h2'
                    ? 'text-[6.5px] font-bold text-slate-900 leading-tight truncate mt-0.5'
                    : 'text-[5.8px] text-slate-600 leading-snug line-clamp-2'
              }
            >
              {b.text}
            </div>
          ))
        )}
      </div>
    );
  }

  if (tpl.app === 'excel') {
    return (
      <div className="w-full h-full bg-white rounded-lg overflow-hidden shadow-inner border border-slate-200">
        {!excelPreview || excelPreview.length === 0 ? (
          <div className="grid grid-cols-3 h-full">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="border-[0.5px] border-slate-200" />
            ))}
          </div>
        ) : (
          <table className="w-full border-collapse table-fixed">
            <tbody>
              {excelPreview.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className={`border-[0.5px] border-slate-300 px-1 py-[2px] text-[5.5px] truncate ${
                        ri === 0
                          ? 'bg-emerald-600 text-white font-bold'
                          : ri % 2 === 1
                            ? 'bg-slate-50 text-slate-700'
                            : 'bg-white text-slate-700'
                      }`}
                    >
                      {cell.startsWith('=') ? 'fx' : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  // PowerPoint live miniature slide
  return (
    <div
      className="slide-surface w-full h-full rounded-lg p-2.5 flex flex-col justify-center overflow-hidden shadow-inner"
      style={{
        background: pptFirstSlide
          ? `linear-gradient(135deg, ${pptFirstSlide.bgColor}, #020617)`
          : '#0f172a',
      }}
    >
      <div
        className="w-5 h-[2px] rounded-full mb-1"
        style={{ background: pptFirstSlide?.accentColor || '#f97316' }}
      />
      <div className="text-[7.5px] font-extrabold text-white leading-tight line-clamp-2">
        {pptFirstSlide?.title || tpl.title}
      </div>
      <div className="text-[5.5px] text-slate-200/85 leading-snug line-clamp-2 mt-0.5 whitespace-pre-line">
        {pptFirstSlide?.body || tpl.desc}
      </div>
    </div>
  );
}

function TemplateFullPreview({ tpl }: { tpl: TemplateItem }) {
  const wordBlocks = useMemo(
    () => (tpl.app === 'word' ? extractWordBlocks(tpl.id, 18) : []),
    [tpl.app, tpl.id],
  );
  const excelSheet = useMemo(() => {
    if (tpl.app !== 'excel') return null;
    const sheet = buildExcelTemplateSheets(tpl.id)[0];
    if (!sheet) return null;
    const rows = sheet.rows.filter((r) => r.some((c) => c.trim() !== '')).slice(0, 10);
    let maxCol = 4;
    for (const r of rows) {
      for (let c = r.length - 1; c >= 0; c--) {
        if (r[c]?.trim()) {
          if (c + 1 > maxCol) maxCol = Math.min(6, c + 1);
          break;
        }
      }
    }
    return { name: sheet.name, rows: rows.map((r) => r.slice(0, maxCol)) };
  }, [tpl.app, tpl.id]);
  const pptSlides = useMemo(
    () => (tpl.app === 'powerpoint' ? buildPptTemplateSlides(tpl.id) : []),
    [tpl.app, tpl.id],
  );

  if (tpl.app === 'word') {
    return (
      <div className="bg-white text-slate-900 rounded-xl p-3.5 max-h-56 overflow-y-auto shadow-inner space-y-1.5 border border-slate-300">
        {wordBlocks.length === 0 ? (
          <div className="text-xs text-slate-400 italic">Bắt đầu với trang trắng A4 chuẩn.</div>
        ) : (
          wordBlocks.map((b, i) => (
            <div
              key={i}
              className={
                b.tag === 'h1'
                  ? 'text-sm font-extrabold text-blue-900'
                  : b.tag === 'h2'
                    ? 'text-xs font-bold text-slate-900 pt-1'
                    : 'text-[11px] text-slate-700 leading-relaxed'
              }
            >
              {b.text}
            </div>
          ))
        )}
      </div>
    );
  }

  if (tpl.app === 'excel') {
    return (
      <div className="bg-white rounded-xl overflow-auto max-h-56 border border-slate-300">
        {!excelSheet || excelSheet.rows.length === 0 ? (
          <div className="p-4 text-xs text-slate-400 italic text-center">Bảng tính trống Sheet1</div>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <tbody>
              {excelSheet.rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className={`border border-slate-200 px-2 py-1 whitespace-nowrap ${
                        ri === 0
                          ? 'bg-emerald-600 text-white font-bold'
                          : ri % 2 === 1
                            ? 'bg-slate-50 text-slate-800'
                            : 'bg-white text-slate-800'
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
      {pptSlides.map((sl, i) => (
        <div
          key={sl.id}
          className="slide-surface aspect-video rounded-xl p-3 flex flex-col justify-center relative overflow-hidden border border-slate-700"
          style={{ background: `linear-gradient(135deg, ${sl.bgColor}, #020617)` }}
        >
          <div className="w-8 h-1 rounded-full mb-1.5" style={{ background: sl.accentColor }} />
          <div className="text-xs font-extrabold text-white leading-tight">{sl.title}</div>
          <div className="text-[10px] text-slate-200/90 mt-1 whitespace-pre-line line-clamp-3 leading-snug">
            {sl.body}
          </div>
          <span className="absolute bottom-1.5 right-2.5 text-[9px] text-slate-300/70">
            Slide {i + 1}/{pptSlides.length}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function TemplatesTab({ onUseTemplate, onRegisterBackHandler }: TemplatesTabProps) {
  const [appFilter, setAppFilter] = useState<'all' | AppKind>('all');
  const [topic, setTopic] = useState('Tất cả');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(8);
  const [page, setPage] = useState(1);
  const [previewTpl, setPreviewTpl] = useState<TemplateItem | null>(null);

  React.useEffect(() => {
    if (!previewTpl) {
      onRegisterBackHandler?.(null);
      return;
    }
    onRegisterBackHandler?.(() => setPreviewTpl(null));
    return () => onRegisterBackHandler?.(null);
  }, [previewTpl, onRegisterBackHandler]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TEMPLATES_CATALOG.filter((t) => {
      if (appFilter !== 'all' && t.app !== appFilter) return false;
      if (topic !== 'Tất cả' && t.topic !== topic) return false;
      if (q && !`${t.title} ${t.desc} ${t.topic}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [appFilter, topic, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const appIcon = (app: AppKind) =>
    app === 'word' ? './icons/word.png' : app === 'excel' ? './icons/excel.png' : './icons/powerpoint.png';

  const appColor = (app: AppKind) =>
    app === 'word'
      ? 'border-blue-500/30 bg-blue-500/15 text-blue-200'
      : app === 'excel'
        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-200'
        : 'border-orange-500/30 bg-orange-500/15 text-orange-200';

  return (
    <div className="p-4 space-y-3.5 pb-24">
      <div>
        <h2 className="text-lg font-extrabold text-white">Kho 36 mẫu Việt hóa</h2>
        <p className="text-xs text-slate-400">Xem trước trực tiếp báo cáo, hợp đồng, bảng lương, pitch deck...</p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm mẫu: báo cáo, CV, hóa đơn, pitch..."
          className="w-full bg-[#111827] border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white outline-none focus:border-blue-500"
        />
      </div>

      {/* App filter */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {APP_FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => {
              setAppFilter(f.id);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border transition ${
              appFilter === f.id
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-[#111827] text-slate-300 border-slate-800'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Topic chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {TEMPLATE_TOPICS.map((t) => (
          <button
            key={t}
            onClick={() => {
              setTopic(t);
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] shrink-0 ${
              topic === t ? 'bg-slate-200 text-slate-900 font-bold' : 'bg-slate-800/70 text-slate-400'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-2 gap-3">
        {paged.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden flex flex-col"
          >
            {/* Live miniature preview */}
            <div
              onClick={() => setPreviewTpl(tpl)}
              className="h-28 p-2 bg-gradient-to-br from-slate-900 to-[#161f33] relative cursor-pointer"
            >
              <TemplateMiniPreview tpl={tpl} />
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1">
                <img src={appIcon(tpl.app)} alt={tpl.app} className="w-5 h-5 rounded-md shadow" />
              </div>
              {tpl.badge && (
                <span
                  className={`absolute top-2.5 right-2.5 text-[9px] px-1.5 py-0.5 rounded-full border font-bold backdrop-blur ${appColor(
                    tpl.app,
                  )}`}
                >
                  {tpl.badge}
                </span>
              )}
            </div>

            <div className="p-2.5 flex-1 flex flex-col gap-1.5">
              <div className="text-xs font-bold text-white line-clamp-1">{tpl.title}</div>
              <div className="text-[10px] text-slate-400 line-clamp-2 flex-1">{tpl.desc}</div>
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  onClick={() => setPreviewTpl(tpl)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
                  title="Xem nhanh"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onUseTemplate(tpl)}
                  className="flex-1 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold"
                >
                  Dùng mẫu
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-10 text-sm text-slate-400">Không tìm thấy mẫu phù hợp.</div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
        <div className="flex items-center gap-1.5">
          <span>Hiển thị:</span>
          {[8, 12, 16].map((sz) => (
            <button
              key={sz}
              onClick={() => {
                setPageSize(sz);
                setPage(1);
              }}
              className={`px-2 py-1 rounded-md ${
                pageSize === sz ? 'bg-blue-600 text-white font-bold' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {sz}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg bg-slate-800 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span>
            {safePage}/{totalPages}
          </span>
          <button
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-lg bg-slate-800 disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick preview modal with live content */}
      {previewTpl && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#111827] border border-slate-700 rounded-3xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <img src={appIcon(previewTpl.app)} alt="" className="w-10 h-10 rounded-xl" />
                <div>
                  <h3 className="text-base font-extrabold text-white">{previewTpl.title}</h3>
                  <span className="text-[11px] text-slate-400">Chủ đề: {previewTpl.topic}</span>
                </div>
              </div>
              <button onClick={() => setPreviewTpl(null)} className="p-1.5 rounded-full bg-slate-800 text-slate-300">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{previewTpl.desc}</p>

            {/* Full live preview */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Xem trước nội dung</div>
              <TemplateFullPreview tpl={previewTpl} />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {previewTpl.sections.map((s) => (
                <span key={s} className="text-[10px] bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-slate-300">
                  • {s}
                </span>
              ))}
            </div>

            <button
              onClick={() => {
                const chosen = previewTpl;
                setPreviewTpl(null);
                onUseTemplate(chosen);
              }}
              className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm"
            >
              Mở & Chỉnh sửa mẫu này
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
