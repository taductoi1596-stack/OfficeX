import React, { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Save, Share2, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';
import type { ExcelSheetData } from '../types';
import { colIndexToLetter, evaluateCellValue, formatCellDisplay } from '../utils/formula';
import { exportExcelToXlsxBase64 } from '../utils/ooxml';

interface ExcelEditorMobileProps {
  title: string;
  fileName: string;
  initialSheets: ExcelSheetData[];
  onBack: () => void;
  onSaveDraft: (title: string, sheets: ExcelSheetData[]) => Promise<void> | void;
  onRegisterBackHandler?: (fn: (() => void) | null) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

export default function ExcelEditorMobile({
  title: initialTitle,
  fileName,
  initialSheets,
  onBack,
  onSaveDraft,
  onRegisterBackHandler,
  onOpenAi,
  onToast,
}: ExcelEditorMobileProps) {
  const [title, setTitle] = useState(initialTitle);
  const [sheets, setSheets] = useState<ExcelSheetData[]>(
    initialSheets.length > 0 ? initialSheets : [{ name: 'Sheet1', rows: Array.from({ length: 20 }, () => Array(8).fill('')) }],
  );
  const [sheetIdx, setSheetIdx] = useState(0);
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const safeSheetIdx = Math.min(Math.max(0, sheetIdx), sheets.length - 1);
  const activeSheet = sheets[safeSheetIdx];
  const colCount = useMemo(
    () => Math.max(8, ...(activeSheet?.rows || []).map((r) => r.length)),
    [activeSheet],
  );
  const rawCellValue = activeSheet?.rows?.[selected.r]?.[selected.c] ?? '';

  // Memoize evaluated formula values so keystrokes don't re-evaluate untouched cells
  const computedGrid = useMemo(() => {
    const rows = activeSheet?.rows || [];
    return rows.map((row, r) =>
      Array.from({ length: colCount }, (_, c) => evaluateCellValue(rows, r, c)),
    );
  }, [activeSheet?.rows, colCount]);

  const updateCell = (r: number, c: number, value: string) => {
    setDirty(true);
    setSheets((prev) =>
      prev.map((sh, i) => {
        if (i !== safeSheetIdx) return sh;
        const rows = sh.rows.map((row) => [...row]);
        while (rows.length <= r) rows.push(Array(colCount).fill(''));
        while (rows[r].length <= c) rows[r].push('');
        rows[r][c] = value;
        return { ...sh, rows };
      }),
    );
  };

  const addSheet = () => {
    setDirty(true);
    const nextName = `Sheet${sheets.length + 1}`;
    setSheets((prev) => [
      ...prev,
      { name: nextName, rows: Array.from({ length: 20 }, () => Array(8).fill('')) },
    ]);
    setSheetIdx(sheets.length);
  };

  const addRow = () => {
    setDirty(true);
    setSheets((prev) =>
      prev.map((sh, i) =>
        i === safeSheetIdx ? { ...sh, rows: [...sh.rows, Array(colCount).fill('')] } : sh,
      ),
    );
  };

  const handleSave = async () => {
    await onSaveDraft(title, sheets);
    setDirty(false);
    onToast('Đã lưu bảng tính vào máy.');
  };

  const handleBack = async () => {
    if (dirty) {
      await onSaveDraft(title, sheets);
      onToast('Đã tự động lưu bản nháp bảng tính.');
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
      await onSaveDraft(title, sheets);
      setDirty(false);
      // Export ALL sheets, not just activeSheet
      const b64 = await exportExcelToXlsxBase64(sheets);
      const base = (title || fileName.replace(/\.xlsx$/i, '') || 'TalosSheet').trim();
      const outName = base.toLowerCase().endsWith('.xlsx') ? base : `${base}.xlsx`;
      await PlatformBridge.files.saveBinaryAndShare(
        outName,
        b64,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        true,
      );
      onToast(`Đã xuất ${outName} (${sheets.length} sheet)`);
    } catch (err: any) {
      if (/cancel/i.test(String(err?.message || err))) return;
      onToast(`Lỗi xuất XLSX: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  const buildAiContext = () =>
    computedGrid
      .slice(0, 12)
      .map((r) => r.slice(0, 7).join(' | '))
      .join('\n');

  const cellWidth = Math.round(110 * zoom);
  const cellHeight = Math.round(36 * zoom);
  const fontSize = Math.round(12 * zoom);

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
          onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}
          className="p-2 rounded-xl bg-slate-800 text-slate-200"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(1))))}
          className="p-2 rounded-xl bg-slate-800 text-slate-200"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => onOpenAi(buildAiContext())}
          className="p-2 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30"
        >
          <Sparkles className="w-4 h-4" />
        </button>
        <button
          onClick={handleSave}
          className="p-2 rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/30"
        >
          <Save className="w-4 h-4" />
        </button>
        <button
          onClick={handleExport}
          disabled={busy}
          className="p-2 rounded-xl bg-emerald-600 text-white disabled:opacity-50"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Formula bar */}
      <div className="bg-[#0f172a] border-b border-slate-800 px-3 py-2 flex items-center gap-2">
        <span className="px-2 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono font-bold shrink-0">
          {colIndexToLetter(selected.c)}
          {selected.r + 1}
        </span>
        <span className="text-emerald-400 font-serif italic font-bold text-sm">fx</span>
        <input
          value={rawCellValue}
          onChange={(e) => updateCell(selected.r, selected.c, e.target.value)}
          placeholder="Nhập giá trị hoặc công thức (=SUM(B2:D2))..."
          className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-white outline-none focus:border-emerald-500"
        />
      </div>

      {/* Scrollable 2D grid with native cell sizing (no broken transform: scale sticky) */}
      <div className="flex-1 overflow-auto bg-white">
        <table className="border-collapse text-slate-900" style={{ fontSize }}>
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-20 bg-slate-200 border border-slate-300 w-10" style={{ height: Math.max(28, cellHeight - 4) }} />
              {Array.from({ length: colCount }, (_, c) => (
                <th
                  key={c}
                  style={{ minWidth: cellWidth, height: Math.max(28, cellHeight - 4) }}
                  className={`sticky top-0 z-10 border border-slate-300 font-semibold text-center ${
                    selected.c === c ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {colIndexToLetter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeSheet.rows.map((row, r) => (
              <tr key={r}>
                <td
                  style={{ height: cellHeight }}
                  className={`sticky left-0 z-10 border border-slate-300 text-center font-medium w-10 ${
                    selected.r === r ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {r + 1}
                </td>
                {Array.from({ length: colCount }, (_, c) => {
                  const isSel = selected.r === r && selected.c === c;
                  const raw = row[c] ?? '';
                  const computed = computedGrid[r]?.[c] ?? '';
                  const isFormula = raw.startsWith('=');
                  const isHeaderRow = r === 0 && raw.length > 0;
                  return (
                    <td
                      key={c}
                      onClick={() => setSelected({ r, c })}
                      style={{ minWidth: cellWidth, maxWidth: Math.round(180 * zoom), height: cellHeight }}
                      className={`border px-2 truncate cursor-pointer ${
                        isSel
                          ? 'border-2 border-emerald-600 bg-emerald-50/70'
                          : 'border-slate-300 bg-white'
                      } ${isHeaderRow ? 'font-bold bg-slate-50 text-slate-900' : ''} ${
                        isFormula ? 'text-emerald-700 font-semibold' : ''
                      } ${/^-?\d+(\.\d+)?$/.test(computed) ? 'text-right tabular-nums' : 'text-left'}`}
                    >
                      {formatCellDisplay(computed)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Sheet tabs */}
      <div className="safe-bottom bg-[#111827] border-t border-slate-800 px-2 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          onClick={addRow}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs shrink-0 flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Dòng
        </button>
        {sheets.map((sh, i) => (
          <button
            key={i}
            onClick={() => {
              setSheetIdx(i);
              setSelected({ r: 0, c: 0 });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 border ${
              i === safeSheetIdx
                ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800/70 text-slate-400 border-transparent'
            }`}
          >
            {sh.name}
          </button>
        ))}
        <button
          onClick={addSheet}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-emerald-300 text-xs shrink-0 flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Sheet
        </button>
      </div>
    </div>
  );
}
