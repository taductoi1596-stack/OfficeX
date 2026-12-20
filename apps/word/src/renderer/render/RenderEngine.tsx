import React from 'react';
import type { DocModel, Caret, SelRange } from '../document/DocumentTypes';
import { getCachedImage } from './ImageCache';
import { PageBox } from '../pagination/PaginationTypes';
import { LayoutEngine } from '../layout/LayoutEngine';
import { HitTestEngine } from '../hittest/HitTestEngine';
import { LayoutResult } from '../layout/LayoutTypes';
import { paraLen, normalizeSel } from '../document/DocumentEngine';
import { SmartArtRenderer } from '../document/smartart/SmartArtRenderer';
import { Measurer, DEF_FONT, DEF_SIZE, PT_PX, BULLET_INDENT } from '../layout/Measurer';
import { MiniToolbar } from '../MiniToolbar';
import { EditorAPI } from '../editorApi';
import { ContextEngine } from '../context/ContextEngine';
import { DesignEngine, type DesignState } from '../design/DesignEngine';
import { sanitizeCssBackground, sanitizeFontFamily, sanitizeHexColor, sanitizeImageUrl } from '../utils/sanitize';

const LIST_BULLETS = ['•', '◦', '▪'];

export const IMAGE_TOOLBAR_ACTIONS = [
  { label: '↺', title: 'Xoay trái 90°', action: 'rotateLeft' as const },
  { label: '↻', title: 'Xoay phải 90°', action: 'rotateRight' as const },
  { label: '↔', title: 'Lật ngang', action: 'flipH' as const },
  { label: '↕', title: 'Lật dọc', action: 'flipV' as const },
  { label: '🗑', title: 'Xóa ảnh', action: 'delete' as const },
] as const;

// Floating image toolbar — rendered in CanvasEditor via portal
export function ImageToolbar({ onAction }: {
  onAction: (action: typeof IMAGE_TOOLBAR_ACTIONS[number]['action']) => void;
}) {
  return (
    <div
      style={{
        display: 'flex', gap: 3,
        background: '#1e293b', borderRadius: 8, padding: '4px 6px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.5), 0 1px 4px rgba(0,0,0,0.3)',
        userSelect: 'none',
      }}
      onMouseDown={e => e.stopPropagation()}
    >
      {IMAGE_TOOLBAR_ACTIONS.map(btn => (
        <button
          key={btn.action}
          title={btn.title}
          onMouseDown={e => { e.stopPropagation(); onAction(btn.action); }}
          style={{
            background: btn.action === 'delete' ? '#ef4444' : '#475569',
            border: 'none', borderRadius: 5,
            color: '#fff', cursor: 'pointer',
            fontSize: 14, padding: '3px 9px',
            fontFamily: 'sans-serif',
            lineHeight: '1.5',
          }}
        >{btn.label}</button>
      ))}
    </div>
  );
}

function ImageToken({
  src, w, h, transform, isSelected, tokX, lineHeight, onSelect, onAction, onResize
}: {
  src: string;
  w: number;
  h: number;
  transform: string;
  isSelected: boolean;
  tokX: number;
  lineHeight: number;
  onSelect: (e: React.MouseEvent) => void;
  onAction?: (action: 'rotateLeft' | 'rotateRight' | 'flipH' | 'flipV' | 'delete') => void;
  onResize?: (newW: number, newH: number) => void;
}) {
  const startResize = (corner: 'nw' | 'ne' | 'sw' | 'se', e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = w;
    const startH = h;
    const aspect = startW / Math.max(1, startH);
    const onMove = (me: MouseEvent) => {
      const dx = (me.clientX - startX) * (corner.includes('w') ? -1 : 1);
      const dy = (me.clientY - startY) * (corner.includes('n') ? -1 : 1);
      const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy * aspect;
      const nextW = Math.max(24, Math.round(startW + delta));
      const nextH = Math.max(24, Math.round(nextW / aspect));
      onResize?.(nextW, nextH);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <span
      style={{
        position: 'absolute',
        left: tokX,
        top: Math.max(0, lineHeight - h),
        width: w,
        height: h,
        display: 'inline-block',
        cursor: 'pointer',
        outline: isSelected ? '2px solid #2563eb' : 'none',
        outlineOffset: '1px',
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(e);
      }}
    >
      <img
        src={src}
        alt=""
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          transform,
          display: 'block',
          pointerEvents: 'none',
        }}
      />
      {isSelected && onResize && (['nw', 'ne', 'sw', 'se'] as const).map(c => (
        <span
          key={c}
          onMouseDown={(e) => startResize(c, e)}
          style={{
            position: 'absolute',
            width: 8,
            height: 8,
            background: '#2563eb',
            border: '1px solid #fff',
            borderRadius: 1,
            cursor: (c === 'nw' || c === 'se') ? 'nwse-resize' : 'nesw-resize',
            left: c.includes('w') ? -4 : undefined,
            right: c.includes('e') ? -4 : undefined,
            top: c.includes('n') ? -4 : undefined,
            bottom: c.includes('s') ? -4 : undefined,
            zIndex: 20,
          }}
        />
      ))}
    </span>
  );
}

export interface RenderPageProps {
  page: PageBox;
  pages: PageBox[];
  doc: DocModel;
  layout: LayoutResult;
  sel: SelRange | null;
  caret: Caret | null;
  sc: { pageIdx: number; x: number; localY: number; height: number } | null;
  zoom: number;
  formatMarks: boolean;
  onMouseDown: (e: React.MouseEvent, pageIdx: number) => void;
  onMouseMove: (e: React.MouseEvent, pageIdx: number) => void;
  forceUpdate: () => void;
  vis: { start: number, end: number };
  showMiniToolbar?: boolean;
  setShowMiniToolbar?: (show: boolean) => void;
  selectedImage?: { paraIdx: number; runIdx: number } | null;
  onImageClick?: (paraIdx: number, runIdx: number, e: React.MouseEvent) => void;
  onImageAction?: (action: 'rotateLeft' | 'rotateRight' | 'flipH' | 'flipV' | 'delete', paraIdx: number, runIdx: number) => void;
  onImageResize?: (paraIdx: number, runIdx: number, newW: number, newH: number) => void;
  selectedSmartArtId?: string;
  selectedSmartArtNodeId?: string;
  onSmartArtClick?: (saId: string, nodeId?: string) => void;
  onSmartArtDoubleClick?: (saId: string, nodeId: string, x: number, y: number, w: number, h: number) => void;
  isEditingHeaderFooter?: boolean;
  designState?: DesignState;
}

function renderPageImpl(props: RenderPageProps): React.ReactNode {
    const { page, pages, doc, layout, sel, sc, formatMarks, onMouseDown, onMouseMove, forceUpdate, vis, showMiniToolbar, setShowMiniToolbar, selectedImage, onImageClick, onImageAction, onImageResize, selectedSmartArtId, selectedSmartArtNodeId, onSmartArtClick, onSmartArtDoubleClick, isEditingHeaderFooter, designState } = props;
    if (!page) return null;
    const pi = page.pageIdx;
    
    // Check visibility
    const isVisible = pi >= vis.start && pi < vis.end;
    
    const sectionSetup = page.section?.pageSetup || doc.sections?.[0]?.pageSetup || {};
    const pageSetup = {
      width: sectionSetup.width ?? 816,
      height: sectionSetup.height ?? 1056,
      marginTop: sectionSetup.marginTop ?? 96,
      marginBottom: sectionSetup.marginBottom ?? 96,
      marginLeft: sectionSetup.marginLeft ?? 96,
      marginRight: sectionSetup.marginRight ?? 96,
      headerDist: sectionSetup.headerDist ?? doc.sections?.[0]?.pageSetup?.headerDist,
      footerDist: sectionSetup.footerDist ?? doc.sections?.[0]?.pageSetup?.footerDist,
      cols: sectionSetup.cols ?? 1,
      colLayout: sectionSetup.colLayout ?? 'equal',
      lineNumbers: sectionSetup.lineNumbers || doc.sections?.[0]?.pageSetup?.lineNumbers || 'none',
      lineNumberStart: sectionSetup.lineNumberStart || 1,
      lineNumberStep: sectionSetup.lineNumberStep || 1,
      pageBorder: sectionSetup.pageBorder || doc.sections?.[0]?.pageSetup?.pageBorder,
      pageColor: sectionSetup.pageColor || doc.sections?.[0]?.pageSetup?.pageColor,
      headerL: sectionSetup.pageHeaders?.[pi]?.L ?? sectionSetup.headerL ?? doc.sections?.[0]?.pageSetup?.headerL,
      headerC: sectionSetup.pageHeaders?.[pi]?.C ?? sectionSetup.headerC ?? doc.sections?.[0]?.pageSetup?.headerC,
      headerR: sectionSetup.pageHeaders?.[pi]?.R ?? sectionSetup.headerR ?? doc.sections?.[0]?.pageSetup?.headerR,
      footerL: sectionSetup.pageFooters?.[pi]?.L ?? sectionSetup.footerL ?? doc.sections?.[0]?.pageSetup?.footerL,
      footerC: sectionSetup.pageFooters?.[pi]?.C ?? sectionSetup.footerC ?? doc.sections?.[0]?.pageSetup?.footerC,
      footerR: sectionSetup.pageFooters?.[pi]?.R ?? sectionSetup.footerR ?? doc.sections?.[0]?.pageSetup?.footerR
    };
    const {
      width: PW = 816,
      height: PH = 1056,
      marginTop = 96,
      marginBottom = 96,
      marginLeft = 96,
      marginRight = 96
    } = pageSetup;
    
    const printH = Math.max(100, PH - marginTop - marginBottom);
    const PAGE_GAP = 24;
    
    const selRects = sel && isVisible ? (HitTestEngine.get().getSelectionRects(sel, layout, pageSetup, page.pageIdx, pages) || []) : [];

    const activeDesign = designState ?? DesignEngine.getState();
    const hasCustomDesignFont = activeDesign.fontSetId !== 'default' || Boolean(activeDesign.customBodyFont);
    const designBodyFont = hasCustomDesignFont
      ? (sanitizeFontFamily(DesignEngine.getActiveFontSet().bodyFont) || undefined)
      : undefined;
    const safeDesignBg = sanitizeCssBackground(activeDesign.pageBackgroundImage);
    const safeDesignColor = activeDesign.pageColor && activeDesign.pageColor !== '#ffffff'
      ? sanitizeHexColor(activeDesign.pageColor, '#ffffff')
      : undefined;
    const resolvedPageBg = safeDesignBg || safeDesignColor || pageSetup.pageColor || '#fff';

    const wm = activeDesign.watermark;
    const safeWmImage = wm?.enabled && wm.imageUrl ? sanitizeImageUrl(wm.imageUrl) : null;
    const safeWmColor = sanitizeHexColor(wm?.color, '#94a3b8');
    const safeWmAngle = Number.isFinite(wm?.angle) ? Math.max(-180, Math.min(180, wm.angle)) : -32;
    const safeWmOpacity = Number.isFinite(wm?.opacity) ? Math.max(0, Math.min(1, wm.opacity)) : 0.22;
    const safeWmFontSize = Number.isFinite(wm?.fontSize) ? Math.max(12, Math.min(200, wm.fontSize)) : 64;

    return (
      <div
        key={pi}
        className="ox-page-box"
        onMouseDown={e => onMouseDown(e, pi)}
        onMouseMove={e => onMouseMove(e, pi)}
        style={{
          position: 'relative', width: PW, height: PH,
          background: resolvedPageBg,
          fontFamily: designBodyFont,
          boxShadow: '0 2px 14px rgba(0,0,0,0.22), 0 0 0 1px rgba(0,0,0,0.07)',
          marginBottom: PAGE_GAP, flexShrink: 0, cursor: 'text',
          overflow: 'hidden', userSelect: 'none',
        }}
      >
        {/* Safe React Watermark Overlay (no raw CSS interpolation) */}
        {wm?.enabled && (safeWmImage || wm.text) && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: `translate(-50%, -50%) rotate(${safeWmAngle}deg)`,
              opacity: safeWmOpacity,
              pointerEvents: 'none',
              zIndex: 25,
              userSelect: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {safeWmImage ? (
              <img
                src={safeWmImage}
                alt=""
                style={{ width: 320, height: 320, objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <span
                style={{
                  fontSize: `${safeWmFontSize}px`,
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  color: safeWmColor,
                }}
              >
                {wm.text}
              </span>
            )}
          </div>
        )}
        {isVisible && (
          <>
            {/* Page Border Overlay */}
            {pageSetup.pageBorder && (() => {
              const pb = pageSetup.pageBorder;
              const applyTo = pb.applyTo || 'all';
              if (applyTo === 'firstPage' && pi !== 0) return null;
              if (applyTo === 'exceptFirstPage' && pi === 0) return null;

              const bStyle = pb.style || 'solid';
              const bWidth = `${pb.width || 1}px`;
              const bColor = pb.color || '#000000';
              const inset = 18;

              return (
                <div
                  style={{
                    position: 'absolute',
                    top: inset,
                    bottom: inset,
                    left: inset,
                    right: inset,
                    pointerEvents: 'none',
                    zIndex: 20,
                    borderTop: pb.top ? `${bWidth} ${bStyle} ${bColor}` : 'none',
                    borderBottom: pb.bottom ? `${bWidth} ${bStyle} ${bColor}` : 'none',
                    borderLeft: pb.left ? `${bWidth} ${bStyle} ${bColor}` : 'none',
                    borderRight: pb.right ? `${bWidth} ${bStyle} ${bColor}` : 'none',
                  }}
                />
              );
            })()}

            {/* Printable area */}
            <div style={{ position: 'absolute', top: marginTop, left: marginLeft, width: Math.max(100, PW - marginLeft - marginRight), height: printH, overflow: 'visible' }}>
              
              {/* Column dividers */}
              {(() => {
                const setup = pageSetup;
                const cols = Math.max(1, setup.cols || 1);
                if (cols <= 1) return null;
                const gap = 18;
                const totalW = Math.max(100, PW - marginLeft - marginRight);
                const colLefts: number[] = [];
                if (setup.colLayout === 'left') {
                  const w1 = (totalW - gap) * 0.35;
                  colLefts.push(w1 + gap / 2);
                } else if (setup.colLayout === 'right') {
                  const w1 = (totalW - gap) * 0.65;
                  colLefts.push(w1 + gap / 2);
                } else {
                  const w = (totalW - (cols - 1) * gap) / cols;
                  for (let i = 1; i < cols; i++) {
                    colLefts.push(i * (w + gap) - gap / 2);
                  }
                }
                return colLefts.map((x, i) => (
                  <div key={`col-div-${i}`} style={{
                    position: 'absolute',
                    left: x,
                    top: 0,
                    width: 1,
                    height: printH,
                    backgroundColor: 'rgba(0,0,0,0.1)',
                    pointerEvents: 'none',
                    zIndex: 0,
                  }} />
                ));
              })()}

              {/* Selection highlights */}
              {selRects.map((r, ri) => (
                <div key={`sel-${ri}`} className="ox-selection" style={{
                  position: 'absolute',
                  left: r.x, top: r.y,
                  width: r.w, height: r.h,
                  backgroundColor: 'rgba(173, 214, 255, 0.5)',
                  pointerEvents: 'none', zIndex: 10
                }} />
              ))}

              {/* Table Selection Handle */}
              {Array.from(new Set(page.lines.map(l => doc.paras[l.paraIdx]?.fmt.tableId).filter(Boolean))).map(tId => {
                const firstParaIdx = page.lines.find(l => doc.paras[l.paraIdx]?.fmt.tableId === tId)?.paraIdx;
                if (firstParaIdx === undefined) return null;
                const para = doc.paras[firstParaIdx];
                if (para.fmt.tableRowIdx !== 0 || para.fmt.tableColIdx !== 0) return null; // Only show on first cell

                const pLines = page.lines.filter(l => l.paraIdx === firstParaIdx);
                const firstY = pLines.length > 0
                  ? (pLines[0].yVisual !== undefined ? pLines[0].yVisual - marginTop : pLines[0].y - pi * printH)
                  : 0;
                const left = 0; // The table starts at left=0

                const isThisTableSelected = (() => {
                  if (!sel) return false;
                  const ns = normalizeSel(sel);
                  let firstIdx = -1, lastIdx = -1;
                  for (let idx = 0; idx < doc.paras.length; idx++) {
                    if (doc.paras[idx].fmt?.tableId === tId) {
                      if (firstIdx === -1) firstIdx = idx;
                      lastIdx = idx;
                    }
                  }
                  return firstIdx !== -1 && ns.startPara <= firstIdx && ns.endPara >= lastIdx;
                })();

                return (
                  <div key={`th-${tId}`} 
                    style={{
                      position: 'absolute',
                      top: firstY - 14,
                      left: left - 14,
                      width: 14,
                      height: 14,
                      background: isThisTableSelected ? '#dbeafe' : '#fff',
                      border: `1px solid ${isThisTableSelected ? '#2563eb' : '#ccc'}`,
                      color: isThisTableSelected ? '#1d4ed8' : undefined,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      zIndex: 10
                    }}
                    title="Chọn bảng (Click để chọn, Delete/Backspace để xóa, Chuột phải để mở menu)"
                    onMouseDown={e => {
                      // Trigger table selection synchronously (works for both left and right click)
                      e.stopPropagation();
                      e.preventDefault();
                      if (e.button === 2) {
                        ContextEngine.Open('Table');
                      }
                      const legacy = EditorAPI.getLegacy() as any;
                      legacy?.selectTable?.(tId);
                    }}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12H3M12 3v18M16 8l-4-4-4 4M8 16l4 4 4-4"/></svg>
                  </div>
                );
              })}

              {/* Paragraph Shading and Borders */}
              {(() => {
                const groups: { key: string; paraIdx: number; allParaIndices: number[] }[] = [];
                const seenCellIds = new Set<string>();

                const pageParaIndices = Array.from(new Set(page.lines.map(l => l.paraIdx)));

                for (const pIdx of pageParaIndices) {
                  const p = doc.paras[pIdx];
                  if (!p) continue;
                  if (p.fmt?.tableId && p.fmt?.tableCellId) {
                    const cId = p.fmt.tableCellId;
                    if (!seenCellIds.has(cId)) {
                      seenCellIds.add(cId);
                      const allInCell: number[] = [];
                      for (let i = 0; i < doc.paras.length; i++) {
                        if (doc.paras[i].fmt?.tableCellId === cId) {
                          allInCell.push(i);
                        }
                      }
                      groups.push({ key: `cell-${cId}`, paraIdx: pIdx, allParaIndices: allInCell });
                    }
                  } else {
                    groups.push({ key: `para-${pIdx}`, paraIdx: pIdx, allParaIndices: [pIdx] });
                  }
                }

                const lineLocalTop = (l: typeof page.lines[number]) =>
                  l.yVisual !== undefined ? (l.yVisual - marginTop) : (l.y - pi * printH);

                // Compute row visual tops & max heights on this page
                const maxRowHeights: Record<string, Record<number, number>> = {};
                const rowVisualTops: Record<string, Record<number, number>> = {};
                for (const group of groups) {
                  const p = doc.paras[group.paraIdx];
                  if (p?.fmt?.tableId && p.fmt.tableRowIdx !== undefined) {
                    const tId = p.fmt.tableId;
                    const rIdx = p.fmt.tableRowIdx;
                    const allLines = page.lines.filter(l => group.allParaIndices.includes(l.paraIdx));
                    let cellH = p.fmt.minRowHeight || 20;
                    if (allLines.length) {
                      const padY = p.fmt.tableCellPadY ?? 4;
                      const fY = Math.min(...allLines.map(lineLocalTop)) - padY;
                      const lY = Math.max(...allLines.map(l => lineLocalTop(l) + l.height)) + padY;
                      cellH = Math.max(lY - fY, cellH);
                      if (!rowVisualTops[tId]) rowVisualTops[tId] = {};
                      rowVisualTops[tId][rIdx] = rowVisualTops[tId][rIdx] !== undefined
                        ? Math.min(rowVisualTops[tId][rIdx], fY)
                        : fY;
                    } else {
                      const pLayout = layout.paras[group.paraIdx];
                      if (pLayout) {
                        cellH = Math.max(pLayout.height || 20, cellH);
                      }
                    }
                    if (!maxRowHeights[tId]) maxRowHeights[tId] = {};
                    maxRowHeights[tId][rIdx] = Math.max(maxRowHeights[tId][rIdx] || 0, cellH);
                  }
                }

                return groups.map(group => {
                  const paraIdx = group.paraIdx;
                  const allLines = page.lines.filter(l => group.allParaIndices.includes(l.paraIdx));
                  const para = doc.paras[paraIdx];
                  if (!para) return null;
                  const fmt = para.fmt || {};
                  const isTable = !!fmt.tableId;
                  if (!allLines.length && !isTable) return null;
                  if (!fmt.shading && !fmt.borders && !isTable) return null;
                  
                  let firstY = 0;
                  let lastY = 20;
                  if (allLines.length) {
                    const padY = isTable ? (fmt.tableCellPadY ?? 4) : 0;
                    firstY = Math.min(...allLines.map(lineLocalTop)) - padY;
                    lastY = Math.max(...allLines.map(l => lineLocalTop(l) + l.height)) + padY;
                  } else if (isTable && fmt.tableId && fmt.tableRowIdx !== undefined && rowVisualTops[fmt.tableId]?.[fmt.tableRowIdx] !== undefined) {
                    firstY = rowVisualTops[fmt.tableId][fmt.tableRowIdx];
                    lastY = firstY + (maxRowHeights[fmt.tableId]?.[fmt.tableRowIdx] || fmt.minRowHeight || 20);
                  } else {
                    firstY = (layout.paras[paraIdx]?.y || 0) - pi * printH;
                    lastY = firstY + (layout.paras[paraIdx]?.height || 20);
                  }
                  if (isTable && fmt.tableId && fmt.tableRowIdx !== undefined && rowVisualTops[fmt.tableId]?.[fmt.tableRowIdx] !== undefined) {
                    firstY = rowVisualTops[fmt.tableId][fmt.tableRowIdx];
                  }
                  
                  let height = Math.max(lastY - firstY, fmt.minRowHeight || 0);
                  if (isTable && fmt.tableId && fmt.tableRowIdx !== undefined) {
                    const tId = fmt.tableId;
                    const rIdx = fmt.tableRowIdx;
                    const rSpan = fmt.tableRowSpan || 1;
                    let sumH = 0;
                    for (let r = rIdx; r < rIdx + rSpan; r++) {
                      const rh = maxRowHeights[tId]?.[r];
                      if (rh !== undefined) sumH += rh;
                      else if (r === rIdx) sumH += height;
                    }
                    height = Math.max(height, sumH);
                  }
                 
                 let left = fmt.leftIndent || 0;
                 let right = fmt.rightIndent || 0;
                 let width: string | number = 'auto';
                 let b = isTable ? (fmt.tableBorders || fmt.borders || {}) : (fmt.borders || {});
                 // For tables: use custom shading (user-set) if available, otherwise fall back to theme tableBg
                 let shading = isTable ? (fmt.shading || fmt.tableBg) : fmt.shading;

                 if (isTable && fmt.tableColWidths && fmt.tableColIdx !== undefined) {
                    const cIdx = fmt.tableColIdx;
                    const cSpan = fmt.tableColSpan || 1;
                    const colWidths = fmt.tableColWidths;
                    const contentW = Math.max(100, PW - marginLeft - marginRight);
                    const avgColW = colWidths.length > 0
                      ? colWidths.reduce((a, b) => a + b, 0) / colWidths.length
                      : Math.max(60, contentW / Math.max(1, cIdx + cSpan));

                    const parentLeft = colWidths.slice(0, cIdx).reduce((a, b) => a + b, 0)
                      + (cIdx > colWidths.length ? (cIdx - colWidths.length) * avgColW : 0);
                    const sliceW = colWidths.slice(cIdx, cIdx + cSpan).reduce((a, b) => a + b, 0);
                    const parentWidth = sliceW > 0 ? sliceW : Math.max(40, avgColW * cSpan);

                    const subCols = fmt.tableSubCols || 1;
                    const subCIdx = fmt.tableSubColIdx || 0;

                    width = parentWidth / subCols;
                    left = parentLeft + subCIdx * width;
                    right = 0; // overrides rightIndent for tables
                   
                   // Dynamic Table Styling
                   const styleId = fmt.tableStyleId;
                   if (styleId) {
                     const rIdx = fmt.tableRowIdx || 0;
                     const cIdx = fmt.tableColIdx || 0;
                     const isHeader = fmt.tableHeaderRow && rIdx === 0;
                     const isBanded = fmt.tableBandedRows && (rIdx % 2 !== 0);
                     const isBandedCol = fmt.tableBandedColumns && (cIdx % 2 !== 0);
                     const isFirstCol = fmt.tableFirstColumn && cIdx === 0;
                     
                     let maxR = 0;
                     let maxC = 0;
                     const tId = fmt.tableId;
                     if (tId) {
                       for (let i = 0; i < doc.paras.length; i++) {
                         const p = doc.paras[i];
                         if ((p.fmt || {}).tableId === tId) {
                           if (((p.fmt || {}).tableRowIdx || 0) > maxR) maxR = (p.fmt || {}).tableRowIdx!;
                           if (((p.fmt || {}).tableColIdx || 0) > maxC) maxC = (p.fmt || {}).tableColIdx!;
                         }
                       }
                     }
                     const isLastRow = rIdx === maxR;
                     const isLastCol = cIdx === maxC;
                     
                     let baseStyle = styleId;
                     let theme = 'slate';
                     if (styleId.startsWith('BlueStyle')) { theme = 'blue'; baseStyle = styleId.replace('BlueStyle', 'Style'); }
                     if (styleId.startsWith('GreenStyle')) { theme = 'green'; baseStyle = styleId.replace('GreenStyle', 'Style'); }

                     let baseColor = '#ffffff';
                     let altColor = '#f1f5f9';
                     let headColor = '#334155';
                     let firstColColor = '#f1f5f9';
                     let borderColor = '#94a3b8';

                     if (theme === 'blue') {
                       headColor = '#1d4ed8';
                       altColor = '#eff6ff';
                       firstColColor = '#eff6ff';
                       borderColor = '#60a5fa';
                     } else if (theme === 'green') {
                       headColor = '#15803d';
                       altColor = '#f0fdf4';
                       firstColColor = '#f0fdf4';
                       borderColor = '#4ade80';
                     }

                     if (!shading) {
                       if (isHeader) shading = headColor;
                       else if (isFirstCol) shading = firstColColor;
                       else if (isBanded || isBandedCol) shading = altColor;
                       else shading = baseColor;
                     }

                   let bTheme: any = {
                     top: { width: 1, style: 'none', color: borderColor },
                     bottom: { width: 1, style: 'none', color: borderColor },
                     left: { width: 1, style: 'none', color: borderColor },
                     right: { width: 1, style: 'none', color: borderColor }
                   };

                   if (!fmt.tableBorders) {
                     if (baseStyle === 'Style1') {
                       if (isHeader) bTheme.bottom = { width: 1, style: 'solid', color: borderColor };
                     } else if (baseStyle === 'Style2' || baseStyle === 'Style4') {
                       bTheme.top.style = rIdx === 0 ? 'solid' : 'solid';
                       bTheme.bottom.style = isLastRow ? 'solid' : 'solid';
                     } else if (baseStyle === 'Style3') {
                       bTheme.top.style = 'dashed'; bTheme.bottom.style = 'dashed';
                       bTheme.left.style = 'dashed'; bTheme.right.style = 'dashed';
                       if (isHeader) bTheme.bottom.style = 'dashed';
                     } else if (baseStyle === 'Style5') {
                       if (rIdx === 0) bTheme.top.style = 'solid';
                       if (isLastRow) bTheme.bottom.style = 'solid';
                       if (isHeader) bTheme.bottom.style = 'solid';
                       if (cIdx === 0) bTheme.right.style = 'solid';
                       if (cIdx === 1) bTheme.left.style = 'solid';
                     } else if (baseStyle === 'Style6') {
                       bTheme.left.style = 'solid'; bTheme.right.style = 'solid';
                       bTheme.top.style = rIdx === 0 ? 'solid' : 'dashed';
                       bTheme.bottom.style = isLastRow ? 'solid' : 'dashed';
                       if (isHeader) bTheme.bottom.style = 'solid';
                     } else if (baseStyle === 'Style7') {
                       bTheme.top.style = 'solid'; bTheme.bottom.style = 'solid'; bTheme.left.style = 'solid'; bTheme.right.style = 'solid';
                       if (isHeader) {
                         if (cIdx > 0) bTheme.left.color = '#ffffff';
                         if (!isLastCol) bTheme.right.color = '#ffffff';
                       }
                     }
                   }

                   // Merge custom borders on top of theme borders
                   const cb = fmt.borders || {};
                   b = {
                     top: cb.top !== undefined ? cb.top : bTheme.top,
                     bottom: cb.bottom !== undefined ? cb.bottom : bTheme.bottom,
                     left: cb.left !== undefined ? cb.left : bTheme.left,
                     right: cb.right !== undefined ? cb.right : bTheme.right
                   };
                   
                   const subCols = fmt.tableSubCols || 1;
                   const subCIdx = fmt.tableSubColIdx || 0;
                   const subRows = fmt.tableSubRows || 1;
                   const subRIdx = fmt.tableSubRowIdx || 0;

                   if (subCols > 1 && subCIdx < subCols - 1) {
                     b.right = { width: 1, style: 'solid' as any, color: borderColor };
                   }
                   if (subRows > 1 && subRIdx < subRows - 1) {
                     b.bottom = { width: 1, style: 'solid' as any, color: borderColor };
                   }
                 }
               }

                 let isCellSelected = false;
                 if (sel && isTable) {
                   const ns = normalizeSel(sel);
                   const startP = doc.paras[ns.startPara];
                   const endP = doc.paras[ns.endPara];

                   if ((startP?.fmt || {}).tableId === fmt.tableId && (endP?.fmt || {}).tableId === fmt.tableId) {
                     const startRow = (startP.fmt || {}).tableRowIdx ?? 0;
                     const endRow = (endP.fmt || {}).tableRowIdx ?? 0;
                     const startCol = (startP.fmt || {}).tableColIdx ?? 0;
                     const endCol = (endP.fmt || {}).tableColIdx ?? 0;

                     const minRow = Math.min(startRow, endRow);
                     const maxRow = Math.max(startRow, endRow);
                     const minCol = Math.min(startCol, endCol);
                     const maxCol = Math.max(startCol, endCol);

                     const rIdx = fmt.tableRowIdx ?? 0;
                     const cIdx = fmt.tableColIdx ?? 0;

                     if (rIdx >= minRow && rIdx <= maxRow && cIdx >= minCol && cIdx <= maxCol) {
                       isCellSelected = true;
                     }
                   } else {
                     isCellSelected = paraIdx >= ns.startPara && paraIdx <= ns.endPara;
                   }
                 }

                 if (fmt.isCovered) return null;

                 const subRows = fmt.tableSubRows || 1;
                 const subRIdx = fmt.tableSubRowIdx || 0;
                 let cellHeight = height / subRows;
                 let cellY = firstY + subRIdx * cellHeight;

                 const rSpan = fmt.tableRowSpan || 1;
                 if (rSpan > 1 && isTable && fmt.tableId) {
                   const rIdx = fmt.tableRowIdx || 0;
                   const tId = fmt.tableId;
                   const targetRowEnd = rIdx + rSpan - 1;
                   let spanTotalH = 0;
                   for (let r = rIdx; r <= targetRowEnd; r++) {
                     const rowH = maxRowHeights[tId]?.[r];
                     if (rowH !== undefined) spanTotalH += rowH;
                   }
                   if (spanTotalH > 0) {
                     cellHeight = Math.max(height, spanTotalH);
                   }
                 }

                 return (
                   <div key={`bg-${pi}-${paraIdx}`} style={{
                     position: 'absolute',
                     top: cellY,
                     left: left,
                     right: width === 'auto' ? right : undefined,
                     width: width !== 'auto' ? width : undefined,
                     height: cellHeight,
                     backgroundColor: shading || 'transparent',
                     borderTop: b.top ? `${b.top.width}px ${b.top.style==='thick'?'solid':b.top.style} ${b.top.color}` : 'none',
                     borderBottom: b.bottom ? `${b.bottom.width}px ${b.bottom.style==='thick'?'solid':b.bottom.style} ${b.bottom.color}` : 'none',
                     borderLeft: b.left ? `${b.left.width}px ${b.left.style==='thick'?'solid':b.left.style} ${b.left.color}` : 'none',
                     borderRight: b.right ? `${b.right.width}px ${b.right.style==='thick'?'solid':b.right.style} ${b.right.color}` : 'none',
                     boxSizing: 'border-box',
                   }}>
                     {isCellSelected && (
                       <div style={{
                         position: 'absolute',
                         top: 0, left: 0, right: 0, bottom: 0,
                         backgroundColor: 'rgba(180, 213, 255, 0.45)',
                         border: '1.5px solid #2b579a',
                         boxSizing: 'border-box',
                         pointerEvents: 'none',
                         zIndex: 5
                       }} />
                     )}
                   </div>
                 );
               });
             })()}

              {/* Text lines */}
              {(() => {
                const printableW = Math.max(100, PW - marginLeft - marginRight);
                const pageLineTop = (l: typeof page.lines[number]) =>
                  l.yVisual !== undefined ? (l.yVisual - marginTop) : (l.y - pi * printH);
                const rowRangeByRowId: Record<string, { top: number; bottom: number; minH: number }> = {};
                const cellRangeByCellId: Record<string, { top: number; bottom: number }> = {};
                for (const l of page.lines) {
                  const p = doc.paras[l.paraIdx];
                  if (!p?.fmt?.tableId || p.fmt.isCovered) continue;
                  const t = pageLineTop(l);
                  const b = t + l.height;
                  const padY = p.fmt.tableCellPadY ?? 4;
                  if (p.fmt.tableRowId) {
                    const r = rowRangeByRowId[p.fmt.tableRowId];
                    if (!r) rowRangeByRowId[p.fmt.tableRowId] = { top: t - padY, bottom: b + padY, minH: p.fmt.minRowHeight || 0 };
                    else {
                      r.top = Math.min(r.top, t - padY);
                      r.bottom = Math.max(r.bottom, b + padY);
                      r.minH = Math.max(r.minH, p.fmt.minRowHeight || 0);
                    }
                  }
                  if (p.fmt.tableCellId) {
                    const c = cellRangeByCellId[p.fmt.tableCellId];
                    if (!c) cellRangeByCellId[p.fmt.tableCellId] = { top: t, bottom: b };
                    else {
                      c.top = Math.min(c.top, t);
                      c.bottom = Math.max(c.bottom, b);
                    }
                  }
                }

                return page.lines.map(line => {
                  let lineLocalY = pageLineTop(line);
                  let lineLeft = line.xOffset || 0;
                  const para = doc.paras[line.paraIdx];
                  if (para?.fmt?.isCovered) return null;

                  if (para?.fmt?.tableId && para?.fmt?.cellVAlign && para.fmt.tableRowId && para.fmt.tableCellId) {
                    const vAlign = para.fmt.cellVAlign;
                    const rr = rowRangeByRowId[para.fmt.tableRowId];
                    const cr = cellRangeByCellId[para.fmt.tableCellId];
                    if (rr && cr && (para.fmt.tableRowSpan || 1) === 1) {
                      const padY = para.fmt.tableCellPadY ?? 4;
                      const rowH = Math.max(rr.minH, rr.bottom - rr.top);
                      const cellContentH = cr.bottom - cr.top;
                      const innerAvailH = Math.max(0, rowH - padY * 2);
                      if (vAlign === 'middle') {
                        lineLocalY += Math.max(0, (innerAvailH - cellContentH) / 2);
                      } else if (vAlign === 'bottom') {
                        lineLocalY += Math.max(0, innerAvailH - cellContentH);
                      }
                    }
                  }
                const { listType, listLevel = 0 } = para?.fmt ?? {};
                const isTableCellLine = Boolean(para?.fmt?.tableId && line.bounds);
                const cellClipPath = isTableCellLine
                  ? `inset(-6px ${Math.max(0, printableW - line.bounds.right)}px -6px ${Math.max(0, line.bounds.left)}px)`
                  : undefined;

                return (
                  <div key={`${pi}-${line.paraIdx}-${line.lineIdx}`}
                    style={{ position: 'absolute', top: lineLocalY, left: lineLeft, right: 0, height: line.height, overflow: 'visible', clipPath: cellClipPath }}>
                    
                    {/* Line Number Marker */}
                    {pageSetup.lineNumbers && pageSetup.lineNumbers !== 'none' && !para?.fmt?.suppressLineNumbers && (() => {
                      const mode = pageSetup.lineNumbers;
                      let num = 1;
                      if (mode === 'restart-page') {
                        num = page.lines.indexOf(line) + 1;
                      } else {
                        let prevLinesCount = 0;
                        for (let p = 0; p < pi; p++) {
                          prevLinesCount += pages[p]?.lines?.length || 0;
                        }
                        num = prevLinesCount + page.lines.indexOf(line) + 1;
                      }
                      return (
                        <span style={{
                          position: 'absolute',
                          left: -28,
                          top: 0,
                          height: line.height,
                          lineHeight: `${line.height}px`,
                          fontSize: '11px',
                          fontFamily: 'Consolas, monospace',
                          color: '#64748b',
                          userSelect: 'none',
                          pointerEvents: 'none'
                        }}>
                          {num}
                        </span>
                      );
                    })()}

                    {/* Bullet / number prefix */}
                    {listType && line.lineIdx === 0 && (() => {
                      const fmt = para.fmt || {};
                      const bType = fmt.bulletType || 'symbol';
                      const bChar = fmt.bulletChar || (listType === 'bullet' ? LIST_BULLETS[listLevel % LIST_BULLETS.length] : layout.paras[line.paraIdx]?.numberStr || `${listLevel + 1}.`);
                      const bFont = fmt.bulletFont || 'Calibri, sans-serif';
                      const bColor = fmt.bulletColor || '#222';
                      const bSize = ((fmt.bulletSize ?? 100) / 100) * (DEF_SIZE * PT_PX);
                      
                      if (bType === 'image' && fmt.bulletImage) {
                        const img = getCachedImage(fmt.bulletImage, forceUpdate);
                        return (
                          <img 
                            src={img?.src} 
                            style={{
                              position: 'absolute',
                              left: (listLevel + 1) * BULLET_INDENT - 16,
                              top: (line.height - bSize) / 2,
                              width: bSize, height: bSize,
                              objectFit: 'contain'
                            }} 
                            alt="*"
                          />
                        );
                      }
                      
                      return (
                        <span style={{
                          position: 'absolute',
                          left: (listLevel + 1) * BULLET_INDENT - 16,
                          top: 0, height: line.height, lineHeight: `${line.height}px`,
                          fontSize: bSize + 'px',
                          fontFamily: bFont,
                          color: bColor,
                        }}>
                          {bChar}
                        </span>
                      );
                    })()}

                    {/* Tokens */}
                    {line.tokens.map((tok, ti) => {
                      const f = tok.fmt;
                      if (f.hiddenText) return null;

                      const shift = f.superscript ? -4 : f.subscript ? 3 : (f.baselineShift ?? 0);
                      const scale = (f.superscript || f.subscript) ? 0.75 : 1;
                      
                      let textDecoration = [];
                      if (f.underline && !f.doubleUnderline) textDecoration.push('underline');
                      if (f.doubleUnderline) textDecoration.push('underline double');
                      if (f.strike && !f.doubleStrike) textDecoration.push('line-through');
                      if (f.doubleStrike) textDecoration.push('line-through double');

                      const textShadows = [];
                      if (f.effects?.shadow) textShadows.push('2px 2px 3px rgba(0,0,0,0.4)');
                      if (f.effects?.glow) textShadows.push('0 0 5px rgba(0,100,255,0.8)');
                      if (f.effects?.emboss) textShadows.push('-1px -1px 1px rgba(255,255,255,0.7), 1px 1px 2px rgba(0,0,0,0.6)');
                      if (f.effects?.engrave) textShadows.push('-1px -1px 1px rgba(0,0,0,0.6), 1px 1px 1px rgba(255,255,255,0.7)');

                      const fontFeatures = [];
                      if (f.typography?.kerning === false) fontFeatures.push('"kern" 0');
                      if (f.typography?.ligatures === false) fontFeatures.push('"liga" 0');
                      if (f.smallCaps) fontFeatures.push('"smcp" 1');
                      
                      let textToRender = tok.text;
                      if (f.allCaps) textToRender = textToRender.toUpperCase();

                      if (f.inlineSmartArtId && doc.smartArts?.[f.inlineSmartArtId]) {
                        const saId = f.inlineSmartArtId;
                        const sa = doc.smartArts[saId];
                        return (
                          <span
                            key={`sa-${line.paraIdx}-${line.lineIdx}-${ti}`}
                            style={{ display: 'inline-block', position: 'relative' }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              onSmartArtClick?.(saId);
                            }}
                          >
                            <SmartArtRenderer 
                              smartArt={sa} 
                              width={400} 
                              height={300} 
                              selectedNodeId={selectedSmartArtId === saId ? selectedSmartArtNodeId : undefined}
                              onNodeClick={(nodeId) => {
                                onSmartArtClick?.(saId, nodeId);
                              }}
                              onNodeDoubleClick={(nodeId, x, y, w, h) => {
                                onSmartArtDoubleClick?.(saId, nodeId, x, y, w, h);
                              }}
                            />
                          </span>
                        );
                      }

                      if (f.inlineImage) {
                        const rot = f.imageRotation ?? 0;
                        const flipH = f.imageFlipH ?? false;
                        const flipV = f.imageFlipV ?? false;
                        const w = f.imageWidth ?? 100;
                        const h = f.imageHeight ?? 100;
                        const transform = `rotate(${rot}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`;

                        const para = doc.paras[line.paraIdx];
                        let runIdx = -1;
                        let charCount = 0;
                        if (para) {
                          for (let ri = 0; ri < para.runs.length; ri++) {
                            charCount += para.runs[ri].text.length;
                            if (charCount > tok.charStart) { runIdx = ri; break; }
                          }
                        }
                        const isSelected = selectedImage?.paraIdx === line.paraIdx && selectedImage?.runIdx === runIdx;

                        return (
                          <ImageToken
                            key={ti}
                            src={f.inlineImage}
                            w={w} h={h}
                            transform={transform}
                            isSelected={isSelected}
                            tokX={tok.x}
                            lineHeight={line.height}
                            onSelect={(e?: React.MouseEvent) => { if (onImageClick && runIdx >= 0) onImageClick(line.paraIdx, runIdx, e as React.MouseEvent); }}
                            onAction={onImageAction ? (action) => onImageAction(action, line.paraIdx, runIdx) : undefined}
                            onResize={onImageResize ? (nw, nh) => onImageResize(line.paraIdx, runIdx, nw, nh) : undefined}
                          />
                        );
                      }

                      return (
                        <span key={ti} style={{
                          position: 'absolute',
                          left: tok.x, top: shift,
                          width: tok.text === '\t' ? tok.width : undefined,
                          height: line.height, lineHeight: `${line.height}px`,
                          whiteSpace: 'pre',
                          fontSize: `${((f.fontSize ?? DEF_SIZE) * PT_PX).toFixed(2)}px`,
                          fontWeight: f.bold ? 'bold' : 'normal',
                          fontStyle: f.italic ? 'italic' : 'normal',
                          fontFamily: f.fontFamily
                            ? `${f.fontFamily.replace(/['"]/g, '')}, Arial, sans-serif`
                            : `var(--ox-design-body-font, ${DEF_FONT}, Arial, sans-serif)`,
                          fontFeatureSettings: fontFeatures.length > 0 ? fontFeatures.join(', ') : undefined,
                          transform: `scaleX(${(f.fontScale ?? 100) / 100})`,
                          transformOrigin: 'left top',
                          letterSpacing: f.letterSpacing ? `${f.letterSpacing * (96/72)}px` : undefined,
                          color: f.color ?? '#000',
                          background: f.highlight ?? 'transparent',
                          textDecoration: textDecoration.filter(Boolean).join(' ') || 'none',
                          textShadow: textShadows.length > 0 ? textShadows.join(', ') : undefined,
                        }}>
                          {tok.text === '\t' ? '' : textToRender}
                        </span>
                      );
                    })}
                    
                    {/* Formatting Marks */}
                    {formatMarks && doc.paras[line.paraIdx] && (
                      <span style={{
                        position: 'absolute',
                        left: line.tokens.length ? line.tokens[line.tokens.length - 1].x + line.tokens[line.tokens.length - 1].width + 2 : 0,
                        top: 0,
                        height: line.height, lineHeight: `${line.height}px`,
                        color: '#3498db', fontSize: (DEF_SIZE * PT_PX) + 'px', fontFamily: 'Arial, sans-serif'
                      }}>
                        {line.charEnd >= paraLen(doc.paras[line.paraIdx]) ? '¶' : '↵'}
                      </span>
                    )}
                  </div>
                );
                });
              })()}

              {/* Caret */}
              {sc && sc.pageIdx === pi && (
                <div className="ox-caret" style={{
                  position: 'absolute',
                  left:   sc.x - marginLeft,
                  top:    sc.localY - marginTop,
                  width:  1.5, height: sc.height,
                  background: '#000',
                  animation:  'oxBlink 1.1s step-start infinite',
                  pointerEvents: 'none', zIndex: 20,
                }} />
              )}
            </div>

            {/* Headers and Footers */}
            {!isEditingHeaderFooter && page.headerLayout && page.headerLayout.paras.length > 0 && (() => {
              const hTop = Math.max(12, pageSetup.headerDist ?? Math.round(pageSetup.marginTop * 0.35));
              const hHeight = Math.max(20, pageSetup.marginTop - hTop - 6);
              return (
              <div style={{ position: 'absolute', top: hTop, left: pageSetup.marginLeft, width: Math.max(100, PW - pageSetup.marginLeft - pageSetup.marginRight), height: hHeight, overflow: 'hidden', pointerEvents: 'none', zIndex: 10 }}>
                {page.headerLayout.paras.flatMap(lp => lp.lines.map((hl, hli) => (
                  <div key={`hdr-${pi}-${lp.paraIdx}-${hli}`} style={{ position: 'absolute', top: hl.y, left: 0, right: 0, height: hl.height }}>
                    {hl.tokens.map((tok, ti) => (
                      tok.fmt.inlineImage ? (
                        <img key={ti} src={tok.fmt.inlineImage} alt="" style={{ position: 'absolute', left: tok.x, top: 0, width: tok.fmt.imageWidth || 80, height: tok.fmt.imageHeight || 30, objectFit: 'contain' }} />
                      ) : (
                        <span key={ti} style={{
                          position: 'absolute', left: tok.x, top: 0, height: hl.height, lineHeight: `${hl.height}px`, whiteSpace: 'pre',
                          fontSize: `${((tok.fmt.fontSize ?? 10) * PT_PX).toFixed(2)}px`,
                          fontWeight: tok.fmt.bold ? 'bold' : 'normal', fontStyle: tok.fmt.italic ? 'italic' : 'normal',
                          fontFamily: `${(tok.fmt.fontFamily || DEF_FONT).replace(/['"]/g, '')}, Arial, sans-serif`,
                          color: tok.fmt.color ?? '#334155',
                        }}>{tok.text === '\t' ? '' : tok.text}</span>
                      )
                    ))}
                  </div>
                )))}
              </div>
              );
            })()}
            {!isEditingHeaderFooter && !page.headerLayout?.paras?.length && (pageSetup.headerL || pageSetup.headerC || pageSetup.headerR) && (
              <div style={{ position: 'absolute', top: pageSetup.marginTop / 2, left: pageSetup.marginLeft, right: pageSetup.marginRight, display: 'flex', height: 32, alignItems: 'center', fontFamily: 'Arial, sans-serif', fontSize: 14, color: '#000', pointerEvents: 'none', zIndex: 10 }}>
                <div style={{ flex: 1, textAlign: 'left' }}>{pageSetup.headerL}</div>
                <div style={{ flex: 1, textAlign: 'center' }}>{pageSetup.headerC}</div>
                <div style={{ flex: 1, textAlign: 'right' }}>{pageSetup.headerR}</div>
              </div>
            )}
            {!isEditingHeaderFooter && page.footerLayout && page.footerLayout.paras.length > 0 && (() => {
              const fBottom = Math.max(10, pageSetup.footerDist ?? Math.round(pageSetup.marginBottom * 0.25));
              const fHeight = Math.max(20, pageSetup.marginBottom - fBottom - 4);
              return (
              <div style={{ position: 'absolute', bottom: fBottom, left: pageSetup.marginLeft, width: Math.max(100, PW - pageSetup.marginLeft - pageSetup.marginRight), height: fHeight, overflow: 'hidden', pointerEvents: 'none', zIndex: 10 }}>
                {page.footerLayout.paras.flatMap(lp => lp.lines.map((fl, fli) => (
                  <div key={`ftr-${pi}-${lp.paraIdx}-${fli}`} style={{ position: 'absolute', top: fl.y, left: 0, right: 0, height: fl.height }}>
                    {fl.tokens.map((tok, ti) => (
                      tok.fmt.inlineImage ? (
                        <img key={ti} src={tok.fmt.inlineImage} alt="" style={{ position: 'absolute', left: tok.x, top: 0, width: tok.fmt.imageWidth || 80, height: tok.fmt.imageHeight || 30, objectFit: 'contain' }} />
                      ) : (
                        <span key={ti} style={{
                          position: 'absolute', left: tok.x, top: 0, height: fl.height, lineHeight: `${fl.height}px`, whiteSpace: 'pre',
                          fontSize: `${((tok.fmt.fontSize ?? 10) * PT_PX).toFixed(2)}px`,
                          fontWeight: tok.fmt.bold ? 'bold' : 'normal', fontStyle: tok.fmt.italic ? 'italic' : 'normal',
                          fontFamily: `${(tok.fmt.fontFamily || DEF_FONT).replace(/['"]/g, '')}, Arial, sans-serif`,
                          color: tok.fmt.color ?? '#334155',
                        }}>{tok.text === '\t' ? '' : tok.text}</span>
                      )
                    ))}
                  </div>
                )))}
              </div>
              );
            })()}
            {!isEditingHeaderFooter && !page.footerLayout?.paras?.length && (
              <div style={{ position: 'absolute', bottom: pageSetup.marginBottom / 2, left: pageSetup.marginLeft, right: pageSetup.marginRight, display: 'flex', height: 32, alignItems: 'center', fontFamily: 'Arial, sans-serif', fontSize: 14, color: '#000', pointerEvents: 'none', zIndex: 10 }}>
                <div style={{ flex: 1, textAlign: 'left' }}>{pageSetup.footerL}</div>
                <div style={{ flex: 1, textAlign: 'center', fontSize: 12, fontWeight: 'bold', fontFamily: 'Times New Roman, serif' }}>
                  {pageSetup.footerC ?? (page.section.footers === undefined ? (pi + 1) : '')}
                </div>
                <div style={{ flex: 1, textAlign: 'right' }}>{pageSetup.footerR}</div>
              </div>
            )}
          </>
        )}
        
        {/* Mini Toolbar */}
        {showMiniToolbar && sc && sc.pageIdx === pi && (
          <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 10000 }}>
             {(() => {
               const useSel = selRects && selRects.length > 0;
               const tTop = useSel ? Math.max(0, selRects[0].y + marginTop - 40) : Math.max(0, sc.localY - 40);
               const tLeft = useSel ? Math.max(0, selRects[0].x + marginLeft) : Math.max(0, sc.x - 50);
               return (
                 <div style={{ pointerEvents: 'auto', position: 'absolute', top: tTop, left: tLeft }}>
                    <MiniToolbar
                      top={0}
                      left={0}
                      isInTable={!!doc.paras[sel?.focus.paraIdx || 0]?.fmt.tableId}
                      onAction={() => setShowMiniToolbar?.(false)}
                    />
                 </div>
               );
             })()}
          </div>
        )}
      </div>
    );
}

class RenderEngineImpl {
  public RenderPage(props: RenderPageProps): React.ReactNode {
    return renderPageImpl(props);
  }
}

export const RenderEngine = new RenderEngineImpl();
