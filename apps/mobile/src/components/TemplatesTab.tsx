import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Search, X } from 'lucide-react';
import { TEMPLATE_TOPICS, TEMPLATES_CATALOG } from '../data/templatesCatalog';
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
      ? 'border-blue-500/30 bg-blue-500/10 text-blue-300'
      : app === 'excel'
        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
        : 'border-orange-500/30 bg-orange-500/10 text-orange-300';

  return (
    <div className="p-4 space-y-3.5 pb-24">
      <div>
        <h2 className="text-lg font-extrabold text-white">Kho 36 mẫu Việt hóa</h2>
        <p className="text-xs text-slate-400">Tạo nhanh báo cáo, hợp đồng, bảng lương, pitch deck...</p>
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
            {/* Mini preview */}
            <div
              onClick={() => setPreviewTpl(tpl)}
              className="h-24 p-2.5 bg-gradient-to-br from-slate-900 to-[#161f33] relative flex flex-col justify-between cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <img src={appIcon(tpl.app)} alt={tpl.app} className="w-6 h-6 rounded-md" />
                {tpl.badge && (
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full border font-bold ${appColor(tpl.app)}`}>
                    {tpl.badge}
                  </span>
                )}
              </div>
              <div className="space-y-1">
                <div className="h-1.5 rounded bg-slate-600/70 w-3/4" />
                <div className="h-1 rounded bg-slate-700/70 w-full" />
                <div className="h-1 rounded bg-slate-700/70 w-5/6" />
              </div>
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

      {/* Quick preview modal */}
      {previewTpl && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#111827] border border-slate-700 rounded-3xl p-5 space-y-4">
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
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Cấu trúc mẫu</div>
              {previewTpl.sections.map((s) => (
                <div key={s} className="text-xs bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-200">
                  • {s}
                </div>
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
