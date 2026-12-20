import React, { useMemo, useState } from 'react';
import { EditorAPI } from '../editorApi';
import { ViewEngine } from './ViewEngine';

interface HeadingItem {
  paraIdx: number;
  level: number;
  text: string;
}

export function extractHeadings(): HeadingItem[] {
  const doc = EditorAPI.getLegacy()?.getDocModel?.();
  if (!doc?.paras) return [];
  const headings: HeadingItem[] = [];
  doc.paras.forEach((p: any, idx: number) => {
    const text = (p.runs || []).map((r: any) => r.text || '').join('').trim();
    if (!text) return;
    const styleId = (p.fmt?.styleId || '').toLowerCase();
    const match = styleId.match(/heading\s*(\d)|^h(\d)$/);
    if (match) {
      headings.push({ paraIdx: idx, level: Number(match[1] || match[2]) || 1, text });
      return;
    }
    if (styleId === 'title') {
      headings.push({ paraIdx: idx, level: 1, text });
      return;
    }
    if (styleId === 'subtitle') {
      headings.push({ paraIdx: idx, level: 2, text });
      return;
    }
    // Heuristic: short bold paragraph with fontSize >= 14
    const firstRun = p.runs?.find((r: any) => (r.text || '').trim().length > 0);
    if (firstRun?.fmt?.bold && (firstRun?.fmt?.fontSize || 12) >= 15 && text.length <= 120) {
      headings.push({ paraIdx: idx, level: (firstRun.fmt.fontSize || 12) >= 20 ? 1 : 2, text });
    }
  });
  return headings;
}

export function jumpToParagraph(paraIdx: number) {
  const legacy = EditorAPI.getLegacy() as any;
  if (legacy?.scrollToPara) {
    legacy.scrollToPara(paraIdx);
    return;
  }
  const container = document.getElementById('canvas-editor');
  const pagesData = legacy?.getPagesData?.();
  if (!container || !pagesData?.pages) return;
  const pageIdx = pagesData.pages.findIndex((pg: any) =>
    pg.lines?.some((ln: any) => ln.paraIdx === paraIdx)
  );
  if (pageIdx >= 0) {
    const total = pagesData.pages.length || 1;
    const ratio = pageIdx / total;
    container.scrollTo({ top: Math.max(0, ratio * container.scrollHeight - 24), behavior: 'smooth' });
  }
}

export function NavigationPane({ docVersion, onClose }: { docVersion: number; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'headings' | 'pages'>('headings');

  const headings = useMemo(() => extractHeadings(), [docVersion]);
  const pagesData = useMemo(() => EditorAPI.getLegacy()?.getPagesData?.(), [docVersion]);
  const pageCount = pagesData?.pages?.length || 1;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter(h => h.text.toLowerCase().includes(q));
  }, [headings, query]);

  const jumpToPage = (idx: number) => {
    const container = document.getElementById('canvas-editor');
    if (!container) return;
    const ratio = idx / Math.max(1, pageCount);
    container.scrollTo({ top: Math.max(0, ratio * container.scrollHeight), behavior: 'smooth' });
  };

  return (
    <div className="w-60 bg-white dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 flex flex-col shrink-0 z-10 shadow-sm no-print">
      <div className="h-8 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between px-3 shrink-0">
        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">Navigation</span>
        <button
          onClick={() => { ViewEngine.SetShow('navigation', false); onClose(); }}
          className="text-slate-400 hover:text-red-500 text-sm px-1"
          title="Close Navigation Pane"
        >
          ×
        </button>
      </div>

      <div className="p-2 border-b border-slate-200 dark:border-slate-700">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm tiêu đề..."
          className="w-full h-7 px-2 text-xs border border-slate-300 dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
        />
        <div className="flex gap-1 mt-2">
          <button
            onClick={() => setTab('headings')}
            className={`flex-1 py-1 text-[11px] rounded font-medium ${tab === 'headings' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`}
          >
            Headings ({headings.length})
          </button>
          <button
            onClick={() => setTab('pages')}
            className={`flex-1 py-1 text-[11px] rounded font-medium ${tab === 'pages' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`}
          >
            Pages ({pageCount})
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {tab === 'headings' ? (
          filtered.length === 0 ? (
            <div className="text-[11px] text-slate-400 text-center mt-6 px-2">
              {headings.length === 0
                ? 'Chưa có tiêu đề nào. Áp dụng Heading 1 / Heading 2 để hiển thị tại đây.'
                : 'Không tìm thấy tiêu đề phù hợp.'}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filtered.map((h) => (
                <button
                  key={`${h.paraIdx}_${h.text}`}
                  onClick={() => jumpToParagraph(h.paraIdx)}
                  className="text-left px-2 py-1.5 rounded text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700 truncate transition-colors"
                  style={{ paddingLeft: 8 + (h.level - 1) * 12, fontWeight: h.level === 1 ? 600 : 400 }}
                  title={h.text}
                >
                  {h.text}
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: pageCount }).map((_, idx) => (
              <button
                key={idx}
                onClick={() => jumpToPage(idx)}
                className="flex items-center gap-2 p-2 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-slate-700 text-left transition-colors"
              >
                <div className="w-8 h-10 bg-white border border-slate-300 rounded-sm shadow-sm flex items-center justify-center text-[10px] font-bold text-slate-500">
                  {idx + 1}
                </div>
                <span className="text-xs text-slate-700 dark:text-slate-200">Trang {idx + 1}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
