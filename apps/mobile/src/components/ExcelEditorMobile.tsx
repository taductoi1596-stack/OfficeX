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
  onSaveDraft: (title: string, sheets: ExcelSheetData[]) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

export default function ExcelEditorMobile({
  title: initialTitle,
  fileName,
  initialSheets,
  onBack,
  onSaveDraft,
  onOpenAi,
  onToast,
}: ExcelEditorMobileProps) {
  const [title, setTitle] = useState(initialTitle);
  const [sheets, setSheets] = useState<ExcelSheetData[]>(initialSheets);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);

  const activeSheet = sheets[sheetIdx] || sheets[0];
  const colCount = useMemo(
    () => Math.max(8, ...(activeSheet?.rows || []).map((r) => r.length)),
    [activeSheet],
  );
  const rawCellValue = activeSheet?.rows?.[selected.r]?.[selected.c] ?? '';

  const updateCell = (r: number, c: number, value: string) => {
    setSheets((prev) =>
      prev.map((sh, i) => {
        if (i !== sheetIdx) return sh;
        const rows = sh.rows.map((row) => [...row]);
        while (rows.length <= r) rows.push(Array(colCount).fill(''));
        while (rows[r].length <= c) rows[r].push('');
        rows[r][c] = value;
        return { ...sh, rows };
      }),
    );
  };

  const addSheet = () => {
    const nextName = `Sheet${sheets.length + 1}`;
    setSheets((prev) => [
      ...prev,
      { name: nextName, rows: Array.from({ length: 20 }, () => Array(8).fill('')) },
    ]);
    setSheetIdx(sheets.length);
  };

  const addRow = () => {
    setSheets((prev) =>
      prev.map((sh, i) =>
        i === sheetIdx ? { ...sh, rows: [...sh.rows, Array(colCount).fill('')] } : sh,
      ),
    );
  };

  const handleSave = () => {
    onSaveDraft(title, sheets);
    onToast('Đã lưu bảng tính vào máy.');
  };

  const handleExport = async () => {
    try {
      setBusy(true);
      onSaveDraft(title, sheets);
      const b64 = await exportExcelToXlsxBase64(activeSheet);
      const outName = fileName.toLowerCase().endsWith('.xlsx') ? fileName : `${title || 'TalosSheet'}.xlsx`;
      await PlatformBridge.files.saveBinaryAndShare(
        outName,
        b64,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        true,
      );
      onToast(`Đã xuất ${outName}`);
    } catch (err: any) {
      onToast(`Lỗi xuất XLSX: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  const buildAiContext = () =>
    activeSheet.rows
      .slice(0, 12)
      .map((r, ri) => r.slice(0, 7).map((_, ci) => evaluateCellValue(activeSheet.rows, ri, ci)).join(' | '))
      .join('\n');

  return (
    <div className="flex flex-col h-full bg-[#090d16]">
      {/* Header */}
      <div className="safe-top bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-2">
        <button onClick={onBack} className="p-2 rounded-xl hover:bg-slate-800 text-slate-200">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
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

      {/* Scrollable 2D grid */}
      <div className="flex-1 overflow-auto bg-white">
        <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', width: 'max-content' }}>
          <table className="border-collapse text-xs text-slate-900">
            <thead>
              <tr>
                <th className="sticky top-0 left-0 z-20 bg-slate-200 border border-slate-300 w-10 h-8" />
                {Array.from({ length: colCount }, (_, c) => (
                  <th
                    key={c}
                    className={`sticky top-0 z-10 border border-slate-300 min-w-[110px] h-8 font-semibold text-center ${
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
                    className={`sticky left-0 z-10 border border-slate-300 text-center font-medium w-10 h-9 ${
                      selected.r === r ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {r + 1}
                  </td>
                  {Array.from({ length: colCount }, (_, c) => {
                    const isSel = selected.r === r && selected.c === c;
                    const raw = row[c] ?? '';
                    const computed = evaluateCellValue(activeSheet.rows, r, c);
                    const isFormula = raw.startsWith('=');
                    const isHeaderRow = r === 0 && raw.length > 0;
                    return (
                      <td
                        key={c}
                        onClick={() => setSelected({ r, c })}
                        className={`border px-2 h-9 max-w-[180px] truncate cursor-pointer ${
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
              i === sheetIdx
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
