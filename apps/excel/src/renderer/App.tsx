import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Ribbon, Button, Dropdown } from '@officex/ui';
import { IconExcel, IconSave, IconBold, IconItalic, IconUnderline, IconAlignLeft, IconAlignCenter, IconAlignRight } from '@officex/icons';
import { Workbook, FormulaParser, DependencyGraph, CalculationEngine, getColName, getCellRef, PivotTableDefinition } from '@officex/spreadsheet-core';
import { ExcelEngineProvider, useExcelEngines } from './ExcelEngineContext';
import { CFDialog } from './CFDialogs';
import { CFRule, ConditionalFormattingEngine, CFContext } from '@officex/spreadsheet-core/src/tooling/ConditionalFormattingEngine';
import { FileMenu } from './file/FileMenu';
import { FloatingShapesLayer } from './shapes/FloatingShapesLayer';
import { FloatingImagesLayer, FloatingImageData } from './shapes/FloatingImagesLayer';
import { FloatingChartLayer } from './charts/FloatingChartLayer';
import { FormulasRibbon, DataRibbon, ReviewRibbon, PageLayoutRibbon, ViewRibbon } from './ribbons/ExtraRibbons';
import { AIRibbon, AIPanel } from './ai/AIPanel';
import { AITranslatePane } from './ai/AITranslatePane';
import { TranslateEngine } from './ai/TranslateEngine';
import { FileEngine } from './file/FileEngine';
import { FileCommandRegistry } from './file/fileCommands';
import { CommandDispatcher } from './CommandDispatcher';
import { CsvParser } from './file/CsvParser';
import { XlsxParser } from './file/XlsxParser';
import { XlsParser } from './file/XlsParser';
import { XlsxExporter } from './file/XlsxExporter';
import { HomeRibbon } from './ribbons/HomeRibbon';
import { InsertRibbon } from './ribbons/InsertRibbon';
import { FormatCellsSidebar } from './FormatCellsSidebar';
import { KeyboardManager } from './KeyboardManager';
import { CellContextMenu } from './CellContextMenu';
import { InsertFunctionDialog } from './InsertFunctionDialog';
import { PivotTableDialog } from './PivotTableDialog';
import { AutoFilterMenu } from './AutoFilterMenu';
import { FormulaTooltip } from './FormulaTooltip';
import { ValuePreviewTooltip } from './ValuePreviewTooltip';
import { EXCEL_TEMPLATES } from './templates';
import { ArrowUp, ArrowDown, ArrowRight, Circle, X, ChevronDown, RefreshCw } from 'lucide-react';
import '@officex/theme/dist/index.css';

const ipc = (window as any).ipc;
const electronAPI = (window as any).electronAPI;

const closeWindow = async () => {
  try {
    if (electronAPI?.closeWindow) {
      await electronAPI.closeWindow();
      return;
    }
    if (ipc?.invoke) {
      await ipc.invoke('window-close');
      return;
    }
  } catch {}
  try {
    window.close();
  } catch {}
};
const minimizeWindow = () => (electronAPI?.minimizeWindow ? electronAPI.minimizeWindow() : ipc?.invoke('window-minimize'));
const maximizeWindow = () => (electronAPI?.maximizeWindow ? electronAPI.maximizeWindow() : ipc?.invoke('window-maximize'));

let sheetClipboard: any = null;
const getCellEditText = (cell: any): string => String(cell?.formula ?? cell?.value ?? '');
const formatCellDisplay = (rawVal: any, fmt: any): string => {
  if (rawVal === undefined || rawVal === null || rawVal === '') return '';
  const nf = fmt?.numberFormat;
  if (!nf || nf === 'general' || nf === 'text') return String(rawVal);
  const num = typeof rawVal === 'number' ? rawVal : Number(String(rawVal).trim());
  if (isNaN(num)) return String(rawVal);
  if (nf === 'short_date' || nf === 'date') {
    const d = new Date(Math.round((num - 25569) * 86400 * 1000));
    if (!isNaN(d.getTime())) {
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      return `${dd}/${mm}/${d.getUTCFullYear()}`;
    }
  }
  if (nf === 'long_date') {
    const d = new Date(Math.round((num - 25569) * 86400 * 1000));
    if (!isNaN(d.getTime())) {
      return `Ngày ${d.getUTCDate()} tháng ${d.getUTCMonth() + 1} năm ${d.getUTCFullYear()}`;
    }
  }
  if (nf === 'time') {
    const frac = ((num % 1) + 1) % 1;
    const totalSec = Math.round(frac * 86400);
    const hh = String(Math.floor(totalSec / 3600) % 24).padStart(2, '0');
    const mi = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    return `${hh}:${mi}:${ss}`;
  }
  if (nf === 'fraction') {
    const whole = Math.trunc(num);
    const rem = Math.abs(num - whole);
    if (rem < 1e-6) return String(whole);
    let bestNum = 0, bestDen = 1, bestErr = Math.abs(rem);
    for (let den = 1; den <= 32; den++) {
      const candNum = Math.round(rem * den);
      const err = Math.abs(rem - candNum / den);
      if (err < bestErr - 1e-9) { bestErr = err; bestNum = candNum; bestDen = den; }
    }
    if (bestNum === 0) return String(whole);
    if (bestNum === bestDen) return String(whole + (num < 0 ? -1 : 1));
    return whole !== 0 ? `${whole} ${bestNum}/${bestDen}` : `${num < 0 ? '-' : ''}${bestNum}/${bestDen}`;
  }
  const dec = typeof fmt?.decimalPlaces === 'number' ? Math.max(0, Math.min(8, fmt.decimalPlaces)) : 2;
  if (nf === 'number' || nf === 'comma') {
    return num.toLocaleString('en-US', {
      minimumFractionDigits: nf === 'comma' ? 0 : dec,
      maximumFractionDigits: dec,
    });
  }
  if (nf === 'currency' || nf === 'accounting') {
    const sym = fmt?.currencySymbol || '₫';
    const formatted = num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dec });
    return sym === '$' ? `$${formatted}` : `${formatted} ${sym}`;
  }
  if (nf === 'percentage') return `${(num * 100).toFixed(dec)}%`;
  if (nf === 'scientific') return num.toExponential(dec);
  return String(rawVal);
};

const ExcelApp = () => {
  const { historyManager, dispatcher, cacheManager, documentManager, activeDocumentId } = useExcelEngines();
  const [activeTable, setActiveTable] = useState<any | null>(null);
  const [insertTableState, setInsertTableState] = useState<{ show: boolean, style: any, range?: any }>({ show: false, style: null });
  const [formatAsTableState, setFormatAsTableState] = useState<{ show: boolean, style: any }>({ show: false, style: null });
  const [activeTab, setActiveTab] = useState('home');
  const [activeCells, setActiveCells] = useState<Record<string, { row: number, col: number }>>({});
  const [formulaBarText, setFormulaBarText] = useState('');
  const [zoom, setZoom] = useState(1);
  const [version, setVersion] = useState(0);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showFormatSidebar, setShowFormatSidebar] = useState(false);
  const [cfDialogState, setCfDialogState] = useState<'highlight' | 'topBottom' | 'newRule' | 'manageRules' | null>(null);
  const [fileMenuSection, setFileMenuSection] = useState<any>('new');
  const [historyBySheet, setHistoryBySheet] = useState<Record<string, { stack: string[], index: number }>>({});
  const [fontState, setFontState] = useState({
    fontFamily: 'Calibri',
    fontSize: 11,
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    fontColor: '#000000',
    bgColor: '#FFFF00',
  });
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number, y: number } | null>(null);
  const [penColor, setPenColor] = useState('#000000');
  const [penStyle, setPenStyle] = useState('medium');
  const [formatPainter, setFormatPainter] = useState<any>(null);
  const [drawMode, setDrawMode] = useState<'draw' | 'drawGrid' | 'erase' | null>(null);
  const [openFilterCol, setOpenFilterCol] = useState<{ row: number, col: number, tableId: string, x: number, y: number } | null>(null);

  // Selection
  const [selectionRange, setSelectionRange] = useState<{ start: { row: number, col: number }, end: { row: number, col: number } } | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [clipboardState, setClipboardState] = useState<{ type: 'copy' | 'cut', range: { start: {row: number, col: number}, end: {row: number, col: number} } } | null>(null);

  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;
  const selectionRangeRef = useRef(selectionRange);
  selectionRangeRef.current = selectionRange;
  const clipboardStateRef = useRef(clipboardState);
  clipboardStateRef.current = clipboardState;

  // Find/Replace, Filter cache, Fill Handle drag, Freeze Top Row
  const [findModal, setFindModal] = useState<{ open: boolean; replaceMode: boolean; findText: string; replaceText: string; matchCase: boolean } | null>(null);
  const [freezeTopRow, setFreezeTopRow] = useState(false);
  const [freezePanesAt, setFreezePanesAt] = useState<{ row: number; col: number } | null>(null);
  const [showFormulas, setShowFormulas] = useState(false);
  const [showGridlines, setShowGridlines] = useState(true);
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [fitToPage, setFitToPage] = useState(false);
  const [printTitles, setPrintTitles] = useState(false);
  const [printHeader, setPrintHeader] = useState('');
  const [printFooter, setPrintFooter] = useState('');
  const [showPageBreaks, setShowPageBreaks] = useState(false);
  const [printArea, setPrintArea] = useState<{ start: { row: number; col: number }; end: { row: number; col: number } } | null>(null);
  const [isSheetProtected, setIsSheetProtected] = useState(false);
  const [namedRanges, setNamedRanges] = useState<Array<{ name: string; ref: string }>>([]);
  const [nameManagerOpen, setNameManagerOpen] = useState(false);
  const [newRangeName, setNewRangeName] = useState('');
  const [newRangeRef, setNewRangeRef] = useState('');
  const [textToColsOpen, setTextToColsOpen] = useState(false);
  const [textToColsDelim, setTextToColsDelim] = useState<',' | ';' | '\t' | ' '>(',');
  const [validationOpen, setValidationOpen] = useState(false);
  const [validationInput, setValidationInput] = useState('');
  const [validationType, setValidationType] = useState<'none' | 'list' | 'number' | 'textLength'>('list');
  const [validationMin, setValidationMin] = useState('');
  const [validationMax, setValidationMax] = useState('');
  const [validationAllowBlank, setValidationAllowBlank] = useState(true);
  const [validationErrorTitle, setValidationErrorTitle] = useState('');
  const [validationErrorMsg, setValidationErrorMsg] = useState('');
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(prev => (prev === msg ? null : prev)), 2600);
  }, []);
  const isSheetProtectedRef = useRef(isSheetProtected);
  isSheetProtectedRef.current = isSheetProtected;
  const canEditSheet = useCallback((customMsg?: string): boolean => {
    if (isSheetProtectedRef.current) {
      showToast(customMsg || 'Trang tính đang bị khóa (Protect Sheet). Vào tab Xem lại để mở khóa.');
      return false;
    }
    return true;
  }, [showToast]);
  const canEditSheetRef = useRef(canEditSheet);
  canEditSheetRef.current = canEditSheet;
  const setPlainCellValue = (sheet: any, row: number, col: number, rawVal: any): boolean => {
    const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
    if (strVal.startsWith('=')) {
      calcEngine.updateCell(sheet, row, col, '');
      const destCell = sheet.getCell(row, col);
      destCell.formula = null;
      destCell.value = strVal;
      return true;
    }
    calcEngine.updateCell(sheet, row, col, strVal);
    return false;
  };
  const [fillDrag, setFillDrag] = useState<{ baseRange: { minR: number; maxR: number; minC: number; maxC: number }; targetRow: number; targetCol: number } | null>(null);
  const fillDragRef = useRef(fillDrag);
  fillDragRef.current = fillDrag;
  const tableColFiltersRef = useRef<Record<string, Set<string>>>({});

  // Infinite Grid
  const [rowCount, setRowCount] = useState(100);
  const [colCount, setColCount] = useState(26);

  const rowNumPanelRef = React.useRef<HTMLDivElement>(null);
  const colHeaderRef = React.useRef<HTMLDivElement>(null);
  const gridPanelRef = React.useRef<HTMLDivElement>(null);

  const handleGridScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    // Sync row number panel vertical scroll
    if (rowNumPanelRef.current) {
      rowNumPanelRef.current.scrollTop = target.scrollTop;
    }
    // Sync column header panel horizontal scroll
    if (colHeaderRef.current) {
      colHeaderRef.current.scrollLeft = target.scrollLeft;
    }
    if (target.scrollHeight - target.scrollTop - target.clientHeight < 200) {
      setRowCount(r => Math.min(r + 50, 1048576));
    }
    if (target.scrollWidth - target.scrollLeft - target.clientWidth < 200) {
      setColCount(c => Math.min(c + 10, 16384));
    }
  };

  useEffect(() => {
    const handleMouseUp = () => {
      setIsSelecting(false);
      const fd = fillDragRef.current;
      if (fd) {
        setFillDrag(null);
        if (!canEditSheetRef.current()) return;
        const sheet = activeSheetRef.current;
        const { baseRange, targetRow, targetCol } = fd;
        if (sheet) {
          calcEngine.setWorkbook(workbookRef.current);
          let changed = false;
          const dRowAbs = targetRow > baseRange.maxR
            ? targetRow - baseRange.maxR
            : targetRow < baseRange.minR
            ? baseRange.minR - targetRow
            : 0;
          const dColAbs = targetCol > baseRange.maxC
            ? targetCol - baseRange.maxC
            : targetCol < baseRange.minC
            ? baseRange.minC - targetCol
            : 0;

          if (dRowAbs >= dColAbs && targetRow > baseRange.maxR) {
            const srcHeight = baseRange.maxR - baseRange.minR + 1;
            for (let c = baseRange.minC; c <= baseRange.maxC; c++) {
              for (let r = baseRange.maxR + 1; r <= targetRow; r++) {
                const srcR = baseRange.minR + ((r - baseRange.minR) % srcHeight);
                const srcCell = sheet.getCell(srcR, c);
                const raw = getCellEditText(srcCell);
                const val = raw.startsWith('=') ? shiftFormulaRelative(raw, r - srcR, 0) : raw;
                calcEngine.updateCell(sheet, r, c, val);
                if (srcCell.format) sheet.getCell(r, c).format = { ...srcCell.format };
                changed = true;
              }
            }
          } else if (dRowAbs >= dColAbs && targetRow < baseRange.minR) {
            const srcHeight = baseRange.maxR - baseRange.minR + 1;
            for (let c = baseRange.minC; c <= baseRange.maxC; c++) {
              for (let r = baseRange.minR - 1; r >= targetRow; r--) {
                const offset = (baseRange.minR - r) % srcHeight;
                const srcR = offset === 0 ? baseRange.minR : baseRange.maxR - offset + 1;
                const srcCell = sheet.getCell(srcR, c);
                const raw = getCellEditText(srcCell);
                const val = raw.startsWith('=') ? shiftFormulaRelative(raw, r - srcR, 0) : raw;
                calcEngine.updateCell(sheet, r, c, val);
                if (srcCell.format) sheet.getCell(r, c).format = { ...srcCell.format };
                changed = true;
              }
            }
          } else if (targetCol > baseRange.maxC) {
            const srcWidth = baseRange.maxC - baseRange.minC + 1;
            for (let r = baseRange.minR; r <= baseRange.maxR; r++) {
              for (let c = baseRange.maxC + 1; c <= targetCol; c++) {
                const srcC = baseRange.minC + ((c - baseRange.minC) % srcWidth);
                const srcCell = sheet.getCell(r, srcC);
                const raw = getCellEditText(srcCell);
                const val = raw.startsWith('=') ? shiftFormulaRelative(raw, 0, c - srcC) : raw;
                calcEngine.updateCell(sheet, r, c, val);
                if (srcCell.format) sheet.getCell(r, c).format = { ...srcCell.format };
                changed = true;
              }
            }
          } else if (targetCol < baseRange.minC) {
            const srcWidth = baseRange.maxC - baseRange.minC + 1;
            for (let r = baseRange.minR; r <= baseRange.maxR; r++) {
              for (let c = baseRange.minC - 1; c >= targetCol; c--) {
                const offset = (baseRange.minC - c) % srcWidth;
                const srcC = offset === 0 ? baseRange.minC : baseRange.maxC - offset + 1;
                const srcCell = sheet.getCell(r, srcC);
                const raw = getCellEditText(srcCell);
                const val = raw.startsWith('=') ? shiftFormulaRelative(raw, 0, c - srcC) : raw;
                calcEngine.updateCell(sheet, r, c, val);
                if (srcCell.format) sheet.getCell(r, c).format = { ...srcCell.format };
                changed = true;
              }
            }
          }
          if (changed) {
            saveSnapshotRef.current();
            setVersion(v => v + 1);
          }
        }
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setFindModal(prev => ({ open: true, replaceMode: false, findText: prev?.findText || '', replaceText: prev?.replaceText || '', matchCase: prev?.matchCase || false }));
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setFindModal(prev => ({ open: true, replaceMode: true, findText: prev?.findText || '', replaceText: prev?.replaceText || '', matchCase: prev?.matchCase || false }));
      }
    };
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);


  // Resizing
  const [colWidths, setColWidths] = useState<Record<number, number>>({});
  const [rowHeights, setRowHeights] = useState<Record<number, number>>({});
  const [resizingCol, setResizingCol] = useState<{ index: number, startX: number, startWidth: number } | null>(null);
  const [resizingRow, setResizingRow] = useState<{ index: number, startY: number, startHeight: number } | null>(null);
  const saveSnapshotRef = useRef<() => void>(() => {});

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      const scale = zoom || 1;
      if (resizingCol) {
        const delta = (e.clientX - resizingCol.startX) / scale;
        const newWidth = Math.max(0, resizingCol.startWidth + delta);
        setColWidths(prev => ({ ...prev, [resizingCol.index]: newWidth }));
      }
      if (resizingRow) {
        const delta = (e.clientY - resizingRow.startY) / scale;
        const newHeight = Math.max(16, resizingRow.startHeight + delta);
        setRowHeights(prev => ({ ...prev, [resizingRow.index]: newHeight }));
      }
    };
    const handleGlobalMouseUp = () => {
      if (resizingCol || resizingRow) {
        saveSnapshotRef.current();
      }
      setResizingCol(null);
      setResizingRow(null);
    };

    if (resizingCol || resizingRow) {
      window.addEventListener('mousemove', handleGlobalMouseMove);
      window.addEventListener('mouseup', handleGlobalMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [resizingCol, resizingRow]);

  useEffect(() => {
    const onOpenPrintMenu = () => {
      setFileMenuSection('print');
      setShowFileMenu(true);
    };
    document.addEventListener('officex:open-print-menu', onOpenPrintMenu);
    return () => {
      document.removeEventListener('officex:open-print-menu', onOpenPrintMenu);
    };
  }, []);

  // Consume shared preferences (theme, accent, fontSize, autoSave, autoSaveInterval)
  useEffect(() => {
    const applyPrefs = (prefs: any) => {
      if (!prefs) return;
      const root = document.documentElement;
      if (prefs.theme === 'dark') root.classList.add('dark');
      else if (prefs.theme === 'light') root.classList.remove('dark');
      else if (prefs.theme === 'system') {
        const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
        root.classList.toggle('dark', Boolean(prefersDark));
      }
      if (typeof prefs.accent === 'string' && prefs.accent) {
        root.style.setProperty('--ox-accent', prefs.accent);
      }
      if (typeof prefs.fontSize === 'number' && prefs.fontSize > 8 && prefs.fontSize < 30) {
        root.style.setProperty('--ox-ui-font-size', `${prefs.fontSize}px`);
      }
      if (typeof prefs.autoSave === 'boolean') {
        if (prefs.autoSave) FileEngine.enableAutoSave();
        else FileEngine.disableAutoSave();
      }
      if (typeof prefs.autoSaveInterval === 'number' && prefs.autoSaveInterval > 0) {
        const ms = prefs.autoSaveInterval < 1000 ? prefs.autoSaveInterval * 1000 : prefs.autoSaveInterval;
        FileEngine.setAutoSaveInterval(ms);
      }
    };

    const api = (window as any).electronAPI;
    api?.preferences?.get?.().then(applyPrefs).catch(() => {});
    const unsub = api?.preferences?.onChange?.((nextPrefs: any) => applyPrefs(nextPrefs));
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    CommandDispatcher.registerRegistry(FileCommandRegistry.all());
    FileEngine.initialize();
    KeyboardManager.initialize();

    // Auto-open file if passed via URL or double-click
    const urlParams = new URLSearchParams(window.location.search);
    const initialFile = urlParams.get('file');
    if (initialFile) {
      setTimeout(() => {
        FileEngine.openFromPath(initialFile);
      }, 350);
    }

    return () => {
      FileEngine.dispose();
      KeyboardManager.dispose();
    };
  }, []);


  // Core Engines
  const [workbook, setWorkbook] = useState<Workbook>(() => new Workbook());
  const workbookRef = useRef(workbook);
  workbookRef.current = workbook;
  const cfEngine = useMemo(() => new ConditionalFormattingEngine(), []);
  const [activeSheetId, setActiveSheetId] = useState<string>(workbook.activeSheetId!);
  const activeSheetIdRef = useRef(activeSheetId);
  activeSheetIdRef.current = activeSheetId;
  const [sheetsVersion, setSheetsVersion] = useState(0);

  useEffect(() => {
    FileEngine.setDataProvider((targetPath?: string) => {
      const p = targetPath || FileEngine.getCurrentFile()?.path || '';
      const lower = p.toLowerCase();
      const currentSheet = workbook.sheets.find(sheet => sheet.id === activeSheetId) || workbook.sheets[0];
      if (lower.endsWith('.csv') && currentSheet) {
        return CsvParser.stringifyWorksheet(currentSheet, ',');
      }
      if (lower.endsWith('.tsv') && currentSheet) {
        return CsvParser.stringifyWorksheet(currentSheet, '\t');
      }
      if ((lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.pdf')) && currentSheet) {
        let minR = 1, maxR = 1, minC = 1, maxC = 1;
        const activePrintRange = printArea || null;
        if (activePrintRange) {
          minR = Math.min(activePrintRange.start.row, activePrintRange.end.row);
          maxR = Math.max(activePrintRange.start.row, activePrintRange.end.row);
          minC = Math.min(activePrintRange.start.col, activePrintRange.end.col);
          maxC = Math.max(activePrintRange.start.col, activePrintRange.end.col);
        } else {
          for (const c of currentSheet.getCellsMap().values()) {
            if ((c.value !== null && c.value !== undefined && c.value !== '') || c.formula || Object.keys(c.format || {}).length > 0) {
              if (c.row > maxR) maxR = c.row;
              if (c.col > maxC) maxC = c.col;
            }
          }
        }
        const escHtml = (v: unknown) =>
          String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const safeCss = (v: unknown) => {
          const s = String(v || '').replace(/[;"'<>\\]/g, '').trim();
          return s && !/url\s*\(|expression\s*\(|javascript:/i.test(s) ? s : '';
        };
        const row1Eligible = printTitles && minR === 1 && !currentSheet.hiddenRows?.has(1) && rowHeights[1] !== 0;
        const row1Crossing = row1Eligible && (currentSheet.mergedCells || []).some(
          m => m.start.row === 1 && m.end.row > 1 && m.end.col >= minC && m.start.col <= maxC
        );
        const useThead = row1Eligible && !row1Crossing;
        let tableHtml = `<table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:10.5pt;table-layout:fixed;${fitToPage ? 'width:100%;' : ''}">`;
        let tbodyOpen = false;
        for (let r = minR; r <= maxR; r++) {
          if (currentSheet.hiddenRows?.has(r) || rowHeights[r] === 0) continue;
          const isHdr = useThead && r === 1;
          if (isHdr) tableHtml += '<thead>';
          else if (!tbodyOpen) { tableHtml += '<tbody>'; tbodyOpen = true; }
          const rh = Math.max(0, Number(rowHeights[r] ?? 24) || 24);
          tableHtml += `<tr style="height:${rh}px">`;
          for (let c = minC; c <= maxC; c++) {
            if (colWidths[c] === 0) continue;
            const mergedArea = (currentSheet.mergedCells || []).find(
              m => r >= m.start.row && r <= m.end.row && c >= m.start.col && c <= m.end.col
            );
            if (mergedArea && (mergedArea.start.row !== r || mergedArea.start.col !== c)) continue;
            const rowSpan = mergedArea ? Math.max(1, mergedArea.end.row - mergedArea.start.row + 1) : 1;
            const colSpan = mergedArea ? Math.max(1, mergedArea.end.col - mergedArea.start.col + 1) : 1;
            let cw = 0;
            for (let i = c; i < c + colSpan; i++) cw += Math.max(0, Number(colWidths[i] ?? 96) || 96);
            const cell = currentSheet.getCell(r, c);
            const f = cell?.format || {};
            const wrapCss = f.whiteSpace === 'normal' ? 'white-space:normal;word-wrap:break-word;' : 'white-space:nowrap;overflow:hidden;';
            const b = f.borders || {};
            const bTop = safeCss(b.top) || '1px solid #cbd5e1';
            const bBot = safeCss(b.bottom) || '1px solid #cbd5e1';
            const bLeft = safeCss(b.left) || '1px solid #cbd5e1';
            const bRight = safeCss(b.right) || '1px solid #cbd5e1';
            const style = [
              `border-top:${bTop}`,
              `border-bottom:${bBot}`,
              `border-left:${bLeft}`,
              `border-right:${bRight}`,
              'padding:4px 6px',
              `width:${cw}px`,
              wrapCss,
              f.fontWeight === 'bold' || f.bold ? 'font-weight:bold' : '',
              f.fontStyle === 'italic' || f.italic ? 'font-style:italic' : '',
              safeCss(f.textDecoration) ? `text-decoration:${safeCss(f.textDecoration)}` : '',
              safeCss(f.color) ? `color:${safeCss(f.color)}` : '',
              safeCss(f.backgroundColor) && f.backgroundColor !== 'transparent' ? `background:${safeCss(f.backgroundColor)}` : '',
              safeCss(f.textAlign) ? `text-align:${safeCss(f.textAlign)}` : '',
              safeCss(f.verticalAlign) ? `vertical-align:${safeCss(f.verticalAlign)}` : '',
              Number(f.fontSize) > 0 ? `font-size:${Number(f.fontSize)}pt` : '',
              safeCss(f.fontFamily) ? `font-family:${safeCss(f.fontFamily)}` : '',
            ].filter(Boolean).join(';');
            const tag = isHdr ? 'th' : 'td';
            const spans = `${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ''}${colSpan > 1 ? ` colspan="${colSpan}"` : ''}`;
            tableHtml += `<${tag}${spans} style="${style}">${escHtml(formatCellDisplay(cell.value, f))}</${tag}>`;
          }
          tableHtml += '</tr>';
          if (isHdr) tableHtml += '</thead>';
        }
        if (tbodyOpen) tableHtml += '</tbody>';
        tableHtml += '</table>';
        const headerHtml = printHeader.trim()
          ? `<div style="font-size:10pt;color:#334155;border-bottom:1px solid #cbd5e1;padding-bottom:6px;margin-bottom:12px;display:flex;justify-content:space-between"><span>${escHtml(printHeader.trim())}</span><span>${escHtml(currentSheet.name)}</span></div>`
          : '';
        const footerHtml = printFooter.trim()
          ? `<div style="font-size:9pt;color:#64748b;border-top:1px solid #cbd5e1;padding-top:6px;margin-top:12px;display:flex;justify-content:space-between"><span>${escHtml(printFooter.trim())}</span><span>${escHtml(new Date().toLocaleDateString('vi-VN'))}</span></div>`
          : '';
        return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(currentSheet.name || 'Sheet1')}</title><style>@page{size:${pageOrientation};margin:10mm;}thead{display:table-header-group;}tr{page-break-inside:avoid;}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head><body style="font-family:Calibri,Arial,sans-serif;padding:16px">${headerHtml}${tableHtml}${footerHtml}</body></html>`;
      }
      if ((lower.endsWith('.md') || lower.endsWith('.txt')) && currentSheet) {
        return CsvParser.stringifyWorksheet(currentSheet, lower.endsWith('.md') ? ' | ' : '\t');
      }
      if (lower.endsWith('.xml') && currentSheet) {
        const escXml = (s: any) =>
          String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
        const rowsMap = new Map<number, Map<number, any>>();
        for (const c of currentSheet.getCellsMap().values()) {
          if (c.value === null || c.value === undefined || c.value === '') continue;
          if (!rowsMap.has(c.row)) rowsMap.set(c.row, new Map());
          rowsMap.get(c.row)!.set(c.col, c);
        }
        const sortedRows = Array.from(rowsMap.keys()).sort((a, b) => a - b);
        const xmlRows = sortedRows.map(r => {
          const colsMap = rowsMap.get(r)!;
          const sortedCols = Array.from(colsMap.keys()).sort((a, b) => a - b);
          const xmlCells = sortedCols.map(col => {
            const cell = colsMap.get(col);
            const rawVal = cell?.value;
            const isNum = typeof rawVal === 'number' || (typeof rawVal === 'string' && rawVal.trim() !== '' && !isNaN(Number(rawVal)));
            const formulaAttr = cell?.formula ? ` ss:Formula="${escXml(cell.formula)}"` : '';
            return `<Cell ss:Index="${col}"${formulaAttr}><Data ss:Type="${isNum ? 'Number' : 'String'}">${escXml(rawVal)}</Data></Cell>`;
          }).join('');
          return `<Row ss:Index="${r}">${xmlCells}</Row>`;
        }).join('\n');
        return `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n  <Worksheet ss:Name="${escXml(currentSheet.name || 'Sheet1')}">\n    <Table>\n${xmlRows}\n    </Table>\n  </Worksheet>\n</Workbook>`;
      }
      return workbook.serialize();
    });

    FileEngine.setBinaryExporter(async (targetPath?: string) => {
      if ((targetPath || '').toLowerCase().endsWith('.ods')) {
        const base64 = await XlsxExporter.exportToOdsBase64(workbook);
        return { isBinary: true, base64, fileType: 'ods' };
      }
      const base64 = await XlsxExporter.exportToBase64(workbook, {
        colWidths,
        rowHeights,
        pageOrientation,
        fitToPage,
        printHeader,
        printFooter,
      });
      return { isBinary: true, base64, fileType: 'xlsx' };
    });
    FileEngine.setPdfOrientationProvider(() => pageOrientation);

    FileEngine.setOnLoad(async (content: any) => {
      if (!content) {
        const wb = new Workbook();
        setWorkbook(wb);
        setActiveSheetId(wb.activeSheetId!);
        setSheetsVersion(v => v + 1);
        return;
      }
      try {
        let loadedWb: Workbook | null = null;
        let newColWidths: Record<number, number> | null = null;
        let newRowHeights: Record<number, number> | null = null;
        let maxRow = 100;
        let maxCol = 26;

        // 1. Binary XLSX / DOCX
        if (typeof content === 'object' && content?.isBinary && (content.fileType === 'xlsx' || content.fileType === 'docx')) {
          const res = await XlsxParser.parse(content.base64);
          loadedWb = res.workbook;
          maxRow = res.maxRow;
          maxCol = res.maxCol;
          newColWidths = res.colWidths;
          newRowHeights = res.rowHeights;
        } else if (typeof content === 'object' && content?.isBinary && (content.fileType === 'xls' || !content.fileType)) {
          const res = await XlsParser.parse(content.base64);
          loadedWb = res.workbook;
          maxRow = res.maxRow;
          maxCol = res.maxCol;
          newColWidths = res.colWidths;
        } else if (typeof content === 'string') {
          const trimmed = content.trim();
          // 2. OfficeX Workbook JSON
          if (trimmed.startsWith('{') && (trimmed.includes('"sheets"') || trimmed.includes('"activeSheetId"'))) {
            loadedWb = Workbook.tryDeserialize(trimmed);
            if (!loadedWb) {
              showToast('⛔ File bảng tính JSON không hợp lệ hoặc bị hỏng. Bảng tính hiện tại được giữ nguyên.');
              return;
            }
          }

          // 3. Fallback: CSV / TSV / Delimited text
          if (!loadedWb) {
            const res = CsvParser.parseToWorkbook(content);
            loadedWb = res.workbook;
            maxRow = res.maxRow;
            maxCol = res.maxCol;
            newColWidths = res.colWidths;
          }
        }

        if (loadedWb) {
          engineRef.current.setWorkbook(loadedWb);
          loadedWb.sheets.forEach(sh => {
            try { engineRef.current.rebuildAndRecalculate(sh); } catch {}
          });
          setWorkbook(loadedWb);
          const firstSheetId = loadedWb.activeSheetId || loadedWb.sheets[0]?.id;
          if (firstSheetId) setActiveSheetId(firstSheetId);
          setRowCount(Math.max(100, maxRow + 25));
          setColCount(Math.max(26, maxCol + 6));
          setColWidths(newColWidths || {});
          setRowHeights(newRowHeights || {});
          const loadedSheet = loadedWb.sheets.find(sh => sh.id === firstSheetId) || loadedWb.sheets[0];
          if (loadedSheet) {
            const cellsMap = loadedSheet.getCellsMap();
            const entries = Array.from(cellsMap.entries()).map(([k, v]) => [k, { ...v, format: { ...v.format } }]);
            const initSnapshot = JSON.stringify({
              cells: entries,
              mergedCells: loadedSheet.mergedCells,
              hiddenRows: Array.from(loadedSheet.hiddenRows || []),
              shapes: loadedSheet.shapes || [],
              charts: loadedSheet.charts || [],
              tables: loadedSheet.tables || [],
              pivotTables: loadedSheet.pivotTables || [],
              rowHeights: newRowHeights || {},
              colWidths: newColWidths || {},
            });
            setHistoryBySheet({ [loadedSheet.id]: { stack: [initSnapshot], index: 0 } });
            const ac = { row: 1, col: 1 };
            setActiveCells({ [loadedSheet.id]: ac });
            setSelectionRange(null);
            setFormulaBarText(getCellEditText(loadedSheet.getCell(ac.row, ac.col)));
          }
          setSheetsVersion(v => v + 1);
          setVersion(v => v + 1);
        }
      } catch (e) {
        console.error('[FileEngine.setOnLoad] Failed to parse workbook:', e);
      }
    });
  }, [workbook, activeSheetId, colWidths, rowHeights, pageOrientation, fitToPage, printTitles, printHeader, printFooter, printArea]);


  // ── File name / modified tracking (giống Excel thật) ─────────────────────
  const [workbookName, setWorkbookName] = useState('Workbook 1');
  const [isModifiedIndicator, setIsModifiedIndicator] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const isModifiedRef = useRef(false);
  isModifiedRef.current = isModifiedIndicator;

  const handleRequestClose = useCallback(() => {
    if (isModifiedRef.current || FileEngine.getCurrentFile()?.isModified) {
      setShowUnsavedDialog(true);
    } else {
      closeWindow();
    }
  }, []);

  useEffect(() => {
    FileEngine.setExitHandler(handleRequestClose);
    const electronAPI = (window as any).electronAPI;
    let unsub: (() => void) | undefined;
    if (electronAPI?.onRequestClose) {
      unsub = electronAPI.onRequestClose(() => handleRequestClose());
    } else if (ipc?.on) {
      unsub = ipc.on('window:request-close', () => handleRequestClose());
    }
    return () => {
      FileEngine.setExitHandler(null);
      unsub?.();
    };
  }, [handleRequestClose]);

  useEffect(() => {
    const unsubRename  = FileEngine.on('file:renamed', (data) => {
      const name = data?.name || FileEngine.getCurrentFile()?.name || 'Workbook 1';
      setWorkbookName(name.replace(/\.[^.]+$/, ''));
    });
    const unsubOpen  = FileEngine.on('file:opened', (data) => {
      const name = data?.name || 'Workbook 1';
      setWorkbookName(name.replace(/\.[^.]+$/, ''));
      setIsModifiedIndicator(false);
    });
    const unsubSaved = FileEngine.on('file:saved', () => setIsModifiedIndicator(false));
    const unsubNew   = FileEngine.on('file:new', () => {
      const fresh = new Workbook();
      setWorkbook(fresh);
      const firstId = fresh.activeSheetId || fresh.sheets[0]?.id;
      if (firstId) setActiveSheetId(firstId);
      setActiveCells(firstId ? { [firstId]: { row: 1, col: 1 } } : {});
      setSelectionRange(null);
      setFormulaBarText('');
      setRowHeights({});
      setColWidths({});
      setHistoryBySheet({});
      setWorkbookName('Workbook 1');
      setIsModifiedIndicator(false);
      setSheetsVersion(v => v + 1);
      setVersion(v => v + 1);
    });
    return () => { unsubRename(); unsubOpen(); unsubSaved(); unsubNew(); };
  }, []);

  const [isInsertFunctionOpen, setIsInsertFunctionOpen] = useState(false);
  const [isPivotTableOpen, setIsPivotTableOpen] = useState(false);
  const [isAIPanelOpen, setIsAIPanelOpen] = useState(false);
  const [isTranslateOpen, setIsTranslateOpen] = useState(false);
  const [aiInitialMessage, setAiInitialMessage] = useState<string | undefined>(undefined);

  const [dismissTooltip, setDismissTooltip] = useState(false);
  const [formulaBarVisible, setFormulaBarVisible] = useState(true);
  const [promptDialog, setPromptDialog] = useState<{ title: string, defaultValue: string, onConfirm: (val: string) => void, isConfirm?: boolean } | null>(null);
  const activeSheet = useMemo(() => workbook.sheets.find(s => s.id === activeSheetId) || workbook.sheets[0], [workbook, activeSheetId, sheetsVersion]);

  const activeCell = activeCells[activeSheetId] || { row: 1, col: 1 };
  const setActiveCell = (pos: { row: number, col: number }) => {
    setActiveCells(prev => ({ ...prev, [activeSheetId]: pos }));
    setDismissTooltip(false);
  };

  // Live refs — always point to current values for command handlers
  const activeCellRef = useRef(activeCell);
  const activeSheetRef = useRef(activeSheet);
  const rowHeightsRef = useRef(rowHeights);
  const colWidthsRef = useRef(colWidths);
  activeCellRef.current = activeCell;
  selectionRangeRef.current = selectionRange;
  activeSheetRef.current = activeSheet;
  rowHeightsRef.current = rowHeights;
  colWidthsRef.current = colWidths;

  const switchSheet = (id: string) => {
    setDrawMode(null);
    setFormatPainter(null);
    setActiveSheetId(id);
    const targetSheet = workbook.sheets.find(s => s.id === id) || workbook.sheets[0];
    const cellPos = activeCells[id] || { row: 1, col: 1 };
    const cell = targetSheet.getCell(cellPos.row, cellPos.col);
    setFormulaBarText(getCellEditText(cell));
  };

  useEffect(() => {
    const onPreparingPrint = () => {
      let minR = 1, maxR = 1, minC = 1, maxC = 1;

      const activePrintRange = printArea || (selectionRange && (selectionRange.start.row !== selectionRange.end.row || selectionRange.start.col !== selectionRange.end.col) ? selectionRange : null);
      if (activePrintRange) {
        minR = Math.min(activePrintRange.start.row, activePrintRange.end.row);
        maxR = Math.max(activePrintRange.start.row, activePrintRange.end.row);
        minC = Math.min(activePrintRange.start.col, activePrintRange.end.col);
        maxC = Math.max(activePrintRange.start.col, activePrintRange.end.col);
      } else {
        const cellsMap = (activeSheet as any).cells as Map<string, any>;
        for (const cell of cellsMap.values()) {
          if ((cell.value !== undefined && cell.value !== null && cell.value !== '') || cell.formula || Object.keys(cell.format || {}).length > 0) {
            maxR = Math.max(maxR, cell.row);
            maxC = Math.max(maxC, cell.col);
          }
        }
      }

      const escPrint = (s: string) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      const safePrintCss = (v: unknown) => {
        const clean = String(v ?? '').replace(/[;"'<>\\]/g, '').trim();
        return clean && !/url\s*\(|expression\s*\(|javascript:/i.test(clean) ? clean : '';
      };
      let html = '<table style="border-collapse: collapse; font-family: Calibri, sans-serif; font-size: 11pt; table-layout: fixed;">';
      const row1Eligible = printTitles && minR === 1 && !activeSheet.hiddenRows?.has(1) && rowHeights[1] !== 0;
      const row1HasCrossingSpan = row1Eligible && (activeSheet.mergedCells || []).some(
        m => m.start.row === 1 && m.end.row > 1 && m.end.col >= minC && m.start.col <= maxC
      );
      const useTheadForRow1 = row1Eligible && !row1HasCrossingSpan;
      let tbodyOpen = false;
      for (let r = minR; r <= maxR; r++) {
        if (activeSheet.hiddenRows?.has(r) || rowHeights[r] === 0) continue;
        const isHeaderRow = useTheadForRow1 && r === 1;
        if (isHeaderRow) {
          html += '<thead>';
        } else if (!tbodyOpen) {
          html += '<tbody>';
          tbodyOpen = true;
        }
        const height = Math.max(0, Number(rowHeights[r] ?? 24) || 24);
        html += `<tr style="height: ${height}px">`;
        for (let c = minC; c <= maxC; c++) {
          if (colWidths[c] === 0) continue;
          const mergedArea = (activeSheet.mergedCells || []).find(m => r >= m.start.row && r <= m.end.row && c >= m.start.col && c <= m.end.col);
          if (mergedArea && (mergedArea.start.row !== r || mergedArea.start.col !== c)) continue;
          const rowSpan = mergedArea ? Math.max(1, Number(mergedArea.end.row - mergedArea.start.row + 1) || 1) : 1;
          const colSpan = mergedArea ? Math.max(1, Number(mergedArea.end.col - mergedArea.start.col + 1) || 1) : 1;
          let width = 0;
          for (let i = c; i < c + colSpan; i++) width += Math.max(0, Number(colWidths[i] ?? 96) || 96);
          const cell = activeSheet.getCell(r, c);
          const val = escPrint(formatCellDisplay(cell.value, cell.format));
          const wrapCss = cell.format?.whiteSpace === 'normal' ? 'white-space: normal; word-wrap: break-word;' : 'white-space: nowrap; overflow: hidden;';
          let styleStr = `border: 1px solid #cbd5e1; padding: 4px; width: ${width}px; min-width: ${width}px; max-width: ${width}px; ${wrapCss}`;
          if (cell.format) {
            const fw = safePrintCss(cell.format.fontWeight);
            const fs = safePrintCss(cell.format.fontStyle);
            const td = safePrintCss(cell.format.textDecoration);
            const ta = safePrintCss(cell.format.textAlign);
            const va = safePrintCss(cell.format.verticalAlign);
            const ff = safePrintCss(cell.format.fontFamily);
            const fsz = Number(cell.format.fontSize);
            const col = safePrintCss(cell.format.color);
            const bg = safePrintCss(cell.format.backgroundColor);
            if (fw) styleStr += ` font-weight: ${fw};`;
            if (fs) styleStr += ` font-style: ${fs};`;
            if (td) styleStr += ` text-decoration: ${td};`;
            if (ta) styleStr += ` text-align: ${ta};`;
            if (va) styleStr += ` vertical-align: ${va};`;
            if (ff) styleStr += ` font-family: ${ff};`;
            if (Number.isFinite(fsz) && fsz > 0) styleStr += ` font-size: ${fsz}pt;`;
            if (col) styleStr += ` color: ${col};`;
            if (bg && bg !== 'transparent') styleStr += ` background-color: ${bg};`;
          }
          const tag = isHeaderRow ? 'th' : 'td';
          const spanAttrs = `${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ''}${colSpan > 1 ? ` colspan="${colSpan}"` : ''}`;
          html += `<${tag}${spanAttrs} style="${styleStr}">${val}</${tag}>`;
        }
        html += '</tr>';
        if (isHeaderRow) {
          html += '</thead>';
        }
      }
      if (tbodyOpen) html += '</tbody>';
      html += '</table>';

      let container = document.getElementById('excel-print-container');
      if (!container) {
        container = document.createElement('div');
        container.id = 'excel-print-container';
        container.style.position = 'absolute';
        container.style.left = '-9999px';
        container.style.top = '0';
        document.body.appendChild(container);
      }
      const headerHtml = printHeader.trim()
        ? `<div class="ox-print-header" style="font-size: 10pt; color: #334155; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 12px; display: flex; justify-content: space-between;"><span>${escPrint(printHeader.trim())}</span><span>${escPrint(activeSheet.name)}</span></div>`
        : '';
      const footerHtml = printFooter.trim()
        ? `<div class="ox-print-footer" style="font-size: 9pt; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 12px; display: flex; justify-content: space-between;"><span>${escPrint(printFooter.trim())}</span><span>${escPrint(new Date().toLocaleDateString('vi-VN'))}</span></div>`
        : '';
      const pageCss = `<style>@page { size: ${pageOrientation}; } @media print { thead { display: table-header-group; } ${fitToPage ? '.ox-page-box table { width: 100% !important; }' : ''} } ${fitToPage ? '.ox-page-box table { width: 100% !important; }' : ''}</style>`;
      container.innerHTML = `<div class="ox-page-box" style="padding: 40px; background: white; color: black;">${pageCss}${headerHtml}${html}${footerHtml}</div>`;
    };

    const onFinishPrint = () => {
      const container = document.getElementById('excel-print-container');
      if (container) container.remove();
    };

    document.addEventListener('officex:preparing-print', onPreparingPrint);
    document.addEventListener('officex:finish-print', onFinishPrint);
    return () => {
      document.removeEventListener('officex:preparing-print', onPreparingPrint);
      document.removeEventListener('officex:finish-print', onFinishPrint);
    };
  }, [selectionRange, activeSheet, colWidths, rowHeights, printArea, pageOrientation, fitToPage, printTitles, printHeader, printFooter]);

  const parser = useMemo(() => new FormulaParser(), []);
  const graph = useMemo(() => new DependencyGraph(), []);
  const calcEngine = useMemo(() => new CalculationEngine(parser, graph), [parser, graph]);
  const engineRef = useRef(calcEngine);
  engineRef.current = calcEngine;

  // Apply starter template and immediately evaluate all formulas (?template=...)
  const templateAppliedRef = useRef(false);
  useEffect(() => {
    if (templateAppliedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('file')) return;
    const tpl = params.get('template');
    if (!tpl) return;
    const data = EXCEL_TEMPLATES[tpl];
    if (!data) return;
    templateAppliedRef.current = true;
    const sheet = workbook.sheets[0];
    if (!sheet) return;
    sheet.name = data.sheetName;
    data.rows.forEach((rowArr, rIdx) => {
      rowArr.forEach((val, cIdx) => {
        const cell = sheet.getCell(rIdx + 1, cIdx + 1);
        if (typeof val === 'string' && val.startsWith('=')) {
          cell.formula = val;
        } else {
          cell.value = val;
        }
        if (rIdx === 0) {
          cell.format = { ...(cell.format || {}), fontWeight: 'bold', backgroundColor: '#e2e8f0' };
        }
      });
    });
    try { engineRef.current.rebuildAndRecalculate(sheet); } catch {}
    setSheetsVersion(v => v + 1);
    setVersion(v => v + 1);
  }, [workbook]);

  const handleCellClick = (row: number, col: number) => {
    setActiveCell({ row, col });
    const cell = activeSheet.getCell(row, col);
    setFormulaBarText(getCellEditText(cell));
  };

  const makeSheetSnapshot = (sheet: any, rHeights: Record<number, number>, cWidths: Record<number, number>) => {
    const cellsMap = sheet.getCellsMap() as Map<string, any>;
    const entries = Array.from(cellsMap.entries()).map(([k, v]) => [k, { ...v, format: { ...(v.format || {}) } }]);
    return JSON.stringify({
      cells: entries,
      mergedCells: sheet.mergedCells || [],
      hiddenRows: Array.from(sheet.hiddenRows || []),
      shapes: sheet.shapes || [],
      images: sheet.images || [],
      charts: sheet.charts || [],
      tables: sheet.tables || [],
      pivotTables: sheet.pivotTables || [],
      rowHeights: rHeights,
      colWidths: cWidths,
      cfRules: cfEngine.getRules(),
    });
  };

  const applySheetSnapshot = (sheet: any, snapshot: string) => {
    const data = JSON.parse(snapshot);
    if (Array.isArray(data)) {
      sheet.setCellsMap(new Map(data));
      sheet.mergedCells = [];
    } else {
      sheet.setCellsMap(new Map(data.cells || []));
      sheet.mergedCells = data.mergedCells || [];
      sheet.hiddenRows = new Set(data.hiddenRows || []);
      if (data.shapes) sheet.shapes = data.shapes;
      if (data.images) sheet.images = data.images;
      if (data.charts) sheet.charts = data.charts;
      if (data.tables) sheet.tables = data.tables;
      if (data.pivotTables) sheet.pivotTables = data.pivotTables;
      if (data.rowHeights) setRowHeights(data.rowHeights);
      if (data.colWidths) setColWidths(data.colWidths);
      if (Array.isArray(data.cfRules)) {
        cfEngine.clearRules();
        for (const r of data.cfRules) cfEngine.addRule(r);
      }
    }
    engineRef.current.setWorkbook(workbookRef.current);
    engineRef.current.rebuildAndRecalculate(sheet);
    const ac = activeCellRef.current;
    setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
    setVersion(v => v + 1);
  };

  const saveSnapshot = useCallback((markDirty: boolean = true) => {
    const sheet = activeSheetRef.current;
    if (!sheet) return;
    const snapshot = makeSheetSnapshot(sheet, rowHeightsRef.current, colWidthsRef.current);

    setHistoryBySheet(prev => {
      const sheetHist = prev[sheet.id] || { stack: [], index: -1 };
      const newStack = sheetHist.stack.slice(0, sheetHist.index + 1);
      newStack.push(snapshot);
      if (newStack.length > 50) {
        newStack.shift();
        return { ...prev, [sheet.id]: { stack: newStack, index: newStack.length - 1 } };
      }
      return { ...prev, [sheet.id]: { stack: newStack, index: sheetHist.index + 1 } };
    });
    if (markDirty) {
      setIsModifiedIndicator(true);
      FileEngine.markModified();
    }
  }, []);
  saveSnapshotRef.current = saveSnapshot;

  const historyBySheetRef = useRef(historyBySheet);
  historyBySheetRef.current = historyBySheet;

  const undo = useCallback(() => {
    const sheet = activeSheetRef.current;
    if (!sheet) return;
    const sheetHist = historyBySheetRef.current[sheet.id];
    if (!sheetHist || sheetHist.index <= 0) return;
    const newIndex = sheetHist.index - 1;
    const snap = sheetHist.stack[newIndex];
    setHistoryBySheet(prev => ({
      ...prev,
      [sheet.id]: { ...(prev[sheet.id] || sheetHist), index: newIndex },
    }));
    applySheetSnapshot(sheet, snap);
  }, []);

  const redo = useCallback(() => {
    const sheet = activeSheetRef.current;
    if (!sheet) return;
    const sheetHist = historyBySheetRef.current[sheet.id];
    if (!sheetHist || sheetHist.index >= sheetHist.stack.length - 1) return;
    const newIndex = sheetHist.index + 1;
    const snap = sheetHist.stack[newIndex];
    setHistoryBySheet(prev => ({
      ...prev,
      [sheet.id]: { ...(prev[sheet.id] || sheetHist), index: newIndex },
    }));
    applySheetSnapshot(sheet, snap);
  }, []);

  useEffect(() => {
    const sheetHist = historyBySheet[activeSheet.id];
    if (!sheetHist || sheetHist.stack.length === 0) {
      saveSnapshot(false);
    }
  }, [activeSheet.id, historyBySheet, saveSnapshot]);

  // ── AI Translation Handlers ────────────────────────────────────────────────

  const handleReplaceCell = useCallback((translatedText: string) => {
    if (!canEditSheet()) return;
    const cell = activeSheet.getCell(activeCell.row, activeCell.col);
    cell.formula = null;
    cell.value = translatedText;
    saveSnapshot();
    setIsModifiedIndicator(true);
    FileEngine.markModified();
    setVersion(v => v + 1);
  }, [activeSheet, activeCell, saveSnapshot, canEditSheet]);

  const handleInsertAdjacentCol = useCallback((translatedText: string) => {
    if (!canEditSheet()) return;
    const targetCol = activeCell.col + 1;
    const cell = activeSheet.getCell(activeCell.row, targetCol);
    cell.formula = null;
    cell.value = translatedText;
    saveSnapshot();
    setIsModifiedIndicator(true);
    FileEngine.markModified();
    setVersion(v => v + 1);
  }, [activeSheet, activeCell, saveSnapshot, canEditSheet]);

  const handleTranslateSheet = useCallback(async (sourceLang: string, targetLang: string, onProgress: (done: number, total: number) => void) => {
    if (!canEditSheet()) return { count: 0 };
    const cellsMap = activeSheet.getCellsMap();
    const textCells: { id: string; row: number; col: number; text: string }[] = [];

    for (const cell of cellsMap.values()) {
      if (cell.value && typeof cell.value === 'string' && cell.value.trim() !== '' && !cell.formula) {
        if (!/^\d+(\.\d+)?$/.test(cell.value.trim())) {
          textCells.push({
            id: `${cell.row},${cell.col}`,
            row: cell.row,
            col: cell.col,
            text: cell.value,
          });
        }
      }
    }

    if (textCells.length === 0) return { count: 0 };

    const results = await TranslateEngine.translateBatch(
      textCells.map(tc => ({ id: tc.id, text: tc.text })),
      { sourceLang, targetLang },
      onProgress
    );

    for (const tc of textCells) {
      const trans = results.get(tc.id);
      if (trans) {
        activeSheet.getCell(tc.row, tc.col).value = trans;
      }
    }

    saveSnapshot();
    setIsModifiedIndicator(true);
    FileEngine.markModified();
    setVersion(v => v + 1);

    return { count: textCells.length };
  }, [activeSheet, saveSnapshot, canEditSheet]);

  const mergeCellsAndCenter = useCallback(() => {
    if (!canEditSheet()) return;
    if (!selectionRange) return;
    const minR = Math.min(selectionRange.start.row, selectionRange.end.row);
    const maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
    const minC = Math.min(selectionRange.start.col, selectionRange.end.col);
    const maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
    const ac = activeCellRef.current;
    const isAlreadyMerged = (activeSheet.mergedCells || []).some(m =>
      minR >= m.start.row && maxR <= m.end.row && minC >= m.start.col && maxC <= m.end.col
    );
    if (isAlreadyMerged) {
      activeSheet.mergedCells = (activeSheet.mergedCells || []).filter(m => (m.end.row < minR || m.start.row > maxR || m.end.col < minC || m.start.col > maxC));
      saveSnapshot();
      setVersion(v => v + 1);
      return;
    }
    if (minR === maxR && minC === maxC) {
      const mAt = (activeSheet.mergedCells || []).find(m => ac.row >= m.start.row && ac.row <= m.end.row && ac.col >= m.start.col && ac.col <= m.end.col);
      if (mAt) {
        activeSheet.mergedCells = activeSheet.mergedCells.filter(m => m !== mAt);
        saveSnapshot();
        setVersion(v => v + 1);
      }
      return;
    }

    activeSheet.mergedCells = activeSheet.mergedCells.filter(m => (m.end.row < minR || m.start.row > maxR || m.end.col < minC || m.start.col > maxC));
    activeSheet.mergedCells.push({ start: { row: minR, col: minC }, end: { row: maxR, col: maxC } });
    const cell = activeSheet.getCell(minR, minC);
    cell.format = { ...cell.format, textAlign: 'center' };
    saveSnapshot();
    setVersion(v => v + 1);
  }, [activeSheet, selectionRange, saveSnapshot]);

  const mergeCellsAcross = useCallback(() => {
    if (!canEditSheet()) return;
    if (!selectionRange) return;
    const minR = Math.min(selectionRange.start.row, selectionRange.end.row);
    const maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
    const minC = Math.min(selectionRange.start.col, selectionRange.end.col);
    const maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
    if (minC === maxC) return;

    activeSheet.mergedCells = activeSheet.mergedCells.filter(m => (m.end.row < minR || m.start.row > maxR || m.end.col < minC || m.start.col > maxC));
    for (let r = minR; r <= maxR; r++) {
      activeSheet.mergedCells.push({ start: { row: r, col: minC }, end: { row: r, col: maxC } });
    }
    saveSnapshot();
    setVersion(v => v + 1);
  }, [activeSheet, selectionRange, saveSnapshot]);

  const mergeCellsOnly = useCallback(() => {
    if (!canEditSheet()) return;
    if (!selectionRange) return;
    const minR = Math.min(selectionRange.start.row, selectionRange.end.row);
    const maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
    const minC = Math.min(selectionRange.start.col, selectionRange.end.col);
    const maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
    const activeCell = activeCellRef.current;
    const isAlreadyMerged = (activeSheet.mergedCells || []).some(m =>
      minR >= m.start.row && maxR <= m.end.row && minC >= m.start.col && maxC <= m.end.col
    );
    if (isAlreadyMerged) {
      activeSheet.mergedCells = (activeSheet.mergedCells || []).filter(m => (m.end.row < minR || m.start.row > maxR || m.end.col < minC || m.start.col > maxC));
      saveSnapshot();
      setVersion(v => v + 1);
      return;
    }
    if (minR === maxR && minC === maxC) {
      const mAt = (activeSheet.mergedCells || []).find(m => activeCell.row >= m.start.row && activeCell.row <= m.end.row && activeCell.col >= m.start.col && activeCell.col <= m.end.col);
      if (mAt) {
        activeSheet.mergedCells = activeSheet.mergedCells.filter(m => m !== mAt);
        saveSnapshot();
        setVersion(v => v + 1);
      }
      return;
    }

    activeSheet.mergedCells = activeSheet.mergedCells.filter(m => (m.end.row < minR || m.start.row > maxR || m.end.col < minC || m.start.col > maxC));
    activeSheet.mergedCells.push({ start: { row: minR, col: minC }, end: { row: maxR, col: maxC } });
    saveSnapshot();
    setVersion(v => v + 1);
  }, [activeSheet, selectionRange, saveSnapshot]);

  const unmergeCells = useCallback(() => {
    if (!canEditSheet()) return;
    if (!selectionRange) return;
    const minR = Math.min(selectionRange.start.row, selectionRange.end.row);
    const maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
    const minC = Math.min(selectionRange.start.col, selectionRange.end.col);
    const maxC = Math.max(selectionRange.start.col, selectionRange.end.col);

    activeSheet.mergedCells = activeSheet.mergedCells.filter(m => {
      return (m.end.row < minR || m.start.row > maxR || m.end.col < minC || m.start.col > maxC);
    });
    saveSnapshot();
    setVersion(v => v + 1);
  }, [activeSheet, selectionRange, saveSnapshot]);


  const editingInitialValRef = useRef<string | null>(null);

  const shiftFormulaRelative = (formula: string, dR: number, dC: number): string => {
    if (!formula || !formula.startsWith('=') || (dR === 0 && dC === 0)) return formula;
    const colLettersToNum = (s: string) => {
      let n = 0;
      for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
      return n;
    };
    return formula.replace(/("[^"]*")|(?<![A-Z0-9_])((?:'(?:''|[^'])+'|[A-Za-z0-9_]+)!)?(\$?)([A-Z]+)(\$?)([0-9]+)(?![A-Z0-9_(!])/gi, (full, strLit, sheetPrefix, cPin, colStr, rPin, rowStr) => {
      if (strLit) return strLit;
      const baseCol = colLettersToNum(colStr.toUpperCase());
      const col = cPin ? baseCol : baseCol + dC;
      const row = rPin ? parseInt(rowStr, 10) : parseInt(rowStr, 10) + dR;
      if (col < 1 || row < 1) return '#REF!';
      return `${sheetPrefix || ''}${cPin}${getColName(col)}${rPin}${row}`;
    });
  };

  const shiftFormulaRefsForCellOp = (
    formula: string,
    op: 'insert-right' | 'insert-down' | 'delete-left' | 'delete-up',
    minR: number,
    maxR: number,
    minC: number,
    maxC: number,
    delta: number,
    currentSheetName: string
  ): string => {
    if (!formula || !formula.startsWith('=') || delta === 0) return formula;
    const colLettersToNum = (s: string) => {
      let n = 0;
      for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
      return n;
    };
    return formula.replace(/("[^"]*")|(?<![A-Z0-9_])((?:'(?:''|[^'])+'|[A-Za-z0-9_]+)!)?(\$?)([A-Z]+)(\$?)([0-9]+)(?![A-Z0-9_(!])/gi, (full, strLit, sheetPrefix, cPin, colStr, rPin, rowStr) => {
      if (strLit) return strLit;
      if (sheetPrefix) {
        const cleanSheet = sheetPrefix.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'");
        if (cleanSheet.toLowerCase() !== currentSheetName.toLowerCase()) return full;
      }
      let col = colLettersToNum(colStr.toUpperCase());
      let row = parseInt(rowStr, 10);
      if (op === 'insert-right') {
        if (row >= minR && row <= maxR && col >= minC) col += delta;
      } else if (op === 'insert-down') {
        if (col >= minC && col <= maxC && row >= minR) row += delta;
      } else if (op === 'delete-left') {
        if (row >= minR && row <= maxR) {
          if (col >= minC && col <= maxC) return '#REF!';
          if (col > maxC) col -= delta;
        }
      } else if (op === 'delete-up') {
        if (col >= minC && col <= maxC) {
          if (row >= minR && row <= maxR) return '#REF!';
          if (row > maxR) row -= delta;
        }
      }
      if (col < 1 || row < 1) return '#REF!';
      return `${sheetPrefix || ''}${cPin}${getColName(col)}${rPin}${row}`;
    });
  };

  const validateCellInput = useCallback((rawInput: string, cell: any): { valid: boolean; message?: string } => {
    const fmt = cell?.format as any;
    const rule = fmt?.validation as
      | {
          type: 'list' | 'number' | 'textLength';
          list?: string[];
          min?: number;
          max?: number;
          allowBlank?: boolean;
          errorTitle?: string;
          errorMessage?: string;
        }
      | undefined;
    const legacyList: string[] | undefined = Array.isArray(fmt?.validationList) ? fmt.validationList : undefined;
    const effRule = rule || (legacyList && legacyList.length > 0 ? { type: 'list' as const, list: legacyList, allowBlank: true } : undefined);
    if (!effRule) return { valid: true };
    const valStr = rawInput ?? '';
    if (valStr.startsWith('=')) return { valid: true };
    if (valStr.trim() === '') {
      if (effRule.allowBlank !== false) return { valid: true };
      const msg = effRule.errorMessage?.trim() || 'Ô này không được để trống.';
      return { valid: false, message: effRule.errorTitle ? `${effRule.errorTitle}: ${msg}` : msg };
    }
    if (effRule.type === 'list') {
      const opts = effRule.list || [];
      if (opts.length > 0 && !opts.some(o => o === valStr || o.trim() === valStr.trim())) {
        const msg = effRule.errorMessage?.trim() || `Giá trị không hợp lệ. Vui lòng chọn một trong: ${opts.join(', ')}`;
        return { valid: false, message: effRule.errorTitle ? `${effRule.errorTitle}: ${msg}` : msg };
      }
      return { valid: true };
    }
    if (effRule.type === 'number') {
      const cleaned = valStr.replace(/,/g, '').trim();
      const num = Number(cleaned);
      if (cleaned === '' || !Number.isFinite(num)) {
        const msg = effRule.errorMessage?.trim() || 'Giá trị phải là một số hợp lệ.';
        return { valid: false, message: effRule.errorTitle ? `${effRule.errorTitle}: ${msg}` : msg };
      }
      const hasMin = typeof effRule.min === 'number' && Number.isFinite(effRule.min);
      const hasMax = typeof effRule.max === 'number' && Number.isFinite(effRule.max);
      if ((hasMin && num < effRule.min!) || (hasMax && num > effRule.max!)) {
        const rangeTxt = hasMin && hasMax ? `từ ${effRule.min} đến ${effRule.max}` : hasMin ? `≥ ${effRule.min}` : `≤ ${effRule.max}`;
        const msg = effRule.errorMessage?.trim() || `Giá trị phải là số nằm trong khoảng ${rangeTxt}.`;
        return { valid: false, message: effRule.errorTitle ? `${effRule.errorTitle}: ${msg}` : msg };
      }
      return { valid: true };
    }
    if (effRule.type === 'textLength') {
      const len = valStr.length;
      const hasMin = typeof effRule.min === 'number' && Number.isFinite(effRule.min);
      const hasMax = typeof effRule.max === 'number' && Number.isFinite(effRule.max);
      if ((hasMin && len < effRule.min!) || (hasMax && len > effRule.max!)) {
        const rangeTxt = hasMin && hasMax ? `từ ${effRule.min} đến ${effRule.max} ký tự` : hasMin ? `≥ ${effRule.min} ký tự` : `≤ ${effRule.max} ký tự`;
        const msg = effRule.errorMessage?.trim() || `Độ dài văn bản phải ${rangeTxt} (hiện có ${len}).`;
        return { valid: false, message: effRule.errorTitle ? `${effRule.errorTitle}: ${msg}` : msg };
      }
      return { valid: true };
    }
    return { valid: true };
  }, []);

  const commitCellEdit = useCallback((row: number, col: number): boolean => {
    if (editingInitialValRef.current === null) return true;
    const cell = activeSheet.getCell(row, col);
    const currentRaw = getCellEditText(cell);
    const check = validateCellInput(currentRaw, cell);
    if (!check.valid) {
      const orig = editingInitialValRef.current;
      editingInitialValRef.current = null;
      calcEngine.setWorkbook(workbook);
      calcEngine.updateCell(activeSheet, row, col, orig);
      setFormulaBarText(orig);
      setVersion(v => v + 1);
      showToast(`⛔ ${check.message || 'Giá trị không hợp lệ theo Data Validation.'}`);
      return false;
    }
    editingInitialValRef.current = null;
    saveSnapshot();
    return true;
  }, [activeSheet, calcEngine, saveSnapshot, showToast, validateCellInput, workbook]);

  const parseA1RefSimple = (ref: string) => {
    const m = ref.replace(/\$/g, '').trim().match(/^([A-Za-z]+)(\d+)$/);
    if (!m) return null;
    let col = 0;
    const up = m[1].toUpperCase();
    for (let i = 0; i < up.length; i++) col = col * 26 + (up.charCodeAt(i) - 64);
    return { col, row: parseInt(m[2], 10) };
  };

  const renderPivotTable = useCallback((targetSheet: any, def: PivotTableDefinition): boolean => {
    const wb = workbookRef.current;
    const srcSheet = wb.sheets.find(s => s.id === def.sourceSheet || s.name === def.sourceSheet);
    if (!srcSheet) {
      showToast(`Không tìm thấy sheet nguồn "${def.sourceSheet}" của PivotTable.`);
      return false;
    }
    const parts = def.sourceRange.replace(/.*!/, '').split(':');
    const sRef = parseA1RefSimple(parts[0] || '');
    const eRef = parseA1RefSimple(parts[1] || parts[0] || '');
    if (!sRef || !eRef) {
      showToast(`Vùng nguồn "${def.sourceRange}" không hợp lệ.`);
      return false;
    }
    const sr = Math.min(sRef.row, eRef.row), er = Math.max(sRef.row, eRef.row);
    const sc = Math.min(sRef.col, eRef.col), ec = Math.max(sRef.col, eRef.col);
    const rowCol = Math.min(ec, sc + Math.max(0, def.rowField));
    const valCol = Math.min(ec, sc + Math.max(0, def.valueField));
    const hasColField = typeof def.colField === 'number' && def.colField >= 0;
    const colFieldCol = hasColField ? Math.min(ec, sc + def.colField!) : -1;

    // Clear previous rendered region cleanly before recalculating
    const prevRows = Math.max(0, def.lastRowCount || 0);
    const prevCols = Math.max(0, def.lastColCount || 0);
    for (let rr = def.targetRow; rr < def.targetRow + prevRows; rr++) {
      for (let cc = def.targetCol; cc < def.targetCol + prevCols; cc++) {
        const old = targetSheet.getCell(rr, cc);
        old.value = '';
        old.formula = null;
        old.format = {};
      }
    }

    const rowHeader = String(srcSheet.getCell(sr, rowCol).value ?? getColName(rowCol));
    const valHeader = String(srcSheet.getCell(sr, valCol).value ?? getColName(valCol));
    const aggLabel = def.agg === 'sum' ? 'Sum' : def.agg === 'avg' ? 'Average' : 'Count';
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const evalAgg = (entry: { sum: number; count: number; sumCount: number }) =>
      def.agg === 'sum' ? round2(entry.sum) : def.agg === 'count' ? entry.count : (entry.sumCount ? round2(entry.sum / entry.sumCount) : 0);

    const normalizeKey = (rawKey: any): string => {
      if (rawKey === null || rawKey === undefined) return '(Trống)';
      const s = String(rawKey).trim();
      return s === '' ? '(Trống)' : s;
    };

    let outRows = 0;
    let outCols = 0;

    const parsePivotNumber = (rawV: any): number | null => {
      if (typeof rawV === 'number') return Number.isFinite(rawV) ? rawV : null;
      if (rawV === null || rawV === undefined) return null;
      const trimmed = String(rawV).trim();
      if (!trimmed) return null;
      // Accept plain numbers or valid comma-grouped thousands (e.g. "1,250,000" or "1,250.5")
      const normalized = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)
        ? trimmed.replace(/,/g, '')
        : trimmed;
      const numV = Number(normalized);
      return Number.isFinite(numV) ? numV : null;
    };

    if (!hasColField) {
      const groups = new Map<string, { sum: number; count: number; sumCount: number }>();
      for (let r = sr + 1; r <= er; r++) {
        const key = normalizeKey(srcSheet.getCell(r, rowCol).value);
        const numV = parsePivotNumber(srcSheet.getCell(r, valCol).value);
        const entry = groups.get(key) || { sum: 0, count: 0, sumCount: 0 };
        entry.count += 1;
        if (numV !== null) {
          entry.sum += numV;
          entry.sumCount += 1;
        }
        groups.set(key, entry);
      }
      const h1 = targetSheet.getCell(def.targetRow, def.targetCol);
      h1.value = rowHeader; h1.formula = null; h1.format = { ...(h1.format || {}), fontWeight: 'bold', backgroundColor: '#dbeafe' };
      const h2 = targetSheet.getCell(def.targetRow, def.targetCol + 1);
      h2.value = `${aggLabel} of ${valHeader}`; h2.formula = null; h2.format = { ...(h2.format || {}), fontWeight: 'bold', backgroundColor: '#dbeafe' };

      let outR = def.targetRow + 1;
      let grandSum = 0, grandCount = 0, grandSumCount = 0;
      for (const [k, aggVal] of groups.entries()) {
        const cKey = targetSheet.getCell(outR, def.targetCol);
        cKey.value = k; cKey.formula = null;
        const cVal = targetSheet.getCell(outR, def.targetCol + 1);
        cVal.value = evalAgg(aggVal); cVal.formula = null;
        grandSum += aggVal.sum;
        grandCount += aggVal.count;
        grandSumCount += aggVal.sumCount;
        outR++;
      }
      const t1 = targetSheet.getCell(outR, def.targetCol);
      t1.value = 'Tổng cộng'; t1.formula = null; t1.format = { ...(t1.format || {}), fontWeight: 'bold', backgroundColor: '#f1f5f9' };
      const t2 = targetSheet.getCell(outR, def.targetCol + 1);
      t2.value = evalAgg({ sum: grandSum, count: grandCount, sumCount: grandSumCount }); t2.formula = null; t2.format = { ...(t2.format || {}), fontWeight: 'bold', backgroundColor: '#f1f5f9' };
      outRows = outR - def.targetRow + 1;
      outCols = 2;
    } else {
      const colKeysSet = new Set<string>();
      const matrix = new Map<string, Map<string, { sum: number; count: number; sumCount: number }>>();
      for (let r = sr + 1; r <= er; r++) {
        const rKey = normalizeKey(srcSheet.getCell(r, rowCol).value);
        const cKey = normalizeKey(srcSheet.getCell(r, colFieldCol).value);
        const numV = parsePivotNumber(srcSheet.getCell(r, valCol).value);
        colKeysSet.add(cKey);
        if (!matrix.has(rKey)) matrix.set(rKey, new Map());
        const rMap = matrix.get(rKey)!;
        const entry = rMap.get(cKey) || { sum: 0, count: 0, sumCount: 0 };
        entry.count += 1;
        if (numV !== null) {
          entry.sum += numV;
          entry.sumCount += 1;
        }
        rMap.set(cKey, entry);
      }
      const colKeys = Array.from(colKeysSet);
      const colTotals = new Map<string, { sum: number; count: number; sumCount: number }>();
      const h0 = targetSheet.getCell(def.targetRow, def.targetCol);
      h0.value = `${rowHeader} (${aggLabel} ${valHeader})`; h0.formula = null; h0.format = { fontWeight: 'bold', backgroundColor: '#dbeafe' };
      colKeys.forEach((ck, ci) => {
        const hc = targetSheet.getCell(def.targetRow, def.targetCol + 1 + ci);
        hc.value = ck; hc.formula = null; hc.format = { fontWeight: 'bold', backgroundColor: '#dbeafe' };
      });
      const hTot = targetSheet.getCell(def.targetRow, def.targetCol + 1 + colKeys.length);
      hTot.value = 'Tổng cộng'; hTot.formula = null; hTot.format = { fontWeight: 'bold', backgroundColor: '#bfdbfe' };

      let outR = def.targetRow + 1;
      let grandSum = 0, grandCount = 0, grandSumCount = 0;
      for (const [rk, rMap] of matrix.entries()) {
        const cRowLbl = targetSheet.getCell(outR, def.targetCol);
        cRowLbl.value = rk; cRowLbl.formula = null;
        let rowSum = 0, rowCount = 0, rowSumCount = 0;
        colKeys.forEach((ck, ci) => {
          const entry = rMap.get(ck) || { sum: 0, count: 0, sumCount: 0 };
          const cellOut = targetSheet.getCell(outR, def.targetCol + 1 + ci);
          cellOut.value = entry.count ? evalAgg(entry) : 0; cellOut.formula = null;
          rowSum += entry.sum; rowCount += entry.count; rowSumCount += entry.sumCount;
          const ct = colTotals.get(ck) || { sum: 0, count: 0, sumCount: 0 };
          ct.sum += entry.sum; ct.count += entry.count; ct.sumCount += entry.sumCount;
          colTotals.set(ck, ct);
        });
        const cRowTot = targetSheet.getCell(outR, def.targetCol + 1 + colKeys.length);
        cRowTot.value = evalAgg({ sum: rowSum, count: rowCount, sumCount: rowSumCount }); cRowTot.formula = null; cRowTot.format = { fontWeight: 'bold', backgroundColor: '#f8fafc' };
        grandSum += rowSum; grandCount += rowCount; grandSumCount += rowSumCount;
        outR++;
      }
      const f0 = targetSheet.getCell(outR, def.targetCol);
      f0.value = 'Tổng cộng'; f0.formula = null; f0.format = { fontWeight: 'bold', backgroundColor: '#f1f5f9' };
      colKeys.forEach((ck, ci) => {
        const fc = targetSheet.getCell(outR, def.targetCol + 1 + ci);
        fc.value = evalAgg(colTotals.get(ck) || { sum: 0, count: 0, sumCount: 0 }); fc.formula = null; fc.format = { fontWeight: 'bold', backgroundColor: '#f1f5f9' };
      });
      const fTot = targetSheet.getCell(outR, def.targetCol + 1 + colKeys.length);
      fTot.value = evalAgg({ sum: grandSum, count: grandCount, sumCount: grandSumCount }); fTot.formula = null; fTot.format = { fontWeight: 'bold', backgroundColor: '#e2e8f0' };
      outRows = outR - def.targetRow + 1;
      outCols = colKeys.length + 2;
    }

    def.lastRowCount = outRows;
    def.lastColCount = outCols;
    def.updatedAt = new Date().toISOString();
    return true;
  }, [showToast]);

  const refreshActiveSheetPivots = useCallback(() => {
    if (!canEditSheet()) return;
    const pivots: PivotTableDefinition[] = activeSheet.pivotTables || [];
    if (pivots.length === 0) {
      showToast('Trang tính này chưa có PivotTable để làm mới.');
      return;
    }
    let okCount = 0;
    for (const def of pivots) {
      if (renderPivotTable(activeSheet, def)) okCount++;
    }
    calcEngine.setWorkbook(workbookRef.current);
    calcEngine.rebuildAndRecalculate(activeSheet);
    saveSnapshot();
    setIsModifiedIndicator(true);
    FileEngine.markModified();
    setVersion(v => v + 1);
    showToast(`Đã làm mới ${okCount}/${pivots.length} PivotTable từ dữ liệu nguồn mới nhất.`);
  }, [activeSheet, calcEngine, canEditSheet, renderPivotTable, saveSnapshot, showToast]);

  const updateCell = (row: number, col: number, rawInput: string, commitSnapshot: boolean = true) => {
    if (!canEditSheet()) return;
    if (commitSnapshot) {
      const targetCell = activeSheet.getCell(row, col);
      const check = validateCellInput(rawInput, targetCell);
      if (!check.valid) {
        showToast(`⛔ ${check.message || 'Giá trị không hợp lệ theo Data Validation.'}`);
        return;
      }
    }
    calcEngine.setWorkbook(workbook);
    calcEngine.updateCell(activeSheet, row, col, rawInput);
    if (commitSnapshot) {
      saveSnapshot();
    }
    setVersion(v => v + 1); // Trigger re-render of grid
  };

  const handleFormulaBarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEditSheet()) return;
    const text = e.target.value;
    if (editingInitialValRef.current === null) {
      const c = activeSheet.getCell(activeCell.row, activeCell.col);
      editingInitialValRef.current = c.formula || (c.value !== null && c.value !== undefined ? String(c.value) : '');
    }
    setFormulaBarText(text);
    updateCell(activeCell.row, activeCell.col, text, false);
    if (text.startsWith('=')) {
        setDismissTooltip(false);
    }
  };

  const getCellRefCoords = (ref: string) => {
    const match = ref.match(/^([A-Z]+)(\d+)$/i);
    if (!match) return null;
    const colStr = match[1].toUpperCase();
    const row = parseInt(match[2], 10);
    let col = 0;
    for (let i = 0; i < colStr.length; i++) {
      col = col * 26 + (colStr.charCodeAt(i) - 64);
    }
    return { row, col };
  };

  const formulaRanges = useMemo(() => {
    if (typeof formulaBarText !== 'string' || !formulaBarText.startsWith('=')) return [];
    // Match something like A1 or A1:B2, only looking for valid references.
    const regex = /\b([A-Z]+[0-9]+)(?::([A-Z]+[0-9]+))?\b/g;
    const matches = Array.from(formulaBarText.matchAll(regex));
    const colors = ['#3b82f6', '#ef4444', '#a855f7', '#eab308', '#22c55e', '#f97316'];
    
    return matches.map((match, i) => {
      const startRef = match[1];
      const endRef = match[2] || startRef;
      const start = getCellRefCoords(startRef);
      const end = getCellRefCoords(endRef);
      if (!start || !end) return null;
      return {
        minR: Math.min(start.row, end.row),
        maxR: Math.max(start.row, end.row),
        minC: Math.min(start.col, end.col),
        maxC: Math.max(start.col, end.col),
        color: colors[i % colors.length]
      };
    }).filter(Boolean) as {minR: number, maxR: number, minC: number, maxC: number, color: string}[];
  }, [formulaBarText]);

  const applyFormatToSelection = (updater: (cell: any) => void) => {
    if (selectionRange) {
      const minR = Math.min(selectionRange.start.row, selectionRange.end.row);
      const maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
      const minC = Math.min(selectionRange.start.col, selectionRange.end.col);
      const maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          updater(activeSheet.getCell(r, c));
        }
      }
    } else {
      updater(activeSheet.getCell(activeCell.row, activeCell.col));
    }
  };

  const toggleFormat = (key: string, value: any) => {
    if (!canEditSheet()) return;
    applyFormatToSelection(cell => {
      if (!cell.format) cell.format = {};
      if (cell.format[key] === value) {
        delete cell.format[key];
      } else {
        cell.format[key] = value;
      }
    });
    
    // Sync UI fontState for the active cell
    const ac = activeCellRef.current;
    const cell = activeSheetRef.current.getCell(ac.row, ac.col);
    setFontState(prev => ({
      ...prev,
      bold: cell.format?.fontWeight === 'bold',
      italic: cell.format?.fontStyle === 'italic',
      underline: (cell.format?.textDecoration || '').includes('underline'),
      strikethrough: (cell.format?.textDecoration || '').includes('line-through'),
      fontFamily: cell.format?.fontFamily || prev.fontFamily,
      fontSize: cell.format?.fontSize || prev.fontSize,
      fontColor: cell.format?.color || prev.fontColor,
      bgColor: cell.format?.backgroundColor || prev.bgColor,
    }));

    saveSnapshot();
    setVersion(v => v + 1);
  };

  const applyFormat = (key: string, value: any) => {
    if (key === 'drawMode') {
      setDrawMode(value);
      return;
    }
    if (key === 'penColor') {
      setPenColor(value);
      return;
    }
    if (key === 'penStyle') {
      setPenStyle(value);
      return;
    }
    if (!canEditSheet()) return;

    if (key === 'borders') {
      let minR = 1, maxR = 1, minC = 1, maxC = 1;
      if (selectionRange) {
        minR = Math.min(selectionRange.start.row, selectionRange.end.row);
        maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
        minC = Math.min(selectionRange.start.col, selectionRange.end.col);
        maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
      } else {
        minR = maxR = activeCell.row;
        minC = maxC = activeCell.col;
      }

      const getBorderStyle = (overrideStyle?: string) => {
        const style = overrideStyle || penStyle;
        const color = penColor || '#000000';
        if (style === 'thick') return `2px solid ${color}`;
        if (style === 'double') return `3px double ${color}`;
        if (style === 'dashed') return `1.5px dashed ${color}`;
        if (style === 'dotted') return `1.5px dotted ${color}`;
        if (style === 'medium') return `2px solid ${color}`;
        return `1px solid ${color}`; // thin or solid
      };
      const defStyle = getBorderStyle();
      const thickStyle = getBorderStyle('thick');
      const doubleStyle = getBorderStyle('double');

      const setAdj = (r: number, c: number, edge: 'top' | 'bottom' | 'left' | 'right', val?: string) => {
        if (r < 1 || c < 1) return;
        const adj = activeSheet.getCell(r, c);
        if (!adj.format) adj.format = {};
        if (val === undefined) {
          if (adj.format.borders) {
            delete adj.format.borders[edge];
            if (Object.keys(adj.format.borders).length === 0) delete adj.format.borders;
          }
        } else {
          if (!adj.format.borders) adj.format.borders = {};
          adj.format.borders[edge] = val;
        }
      };

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const cell = activeSheet.getCell(r, c);
          if (!cell.format) cell.format = {};

          if (value === undefined) {
            delete cell.format.borders;
            setAdj(r - 1, c, 'bottom', undefined);
            setAdj(r + 1, c, 'top', undefined);
            setAdj(r, c - 1, 'right', undefined);
            setAdj(r, c + 1, 'left', undefined);
          } else {
            let newBorders = { ...(cell.format.borders || {}) };

            if (value.all) {
              newBorders.top = defStyle; newBorders.bottom = defStyle; newBorders.left = defStyle; newBorders.right = defStyle;
              setAdj(r - 1, c, 'bottom', defStyle);
              setAdj(r + 1, c, 'top', defStyle);
              setAdj(r, c - 1, 'right', defStyle);
              setAdj(r, c + 1, 'left', defStyle);
            } else if (value.outside) {
              if (r === minR) { newBorders.top = value.thick ? thickStyle : defStyle; setAdj(r - 1, c, 'bottom', newBorders.top); }
              if (r === maxR) { newBorders.bottom = value.thick ? thickStyle : defStyle; setAdj(r + 1, c, 'top', newBorders.bottom); }
              if (c === minC) { newBorders.left = value.thick ? thickStyle : defStyle; setAdj(r, c - 1, 'right', newBorders.left); }
              if (c === maxC) { newBorders.right = value.thick ? thickStyle : defStyle; setAdj(r, c + 1, 'left', newBorders.right); }
            } else {
              if ('top' in value && r === minR) { newBorders.top = value.top ? defStyle : undefined; setAdj(r - 1, c, 'bottom', newBorders.top); }
              if ('left' in value && c === minC) { newBorders.left = value.left ? defStyle : undefined; setAdj(r, c - 1, 'right', newBorders.left); }
              if ('right' in value && c === maxC) { newBorders.right = value.right ? defStyle : undefined; setAdj(r, c + 1, 'left', newBorders.right); }
              if ('bottom' in value && r === maxR) {
                if (value.doubleBottom) newBorders.bottom = doubleStyle;
                else if (value.thickBottom) newBorders.bottom = thickStyle;
                else newBorders.bottom = value.bottom ? defStyle : undefined;
                setAdj(r + 1, c, 'top', newBorders.bottom);
              }
            }
            cell.format.borders = newBorders;
          }
        }
      }
    } else {
      applyFormatToSelection(cell => {
        cell.format[key] = value;
      });
    }
    
    // Sync UI fontState for the active cell
    const ac = activeCellRef.current;
    const cell = activeSheetRef.current.getCell(ac.row, ac.col);
    setFontState(prev => ({
      ...prev,
      bold: cell.format?.fontWeight === 'bold',
      italic: cell.format?.fontStyle === 'italic',
      underline: (cell.format?.textDecoration || '').includes('underline'),
      strikethrough: (cell.format?.textDecoration || '').includes('line-through'),
      fontFamily: cell.format?.fontFamily || prev.fontFamily,
      fontSize: cell.format?.fontSize || prev.fontSize,
      fontColor: cell.format?.color || prev.fontColor,
      bgColor: cell.format?.backgroundColor || prev.bgColor,
    }));

    saveSnapshot();
    setVersion(v => v + 1);
  };

  const applyFormatRef = useRef(applyFormat);
  applyFormatRef.current = applyFormat;
  const toggleFormatRef = useRef(toggleFormat);
  toggleFormatRef.current = toggleFormat;

  const prevIsSelecting = useRef(isSelecting);
  useEffect(() => {
    if (prevIsSelecting.current === true && isSelecting === false) {
      if (drawMode && selectionRange) {
        const apply = applyFormatRef.current;
        if (drawMode === 'erase') apply('borders', undefined);
        else if (drawMode === 'draw') apply('borders', { outside: true, top: true, bottom: true, left: true, right: true });
        else if (drawMode === 'drawGrid') apply('borders', { all: true, top: true, bottom: true, left: true, right: true });
      }
    }
    prevIsSelecting.current = isSelecting;
  }, [isSelecting, drawMode, selectionRange]);

  const ribbonTabs = [
    { id: 'file', label: 'Tệp', content: null },
    { id: 'home', label: 'Trang chủ', content: null },
    { id: 'insert', label: 'Chèn', content: null },
    { id: 'page_layout', label: 'Bố cục', content: null },
    { id: 'formulas', label: 'Công thức', content: null },
    { id: 'data', label: 'Dữ liệu', content: null },
    { id: 'review', label: 'Xem lại', content: null },
    { id: 'view', label: 'Xem', content: null },
    { id: 'ai', label: '✨ AI', content: null },
  ];

  // Helper to get active cell formats for ribbon
  const currentFormat = activeSheet.getCell(activeCell.row, activeCell.col).format || {};

  // Sync fontState from active cell on click
  const handleCellClickWithFont = (row: number, col: number, isMouseAction = false) => {
    if (!commitCellEdit(activeCellRef.current.row, activeCellRef.current.col)) return;
    setIsEditing(false);
    setContextMenuPos(null);
    
    if (formatPainter) {
      if (canEditSheet()) {
        const cellToUpdate = activeSheet.getCell(row, col);
        cellToUpdate.format = { ...cellToUpdate.format, ...formatPainter };
        saveSnapshot();
        setVersion(v => v + 1);
      }
      setFormatPainter(null);
    }

    if (isMouseAction) {
      setIsSelecting(true);
    }
    setSelectionRange({ start: { row, col }, end: { row, col } });
    setActiveCell({ row, col });
    setTimeout(() => {
      const el = document.getElementById(`cell-input-${row}-${col}`);
      if (el) el.focus();
    }, 0);

    const cell = activeSheet.getCell(row, col);
    setFormulaBarText(getCellEditText(cell));
    setFontState(prev => ({
      ...prev,
      bold: cell.format?.fontWeight === 'bold',
      italic: cell.format?.fontStyle === 'italic',
      underline: (cell.format?.textDecoration || '').includes('underline'),
      strikethrough: (cell.format?.textDecoration || '').includes('line-through'),
      fontFamily: cell.format?.fontFamily || prev.fontFamily,
      fontSize: cell.format?.fontSize || prev.fontSize,
      fontColor: cell.format?.color || '#000000',
      bgColor: cell.format?.backgroundColor || '#FFFF00',
    }));
  };

  const handleCellNavigation = (dR: number, dC: number, shiftKey: boolean, ctrlKey: boolean) => {
    if (!commitCellEdit(activeCellRef.current.row, activeCellRef.current.col)) return;
    setIsEditing(false);
    setContextMenuPos(null);
    
    const currentRef = shiftKey && selectionRange ? selectionRange.end : activeCell;
    let r = currentRef.row;
    let c = currentRef.col;

    if (!shiftKey && !ctrlKey) {
      const curMerged = (activeSheet.mergedCells || []).find(
        m => activeCell.row >= m.start.row && activeCell.row <= m.end.row && activeCell.col >= m.start.col && activeCell.col <= m.end.col
      );
      if (curMerged) {
        if (dR > 0) r = curMerged.end.row;
        else if (dR < 0) r = curMerged.start.row;
        if (dC > 0) c = curMerged.end.col;
        else if (dC < 0) c = curMerged.start.col;
      }
    }

    if (ctrlKey) {
      if (dR < 0) r = 1;
      else if (dR > 0) r = rowCount;
      if (dC < 0) c = 1;
      else if (dC > 0) c = colCount;
    } else {
      r = Math.max(1, Math.min(rowCount, r + dR));
      c = Math.max(1, Math.min(colCount, c + dC));
      if (!shiftKey) {
        const destMerged = (activeSheet.mergedCells || []).find(
          m => r >= m.start.row && r <= m.end.row && c >= m.start.col && c <= m.end.col
        );
        if (destMerged) {
          r = destMerged.start.row;
          c = destMerged.start.col;
        }
      }
    }

    if (shiftKey) {
      setSelectionRange(prev => prev ? { ...prev, end: { row: r, col: c } } : { start: activeCell, end: { row: r, col: c } });
    } else {
      handleCellClickWithFont(r, c);
    }
  };

  const handleCellMouseEnter = (row: number, col: number) => {
    if (isSelecting) {
      setSelectionRange(prev => prev ? { ...prev, end: { row, col } } : null);
    }
  };

  const isCellSelected = (r: number, c: number) => {
    if (!selectionRange) return false;
    const minR = Math.min(selectionRange.start.row, selectionRange.end.row);
    const maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
    const minC = Math.min(selectionRange.start.col, selectionRange.end.col);
    const maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
    return r >= minR && r <= maxR && c >= minC && c <= maxC;
  };

  const handleFontChange = (change: Partial<typeof fontState>) => {
    if (!canEditSheet()) return;
    const newState = { ...fontState, ...change };
    setFontState(newState);

    applyFormatToSelection(cell => {
      if (change.bold !== undefined) {
        cell.format = { ...cell.format, fontWeight: newState.bold ? 'bold' : 'normal' };
      }
      if (change.italic !== undefined) {
        cell.format = { ...cell.format, fontStyle: newState.italic ? 'italic' : 'normal' };
      }
      if (change.underline !== undefined) {
        cell.format = { ...cell.format, textDecoration: newState.underline ? 'underline' : 'none' };
      }
      if (change.strikethrough !== undefined) {
        const existing = cell.format?.textDecoration || '';
        cell.format = { ...cell.format, textDecoration: newState.strikethrough ? 'line-through' : existing.replace('line-through', '').trim() };
      }
      if (change.fontFamily !== undefined) {
        cell.format = { ...cell.format, fontFamily: change.fontFamily };
      }
      if (change.fontSize !== undefined) {
        cell.format = { ...cell.format, fontSize: change.fontSize };
      }
      if (change.fontColor !== undefined) {
        cell.format = { ...cell.format, color: change.fontColor };
      }
      if (change.bgColor !== undefined) {
        cell.format = { ...cell.format, backgroundColor: change.bgColor };
      }
    });

    saveSnapshot();
    setVersion(v => v + 1);
  };

  useEffect(() => {
    CommandDispatcher.registerRegistry([
      { id: 'EXCEL.UNDO', name: 'Undo', handler: undo },
      { id: 'EXCEL.REDO', name: 'Redo', handler: redo },
      { id: 'EXCEL.CELL.MERGE_CENTER', name: 'Merge & Center', handler: mergeCellsAndCenter },
      { id: 'EXCEL.CELL.MERGE_ACROSS', name: 'Merge Across', handler: mergeCellsAcross },
      { id: 'EXCEL.CELL.MERGE_CELLS', name: 'Merge Cells', handler: mergeCellsOnly },
      { id: 'EXCEL.CELL.UNMERGE', name: 'Unmerge', handler: unmergeCells },
      { id: 'EXCEL.CELL.TOGGLE_WRAP', name: 'Wrap Text', handler: () => toggleFormat('whiteSpace', currentFormat?.whiteSpace === 'normal' ? 'nowrap' : 'normal') },
      { id: 'EXCEL.VIEW.HIDE_FORMULA_BAR', name: 'Hide Formula Bar', handler: () => setFormulaBarVisible(false) },
      { id: 'EXCEL.AI.TRANSLATE', name: 'AI Translate', handler: () => setIsTranslateOpen(prev => !prev) },

      // ── Edit & Select ─────────────────────────────────────────
      {
        id: 'EXCEL.SELECT.ALL', name: 'Select All', handler: () => {
          setSelectionRange({ start: { row: 1, col: 1 }, end: { row: rowCount, col: colCount } });
        }
      },
      {
        id: 'EXCEL.EDIT.COPY', name: 'Copy', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const range = sr || { start: ac, end: ac };
          setClipboardState({ type: 'copy', range });

          const minR = Math.min(range.start.row, range.end.row);
          const maxR = Math.max(range.start.row, range.end.row);
          const minC = Math.min(range.start.col, range.end.col);
          const maxC = Math.max(range.start.col, range.end.col);
          let text = '';
          const sheet = activeSheetRef.current;
          for (let r = minR; r <= maxR; r++) {
            let rowText = [];
            for (let c = minC; c <= maxC; c++) {
               const cell = sheet.getCell(r, c);
               rowText.push(cell.value || '');
            }
            text += rowText.join('\t') + '\n';
          }
          navigator.clipboard.writeText(text.replace(/\n$/, '')).catch(() => {});
        }
      },
      {
        id: 'EXCEL.EDIT.CUT', name: 'Cut', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const range = sr || { start: ac, end: ac };
          setClipboardState({ type: 'cut', range });

          const minR = Math.min(range.start.row, range.end.row);
          const maxR = Math.max(range.start.row, range.end.row);
          const minC = Math.min(range.start.col, range.end.col);
          const maxC = Math.max(range.start.col, range.end.col);
          let text = '';
          const sheet = activeSheetRef.current;
          for (let r = minR; r <= maxR; r++) {
            let rowText = [];
            for (let c = minC; c <= maxC; c++) {
               const cell = sheet.getCell(r, c);
               rowText.push(cell.value || '');
            }
            text += rowText.join('\t') + '\n';
          }
          navigator.clipboard.writeText(text.replace(/\n$/, '')).catch(() => {});
        }
      },
      {
        id: 'EXCEL.EDIT.PASTE', name: 'Paste', handler: async () => {
          if (!canEditSheetRef.current()) return;
          const cb = clipboardStateRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const sr = selectionRangeRef.current;
          
          console.log("PASTE HANDLER RUNNING! cb:", cb, "ac:", ac, "sr:", sr);
          
          if (!cb) {
            try {
              const pasteText = await navigator.clipboard.readText();
              if (pasteText) {
                calcEngine.setWorkbook(workbook);
                const rows = pasteText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
                for (let rOff = 0; rOff < rows.length; rOff++) {
                  const cols = rows[rOff].split('\t');
                  for (let cOff = 0; cOff < cols.length; cOff++) {
                    calcEngine.updateCell(sheet, ac.row + rOff, ac.col + cOff, cols[cOff]);
                  }
                }
                setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
                setVersion(v => v + 1);
                saveSnapshot();
              }
            } catch (e) {}
            return;
          }
          
          const targetMinR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const targetMinC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const cbMinR = Math.min(cb.range.start.row, cb.range.end.row);
          const cbMaxR = Math.max(cb.range.start.row, cb.range.end.row);
          const cbMinC = Math.min(cb.range.start.col, cb.range.end.col);
          const cbMaxC = Math.max(cb.range.start.col, cb.range.end.col);
          
          let changed = false;
          
          // Buffer source cells first to avoid overlapping mutation bugs
          const sourceData: { value: string, format?: any }[][] = [];
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            sourceData[r] = [];
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const srcCell = sheet.getCell(cbMinR + r, cbMinC + c);
              sourceData[r][c] = {
                value: getCellEditText(srcCell),
                format: srcCell.format ? { ...srcCell.format } : undefined
              };
            }
          }
          console.log("Buffered sourceData:", sourceData);

          // Clear cut range if needed
          if (cb.type === 'cut') {
            for (let r = 0; r <= cbMaxR - cbMinR; r++) {
              for (let c = 0; c <= cbMaxC - cbMinC; c++) {
                calcEngine.updateCell(sheet, cbMinR + r, cbMinC + c, '');
                const oldCell = sheet.getCell(cbMinR + r, cbMinC + c);
                if (oldCell.format) oldCell.format = {};
              }
            }
          }

          try {
            calcEngine.setWorkbook(workbook);
            const deltaR = targetMinR - cbMinR;
            const deltaC = targetMinC - cbMinC;
            for (let r = 0; r <= cbMaxR - cbMinR; r++) {
              for (let c = 0; c <= cbMaxC - cbMinC; c++) {
                const destR = targetMinR + r;
                const destC = targetMinC + c;
                const src = sourceData[r][c];
                const rawVal = String(src.value ?? '');
                const pasteVal = cb.type === 'cut'
                  ? rawVal
                  : (rawVal.startsWith('=') ? shiftFormulaRelative(rawVal, deltaR, deltaC) : rawVal);
                calcEngine.updateCell(sheet, destR, destC, pasteVal);
                const targetCell = sheet.getCell(destR, destC);
                if (src.format) targetCell.format = { ...src.format };
                changed = true;
              }
            }
          } catch (err) {
            console.log("Paste failed with error:", err.message, err.stack);
          }
          console.log("Paste completed! changed:", changed);

          if (cb.type === 'cut') {
            setClipboardState(null);
          }
          if (changed) {
            setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
            setVersion(v => v + 1);
            saveSnapshot();
          }
        }
      },
      {
        id: 'EXCEL.EDIT.PASTE_VALUES', name: 'Paste Values', handler: async () => {
          if (!canEditSheetRef.current()) return;
          const cb = clipboardStateRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const sr = selectionRangeRef.current;
          
          if (!cb) {
            try {
              const pasteText = await navigator.clipboard.readText();
              if (pasteText) {
                calcEngine.setWorkbook(workbookRef.current);
                const rows = pasteText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
                let needsRebuild = false;
                for (let rOff = 0; rOff < rows.length; rOff++) {
                  const cols = rows[rOff].split('\t');
                  for (let cOff = 0; cOff < cols.length; cOff++) {
                    if (setPlainCellValue(sheet, ac.row + rOff, ac.col + cOff, cols[cOff])) {
                      needsRebuild = true;
                    }
                  }
                }
                if (needsRebuild) engineRef.current.rebuildAndRecalculate(sheet);
                setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
                setVersion(v => v + 1);
                saveSnapshot();
              }
            } catch (e) {}
            return;
          }
          
          const targetMinR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const targetMinC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const cbMinR = Math.min(cb.range.start.row, cb.range.end.row);
          const cbMaxR = Math.max(cb.range.start.row, cb.range.end.row);
          const cbMinC = Math.min(cb.range.start.col, cb.range.end.col);
          const cbMaxC = Math.max(cb.range.start.col, cb.range.end.col);
          
          let changed = false;
          let needsRebuild = false;
          
          const sourceData: { value: any }[][] = [];
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            sourceData[r] = [];
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const srcCell = sheet.getCell(cbMinR + r, cbMinC + c);
              sourceData[r][c] = {
                value: srcCell.value ?? '' // Only copy value, not formula
              };
            }
          }

          if (cb.type === 'cut') {
            for (let r = 0; r <= cbMaxR - cbMinR; r++) {
              for (let c = 0; c <= cbMaxC - cbMinC; c++) {
                calcEngine.updateCell(sheet, cbMinR + r, cbMinC + c, '');
                const oldCell = sheet.getCell(cbMinR + r, cbMinC + c);
                if (oldCell.format) oldCell.format = {};
              }
            }
          }

          try {
            calcEngine.setWorkbook(workbookRef.current);
            for (let r = 0; r <= cbMaxR - cbMinR; r++) {
              for (let c = 0; c <= cbMaxC - cbMinC; c++) {
                const destR = targetMinR + r;
                const destC = targetMinC + c;
                const src = sourceData[r][c];
                // Paste literal value without prepending apostrophe or evaluating formulas
                if (setPlainCellValue(sheet, destR, destC, src.value)) {
                  needsRebuild = true;
                }
                // Do NOT copy formats
                changed = true;
              }
            }
            if (needsRebuild) {
              engineRef.current.rebuildAndRecalculate(sheet);
            }
          } catch (err) {
            console.error("Paste values failed", err);
          }

          if (cb.type === 'cut') {
            setClipboardState(null);
          }
          if (changed) {
            setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
            setVersion(v => v + 1);
            saveSnapshot();
          }
        }
      },
      {
        id: 'EXCEL.EDIT.PASTE_FORMULAS', name: 'Paste Formulas Only', handler: () => {
          if (!canEditSheetRef.current()) return;
          const cb = clipboardStateRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const sr = selectionRangeRef.current;
          if (!cb) return;
          const targetMinR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const targetMinC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const cbMinR = Math.min(cb.range.start.row, cb.range.end.row);
          const cbMaxR = Math.max(cb.range.start.row, cb.range.end.row);
          const cbMinC = Math.min(cb.range.start.col, cb.range.end.col);
          const cbMaxC = Math.max(cb.range.start.col, cb.range.end.col);
          const deltaR = targetMinR - cbMinR;
          const deltaC = targetMinC - cbMinC;
          const buffer: string[][] = [];
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            buffer[r] = [];
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              buffer[r][c] = getCellEditText(sheet.getCell(cbMinR + r, cbMinC + c));
            }
          }
          calcEngine.setWorkbook(workbookRef.current);
          if (cb.type === 'cut') {
            for (let r = 0; r <= cbMaxR - cbMinR; r++) {
              for (let c = 0; c <= cbMaxC - cbMinC; c++) {
                calcEngine.updateCell(sheet, cbMinR + r, cbMinC + c, '');
              }
            }
          }
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const raw = buffer[r][c];
              const nextVal = cb.type === 'cut'
                ? raw
                : (raw.startsWith('=') ? shiftFormulaRelative(raw, deltaR, deltaC) : raw);
              calcEngine.updateCell(sheet, targetMinR + r, targetMinC + c, nextVal);
            }
          }
          if (cb.type === 'cut') setClipboardState(null);
          setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.EDIT.PASTE_FORMATS', name: 'Paste Formats Only', handler: () => {
          if (!canEditSheetRef.current()) return;
          const cb = clipboardStateRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const sr = selectionRangeRef.current;
          if (!cb) return;
          const targetMinR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const targetMinC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const cbMinR = Math.min(cb.range.start.row, cb.range.end.row);
          const cbMaxR = Math.max(cb.range.start.row, cb.range.end.row);
          const cbMinC = Math.min(cb.range.start.col, cb.range.end.col);
          const cbMaxC = Math.max(cb.range.start.col, cb.range.end.col);
          const buffer: any[][] = [];
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            buffer[r] = [];
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const f = sheet.getCell(cbMinR + r, cbMinC + c).format;
              buffer[r][c] = f ? JSON.parse(JSON.stringify(f)) : {};
            }
          }
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const dest = sheet.getCell(targetMinR + r, targetMinC + c);
              dest.format = { ...buffer[r][c] };
            }
          }
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.EDIT.PASTE_TRANSPOSE', name: 'Paste Transpose', handler: () => {
          if (!canEditSheetRef.current()) return;
          const cb = clipboardStateRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const sr = selectionRangeRef.current;
          if (!cb) return;
          const targetMinR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const targetMinC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const cbMinR = Math.min(cb.range.start.row, cb.range.end.row);
          const cbMaxR = Math.max(cb.range.start.row, cb.range.end.row);
          const cbMinC = Math.min(cb.range.start.col, cb.range.end.col);
          const cbMaxC = Math.max(cb.range.start.col, cb.range.end.col);
          const buffer: { value: string; format: any }[][] = [];
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            buffer[r] = [];
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const cell = sheet.getCell(cbMinR + r, cbMinC + c);
              buffer[r][c] = {
                value: getCellEditText(cell),
                format: cell.format ? JSON.parse(JSON.stringify(cell.format)) : undefined,
              };
            }
          }
          calcEngine.setWorkbook(workbookRef.current);
          if (cb.type === 'cut') {
            for (let r = 0; r <= cbMaxR - cbMinR; r++) {
              for (let c = 0; c <= cbMaxC - cbMinC; c++) {
                calcEngine.updateCell(sheet, cbMinR + r, cbMinC + c, '');
                const oldCell = sheet.getCell(cbMinR + r, cbMinC + c);
                if (oldCell.format) oldCell.format = {};
              }
            }
          }
          for (let r = 0; r <= cbMaxR - cbMinR; r++) {
            for (let c = 0; c <= cbMaxC - cbMinC; c++) {
              const destR = targetMinR + c;
              const destC = targetMinC + r;
              const raw = buffer[r][c].value;
              const dR = destR - (cbMinR + r);
              const dC = destC - (cbMinC + c);
              const nextVal = cb.type === 'cut' ? raw : (raw.startsWith('=') ? shiftFormulaRelative(raw, dR, dC) : raw);
              calcEngine.updateCell(sheet, destR, destC, nextVal);
              if (buffer[r][c].format) sheet.getCell(destR, destC).format = { ...buffer[r][c].format };
            }
          }
          if (cb.type === 'cut') setClipboardState(null);
          setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.DATA.SORT_ASC', name: 'Sort A to Z', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          if (!sr) return;
          const minR = Math.min(sr.start.row, sr.end.row);
          const maxR = Math.max(sr.start.row, sr.end.row);
          const minC = Math.min(sr.start.col, sr.end.col);
          const maxC = Math.max(sr.start.col, sr.end.col);
          const sheet = activeSheetRef.current;
          
          const rows = [];
          for (let r = minR; r <= maxR; r++) {
            const rowData = [];
            for (let c = minC; c <= maxC; c++) {
              const cell = sheet.getCell(r, c);
              rowData.push({ value: cell.value, format: cell.format, formula: cell.formula });
            }
            rows.push(rowData);
          }
          
          rows.sort((a, b) => {
            const rawA = a[0].value ?? '';
            const rawB = b[0].value ?? '';
            const sA = String(rawA).trim();
            const sB = String(rawB).trim();
            if (!sA && sB) return 1;
            if (sA && !sB) return -1;
            const nA = Number(sA);
            const nB = Number(sB);
            if (sA !== '' && sB !== '' && !isNaN(nA) && !isNaN(nB)) return nA - nB;
            return sA.toLowerCase().localeCompare(sB.toLowerCase());
          });
          
          calcEngine.setWorkbook(workbookRef.current);
          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              const data = rows[r - minR][c - minC];
              const rawInput = data.formula ? String(data.formula) : (data.value !== undefined && data.value !== null ? String(data.value) : '');
              calcEngine.updateCell(sheet, r, c, rawInput);
              sheet.getCell(r, c).format = data.format || {};
            }
          }
          setVersion(v => v + 1);
          saveSnapshot();
        }
      },
      {
        id: 'EXCEL.DATA.SORT_DESC', name: 'Sort Z to A', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          if (!sr) return;
          const minR = Math.min(sr.start.row, sr.end.row);
          const maxR = Math.max(sr.start.row, sr.end.row);
          const minC = Math.min(sr.start.col, sr.end.col);
          const maxC = Math.max(sr.start.col, sr.end.col);
          const sheet = activeSheetRef.current;
          
          const rows = [];
          for (let r = minR; r <= maxR; r++) {
            const rowData = [];
            for (let c = minC; c <= maxC; c++) {
              const cell = sheet.getCell(r, c);
              rowData.push({ value: cell.value, format: cell.format, formula: cell.formula });
            }
            rows.push(rowData);
          }
          
          rows.sort((a, b) => {
            const rawA = a[0].value ?? '';
            const rawB = b[0].value ?? '';
            const sA = String(rawA).trim();
            const sB = String(rawB).trim();
            if (!sA && sB) return 1;
            if (sA && !sB) return -1;
            const nA = Number(sA);
            const nB = Number(sB);
            if (sA !== '' && sB !== '' && !isNaN(nA) && !isNaN(nB)) return nB - nA;
            return sB.toLowerCase().localeCompare(sA.toLowerCase());
          });
          
          calcEngine.setWorkbook(workbookRef.current);
          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              const data = rows[r - minR][c - minC];
              const rawInput = data.formula ? String(data.formula) : (data.value !== undefined && data.value !== null ? String(data.value) : '');
              calcEngine.updateCell(sheet, r, c, rawInput);
              sheet.getCell(r, c).format = data.format || {};
            }
          }
          setVersion(v => v + 1);
          saveSnapshot();
        }
      },
      {
        id: 'EXCEL.DATA.FILTER_BY_VALUE', name: 'Filter by Value', handler: () => {
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const map = sheet.getCellsMap();
          const targetCell = map.get(`${ac.row},${ac.col}`);
          const targetValue = targetCell ? (targetCell.value || '') : '';
          
          setRowHeights(prev => {
            const next = { ...prev };
            let maxRow = 100;
            map.forEach((cell, key) => {
              if (cell.col === ac.col && cell.row > maxRow) maxRow = cell.row;
            });
            if (maxRow > 1000) maxRow = 1000;
            for (let r = 1; r <= maxRow; r++) {
               if (r === ac.row) {
                  if (next[r] === 0) delete next[r];
                  continue;
               }
               const cell = map.get(`${r},${ac.col}`);
               const cellVal = cell ? (cell.value || '') : '';
               if (cellVal !== targetValue) {
                 next[r] = 0;
               } else {
                 if (next[r] === 0) delete next[r];
               }
            }
            return next;
          });
        }
      },
      {
        id: 'EXCEL.DATA.FILTER_BY_COLOR', name: 'Filter by Color', handler: () => {
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const map = sheet.getCellsMap();
          const targetCell = map.get(`${ac.row},${ac.col}`);
          const targetColor = targetCell && targetCell.format ? (targetCell.format.backgroundColor || '') : '';
          
          setRowHeights(prev => {
            const next = { ...prev };
            let maxRow = 100;
            map.forEach((cell) => { if (cell.col === ac.col && cell.row > maxRow) maxRow = cell.row; });
            if (maxRow > 1000) maxRow = 1000;
            for (let r = 1; r <= maxRow; r++) {
               if (r === ac.row) {
                  if (next[r] === 0) delete next[r];
                  continue;
               }
               const cell = map.get(`${r},${ac.col}`);
               const cellColor = cell && cell.format ? (cell.format.backgroundColor || '') : '';
               if (cellColor !== targetColor) {
                 next[r] = 0;
               } else {
                 if (next[r] === 0) delete next[r];
               }
            }
            return next;
          });
        }
      },
      {
        id: 'EXCEL.DATA.FILTER_BY_TEXT_COLOR', name: 'Filter by Text Color', handler: () => {
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const map = sheet.getCellsMap();
          const targetCell = map.get(`${ac.row},${ac.col}`);
          const targetColor = targetCell && targetCell.format ? (targetCell.format.color || '') : '';
          
          setRowHeights(prev => {
            const next = { ...prev };
            let maxRow = 100;
            map.forEach((cell) => { if (cell.col === ac.col && cell.row > maxRow) maxRow = cell.row; });
            if (maxRow > 1000) maxRow = 1000;
            for (let r = 1; r <= maxRow; r++) {
               if (r === ac.row) {
                  if (next[r] === 0) delete next[r];
                  continue;
               }
               const cell = map.get(`${r},${ac.col}`);
               const cellColor = cell && cell.format ? (cell.format.color || '') : '';
               if (cellColor !== targetColor) {
                 next[r] = 0;
               } else {
                 if (next[r] === 0) delete next[r];
               }
            }
            return next;
          });
        }
      },
      {
        id: 'EXCEL.DATA.FILTER_BY_ICON', name: 'Filter by Icon', handler: () => {
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const targetCell = sheet.getCell(ac.row, ac.col);
          const targetVal = targetCell?.value ?? '';
          const iconCfCtx = {
            getCellValue: (row: number, col: number) => sheet.getCell(row, col).value,
            getRangeValues: () => [],
            evalFormula: () => '',
          };
          const targetRes = cfEngine.evaluateCell(ac.row, ac.col, String(targetVal), iconCfCtx);
          const targetIcon = targetRes?.iconSet?.icon || null;

          setRowHeights(prev => {
            const next = { ...prev };
            let maxRow = 100;
            sheet.getCellsMap().forEach((cell) => { if (cell.col === ac.col && cell.row > maxRow) maxRow = cell.row; });
            if (maxRow > 1000) maxRow = 1000;
            for (let r = 1; r <= maxRow; r++) {
              if (r === ac.row) {
                if (next[r] === 0) delete next[r];
                continue;
              }
              const cell = sheet.getCell(r, ac.col);
              const valStr = String(cell?.value ?? '');
              const rowRes = cfEngine.evaluateCell(r, ac.col, valStr, iconCfCtx);
              const matches = targetIcon ? (rowRes?.iconSet?.icon === targetIcon) : (valStr === String(targetVal));
              if (!matches) next[r] = 0;
              else if (next[r] === 0) delete next[r];
            }
            return next;
          });
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.EDIT.SERIES', name: 'Fill Series', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const startCell = sheet.getCell(sr ? Math.min(sr.start.row, sr.end.row) : ac.row, sr ? Math.min(sr.start.col, sr.end.col) : ac.col);
          const startNum = Number(startCell?.value);
          const base = !isNaN(startNum) && startCell?.value !== '' ? startNum : 1;
          setPromptDialog({
            title: 'Điền chuỗi tuyến tính (Nhập bước nhảy Step, vd: 1):',
            defaultValue: '1',
            onConfirm: (stepStr) => {
              const step = Number(stepStr);
              if (isNaN(step)) return;
              const minR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
              const maxR = sr ? Math.max(sr.start.row, sr.end.row) : ac.row + 9;
              const minC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
              const maxC = sr ? Math.max(sr.start.col, sr.end.col) : ac.col;
              calcEngine.setWorkbook(workbookRef.current);
              let idx = 0;
              if (maxR - minR >= maxC - minC) {
                for (let c = minC; c <= maxC; c++) {
                  idx = 0;
                  for (let r = minR; r <= maxR; r++) {
                    calcEngine.updateCell(sheet, r, c, String(base + idx * step));
                    idx++;
                  }
                }
              } else {
                for (let r = minR; r <= maxR; r++) {
                  idx = 0;
                  for (let c = minC; c <= maxC; c++) {
                    calcEngine.updateCell(sheet, r, c, String(base + idx * step));
                    idx++;
                  }
                }
              }
              saveSnapshot();
              setVersion(v => v + 1);
            }
          });
        }
      },
      {
        id: 'EXCEL.VIEW.OPEN_AI_ANALYZE', name: 'Analyze Data AI', handler: () => {
          setIsAIPanelOpen(true);
          setAiInitialMessage('Phân tích xu hướng, tổng hợp số liệu và gợi ý biểu đồ cho bảng tính hiện tại.');
        }
      },
      {
        id: 'EXCEL.EDIT.CLEAR_ALL', name: 'Clear All', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          let changed = false;
          
          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) {
                const cell = sheet.getCell(r, c);
                if (cell.value !== '' || cell.formula || cell.format) {
                  calcEngine.updateCell(sheet, r, c, '');
                  delete cell.format;
                  changed = true;
                }
              }
            }
          } else {
            const cell = sheet.getCell(ac.row, ac.col);
            if (cell.value !== '' || cell.formula || cell.format) {
              calcEngine.updateCell(sheet, ac.row, ac.col, '');
              delete cell.format;
              changed = true;
            }
          }
          if (changed) {
            setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
            setVersion(v => v + 1);
            saveSnapshot();
          }
        }
      },
      {
        id: 'EXCEL.EDIT.CLEAR_FORMATS', name: 'Clear Formats', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          let changed = false;
          
          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) {
                if (sheet.getCell(r, c).format) {
                  delete sheet.getCell(r, c).format;
                  changed = true;
                }
              }
            }
          } else {
            if (sheet.getCell(ac.row, ac.col).format) {
              delete sheet.getCell(ac.row, ac.col).format;
              changed = true;
            }
          }
          if (changed) {
            setVersion(v => v + 1);
            saveSnapshot();
          }
        }
      },
      {
        id: 'EXCEL.EDIT.CLEAR_CONTENTS', name: 'Clear Contents', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          let changed = false;
          
          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) {
                const cell = sheet.getCell(r, c);
                if (cell.value !== '' || cell.formula) {
                  calcEngine.updateCell(sheet, r, c, '');
                  changed = true;
                }
              }
            }
          } else {
            const cell = sheet.getCell(ac.row, ac.col);
            if (cell.value !== '' || cell.formula) {
              calcEngine.updateCell(sheet, ac.row, ac.col, '');
              changed = true;
            }
          }
          if (changed) {
            setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
            setVersion(v => v + 1);
            saveSnapshot();
          }
        }
      },
      {
        id: 'EXCEL.EDIT.CLEAR_COMMENTS', name: 'Clear Comments', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          let changed = false;
          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) {
                const cell = sheet.getCell(r, c) as any;
                if (cell.comment !== undefined) { delete cell.comment; changed = true; }
              }
            }
          } else {
            const cell = sheet.getCell(ac.row, ac.col) as any;
            if (cell.comment !== undefined) { delete cell.comment; changed = true; }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      {
        id: 'EXCEL.EDIT.CLEAR_NOTES', name: 'Clear Notes', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          let changed = false;
          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) {
                const cell = sheet.getCell(r, c) as any;
                if (cell.note !== undefined) { delete cell.note; changed = true; }
              }
            }
          } else {
            const cell = sheet.getCell(ac.row, ac.col) as any;
            if (cell.note !== undefined) { delete cell.note; changed = true; }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      {
        id: 'EXCEL.EDIT.REMOVE_HYPERLINKS', name: 'Remove Hyperlinks', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          let changed = false;
          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) {
                const cell = sheet.getCell(r, c) as any;
                if (cell.hyperlink !== undefined) { delete cell.hyperlink; changed = true; }
              }
            }
          } else {
            const cell = sheet.getCell(ac.row, ac.col) as any;
            if (cell.hyperlink !== undefined) { delete cell.hyperlink; changed = true; }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      {
        id: 'EXCEL.EDIT.FILL_DOWN', name: 'Fill Down', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          if (!sr) return;
          const minR = Math.min(sr.start.row, sr.end.row);
          const maxR = Math.max(sr.start.row, sr.end.row);
          const minC = Math.min(sr.start.col, sr.end.col);
          const maxC = Math.max(sr.start.col, sr.end.col);
          if (minR === maxR) return;
          const sheet = activeSheetRef.current;
          calcEngine.setWorkbook(workbook);
          let changed = false;
          for (let c = minC; c <= maxC; c++) {
            const srcCell = sheet.getCell(minR, c);
            const srcRaw = getCellEditText(srcCell);
            for (let r = minR + 1; r <= maxR; r++) {
              const val = srcRaw.startsWith('=') ? shiftFormulaRelative(srcRaw, r - minR, 0) : srcRaw;
              calcEngine.updateCell(sheet, r, c, val);
              const target = sheet.getCell(r, c);
              if (srcCell.format) target.format = { ...srcCell.format };
              changed = true;
            }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      {
        id: 'EXCEL.EDIT.FILL_RIGHT', name: 'Fill Right', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          if (!sr) return;
          const minR = Math.min(sr.start.row, sr.end.row);
          const maxR = Math.max(sr.start.row, sr.end.row);
          const minC = Math.min(sr.start.col, sr.end.col);
          const maxC = Math.max(sr.start.col, sr.end.col);
          if (minC === maxC) return;
          const sheet = activeSheetRef.current;
          calcEngine.setWorkbook(workbook);
          let changed = false;
          for (let r = minR; r <= maxR; r++) {
            const srcCell = sheet.getCell(r, minC);
            const srcRaw = getCellEditText(srcCell);
            for (let c = minC + 1; c <= maxC; c++) {
              const val = srcRaw.startsWith('=') ? shiftFormulaRelative(srcRaw, 0, c - minC) : srcRaw;
              calcEngine.updateCell(sheet, r, c, val);
              const target = sheet.getCell(r, c);
              if (srcCell.format) target.format = { ...srcCell.format };
              changed = true;
            }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      {
        id: 'EXCEL.EDIT.FILL_UP', name: 'Fill Up', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          if (!sr) return;
          const minR = Math.min(sr.start.row, sr.end.row);
          const maxR = Math.max(sr.start.row, sr.end.row);
          const minC = Math.min(sr.start.col, sr.end.col);
          const maxC = Math.max(sr.start.col, sr.end.col);
          if (minR === maxR) return;
          const sheet = activeSheetRef.current;
          calcEngine.setWorkbook(workbook);
          let changed = false;
          for (let c = minC; c <= maxC; c++) {
            const srcCell = sheet.getCell(maxR, c);
            const srcRaw = getCellEditText(srcCell);
            for (let r = maxR - 1; r >= minR; r--) {
              const val = srcRaw.startsWith('=') ? shiftFormulaRelative(srcRaw, r - maxR, 0) : srcRaw;
              calcEngine.updateCell(sheet, r, c, val);
              const target = sheet.getCell(r, c);
              if (srcCell.format) target.format = { ...srcCell.format };
              changed = true;
            }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      {
        id: 'EXCEL.EDIT.FILL_LEFT', name: 'Fill Left', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          if (!sr) return;
          const minR = Math.min(sr.start.row, sr.end.row);
          const maxR = Math.max(sr.start.row, sr.end.row);
          const minC = Math.min(sr.start.col, sr.end.col);
          const maxC = Math.max(sr.start.col, sr.end.col);
          if (minC === maxC) return;
          const sheet = activeSheetRef.current;
          calcEngine.setWorkbook(workbook);
          let changed = false;
          for (let r = minR; r <= maxR; r++) {
            const srcCell = sheet.getCell(r, maxC);
            const srcRaw = getCellEditText(srcCell);
            for (let c = maxC - 1; c >= minC; c--) {
              const val = srcRaw.startsWith('=') ? shiftFormulaRelative(srcRaw, 0, c - maxC) : srcRaw;
              calcEngine.updateCell(sheet, r, c, val);
              const target = sheet.getCell(r, c);
              if (srcCell.format) target.format = { ...srcCell.format };
              changed = true;
            }
          }
          if (changed) { setVersion(v => v + 1); saveSnapshot(); }
        }
      },
      { id: 'EXCEL.VIEW.TOGGLE_FORMAT_SIDEBAR', name: 'Toggle Format Sidebar', handler: () => setShowFormatSidebar(v => !v) },
      { id: 'EXCEL.VIEW.OPEN_INSERT_FUNCTION', name: 'Open Insert Function Dialog', handler: () => setIsInsertFunctionOpen(true) },
      { id: 'EXCEL.INSERT.PIVOT_TABLE', name: 'Open Pivot Table Dialog', handler: () => { console.log('PIVOT HANDLER CALLED'); setIsPivotTableOpen(true); } },
      { id: 'EXCEL.INSERT.AUTOSUM', name: 'Smart AutoSum', handler: (_api, payload: any) => {
          if (!canEditSheetRef.current()) return;
          if (payload && payload.funcName) {
            const sheet = activeSheetRef.current;
            const sr = selectionRangeRef.current;
            const ac = activeCellRef.current;

            let targetRow: number;
            let targetCol: number;
            let rangeStr = '';

            const hasValue = (r: number, c: number) => {
              const v = sheet.getCell(r, c).value;
              return v !== undefined && v !== null && v !== '' && !isNaN(parseFloat(v as string));
            };

            // Case 1: User has a multi-cell selection → place formula just below/right of selection
            if (sr && (sr.start.row !== sr.end.row || sr.start.col !== sr.end.col)) {
              const minR = Math.min(sr.start.row, sr.end.row);
              const maxR = Math.max(sr.start.row, sr.end.row);
              const minC = Math.min(sr.start.col, sr.end.col);
              const maxC = Math.max(sr.start.col, sr.end.col);

              // Prefer placing below (vertical range)
              if (maxR - minR >= maxC - minC) {
                targetRow = maxR + 1;
                targetCol = minC;
                while (hasValue(targetRow, targetCol)) targetRow++;
                rangeStr = `${getColName(minC)}${minR}:${getColName(maxC)}${maxR}`;
              } else {
                targetRow = minR;
                targetCol = maxC + 1;
                while (hasValue(targetRow, targetCol)) targetCol++;
                rangeStr = `${getColName(minC)}${minR}:${getColName(maxC)}${maxR}`;
              }
            } else {
              // Case 2: Single cell selected
              const row = ac.row;
              const col = ac.col;

              // Check if active cell itself has data → move to next empty cell
              if (hasValue(row, col)) {
                const rowHasNext = hasValue(row, col + 1);
                const colHasNext = hasValue(row + 1, col);

                if (rowHasNext && !colHasNext) {
                  // Scan rightward for end of row data
                  let endCol = col;
                  while (hasValue(row, endCol + 1)) endCol++;
                  targetRow = row;
                  targetCol = endCol + 1;
                  rangeStr = `${getColName(col)}${row}:${getColName(endCol)}${row}`;
                } else {
                  // Scan downward for end of column data
                  let endRow = row;
                  while (hasValue(endRow + 1, col)) endRow++;
                  targetRow = endRow + 1;
                  targetCol = col;
                  rangeStr = `${getColName(col)}${row}:${getColName(col)}${endRow}`;
                }
              } else {
                // Active cell is empty → scan upward for data
                targetRow = row;
                targetCol = col;

                let startRow = row - 1;
                while (startRow > 0 && hasValue(startRow, col)) startRow--;
                startRow++;

                if (startRow < row) {
                  rangeStr = `${getColName(col)}${startRow}:${getColName(col)}${row - 1}`;
                } else {
                  // No data above → try left
                  let startCol = col - 1;
                  while (startCol > 0 && hasValue(row, startCol)) startCol--;
                  startCol++;
                  if (startCol < col) {
                    rangeStr = `${getColName(startCol)}${row}:${getColName(col - 1)}${row}`;
                  }
                }
              }
            }

            const text = `=${payload.funcName}(${rangeStr})`;
            engineRef.current.updateCell(sheet, targetRow, targetCol, text);

            // Move active cell to target
            setActiveCell({ row: targetRow, col: targetCol });
            setSelectionRange({ start: { row: targetRow, col: targetCol }, end: { row: targetRow, col: targetCol } });
            setFormulaBarText(text);
            setDismissTooltip(false);
            saveSnapshot();
            setVersion(v => v + 1);

            setTimeout(() => {
              setIsEditing(true);
              const input = document.getElementById(`cell-input-${targetRow}-${targetCol}`) as HTMLInputElement;
              if (input) {
                input.focus();
                if (rangeStr) {
                  const startIdx = payload.funcName.length + 2;
                  input.setSelectionRange(startIdx, startIdx + rangeStr.length);
                }
              }
            }, 50);
          }
      }},
      { id: 'EXCEL.INSERT.ARITHMETIC', name: 'Insert Arithmetic', handler: (_api, payload: any) => {
          if (!canEditSheetRef.current()) return;
          if (payload && payload.operator) {
            const sheet = activeSheetRef.current;
            const ac = activeCellRef.current;
            const op = payload.operator;
            let targetRow = ac.row;
            let targetCol = ac.col;

            const hasValue = (r: number, c: number) => {
              const v = sheet.getCell(r, c).value;
              return v !== undefined && v !== null && v !== '' && !isNaN(parseFloat(v as string));
            };

            const sr = selectionRangeRef.current;
            const cells: string[] = [];

            if (sr && (sr.start.row !== sr.end.row || sr.start.col !== sr.end.col)) {
              const minR = Math.min(sr.start.row, sr.end.row);
              const maxR = Math.max(sr.start.row, sr.end.row);
              const minC = Math.min(sr.start.col, sr.end.col);
              const maxC = Math.max(sr.start.col, sr.end.col);

              // Prefer placing below (vertical range)
              if (maxR - minR >= maxC - minC) {
                targetRow = maxR + 1;
                targetCol = minC;
                while (hasValue(targetRow, targetCol)) targetRow++;
              } else {
                targetRow = minR;
                targetCol = maxC + 1;
                while (hasValue(targetRow, targetCol)) targetCol++;
              }

              for (let r = minR; r <= maxR; r++) {
                for (let c = minC; c <= maxC; c++) {
                  cells.push(`${getColName(c)}${r}`);
                }
              }
            } else {
              // Single cell logic
              if (hasValue(targetRow, targetCol)) {
                const rowHasNext = hasValue(targetRow, targetCol + 1);
                const colHasNext = hasValue(targetRow + 1, targetCol);

                if (rowHasNext && !colHasNext) {
                  while (hasValue(targetRow, targetCol)) targetCol++;
                } else {
                  while (hasValue(targetRow, targetCol)) targetRow++;
                }
              }

              // Look upward from targetRow: find all contiguous numeric cells above
              let r = targetRow - 1;
              while (r >= 1 && hasValue(r, targetCol)) {
                cells.unshift(`${getColName(targetCol)}${r}`);
                r--;
              }

              // If no cells above, look left
              if (cells.length === 0) {
                let c = targetCol - 1;
                while (c >= 1 && hasValue(targetRow, c)) {
                  cells.unshift(`${getColName(c)}${targetRow}`);
                  c--;
                }
              }
            }

            const text = cells.length > 0 ? `=${cells.join(op)}` : `=${op}`;
            engineRef.current.updateCell(sheet, targetRow, targetCol, text);
            setActiveCell({ row: targetRow, col: targetCol });
            setSelectionRange({ start: { row: targetRow, col: targetCol }, end: { row: targetRow, col: targetCol } });
            setFormulaBarText(text);
            setDismissTooltip(false);
            saveSnapshot();
            setVersion(v => v + 1);
            setIsEditing(true);
            setTimeout(() => {
              const input = document.getElementById(`cell-input-${targetRow}-${targetCol}`) as HTMLInputElement;
              if (input) { input.focus(); input.setSelectionRange(text.length, text.length); }
            }, 50);
          }
      }},
      { id: 'EXCEL.INSERT.FORMULA', name: 'Insert Formula', handler: (_api, payload: any) => {
          if (!canEditSheetRef.current()) return;
          if (payload && payload.text) {
            engineRef.current.updateCell(activeSheetRef.current, activeCellRef.current.row, activeCellRef.current.col, payload.text); 
            setFormulaBarText(payload.text);
            saveSnapshot();
            setVersion(v => v + 1);
            setTimeout(() => {
              const input = document.getElementById(`cell-input-${activeCellRef.current.row}-${activeCellRef.current.col}`);
              if (input) {
                input.focus();
                if (input instanceof HTMLInputElement) {
                   input.selectionStart = input.selectionEnd = input.value.length;
                }
              }
            }, 0);
          }
      }},
      {
        id: 'EXCEL.FORMAT.APPLY_PRESET', name: 'Apply Preset Format', handler: (_api, payload) => {
          if (!canEditSheetRef.current()) return;
          if (payload && payload.format) {
            const sr = selectionRangeRef.current;
            const ac = activeCellRef.current;
            const sheet = activeSheetRef.current;
            const applyTo = (updater: (cell: any) => void) => {
              if (sr) {
                const minR = Math.min(sr.start.row, sr.end.row);
                const maxR = Math.max(sr.start.row, sr.end.row);
                const minC = Math.min(sr.start.col, sr.end.col);
                const maxC = Math.max(sr.start.col, sr.end.col);
                for (let r = minR; r <= maxR; r++)
                  for (let c = minC; c <= maxC; c++)
                    updater(sheet.getCell(r, c));
              } else {
                updater(sheet.getCell(ac.row, ac.col));
              }
            };
            applyTo(cell => {
              if (!cell.format) cell.format = {};
              Object.assign(cell.format, payload.format);
            });
            saveSnapshot();
            setVersion(v => v + 1);
          }
        }
      },
      { id: 'EXCEL.FORMAT.FONT_FAMILY', name: 'Font Family', handler: (_, payload) => applyFormatRef.current('fontFamily', payload) },
      { id: 'EXCEL.FORMAT.FONT_SIZE', name: 'Font Size', handler: (_, payload) => applyFormatRef.current('fontSize', payload) },
      { id: 'EXCEL.FORMAT.BOLD', name: 'Bold', handler: () => toggleFormatRef.current('fontWeight', 'bold') },
      { id: 'EXCEL.FORMAT.ITALIC', name: 'Italic', handler: () => toggleFormatRef.current('fontStyle', 'italic') },
      { id: 'EXCEL.FORMAT.UNDERLINE', name: 'Underline', handler: () => toggleFormatRef.current('textDecoration', 'underline') },
      { id: 'EXCEL.FORMAT.FILL_COLOR', name: 'Fill Color', handler: (_, payload) => applyFormatRef.current('backgroundColor', payload) },
      { id: 'EXCEL.FORMAT.TEXT_COLOR', name: 'Text Color', handler: (_, payload) => applyFormatRef.current('color', payload) },
      { id: 'EXCEL.FORMAT.ALIGN_LEFT', name: 'Align Left', handler: () => applyFormatRef.current('textAlign', 'left') },
      { id: 'EXCEL.FORMAT.ALIGN_CENTER', name: 'Align Center', handler: () => applyFormatRef.current('textAlign', 'center') },
      { id: 'EXCEL.FORMAT.ALIGN_RIGHT', name: 'Align Right', handler: () => applyFormatRef.current('textAlign', 'right') },

      { id: 'EXCEL.CF.HIGHLIGHT', name: 'Highlight Cells Rules', handler: () => setCfDialogState('highlight') },
      { id: 'EXCEL.CF.TOP_BOTTOM', name: 'Top/Bottom Rules', handler: () => setCfDialogState('topBottom') },
      {
        id: 'EXCEL.CF.DATA_BARS', name: 'Data Bars', handler: () => {
          cfEngine.addRule({ id: 'cf_' + Date.now(), type: 'dataBar', priority: 1, stopIfTrue: false, appliesTo: 'A1:Z100', dataBar: { color: '#3b82f6', showValue: true } });
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CF.COLOR_SCALES', name: 'Color Scales', handler: () => {
          cfEngine.addRule({ id: 'cf_' + Date.now(), type: 'colorScale', priority: 1, stopIfTrue: false, appliesTo: 'A1:Z100', colorScale: { type: '2-color', minColor: '#f8696b', maxColor: '#63be7b' } });
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CF.ICON_SETS', name: 'Icon Sets', handler: () => {
          cfEngine.addRule({ id: 'cf_' + Date.now(), type: 'iconSet', priority: 1, stopIfTrue: false, appliesTo: 'A1:Z100', iconSet: { iconSet: '3Arrows' } });
          setVersion(v => v + 1);
        }
      },
      { id: 'EXCEL.CF.NEW_RULE', name: 'New Rule', handler: () => setCfDialogState('newRule') },
      {
        id: 'EXCEL.CF.CLEAR_RULES', name: 'Clear Rules', handler: () => {
          cfEngine.clearRules();
          setVersion(v => v + 1);
        }
      },
      { id: 'EXCEL.CF.MANAGE_RULES', name: 'Manage Rules', handler: () => setCfDialogState('manageRules') },

      // ── Insert / Delete ──────────────────────────────────────
      {
        id: 'EXCEL.CELL.INSERT_ROWS_ABOVE', name: 'Insert Rows Above', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const r = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          activeSheetRef.current.insertRow(r);
          setRowHeights(prev => {
            const next: Record<number, number> = {};
            for (const [k, v] of Object.entries(prev)) {
              const kr = Number(k);
              next[kr >= r ? kr + 1 : kr] = v;
            }
            return next;
          });
          engineRef.current.rebuildAndRecalculate(activeSheetRef.current);
          saveSnapshot(); setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.INSERT_ROWS_BELOW', name: 'Insert Rows Below', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const r = sr ? Math.max(sr.start.row, sr.end.row) : ac.row;
          activeSheetRef.current.insertRow(r + 1);
          setRowHeights(prev => {
            const next: Record<number, number> = {};
            for (const [k, v] of Object.entries(prev)) {
              const kr = Number(k);
              next[kr >= r + 1 ? kr + 1 : kr] = v;
            }
            return next;
          });
          engineRef.current.rebuildAndRecalculate(activeSheetRef.current);
          saveSnapshot(); setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.INSERT_COLS_LEFT', name: 'Insert Cols Left', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const c = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          activeSheetRef.current.insertColumn(c);
          setColWidths(prev => {
            const next: Record<number, number> = {};
            for (const [k, v] of Object.entries(prev)) {
              const kc = Number(k);
              next[kc >= c ? kc + 1 : kc] = v;
            }
            return next;
          });
          engineRef.current.rebuildAndRecalculate(activeSheetRef.current);
          saveSnapshot(); setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.INSERT_COLS_RIGHT', name: 'Insert Cols Right', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const c = sr ? Math.max(sr.start.col, sr.end.col) : ac.col;
          activeSheetRef.current.insertColumn(c + 1);
          setColWidths(prev => {
            const next: Record<number, number> = {};
            for (const [k, v] of Object.entries(prev)) {
              const kc = Number(k);
              next[kc >= c + 1 ? kc + 1 : kc] = v;
            }
            return next;
          });
          engineRef.current.rebuildAndRecalculate(activeSheetRef.current);
          saveSnapshot(); setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.INSERT_CELLS', name: 'Insert Cells', handler: (_api, payload: any) => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const shift = payload?.shift === 'right' ? 'right' : 'down';
          const minR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const maxR = sr ? Math.max(sr.start.row, sr.end.row) : ac.row;
          const minC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const maxC = sr ? Math.max(sr.start.col, sr.end.col) : ac.col;
          const cellsMap = sheet.getCellsMap() as Map<string, any>;

          if (shift === 'right') {
            const colsShift = maxC - minC + 1;
            for (const cell of Array.from(cellsMap.values())) {
              if (cell.formula) {
                cell.formula = shiftFormulaRefsForCellOp(cell.formula, 'insert-right', minR, maxR, minC, maxC, colsShift, sheet.name || '');
              }
            }
            const entries = Array.from(cellsMap.entries())
              .filter(([, cell]) => cell.row >= minR && cell.row <= maxR && cell.col >= minC)
              .sort((a, b) => b[1].col - a[1].col);
            for (const [key, cell] of entries) {
              cellsMap.delete(key);
              const newCol = cell.col + colsShift;
              cell.col = newCol;
              cellsMap.set(`${cell.row},${newCol}`, cell);
            }
            if (Array.isArray(sheet.mergedCells)) {
              sheet.mergedCells = sheet.mergedCells.flatMap((m: any) => {
                if (m.start.row >= minR && m.end.row <= maxR && m.start.col >= minC) {
                  return [{ start: { ...m.start, col: m.start.col + colsShift }, end: { ...m.end, col: m.end.col + colsShift } }];
                }
                if (m.start.row <= maxR && m.end.row >= minR && m.end.col >= minC) {
                  return [];
                }
                return [m];
              });
            }
          } else {
            const rowsShift = maxR - minR + 1;
            for (const cell of Array.from(cellsMap.values())) {
              if (cell.formula) {
                cell.formula = shiftFormulaRefsForCellOp(cell.formula, 'insert-down', minR, maxR, minC, maxC, rowsShift, sheet.name || '');
              }
            }
            const entries = Array.from(cellsMap.entries())
              .filter(([, cell]) => cell.col >= minC && cell.col <= maxC && cell.row >= minR)
              .sort((a, b) => b[1].row - a[1].row);
            for (const [key, cell] of entries) {
              cellsMap.delete(key);
              const newRow = cell.row + rowsShift;
              cell.row = newRow;
              cellsMap.set(`${newRow},${cell.col}`, cell);
            }
            if (Array.isArray(sheet.mergedCells)) {
              sheet.mergedCells = sheet.mergedCells.flatMap((m: any) => {
                if (m.start.col >= minC && m.end.col <= maxC && m.start.row >= minR) {
                  return [{ start: { ...m.start, row: m.start.row + rowsShift }, end: { ...m.end, row: m.end.row + rowsShift } }];
                }
                if (m.start.col <= maxC && m.end.col >= minC && m.end.row >= minR) {
                  return [];
                }
                return [m];
              });
            }
          }
          engineRef.current.rebuildAndRecalculate(sheet);
          setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.DELETE_ROWS', name: 'Delete Rows', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const r = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          activeSheetRef.current.deleteRow(r);
          setRowHeights(prev => {
            const next: Record<number, number> = {};
            for (const [k, v] of Object.entries(prev)) {
              const kr = Number(k);
              if (kr !== r) next[kr > r ? kr - 1 : kr] = v;
            }
            return next;
          });
          engineRef.current.rebuildAndRecalculate(activeSheetRef.current);
          saveSnapshot(); setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.DELETE_COLS', name: 'Delete Cols', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const c = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          activeSheetRef.current.deleteColumn(c);
          setColWidths(prev => {
            const next: Record<number, number> = {};
            for (const [k, v] of Object.entries(prev)) {
              const kc = Number(k);
              if (kc !== c) next[kc > c ? kc - 1 : kc] = v;
            }
            return next;
          });
          engineRef.current.rebuildAndRecalculate(activeSheetRef.current);
          saveSnapshot(); setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.CELL.DELETE_CELLS', name: 'Delete Cells', handler: (_api, payload: any) => {
          if (!canEditSheetRef.current()) return;
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const sheet = activeSheetRef.current;
          const shift = payload?.shift === 'left' ? 'left' : 'up';
          const minR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const maxR = sr ? Math.max(sr.start.row, sr.end.row) : ac.row;
          const minC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const maxC = sr ? Math.max(sr.start.col, sr.end.col) : ac.col;
          const cellsMap = sheet.getCellsMap() as Map<string, any>;

          if (shift === 'left') {
            const colsShift = maxC - minC + 1;
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) cellsMap.delete(`${r},${c}`);
            }
            for (const cell of Array.from(cellsMap.values())) {
              if (cell.formula) {
                cell.formula = shiftFormulaRefsForCellOp(cell.formula, 'delete-left', minR, maxR, minC, maxC, colsShift, sheet.name || '');
              }
            }
            const entries = Array.from(cellsMap.entries())
              .filter(([, cell]) => cell.row >= minR && cell.row <= maxR && cell.col > maxC)
              .sort((a, b) => a[1].col - b[1].col);
            for (const [key, cell] of entries) {
              cellsMap.delete(key);
              const newCol = cell.col - colsShift;
              cell.col = newCol;
              cellsMap.set(`${cell.row},${newCol}`, cell);
            }
            if (Array.isArray(sheet.mergedCells)) {
              sheet.mergedCells = sheet.mergedCells.flatMap((m: any) => {
                if (m.start.row >= minR && m.end.row <= maxR && m.start.col > maxC) {
                  return [{ start: { ...m.start, col: m.start.col - colsShift }, end: { ...m.end, col: m.end.col - colsShift } }];
                }
                if (m.start.row <= maxR && m.end.row >= minR && m.end.col >= minC) {
                  return [];
                }
                return [m];
              });
            }
          } else {
            const rowsShift = maxR - minR + 1;
            for (let r = minR; r <= maxR; r++) {
              for (let c = minC; c <= maxC; c++) cellsMap.delete(`${r},${c}`);
            }
            for (const cell of Array.from(cellsMap.values())) {
              if (cell.formula) {
                cell.formula = shiftFormulaRefsForCellOp(cell.formula, 'delete-up', minR, maxR, minC, maxC, rowsShift, sheet.name || '');
              }
            }
            const entries = Array.from(cellsMap.entries())
              .filter(([, cell]) => cell.col >= minC && cell.col <= maxC && cell.row > maxR)
              .sort((a, b) => a[1].row - b[1].row);
            for (const [key, cell] of entries) {
              cellsMap.delete(key);
              const newRow = cell.row - rowsShift;
              cell.row = newRow;
              cellsMap.set(`${newRow},${cell.col}`, cell);
            }
            if (Array.isArray(sheet.mergedCells)) {
              sheet.mergedCells = sheet.mergedCells.flatMap((m: any) => {
                if (m.start.col >= minC && m.end.col <= maxC && m.start.row > maxR) {
                  return [{ start: { ...m.start, row: m.start.row - rowsShift }, end: { ...m.end, row: m.end.row - rowsShift } }];
                }
                if (m.start.col <= maxC && m.end.col >= minC && m.end.row >= minR) {
                  return [];
                }
                return [m];
              });
            }
          }
          engineRef.current.rebuildAndRecalculate(sheet);
          setFormulaBarText(getCellEditText(sheet.getCell(ac.row, ac.col)));
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },

      // ── Row / Col sizing ─────────────────────────────────────
      {
        id: 'EXCEL.ROW.HEIGHT', name: 'Row Height', handler: () => {
          setPromptDialog({
            title: 'Nhập chiều cao hàng (px):',
            defaultValue: '24',
            onConfirm: (h) => {
              if (h && !isNaN(Number(h))) {
                const sr = selectionRangeRef.current;
                const ac = activeCellRef.current;
                const r = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
                setRowHeights(prev => ({ ...prev, [r]: Number(h) }));
                setVersion(v => v + 1);
              }
            }
          });
        }
      },
      {
        id: 'EXCEL.ROW.AUTOFIT', name: 'AutoFit Row Height', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const r = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          setRowHeights(prev => { const n = { ...prev }; delete n[r]; return n; });
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.COL.WIDTH', name: 'Column Width', handler: () => {
          setPromptDialog({
            title: 'Nhập chiều rộng cột (px):',
            defaultValue: '96',
            onConfirm: (w) => {
              if (w && !isNaN(Number(w))) {
                const sr = selectionRangeRef.current;
                const ac = activeCellRef.current;
                const c = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
                setColWidths(prev => ({ ...prev, [c]: Number(w) }));
                setVersion(v => v + 1);
              }
            }
          });
        }
      },
      {
        id: 'EXCEL.COL.AUTOFIT', name: 'AutoFit Col Width', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const c = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          setColWidths(prev => { const n = { ...prev }; delete n[c]; return n; });
          setVersion(v => v + 1);
        }
      },

      // ── Hide / Unhide ────────────────────────────────────────
      {
        id: 'EXCEL.ROW.HIDE', name: 'Hide Row', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const minR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const maxR = sr ? Math.max(sr.start.row, sr.end.row) : ac.row;
          for (let r = minR; r <= maxR; r++) activeSheetRef.current.hiddenRows.add(r);
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.ROW.UNHIDE', name: 'Unhide Row', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const minR = sr ? Math.min(sr.start.row, sr.end.row) : ac.row;
          const maxR = sr ? Math.max(sr.start.row, sr.end.row) : ac.row;
          for (let r = Math.max(1, minR - 1); r <= maxR + 1; r++) {
            activeSheetRef.current.hiddenRows.delete(r);
            setRowHeights(prev => { const n = { ...prev }; if (n[r] === 0) delete n[r]; return n; });
          }
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.COL.HIDE', name: 'Hide Col', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const minC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const maxC = sr ? Math.max(sr.start.col, sr.end.col) : ac.col;
          setColWidths(prev => {
            const next = { ...prev };
            for (let c = minC; c <= maxC; c++) next[c] = 0;
            return next;
          });
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.COL.UNHIDE', name: 'Unhide Col', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          const minC = sr ? Math.min(sr.start.col, sr.end.col) : ac.col;
          const maxC = sr ? Math.max(sr.start.col, sr.end.col) : ac.col;
          setColWidths(prev => {
            const n = { ...prev };
            for (let c = Math.max(1, minC - 1); c <= maxC + 1; c++) {
              if (n[c] === 0) delete n[c];
            }
            return n;
          });
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },

      // ── Table format (also via ref) ───────────────────────────
      {
        id: 'EXCEL.TABLE.FORMAT_AS_TABLE', name: 'Format as Table', handler: (_api, payload) => {
          if (!payload?.style) return;
          const style = payload.style;
          let minR, maxR, minC, maxC;

          const sheet = activeSheetRef.current;

          if (payload.range) {
            minR = payload.range.start.row;
            maxR = payload.range.end.row;
            minC = payload.range.start.col;
            maxC = payload.range.end.col;
          } else {
            const sr = selectionRangeRef.current;
            const ac = activeCellRef.current;
            if (sr) {
                minR = Math.min(sr.start.row, sr.end.row);
                maxR = Math.max(sr.start.row, sr.end.row);
                minC = Math.min(sr.start.col, sr.end.col);
                maxC = Math.max(sr.start.col, sr.end.col);
            } else {
                minR = maxR = ac.row;
                minC = maxC = ac.col;
            }

            if (minR === maxR && minC === maxC) {
              setFormatAsTableState({ 
                show: true, 
                style
              });
              return; 
            }
          }

          const hasHeaders = payload.hasHeaders !== undefined ? payload.hasHeaders : true;

          if (!hasHeaders) {
             sheet.insertRow(minR);
             maxR++;
             for (let c = minC; c <= maxC; c++) {
                engineRef.current.updateCell(sheet, minR, c, `Cột${c - minC + 1}`);
             }
          } else if (payload.isInsertTable) {
             for (let c = minC; c <= maxC; c++) {
                const cellVal = sheet.getCell(minR, c).value;
                if (cellVal === undefined || cellVal === null || cellVal === '') {
                   engineRef.current.updateCell(sheet, minR, c, `Cột${c - minC + 1}`);
                }
             }
          }

          // Register TableData
          const tableId = Math.random().toString(36).substr(2, 9);
          const tableName = `Table${(sheet.tables?.length || 0) + 1}`;
          if (!sheet.tables) sheet.tables = [];
          sheet.tables.push({
            id: tableId,
            name: tableName,
            range: { start: { row: minR, col: minC }, end: { row: maxR, col: maxC } },
            hasHeaders: true
          });

          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              const cell = sheet.getCell(r, c);
              if (!cell.format) cell.format = {};
              if (r === minR) {
                cell.format.backgroundColor = style.headerBg;
                cell.format.color = style.headerText;
                cell.format.fontWeight = 'bold';
              } else {
                const isOdd = (r - minR) % 2 === 1;
                cell.format.backgroundColor = isOdd ? style.row1Bg : style.row2Bg;
                cell.format.color = isOdd ? style.oddRowText : style.evenRowText;
                cell.format.borderColor = style.borderColor;
              }
            }
          }
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },
      {
        id: 'EXCEL.DIALOG.INSERT_TABLE', name: 'Open Insert Table Dialog', handler: () => {
          const sr = selectionRangeRef.current;
          const ac = activeCellRef.current;
          let minR, maxR, minC, maxC;
          if (sr) {
              minR = Math.min(sr.start.row, sr.end.row);
              maxR = Math.max(sr.start.row, sr.end.row);
              minC = Math.min(sr.start.col, sr.end.col);
              maxC = Math.max(sr.start.col, sr.end.col);
          } else {
              minR = maxR = ac.row;
              minC = maxC = ac.col;
          }
          
          setInsertTableState({ 
            show: true, 
            style: { id: 'medium2', headerBg: '#4472C4', headerText: '#FFFFFF', row1Bg: '#FFFFFF', row2Bg: '#D9E1F2', oddRowText: '#000000', evenRowText: '#000000', borderColor: '#FFFFFF' },
            range: { start: { row: minR, col: minC }, end: { row: maxR === minR ? minR + 3 : maxR, col: maxC === minC ? minC + 3 : maxC } }
          });
        }
      },
      {
        id: 'EXCEL.INSERT.SHAPE', name: 'Insert Shape', handler: (_api, payload) => {
          if (!payload?.type) return;
          const sheet = activeSheetRef.current;
          
          // Get current viewport center (approximate for MVP)
          const scrollLeft = gridPanelRef.current?.scrollLeft || 0;
          const scrollTop = gridPanelRef.current?.scrollTop || 0;
          const viewportWidth = gridPanelRef.current?.clientWidth || 800;
          const viewportHeight = gridPanelRef.current?.clientHeight || 600;

          // Default dimensions
          let w = 100;
          let h = 100;
          if (payload.type === 'line') h = 10;
          if (payload.type === 'rect' && payload.width) w = payload.width;
          if (payload.type === 'rect' && payload.height) h = payload.height;

          const centerX = scrollLeft + (viewportWidth / 2) - (w / 2);
          const centerY = scrollTop + (viewportHeight / 2) - (h / 2);

          const colors = [
            { fill: '#E3F2FD', stroke: '#1976D2', text: '#0D47A1' }, // Blue
            { fill: '#FCE4EC', stroke: '#C2185B', text: '#880E4F' }, // Pink
            { fill: '#E8F5E9', stroke: '#388E3C', text: '#1B5E20' }, // Green
            { fill: '#FFF3E0', stroke: '#F57C00', text: '#E65100' }, // Orange
            { fill: '#F3E5F5', stroke: '#7B1FA2', text: '#4A148C' }, // Purple
            { fill: '#E0F7FA', stroke: '#0097A7', text: '#006064' }  // Cyan
          ];
          const color = colors[Math.floor(Math.random() * colors.length)];

          const newShape = {
            id: 'shape_' + Date.now() + Math.random().toString(36).substring(2, 9),
            type: payload.type,
            x: Math.max(0, centerX),
            y: Math.max(0, centerY),
            width: w,
            height: h,
            fill: color.fill,
            stroke: color.stroke,
            strokeWidth: 2,
            text: '',
            textColor: color.text
          };

          if (!sheet.shapes) sheet.shapes = [];
          sheet.shapes.push(newShape);
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },

      {
        id: 'EXCEL.INSERT.CHECKBOX', name: 'Insert Checkbox', handler: () => {
          if (!canEditSheetRef.current()) return;
          const sheet = activeSheetRef.current;
          const ac = activeCellRef.current;
          // Apply to entire selection range
          const range = selectionRangeRef.current;
          const minR = range ? Math.min(range.start.row, range.end.row) : ac.row;
          const maxR = range ? Math.max(range.start.row, range.end.row) : ac.row;
          const minC = range ? Math.min(range.start.col, range.end.col) : ac.col;
          const maxC = range ? Math.max(range.start.col, range.end.col) : ac.col;
          for (let rr = minR; rr <= maxR; rr++) {
            for (let cc = minC; cc <= maxC; cc++) {
              const cell = sheet.getCell(rr, cc);
              if (!cell.format) cell.format = {};
              (cell.format as any).checkbox = true;
              // If cell is empty or not TRUE/FALSE, default to FALSE
              if (cell.value !== true && cell.value !== false && cell.value !== 'TRUE' && cell.value !== 'FALSE') {
                cell.value = false;
              }
            }
          }
          saveSnapshot();
          setVersion(v => v + 1);
        }
      },

      {
        id: 'EXCEL.INSERT.IMAGE', name: 'Insert Image', handler: (_api, payload: any) => {
          if (!payload?.src) return;
          const sheet = activeSheetRef.current as any;
          const scrollLeft = gridPanelRef.current?.scrollLeft || 0;
          const scrollTop = gridPanelRef.current?.scrollTop || 0;
          const newImg: FloatingImageData = {
            id: 'img_' + Date.now() + Math.random().toString(36).slice(2, 7),
            src: payload.src,
            name: payload.name || 'Image',
            x: Math.max(0, scrollLeft + 80),
            y: Math.max(0, scrollTop + 60),
            width: Number(payload.width) || 260,
            height: Number(payload.height) || 180,
          };
          if (!Array.isArray(sheet.images)) sheet.images = [];
          sheet.images.push(newImg);
          saveSnapshot();
          setVersion(v => v + 1);
          showToast(`Đã chèn ảnh: ${newImg.name}`);
        }
      },

      {
        id: 'EXCEL.INSERT.CHART', name: 'Insert Chart', handler: (_api, payload) => {
          if (!payload?.type) return;
          const sheet = activeSheetRef.current;
          const sr = selectionRangeRef.current;
          const scrollLeft = gridPanelRef.current?.scrollLeft || 0;
          const scrollTop = gridPanelRef.current?.scrollTop || 0;
          const viewportWidth = gridPanelRef.current?.clientWidth || 800;
          const viewportHeight = gridPanelRef.current?.clientHeight || 600;
          const w = 420, h = 290;
          const cx = scrollLeft + (viewportWidth / 2) - (w / 2);
          const cy = scrollTop + (viewportHeight / 2) - (h / 2);

          const isPie = payload.type === 'pie' || payload.type === 'donut';
          const isRadar = payload.type === 'radar';
          const isWaterfall = payload.type === 'waterfall';
          const palette = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

          // Try binding actual labels & numeric series from selected range
          let series: any[] = [];
          let labels: string[] = [];
          let boundFromSelection = false;

          if (sr) {
            const minR = Math.min(sr.start.row, sr.end.row);
            const maxR = Math.max(sr.start.row, sr.end.row);
            const minC = Math.min(sr.start.col, sr.end.col);
            const maxC = Math.max(sr.start.col, sr.end.col);
            const nRows = maxR - minR + 1;
            const nCols = maxC - minC + 1;

            const toNum = (v: any): number | null => {
              if (v === null || v === undefined || v === '') return null;
              if (typeof v === 'number' && Number.isFinite(v)) return v;
              const cleaned = String(v).replace(/,/g, '').trim();
              if (!cleaned) return null;
              const n = Number(cleaned);
              return Number.isFinite(n) ? n : null;
            };

            if (nRows >= 2 && nCols >= 2) {
              const firstRowAllNonNum = Array.from({ length: nCols }, (_, ci) => toNum(sheet.getCell(minR, minC + ci).value))
                .slice(1)
                .every(v => v === null);
              const firstColAllLabels = Array.from({ length: nRows - (firstRowAllNonNum ? 1 : 0) }, (_, ri) => {
                const r = minR + (firstRowAllNonNum ? 1 : 0) + ri;
                return toNum(sheet.getCell(r, minC).value) === null && String(sheet.getCell(r, minC).value ?? '').trim() !== '';
              }).some(Boolean);

              const dataStartR = firstRowAllNonNum ? minR + 1 : minR;
              const dataStartC = firstColAllLabels ? minC + 1 : minC;
              const rowLabels: string[] = [];
              for (let r = dataStartR; r <= maxR; r++) {
                rowLabels.push(firstColAllLabels ? String(sheet.getCell(r, minC).value ?? `R${r}`) : `Dòng ${r - dataStartR + 1}`);
              }
              const parsedSeries: any[] = [];
              for (let c = dataStartC; c <= maxC; c++) {
                const vals: number[] = [];
                let hasAnyNum = false;
                for (let r = dataStartR; r <= maxR; r++) {
                  const num = toNum(sheet.getCell(r, c).value);
                  if (num !== null) hasAnyNum = true;
                  vals.push(num ?? 0);
                }
                if (hasAnyNum) {
                  const name = firstRowAllNonNum
                    ? String(sheet.getCell(minR, c).value ?? getColName(c))
                    : getColName(c);
                  parsedSeries.push({ name, values: vals, color: palette[parsedSeries.length % palette.length] });
                }
              }
              if (parsedSeries.length > 0 && rowLabels.length > 0) {
                labels = rowLabels;
                series = isPie ? [parsedSeries[0]] : parsedSeries;
                boundFromSelection = true;
              }
            } else if (nRows >= 1 && nCols >= 1) {
              const vals: number[] = [];
              const lbls: string[] = [];
              let hasNum = false;
              for (let r = minR; r <= maxR; r++) {
                for (let c = minC; c <= maxC; c++) {
                  const n = toNum(sheet.getCell(r, c).value);
                  if (n !== null) {
                    hasNum = true;
                    vals.push(n);
                    lbls.push(getCellRef(r, c));
                  }
                }
              }
              if (hasNum) {
                labels = lbls;
                series = [{ name: 'Dữ liệu', values: vals, color: palette[0] }];
                boundFromSelection = true;
              }
            }
          }

          if (!boundFromSelection) {
            if (isPie) {
              series = [{ name: 'Dữ liệu', values: [35, 25, 20, 15, 5] }];
              labels = ['Nhóm A', 'Nhóm B', 'Nhóm C', 'Nhóm D', 'Nhóm E'];
            } else if (isRadar) {
              series = [
                { name: 'Quý 1', values: [80, 60, 70, 85, 90, 75], color: '#3B82F6' },
                { name: 'Quý 2', values: [65, 80, 55, 70, 60, 88], color: '#EF4444' },
              ];
              labels = ['Doanh số', 'Chi phí', 'Lợi nhuận', 'KH mới', 'Hài lòng', 'Tăng trưởng'];
            } else if (isWaterfall) {
              series = [{ name: 'Thay đổi', values: [120, 45, -20, 30, -15, 80] }];
              labels = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
            } else {
              series = [
                { name: 'Doanh thu', values: [120, 190, 150, 210, 180, 240], color: '#3B82F6' },
                { name: 'Chi phí',   values: [80,  130, 110, 155, 130, 175], color: '#EF4444' },
                { name: 'Lợi nhuận', values: [40,  60,  40,  55,  50,  65],  color: '#10B981' },
              ];
              labels = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
            }
          }

          const typeNames: Record<string, string> = {
            bar: 'Biểu đồ Cột', line: 'Biểu đồ Đường', area: 'Biểu đồ Vùng',
            pie: 'Biểu đồ Tròn', donut: 'Biểu đồ Donut', scatter: 'Biểu đồ Phân tán',
            radar: 'Biểu đồ Radar', waterfall: 'Biểu đồ Thác nước', column: 'Biểu đồ Cột',
            'bar-horizontal': 'Biểu đồ Ngang', combo: 'Biểu đồ Kết hợp',
          };

          const newChart = {
            id: 'chart_' + Date.now() + Math.random().toString(36).substring(2, 8),
            type: payload.type,
            title: typeNames[payload.type] || 'Biểu đồ',
            x: Math.max(0, cx), y: Math.max(0, cy),
            width: w, height: h,
            series, labels,
            showLegend: true, showGrid: true,
          };

          if (!sheet.charts) sheet.charts = [];
          sheet.charts.push(newChart);
          saveSnapshot();
          setVersion(v => v + 1);
          showToast(boundFromSelection ? 'Đã tạo biểu đồ từ vùng dữ liệu đang chọn.' : 'Đã tạo biểu đồ (dữ liệu mẫu — bấm "Sửa dữ liệu" để chỉnh).');
        }
      },

      {
        id: 'EXCEL.SHEET.RENAME', name: 'Rename Sheet', handler: () => {
          const sheet = activeSheetRef.current;
          setPromptDialog({
            title: 'Nhập tên trang tính mới:',
            defaultValue: sheet.name,
            onConfirm: (newName) => {
              if (newName && newName.trim() !== '') {
                const oldName = sheet.name;
                const trimmedName = newName.trim();
                sheet.name = trimmedName;
                workbookRef.current.sheets.forEach(s => {
                  if (!Array.isArray(s.pivotTables)) return;
                  s.pivotTables.forEach(p => {
                    if (p.sourceSheet === oldName) p.sourceSheet = sheet.id;
                  });
                });
                saveSnapshot();
                setIsModifiedIndicator(true);
                FileEngine.markModified();
                setSheetsVersion(v => v + 1); // trigger tab bar update
              }
            }
          });
        }
      },
      {
        id: 'EXCEL.SHEET.COPY', name: 'Copy Sheet', handler: () => {
          const sheet = activeSheetRef.current;
          const wb = workbookRef.current;
          const clonedSheet = sheet.clone(sheet.name + ' (Copy)');
          wb.sheets.push(clonedSheet);
          setIsModifiedIndicator(true);
          FileEngine.markModified();
          setSheetsVersion(v => v + 1);
          switchSheet(clonedSheet.id);
        }
      },
      {
        id: 'EXCEL.EDIT.FIND', name: 'Find and Replace', handler: () => {
          setFindModal(prev => ({ open: true, replaceMode: false, findText: prev?.findText || '', replaceText: prev?.replaceText || '', matchCase: prev?.matchCase || false }));
        }
      },
      {
        id: 'EXCEL.VIEW.FREEZE_TOP_ROW', name: 'Freeze Top Row', handler: () => {
          setFreezeTopRow(prev => !prev);
        }
      },
      {
        id: 'EXCEL.SHEET.DELETE', name: 'Delete Sheet', handler: (api, payload: any) => {
          const wb = workbookRef.current;
          const curId = activeSheetIdRef.current;
          const targetId = payload?.sheetId || curId;
          if (wb.sheets.length <= 1) {
            setPromptDialog({ title: 'Lỗi', defaultValue: 'Không thể xóa trang tính cuối cùng!', onConfirm: () => { } });
            return;
          }
          setPromptDialog({
            title: 'Xóa trang tính',
            defaultValue: 'Bạn có chắc chắn muốn xóa trang tính này không? Hành động này không thể hoàn tác.',
            isConfirm: true,
            onConfirm: () => {
              const index = wb.sheets.findIndex(s => s.id === targetId);
              if (index === -1) return;
              wb.sheets.splice(index, 1);
              saveSnapshot();
              setIsModifiedIndicator(true);
              FileEngine.markModified();
              setSheetsVersion(v => v + 1);
              if (curId === targetId) {
                const newIndex = Math.max(0, index - 1);
                switchSheet(wb.sheets[newIndex].id);
              }
            }
          });
        }
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo, mergeCellsAndCenter, mergeCellsAcross, mergeCellsOnly, unmergeCells, toggleFormat, currentFormat, cfEngine, workbook, activeSheetId]);

  useEffect(() => {
    KeyboardManager.setEditingState(isEditing);
  }, [isEditing]);

  return (
    <div className="flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden font-sans"
         onClick={() => setContextMenuPos(null)}
         onContextMenu={(e) => {
           // Only show context menu if right clicked inside the grid area
           // Actually, Excel shows different menus for ribbon vs grid. For simplicity, 
           // we'll just intercept it if it's not explicitly stopped.
           e.preventDefault();
           setContextMenuPos({ x: e.clientX, y: e.clientY });
         }}>
      {contextMenuPos && (
        <CellContextMenu 
          x={contextMenuPos.x} 
          y={contextMenuPos.y} 
          onClose={() => setContextMenuPos(null)} 
          fontState={fontState}
          currentFormat={currentFormat}
          activeCell={activeCell}
          activeCellValue={activeSheet.getCellsMap().get(`${activeCell.row},${activeCell.col}`)?.value}
        />
      )}
      {/* Title Bar */}
      <div className="h-8 bg-green-600 text-white flex items-center px-2 shadow-sm shrink-0" style={{ WebkitAppRegion: 'drag' } as any}>
        <div className="flex items-center gap-2">
          <IconExcel size={20} />
          <span className="text-xs font-semibold">
            {isModifiedIndicator ? `${workbookName}* - Talos Excel` : `${workbookName} - Talos Excel`}
          </span>
        </div>
        <div className="ml-4 flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as any}>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 hover:bg-white/20"
            title="Lưu (Ctrl+S)"
            onClick={() => {
              CommandDispatcher.dispatch('EXCEL.FILE.SAVE');
            }}
          >
            <IconSave size={14} />
          </Button>
        </div>

        <div className="ml-auto flex items-center" style={{ WebkitAppRegion: 'no-drag' } as any}>
          <button className="h-8 w-10 hover:bg-white/20 flex items-center justify-center transition-colors" onClick={minimizeWindow}>—</button>
          <button className="h-8 w-10 hover:bg-white/20 flex items-center justify-center transition-colors" onClick={maximizeWindow}>□</button>
          <button className="h-8 w-10 hover:bg-red-500 flex items-center justify-center transition-colors" onClick={handleRequestClose}>✕</button>
        </div>
      </div>

      {/* Ribbon */}
      <div className="bg-card border-b border-border shrink-0">
        <Ribbon tabs={ribbonTabs} activeTab={activeTab} onChange={(tab) => {
          if (tab === 'file') {
            setShowFileMenu(true);
            return;
          }
          setActiveTab(tab);
        }} />

        <div className="flex items-start">
          {activeTab === 'home' && <HomeRibbon
            currentFormat={currentFormat}
            toggleFormat={toggleFormat}
            applyFormat={applyFormat}
            fontState={fontState}
            onFontChange={handleFontChange}
            formatPainterActive={!!formatPainter}
            onFormatPainterToggle={() => {
              if (formatPainter) {
                setFormatPainter(null);
              } else {
                setFormatPainter(currentFormat);
              }
            }}
          />}
          {activeTab === 'insert' && <InsertRibbon />}
          {activeTab === 'page_layout' && (
            <PageLayoutRibbon
              orientation={pageOrientation}
              showGridlines={showGridlines}
              fitToPage={fitToPage}
              printTitles={printTitles}
              printHeader={printHeader}
              printFooter={printFooter}
              showPageBreaks={showPageBreaks}
              printAreaLabel={printArea ? `${getCellRef(Math.min(printArea.start.row, printArea.end.row), Math.min(printArea.start.col, printArea.end.col))}:${getCellRef(Math.max(printArea.start.row, printArea.end.row), Math.max(printArea.start.col, printArea.end.col))}` : ''}
              onToggleOrientation={() => {
                setPageOrientation(prev => (prev === 'portrait' ? 'landscape' : 'portrait'));
                showToast(`Hướng trang: ${pageOrientation === 'portrait' ? 'Khổ ngang (Landscape)' : 'Khổ dọc (Portrait)'}`);
              }}
              onToggleGridlines={() => setShowGridlines(prev => !prev)}
              onToggleFitToPage={() => {
                setFitToPage(prev => !prev);
                showToast(!fitToPage ? 'Đã bật Fit to Page khi in.' : 'Đã tắt Fit to Page.');
              }}
              onTogglePrintTitles={() => {
                setPrintTitles(prev => {
                  showToast(!prev ? 'Đã bật lặp dòng tiêu đề 1 trên mỗi trang in.' : 'Đã tắt lặp dòng tiêu đề.');
                  return !prev;
                });
              }}
              onChangePrintHeader={(val) => setPrintHeader(val)}
              onChangePrintFooter={(val) => setPrintFooter(val)}
              onTogglePageBreaks={() => {
                setShowPageBreaks(prev => {
                  showToast(!prev ? 'Đã bật xem trước ngắt trang (đường nét đứt xanh).' : 'Đã tắt xem trước ngắt trang.');
                  return !prev;
                });
              }}
              onSetPrintArea={() => {
                if (selectionRange) {
                  setPrintArea(selectionRange);
                  showToast('Đã đặt vùng in từ vùng chọn.');
                } else {
                  setPrintArea({ start: activeCell, end: activeCell });
                  showToast(`Đã đặt vùng in: ${getCellRef(activeCell.row, activeCell.col)}`);
                }
              }}
              onClearPrintArea={() => {
                setPrintArea(null);
                showToast('Đã xóa vùng in.');
              }}
            />
          )}
          {activeTab === 'formulas' && (
            <FormulasRibbon
              showFormulas={showFormulas}
              namedRangesCount={namedRanges.length}
              onToggleShowFormulas={() => setShowFormulas(prev => !prev)}
              onOpenNameManager={() => {
                const defaultRef = selectionRange
                  ? `${getCellRef(Math.min(selectionRange.start.row, selectionRange.end.row), Math.min(selectionRange.start.col, selectionRange.end.col))}:${getCellRef(Math.max(selectionRange.start.row, selectionRange.end.row), Math.max(selectionRange.start.col, selectionRange.end.col))}`
                  : getCellRef(activeCell.row, activeCell.col);
                setNewRangeRef(defaultRef);
                setNewRangeName('');
                setNameManagerOpen(true);
              }}
              onInsertQuickFormula={(fnName) => {
                if (isSheetProtected) {
                  showToast('Trang tính đang bị khóa.');
                  return;
                }
                let formula = `=${fnName}()`;
                if (fnName === 'IF') formula = `=IF(A1>0,"Đạt","Chưa đạt")`;
                else if (fnName === 'VLOOKUP') formula = `=VLOOKUP(A1,B1:D10,2,FALSE)`;
                else if (selectionRange && (selectionRange.start.row !== selectionRange.end.row || selectionRange.start.col !== selectionRange.end.col)) {
                  const r1 = Math.min(selectionRange.start.row, selectionRange.end.row);
                  const r2 = Math.max(selectionRange.start.row, selectionRange.end.row);
                  const c1 = Math.min(selectionRange.start.col, selectionRange.end.col);
                  const c2 = Math.max(selectionRange.start.col, selectionRange.end.col);
                  formula = `=${fnName}(${getCellRef(r1, c1)}:${getCellRef(r2, c2)})`;
                  setActiveCell({ row: r2 + 1, col: c1 });
                  setFormulaBarText(formula);
                  updateCell(r2 + 1, c1, formula, true);
                  return;
                }
                setFormulaBarText(formula);
                setIsEditing(true);
                setTimeout(() => {
                  const el = document.getElementById(`cell-input-${activeCell.row}-${activeCell.col}`) as HTMLInputElement | null;
                  el?.focus();
                }, 0);
              }}
            />
          )}
          {activeTab === 'data' && (
            <DataRibbon
              onImportCsv={() => {
                if (!canEditSheet()) return;
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.csv,.tsv,.txt';
                input.onchange = (e) => {
                  const file = (e.target as HTMLInputElement).files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const text = typeof reader.result === 'string' ? reader.result : '';
                    if (!text) return;
                    const delim = file.name.toLowerCase().endsWith('.tsv') ? '\t' : CsvParser.detectDelimiter(text);
                    const rows = CsvParser.parseToRows(text, delim);
                    calcEngine.setWorkbook(workbookRef.current);
                    rows.forEach((cols, rIdx) => {
                      cols.forEach((val, cIdx) => {
                        calcEngine.updateCell(activeSheet, activeCell.row + rIdx, activeCell.col + cIdx, val);
                      });
                    });
                    saveSnapshot();
                    setVersion(v => v + 1);
                    showToast(`Đã nhập ${rows.length} dòng từ ${file.name}`);
                  };
                  reader.readAsText(file, 'utf-8');
                };
                input.click();
              }}
              onRemoveDuplicates={() => {
                if (isSheetProtected) {
                  showToast('Trang tính đang bị khóa.');
                  return;
                }
                const sr = selectionRange || { start: activeCell, end: activeCell };
                const minR = Math.min(sr.start.row, sr.end.row);
                const maxR = Math.max(sr.start.row, sr.end.row);
                const minC = Math.min(sr.start.col, sr.end.col);
                const maxC = Math.max(sr.start.col, sr.end.col);
                const seen = new Set<string>();
                const keptRows: string[][] = [];
                let removed = 0;
                for (let r = minR; r <= maxR; r++) {
                  const vals: string[] = [];
                  for (let c = minC; c <= maxC; c++) {
                    vals.push(String(activeSheet.getCell(r, c).value ?? ''));
                  }
                  const key = vals.join('\u0001');
                  if (seen.has(key) && vals.some(v => v !== '')) {
                    removed++;
                  } else {
                    seen.add(key);
                    keptRows.push(vals);
                  }
                }
                calcEngine.setWorkbook(workbook);
                for (let r = minR; r <= maxR; r++) {
                  const rowVals = keptRows[r - minR];
                  for (let c = minC; c <= maxC; c++) {
                    calcEngine.updateCell(activeSheet, r, c, rowVals ? rowVals[c - minC] : '');
                  }
                }
                saveSnapshot();
                setVersion(v => v + 1);
                showToast(`Đã xóa ${removed} dòng trùng lặp.`);
              }}
              onTextToColumns={() => { if (!canEditSheet()) return; setTextToColsOpen(true); }}
              onOpenDataValidation={() => {
                if (!canEditSheet()) return;
                const cell = activeSheet.getCell(activeCell.row, activeCell.col);
                const fmt = cell.format as any;
                const existingRule = fmt?.validation;
                if (existingRule) {
                  setValidationType(existingRule.type || 'list');
                  setValidationInput(Array.isArray(existingRule.list) ? existingRule.list.join(', ') : '');
                  setValidationMin(existingRule.min !== undefined ? String(existingRule.min) : '');
                  setValidationMax(existingRule.max !== undefined ? String(existingRule.max) : '');
                  setValidationAllowBlank(existingRule.allowBlank !== false);
                  setValidationErrorTitle(existingRule.errorTitle || '');
                  setValidationErrorMsg(existingRule.errorMessage || '');
                } else {
                  const existingList: string[] = Array.isArray(fmt?.validationList) ? fmt.validationList : [];
                  setValidationType('list');
                  setValidationInput(existingList.join(', '));
                  setValidationMin('');
                  setValidationMax('');
                  setValidationAllowBlank(true);
                  setValidationErrorTitle('');
                  setValidationErrorMsg('');
                }
                setValidationOpen(true);
              }}
              pivotCount={(activeSheet.pivotTables || []).length}
              onRefreshPivots={refreshActiveSheetPivots}
            />
          )}
          {activeTab === 'review' && (
            <ReviewRibbon
              isSheetProtected={isSheetProtected}
              activeCellHasNote={Boolean((activeSheet.getCell(activeCell.row, activeCell.col).format as any)?.note)}
              onEditCellNote={() => {
                if (!canEditSheet()) return;
                const existing = (activeSheet.getCell(activeCell.row, activeCell.col).format as any)?.note || '';
                setNoteInput(existing);
                setNoteModalOpen(true);
              }}
              onDeleteCellNote={() => {
                if (!canEditSheet()) return;
                const cell = activeSheet.getCell(activeCell.row, activeCell.col);
                if (cell.format && (cell.format as any).note) {
                  delete (cell.format as any).note;
                  saveSnapshot();
                  setVersion(v => v + 1);
                  showToast('Đã xóa ghi chú.');
                }
              }}
              onToggleProtectSheet={() => {
                setIsSheetProtected(prev => {
                  const next = !prev;
                  showToast(next ? 'Đã khóa trang tính (Chỉ đọc).' : 'Đã mở khóa trang tính.');
                  return next;
                });
              }}
            />
          )}
          {activeTab === 'view' && (
            <ViewRibbon
              freezePanesAt={freezePanesAt}
              showGridlines={showGridlines}
              formulaBarVisible={formulaBarVisible}
              zoom={zoom}
              onToggleFreezePanes={() => {
                setFreezePanesAt(prev => {
                  if (prev) {
                    setFreezeTopRow(false);
                    showToast('Đã bỏ cố định khung.');
                    return null;
                  }
                  const pos = { row: activeCell.row, col: activeCell.col };
                  if (pos.row >= 2) setFreezeTopRow(true);
                  showToast(`Đã cố định khung tại ${getCellRef(pos.row, pos.col)}.`);
                  return pos;
                });
              }}
              onToggleGridlines={() => setShowGridlines(prev => !prev)}
              onToggleFormulaBar={() => setFormulaBarVisible(prev => !prev)}
              onSetZoom={(z) => setZoom(z)}
            />
          )}
          {activeTab === 'ai' && <AIRibbon 
            isPanelOpen={isAIPanelOpen} 
            onPanelToggle={() => setIsAIPanelOpen(!isAIPanelOpen)} 
            isTranslateOpen={isTranslateOpen}
            onTranslateToggle={() => setIsTranslateOpen(!isTranslateOpen)} 
            onAskAI={(msg) => {
              setIsAIPanelOpen(true);
              setAiInitialMessage(msg);
              // Clear initial message after a short delay so it can be re-triggered
              setTimeout(() => setAiInitialMessage(undefined), 100);
            }} 
          />}
        </div>
      </div>

      {/* Formula Bar */}
      {formulaBarVisible && (
        <div className="h-8 border-b border-border bg-card flex items-center px-2 shrink-0">
          <div className="w-20 border border-border px-2 text-sm h-6 flex items-center bg-background">{getCellRef(activeCell.row, activeCell.col)}</div>
          <div 
            className="w-8 flex justify-center text-slate-700 hover:text-green-700 hover:bg-slate-100 cursor-pointer border-r border-border pr-2 mx-2 italic font-serif transition-colors"
            onClick={() => CommandDispatcher.dispatch('EXCEL.VIEW.OPEN_INSERT_FUNCTION')}
            title="Chèn hàm"
          >
            fx
          </div>
          <input
            type="text"
            value={formulaBarText}
            onChange={handleFormulaBarChange}
            onFocus={() => setIsEditing(true)}
            onBlur={() => {
              setIsEditing(false);
              commitCellEdit(activeCell.row, activeCell.col);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setIsEditing(false);
                if (!commitCellEdit(activeCell.row, activeCell.col)) return;
                const nextRow = Math.min(rowCount, activeCell.row + 1);
                handleCellClickWithFont(nextRow, activeCell.col);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                if (editingInitialValRef.current !== null) {
                  const orig = editingInitialValRef.current;
                  editingInitialValRef.current = null;
                  updateCell(activeCell.row, activeCell.col, orig, false);
                  setFormulaBarText(orig);
                }
                setIsEditing(false);
              }
            }}
            className="flex-1 bg-background border border-border h-6 px-2 text-sm outline-none focus:border-green-500"
          />
        </div>
      )}
      {(activeSheet.pivotTables || []).length > 0 && (
        <div className="h-7 border-b border-blue-200 bg-blue-50/80 flex items-center justify-between px-3 text-[11px] text-blue-900 shrink-0">
          <div className="flex items-center gap-2 truncate">
            <span className="font-semibold">📊 PivotTable động ({activeSheet.pivotTables.length})</span>
            <span className="text-blue-700 truncate">
              Nguồn: {activeSheet.pivotTables.map(p => `${workbook.sheets.find(s => s.id === p.sourceSheet || s.name === p.sourceSheet)?.name || p.sourceSheet}!${p.sourceRange}`).join(', ')}
            </span>
          </div>
          <button
            onClick={refreshActiveSheetPivots}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors shrink-0"
            title="Đọc lại vùng nguồn và tính toán lại toàn bộ PivotTable"
          >
            <RefreshCw size={11} />
            Làm mới Pivot (Refresh)
          </button>
        </div>
      )}
      <div>

        {insertTableState.show && (() => {
          const r = insertTableState.range;
          const minR = Math.min(r.start.row, r.end.row);
          const maxR = Math.max(r.start.row, r.end.row);
          const minC = Math.min(r.start.col, r.end.col);
          const maxC = Math.max(r.start.col, r.end.col);
          const defaultRangeStr = `$${getColName(minC)}$${minR}:$${getColName(maxC)}$${maxR}`;

          const getColIndex = (colName: string) => {
            let index = 0;
            for (let i = 0; i < colName.length; i++) {
              index = index * 26 + colName.charCodeAt(i) - 64;
            }
            return index;
          };

          const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const form = e.currentTarget;
            const hasHeaders = (form.elements.namedItem('hasHeaders') as HTMLInputElement).checked;
            const rangeStr = (form.elements.namedItem('rangeStr') as HTMLInputElement).value;
            
            let finalRange = r;
            const match = rangeStr.match(/\$?([a-zA-Z]+)\$?(\d+):\$?([a-zA-Z]+)\$?(\d+)/i);
            if (match) {
               const c1 = getColIndex(match[1].toUpperCase());
               const r1 = parseInt(match[2]);
               const c2 = getColIndex(match[3].toUpperCase());
               const r2 = parseInt(match[4]);
               finalRange = { start: { row: r1, col: c1 }, end: { row: r2, col: c2 } };
            }

            setInsertTableState({ show: false, style: null, range: null });
            CommandDispatcher.dispatch('EXCEL.TABLE.FORMAT_AS_TABLE', { 
              style: insertTableState.style,
              range: finalRange,
              hasHeaders,
              isInsertTable: true
            });
          };

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
              <div className="bg-white p-5 rounded shadow-[0_4px_24px_rgba(0,0,0,0.15)] w-[360px] font-sans border border-slate-200">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-[16px] font-semibold text-[#107C41]">Tạo Bảng</h3>
                    <button type="button" onClick={() => setInsertTableState({ show: false, style: null, range: null })} className="text-slate-400 hover:text-slate-600">
                        <X size={18} />
                    </button>
                </div>
                <form onSubmit={onSubmit}>
                  <div className="mb-4">
                    <label className="block text-[13px] mb-2 text-slate-800">Dữ liệu cho bảng của bạn nằm trong vùng sau:</label>
                    <input type="text" name="rangeStr" defaultValue={defaultRangeStr} className="w-full border border-slate-300 bg-white rounded px-2 py-1 outline-none text-[13px] text-slate-700 font-mono focus:border-[#107C41]" />
                  </div>
                  <div className="mb-6 flex items-center gap-2">
                    <input type="checkbox" id="hasHeaders" name="hasHeaders" defaultChecked className="w-3.5 h-3.5 cursor-pointer accent-[#107C41]" />
                    <label htmlFor="hasHeaders" className="text-[13px] text-slate-800 cursor-pointer select-none">Bảng của tôi có tiêu đề</label>
                  </div>
                  <div className="flex justify-end gap-2 mt-2">
                    <button type="submit" className="px-5 py-1.5 bg-[#107C41] hover:bg-[#0c5c30] text-white rounded text-[13px] min-w-[70px] shadow-sm">OK</button>
                    <button type="button" onClick={() => setInsertTableState({ show: false, style: null, range: null })} className="px-5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded text-[13px] min-w-[70px] shadow-sm">Hủy bỏ</button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}

        {formatAsTableState.show && (() => {
          const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const form = e.currentTarget;
            const rows = parseInt((form.elements.namedItem('rows') as HTMLInputElement).value) || 3;
            const cols = parseInt((form.elements.namedItem('cols') as HTMLInputElement).value) || 3;
            const ac = activeCellRef.current;
            setFormatAsTableState({ show: false, style: null });
            CommandDispatcher.dispatch('EXCEL.TABLE.FORMAT_AS_TABLE', { 
              style: formatAsTableState.style,
              range: { start: ac, end: { row: ac.row + rows - 1, col: ac.col + cols - 1 } }
            });
          };

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
              <div className="bg-white p-6 rounded shadow-xl w-[300px]">
                <h3 className="text-lg font-semibold mb-4">Tạo Bảng</h3>
                <form onSubmit={onSubmit}>
                  <div className="mb-4">
                    <label className="block text-sm mb-1 text-slate-700">Số cột (Columns):</label>
                    <input type="number" name="cols" defaultValue={3} min={1} className="w-full border border-slate-300 rounded px-2 py-1 outline-none focus:border-blue-500" />
                  </div>
                  <div className="mb-6">
                    <label className="block text-sm mb-1 text-slate-700">Số hàng (Rows):</label>
                    <input type="number" name="rows" defaultValue={4} min={2} className="w-full border border-slate-300 rounded px-2 py-1 outline-none focus:border-blue-500" />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setFormatAsTableState({ show: false, style: null })} className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 rounded text-sm text-slate-800">Hủy</button>
                    <button type="submit" className="px-4 py-1.5 bg-[#107C41] hover:bg-[#0c5c30] text-white rounded text-sm">Tạo</button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Main Grid Canvas - Two-panel layout for proper sticky row numbers */}
      <div className="flex-1 flex overflow-hidden bg-background">

        {/* LEFT PANEL: Row numbers - never scrolls horizontally */}
        <div className="flex-shrink-0 flex flex-col bg-card border-r border-border" style={{ width: 40 }}>
          {/* Corner cell - click selects all */}
          <div
            className="border-b border-border bg-card hover:bg-slate-200 cursor-pointer flex items-end justify-end p-1 select-none"
            style={{ height: 28, minHeight: 28 }}
            title="Chọn tất cả (Ctrl+A)"
            onClick={() => CommandDispatcher.dispatch('EXCEL.SELECT.ALL')}
          >
            <div className="w-0 h-0 border-b-[6px] border-l-[6px] border-b-slate-400 border-l-transparent" />
          </div>
          {/* Row number list - synced vertically with grid panel */}
          <div ref={rowNumPanelRef} className="overflow-hidden flex-1 relative" style={{ zoom }}>
            {Array.from({ length: rowCount }).map((_, rIndex) => {
              const r = rIndex + 1;
              if (activeSheet.hiddenRows?.has(r) || rowHeights[r] === 0) return null;
              const h = rowHeights[r] ?? 24;
              const isRowFrozen = (freezeTopRow && r === 1) || Boolean(freezePanesAt && r < freezePanesAt.row);
              let frozenTop = 0;
              if (isRowFrozen) {
                for (let rr = 1; rr < r; rr++) {
                  if (!activeSheet.hiddenRows?.has(rr) && rowHeights[rr] !== 0) frozenTop += (rowHeights[rr] ?? 24);
                }
              }
              const isRowSel = selectionRange
                ? r >= Math.min(selectionRange.start.row, selectionRange.end.row) && r <= Math.max(selectionRange.start.row, selectionRange.end.row)
                : r === activeCell.row;
              return (
                <div
                  key={r}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (!commitCellEdit(activeCellRef.current.row, activeCellRef.current.col)) return;
                    setIsEditing(false);
                    if (e.shiftKey) {
                      setSelectionRange(prev => ({ start: prev?.start || { row: activeCell.row, col: 1 }, end: { row: r, col: colCount } }));
                    } else {
                      setActiveCell({ row: r, col: 1 });
                      setSelectionRange({ start: { row: r, col: 1 }, end: { row: r, col: colCount } });
                    }
                  }}
                  className={`border-b border-border text-center text-xs hover:bg-slate-100 cursor-pointer relative select-none flex items-center justify-center ${isRowSel ? 'bg-green-50 text-green-700 font-semibold' : 'text-slate-500 bg-card'}`}
                  style={{
                    height: h, minHeight: h,
                    ...(isRowFrozen ? { position: 'sticky', top: frozenTop, zIndex: 30 } : {}),
                  }}
                >
                  {r}
                  <div
                    className="absolute bottom-0 left-0 w-full h-1 cursor-row-resize hover:bg-green-500 z-20"
                    onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setResizingRow({ index: r, startY: e.clientY, startHeight: h }); }}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANEL: Column headers (fixed top) + Cell body (scrollable) */}
        <div className="flex-1 flex flex-col overflow-hidden">

          {/* Column header strip - never scrolls vertically, synced horizontally */}
          <div ref={colHeaderRef} className="overflow-hidden flex-shrink-0" style={{ zoom }}>
            <table className="border-collapse text-sm select-none">
              <thead>
                <tr>
                  {Array.from({ length: colCount }).map((_, i) => {
                    const c = i + 1;
                    const width = colWidths[c] ?? 96;
                    if (width === 0) return null;
                    const isColFrozen = Boolean(freezePanesAt && c < freezePanesAt.col);
                    let frozenLeft = 0;
                    if (isColFrozen) {
                      for (let cc = 1; cc < c; cc++) {
                        if (colWidths[cc] !== 0) frozenLeft += (colWidths[cc] ?? 96);
                      }
                    }
                    const isColSel = selectionRange
                      ? c >= Math.min(selectionRange.start.col, selectionRange.end.col) && c <= Math.max(selectionRange.start.col, selectionRange.end.col)
                      : c === activeCell.col;
                    return (
                      <th
                        key={i}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          if (!commitCellEdit(activeCellRef.current.row, activeCellRef.current.col)) return;
                          setIsEditing(false);
                          if (e.shiftKey) {
                            setSelectionRange(prev => ({ start: prev?.start || { row: 1, col: activeCell.col }, end: { row: rowCount, col: c } }));
                          } else {
                            setActiveCell({ row: 1, col: c });
                            setSelectionRange({ start: { row: 1, col: c }, end: { row: rowCount, col: c } });
                          }
                        }}
                        className={`bg-card border border-border font-normal py-1 z-10 text-center hover:bg-slate-100 cursor-pointer relative ${isColSel ? 'bg-green-50 text-green-700 font-semibold' : ''}`}
                        style={{
                          width, minWidth: width, maxWidth: width,
                          ...(isColFrozen ? { position: 'sticky', left: frozenLeft, zIndex: 30 } : {}),
                        }}
                      >
                        {getColName(c)}
                        <div
                          className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-green-500 z-20"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setResizingCol({ index: c, startX: e.clientX, startWidth: width }); }}
                        />
                      </th>
                    );
                  })}
                </tr>
              </thead>
            </table>
          </div>

          {/* Cell body - scrolls freely in both directions */}
          <div
            ref={gridPanelRef}
            className={`flex-1 overflow-auto relative ${drawMode === 'erase' ? 'cursor-cell' : drawMode ? 'cursor-crosshair' : ''}`}
            onScroll={handleGridScroll}
            style={{ zoom }}
          >
            <FloatingShapesLayer 
              shapes={activeSheet.shapes || []} 
              zoom={zoom} 
              onUpdateShape={(id, updates) => {
                if (!canEditSheet()) return;
                const shape = activeSheet.shapes?.find(s => s.id === id);
                if (shape) {
                  Object.assign(shape, updates);
                  setVersion(v => v + 1);
                }
              }}
              onCommit={saveSnapshot}
              onDeleteShape={(id) => {
                if (!canEditSheet()) return;
                if (activeSheet.shapes) {
                  activeSheet.shapes = activeSheet.shapes.filter(s => s.id !== id);
                  saveSnapshot();
                  setVersion(v => v + 1);
                }
              }}
            />
            <FloatingImagesLayer
              images={(activeSheet as any).images || []}
              zoom={zoom}
              onUpdateImage={(id, updates) => {
                if (!canEditSheet()) return;
                const imgs: FloatingImageData[] = (activeSheet as any).images || [];
                const img = imgs.find(i => i.id === id);
                if (img) {
                  Object.assign(img, updates);
                  setVersion(v => v + 1);
                }
              }}
              onCommit={saveSnapshot}
              onDeleteImage={(id) => {
                if (!canEditSheet()) return;
                if (Array.isArray((activeSheet as any).images)) {
                  (activeSheet as any).images = (activeSheet as any).images.filter((i: FloatingImageData) => i.id !== id);
                  saveSnapshot();
                  setVersion(v => v + 1);
                }
              }}
            />
            <FloatingChartLayer
              charts={activeSheet.charts || []}
              zoom={zoom}
              onUpdateChart={(id, updates) => {
                if (!canEditSheet()) return;
                const chart = activeSheet.charts?.find(c => c.id === id);
                if (chart) { Object.assign(chart, updates); setVersion(v => v + 1); }
              }}
              onCommit={saveSnapshot}
              onDeleteChart={(id) => {
                if (!canEditSheet()) return;
                if (activeSheet.charts) {
                  activeSheet.charts = activeSheet.charts.filter(c => c.id !== id);
                  saveSnapshot(); setVersion(v => v + 1);
                }
              }}
            />
            <table className="border-collapse text-sm select-none border-b border-r border-border cursor-cell">
              <tbody>
                {(() => {
                  // Precompute CF Context once per render to prevent O(N^2) lag
                  const rangeCache = new Map<string, any[]>();
                  const cfContext: CFContext = {
                    getCellValue: (row, col) => activeSheet.getCell(row, col).value,
                    getRangeValues: (appliesTo) => {
                      if (rangeCache.has(appliesTo)) return rangeCache.get(appliesTo)!;
                      const result: any[] = [];
                      const parts = appliesTo.split(':');
                      const startC = getCellRefCoords(parts[0].replace(/\$/g, ''));
                      const endC = parts[1] ? getCellRefCoords(parts[1].replace(/\$/g, '')) : startC;
                      if (startC && endC) {
                        const r1 = Math.min(startC.row, endC.row);
                        const r2 = Math.max(startC.row, endC.row);
                        const c1 = Math.min(startC.col, endC.col);
                        const c2 = Math.max(startC.col, endC.col);
                        for (let rr = r1; rr <= r2; rr++) {
                          for (let cc = c1; cc <= c2; cc++) {
                            const val = activeSheet.getCell(rr, cc).value;
                            if (val !== undefined && val !== '') result.push(val);
                          }
                        }
                      } else {
                        for (let rr = 1; rr <= rowCount; rr++) {
                          for (let cc = 1; cc <= colCount; cc++) {
                            const val = activeSheet.getCell(rr, cc).value;
                            if (val !== undefined && val !== '') result.push(val);
                          }
                        }
                      }
                      rangeCache.set(appliesTo, result);
                      return result;
                    },
                    evalFormula: (f) => parser.parseAndEvaluate(f, (ref) => engineRef.current.getCellValue(activeSheet, ref))
                  };

                  const frozenRowTops: Record<number, number> = {};
                  if (freezeTopRow || freezePanesAt) {
                    let topAcc = 0;
                    const maxFreezeR = Math.max(freezeTopRow ? 1 : 0, freezePanesAt ? freezePanesAt.row - 1 : 0);
                    for (let rr = 1; rr <= maxFreezeR; rr++) {
                      if (activeSheet.hiddenRows?.has(rr) || rowHeights[rr] === 0) continue;
                      frozenRowTops[rr] = topAcc;
                      topAcc += (rowHeights[rr] ?? 24);
                    }
                  }
                  const frozenColLefts: Record<number, number> = {};
                  if (freezePanesAt) {
                    let leftAcc = 0;
                    for (let cc = 1; cc < freezePanesAt.col; cc++) {
                      if (colWidths[cc] === 0) continue;
                      frozenColLefts[cc] = leftAcc;
                      leftAcc += (colWidths[cc] ?? 96);
                    }
                  }

                  const pageBreakRows = new Set<number>();
                  const pageBreakCols = new Set<number>();
                  if (showPageBreaks) {
                    const maxPageH = pageOrientation === 'landscape' ? 680 : 960;
                    const maxPageW = pageOrientation === 'landscape' ? 980 : 700;
                    let accH = 0;
                    for (let rr = 1; rr <= rowCount; rr++) {
                      if (activeSheet.hiddenRows?.has(rr) || rowHeights[rr] === 0) continue;
                      const h = rowHeights[rr] ?? 24;
                      if (accH > 0 && accH + h > maxPageH) {
                        pageBreakRows.add(rr - 1);
                        accH = h;
                      } else {
                        accH += h;
                      }
                    }
                    let accW = 0;
                    for (let cc = 1; cc <= colCount; cc++) {
                      if (colWidths[cc] === 0) continue;
                      const w = colWidths[cc] ?? 96;
                      if (accW > 0 && accW + w > maxPageW) {
                        pageBreakCols.add(cc - 1);
                        accW = w;
                      } else {
                        accW += w;
                      }
                    }
                  }

                  return Array.from({ length: rowCount }).map((_, rIndex) => {
                    const r = rIndex + 1;
                    if (activeSheet.hiddenRows?.has(r) || rowHeights[r] === 0) return null;
                    const isRowFrozen = (freezeTopRow && r === 1) || Boolean(freezePanesAt && r < freezePanesAt.row);
                    return (
                      <tr
                        key={r}
                        className={isRowFrozen ? 'bg-white shadow-sm' : undefined}
                        style={isRowFrozen ? { position: 'sticky', top: frozenRowTops[r] ?? 0, zIndex: 30 } : undefined}
                      >
                        {Array.from({ length: colCount }).map((_, cIndex) => {
                          const c = cIndex + 1;
                          if (colWidths[c] === 0) return null;

                          const mergedArea = (activeSheet.mergedCells || []).find(m => r >= m.start.row && r <= m.end.row && c >= m.start.col && c <= m.end.col);

                          if (mergedArea && (mergedArea.start.row !== r || mergedArea.start.col !== c)) {
                            return null;
                          }

                          const rowSpan = mergedArea ? mergedArea.end.row - mergedArea.start.row + 1 : 1;
                          const colSpan = mergedArea ? mergedArea.end.col - mergedArea.start.col + 1 : 1;

                          let cellW = 0;
                          for (let i = c; i < c + colSpan; i++) cellW += (colWidths[i] ?? 96);
                          let cellH = 0;
                          for (let i = r; i < r + rowSpan; i++) cellH += rowHeights[i] ?? 24;

                          const activeTable = activeSheet.tables?.find(t => r >= t.range.start.row && r <= t.range.end.row && c >= t.range.start.col && c <= t.range.end.col);
                          const isTableHeader = activeTable?.hasHeaders && r === activeTable.range.start.row;

                          const isActive = activeCell.row >= (mergedArea?.start.row || r) && activeCell.row <= (mergedArea?.end.row || r) &&
                            activeCell.col >= (mergedArea?.start.col || c) && activeCell.col <= (mergedArea?.end.col || c);

                          const cell = activeSheet.getCell(r, c);
                          const displayVal = showFormulas && cell.formula ? cell.formula : formatCellDisplay(cell.value, cell.format);
                          const cellNote: string | undefined = (cell.format as any)?.note;
                          const validationList: string[] | undefined = (cell.format as any)?.validationList;
                          const isSelected = isCellSelected(r, c) || (mergedArea && isCellSelected(mergedArea.start.row, mergedArea.start.col));

                          let boxShadow = '';
                          if (isSelected) {
                            let minR, maxR, minC, maxC;
                            if (selectionRange) {
                              minR = Math.min(selectionRange.start.row, selectionRange.end.row);
                              maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
                              minC = Math.min(selectionRange.start.col, selectionRange.end.col);
                              maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
                            } else {
                              minR = maxR = activeCell.row;
                              minC = maxC = activeCell.col;
                            }
                            if (r === minR) boxShadow += 'inset 0 2px 0 0 #22c55e, ';
                            if (r + rowSpan - 1 === maxR) boxShadow += 'inset 0 -2px 0 0 #22c55e, ';
                            if (c === minC) boxShadow += 'inset 2px 0 0 0 #22c55e, ';
                            if (c + colSpan - 1 === maxC) boxShadow += 'inset -2px 0 0 0 #22c55e, ';
                          }

                          let formulaHighlightBg: string | undefined;
                          // Highlight formula ranges
                          if (isActive && formulaRanges.length > 0 && !(r === activeCell.row && c === activeCell.col)) {
                            for (const fr of formulaRanges) {
                              if (r >= fr.minR && r <= fr.maxR && c >= fr.minC && c <= fr.maxC) {
                                if (r === fr.minR) boxShadow += `inset 0 2px 0 0 ${fr.color}, `;
                                if (r === fr.maxR) boxShadow += `inset 0 -2px 0 0 ${fr.color}, `;
                                if (c === fr.minC) boxShadow += `inset 2px 0 0 0 ${fr.color}, `;
                                if (c === fr.maxC) boxShadow += `inset -2px 0 0 0 ${fr.color}, `;
                                formulaHighlightBg = `${fr.color}15`;
                                break;
                              }
                            }
                          }

                          if (boxShadow) boxShadow = boxShadow.slice(0, -2);

                          const cfStyleResult = cfEngine.evaluateCell(r, c, displayVal, cfContext);

                          const cellStyle: any = {
                            fontWeight: cfStyleResult?.bold ? 'bold' : (cell.format?.fontWeight || 'normal'),
                            fontStyle: cfStyleResult?.italic ? 'italic' : (cell.format?.fontStyle || 'normal'),
                            textDecoration: cfStyleResult?.strikethrough ? 'line-through' : (cfStyleResult?.underline ? 'underline' : (cell.format?.textDecoration || 'none')),
                            textAlign: cell.format?.textAlign || 'left',
                            verticalAlign: cell.format?.verticalAlign || 'middle',
                            fontFamily: cell.format?.fontFamily || 'Calibri, sans-serif',
                            fontSize: cell.format?.fontSize ? `${cell.format?.fontSize}pt` : '11pt',
                            color: cfStyleResult?.fontColor || cell.format?.color || '#000000',
                            backgroundColor: formulaHighlightBg || cfStyleResult?.backgroundColor || (cell.format?.backgroundColor && cell.format.backgroundColor !== 'transparent' ? cell.format.backgroundColor : undefined),
                            whiteSpace: cell.format?.whiteSpace || 'nowrap',
                            wordWrap: cell.format?.whiteSpace === 'normal' ? 'break-word' : 'normal',
                          };

                          if (cfStyleResult?.borders) {
                            const b = cfStyleResult.borders;
                            if (b.top) cellStyle.borderTop = b.top;
                            if (b.bottom) cellStyle.borderBottom = b.bottom;
                            if (b.left) cellStyle.borderLeft = b.left;
                            if (b.right) cellStyle.borderRight = b.right;
                          } else if (cell.format?.borders) {
                            const b = cell.format.borders;
                            if (b.top) cellStyle.borderTop = b.top;
                            if (b.bottom) cellStyle.borderBottom = b.bottom;
                            if (b.left) cellStyle.borderLeft = b.left;
                            if (b.right) cellStyle.borderRight = b.right;
                          }

                          if (clipboardState) {
                            const cbRange = clipboardState.range;
                            const minR = Math.min(cbRange.start.row, cbRange.end.row);
                            const maxR = Math.max(cbRange.start.row, cbRange.end.row);
                            const minC = Math.min(cbRange.start.col, cbRange.end.col);
                            const maxC = Math.max(cbRange.start.col, cbRange.end.col);
                            if (r >= minR && r <= maxR && c >= minC && c <= maxC) {
                              const dash = clipboardState.type === 'cut' ? '2px dashed #ef4444' : '2px dashed #22c55e';
                              if (r === minR) cellStyle.borderTop = dash;
                              if (r + rowSpan - 1 === maxR) cellStyle.borderBottom = dash;
                              if (c === minC) cellStyle.borderLeft = dash;
                              if (c + colSpan - 1 === maxC) cellStyle.borderRight = dash;
                            }
                          }

                          if (showPageBreaks) {
                            if (pageBreakRows.has(r + rowSpan - 1)) {
                              cellStyle.borderBottom = '2px dashed #2563eb';
                            }
                            if (pageBreakCols.has(c + colSpan - 1)) {
                              cellStyle.borderRight = '2px dashed #2563eb';
                            }
                          }

                          return (
                            <td
                              key={c}
                              rowSpan={rowSpan > 1 ? rowSpan : undefined}
                              colSpan={colSpan > 1 ? colSpan : undefined}
                              onMouseDown={(e) => { handleCellClickWithFont(r, c, true); }}
                              onMouseEnter={() => {
                                if (fillDrag) {
                                  setFillDrag(prev => prev ? { ...prev, targetRow: r, targetCol: c } : null);
                                } else {
                                  handleCellMouseEnter(r, c);
                                }
                              }}
                              onContextMenu={(e) => {
                                if (!isCellSelected(r, c) && !(r === activeCell.row && c === activeCell.col)) {
                                  handleCellClickWithFont(r, c, false);
                                } else {
                                  setIsEditing(false);
                                }
                              }}
                              className={`${showGridlines ? 'border-t border-l border-border' : 'border-0'} p-0 m-0 relative ${isActive ? 'z-30 bg-white' : isSelected ? 'bg-blue-500/20' : ''}`}
                              style={{
                                width: cellW, minWidth: cellW, maxWidth: cellW, height: cellH, boxShadow, ...cellStyle,
                                ...(freezePanesAt && c < freezePanesAt.col ? { position: 'sticky', left: frozenColLefts[c] ?? 0, zIndex: isActive ? 35 : isRowFrozen ? 34 : 25, backgroundColor: cellStyle.backgroundColor || '#ffffff' } : {}),
                              }}
                              title={cellNote ? `Ghi chú: ${cellNote}` : undefined}
                            >
                              {cellNote && (
                                <div
                                  title={cellNote}
                                  style={{
                                    position: 'absolute',
                                    top: 0,
                                    right: 0,
                                    width: 0,
                                    height: 0,
                                    borderLeft: '7px solid transparent',
                                    borderTop: '7px solid #ef4444',
                                    zIndex: 45,
                                    pointerEvents: 'auto',
                                  }}
                                />
                              )}
                              {isActive && Array.isArray(validationList) && validationList.length > 0 && (
                                <select
                                  value={String(cell.value ?? '')}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    updateCell(r, c, e.target.value, true);
                                    setFormulaBarText(e.target.value);
                                  }}
                                  className="absolute right-0 top-0 bottom-0 z-50 bg-white border border-green-600 rounded text-[11px] px-1 outline-none cursor-pointer shadow"
                                  style={{ maxWidth: Math.max(96, cellW) }}
                                >
                                  <option value="">-- Chọn --</option>
                                  {validationList.map((opt, oi) => (
                                    <option key={oi} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              )}
                              {isActive ? (
                                <div className="relative w-full h-full">
                                  {!isEditing && (
                                    <div className="w-full h-full px-1 py-0.5 overflow-hidden absolute inset-0 flex items-center z-10 pointer-events-none">
                                      {cfStyleResult?.dataBar && (
                                        <div
                                          className="absolute top-1 bottom-1 opacity-75 rounded-sm"
                                          style={{
                                            left: '4px',
                                            width: `calc(${cfStyleResult.dataBar.percent}% - 8px)`,
                                            backgroundColor: cfStyleResult.dataBar.color,
                                            zIndex: 0
                                          }}
                                        />
                                      )}
                                      {cfStyleResult?.iconSet && (
                                        <div className="mr-1 relative z-10 flex-shrink-0">
                                          {cfStyleResult.iconSet.icon === 'ArrowUp' && <ArrowUp size={14} className="text-green-500" />}
                                          {cfStyleResult.iconSet.icon === 'ArrowDown' && <ArrowDown size={14} className="text-red-500" />}
                                          {cfStyleResult.iconSet.icon === 'ArrowRight' && <ArrowRight size={14} className="text-yellow-500" />}
                                          {cfStyleResult.iconSet.icon === 'Circle' && <Circle size={14} className="text-slate-400" />}
                                        </div>
                                      )}
                                      {/* Checkbox render (active cell) */}
                                      {(cell.format as any)?.checkbox ? (
                                        <span
                                          className="relative z-10 flex items-center justify-center w-full"
                                          onMouseDown={(e) => e.stopPropagation()}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (!canEditSheet()) return;
                                            const cur = cell.value === true || cell.value === 'TRUE';
                                            calcEngine.setWorkbook(workbook);
                                            calcEngine.updateCell(activeSheet, r, c, (!cur).toString());
                                            saveSnapshot();
                                            setVersion(v => v + 1);
                                          }}
                                        >
                                          <input
                                            type="checkbox"
                                            readOnly
                                            checked={cell.value === true || cell.value === 'TRUE'}
                                            className="w-4 h-4 cursor-pointer accent-[#107C41] pointer-events-none"
                                          />
                                        </span>
                                      ) : (
                                        <span className={`relative z-10 w-full pr-4 ${cellStyle.whiteSpace === 'normal' ? 'whitespace-normal break-words leading-tight' : 'truncate'}`}>{displayVal}</span>
                                      )}
                                    </div>
                                  )}
                                  {!isEditing && (
                                    <div
                                      title="Kéo để tự động điền công thức/dữ liệu"
                                      onMouseDown={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        const sr = selectionRange;
                                        const baseRange = sr
                                          ? { minR: Math.min(sr.start.row, sr.end.row), maxR: Math.max(sr.start.row, sr.end.row), minC: Math.min(sr.start.col, sr.end.col), maxC: Math.max(sr.start.col, sr.end.col) }
                                          : { minR: r, maxR: r + rowSpan - 1, minC: c, maxC: c + colSpan - 1 };
                                        setFillDrag({ baseRange, targetRow: baseRange.maxR, targetCol: baseRange.maxC });
                                      }}
                                      className="absolute -bottom-1 -right-1 w-2 h-2 bg-[#107C41] border border-white cursor-crosshair z-50"
                                    />
                                  )}
                                  <input
                                    id={`cell-input-${r}-${c}`}
                                    type="text"
                                    value={isEditing ? formulaBarText : ''}
                                    onChange={(e) => {
                                      if (!isEditing) setIsEditing(true);
                                      handleFormulaBarChange(e);
                                    }}
                                    onDoubleClick={() => setIsEditing(true)}
                                    onBlur={() => {
                                      commitCellEdit(r, c);
                                      setIsEditing(false);
                                    }}
                                    onMouseDown={(e) => {
                                      if (isEditing) {
                                        e.stopPropagation(); // Allow moving text cursor when editing
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (!commitCellEdit(r, c)) return;
                                        handleCellNavigation(e.shiftKey ? -1 : 1, 0, false, false);
                                      } else if (e.key === 'Tab') {
                                        e.preventDefault();
                                        if (!commitCellEdit(r, c)) return;
                                        handleCellNavigation(0, e.shiftKey ? -1 : 1, false, false);
                                      } else if (e.key === 'F2') {
                                        e.preventDefault();
                                        setIsEditing(true);
                                      } else if (!isEditing && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                                        setIsEditing(true);
                                      } else if (e.key === 'ArrowUp' && !isEditing) {
                                        e.preventDefault();
                                        handleCellNavigation(-1, 0, e.shiftKey, e.ctrlKey);
                                      } else if (e.key === 'ArrowDown' && !isEditing) {
                                        e.preventDefault();
                                        handleCellNavigation(1, 0, e.shiftKey, e.ctrlKey);
                                      } else if (e.key === 'ArrowLeft' && !isEditing) {
                                        e.preventDefault();
                                        handleCellNavigation(0, -1, e.shiftKey, e.ctrlKey);
                                      } else if (e.key === 'ArrowRight' && !isEditing) {
                                        e.preventDefault();
                                        handleCellNavigation(0, 1, e.shiftKey, e.ctrlKey);
                                      } else if (e.key === 'Escape') {
                                        if (isEditing) {
                                          if (editingInitialValRef.current !== null) {
                                            const orig = editingInitialValRef.current;
                                            editingInitialValRef.current = null;
                                            updateCell(r, c, orig, false);
                                            setFormulaBarText(orig);
                                          }
                                          setIsEditing(false);
                                          e.preventDefault();
                                        } else if (!dismissTooltip && typeof formulaBarText === 'string' && formulaBarText.startsWith('=')) {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setDismissTooltip(true);
                                        }
                                      }
                                    }}
                                    className={`w-full h-full bg-transparent outline-none px-1 py-0.5 ${isEditing ? 'cursor-text' : 'cursor-cell'}`}
                                    style={{
                                      fontFamily: `${cellStyle.fontFamily}, sans-serif`,
                                      fontSize: cellStyle.fontSize,
                                      fontWeight: cellStyle.fontWeight,
                                      fontStyle: cellStyle.fontStyle,
                                      textDecoration: cellStyle.textDecoration,
                                      color: isEditing ? (cellStyle.color || '#000') : 'transparent',
                                      caretColor: isEditing ? '#000' : 'transparent',
                                      textAlign: cellStyle.textAlign as any,
                                      position: 'absolute',
                                      top: 0,
                                      left: 0,
                                      height: '100%',
                                      minWidth: '100%',
                                      width: `${Math.max(cellW, formulaBarText.length * 8 + 16)}px`,
                                      zIndex: 40,
                                      backgroundColor: isEditing ? ((cell.format?.backgroundColor && cell.format?.backgroundColor !== 'transparent') ? cell.format.backgroundColor : '#ffffff') : 'transparent',
                                      boxShadow: (formulaBarText.length * 8 + 16 > cellW) ? '0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)' : 'none'
                                    }}
                                  />
                                  <ValuePreviewTooltip
                                    inputId={`cell-input-${r}-${c}`}
                                    formulaText={formulaBarText}
                                    getCellValue={(ref) => engineRef.current.getCellValue(activeSheet, ref)}
                                  />
                                  {!dismissTooltip && <FormulaTooltip value={formulaBarText} onClose={() => setDismissTooltip(true)} />}
                                  {isTableHeader && displayVal && (
                                    <button 
                                      className="absolute right-1 top-1/2 -translate-y-1/2 w-4 h-4 bg-white border border-slate-300 rounded shadow-sm flex items-center justify-center hover:bg-slate-100 pointer-events-auto"
                                      style={{ zIndex: 50 }}
                                      onMouseDown={(e) => {
                                        e.preventDefault(); // Prevent blur of input
                                        e.stopPropagation();
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const menuX = Math.max(10, rect.right - 260);
                                        setOpenFilterCol({ row: r, col: c, tableId: activeTable.id, x: menuX, y: rect.bottom + 2 });
                                      }}
                                    >
                                      <ChevronDown size={10} className="text-slate-600" />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="w-full h-full px-1 py-0.5 overflow-hidden relative flex items-center">
                                  {cfStyleResult?.dataBar && (
                                    <div
                                      className="absolute top-1 bottom-1 opacity-75 rounded-sm"
                                      style={{
                                        left: '4px',
                                        width: `calc(${cfStyleResult.dataBar.percent}% - 8px)`,
                                        backgroundColor: cfStyleResult.dataBar.color,
                                        zIndex: 0
                                      }}
                                    />
                                  )}
                                  {cfStyleResult?.iconSet && (
                                    <div className="mr-1 relative z-10 flex-shrink-0">
                                      {cfStyleResult.iconSet.icon === 'ArrowUp' && <ArrowUp size={14} className="text-green-500" />}
                                      {cfStyleResult.iconSet.icon === 'ArrowDown' && <ArrowDown size={14} className="text-red-500" />}
                                      {cfStyleResult.iconSet.icon === 'ArrowRight' && <ArrowRight size={14} className="text-yellow-500" />}
                                      {cfStyleResult.iconSet.icon === 'Circle' && <Circle size={14} className="text-slate-400" />}
                                    </div>
                                  )}
                                  {/* Checkbox render (non-active cell) */}
                                  {(cell.format as any)?.checkbox ? (
                                    <span
                                      className="relative z-10 flex items-center justify-center w-full"
                                      onMouseDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!canEditSheet()) return;
                                        const cur = cell.value === true || cell.value === 'TRUE';
                                        calcEngine.setWorkbook(workbook);
                                        calcEngine.updateCell(activeSheet, r, c, (!cur).toString());
                                        saveSnapshot();
                                        setVersion(v => v + 1);
                                      }}
                                    >
                                      <input
                                        type="checkbox"
                                        readOnly
                                        checked={cell.value === true || cell.value === 'TRUE'}
                                        className="w-4 h-4 cursor-pointer accent-[#107C41] pointer-events-none"
                                      />
                                    </span>
                                  ) : (
                                    <span className={`relative z-10 w-full pr-4 ${cellStyle.whiteSpace === 'normal' ? 'whitespace-normal break-words leading-tight' : 'truncate'}`}>{displayVal}</span>
                                  )}
                                  {isTableHeader && displayVal && (
                                    <button 
                                      className="absolute right-1 top-1/2 -translate-y-1/2 w-4 h-4 bg-white border border-slate-300 rounded shadow-sm flex items-center justify-center hover:bg-slate-100 z-20 pointer-events-auto"
                                      onMouseDown={(e) => {
                                        e.stopPropagation();
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        setOpenFilterCol({ row: r, col: c, tableId: activeTable.id, x: Math.max(10, rect.right - 260), y: rect.bottom + 2 });
                                      }}
                                    >
                                      <ChevronDown size={10} className="text-slate-600" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>

          <AIPanel 
            isOpen={isAIPanelOpen} 
            onClose={() => setIsAIPanelOpen(false)}
            initialMessage={aiInitialMessage}
            getSheetContext={() => {
              const sheet = activeSheetRef.current;
              const cellsMap = sheet?.getCellsMap();
              if (!sheet || !cellsMap || cellsMap.size === 0) return 'Bảng tính trống.';
              
              // Extract a simplified context of the current data range (rows 1..10, cols 1..5)
              let context = `Tên bảng: ${sheet.name}\n`;
              const dataRows = [];
              for (let r = 1; r <= 10; r++) {
                const rowData = [];
                for (let c = 1; c <= 5; c++) {
                  const cell = cellsMap.get(`${r},${c}`);
                  rowData.push(cell?.value ?? cell?.formula ?? '');
                }
                if (rowData.some(v => v !== '')) {
                  dataRows.push(rowData.join(' | '));
                }
              }
              if (dataRows.length > 0) {
                context += 'Dữ liệu mẫu:\n' + dataRows.join('\n');
              } else {
                context += 'Bảng tính hiện chưa có dữ liệu.';
              }
              return context;
            }}
          />
          <AITranslatePane
            isOpen={isTranslateOpen}
            onClose={() => setIsTranslateOpen(false)}
            activeCellRefText={String(activeSheet.getCell(activeCell.row, activeCell.col).value || '')}
            activeCellCoord={activeCell}
            onReplaceCell={handleReplaceCell}
            onInsertAdjacentCol={handleInsertAdjacentCol}
            onTranslateSheet={handleTranslateSheet}
          />
        </div>
      </div>

      {/* Sheet Tabs */}
      <div className="h-8 bg-card border-t border-b border-border flex items-center px-2 text-sm overflow-x-auto shrink-0 gap-1">
        {workbook.sheets.map(sheet => {
          const isActive = sheet.id === activeSheetId;
          return (
            <div
              key={sheet.id}
              onClick={() => switchSheet(sheet.id)}
              className={`group flex items-center gap-1.5 px-4 py-1 cursor-pointer transition-colors ${isActive ? 'bg-background border-b-2 border-green-500 text-green-500 font-semibold' : 'hover:bg-slate-100 text-slate-600'}`}
            >
              <span>{sheet.name}</span>
              <div
                className={`flex items-center justify-center w-4 h-4 rounded-full transition-all ${isActive ? 'text-green-600 hover:bg-green-100' : 'opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-500 hover:bg-red-50'}`}
                onClick={(e) => {
                  e.stopPropagation();
                  CommandDispatcher.dispatch('EXCEL.SHEET.DELETE', { sheetId: sheet.id });
                }}
              >
                <X size={12} strokeWidth={2.5} />
              </div>
            </div>
          );
        })}
        <div
          onClick={() => {
            const newSheet = workbook.addSheet(`Sheet${workbook.sheets.length + 1}`);
            setActiveSheetId(newSheet.id);
            setIsModifiedIndicator(true);
            FileEngine.markModified();
            setSheetsVersion(v => v + 1);
          }}
          className="px-4 py-1 hover:bg-slate-100 cursor-pointer font-bold text-slate-500 transition-colors rounded-sm"
        >
          +
        </div>
      </div>

      {/* Status Bar */}
      <div className="h-6 bg-green-600 text-white flex items-center px-4 text-xs shrink-0">
        <div className="flex items-center gap-4">
          <span>Ready</span>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <span>{Math.round(zoom * 100)}%</span>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.1"
            value={zoom}
            onChange={e => setZoom(parseFloat(e.target.value))}
            className="w-24 accent-white cursor-pointer"
          />
        </div>
      </div>

      {/* Format Cells Sidebar - Fixed position, not affected by grid scroll */}
      {showFormatSidebar && (
        <div style={{ position: 'fixed', top: 164, right: 0, bottom: 56, zIndex: 100, overflowY: 'auto', width: 320 }}>
          <FormatCellsSidebar
            onClose={() => setShowFormatSidebar(false)}
            format={currentFormat}
            onChange={applyFormat}
            drawMode={drawMode}
            penColor={penColor}
            penStyle={penStyle}
          />
        </div>
      )}

      {showFileMenu && <FileMenu initialSection={fileMenuSection} onClose={() => { setShowFileMenu(false); setActiveTab('home'); setFileMenuSection('new'); }} />}

      {cfDialogState && (
        <CFDialog
          isOpen={!!cfDialogState}
          mode={cfDialogState}
          defaultAppliesTo={(() => {
            const colToL = (c: number) => {
              let n = c, s = '';
              while (n > 0) { const rem = (n - 1) % 26; s = String.fromCharCode(65 + rem) + s; n = Math.floor((n - 1) / 26); }
              return s || 'A';
            };
            const r = selectionRange;
            if (r) {
              const r1 = Math.min(r.start.row, r.end.row), r2 = Math.max(r.start.row, r.end.row);
              const c1 = Math.min(r.start.col, r.end.col), c2 = Math.max(r.start.col, r.end.col);
              return `${colToL(c1)}${r1}:${colToL(c2)}${r2}`;
            }
            const ac = activeCells[activeSheetId];
            return ac ? `${colToL(ac.col)}${ac.row}` : 'A1:Z100';
          })()}
          onClose={() => setCfDialogState(null)}
          onApply={(rule: CFRule) => {
            cfEngine.addRule(rule);
            setCfDialogState(null);
            setVersion(v => v + 1);
          }}
        />
      )}

      {/* Unsaved Changes Confirmation Dialog */}
      {showUnsavedDialog && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-md shadow-xl w-96 overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 font-semibold text-sm text-slate-800">
              Lưu thay đổi?
            </div>
            <div className="p-4 text-sm text-slate-700">
              Bạn có muốn lưu thay đổi vào <strong>{workbookName}</strong> trước khi đóng không?
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowUnsavedDialog(false)}>Hủy</Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowUnsavedDialog(false);
                  closeWindow();
                }}
              >
                Không lưu
              </Button>
              <Button
                size="sm"
                className="bg-green-600 hover:bg-green-700 text-white"
                onClick={async () => {
                  const saved = await FileEngine.save();
                  setShowUnsavedDialog(false);
                  if (saved) closeWindow();
                }}
              >
                Lưu
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Prompt Dialog */}
      {promptDialog && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-md shadow-xl w-80 overflow-hidden flex flex-col">
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 font-semibold text-sm">
              {promptDialog.title}
            </div>
            <div className="p-4">
              {promptDialog.isConfirm ? (
                <div className="text-sm text-slate-700">{promptDialog.defaultValue}</div>
              ) : (
                <input
                  autoFocus
                  type="text"
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:border-green-500"
                  defaultValue={promptDialog.defaultValue}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      promptDialog.onConfirm(e.currentTarget.value);
                      setPromptDialog(null);
                    } else if (e.key === 'Escape') {
                      setPromptDialog(null);
                    }
                  }}
                />
              )}
            </div>
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setPromptDialog(null)}>Hủy</Button>
              <Button size="sm" onClick={(e) => {
                if (promptDialog.isConfirm) {
                  promptDialog.onConfirm('yes');
                } else {
                  const input = e.currentTarget.parentElement?.previousElementSibling?.querySelector('input');
                  promptDialog.onConfirm(input?.value || '');
                }
                setPromptDialog(null);
              }}>
                {promptDialog.isConfirm ? 'Xóa' : 'OK'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Insert Function Dialog */}
      <InsertFunctionDialog 
        isOpen={isInsertFunctionOpen} 
        onClose={() => setIsInsertFunctionOpen(false)} 
      />

      {/* Pivot Table Dialog */}
      {isPivotTableOpen && (() => {
        const colToL = (c: number) => {
          let n = c, s = '';
          while (n > 0) { const rem = (n - 1) % 26; s = String.fromCharCode(65 + rem) + s; n = Math.floor((n - 1) / 26); }
          return s || 'A';
        };
        const letterToCol = (letters: string) => {
          let col = 0;
          const up = letters.toUpperCase();
          for (let i = 0; i < up.length; i++) col = col * 26 + (up.charCodeAt(i) - 64);
          return col;
        };
        const parseRef = (ref: string) => {
          const m = ref.replace(/\$/g, '').trim().match(/^([A-Za-z]+)(\d+)$/);
          return m ? { col: letterToCol(m[1]), row: parseInt(m[2], 10) } : null;
        };
        let minR = 1, maxR = 1, minC = 1, maxC = 1;
        if (selectionRange && (selectionRange.start.row !== selectionRange.end.row || selectionRange.start.col !== selectionRange.end.col)) {
          minR = Math.min(selectionRange.start.row, selectionRange.end.row);
          maxR = Math.max(selectionRange.start.row, selectionRange.end.row);
          minC = Math.min(selectionRange.start.col, selectionRange.end.col);
          maxC = Math.max(selectionRange.start.col, selectionRange.end.col);
        } else {
          let found = false;
          for (const c of activeSheet.getCellsMap().values()) {
            if (c.value === null || c.value === undefined || c.value === '') continue;
            if (!found) { minR = maxR = c.row; minC = maxC = c.col; found = true; }
            else {
              if (c.row < minR) minR = c.row;
              if (c.row > maxR) maxR = c.row;
              if (c.col < minC) minC = c.col;
              if (c.col > maxC) maxC = c.col;
            }
          }
        }
        const defaultRange = `${colToL(minC)}${minR}:${colToL(maxC)}${maxR}`;
        const headers: string[] = [];
        for (let c = minC; c <= maxC; c++) {
          headers.push(String(activeSheet.getCell(minR, c).value ?? `Cột ${colToL(c)}`));
        }
        return (
          <PivotTableDialog
            defaultRange={defaultRange}
            defaultLocation={`${colToL(maxC + 2)}${minR}`}
            headers={headers}
            onClose={() => setIsPivotTableOpen(false)}
            onCreate={(cfg) => {
              if (cfg.locationType === 'existing' && !canEditSheet()) return false;
              const parts = cfg.range.replace(/.*!/, '').split(':');
              const sRef = parseRef(parts[0] || '');
              const eRef = parseRef(parts[1] || parts[0] || '');
              if (!sRef || !eRef) return false;
              const sr = Math.min(sRef.row, eRef.row), er = Math.max(sRef.row, eRef.row);
              const sc = Math.min(sRef.col, eRef.col), ec = Math.max(sRef.col, eRef.col);
              const dest = cfg.locationType === 'new'
                ? { row: 1, col: 1 }
                : (parseRef(cfg.location.replace(/.*!/, '')) || { row: 1, col: maxC + 2 });

              if (cfg.locationType === 'existing') {
                const rowColIdx = Math.min(ec, sc + Math.max(0, cfg.rowColIndex));
                const rowKeySet = new Set<string>();
                const colKeySet = new Set<string>();
                const hasCol = typeof cfg.colColIndex === 'number' && cfg.colColIndex >= 0;
                const colFieldIdx = hasCol ? Math.min(ec, sc + cfg.colColIndex!) : -1;
                for (let r = sr + 1; r <= er; r++) {
                  const rv = activeSheet.getCell(r, rowColIdx).value;
                  rowKeySet.add(rv === null || rv === undefined || String(rv).trim() === '' ? '(Trống)' : String(rv).trim());
                  if (hasCol) {
                    const cv = activeSheet.getCell(r, colFieldIdx).value;
                    colKeySet.add(cv === null || cv === undefined || String(cv).trim() === '' ? '(Trống)' : String(cv).trim());
                  }
                }
                const estRows = Math.max(2, rowKeySet.size + 2);
                const estCols = hasCol ? Math.max(2, colKeySet.size + 2) : 2;
                const tr1 = dest.row, tr2 = dest.row + estRows - 1;
                const tc1 = dest.col, tc2 = dest.col + estCols - 1;
                const overlaps = !(tr2 < sr || tr1 > er || tc2 < sc || tc1 > ec);
                if (overlaps) {
                  showToast('⛔ Vị trí đặt PivotTable không được chồng lấn lên vùng dữ liệu nguồn.');
                  return false;
                }
              }

              const targetSheet = cfg.locationType === 'new'
                ? workbookRef.current.addSheet(`Pivot_${workbookRef.current.sheets.length + 1}`)
                : activeSheet;
              const def: PivotTableDefinition = {
                id: `pivot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                sourceSheet: activeSheet.id,
                sourceRange: cfg.range.replace(/.*!/, '').trim(),
                rowField: cfg.rowColIndex,
                colField: cfg.colColIndex ?? null,
                valueField: cfg.valueColIndex,
                agg: cfg.agg,
                targetRow: dest.row,
                targetCol: dest.col,
              };
              if (!Array.isArray(targetSheet.pivotTables)) targetSheet.pivotTables = [];
              const ok = renderPivotTable(targetSheet, def);
              if (!ok) return false;
              targetSheet.pivotTables.push(def);
              calcEngine.setWorkbook(workbookRef.current);
              calcEngine.rebuildAndRecalculate(targetSheet);
              if (cfg.locationType === 'new') {
                setActiveSheetId(targetSheet.id);
                setSheetsVersion(v => v + 1);
              } else {
                saveSnapshot();
              }
              setIsModifiedIndicator(true);
              FileEngine.markModified();
              setVersion(v => v + 1);
              showToast(`Đã tạo PivotTable từ ${activeSheet.name}!${def.sourceRange}. Bấm "Làm mới Pivot" bất cứ lúc nào để cập nhật.`);
            }}
          />
        );
      })()}

      {/* AutoFilter Menu */}
      {openFilterCol && (
        <AutoFilterMenu
          x={openFilterCol.x}
          y={openFilterCol.y}
          columnName={activeSheet.getCell(openFilterCol.row, openFilterCol.col).value?.toString() || `Cột${openFilterCol.col}`}
          uniqueValues={(() => {
            const table = activeSheet.tables?.find(t => t.id === openFilterCol.tableId);
            if (!table) return [];
            const vals = new Set<string>();
            for (let r = table.range.start.row + (table.hasHeaders ? 1 : 0); r <= table.range.end.row; r++) {
              vals.add(activeSheet.getCell(r, openFilterCol.col).value?.toString() || '');
            }
            return Array.from(vals);
          })()}
          onClose={() => setOpenFilterCol(null)}
          onApplySort={(dir) => {
            const table = activeSheet.tables?.find(t => t.id === openFilterCol.tableId);
            if (!table) return;
            const startR = table.range.start.row + (table.hasHeaders ? 1 : 0);
            const endR = table.range.end.row;
            
            const rowsData: { value: any; formula?: string; format?: any }[][] = [];
            for (let r = startR; r <= endR; r++) {
              const rowData: { value: any; formula?: string; format?: any }[] = [];
              for (let c = table.range.start.col; c <= table.range.end.col; c++) {
                const cell = activeSheet.getCell(r, c);
                rowData.push({ value: cell.value, formula: cell.formula, format: cell.format ? { ...cell.format } : undefined });
              }
              rowsData.push(rowData);
            }
            
            const colIndex = openFilterCol.col - table.range.start.col;
            rowsData.sort((a, b) => {
              const sA = String(a[colIndex].value ?? '').trim();
              const sB = String(b[colIndex].value ?? '').trim();
              const nA = Number(sA);
              const nB = Number(sB);
              if (sA !== '' && sB !== '' && !isNaN(nA) && !isNaN(nB)) {
                return dir === 'asc' ? nA - nB : nB - nA;
              }
              return dir === 'asc' ? sA.localeCompare(sB) : sB.localeCompare(sA);
            });

            engineRef.current.setWorkbook(workbookRef.current);
            for (let i = 0; i < rowsData.length; i++) {
              for (let c = table.range.start.col; c <= table.range.end.col; c++) {
                const d = rowsData[i][c - table.range.start.col];
                const rawInput = d.formula ? String(d.formula) : (d.value !== undefined && d.value !== null ? String(d.value) : '');
                engineRef.current.updateCell(activeSheet, startR + i, c, rawInput);
                activeSheet.getCell(startR + i, c).format = d.format || {};
              }
            }
            saveSnapshot();
            setVersion(v => v + 1);
          }}
          onApplyFilter={(selected) => {
            const table = activeSheet.tables?.find(t => t.id === openFilterCol.tableId);
            if (!table) return;
            const startR = table.range.start.row + (table.hasHeaders ? 1 : 0);
            const endR = table.range.end.row;
            
            if (!activeSheet.hiddenRows) activeSheet.hiddenRows = new Set();
            const filterKey = `${table.id}:${openFilterCol.col}`;
            tableColFiltersRef.current[filterKey] = new Set(selected);

            const activeColsForTable = Object.entries(tableColFiltersRef.current)
              .filter(([k]) => k.startsWith(`${table.id}:`))
              .map(([k, set]) => ({ col: parseInt(k.split(':')[1], 10), allowed: set }));

            for (let r = startR; r <= endR; r++) {
              const passesAll = activeColsForTable.every(({ col: fCol, allowed }) => {
                const val = activeSheet.getCell(r, fCol).value?.toString() || '';
                return allowed.has(val);
              });
              if (!passesAll) activeSheet.hiddenRows.add(r);
              else activeSheet.hiddenRows.delete(r);
            }
            saveSnapshot();
            setVersion(v => v + 1);
          }}
        />
      )}

      {/* Find & Replace Modal (Ctrl+F / Ctrl+H) */}
      {findModal?.open && (
        <div className="fixed top-20 right-8 z-[950] bg-white border border-slate-300 rounded-lg shadow-xl w-80 p-3 text-sm">
          <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-200">
            <div className="flex gap-2 font-semibold">
              <button
                onClick={() => setFindModal(m => m ? { ...m, replaceMode: false } : m)}
                className={`px-2 py-0.5 rounded ${!findModal.replaceMode ? 'bg-green-100 text-green-800' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                Tìm kiếm
              </button>
              <button
                onClick={() => setFindModal(m => m ? { ...m, replaceMode: true } : m)}
                className={`px-2 py-0.5 rounded ${findModal.replaceMode ? 'bg-green-100 text-green-800' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                Thay thế
              </button>
            </div>
            <button onClick={() => setFindModal(null)} className="text-slate-400 hover:text-slate-700"><X size={15} /></button>
          </div>
          <div className="space-y-2">
            <input
              autoFocus
              type="text"
              placeholder="Tìm nội dung..."
              value={findModal.findText}
              onChange={(e) => setFindModal(m => m ? { ...m, findText: e.target.value } : m)}
              className="w-full border border-slate-300 rounded px-2 py-1 text-sm outline-none focus:border-green-500"
            />
            {findModal.replaceMode && (
              <input
                type="text"
                placeholder="Thay thế bằng..."
                value={findModal.replaceText}
                onChange={(e) => setFindModal(m => m ? { ...m, replaceText: e.target.value } : m)}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm outline-none focus:border-green-500"
              />
            )}
            <label className="flex items-center gap-1.5 text-xs text-slate-600 select-none cursor-pointer">
              <input
                type="checkbox"
                checked={findModal.matchCase}
                onChange={(e) => setFindModal(m => m ? { ...m, matchCase: e.target.checked } : m)}
              />
              Phân biệt chữ hoa/thường
            </label>
            <div className="flex flex-wrap gap-1.5 pt-1 justify-end">
              <button
                onClick={() => {
                  const q = findModal.matchCase ? findModal.findText : findModal.findText.toLowerCase();
                  if (!q) return;
                  const entries = Array.from(activeSheet.getCellsMap().values()).sort((a, b) => a.row - b.row || a.col - b.col);
                  const after = entries.filter(c => c.row > activeCell.row || (c.row === activeCell.row && c.col > activeCell.col));
                  const ordered = [...after, ...entries];
                  const hit = ordered.find(c => {
                    const hay = String(c.formula || c.value || '');
                    return (findModal.matchCase ? hay : hay.toLowerCase()).includes(q);
                  });
                  if (hit) handleCellClickWithFont(hit.row, hit.col);
                }}
                className="px-2.5 py-1 bg-green-600 text-white rounded hover:bg-green-700 text-xs font-medium"
              >
                Tìm tiếp
              </button>
              {findModal.replaceMode && (
                <>
                  <button
                    onClick={() => {
                      if (!canEditSheet()) return;
                      const q = findModal.findText;
                      if (!q) return;
                      const cell = activeSheet.getCell(activeCell.row, activeCell.col);
                      const raw = String(cell.formula || cell.value || '');
                      const matches = findModal.matchCase ? raw.includes(q) : raw.toLowerCase().includes(q.toLowerCase());
                      if (matches) {
                        const escQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        const nextVal = raw.replace(new RegExp(escQ, findModal.matchCase ? 'g' : 'gi'), findModal.replaceText);
                        calcEngine.setWorkbook(workbook);
                        calcEngine.updateCell(activeSheet, activeCell.row, activeCell.col, nextVal);
                        saveSnapshot();
                        setFormulaBarText(getCellEditText(activeSheet.getCell(activeCell.row, activeCell.col)));
                        setVersion(v => v + 1);
                      }
                    }}
                    className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 text-xs"
                  >
                    Thay thế
                  </button>
                  <button
                    onClick={() => {
                      if (!canEditSheet()) return;
                      const q = findModal.findText;
                      if (!q) return;
                      const escQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                      const re = new RegExp(escQ, findModal.matchCase ? 'g' : 'gi');
                      calcEngine.setWorkbook(workbook);
                      let count = 0;
                      for (const c of Array.from(activeSheet.getCellsMap().values())) {
                        const raw = String(c.formula || c.value || '');
                        if (re.test(raw)) {
                          re.lastIndex = 0;
                          calcEngine.updateCell(activeSheet, c.row, c.col, raw.replace(re, findModal.replaceText));
                          count++;
                        }
                      }
                      if (count > 0) { saveSnapshot(); setVersion(v => v + 1); }
                    }}
                    className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 text-xs"
                  >
                    Thay thế tất cả
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Name Manager Modal */}
      {nameManagerOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/45 flex items-center justify-center p-4" onClick={() => setNameManagerOpen(false)}>
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-[460px] p-5 flex flex-col gap-3 text-slate-800" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">🏷️ Name Manager (Quản lý tên vùng)</h3>
              <button onClick={() => setNameManagerOpen(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <div className="flex gap-2 text-xs">
              <input
                value={newRangeName}
                onChange={e => setNewRangeName(e.target.value)}
                placeholder="Tên vùng (vd: DoanhThu)"
                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg outline-none focus:border-green-600"
              />
              <input
                value={newRangeRef}
                onChange={e => setNewRangeRef(e.target.value)}
                placeholder="A1:A10"
                className="w-28 px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono outline-none focus:border-green-600"
              />
              <button
                onClick={() => {
                  const name = newRangeName.trim().replace(/\s+/g, '_');
                  const ref = newRangeRef.trim().toUpperCase();
                  if (!name || !ref) return;
                  setNamedRanges(prev => [...prev.filter(r => r.name !== name), { name, ref }]);
                  setNewRangeName('');
                  showToast(`Đã lưu vùng "${name}" = ${ref}`);
                }}
                className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold"
              >
                Thêm
              </button>
            </div>
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y text-xs">
              {namedRanges.length === 0 ? (
                <div className="p-4 text-center text-slate-400 italic">Chưa có tên vùng nào được tạo.</div>
              ) : namedRanges.map((nr) => (
                <div key={nr.name} className="px-3 py-2 flex items-center justify-between hover:bg-slate-50">
                  <div>
                    <span className="font-bold text-slate-800">{nr.name}</span>
                    <span className="ml-2 font-mono text-slate-500">{nr.ref}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        const parts = nr.ref.split(':');
                        const start = getCellRefCoords(parts[0].replace(/\$/g, ''));
                        const end = parts[1] ? getCellRefCoords(parts[1].replace(/\$/g, '')) : start;
                        if (start && end) {
                          setActiveCell(start);
                          setSelectionRange({ start, end });
                          setNameManagerOpen(false);
                          showToast(`Đã chọn vùng ${nr.name}`);
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold"
                    >
                      Chọn
                    </button>
                    <button
                      onClick={() => setNamedRanges(prev => prev.filter(x => x.name !== nr.name))}
                      className="px-2 py-0.5 rounded bg-red-50 text-red-600 hover:bg-red-100 font-semibold"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Text to Columns Modal */}
      {textToColsOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/45 flex items-center justify-center p-4" onClick={() => setTextToColsOpen(false)}>
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-[380px] p-5 flex flex-col gap-3 text-slate-800" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Tách cột (Text to Columns)</h3>
              <button onClick={() => setTextToColsOpen(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <div className="text-xs text-slate-600">Chọn ký tự phân tách cho vùng đang chọn:</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {([
                { label: 'Dấu phẩy (,)', val: ',' },
                { label: 'Dấu chấm phẩy (;)', val: ';' },
                { label: 'Tab (\\t)', val: '\t' },
                { label: 'Khoảng trắng', val: ' ' },
              ] as const).map(opt => (
                <label key={opt.label} className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${textToColsDelim === opt.val ? 'border-green-600 bg-green-50' : 'border-slate-200'}`}>
                  <input type="radio" checked={textToColsDelim === opt.val} onChange={() => setTextToColsDelim(opt.val)} />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 mt-1 text-xs">
              <button onClick={() => setTextToColsOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium">Hủy</button>
              <button
                onClick={() => {
                  if (!canEditSheet()) return;
                  const sr = selectionRange || { start: activeCell, end: activeCell };
                  const minR = Math.min(sr.start.row, sr.end.row);
                  const maxR = Math.max(sr.start.row, sr.end.row);
                  const startC = Math.min(sr.start.col, sr.end.col);
                  calcEngine.setWorkbook(workbook);
                  let splitCount = 0;
                  for (let r = minR; r <= maxR; r++) {
                    const text = String(activeSheet.getCell(r, startC).value ?? '');
                    if (!text.includes(textToColsDelim)) continue;
                    const parts = text.split(textToColsDelim).map(p => p.trim());
                    parts.forEach((p, idx) => {
                      calcEngine.updateCell(activeSheet, r, startC + idx, p);
                    });
                    splitCount++;
                  }
                  saveSnapshot();
                  setVersion(v => v + 1);
                  setTextToColsOpen(false);
                  showToast(`Đã tách cột ${splitCount} dòng.`);
                }}
                className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold"
              >
                Thực hiện
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Data Validation Modal */}
      {validationOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/45 flex items-center justify-center p-4" onClick={() => setValidationOpen(false)}>
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-[440px] p-5 flex flex-col gap-3 text-slate-800" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">Data Validation (Kiểm tra dữ liệu)</h3>
              <button onClick={() => setValidationOpen(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-slate-700">Loại quy tắc:</label>
              <select
                value={validationType}
                onChange={e => setValidationType(e.target.value as 'none' | 'list' | 'number' | 'textLength')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600 bg-white"
              >
                <option value="list">Danh sách (Dropdown List)</option>
                <option value="number">Số (giữa Min và Max)</option>
                <option value="textLength">Độ dài văn bản (Min - Max ký tự)</option>
                <option value="none">Không giới hạn (Xóa validation)</option>
              </select>
            </div>

            {validationType === 'list' && (
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-600">
                  Nhập danh sách giá trị cách nhau bởi dấu phẩy:
                </label>
                <input
                  autoFocus
                  value={validationInput}
                  onChange={e => setValidationInput(e.target.value)}
                  placeholder="Đạt, Chưa đạt, Đang xử lý"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600"
                />
              </div>
            )}

            {(validationType === 'number' || validationType === 'textLength') && (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-slate-600">
                    {validationType === 'number' ? 'Giá trị tối thiểu (Min):' : 'Độ dài tối thiểu:'}
                  </label>
                  <input
                    type="number"
                    value={validationMin}
                    onChange={e => setValidationMin(e.target.value)}
                    placeholder="VD: 0"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-slate-600">
                    {validationType === 'number' ? 'Giá trị tối đa (Max):' : 'Độ dài tối đa:'}
                  </label>
                  <input
                    type="number"
                    value={validationMax}
                    onChange={e => setValidationMax(e.target.value)}
                    placeholder="VD: 100"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600"
                  />
                </div>
              </div>
            )}

            {validationType !== 'none' && (
              <>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={validationAllowBlank}
                    onChange={e => setValidationAllowBlank(e.target.checked)}
                    className="accent-green-700"
                  />
                  Cho phép để trống ô (Ignore blank)
                </label>
                <div className="border-t pt-2.5 flex flex-col gap-2">
                  <div className="text-xs font-semibold text-slate-700">Thông báo lỗi tùy chỉnh (tùy chọn):</div>
                  <input
                    value={validationErrorTitle}
                    onChange={e => setValidationErrorTitle(e.target.value)}
                    placeholder="Tiêu đề lỗi (VD: Dữ liệu không hợp lệ)"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600"
                  />
                  <input
                    value={validationErrorMsg}
                    onChange={e => setValidationErrorMsg(e.target.value)}
                    placeholder="Nội dung cảnh báo khi người dùng nhập sai..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-green-600"
                  />
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 mt-1 text-xs">
              <button onClick={() => setValidationOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium">Hủy</button>
              <button
                onClick={() => {
                  if (!canEditSheet()) return;
                  if (validationType === 'none') {
                    applyFormatToSelection(cell => {
                      if (!cell.format) return;
                      delete (cell.format as any).validation;
                      delete (cell.format as any).validationList;
                    });
                    saveSnapshot();
                    setVersion(v => v + 1);
                    setValidationOpen(false);
                    showToast('Đã xóa Data Validation.');
                    return;
                  }
                  const errTitle = validationErrorTitle.trim() || undefined;
                  const errMsg = validationErrorMsg.trim() || undefined;
                  if (validationType === 'list') {
                    const list = validationInput.split(',').map(v => v.trim()).filter(Boolean);
                    applyFormatToSelection(cell => {
                      if (!cell.format) cell.format = {};
                      if (list.length > 0) {
                        (cell.format as any).validationList = list;
                        (cell.format as any).validation = {
                          type: 'list',
                          list,
                          allowBlank: validationAllowBlank,
                          errorTitle: errTitle,
                          errorMessage: errMsg,
                        };
                      } else {
                        delete (cell.format as any).validationList;
                        delete (cell.format as any).validation;
                      }
                    });
                    saveSnapshot();
                    setVersion(v => v + 1);
                    setValidationOpen(false);
                    showToast(list.length > 0 ? `Đã gắn dropdown (${list.length} lựa chọn).` : 'Đã xóa Data Validation.');
                    return;
                  }
                  const minVal = validationMin.trim() !== '' ? Number(validationMin.trim()) : undefined;
                  const maxVal = validationMax.trim() !== '' ? Number(validationMax.trim()) : undefined;
                  if ((minVal !== undefined && !Number.isFinite(minVal)) || (maxVal !== undefined && !Number.isFinite(maxVal))) {
                    showToast('Min/Max phải là số hợp lệ.');
                    return;
                  }
                  if (minVal !== undefined && maxVal !== undefined && minVal > maxVal) {
                    showToast('Giá trị Min không được lớn hơn Max.');
                    return;
                  }
                  applyFormatToSelection(cell => {
                    if (!cell.format) cell.format = {};
                    delete (cell.format as any).validationList;
                    (cell.format as any).validation = {
                      type: validationType,
                      min: minVal,
                      max: maxVal,
                      allowBlank: validationAllowBlank,
                      errorTitle: errTitle,
                      errorMessage: errMsg,
                    };
                  });
                  saveSnapshot();
                  setVersion(v => v + 1);
                  setValidationOpen(false);
                  showToast(
                    validationType === 'number'
                      ? `Đã áp dụng kiểm tra số (${minVal ?? '-∞'} → ${maxVal ?? '+∞'}).`
                      : `Đã áp dụng độ dài văn bản (${minVal ?? 0} → ${maxVal ?? '∞'} ký tự).`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold"
              >
                Áp dụng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cell Note / Comment Modal */}
      {noteModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/45 flex items-center justify-center p-4" onClick={() => setNoteModalOpen(false)}>
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-[400px] p-5 flex flex-col gap-3 text-slate-800" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold">💬 Ghi chú ô {getCellRef(activeCell.row, activeCell.col)}</h3>
              <button onClick={() => setNoteModalOpen(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <textarea
              autoFocus
              rows={4}
              value={noteInput}
              onChange={e => setNoteInput(e.target.value)}
              placeholder="Nhập ghi chú cho ô này..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs outline-none focus:border-amber-500 resize-none"
            />
            <div className="flex justify-end gap-2 text-xs">
              <button onClick={() => setNoteModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium">Hủy</button>
              <button
                onClick={() => {
                  if (!canEditSheet()) return;
                  const cell = activeSheet.getCell(activeCell.row, activeCell.col);
                  if (!cell.format) cell.format = {};
                  if (noteInput.trim()) (cell.format as any).note = noteInput.trim();
                  else delete (cell.format as any).note;
                  saveSnapshot();
                  setVersion(v => v + 1);
                  setNoteModalOpen(false);
                  showToast('Đã lưu ghi chú.');
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              >
                Lưu ghi chú
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-10 right-4 z-[99999] bg-slate-900/90 text-white text-xs font-medium px-4 py-2 rounded-lg shadow-xl border border-slate-700">
          {toastMsg}
        </div>
      )}
    </div>
  );
};

const App = () => (
  <ExcelEngineProvider>
    <ExcelApp />
  </ExcelEngineProvider>
);

export default App;
