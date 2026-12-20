import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpZA,
  Bold,
  Filter,
  Plus,
  Printer,
  Save,
  Share2,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';
import type { ExcelCellStyle, ExcelNumberFormat, ExcelSheetData } from '../types';
import { colIndexToLetter, evaluateCellValue, formatCellDisplay, isNumericString } from '../utils/formula';
import { exportExcelToXlsxBase64 } from '../utils/ooxml';
import { buildExcelPrintableHtml, printHtmlDocument } from '../utils/print';

interface ExcelEditorMobileProps {
  title: string;
  fileName: string;
  initialSheets: ExcelSheetData[];
  autoSaveEnabled?: boolean;
  autoSaveIntervalSec?: number;
  onBack: () => void;
  onSaveDraft: (title: string, sheets: ExcelSheetData[]) => Promise<void> | void;
  onRegisterBackHandler?: (fn: (() => void) | null) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

const BG_SWATCHES = ['', '#fef9c3', '#dcfce7', '#dbeafe', '#fee2e2', '#f3e8ff', '#e2e8f0'];
const TEXT_SWATCHES = ['', '#0f172a', '#1d4ed8', '#047857', '#b91c1c', '#7c3aed', '#b45309'];
const NUMBER_FORMATS: Array<{ id: ExcelNumberFormat; label: string }> = [
  { id: 'general', label: 'Chung' },
  { id: 'vnd', label: 'VNĐ' },
  { id: 'percent', label: '%' },
  { id: 'number', label: 'Số' },
];

export default function ExcelEditorMobile({
  title: initialTitle,
  fileName,
  initialSheets,
  autoSaveEnabled = true,
  autoSaveIntervalSec = 30,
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
  const editSeqRef = useRef(0);
  const markDirty = () => {
    editSeqRef.current += 1;
    setDirty(true);
  };
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [colorPicker, setColorPicker] = useState<'none' | 'bg' | 'text'>('none');

  const safeSheetIdx = Math.min(Math.max(0, sheetIdx), sheets.length - 1);
  const activeSheet = sheets[safeSheetIdx];
  const colCount = useMemo(
    () => Math.max(8, ...(activeSheet?.rows || []).map((r) => r.length)),
    [activeSheet],
  );
  const rawCellValue = activeSheet?.rows?.[selected.r]?.[selected.c] ?? '';
  const selectedStyleKey = `${selected.r}:${selected.c}`;
  const selectedStyle: ExcelCellStyle = activeSheet?.cellStyles?.[selectedStyleKey] || {};

  // Auto-save timer
  useEffect(() => {
    if (!autoSaveEnabled || !dirty) return;
    const ms = Math.max(5, autoSaveIntervalSec) * 1000;
    const timer = window.setTimeout(async () => {
      const capturedSeq = editSeqRef.current;
      await onSaveDraft(title, sheets);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [autoSaveEnabled, autoSaveIntervalSec, dirty, title, sheets, onSaveDraft]);

  // Memoize evaluated formula values
  const computedGrid = useMemo(() => {
    const rows = activeSheet?.rows || [];
    return rows.map((_, r) =>
      Array.from({ length: colCount }, (_, c) => evaluateCellValue(rows, r, c)),
    );
  }, [activeSheet?.rows, colCount]);

  const visibleRowIndices = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const total = activeSheet?.rows?.length || 0;
    if (!q) return Array.from({ length: total }, (_, i) => i);
    const out: number[] = [];
    for (let r = 0; r < total; r++) {
      if (r === 0) {
        out.push(0); // always keep header row visible
        continue;
      }
      const rowVals = computedGrid[r] || [];
      if (rowVals.some((v) => String(v || '').toLowerCase().includes(q))) {
        out.push(r);
      }
    }
    return out;
  }, [activeSheet?.rows?.length, computedGrid, filterQuery]);

  const updateCell = (r: number, c: number, value: string) => {
    markDirty();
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

  const updateSelectedStyle = (patch: Partial<ExcelCellStyle>) => {
    markDirty();
    setSheets((prev) =>
      prev.map((sh, i) => {
        if (i !== safeSheetIdx) return sh;
        const nextStyles = { ...(sh.cellStyles || {}) };
        const merged = { ...(nextStyles[selectedStyleKey] || {}), ...patch };
        if (!merged.bgColor) delete merged.bgColor;
        if (!merged.textColor) delete merged.textColor;
        nextStyles[selectedStyleKey] = merged;
        return { ...sh, cellStyles: nextStyles };
      }),
    );
  };

  const sortBySelectedColumn = (direction: 'asc' | 'desc') => {
    const col = selected.c;
    const targetSheet = sheets[safeSheetIdx];
    if (!targetSheet || targetSheet.rows.length <= 2) return;

    const hasFormulaInBody = targetSheet.rows
      .slice(1)
      .some((row) => row.some((cell) => typeof cell === 'string' && cell.startsWith('=')));
    if (hasFormulaInBody) {
      onToast('Không thể sắp xếp khi các dòng dữ liệu có chứa công thức (=...). Hãy sao chép giá trị hoặc xóa dòng tổng trước khi sắp xếp.');
      return;
    }

    const header = targetSheet.rows[0];
    const bodyEntries = targetSheet.rows.slice(1).map((row, idx) => ({
      origIdx: idx + 1,
      row,
      evalVal: (computedGrid[idx + 1]?.[col] ?? row[col] ?? '').trim(),
    }));

    const nonEmpty = bodyEntries.filter((e) => e.row.some((cell) => (cell || '').trim() !== ''));
    const empty = bodyEntries.filter((e) => e.row.every((cell) => (cell || '').trim() === ''));

    const compare = (a: (typeof bodyEntries)[number], b: (typeof bodyEntries)[number]) => {
      const av = a.evalVal;
      const bv = b.evalVal;
      const avClean = av.replace(/,/g, '');
      const bvClean = bv.replace(/,/g, '');
      let cmp = 0;
      if (isNumericString(avClean) && isNumericString(bvClean)) {
        cmp = Number(avClean) - Number(bvClean);
      } else {
        cmp = av.localeCompare(bv, 'vi', { numeric: true, sensitivity: 'base' });
      }
      return direction === 'asc' ? cmp : -cmp;
    };

    nonEmpty.sort(compare);
    const orderedEntries = [...nonEmpty, ...empty];
    const oldToNewRow = new Map<number, number>();
    oldToNewRow.set(0, 0);
    orderedEntries.forEach((entry, idx) => {
      oldToNewRow.set(entry.origIdx, idx + 1);
    });

    const remappedStyles: Record<string, ExcelCellStyle> = {};
    Object.entries(targetSheet.cellStyles || {}).forEach(([k, v]) => {
      const sep = k.indexOf(':');
      if (sep <= 0) return;
      const oldR = parseInt(k.slice(0, sep), 10);
      const colPart = k.slice(sep + 1);
      const newR = oldToNewRow.get(oldR);
      if (newR !== undefined) {
        remappedStyles[`${newR}:${colPart}`] = v;
      }
    });

    markDirty();
    setSheets((prev) =>
      prev.map((sh, i) =>
        i === safeSheetIdx
          ? { ...sh, rows: [header, ...orderedEntries.map((e) => e.row)], cellStyles: remappedStyles }
          : sh,
      ),
    );
    onToast(`Đã sắp xếp cột ${colIndexToLetter(col)} (${direction === 'asc' ? 'A→Z' : 'Z→A'})`);
  };

  const addSheet = () => {
    markDirty();
    const nextName = `Sheet${sheets.length + 1}`;
    setSheets((prev) => [
      ...prev,
      { name: nextName, rows: Array.from({ length: 20 }, () => Array(8).fill('')) },
    ]);
    setSheetIdx(sheets.length);
  };

  const addRow = () => {
    markDirty();
    setSheets((prev) =>
      prev.map((sh, i) =>
        i === safeSheetIdx ? { ...sh, rows: [...sh.rows, Array(colCount).fill('')] } : sh,
      ),
    );
  };

  const handleSave = async () => {
    try {
      const capturedSeq = editSeqRef.current;
      await onSaveDraft(title, sheets);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
      onToast('Đã lưu bảng tính vào máy.');
    } catch (err: any) {
      onToast(`Lỗi lưu bảng tính: ${err?.message || err}`);
    }
  };

  const handlePrintPdf = () => {
    const html = buildExcelPrintableHtml(title || 'TalosSheet', activeSheet, computedGrid);
    const mode = printHtmlDocument(`${title} - ${activeSheet.name}`, html);
    onToast(mode === 'native' ? 'Đang mở hộp thoại In / Lưu PDF...' : 'Đang mở cửa sổ in trình duyệt...');
  };

  const handleBack = async () => {
    if (dirty) {
      await onSaveDraft(title, sheets);
      onToast('Đã tự động lưu bản nháp bảng tính.');
    }
    onBack();
  };

  React.useEffect(() => {
    onRegisterBackHandler?.(() => {
      void handleBack();
    });
    return () => onRegisterBackHandler?.(null);
  });

  const handleExport = async () => {
    try {
      setBusy(true);
      const capturedSeq = editSeqRef.current;
      await onSaveDraft(title, sheets);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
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
          onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}
          className="p-1.5 rounded-xl bg-slate-800 text-slate-200"
          title="Thu nhỏ"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(1))))}
          className="p-1.5 rounded-xl bg-slate-800 text-slate-200"
          title="Phóng to"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => onOpenAi(buildAiContext())}
          className="p-1.5 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30"
          title="Talos AI"
        >
          <Sparkles className="w-4 h-4" />
        </button>
        <button
          onClick={handlePrintPdf}
          className="p-1.5 rounded-xl bg-slate-800 text-slate-200"
          title="In / Xuất PDF"
        >
          <Printer className="w-4 h-4" />
        </button>
        <button
          onClick={handleSave}
          className="p-1.5 rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/30"
          title="Lưu nháp"
        >
          <Save className="w-4 h-4" />
        </button>
        <button
          onClick={handleExport}
          disabled={busy}
          className="p-1.5 rounded-xl bg-emerald-600 text-white disabled:opacity-50"
          title="Xuất XLSX"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Formatting & Sort/Filter Toolbar */}
      <div className="bg-[#0f172a] border-b border-slate-800 px-2 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
        <button
          onClick={() => updateSelectedStyle({ bold: !selectedStyle.bold })}
          className={`p-1.5 rounded-lg shrink-0 ${
            selectedStyle.bold ? 'bg-emerald-600/30 text-emerald-300' : 'text-slate-200 hover:bg-slate-800'
          }`}
          title="Đậm"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          onClick={() => updateSelectedStyle({ align: 'left' })}
          className={`p-1.5 rounded-lg shrink-0 ${
            selectedStyle.align === 'left' ? 'bg-emerald-600/30 text-emerald-300' : 'text-slate-200 hover:bg-slate-800'
          }`}
          title="Căn trái"
        >
          <AlignLeft className="w-4 h-4" />
        </button>
        <button
          onClick={() => updateSelectedStyle({ align: 'center' })}
          className={`p-1.5 rounded-lg shrink-0 ${
            selectedStyle.align === 'center' ? 'bg-emerald-600/30 text-emerald-300' : 'text-slate-200 hover:bg-slate-800'
          }`}
          title="Căn giữa"
        >
          <AlignCenter className="w-4 h-4" />
        </button>
        <button
          onClick={() => updateSelectedStyle({ align: 'right' })}
          className={`p-1.5 rounded-lg shrink-0 ${
            selectedStyle.align === 'right' ? 'bg-emerald-600/30 text-emerald-300' : 'text-slate-200 hover:bg-slate-800'
          }`}
          title="Căn phải"
        >
          <AlignRight className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />
        <button
          onClick={() => setColorPicker((p) => (p === 'bg' ? 'none' : 'bg'))}
          className={`px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0 border ${
            colorPicker === 'bg' ? 'border-emerald-500 text-emerald-300' : 'border-slate-700 text-slate-200'
          }`}
          style={{ background: selectedStyle.bgColor || undefined }}
        >
          Nền
        </button>
        <button
          onClick={() => setColorPicker((p) => (p === 'text' ? 'none' : 'text'))}
          className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 border ${
            colorPicker === 'text' ? 'border-emerald-500' : 'border-slate-700'
          }`}
          style={{ color: selectedStyle.textColor || '#e2e8f0' }}
        >
          A
        </button>
        <select
          value={selectedStyle.format || 'general'}
          onChange={(e) => updateSelectedStyle({ format: e.target.value as ExcelNumberFormat })}
          className="bg-slate-800 text-slate-100 text-[11px] font-semibold rounded-lg px-1.5 py-1 outline-none border border-slate-700 shrink-0"
          title="Định dạng số"
        >
          {NUMBER_FORMATS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
        <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />
        <button
          onClick={() => sortBySelectedColumn('asc')}
          className="p-1.5 rounded-lg text-slate-200 hover:bg-slate-800 shrink-0"
          title="Sắp xếp A→Z"
        >
          <ArrowDownAZ className="w-4 h-4" />
        </button>
        <button
          onClick={() => sortBySelectedColumn('desc')}
          className="p-1.5 rounded-lg text-slate-200 hover:bg-slate-800 shrink-0"
          title="Sắp xếp Z→A"
        >
          <ArrowUpZA className="w-4 h-4" />
        </button>
        <button
          onClick={() => setFilterOpen((v) => !v)}
          className={`p-1.5 rounded-lg shrink-0 ${
            filterOpen || filterQuery ? 'bg-emerald-600/30 text-emerald-300' : 'text-slate-200 hover:bg-slate-800'
          }`}
          title="Lọc nhanh"
        >
          <Filter className="w-4 h-4" />
        </button>
      </div>

      {/* Color swatches row */}
      {colorPicker !== 'none' && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] text-slate-400 shrink-0">
            {colorPicker === 'bg' ? 'Màu nền ô:' : 'Màu chữ ô:'}
          </span>
          {(colorPicker === 'bg' ? BG_SWATCHES : TEXT_SWATCHES).map((c, idx) => (
            <button
              key={idx}
              onClick={() => {
                if (colorPicker === 'bg') updateSelectedStyle({ bgColor: c || undefined });
                else updateSelectedStyle({ textColor: c || undefined });
                setColorPicker('none');
              }}
              className="w-7 h-7 rounded-full border border-slate-500 shrink-0 flex items-center justify-center text-[10px] text-slate-300"
              style={{ background: c || '#0f172a' }}
            >
              {!c ? '×' : ''}
            </button>
          ))}
        </div>
      )}

      {/* Quick filter input */}
      {filterOpen && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-1.5 flex items-center gap-2 text-xs">
          <Filter className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <input
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Lọc nhanh dòng chứa từ khóa..."
            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white outline-none"
          />
          {filterQuery && (
            <button onClick={() => setFilterQuery('')} className="text-slate-400 text-[11px]">
              Xóa
            </button>
          )}
          <button onClick={() => setFilterOpen(false)} className="p-1 text-slate-400">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
          placeholder="Nhập giá trị hoặc công thức (=SUM, =IF, =SUMIF...)"
          className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-white outline-none focus:border-emerald-500"
        />
      </div>

      {/* Scrollable 2D grid */}
      <div className="flex-1 overflow-auto bg-white">
        <table className="border-collapse text-slate-900" style={{ fontSize }}>
          <thead>
            <tr>
              <th
                className="sticky top-0 left-0 z-20 bg-slate-200 border border-slate-300 w-10"
                style={{ height: Math.max(28, cellHeight - 4) }}
              />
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
            {visibleRowIndices.map((r) => {
              const row = activeSheet.rows[r] || [];
              return (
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
                    const st = activeSheet.cellStyles?.[`${r}:${c}`];
                    const isNumeric = isNumericString(computed);
                    const alignClass =
                      st?.align === 'center'
                        ? 'text-center'
                        : st?.align === 'right'
                          ? 'text-right'
                          : st?.align === 'left'
                            ? 'text-left'
                            : isNumeric
                              ? 'text-right tabular-nums'
                              : 'text-left';

                    return (
                      <td
                        key={c}
                        onClick={() => setSelected({ r, c })}
                        style={{
                          minWidth: cellWidth,
                          maxWidth: Math.round(180 * zoom),
                          height: cellHeight,
                          backgroundColor: isSel && !st?.bgColor ? 'rgba(16,185,129,0.12)' : st?.bgColor,
                          color: st?.textColor,
                        }}
                        className={`border px-2 truncate cursor-pointer ${
                          isSel ? 'border-2 border-emerald-600' : 'border-slate-300'
                        } ${isHeaderRow || st?.bold ? 'font-bold' : ''} ${
                          isHeaderRow && !st?.bgColor ? 'bg-slate-50' : ''
                        } ${isFormula && !st?.textColor ? 'text-emerald-700 font-semibold' : ''} ${alignClass}`}
                      >
                        {formatCellDisplay(computed, st?.format)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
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
