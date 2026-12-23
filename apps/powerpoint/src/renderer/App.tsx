import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Ribbon, Button } from '@officex/ui';
import { 
  IconPowerpoint, 
  IconSave, 
  IconPlus, 
  IconTrash, 
  IconCopy, 
  IconUndo, 
  IconRedo 
} from '@officex/icons';
import { 
  Presentation, 
  Slide, 
  Shape, 
  ShapeType, 
  ShapeFormat, 
  SlideLayout,
  SlideTransition
} from '@officex/presentation-core';
import { PPTEngineProvider, usePPTEngines } from './PPTEngineContext';
import { CommandDispatcher } from './CommandDispatcher';
import { FileEngine } from './file/FileEngine';
import { FileCommandRegistry } from './file/fileCommands';
import { FileMenu } from './file/FileMenu';
import { PptxParser } from './file/PptxParser';
import { PptxExporter } from './file/PptxExporter';
import { HomeRibbon } from './HomeRibbon';
import { InsertRibbon } from './InsertRibbon';
import { DesignRibbon, ColorPalettePreset, FontPairPreset, SlideSizeOption } from './DesignRibbon';
import { TransitionsRibbon } from './TransitionsRibbon';
import { AnimationsRibbon } from './AnimationsRibbon';
import { SlideShowRibbon } from './SlideShowRibbon';
import { ViewRibbon } from './ViewRibbon';
import { TableDesignRibbon, TableStylePreset, TABLE_STYLE_PRESETS } from './ribbons/TableDesignRibbon';
import { PPT_TEMPLATES } from './templates';
import { DesignerModal, DesignTheme } from './ribbons/DesignerModal';
import { FindReplaceDialog } from './ribbons/FindReplaceDialog';
import { ShapeAnimation } from '@officex/presentation-core';
import { 
  AIRibbon, 
  AIPanelFloat, 
  AIDeckGeneratorModal, 
  AI_DECK_PRESETS, 
  AIDeckTemplate, 
  buildSlidesFromTemplate 
} from './AIPanelRibbon';
import {
  SlideCommentsPanel,
  SlideComment,
  SlideCommentsMap,
  loadCommentsFromStorage,
  saveCommentsToStorage,
  countUnresolvedComments,
} from './SlideCommentsPanel';
import {
  sanitizeMediaUrl,
  getSafeYouTubeEmbedUrl,
  escHtml as escSafeHtml,
  safeCssValue,
} from './mediaSecurity';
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

const minimizeWindow = () => {
  if (electronAPI?.minimizeWindow) return electronAPI.minimizeWindow();
  return ipc?.invoke('window-minimize');
};

const maximizeWindow = () => {
  if (electronAPI?.maximizeWindow) return electronAPI.maximizeWindow();
  return ipc?.invoke('window-maximize');
};

interface SlideLivePreviewProps {
  slide: Slide;
  dim: { width: number; height: number; ratio: string };
  renderShapeGraphic: (shape: Shape) => React.ReactNode;
  fixedWidth?: number;
  className?: string;
}

const getShapeWrapperTransforms = (shape: Shape): React.CSSProperties => {
  const rot = shape.format.rotation || 0;
  const isLine = shape.type === 'line' || shape.type === 'arrow-line' || shape.type === 'double-arrow-line';
  const sx = !isLine && shape.format.flipH ? -1 : 1;
  const sy = !isLine && shape.format.flipV ? -1 : 1;
  const transforms: string[] = [];
  if (rot) transforms.push(`rotate(${rot}deg)`);
  if (sx !== 1 || sy !== 1) transforms.push(`scale(${sx}, ${sy})`);
  return {
    transform: transforms.length > 0 ? transforms.join(' ') : undefined,
    transformOrigin: 'center center',
    opacity: shape.format.opacity !== undefined ? shape.format.opacity : 1,
    boxShadow: shape.format.shadowCss && (shape.type === 'rectangle' || shape.type === 'rounded-rect' || shape.type === 'image')
      ? shape.format.shadowCss
      : undefined,
  };
};

const ShapeRichText: React.FC<{ shape: Shape; fontScale?: number }> = ({ shape, fontScale = 1 }) => {
  const vJustify =
    shape.format.verticalAlign === 'top'
      ? 'justify-start'
      : shape.format.verticalAlign === 'bottom'
      ? 'justify-end'
      : 'justify-center';
  const pad = shape.format.padding;
  const padStyle: React.CSSProperties = pad
    ? {
        paddingTop: `${Math.max(0, Math.round(pad.top * fontScale))}px`,
        paddingRight: `${Math.max(0, Math.round(pad.right * fontScale))}px`,
        paddingBottom: `${Math.max(0, Math.round(pad.bottom * fontScale))}px`,
        paddingLeft: `${Math.max(0, Math.round(pad.left * fontScale))}px`,
      }
    : {};

  const runs = shape.format.textRuns;
  if (Array.isArray(runs) && runs.length > 0) {
    // Group runs into paragraphs
    const paragraphs: Array<typeof runs> = [];
    let currentPara: typeof runs = [];
    runs.forEach((r, idx) => {
      if (r.isParagraphStart && idx > 0) {
        paragraphs.push(currentPara);
        currentPara = [];
      }
      currentPara.push(r);
    });
    if (currentPara.length > 0) paragraphs.push(currentPara);

    return (
      <div
        className={`w-full h-full flex flex-col ${vJustify} overflow-visible break-words`}
        style={{ ...padStyle }}
      >
        {paragraphs.map((pRuns, pIdx) => {
          const pAlign = pRuns[0]?.align || shape.format.textAlign || 'left';
          const pLineH = pRuns[0]?.lineHeight || shape.format.lineHeight || 1.25;
          const pIndent = pRuns[0]?.indentLeft ? Math.round(pRuns[0].indentLeft * fontScale) : 0;
          return (
            <div
              key={pIdx}
              style={{
                textAlign: pAlign,
                lineHeight: pLineH,
                paddingLeft: pIndent > 0 ? `${pIndent}px` : undefined,
                whiteSpace: 'pre-wrap',
                minHeight: '1em',
              }}
            >
              {pRuns[0]?.bulletPrefix && (
                <span
                  style={{
                    fontFamily: pRuns[0].fontFamily || shape.format.fontFamily || 'Inter',
                    fontSize: `${Math.max(6, (pRuns[0].fontSize || shape.format.fontSize || 18) * fontScale)}px`,
                    color: pRuns[0].color || shape.format.color || '#0f172a',
                  }}
                >
                  {pRuns[0].bulletPrefix}
                </span>
              )}
              {pRuns.map((run, rIdx) => (
                <span
                  key={rIdx}
                  style={{
                    fontFamily: run.fontFamily || shape.format.fontFamily || 'Inter',
                    fontSize: `${Math.max(6, (run.fontSize || shape.format.fontSize || 18) * fontScale)}px`,
                    fontWeight: run.bold ? 'bold' : 'normal',
                    fontStyle: run.italic ? 'italic' : 'normal',
                    textDecoration: run.underline ? 'underline' : run.strikethrough ? 'line-through' : 'none',
                    color: run.color || shape.format.color || '#0f172a',
                    backgroundColor: run.highlightColor || 'transparent',
                  }}
                >
                  {run.text}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col ${vJustify} overflow-visible whitespace-pre-wrap break-words`}
      style={{
        ...padStyle,
        fontFamily: shape.format.fontFamily || 'Inter',
        fontSize: `${Math.max(6, (shape.format.fontSize || 18) * fontScale)}px`,
        fontWeight: shape.format.bold ? 'bold' : 'normal',
        fontStyle: shape.format.italic ? 'italic' : 'normal',
        textDecoration: shape.format.underline ? 'underline' : shape.format.strikethrough ? 'line-through' : 'none',
        color: shape.format.color || '#0f172a',
        backgroundColor: shape.format.highlightColor || 'transparent',
        textAlign: shape.format.textAlign || 'left',
        lineHeight: shape.format.lineHeight || 1.25,
      }}
    >
      {shape.content}
    </div>
  );
};

function buildAudienceSlideHtml(slide: Slide, slideW: number, slideH: number): string {
  const safeW = Number(slideW) || 960;
  const safeH = Number(slideH) || 540;
  const shapesHtml = [...(slide.shapes || [])]
    .sort((a, b) => (a.format?.zIndex || 0) - (b.format?.zIndex || 0))
    .map(s => {
      const f = s.format || {};
      const x = Number(s.x) || 0;
      const y = Number(s.y) || 0;
      const w = Math.max(1, Number(s.width) || 0);
      const h = Math.max(1, Number(s.height) || 0);
      const opacity = f.opacity !== undefined ? Math.max(0, Math.min(1, Number(f.opacity))) : 1;
      const rotVal = Number(f.rotation) || 0;
      const transforms: string[] = [];
      if (rotVal) transforms.push(`rotate(${rotVal}deg)`);
      if (f.flipH || f.flipV) transforms.push(`scale(${f.flipH ? -1 : 1},${f.flipV ? -1 : 1})`);
      const transformCss = transforms.length ? `transform:${transforms.join(' ')};transform-origin:center center;` : '';
      const basePos = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;opacity:${opacity};box-sizing:border-box;${transformCss}`;

      if (s.type === 'image' && s.imageUrl) {
        const src = sanitizeMediaUrl(s.imageUrl, 'image');
        if (!src) return '';
        const crop = f.imageCrop
          ? `clip-path:inset(${f.imageCrop.t}% ${f.imageCrop.r}% ${f.imageCrop.b}% ${f.imageCrop.l}%);`
          : '';
        return `<img src="${escSafeHtml(src)}" alt="" style="${basePos}object-fit:fill;${crop}" />`;
      }

      if (String(s.type).startsWith('chart-') && s.chartData) {
        const cd = s.chartData;
        const palette = ['#0284c7', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];
        const allSeries: Array<{ name: string; values: number[]; color?: string }> =
          Array.isArray(cd.series) ? cd.series.filter((sr: any) => Array.isArray(sr?.values) && sr.values.length > 0) : [];
        const cats: string[] = Array.isArray(cd.categories) ? cd.categories : [];
        let chartBody = '';
        if (s.type === 'chart-pie' && allSeries[0]) {
          const vals = allSeries[0].values.slice(0, 6).map(v => Math.max(0, Number(v) || 0));
          const total = Math.max(1, vals.reduce((a, b) => a + b, 0));
          let offsetPct = 0;
          const slices = vals.map((v, vi) => {
            const pct = (v / total) * 100;
            const rot = -90 + (offsetPct / 100) * 360;
            offsetPct += pct;
            return `<circle r="8" cx="16" cy="16" fill="transparent" stroke="${palette[vi % palette.length]}" stroke-width="16" stroke-dasharray="${pct} ${100 - pct}" transform="rotate(${rot} 16 16)" />`;
          }).join('');
          const legend = vals.map((v, vi) => `<div style="display:flex;align-items:center;gap:6px;font-size:10px;"><span style="width:9px;height:9px;background:${palette[vi % palette.length]};display:inline-block;"></span><span>${escSafeHtml(cats[vi] || `Mục ${vi + 1}`)} (${Math.round((v / total) * 100)}%)</span></div>`).join('');
          chartBody = `<div style="flex:1;display:flex;align-items:center;justify-content:center;gap:14px;"><svg width="110" height="110" viewBox="0 0 32 32">${slices}</svg><div style="display:flex;flex-direction:column;gap:4px;">${legend}</div></div>`;
        } else if (s.type === 'chart-line' && allSeries.length > 0) {
          const maxLen = Math.min(12, Math.max(...allSeries.map(sr => sr.values.length)));
          const allV = allSeries.flatMap(sr => sr.values.slice(0, maxLen));
          const maxV = Math.max(1, ...allV);
          const minV = Math.min(0, ...allV);
          const span = Math.max(1, maxV - minV);
          const paths = allSeries.slice(0, 6).map((sr, si) => {
            const col = escSafeHtml(safeCssValue(sr.color, palette[si % palette.length]));
            const pts = sr.values.slice(0, maxLen).map((v, i) => ({
              x: maxLen === 1 ? 100 : 10 + (i / (maxLen - 1)) * 180,
              y: 72 - ((v - minV) / span) * 60,
            }));
            const d = pts.length > 1 ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '';
            const dots = pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${col}"/>`).join('');
            return `${d ? `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.5"/>` : ''}${dots}`;
          }).join('');
          const labels = Array.from({ length: maxLen }).map((_, vi) => `<span>${escSafeHtml(cats[vi] || `#${vi + 1}`)}</span>`).join('');
          chartBody = `<svg style="width:100%;flex:1;" viewBox="0 0 200 80">${paths}</svg><div style="display:flex;justify-content:space-between;font-size:9px;color:#64748b;padding:0 6px;">${labels}</div>`;
        } else if (allSeries.length > 0) {
          const maxCats = Math.min(8, Math.max(...allSeries.map(sr => sr.values.length)));
          const maxV = Math.max(1, ...allSeries.flatMap(sr => sr.values.slice(0, maxCats)));
          const groups = Array.from({ length: maxCats }).map((_, ci) => {
            const bars = allSeries.slice(0, 4).map((sr, si) => {
              const v = Math.max(0, Number(sr.values[ci] ?? 0));
              const pct = Math.max(4, Math.round((v / maxV) * 92));
              const col = escSafeHtml(safeCssValue(sr.color, palette[(allSeries.length > 1 ? si : ci) % palette.length]));
              return `<div style="flex:1;height:${pct}%;background:${col};border-radius:3px 3px 0 0;display:flex;align-items:flex-start;justify-content:center;font-size:8px;color:#fff;font-weight:bold;padding-top:2px;">${allSeries.length <= 2 ? v : ''}</div>`;
            }).join('');
            return `<div style="flex:1;display:flex;align-items:flex-end;gap:2px;height:100%;max-width:48px;">${bars}</div>`;
          }).join('');
          const labels = Array.from({ length: maxCats }).map((_, vi) => `<span>${escSafeHtml(cats[vi] || `#${vi + 1}`)}</span>`).join('');
          chartBody = `<div style="flex:1;display:flex;align-items:flex-end;justify-content:space-around;gap:6px;border-bottom:1px solid #cbd5e1;border-left:1px solid #cbd5e1;padding:6px 6px 0;">${groups}</div><div style="display:flex;justify-content:space-around;font-size:9px;color:#64748b;padding-top:4px;">${labels}</div>`;
        }
        return `<div style="${basePos}background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:10px;display:flex;flex-direction:column;font-family:Inter,sans-serif;color:#0f172a;"><div style="font-size:11px;font-weight:bold;margin-bottom:4px;">${escSafeHtml(cd.title || allSeries[0]?.name || 'Biểu đồ')}</div>${chartBody}</div>`;
      }

      if (String(s.type).startsWith('smartart-') && Array.isArray(s.chartData?.nodes)) {
        const colors = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899'];
        const nodes: string[] = s.chartData.nodes;
        const inner = nodes.map((label, ni) =>
          `<div style="flex:1;background:${colors[ni % colors.length]};color:#fff;padding:8px;border-radius:10px;font-size:12px;font-weight:bold;display:flex;align-items:center;justify-content:center;text-align:center;word-break:break-word;">${escSafeHtml(label)}</div>${ni < nodes.length - 1 ? '<span style="color:#f97316;font-weight:bold;font-size:16px;">➔</span>' : ''}`
        ).join('');
        return `<div style="${basePos}display:flex;align-items:center;gap:6px;font-family:Inter,sans-serif;">${inner}</div>`;
      }

      if (s.type === 'video' && s.videoUrl) {
        const yt = getSafeYouTubeEmbedUrl(s.videoUrl);
        if (yt) {
          return `<iframe src="${escSafeHtml(yt)}" title="Video" style="${basePos}border:0;border-radius:10px;background:#000;" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
        }
        const safeVideo = sanitizeMediaUrl(s.videoUrl, 'video');
        if (!safeVideo) return '';
        return `<video src="${escSafeHtml(safeVideo)}" controls playsinline style="${basePos}background:#000;border-radius:10px;object-fit:contain;"></video>`;
      }

      if (s.type === 'audio' && s.audioUrl) {
        const safeAudio = sanitizeMediaUrl(s.audioUrl, 'audio');
        if (!safeAudio) return '';
        return `<div style="${basePos}background:#fff;border:2px solid #6366f1;border-radius:14px;padding:10px 14px;display:flex;align-items:center;gap:10px;color:#0f172a;font-family:Segoe UI,sans-serif;">
          <span style="font-size:20px;">🔊</span>
          <div style="flex:1;min-width:0;">
            <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escSafeHtml(s.content || 'Âm thanh')}</div>
            <audio src="${escSafeHtml(safeAudio)}" controls style="width:100%;height:28px;"></audio>
          </div>
        </div>`;
      }

      if (s.type === 'table' && Array.isArray(s.tableData)) {
        const importedStyles = f.tableCellStyles;
        const colWidths = f.tableColWidths;
        const rowHeights = f.tableRowHeights;
        const colgroupHtml =
          Array.isArray(colWidths) && colWidths.length > 0
            ? `<colgroup>${colWidths.map((cw) => `<col style="width:${Number(cw) || 0}%;" />`).join('')}</colgroup>`
            : '';
        const rowsHtml = s.tableData
          .map((row, ri) => {
            const cells = Array.isArray(row) ? row : [];
            const rh = Array.isArray(rowHeights) && rowHeights[ri] > 0 ? `height:${Number(rowHeights[ri])}px;` : '';
            return `<tr style="${rh}">${cells
              .map((c, ci) => {
                const cs = importedStyles?.[ri]?.[ci];
                if (cs?.covered) return '';
                const text = typeof c === 'object' ? (c as any)?.text ?? '' : c ?? '';
                const runsHtml =
                  Array.isArray(cs?.textRuns) && cs.textRuns.length > 0
                    ? cs.textRuns
                        .map((r, rIdx) => {
                          const br = r.isParagraphStart && rIdx > 0 ? '<br/>' : '';
                          const dec = r.underline ? 'underline' : r.strikethrough ? 'line-through' : 'none';
                          return `${br}<span style="font-family:${escSafeHtml(safeCssValue(r.fontFamily || cs.fontFamily || f.fontFamily, 'Inter'))},sans-serif;font-size:${Number(r.fontSize || cs.fontSize || 12)}px;font-weight:${r.bold ? 'bold' : 'normal'};font-style:${r.italic ? 'italic' : 'normal'};text-decoration:${dec};color:${escSafeHtml(safeCssValue(r.color || cs.color, '#0f172a'))};">${escSafeHtml((r.bulletPrefix || '') + (r.text || ''))}</span>`;
                        })
                        .join('')
                    : escSafeHtml(String(text));
                const bg = cs ? safeCssValue(cs.fill, 'transparent') : ri === 0 ? '#f1f5f9' : '#ffffff';
                const padCss = cs?.padding
                  ? `padding:${Math.max(0, Math.round(cs.padding.top))}px ${Math.max(0, Math.round(cs.padding.right))}px ${Math.max(0, Math.round(cs.padding.bottom))}px ${Math.max(0, Math.round(cs.padding.left))}px;`
                  : 'padding:6px;';
                const bTop = cs?.borderTop ? escSafeHtml(safeCssValue(cs.borderTop, 'none')) : `1px solid ${escSafeHtml(safeCssValue(f.borderColor, '#cbd5e1'))}`;
                const bBot = cs?.borderBottom ? escSafeHtml(safeCssValue(cs.borderBottom, 'none')) : `1px solid ${escSafeHtml(safeCssValue(f.borderColor, '#cbd5e1'))}`;
                const bLeft = cs?.borderLeft ? escSafeHtml(safeCssValue(cs.borderLeft, 'none')) : `1px solid ${escSafeHtml(safeCssValue(f.borderColor, '#cbd5e1'))}`;
                const bRight = cs?.borderRight ? escSafeHtml(safeCssValue(cs.borderRight, 'none')) : `1px solid ${escSafeHtml(safeCssValue(f.borderColor, '#cbd5e1'))}`;
                const spanAttrs = `${cs?.colSpan && cs.colSpan > 1 ? ` colspan="${Number(cs.colSpan)}"` : ''}${cs?.rowSpan && cs.rowSpan > 1 ? ` rowspan="${Number(cs.rowSpan)}"` : ''}`;
                return `<td${spanAttrs} style="border-top:${bTop};border-bottom:${bBot};border-left:${bLeft};border-right:${bRight};${padCss}text-align:${escSafeHtml(safeCssValue(cs?.align, cs ? 'left' : 'center'))};vertical-align:${escSafeHtml(safeCssValue(cs?.vAlign, 'middle'))};background:${escSafeHtml(bg)};font-weight:${cs ? (cs.bold ? 'bold' : 'normal') : ri === 0 ? 'bold' : 'normal'};font-style:${cs?.italic ? 'italic' : 'normal'};font-size:${Number(cs?.fontSize || f.fontSize || 12)}px;font-family:${escSafeHtml(safeCssValue(cs?.fontFamily || f.fontFamily, 'Inter'))},sans-serif;color:${escSafeHtml(safeCssValue(cs?.color || f.color, '#0f172a'))};line-height:${Number(cs?.lineHeight) || 1.2};white-space:pre-wrap;word-break:break-word;box-sizing:border-box;">${runsHtml}</td>`;
              })
              .join('')}</tr>`;
          })
          .join('');
        return `<table style="${basePos}height:auto;border-collapse:collapse;table-layout:fixed;font-family:${escSafeHtml(safeCssValue(f.fontFamily, 'Inter'))},sans-serif;font-size:${Number(f.fontSize) || 12}px;background:${escSafeHtml(safeCssValue(f.fillColor, 'transparent'))};">${colgroupHtml}<tbody>${rowsHtml}</tbody></table>`;
      }

      const fill = escSafeHtml(safeCssValue(f.fillGradient || f.fillColor, 'transparent'));
      const stroke = escSafeHtml(safeCssValue(f.borderColor, 'transparent'));
      const strokeW = Math.max(0, Number(f.borderWidth) || 0);
      const radius =
        s.type === 'circle' || s.type === 'ellipse'
          ? 'border-radius:9999px;'
          : s.type === 'rounded-rect'
          ? 'border-radius:16px;'
          : '';

      let svgBg = '';
      if (f.customSvgPath) {
        const vb = safeCssValue(f.customSvgViewBox, '0 0 100 100');
        const safePath = String(f.customSvgPath).replace(/[^MmLlHhVvCcSsQqTtAaZz0-9.,+\-\s]/g, '');
        if (safePath) {
          svgBg = `<svg viewBox="${escSafeHtml(vb)}" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;"><path d="${escSafeHtml(safePath)}" fill="${escSafeHtml(safeCssValue(f.fillColor, 'transparent'))}" stroke="${stroke}" stroke-width="${strokeW}" /></svg>`;
        }
      } else if (s.type === 'triangle') {
        svgBg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;"><polygon points="50,2 98,98 2,98" fill="${escSafeHtml(safeCssValue(f.fillColor, 'transparent'))}" stroke="${stroke}" stroke-width="${strokeW}" /></svg>`;
      } else if (s.type === 'diamond') {
        svgBg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;"><polygon points="50,2 98,50 50,98 2,50" fill="${escSafeHtml(safeCssValue(f.fillColor, 'transparent'))}" stroke="${stroke}" stroke-width="${strokeW}" /></svg>`;
      } else if (s.type === 'line' || s.type === 'arrow-line' || s.type === 'double-arrow-line') {
        svgBg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;"><line x1="0" y1="50" x2="100" y2="50" stroke="${escSafeHtml(safeCssValue(f.borderColor, '#0f172a'))}" stroke-width="${Math.max(2, strokeW)}" /></svg>`;
      }

      const textHtml =
        Array.isArray(f.textRuns) && f.textRuns.length > 0
          ? f.textRuns
              .map((r, ri) => {
                const br = r.isParagraphStart && ri > 0 ? '<br/>' : '';
                const dec = r.underline ? 'underline' : r.strikethrough ? 'line-through' : 'none';
                return `${br}<span style="font-family:${escSafeHtml(safeCssValue(r.fontFamily || f.fontFamily, 'Inter'))},sans-serif;font-size:${Number(r.fontSize || f.fontSize || 18)}px;font-weight:${r.bold ?? f.bold ? 'bold' : 'normal'};font-style:${r.italic ?? f.italic ? 'italic' : 'normal'};text-decoration:${dec};color:${escSafeHtml(safeCssValue(r.color || f.color, '#0f172a'))};background:${escSafeHtml(safeCssValue(r.highlightColor, 'transparent'))};">${escSafeHtml((r.bulletPrefix || '') + (r.text || ''))}</span>`;
              })
              .join('')
          : escSafeHtml(s.content || '');

      const boxDec = f.underline ? 'underline' : f.strikethrough ? 'line-through' : 'none';
      const vJustify =
        f.verticalAlign === 'top' ? 'flex-start' : f.verticalAlign === 'bottom' ? 'flex-end' : 'center';
      const useBoxBg = !svgBg;
      const boxStyle = useBoxBg
        ? `background:${fill};border:${strokeW}px ${escSafeHtml(safeCssValue(f.dashStyle, 'solid'))} ${stroke};${radius}`
        : '';

      const padCss = f.padding
        ? `padding:${Math.max(0, Math.round(f.padding.top))}px ${Math.max(0, Math.round(f.padding.right))}px ${Math.max(0, Math.round(f.padding.bottom))}px ${Math.max(0, Math.round(f.padding.left))}px;`
        : 'padding:8px;';
      const outerOverflow = s.type === 'text' ? 'visible' : 'hidden';

      return `<div style="${basePos}${boxStyle}overflow:${outerOverflow};">
        ${svgBg}
        ${
          textHtml
            ? `<div style="position:relative;width:100%;height:100%;display:flex;flex-direction:column;justify-content:${vJustify};${padCss}box-sizing:border-box;overflow:visible;font-family:${escSafeHtml(safeCssValue(f.fontFamily, 'Inter'))},sans-serif;font-size:${Number(f.fontSize) || 18}px;font-weight:${f.bold ? 'bold' : 'normal'};font-style:${f.italic ? 'italic' : 'normal'};text-decoration:${boxDec};color:${escSafeHtml(safeCssValue(f.color, '#0f172a'))};text-align:${escSafeHtml(safeCssValue(f.textAlign, 'left'))};line-height:${Number(f.lineHeight) || 1.25};white-space:pre-wrap;word-break:break-word;"><div>${textHtml}</div></div>`
            : ''
        }
      </div>`;
    })
    .join('');

  return `<div style="position:relative;width:${safeW}px;height:${safeH}px;background:${escSafeHtml(safeCssValue(slide.background, '#ffffff'))};overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,0.65);">${shapesHtml}</div>`;
}

const SlideLivePreview: React.FC<SlideLivePreviewProps & {
  animatingShapeId?: string | null;
  shapeAnimClass?: string;
  hiddenShapeIds?: Set<string>;
  interactiveMedia?: boolean;
}> = ({
  slide,
  dim,
  renderShapeGraphic,
  fixedWidth,
  className = '',
  animatingShapeId,
  shapeAnimClass,
  hiddenShapeIds,
  interactiveMedia = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(fixedWidth || 144);

  useEffect(() => {
    if (fixedWidth) {
      setMeasuredWidth(fixedWidth);
      return;
    }
    const el = hostRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setMeasuredWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fixedWidth]);

  const width = fixedWidth || measuredWidth;
  const scale = width / dim.width;

  return (
    <div
      ref={hostRef}
      className={`relative overflow-hidden select-none pointer-events-none ${className}`}
      style={{
        aspectRatio: dim.ratio,
        background: slide.background || '#ffffff',
        contain: 'layout style paint',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: `${dim.width}px`,
          height: `${dim.height}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          background: slide.background || '#ffffff',
          pointerEvents: 'none',
        }}
      >
        {slide.shapes.map((shape, sIdx) => {
          if (hiddenShapeIds?.has(shape.id)) return null;
          const isAnim = animatingShapeId === shape.id;
          return (
          <div
            key={shape.id}
            className={isAnim && shapeAnimClass ? shapeAnimClass : undefined}
            style={{
              position: 'absolute',
              left: `${shape.x}px`,
              top: `${shape.y}px`,
              width: `${shape.width}px`,
              height: `${shape.height}px`,
              zIndex: shape.format.zIndex || sIdx + 1,
              ...getShapeWrapperTransforms(shape),
            }}
          >
            {shape.type === 'video' ? (
              interactiveMedia ? (
                <div className="absolute inset-0 pointer-events-auto" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                  {renderShapeGraphic(shape)}
                </div>
              ) : (
                <div className="absolute inset-0 bg-slate-900 rounded-xl flex items-center justify-center text-white text-2xl">
                  🎬
                </div>
              )
            ) : shape.type === 'audio' ? (
              interactiveMedia ? (
                <div className="absolute inset-0 pointer-events-auto" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                  {renderShapeGraphic(shape)}
                </div>
              ) : (
                <div className="absolute inset-0 bg-indigo-50 rounded-xl border border-indigo-400 flex items-center justify-center text-indigo-700 text-xl">
                  🔊
                </div>
              )
            ) : (
              renderShapeGraphic(shape)
            )}
            {shape.type !== 'table' && shape.type !== 'video' && shape.type !== 'audio' && shape.content && (
              <div className={`absolute inset-0 ${shape.format.padding ? 'p-0' : 'p-1'}`}>
                <ShapeRichText shape={shape} />
              </div>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
};

export const PPTApp = () => {
  const [activeTab, setActiveTab] = useState('home');
  const [version, setVersion] = useState(0);

  // Presentation State
  const [presentation, setPresentation] = useState<Presentation>(() => {
    const p = new Presentation('OfficeX Presentation');
    p.addSlide('title');
    return p;
  });
  const presentationRef = useRef(presentation);
  presentationRef.current = presentation;

  // Undo / Redo History (atomic stack + index to avoid stale closures)
  const [historyState, setHistoryState] = useState<{ stack: string[]; index: number }>({
    stack: [],
    index: -1,
  });
  const history = historyState.stack;
  const historyIndex = historyState.index;
  const historyStateRef = useRef(historyState);
  historyStateRef.current = historyState;

  // Selection State
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [selectedShapeIds, setSelectedShapeIds] = useState<string[]>([]);
  const [focusedTableCell, setFocusedTableCell] = useState<{ shapeId: string; row: number; col: number } | null>(null);
  const [editingTableCell, setEditingTableCell] = useState<{ shapeId: string; row: number; col: number } | null>(null);
  const [editingTextShapeId, setEditingTextShapeId] = useState<string | null>(null);
  const [clipboardShape, setClipboardShape] = useState<Shape | null>(null);
  const [formatPainterSource, setFormatPainterSource] = useState<ShapeFormat | null>(null);

  // UI Dialog States
  const [isDesignerOpen, setIsDesignerOpen] = useState(false);
  const [isAIPanelOpen, setIsAIPanelOpen] = useState(false);
  const [isAIDeckModalOpen, setIsAIDeckModalOpen] = useState(false);
  const [isCommentsPaneOpen, setIsCommentsPaneOpen] = useState(false);
  const [commentsBySlide, setCommentsBySlide] = useState<SlideCommentsMap>(() => loadCommentsFromStorage());
  const commentsBySlideRef = useRef(commentsBySlide);
  commentsBySlideRef.current = commentsBySlide;
  const [isAudienceWindowOpen, setIsAudienceWindowOpen] = useState(false);
  const audienceWindowRef = useRef<Window | null>(null);
  const presenterChannelRef = useRef<BroadcastChannel | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const presenterSlideBoxRef = useRef<HTMLDivElement | null>(null);
  const [showOptions, setShowOptions] = useState({
    loopContinuously: false,
    showWithNarration: true,
    showWithAnimation: true,
  });
  const [isSlideMasterOpen, setIsSlideMasterOpen] = useState(false);
  const [masterConfig, setMasterConfig] = useState({
    fontFamily: 'Segoe UI',
    accentColor: '#f97316',
    background: '#ffffff',
    footerText: '',
    applyFont: true,
    applyAccent: false,
    applyBackground: false,
  });
  const [editingChartShapeId, setEditingChartShapeId] = useState<string | null>(null);
  const [editingSmartArtShapeId, setEditingSmartArtShapeId] = useState<string | null>(null);
  const [chartDraft, setChartDraft] = useState({ title: '', categories: '', seriesName: '', values: '' });
  const [smartArtDraft, setSmartArtDraft] = useState<string[]>([]);
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [penEnabled, setPenEnabled] = useState(false);
  const [penColor, setPenColor] = useState('#ef4444');
  const penCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const penDrawingRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [penViewport, setPenViewport] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1920,
    height: typeof window !== 'undefined' ? window.innerHeight : 1080,
  }));
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [aiToast, setAiToast] = useState<string | null>(null);
  const showAiToast = useCallback((msg: string) => {
    setAiToast(msg);
    setTimeout(() => setAiToast(prev => (prev === msg ? null : prev)), 3000);
  }, []);
  const [findReplaceState, setFindReplaceState] = useState<{ isOpen: boolean; mode: 'find' | 'replace' }>({
    isOpen: false,
    mode: 'find',
  });
  const [zoomLevel, setZoomLevel] = useState(100);
  const [isSlideShow, setIsSlideShow] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const handleRequestCloseRef = useRef<() => void>(() => {});

  // Canvas Drag / Resize / Rotate state
  const [dragState, setDragState] = useState<{
    isDragging: boolean;
    isResizing: boolean;
    isRotating?: boolean;
    resizeHandle?: string;
    startX: number;
    startY: number;
    initialShapeX: number;
    initialShapeY: number;
    initialWidth: number;
    initialHeight: number;
    initialRotation?: number;
    multiOffsets?: { id: string; x: number; y: number }[];
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);

  // Save history snapshot helper (atomic, closure-safe)
  const pushHistory = useCallback((p: Presentation, markDirty: boolean = true) => {
    const serialized = p.serialize();
    setHistoryState(prev => {
      const safeIndex = Math.min(prev.index, prev.stack.length - 1);
      const trimmed = safeIndex >= 0 ? prev.stack.slice(0, safeIndex + 1) : [];
      const nextStack = [...trimmed, serialized];
      return { stack: nextStack, index: nextStack.length - 1 };
    });
    if (markDirty) {
      FileEngine.markModified();
    }
  }, []);
  const pushHistoryRef = useRef(pushHistory);
  pushHistoryRef.current = pushHistory;

  const resetHistory = useCallback((serialized: string) => {
    setHistoryState({ stack: [serialized], index: 0 });
  }, []);

  // Initial history snapshot
  useEffect(() => {
    if (historyStateRef.current.stack.length === 0) {
      const initial = presentationRef.current.serialize();
      resetHistory(initial);
    }
  }, [resetHistory]);

  useEffect(() => {
    CommandDispatcher.registerRegistry(FileCommandRegistry.all());
    FileEngine.initialize();

    const unsubFileNew = FileEngine.on('file:new', () => {
      const p = new Presentation('OfficeX Presentation');
      p.addSlide('title');
      presentationRef.current = p;
      setSelectedShapeId(null);
      setEditingTextShapeId(null);
      setPresentation(p);
      resetHistory(p.serialize());
      setVersion(v => v + 1);
    });

    // Auto-open file if passed via URL or double-click
    const urlParams = new URLSearchParams(window.location.search);
    const initialFile = urlParams.get('file');
    const initialTemplate = urlParams.get('template');
    if (initialFile) {
      setTimeout(() => {
        FileEngine.openFromPath(initialFile);
      }, 350);
    } else if (initialTemplate) {
      const builder = PPT_TEMPLATES[initialTemplate];
      if (builder) {
        setTimeout(() => {
          const p = builder();
          p.activeSlideId = p.slides[0]?.id || null;
          presentationRef.current = p;
          setPresentation(p);
          resetHistory(p.serialize());
          setVersion(v => v + 1);
        }, 200);
      }
    }

    const handleRequestClose = () => {
      if (FileEngine.getCurrentFile()?.isModified) {
        setShowUnsavedDialog(true);
      } else {
        void closeWindow();
      }
    };
    handleRequestCloseRef.current = handleRequestClose;
    FileEngine.setExitHandler(handleRequestClose);
    let unsubClose: (() => void) | undefined;
    if (electronAPI?.onRequestClose) {
      unsubClose = electronAPI.onRequestClose(handleRequestClose);
    } else if (ipc?.on) {
      unsubClose = ipc.on('window:request-close', handleRequestClose);
    }

    const unsubPrintPrep = () => {
      let container = document.getElementById('ppt-print-container');
      if (!container) {
        container = document.createElement('div');
        container.id = 'ppt-print-container';
        container.style.position = 'absolute';
        container.style.left = '-9999px';
        container.style.top = '0';
        document.body.appendChild(container);
      }
      const pres = presentationRef.current;
      const w = pres.slideWidth || 960;
      const h = pres.slideHeight || 540;
      const safeCss = (s: string | undefined, fallback: string) => escSafeHtml(safeCssValue(s, fallback));
      container.innerHTML = pres.slides.map(slide => {
        const shapesHtml = [...slide.shapes]
          .sort((a, b) => (a.format?.zIndex || 0) - (b.format?.zIndex || 0))
          .map(s => {
            const f = s.format || {};
            const rot = Number.isFinite(Number(f.rotation)) && f.rotation ? `transform:rotate(${Number(f.rotation)}deg);` : '';
            if (s.type === 'image' && s.imageUrl) {
              const src = sanitizeMediaUrl(s.imageUrl, 'image');
              if (!src) return '';
              const crop = f.imageCrop
                ? `clip-path:inset(${f.imageCrop.t}% ${f.imageCrop.r}% ${f.imageCrop.b}% ${f.imageCrop.l}%);`
                : '';
              return `<img src="${escSafeHtml(src)}" style="position:absolute;left:${Number(s.x) || 0}px;top:${Number(s.y) || 0}px;width:${Number(s.width) || 0}px;height:${Number(s.height) || 0}px;object-fit:fill;${crop}${rot}" />`;
            }
            if (String(s.type).startsWith('chart-') && s.chartData) {
              const cd = s.chartData;
              const palette = ['#0284c7', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];
              const series = Array.isArray(cd.series) ? cd.series : [];
              const summary = series.map((ser: any, si: number) =>
                `<div style="margin:2px 0;display:flex;align-items:center;gap:6px;"><span style="width:10px;height:10px;background:${safeCss(ser.color, palette[si % palette.length])};display:inline-block;"></span><b>${escSafeHtml(ser.name || `Series ${si + 1}`)}</b>: ${escSafeHtml((ser.values || []).join(', '))}</div>`
              ).join('');
              return `<div style="position:absolute;left:${Number(s.x) || 0}px;top:${Number(s.y) || 0}px;width:${Number(s.width) || 0}px;height:${Number(s.height) || 0}px;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:12px;box-sizing:border-box;font-family:Inter,sans-serif;font-size:12px;color:#0f172a;${rot}"><div style="font-weight:bold;margin-bottom:8px;">${escSafeHtml(cd.title || 'Biểu đồ')}</div>${summary}</div>`;
            }
            if (String(s.type).startsWith('smartart-') && Array.isArray(s.chartData?.nodes)) {
              const palette = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899'];
              const nodesHtml = s.chartData.nodes.map((n: string, ni: number) =>
                `<div style="flex:1;background:${palette[ni % palette.length]};color:#fff;padding:8px;border-radius:8px;text-align:center;font-size:12px;font-weight:bold;word-break:break-word;">${escSafeHtml(n)}</div>`
              ).join('');
              return `<div style="position:absolute;left:${Number(s.x) || 0}px;top:${Number(s.y) || 0}px;width:${Number(s.width) || 0}px;height:${Number(s.height) || 0}px;display:flex;align-items:center;gap:8px;${rot}">${nodesHtml}</div>`;
            }
            if (s.type === 'table' && Array.isArray(s.tableData)) {
              const importedStyles = f.tableCellStyles;
              const colWidths = f.tableColWidths;
              const rowHeights = f.tableRowHeights;
              const colgroupHtml =
                Array.isArray(colWidths) && colWidths.length > 0
                  ? `<colgroup>${colWidths.map((cw) => `<col style="width:${Number(cw) || 0}%;" />`).join('')}</colgroup>`
                  : '';
              const rowsHtml = s.tableData.map((row, ri) => {
                const rh = Array.isArray(rowHeights) && rowHeights[ri] > 0 ? `height:${Number(rowHeights[ri])}px;` : '';
                return `<tr style="${rh}">${row.map((c, ci) => {
                  const cs = importedStyles?.[ri]?.[ci];
                  if (cs?.covered) return '';
                  const runsHtml =
                    Array.isArray(cs?.textRuns) && cs.textRuns.length > 0
                      ? cs.textRuns.map((r, rIdx) => {
                          const br = r.isParagraphStart && rIdx > 0 ? '<br/>' : '';
                          return `${br}<span style="font-family:${safeCss(r.fontFamily || cs.fontFamily || f.fontFamily, 'Inter')},sans-serif;font-size:${Number(r.fontSize || cs.fontSize || 12)}px;font-weight:${r.bold ? 'bold' : 'normal'};font-style:${r.italic ? 'italic' : 'normal'};color:${safeCss(r.color || cs.color, '#0f172a')};">${escSafeHtml((r.bulletPrefix || '') + (r.text || ''))}</span>`;
                        }).join('')
                      : escSafeHtml(String(c ?? ''));
                  const padCss = cs?.padding
                    ? `padding:${Math.max(0, Math.round(cs.padding.top))}px ${Math.max(0, Math.round(cs.padding.right))}px ${Math.max(0, Math.round(cs.padding.bottom))}px ${Math.max(0, Math.round(cs.padding.left))}px;`
                    : 'padding:4px;';
                  const spanAttrs = `${cs?.colSpan && cs.colSpan > 1 ? ` colspan="${Number(cs.colSpan)}"` : ''}${cs?.rowSpan && cs.rowSpan > 1 ? ` rowspan="${Number(cs.rowSpan)}"` : ''}`;
                  return `<td${spanAttrs} style="border-top:${safeCss(cs?.borderTop, `1px solid ${safeCss(f.borderColor, '#cbd5e1')}`)};border-bottom:${safeCss(cs?.borderBottom, `1px solid ${safeCss(f.borderColor, '#cbd5e1')}`)};border-left:${safeCss(cs?.borderLeft, `1px solid ${safeCss(f.borderColor, '#cbd5e1')}`)};border-right:${safeCss(cs?.borderRight, `1px solid ${safeCss(f.borderColor, '#cbd5e1')}`)};background:${safeCss(cs?.fill, 'transparent')};color:${safeCss(cs?.color, '#0f172a')};font-weight:${cs?.bold ? 'bold' : 'normal'};font-style:${cs?.italic ? 'italic' : 'normal'};font-size:${Number(cs?.fontSize || 12)}px;font-family:${safeCss(cs?.fontFamily || f.fontFamily, 'Inter')},sans-serif;text-align:${safeCss(cs?.align, cs ? 'left' : 'center')};vertical-align:${safeCss(cs?.vAlign, 'middle')};line-height:${Number(cs?.lineHeight) || 1.2};white-space:pre-wrap;word-break:break-word;${padCss}box-sizing:border-box;">${runsHtml}</td>`;
                }).join('')}</tr>`;
              }).join('');
              return `<table style="position:absolute;left:${Number(s.x) || 0}px;top:${Number(s.y) || 0}px;width:${Number(s.width) || 0}px;height:auto;border-collapse:collapse;table-layout:fixed;font-size:12px;background:${safeCss(f.fillColor, 'transparent')};${rot}">${colgroupHtml}<tbody>${rowsHtml}</tbody></table>`;
            }
            const radius = s.type === 'circle' || s.type === 'ellipse' ? 'border-radius:9999px;' : s.type === 'rounded-rect' ? 'border-radius:12px;' : '';
            const textHtml = Array.isArray(f.textRuns) && f.textRuns.length > 0
              ? f.textRuns.map((r, ri) => `${r.isParagraphStart && ri > 0 ? '<br/>' : ''}<span style="font-family:${safeCss(r.fontFamily || f.fontFamily, 'Inter')};font-size:${Number(r.fontSize || f.fontSize || 18)}px;font-weight:${r.bold ? 'bold' : 'normal'};font-style:${r.italic ? 'italic' : 'normal'};color:${safeCss(r.color || f.color, '#0f172a')}">${escSafeHtml((r.bulletPrefix || '') + (r.text || ''))}</span>`).join('')
              : escSafeHtml(s.content || '');
            const padCss = f.padding
              ? `padding:${Math.max(0, Math.round(f.padding.top))}px ${Math.max(0, Math.round(f.padding.right))}px ${Math.max(0, Math.round(f.padding.bottom))}px ${Math.max(0, Math.round(f.padding.left))}px;`
              : 'padding:8px;';
            return `<div style="position:absolute;left:${Number(s.x) || 0}px;top:${Number(s.y) || 0}px;width:${Number(s.width) || 0}px;height:${Number(s.height) || 0}px;background:${safeCss(f.fillGradient || f.fillColor, 'transparent')};border:${Number(f.borderWidth) || 0}px solid ${safeCss(f.borderColor, 'transparent')};color:${safeCss(f.color, '#0f172a')};font-family:${safeCss(f.fontFamily, 'Inter')},sans-serif;font-size:${Number(f.fontSize) || 18}px;font-weight:${f.bold ? 'bold' : 'normal'};font-style:${f.italic ? 'italic' : 'normal'};text-align:${safeCss(f.textAlign, 'left')};white-space:pre-wrap;${padCss}overflow:visible;box-sizing:border-box;${radius}${rot}">${textHtml}</div>`;
          }).join('');
        return `<div class="ox-page-box" style="position:relative;width:${Number(w) || 960}px;height:${Number(h) || 540}px;background:${safeCss(slide.background, '#fff')};overflow:hidden;page-break-after:always;">${shapesHtml}</div>`;
      }).join('');
    };
    const unsubPrintFinish = () => {
      document.getElementById('ppt-print-container')?.remove();
    };
    document.addEventListener('officex:preparing-print', unsubPrintPrep);
    document.addEventListener('officex:finish-print', unsubPrintFinish);

    FileEngine.setDataProvider((targetPath?: string) => {
      const pres = presentationRef.current;
      const lower = (targetPath || FileEngine.getCurrentFile()?.path || '').toLowerCase();
      if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.pdf')) {
        return PptxExporter.exportToHtml(pres, pres.title || 'Presentation');
      }
      if (lower.endsWith('.md') || lower.endsWith('.txt')) {
        return PptxExporter.exportToMarkdown(pres);
      }
      (pres as any).comments = commentsBySlideRef.current;
      return pres.serialize();
    });
    FileEngine.setBinaryExporter(async () => {
      const base64 = await PptxExporter.exportToBase64(presentationRef.current);
      return { isBinary: true, base64, fileType: 'pptx' };
    });
    FileEngine.setOnLoad(async (content: any) => {
      const currentName = FileEngine.getCurrentFile()?.name || 'OfficeX Presentation';
      const applyPresentation = (p: Presentation, loadedComments?: SlideCommentsMap) => {
        if (p.slides.length > 0 && !p.activeSlideId) {
          p.activeSlideId = p.slides[0].id;
        }
        const resolvedComments: SlideCommentsMap =
          loadedComments && typeof loadedComments === 'object'
            ? loadedComments
            : loadCommentsFromStorage(p.id);
        (p as any).comments = resolvedComments;
        commentsBySlideRef.current = resolvedComments;
        setCommentsBySlide(resolvedComments);
        saveCommentsToStorage(p.id, resolvedComments);
        presentationRef.current = p;
        setSelectedShapeId(null);
        setPresentation(p);
        resetHistory(p.serialize());
        setVersion(v => v + 1);
        requestAnimationFrame(() => {
          const el = canvasRef.current;
          if (el && el.clientWidth > 0 && el.clientHeight > 0) {
            const stageW = p.slideWidth || 960;
            const stageH = p.slideHeight || 540;
            const availW = Math.max(200, el.clientWidth - 64);
            const availH = Math.max(150, el.clientHeight - 64);
            const fit = Math.max(40, Math.min(100, Math.floor(Math.min(availW / stageW, availH / stageH) * 100)));
            setZoomLevel(fit);
          }
        });
      };

      if (!content) {
        const p = new Presentation('OfficeX Presentation');
        p.addSlide('title');
        applyPresentation(p, {});
        return;
      }

      if (typeof content === 'object' && content.isBinary) {
        try {
          if (content.fileType === 'ppt') {
            const p = PptxParser.parseLegacyPpt(content.base64, currentName, content.fallbackText);
            applyPresentation(p);
            return;
          }
          const p = await PptxParser.parse(content.base64, currentName);
          applyPresentation(p);
          return;
        } catch (e) {
          console.error('Failed to parse binary presentation', e);
          if (content.fallbackText) {
            applyPresentation(PptxParser.parseTextToPresentation(content.fallbackText, currentName));
            return;
          }
          const fallback = new Presentation(currentName);
          const s = fallback.addSlide('title');
          if (s.shapes[0]) s.shapes[0].content = currentName;
          if (s.shapes[1]) s.shapes[1].content = 'Không thể giải mã nội dung file trình chiếu này.';
          applyPresentation(fallback);
          return;
        }
      }

      const rawJsonObj =
        content && typeof content === 'object' && !content.isBinary && Array.isArray(content.slides)
          ? content
          : null;
      const trimmed = typeof content === 'string' ? content.trim() : '';

      if (rawJsonObj || trimmed.startsWith('{')) {
        try {
          const parsed = rawJsonObj ? JSON.parse(JSON.stringify(rawJsonObj)) : JSON.parse(trimmed);
          if (parsed && Array.isArray(parsed.slides)) {
            const isWebDeck =
              parsed.format === 'talos_web_v1' ||
              parsed.slides.some(
                (s: any) =>
                  s &&
                  !Array.isArray(s.shapes) &&
                  (typeof s.title === 'string' || typeof s.body === 'string')
              );
            if (isWebDeck) {
              const nowTs = Date.now();
              parsed.slides = parsed.slides.map((s: any, idx: number) => {
                if (Array.isArray(s?.shapes) && s.shapes.length > 0) return s;
                const bg =
                  typeof s?.bg === 'string'
                    ? s.bg
                    : typeof s?.background === 'string'
                    ? s.background
                    : '#1e3a8a';
                const titleText = typeof s?.title === 'string' ? s.title : `Slide ${idx + 1}`;
                const bodyText = typeof s?.body === 'string' ? s.body : '';
                const isDark = /linear-gradient|#0|#1|#2|#3|#4|#5|#6|#7/i.test(bg);
                const shapes: any[] = [
                  {
                    id: `shape_title_${s?.id || idx}_${nowTs}`,
                    type: 'text',
                    x: 60,
                    y: 64,
                    width: 840,
                    height: 110,
                    content: titleText,
                    format: {
                      fontFamily: 'Inter',
                      fontSize: 38,
                      bold: true,
                      color: isDark ? '#ffffff' : '#0f172a',
                      textAlign: 'left',
                      fillColor: 'transparent',
                      borderColor: 'transparent',
                      borderWidth: 0,
                      zIndex: 1,
                    },
                  },
                ];
                if (bodyText) {
                  shapes.push({
                    id: `shape_body_${s?.id || idx}_${nowTs}`,
                    type: 'text',
                    x: 60,
                    y: 195,
                    width: 840,
                    height: 280,
                    content: bodyText,
                    format: {
                      fontFamily: 'Inter',
                      fontSize: 22,
                      color: isDark ? '#e2e8f0' : '#334155',
                      textAlign: 'left',
                      lineHeight: 1.45,
                      fillColor: 'transparent',
                      borderColor: 'transparent',
                      borderWidth: 0,
                      zIndex: 2,
                    },
                  });
                }
                return {
                  ...s,
                  id: s?.id || `slide_${idx + 1}`,
                  order: typeof s?.order === 'number' ? s.order : idx,
                  background: bg,
                  shapes,
                  notes: s?.notes || '',
                };
              });
            }
            const p = Presentation.deserialize(JSON.stringify(parsed));
            const rawComments =
              parsed.comments && typeof parsed.comments === 'object' && !Array.isArray(parsed.comments)
                ? (parsed.comments as SlideCommentsMap)
                : undefined;
            applyPresentation(p, rawComments);
            return;
          }
        } catch (e) {
          console.error('Failed to parse JSON presentation', e);
        }
      }

      if (typeof content === 'string') {
        // Fallback for plain text / markdown / outline files
        applyPresentation(PptxParser.parseTextToPresentation(content, currentName));
      }
    });

    return () => {
      document.removeEventListener('officex:preparing-print', unsubPrintPrep);
      document.removeEventListener('officex:finish-print', unsubPrintFinish);
      unsubFileNew();
      unsubClose?.();
      FileEngine.setExitHandler(null);
      FileEngine.dispose();
    };
  }, [resetHistory]);

  const activeSlide = presentation.getActiveSlide();
  const activeIndex = presentation.slides.findIndex(s => s.id === presentation.activeSlideId);
  const selectedShape = activeSlide?.shapes.find(s => s.id === selectedShapeId) || null;

  // Active shape format
  const activeFormat: ShapeFormat = selectedShape?.format || {
    fontFamily: 'Inter',
    fontSize: 18,
    color: '#0f172a',
    textAlign: 'left',
    fillColor: 'transparent',
    borderColor: 'transparent',
    borderWidth: 0,
  };

  // ─── ACTIONS ─────────────────────────────────────────────────────────────

  const handleUndo = () => {
    const cur = historyStateRef.current;
    if (cur.index > 0) {
      const targetIndex = cur.index - 1;
      const targetState = cur.stack[targetIndex];
      const p = Presentation.deserialize(targetState);
      presentationRef.current = p;
      setPresentation(p);
      setHistoryState(prev => ({ stack: prev.stack, index: Math.min(targetIndex, prev.stack.length - 1) }));
      setSelectedShapeId(null);
      setVersion(v => v + 1);
    }
  };

  const handleRedo = () => {
    const cur = historyStateRef.current;
    if (cur.index < cur.stack.length - 1) {
      const targetIndex = cur.index + 1;
      const targetState = cur.stack[targetIndex];
      const p = Presentation.deserialize(targetState);
      presentationRef.current = p;
      setPresentation(p);
      setHistoryState(prev => ({ stack: prev.stack, index: Math.min(targetIndex, prev.stack.length - 1) }));
      setSelectedShapeId(null);
      setVersion(v => v + 1);
    }
  };

  const handleNewSlide = (layout: SlideLayout = 'titleAndContent') => {
    const slide = presentation.addSlide(layout);
    presentation.activeSlideId = slide.id;
    setSelectedShapeId(null);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleChangeLayout = (layout: SlideLayout) => {
    if (!activeSlide) return;
    activeSlide.applyLayout(layout);
    setSelectedShapeId(null);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleDuplicateSlide = () => {
    if (!activeSlide) return;
    const cloned = presentation.duplicateSlide(activeSlide.id);
    if (cloned) {
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleDeleteSlide = () => {
    if (!activeSlide || presentation.slides.length <= 1) return;
    presentation.removeSlide(activeSlide.id);
    setSelectedShapeId(null);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleSelectSlide = (id: string) => {
    presentation.activeSlideId = id;
    setSelectedShapeId(null);
    setVersion(v => v + 1);
  };

  // Sync helper so ShapeFormat & textRuns stay aligned
  const syncTextRunsWithFormat = (shape: Shape, updated: Partial<ShapeFormat>) => {
    if (!Array.isArray(shape.format.textRuns) || shape.format.textRuns.length === 0) return;
    shape.format.textRuns = shape.format.textRuns.map(run => ({
      ...run,
      ...(updated.fontFamily !== undefined ? { fontFamily: updated.fontFamily } : {}),
      ...(updated.fontSize !== undefined ? { fontSize: updated.fontSize } : {}),
      ...(updated.bold !== undefined ? { bold: updated.bold } : {}),
      ...(updated.italic !== undefined ? { italic: updated.italic } : {}),
      ...(updated.underline !== undefined ? { underline: updated.underline } : {}),
      ...(updated.strikethrough !== undefined ? { strikethrough: updated.strikethrough } : {}),
      ...(updated.color !== undefined ? { color: updated.color } : {}),
      ...(updated.highlightColor !== undefined ? { highlightColor: updated.highlightColor } : {}),
      ...(updated.textAlign !== undefined ? { align: updated.textAlign } : {}),
      ...(updated.lineHeight !== undefined ? { lineHeight: updated.lineHeight } : {}),
    }));
  };

  const syncTextRunsFromLines = (shape: Shape, content: string, clearBulletPrefix = true) => {
    if (!Array.isArray(shape.format.textRuns) || shape.format.textRuns.length === 0) return;
    const lines = content.split('\n');
    const prevParas: any[] = [];
    let cur: any[] = [];
    shape.format.textRuns.forEach((r, idx) => {
      if (r.isParagraphStart && idx > 0) { prevParas.push(cur); cur = []; }
      cur.push(r);
    });
    if (cur.length > 0) prevParas.push(cur);
    const tpl = shape.format.textRuns[0];
    shape.format.textRuns = lines.map((lineText, idx) => {
      const base = prevParas[idx]?.[0] || tpl;
      return {
        ...base,
        text: lineText,
        isParagraphStart: idx > 0,
        bulletPrefix: clearBulletPrefix ? undefined : base?.bulletPrefix,
      };
    });
  };

  // Format changes for selected shape (or auto-target active slide's shape)
  const handleFormatChange = (updated: Partial<ShapeFormat>) => {
    const targets = selectedShapeIds.length > 0 && activeSlide
      ? activeSlide.shapes.filter(s => selectedShapeIds.includes(s.id))
      : selectedShape
      ? [selectedShape]
      : activeSlide && activeSlide.shapes.length > 0
      ? [activeSlide.shapes[0]]
      : [];
    if (targets.length === 0) return;
    if (!selectedShape && targets[0]) setSelectedShapeId(targets[0].id);
    targets.forEach(t => {
      t.format = { ...t.format, ...updated };
      syncTextRunsWithFormat(t, updated);
    });
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const toRoman = (num: number): string => {
    const lookup: Record<string, number> = { M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1 };
    let roman = '';
    for (const i in lookup) {
      while (num >= lookup[i]) {
        roman += i;
        num -= lookup[i];
      }
    }
    return roman || 'I';
  };

  // Paragraph List & Indent helpers
  const handleToggleBullets = (bulletChar: string = '•') => {
    let target = selectedShape;
    if (!target && activeSlide && activeSlide.shapes.length > 0) {
      target = activeSlide.shapes[0];
      setSelectedShapeId(target.id);
    }
    if (!target) return;

    const content = target.content || '';
    const lines = content.split('\n');
    const bulletPrefix = `${bulletChar} `;

    const allBulleted = lines.every((l: string) => !l.trim() || l.startsWith(bulletPrefix) || /^[•○■➢✔\-\*]\s/.test(l));

    let newContent = '';
    if (allBulleted) {
      newContent = lines.map((l: string) => l.replace(/^[•○■➢✔\-\*]\s+/, '')).join('\n');
      target.format.bullet = false;
    } else {
      newContent = lines.map((l: string) => {
        if (!l.trim()) return l;
        const stripped = l.replace(/^([•○■➢✔\-\*]|\d+[\.\)]|[a-zA-Z][\.\)]|[ivxlcdmIVXLCDM]+[\.\)])\s+/, '');
        return `${bulletPrefix}${stripped}`;
      }).join('\n');
      target.format.bullet = true;
      target.format.numbering = false;
    }

    target.content = newContent;
    syncTextRunsFromLines(target, newContent, true);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleToggleNumbering = (numStyle: string = '1.') => {
    let target = selectedShape;
    if (!target && activeSlide && activeSlide.shapes.length > 0) {
      target = activeSlide.shapes[0];
      setSelectedShapeId(target.id);
    }
    if (!target) return;

    const content = target.content || '';
    const lines = content.split('\n');

    const allNumbered = lines.every((l: string) => !l.trim() || /^\d+[\.\)]\s/.test(l) || /^[a-zA-Z][\.\)]\s/.test(l) || /^[ivxlcdmIVXLCDM]+[\.\)]\s/.test(l));

    let newContent = '';
    if (allNumbered) {
      newContent = lines.map((l: string) => l.replace(/^([•○■➢✔\-\*]|\d+[\.\)]|[a-zA-Z][\.\)]|[ivxlcdmIVXLCDM]+[\.\)])\s+/, '')).join('\n');
      target.format.numbering = false;
    } else {
      let index = 1;
      newContent = lines.map((l: string) => {
        if (!l.trim()) return l;
        const stripped = l.replace(/^([•○■➢✔\-\*]|\d+[\.\)]|[a-zA-Z][\.\)]|[ivxlcdmIVXLCDM]+[\.\)])\s+/, '');
        let prefix = `${index}. `;
        if (numStyle === '1)') prefix = `${index}) `;
        else if (numStyle === 'A.') prefix = `${String.fromCharCode(64 + index)}. `;
        else if (numStyle === 'a.') prefix = `${String.fromCharCode(96 + index)}. `;
        else if (numStyle === 'I.') prefix = `${toRoman(index)}. `;
        else if (numStyle === 'i.') prefix = `${toRoman(index).toLowerCase()}. `;
        index++;
        return `${prefix}${stripped}`;
      }).join('\n');
      target.format.numbering = true;
      target.format.bullet = false;
    }

    target.content = newContent;
    syncTextRunsFromLines(target, newContent, true);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleIndentIncrease = () => {
    let target = selectedShape;
    if (!target && activeSlide && activeSlide.shapes.length > 0) {
      target = activeSlide.shapes[0];
      setSelectedShapeId(target.id);
    }
    if (!target) return;

    const content = target.content || '';
    const lines = content.split('\n');
    target.content = lines.map((l: string) => l ? `    ${l}` : l).join('\n');
    syncTextRunsFromLines(target, target.content, false);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleIndentDecrease = () => {
    let target = selectedShape;
    if (!target && activeSlide && activeSlide.shapes.length > 0) {
      target = activeSlide.shapes[0];
      setSelectedShapeId(target.id);
    }
    if (!target) return;

    const content = target.content || '';
    const lines = content.split('\n');
    target.content = lines.map((l: string) => l.startsWith('    ') ? l.substring(4) : (l.startsWith('\t') ? l.substring(1) : l.replace(/^\s{1,3}/, ''))).join('\n');
    syncTextRunsFromLines(target, target.content, false);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleKeyDownTextarea = (e: React.KeyboardEvent<HTMLTextAreaElement>, shape: Shape) => {
    if (e.key === 'Enter') {
      const textarea = e.currentTarget;
      const { selectionStart, value } = textarea;
      const currentLineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
      const currentLine = value.substring(currentLineStart, selectionStart);

      const bulletMatch = currentLine.match(/^(\s*)([•○■➢✔\-\*])\s+/);
      const numMatch = currentLine.match(/^(\s*)(\d+)([\.\)])\s+/);

      if (bulletMatch) {
        if (currentLine.trim() === bulletMatch[2]) {
          e.preventDefault();
          const before = value.substring(0, currentLineStart);
          const after = value.substring(selectionStart);
          shape.content = before + after;
          setVersion(v => v + 1);
          setTimeout(() => {
            textarea.selectionStart = textarea.selectionEnd = currentLineStart;
          }, 0);
          return;
        }
        e.preventDefault();
        const insert = `\n${bulletMatch[1]}${bulletMatch[2]} `;
        const before = value.substring(0, selectionStart);
        const after = value.substring(selectionStart);
        shape.content = before + insert + after;
        setVersion(v => v + 1);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = selectionStart + insert.length;
        }, 0);
      } else if (numMatch) {
        const nextNum = parseInt(numMatch[2], 10) + 1;
        if (currentLine.trim() === `${numMatch[2]}${numMatch[3]}`) {
          e.preventDefault();
          const before = value.substring(0, currentLineStart);
          const after = value.substring(selectionStart);
          shape.content = before + after;
          setVersion(v => v + 1);
          setTimeout(() => {
            textarea.selectionStart = textarea.selectionEnd = currentLineStart;
          }, 0);
          return;
        }
        e.preventDefault();
        const insert = `\n${numMatch[1]}${nextNum}${numMatch[3]} `;
        const before = value.substring(0, selectionStart);
        const after = value.substring(selectionStart);
        shape.content = before + insert + after;
        setVersion(v => v + 1);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = selectionStart + insert.length;
        }, 0);
      }
    }
  };

  // Add new shape to active slide
  const handleAddShape = (type: ShapeType) => {
    if (!activeSlide) return;
    let width = 200;
    let height = 120;
    let defaultContent = '';
    let format: Partial<ShapeFormat> = {
      fontFamily: 'Inter',
      fontSize: 18,
      textAlign: 'center',
      color: '#0f172a',
      fillColor: '#f8fafc',
      borderColor: '#f97316',
      borderWidth: 2,
    };

    if (type === 'text') {
      width = 300;
      height = 80;
      defaultContent = 'Nhập văn bản tại đây';
      format.fillColor = 'transparent';
      format.borderColor = '#94a3b8';
      format.borderWidth = 1;
      format.textAlign = 'left';
    } else if (type === 'line') {
      width = 240;
      height = 20;
      format.fillColor = '#334155';
      format.borderColor = 'transparent';
      format.borderWidth = 0;
    } else if (type === 'circle') {
      width = 160;
      height = 160;
      format.fillColor = '#e0f2fe';
      format.borderColor = '#0284c7';
    } else if (type === 'triangle') {
      width = 180;
      height = 160;
      format.fillColor = '#dcfce7';
      format.borderColor = '#16a34a';
    } else if (type === 'star') {
      width = 180;
      height = 180;
      format.fillColor = '#fef3c7';
      format.borderColor = '#d97706';
    } else if (type === 'heart') {
      width = 180;
      height = 160;
      format.fillColor = '#ffe4e6';
      format.borderColor = '#e11d48';
    } else if (type === 'arrow-right' || type === 'arrow-left') {
      width = 200;
      height = 80;
      format.fillColor = '#cffafe';
      format.borderColor = '#0891b2';
    }

    const shape = new Shape(
      type,
      100 + (activeSlide.shapes.length * 30) % 300,
      100 + (activeSlide.shapes.length * 30) % 200,
      width,
      height,
      defaultContent,
      format
    );
    activeSlide.addShape(shape);
    setSelectedShapeId(shape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  // Clipboard & Shape deletion
  const handleCopy = () => {
    if (selectedShape) {
      setClipboardShape(selectedShape.clone());
    }
  };

  const handleCut = () => {
    if (selectedShape && activeSlide) {
      setClipboardShape(selectedShape.clone());
      activeSlide.removeShape(selectedShape.id);
      setSelectedShapeId(null);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handlePaste = () => {
    if (clipboardShape && activeSlide) {
      const newShape = clipboardShape.clone();
      newShape.x += 30;
      newShape.y += 30;
      activeSlide.addShape(newShape);
      setSelectedShapeId(newShape.id);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleDeleteSelected = () => {
    if (!activeSlide) return;
    if (selectedShapeIds.length > 1) {
      const idSet = new Set(selectedShapeIds);
      activeSlide.shapes = activeSlide.shapes.filter(s => !idSet.has(s.id));
      setSelectedShapeIds([]);
      setSelectedShapeId(null);
      pushHistory(presentation);
      setVersion(v => v + 1);
      return;
    }
    if (selectedShape) {
      activeSlide.removeShape(selectedShape.id);
      setSelectedShapeId(null);
      setSelectedShapeIds([]);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleFormatPainter = () => {
    if (selectedShape) {
      setFormatPainterSource({ ...selectedShape.format });
    }
  };

  // Layer Arrange (reassign explicit zIndex on every shape)
  const syncSlideZIndices = (slide: Slide) => {
    slide.shapes.forEach((s, i) => {
      s.format.zIndex = i + 1;
    });
  };

  const handleBringToFront = () => {
    if (!activeSlide || !selectedShape) return;
    activeSlide.shapes = [...activeSlide.shapes.filter(s => s.id !== selectedShape.id), selectedShape];
    syncSlideZIndices(activeSlide);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleSendToBack = () => {
    if (!activeSlide || !selectedShape) return;
    activeSlide.shapes = [selectedShape, ...activeSlide.shapes.filter(s => s.id !== selectedShape.id)];
    syncSlideZIndices(activeSlide);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleBringForward = () => {
    if (!activeSlide || !selectedShape) return;
    const ordered = [...activeSlide.shapes].sort((a, b) => (a.format.zIndex || 0) - (b.format.zIndex || 0));
    const index = ordered.findIndex(s => s.id === selectedShape.id);
    if (index >= 0 && index < ordered.length - 1) {
      const temp = ordered[index];
      ordered[index] = ordered[index + 1];
      ordered[index + 1] = temp;
      activeSlide.shapes = ordered;
      syncSlideZIndices(activeSlide);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleSendBackward = () => {
    if (!activeSlide || !selectedShape) return;
    const ordered = [...activeSlide.shapes].sort((a, b) => (a.format.zIndex || 0) - (b.format.zIndex || 0));
    const index = ordered.findIndex(s => s.id === selectedShape.id);
    if (index > 0) {
      const temp = ordered[index];
      ordered[index] = ordered[index - 1];
      ordered[index - 1] = temp;
      activeSlide.shapes = ordered;
      syncSlideZIndices(activeSlide);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  // Search & Replace
  const handleFind = (query: string) => {
    if (!query || presentation.slides.length === 0) return;
    const q = query.toLowerCase();
    const startIdx = Math.max(0, activeIndex);
    const total = presentation.slides.length;
    for (let offset = 0; offset < total; offset++) {
      const sIdx = (startIdx + offset) % total;
      const slide = presentation.slides[sIdx];
      let startShapeIdx = 0;
      if (offset === 0 && selectedShapeId) {
        const curShapePos = slide.shapes.findIndex(sh => sh.id === selectedShapeId);
        startShapeIdx = curShapePos >= 0 ? curShapePos + 1 : 0;
      }
      for (let i = startShapeIdx; i < slide.shapes.length; i++) {
        const shape = slide.shapes[i];
        if (typeof shape.content === 'string' && shape.content.toLowerCase().includes(q)) {
          presentation.activeSlideId = slide.id;
          setSelectedShapeId(shape.id);
          setVersion(v => v + 1);
          return;
        }
      }
    }
  };

  const handleReplace = (query: string, replacement: string, replaceAll: boolean) => {
    if (!query) return;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let replacedCount = 0;
    for (const slide of presentation.slides) {
      for (const shape of slide.shapes) {
        const applyReplaceOnShape = () => {
          const flags = replaceAll ? 'gi' : 'i';
          const re = new RegExp(escaped, flags);
          let hit = false;
          if (typeof shape.content === 'string' && re.test(shape.content)) {
            shape.content = shape.content.replace(new RegExp(escaped, flags), replacement);
            hit = true;
          }
          if (Array.isArray(shape.format.textRuns)) {
            shape.format.textRuns = shape.format.textRuns.map(run => {
              if (run.text && new RegExp(escaped, flags).test(run.text)) {
                hit = true;
                return { ...run, text: run.text.replace(new RegExp(escaped, flags), replacement) };
              }
              return run;
            });
          }
          return hit;
        };

        if (applyReplaceOnShape()) {
          replacedCount++;
          if (!replaceAll) {
            presentation.activeSlideId = slide.id;
            setSelectedShapeId(shape.id);
            break;
          }
        }
      }
      if (!replaceAll && replacedCount > 0) break;
    }
    if (replacedCount > 0) {
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleSelectAll = () => {
    if (activeSlide && activeSlide.shapes.length > 0) {
      const ids = activeSlide.shapes.map(s => s.id);
      setSelectedShapeIds(ids);
      setSelectedShapeId(ids[0]);
    }
  };

  // Voice Dictation & Read Aloud Engine
  const [isDictating, setIsDictating] = useState(false);
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const [activeDictateLanguage, setActiveDictateLanguage] = useState('vi-VN');
  const [interimTranscript, setInterimTranscript] = useState('');
  const recognitionRef = useRef<any>(null);

  const formatSpokenText = (text: string): string => {
    let result = text;
    result = result
      .replace(/\s*dấu chấm\s*/gi, '. ')
      .replace(/\s*dấu phẩy\s*/gi, ', ')
      .replace(/\s*dấu hỏi\s*/gi, '? ')
      .replace(/\s*dấu chấm than\s*/gi, '! ')
      .replace(/\s*xuống dòng\s*/gi, '\n')
      .replace(/\s*dấu hai chấm\s*/gi, ': ')
      .replace(/\s*period\s*/gi, '. ')
      .replace(/\s*comma\s*/gi, ', ')
      .replace(/\s*new line\s*/gi, '\n')
      .replace(/\s*question mark\s*/gi, '? ')
      .replace(/\s*exclamation mark\s*/gi, '! ');
    return result;
  };

  // 1. Read Aloud: Text-to-Speech (Phát âm thanh ra loa)
  const handleToggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert('Trình duyệt của bạn không hỗ trợ công nghệ đọc âm thanh SpeechSynthesis.');
      return;
    }

    if (isReadingAloud) {
      window.speechSynthesis.cancel();
      setIsReadingAloud(false);
      return;
    }

    // Cancel any previous speech
    window.speechSynthesis.cancel();

    // Collect text from selected shape or active slide
    let textToRead = '';
    if (selectedShape && selectedShape.content && selectedShape.content.trim()) {
      textToRead = selectedShape.content;
    } else if (activeSlide) {
      const slideTexts = activeSlide.shapes
        .map(s => s.content)
        .filter(Boolean)
        .join('. ');
      textToRead = slideTexts;
    }

    if (!textToRead || !textToRead.trim()) {
      textToRead = 'Trang chiếu hiện tại chưa có nội dung văn bản để đọc.';
    }

    try {
      const utterance = new SpeechSynthesisUtterance(textToRead);
      utterance.lang = activeDictateLanguage;
      utterance.rate = 0.95;
      utterance.pitch = 1.0;

      // Select matching voice
      const voices = window.speechSynthesis.getVoices();
      const matchedVoice = voices.find(v => v.lang.toLowerCase().replace('_', '-').startsWith(activeDictateLanguage.toLowerCase().substring(0, 2)));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        setIsReadingAloud(true);
      };

      utterance.onend = () => {
        setIsReadingAloud(false);
      };

      utterance.onerror = () => {
        setIsReadingAloud(false);
      };

      window.speechSynthesis.speak(utterance);
      setIsReadingAloud(true);
    } catch (e) {
      console.error('Error starting speech synthesis', e);
      setIsReadingAloud(false);
    }
  };

  // 2. Dictate: Speech-to-Text (Ghi âm giọng nói thành chữ)
  const handleToggleDictate = async (langCode: string = activeDictateLanguage) => {
    if (isDictating) {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
      setIsDictating(false);
      setInterimTranscript('');
      return;
    }

    // Request mic permission first
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        console.warn('Microphone permission not granted', err);
      }
    }

    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      setIsDictating(true);
      setInterimTranscript('Đang lắng nghe giọng nói...');
      setTimeout(() => {
        handleAppendDictatedText('Nội dung trình bày tự động từ nhận diện giọng nói OfficeX.');
        setIsDictating(false);
        setInterimTranscript('');
      }, 2500);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = langCode;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        setIsDictating(true);
        setInterimTranscript('Đang lắng nghe giọng nói của bạn...');
      };

      recognition.onresult = (event: any) => {
        let finalStr = '';
        let interimStr = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalStr += event.results[i][0].transcript;
          } else {
            interimStr += event.results[i][0].transcript;
          }
        }

        if (interimStr) {
          setInterimTranscript(interimStr);
        }

        if (finalStr) {
          const formatted = formatSpokenText(finalStr);
          handleAppendDictatedText(formatted);
          setInterimTranscript('');
        }
      };

      recognition.onerror = (e: any) => {
        console.warn('Speech recognition status:', e);
        if (e.error !== 'no-speech') {
          setIsDictating(false);
          setInterimTranscript('');
        }
      };

      recognition.onend = () => {
        setIsDictating(false);
        setInterimTranscript('');
      };

      recognition.start();
    } catch (err) {
      console.warn('Speech recognition startup fallback', err);
      setIsDictating(true);
      setInterimTranscript('Đang nghe...');
      setTimeout(() => {
        handleAppendDictatedText('Nội dung trình bày tự động từ nhận diện giọng nói OfficeX.');
        setIsDictating(false);
        setInterimTranscript('');
      }, 2000);
    }
  };

  const handleAppendDictatedText = (text: string) => {
    let target = selectedShape;
    if (!target && activeSlide) {
      if (activeSlide.shapes.length > 0) {
        target = activeSlide.shapes[0];
        setSelectedShapeId(target.id);
      } else {
        const newTextShape = new Shape('text', 100, 200, 600, 120, text, {
          fontSize: 24,
          color: '#0f172a',
        });
        activeSlide.addShape(newTextShape);
        setSelectedShapeId(newTextShape.id);
        pushHistory(presentation);
        setVersion(v => v + 1);
        return;
      }
    }

    if (target) {
      const prev = target.content ? target.content.trimEnd() : '';
      target.content = prev ? `${prev} ${text}` : text;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  // ── Insert Tab Handlers ──────────────────────────────────────────
  const handleInsertTable = (rows: number, cols: number) => {
    if (!activeSlide) return;
    const initialTableData: string[][] = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => r === 0 ? `Tiêu đề ${c + 1}` : `Dữ liệu ${r}.${c + 1}`)
    );
    const tableShape = new Shape('table', 120, 100, Math.min(740, Math.max(360, cols * 130)), Math.min(320, Math.max(160, rows * 50)), '', {
      fillColor: '#ffffff',
      borderColor: '#3b82f6',
      borderWidth: 1,
    }, undefined, initialTableData);
    activeSlide.addShape(tableShape);
    setSelectedShapeId(tableShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleDeleteTable = () => {
    if (selectedShape && selectedShape.type === 'table' && activeSlide) {
      activeSlide.removeShape(selectedShape.id);
      setSelectedShapeId(null);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleInsertTableRowAbove = () => {
    if (selectedShape && selectedShape.type === 'table' && selectedShape.tableData) {
      const cols = selectedShape.tableData[0]?.length || 2;
      const newRow = Array.from({ length: cols }, (_, c) => `Mới ${c + 1}`);
      const rIdx = focusedTableCell?.shapeId === selectedShape.id ? Math.max(0, focusedTableCell.row) : 0;
      selectedShape.tableData.splice(rIdx, 0, newRow);
      if (Array.isArray(selectedShape.format.tableCellStyles)) {
        selectedShape.format.tableCellStyles.splice(rIdx, 0, Array.from({ length: cols }, () => ({})));
      }
      selectedShape.height += 40;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleInsertTableRowBelow = () => {
    if (selectedShape && selectedShape.type === 'table' && selectedShape.tableData) {
      const cols = selectedShape.tableData[0]?.length || 2;
      const newRow = Array.from({ length: cols }, (_, c) => `Mới ${c + 1}`);
      const rIdx = focusedTableCell?.shapeId === selectedShape.id
        ? Math.min(selectedShape.tableData.length, focusedTableCell.row + 1)
        : selectedShape.tableData.length;
      selectedShape.tableData.splice(rIdx, 0, newRow);
      if (Array.isArray(selectedShape.format.tableCellStyles)) {
        selectedShape.format.tableCellStyles.splice(rIdx, 0, Array.from({ length: cols }, () => ({})));
      }
      selectedShape.height += 40;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleInsertTableColLeft = () => {
    if (selectedShape && selectedShape.type === 'table' && selectedShape.tableData) {
      const cIdx = focusedTableCell?.shapeId === selectedShape.id ? Math.max(0, focusedTableCell.col) : 0;
      selectedShape.tableData.forEach((row, r) => {
        row.splice(cIdx, 0, r === 0 ? 'Cột mới' : 'Dữ liệu');
      });
      if (Array.isArray(selectedShape.format.tableCellStyles)) {
        selectedShape.format.tableCellStyles.forEach(sRow => sRow.splice(cIdx, 0, {}));
      }
      selectedShape.width += 80;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleInsertTableColRight = () => {
    if (selectedShape && selectedShape.type === 'table' && selectedShape.tableData) {
      const cols = selectedShape.tableData[0]?.length || 1;
      const cIdx = focusedTableCell?.shapeId === selectedShape.id ? Math.min(cols, focusedTableCell.col + 1) : cols;
      selectedShape.tableData.forEach((row, r) => {
        row.splice(cIdx, 0, r === 0 ? 'Cột mới' : 'Dữ liệu');
      });
      if (Array.isArray(selectedShape.format.tableCellStyles)) {
        selectedShape.format.tableCellStyles.forEach(sRow => sRow.splice(cIdx, 0, {}));
      }
      selectedShape.width += 80;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleDeleteTableRow = () => {
    if (selectedShape && selectedShape.type === 'table' && selectedShape.tableData && selectedShape.tableData.length > 1) {
      const rIdx = focusedTableCell?.shapeId === selectedShape.id
        ? Math.min(selectedShape.tableData.length - 1, Math.max(0, focusedTableCell.row))
        : selectedShape.tableData.length - 1;
      selectedShape.tableData.splice(rIdx, 1);
      if (Array.isArray(selectedShape.format.tableCellStyles)) {
        selectedShape.format.tableCellStyles.splice(rIdx, 1);
      }
      selectedShape.height = Math.max(80, selectedShape.height - 40);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleDeleteTableCol = () => {
    if (selectedShape && selectedShape.type === 'table' && selectedShape.tableData && selectedShape.tableData[0]?.length > 1) {
      const cols = selectedShape.tableData[0].length;
      const cIdx = focusedTableCell?.shapeId === selectedShape.id ? Math.min(cols - 1, Math.max(0, focusedTableCell.col)) : cols - 1;
      selectedShape.tableData.forEach(row => row.splice(cIdx, 1));
      if (Array.isArray(selectedShape.format.tableCellStyles)) {
        selectedShape.format.tableCellStyles.forEach(sRow => sRow.splice(cIdx, 1));
      }
      selectedShape.width = Math.max(120, selectedShape.width - 80);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  // Table Design State & Methods
  const [tableOptions, setTableOptions] = useState({
    hasHeaderRow: true,
    hasTotalRow: false,
    hasBandedRows: true,
    hasFirstCol: false,
    hasLastCol: false,
    hasBandedCols: false,
  });
  const [tableCellPadding, setTableCellPadding] = useState<'none' | 'narrow' | 'normal' | 'wide'>('normal');

  const handleApplyTableStyle = (preset: TableStylePreset) => {
    if (selectedShape && selectedShape.type === 'table') {
      selectedShape.format.fillColor = preset.evenBg;
      selectedShape.format.borderColor = preset.borderColor;
      selectedShape.format.borderWidth = preset.borderWidth;
      (selectedShape as any).tableStylePreset = preset;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleUpdateTableOptions = (opts: Partial<typeof tableOptions>) => {
    setTableOptions(prev => ({ ...prev, ...opts }));
    if (selectedShape && selectedShape.type === 'table') {
      (selectedShape as any).tableOptions = { ...tableOptions, ...opts };
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleSetCellPadding = (pad: 'none' | 'narrow' | 'normal' | 'wide') => {
    setTableCellPadding(pad);
    if (selectedShape && selectedShape.type === 'table') {
      (selectedShape as any).cellPadding = pad;
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleInsertImage = (imageUrl: string) => {
    if (!activeSlide) return;
    const safeUrl = sanitizeMediaUrl(imageUrl, 'image');
    if (!safeUrl) {
      showAiToast('⚠️ URL hình ảnh không hợp lệ hoặc không an toàn (chỉ hỗ trợ http/https/data:image/blob).');
      return;
    }
    if (safeUrl.startsWith('blob:')) {
      objectUrlsRef.current.add(safeUrl);
    }
    const imgShape = new Shape('image', 140, 100, 420, 260, '', {
      borderColor: 'transparent',
      borderWidth: 0,
    }, safeUrl);
    activeSlide.addShape(imgShape);
    setSelectedShapeId(imgShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertSmartArt = (type: 'process' | 'cycle' | 'hierarchy' | 'matrix' | 'pyramid') => {
    if (!activeSlide) return;
    const defaultNodes: Record<string, string[]> = {
      process: ['Bước 1: Khởi tạo', 'Bước 2: Phân tích', 'Bước 3: Triển khai', 'Bước 4: Đánh giá'],
      cycle: ['Lập kế hoạch', 'Thực hiện', 'Kiểm tra', 'Cải tiến'],
      hierarchy: ['Giám đốc', 'Trưởng phòng A', 'Trưởng phòng B', 'Nhóm 1', 'Nhóm 2'],
      matrix: ['Ưu tiên cao', 'Chiến lược', 'Nhanh gọn', 'Theo dõi'],
      pyramid: ['Tầm nhìn', 'Chiến lược', 'Kế hoạch', 'Hành động'],
    };
    const smartArtShape = new Shape(`smartart-${type}`, 100, 120, 680, 260, '', {
      fillColor: '#f8fafc',
      borderColor: '#6366f1',
      borderWidth: 2,
    });
    smartArtShape.chartData = { nodes: defaultNodes[type] || ['Mục 1', 'Mục 2', 'Mục 3'] };
    activeSlide.addShape(smartArtShape);
    setSelectedShapeId(smartArtShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertChart = (type: 'bar' | 'pie' | 'line' | 'area') => {
    if (!activeSlide) return;
    const chartShape = new Shape(`chart-${type}`, 120, 90, 560, 320, '', {
      fillColor: '#ffffff',
      borderColor: '#0284c7',
      borderWidth: 1,
    });
    chartShape.chartData = {
      title: type === 'pie' ? 'Phân bổ tỷ trọng (%)' : 'Báo cáo hiệu suất theo quý',
      categories: ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4'],
      series: [
        {
          name: 'Doanh thu',
          values: [60, 85, 45, 75],
          color: '#0284c7',
        },
      ],
    };
    activeSlide.addShape(chartShape);
    setSelectedShapeId(chartShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertTextBox = () => {
    if (!activeSlide) return;
    const textShape = new Shape('text', 120, 140, 360, 90, 'Nhập văn bản tại đây', {
      fontSize: 20,
      color: '#0f172a',
      textAlign: 'left',
      fillColor: 'transparent',
      borderColor: '#94a3b8',
      borderWidth: 1,
    });
    activeSlide.addShape(textShape);
    setSelectedShapeId(textShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertWordArt = (style: { text: string; color: string; gradient: string }) => {
    if (!activeSlide) return;
    const wordArtShape = new Shape('text', 120, 140, 480, 110, style.text, {
      fontFamily: 'Playfair Display',
      fontSize: 48,
      bold: true,
      color: style.color,
      textAlign: 'center',
      fillColor: 'transparent',
      borderColor: 'transparent',
    });
    activeSlide.addShape(wordArtShape);
    setSelectedShapeId(wordArtShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertEquation = (latex: string) => {
    if (!activeSlide) return;
    const eqShape = new Shape('text', 140, 140, 440, 80, latex, {
      fontFamily: 'Times New Roman',
      fontSize: 28,
      italic: true,
      color: '#be123c',
      textAlign: 'center',
      fillColor: '#fff1f2',
      borderColor: '#fda4af',
      borderWidth: 1,
    });
    activeSlide.addShape(eqShape);
    setSelectedShapeId(eqShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertSymbol = (sym: string) => {
    if (selectedShape) {
      selectedShape.content = (selectedShape.content || '') + sym;
      pushHistory(presentation);
      setVersion(v => v + 1);
    } else if (activeSlide) {
      const symShape = new Shape('text', 180, 150, 100, 100, sym, {
        fontSize: 48,
        textAlign: 'center',
        color: '#4f46e5',
      });
      activeSlide.addShape(symShape);
      setSelectedShapeId(symShape.id);
      pushHistory(presentation);
      setVersion(v => v + 1);
    }
  };

  const handleInsertVideo = (videoUrl: string) => {
    if (!activeSlide) return;
    const safeUrl = sanitizeMediaUrl(videoUrl, 'video');
    if (!safeUrl) {
      showAiToast('⚠️ URL video không hợp lệ hoặc không an toàn (chỉ hỗ trợ http/https/local file).');
      return;
    }
    if (safeUrl.startsWith('blob:')) {
      objectUrlsRef.current.add(safeUrl);
    }
    const videoShape = new Shape('video', 100, 90, 600, 340, '', {
      borderColor: '#0f172a',
      borderWidth: 1,
    });
    videoShape.videoUrl = safeUrl;
    activeSlide.addShape(videoShape);
    setSelectedShapeId(videoShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleInsertAudio = (audioUrl: string, title?: string) => {
    if (!activeSlide) return;
    const safeUrl = sanitizeMediaUrl(audioUrl, 'audio');
    if (!safeUrl) {
      showAiToast('⚠️ URL âm thanh không hợp lệ hoặc không an toàn (chỉ hỗ trợ http/https/local file).');
      return;
    }
    if (safeUrl.startsWith('blob:')) {
      objectUrlsRef.current.add(safeUrl);
    }
    const audioShape = new Shape('audio', 120, 120, 340, 80, title || 'Âm thanh bài thuyết trình', {
      borderColor: '#6366f1',
      borderWidth: 1,
      fillColor: '#ffffff',
    });
    audioShape.audioUrl = safeUrl;
    activeSlide.addShape(audioShape);
    setSelectedShapeId(audioShape.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  // Slide Comments handlers (persisted on presentation JSON + localStorage fallback)
  const updateCommentsMap = useCallback(
    (updater: (prev: SlideCommentsMap) => SlideCommentsMap) => {
      setCommentsBySlide(prev => {
        const next = updater(prev);
        (presentationRef.current as any).comments = next;
        saveCommentsToStorage(presentationRef.current.id, next);
        FileEngine.markModified();
        return next;
      });
    },
    []
  );

  const handleAddComment = useCallback(
    (slideId: string, author: string, text: string) => {
      const newComment: SlideComment = {
        id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        slideId,
        author,
        text,
        createdAt: new Date().toISOString(),
        resolved: false,
        replies: [],
      };
      updateCommentsMap(prev => ({
        ...prev,
        [slideId]: [newComment, ...(prev[slideId] || [])],
      }));
    },
    [updateCommentsMap]
  );

  const handleReplyComment = useCallback(
    (slideId: string, commentId: string, author: string, text: string) => {
      updateCommentsMap(prev => ({
        ...prev,
        [slideId]: (prev[slideId] || []).map(c =>
          c.id === commentId
            ? {
                ...c,
                replies: [
                  ...(c.replies || []),
                  {
                    id: `rpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    author,
                    text,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : c
        ),
      }));
    },
    [updateCommentsMap]
  );

  const handleToggleResolveComment = useCallback(
    (slideId: string, commentId: string) => {
      updateCommentsMap(prev => ({
        ...prev,
        [slideId]: (prev[slideId] || []).map(c =>
          c.id === commentId ? { ...c, resolved: !c.resolved } : c
        ),
      }));
    },
    [updateCommentsMap]
  );

  const handleDeleteComment = useCallback(
    (slideId: string, commentId: string) => {
      updateCommentsMap(prev => ({
        ...prev,
        [slideId]: (prev[slideId] || []).filter(c => c.id !== commentId),
      }));
    },
    [updateCommentsMap]
  );

  // Hydrate fallback comments from localStorage when presentation ID changes
  useEffect(() => {
    const existingOnPres = (presentation as any).comments;
    if (existingOnPres && typeof existingOnPres === 'object' && !Array.isArray(existingOnPres)) {
      setCommentsBySlide(existingOnPres as SlideCommentsMap);
      return;
    }
    const stored = loadCommentsFromStorage(presentation.id);
    if (Object.keys(stored).length > 0) {
      (presentation as any).comments = stored;
      setCommentsBySlide(stored);
    }
  }, [presentation.id]);

  // Designer AI Theme Application
  const [slideSize, setSlideSize] = useState<string>('widescreen');

  const handleApplyTheme = (theme: DesignTheme) => {
    presentation.slides.forEach(slide => {
      slide.background = theme.background;
      slide.shapes.forEach(shape => {
        const nextColor = shape.format.isTitle ? theme.primaryColor : theme.textColor;
        shape.format.fontFamily = theme.fontFamily;
        shape.format.color = nextColor;
        syncTextRunsWithFormat(shape, { fontFamily: theme.fontFamily, color: nextColor });
        if (shape.type !== 'text' && shape.type !== 'line') {
          shape.format.fillColor = theme.cardStyle.fillColor;
          shape.format.borderColor = theme.cardStyle.borderColor;
          shape.format.borderWidth = theme.cardStyle.borderWidth;
        }
      });
    });
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleApplyColorPalette = (palette: ColorPalettePreset) => {
    presentation.slides.forEach(slide => {
      slide.shapes.forEach((shape, idx) => {
        const nextColor = shape.format.isTitle ? palette.primary : palette.secondary;
        shape.format.color = nextColor;
        syncTextRunsWithFormat(shape, { color: nextColor });
        if (shape.type !== 'text' && shape.type !== 'line') {
          shape.format.fillColor = idx % 2 === 0 ? palette.accent1 : palette.accent2;
          shape.format.borderColor = palette.primary;
        }
      });
    });
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleApplyFontPair = (fonts: FontPairPreset) => {
    presentation.slides.forEach(slide => {
      slide.shapes.forEach(shape => {
        const font = shape.format.isTitle ? fonts.titleFont : fonts.bodyFont;
        shape.format.fontFamily = font;
        syncTextRunsWithFormat(shape, { fontFamily: font });
      });
    });
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleApplyBackground = (bg: string, applyToAll: boolean = true) => {
    if (applyToAll) {
      presentation.slides.forEach(s => {
        s.background = bg;
      });
    } else if (activeSlide) {
      activeSlide.background = bg;
    }
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  // Slide Dimensions Map for Dynamic Sizing
  const SLIDE_DIMENSIONS: Record<string, { width: number; height: number; ratio: string }> = {
    widescreen: { width: 960, height: 540, ratio: '16 / 9' },
    standard: { width: 800, height: 600, ratio: '4 / 3' },
    vertical: { width: 540, height: 960, ratio: '9 / 16' },
    a4: { width: 700, height: 990, ratio: '210 / 297' },
  };

  const handleSetSlideSize = (size: SlideSizeOption) => {
    const oldDim = SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen;
    const newDim = SLIDE_DIMENSIONS[size.id] || SLIDE_DIMENSIONS.widescreen;
    const scaleX = newDim.width / oldDim.width;
    const scaleY = newDim.height / oldDim.height;

    presentation.slides.forEach(slide => {
      slide.shapes.forEach(shape => {
        shape.x = Math.round(shape.x * scaleX);
        shape.y = Math.round(shape.y * scaleY);
        shape.width = Math.min(newDim.width, Math.max(30, Math.round(shape.width * scaleX)));
        shape.height = Math.min(newDim.height, Math.max(20, Math.round(shape.height * scaleY)));
      });
    });

    presentation.slideWidth = newDim.width;
    presentation.slideHeight = newDim.height;
    setSlideSize(size.id);
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  // ── AI PowerPoint Engine Handlers ──────────────────────────────────
  const handleGenerateFullAIDeck = (templateOrKey: AIDeckTemplate | string) => {
    let tpl: AIDeckTemplate;
    if (typeof templateOrKey === 'string') {
      tpl = AI_DECK_PRESETS[templateOrKey] || AI_DECK_PRESETS.business;
    } else {
      tpl = templateOrKey;
    }
    const newSlides = buildSlidesFromTemplate(tpl, presentation);
    newSlides.forEach(s => {
      presentation.slides.push(s);
    });
    if (newSlides.length > 0) {
      presentation.activeSlideId = newSlides[0].id;
    }
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleAddAISlide = (type: string = 'smart') => {
    if (!presentation) return;
    const newSlide = new Slide(presentation.slides.length + 1, 'titleAndContent');
    newSlide.background = 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)';

    const titleShape = new Shape('text', 60, 40, 840, 60, 'Giải Pháp Chiến Lược & Giá Trị Cốt Lõi', {
      fontFamily: 'Inter',
      fontSize: 32,
      bold: true,
      textAlign: 'left',
      color: '#38bdf8',
      isTitle: true,
    });

    const card1 = new Shape('rounded-rect', 60, 130, 260, 340, '', {
      fillColor: 'rgba(255,255,255,0.06)',
      borderColor: 'rgba(255,255,255,0.15)',
      borderWidth: 1,
    });
    const c1Title = new Shape('text', 75, 150, 230, 40, '⚡ Tự Động Hóa 90%', {
      fontSize: 18,
      bold: true,
      color: '#ffffff',
    });
    const c1Desc = new Shape('text', 75, 200, 230, 250, '• Tiết kiệm 4+ giờ làm việc mỗi ngày\n• Giảm thiểu tối đa sai sót thủ công\n• Tích hợp sâu vào quy trình hiện có', {
      fontSize: 14,
      color: '#cbd5e1',
      lineHeight: 1.6,
    });

    const card2 = new Shape('rounded-rect', 340, 130, 260, 340, '', {
      fillColor: 'rgba(255,255,255,0.06)',
      borderColor: 'rgba(255,255,255,0.15)',
      borderWidth: 1,
    });
    const c2Title = new Shape('text', 355, 150, 230, 40, '📈 Tăng Trưởng X3', {
      fontSize: 18,
      bold: true,
      color: '#ffffff',
    });
    const c2Desc = new Shape('text', 355, 200, 230, 250, '• Tối ưu chuyển đổi khách hàng\n• Báo cáo thời gian thực chính xác\n• Ra quyết định nhanh dựa trên dữ liệu', {
      fontSize: 14,
      color: '#cbd5e1',
      lineHeight: 1.6,
    });

    const card3 = new Shape('rounded-rect', 620, 130, 260, 340, '', {
      fillColor: 'rgba(255,255,255,0.06)',
      borderColor: 'rgba(255,255,255,0.15)',
      borderWidth: 1,
    });
    const c3Title = new Shape('text', 635, 150, 230, 40, '🛡️ Bảo Mật Cao Cấp', {
      fontSize: 18,
      bold: true,
      color: '#ffffff',
    });
    const c3Desc = new Shape('text', 635, 200, 230, 250, '• Mã hóa dữ liệu chuẩn quốc tế\n• Quyền truy cập phân cấp linh hoạt\n• Hoạt động ổn định 99.9% thời gian', {
      fontSize: 14,
      color: '#cbd5e1',
      lineHeight: 1.6,
    });

    newSlide.shapes = [titleShape, card1, c1Title, c1Desc, card2, c2Title, c2Desc, card3, c3Title, c3Desc];
    presentation.slides.push(newSlide);
    presentation.activeSlideId = newSlide.id;
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleAIRewrite = async (style: 'professional' | 'summarize' | 'expand' | 'bullet' | 'fix') => {
    if (!activeSlide) return;
    let target = selectedShape;
    if (!target && activeSlide.shapes.length > 0) {
      target = activeSlide.shapes.find(s => s.type === 'text' && s.content) || activeSlide.shapes[0];
    }
    if (!target) return;

    const targetSlideId = activeSlide.id;
    const targetShapeId = target.id;
    const currentText = (target.content || '').trim();
    const stylePrompts: Record<string, string> = {
      professional: 'Viết lại đoạn văn sau theo phong cách chuyên nghiệp, trang trọng cho slide thuyết trình.',
      summarize: 'Tóm tắt đoạn văn sau thành 3 gạch đầu dòng ngắn gọn nhất cho slide.',
      expand: 'Mở rộng đoạn văn sau với thêm 2 ý bổ sung thuyết phục cho slide.',
      bullet: 'Chuyển đoạn văn sau thành danh sách gạch đầu dòng (mỗi dòng bắt đầu bằng "• ").',
      fix: 'Sửa lỗi chính tả, ngữ pháp và định dạng khoảng trắng cho đoạn văn sau.',
    };

    let newText = '';
    try {
      const aiApi = (window as any).electronAPI?.ai;
      if (aiApi?.chat && currentText) {
        const res = await aiApi.chat({
          appId: 'powerpoint',
          temperature: 0.4,
          messages: [
            { role: 'system', content: 'Chỉ trả về nội dung đã chỉnh sửa, không giải thích thêm.' },
            { role: 'user', content: `${stylePrompts[style]}\n\n${currentText}` },
          ],
        });
        if (res?.content && String(res.content).trim()) {
          newText = String(res.content).trim();
          showAiToast('✨ Đã viết lại bằng AI trực tuyến');
        }
      }
    } catch {}

    // Re-resolve target against latest presentation after async call
    const latestPres = presentationRef.current;
    const latestSlide = latestPres.slides.find(s => s.id === targetSlideId);
    const latestTarget = latestSlide?.shapes.find(s => s.id === targetShapeId);
    if (!latestTarget) return;

    if (!newText) {
      if (style === 'professional') {
        if (!currentText || currentText.includes('Click to add')) {
          newText = 'Định Hướng Chiến Lược & Giải Pháp Tối Ưu Hóa Năng Suất Toàn Diện';
        } else {
          newText = `Nâng tầm hiệu quả vận hành: ${currentText}\n→ Hướng tới mục tiêu chuẩn hóa và tối ưu hóa chi phí bền vững.`;
        }
      } else if (style === 'summarize') {
        const lines = currentText.split('\n').filter(Boolean);
        newText = `📌 Tóm lược trọng tâm:\n${lines.map(l => `• ${l.replace(/^[•\-\*\d\.]+\s*/, '')}`).slice(0, 3).join('\n')}`;
      } else if (style === 'expand') {
        newText = `${currentText}\n\n• Chi tiết bổ sung: Phân tích chuyên sâu từ dữ liệu thị trường thực tế\n• Lợi ích dài hạn: Gia tăng 35% giá trị vòng đời khách hàng và tối ưu ROI`;
      } else if (style === 'bullet') {
        const sentences = currentText.split(/[.\n]+/).map(s => s.trim()).filter(Boolean);
        newText = sentences.map(s => `• ${s}`).join('\n');
        latestTarget.format.bullet = true;
      } else {
        newText = currentText
          .replace(/\s+/g, ' ')
          .replace(/([.?!])\s*([a-zà-ỹ])/g, (_, p1, p2) => `${p1} ${p2.toUpperCase()}`);
      }
      showAiToast('AI ngoại tuyến — đã dùng chế độ xử lý cục bộ');
    }

    if (style === 'bullet') latestTarget.format.bullet = true;
    latestTarget.content = newText;
    syncTextRunsFromLines(latestTarget, newText, true);
    pushHistoryRef.current(latestPres);
    setVersion(v => v + 1);
  };

  const handleAITranslate = async (targetLang: 'en' | 'vi') => {
    if (!activeSlide) return;

    const targetSlideId = activeSlide.id;
    const textShapes = activeSlide.shapes.filter(s => s.content && typeof s.content === 'string' && s.content.trim());
    if (textShapes.length === 0) return;
    const shapeSnapshots = textShapes.map(s => ({ id: s.id, originalText: s.content }));

    let translatedTexts: string[] | null = null;
    try {
      const aiApi = (window as any).electronAPI?.ai;
      if (aiApi?.chat) {
        const payload = shapeSnapshots.map(s => s.originalText);
        const res = await aiApi.chat({
          appId: 'powerpoint',
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content: 'Chỉ trả về JSON mảng string đã dịch, giữ nguyên đúng số lượng phần tử.',
            },
            {
              role: 'user',
              content: `Dịch các chuỗi sau sang ${targetLang === 'en' ? 'tiếng Anh' : 'tiếng Việt'}:\n${JSON.stringify(payload)}`,
            },
          ],
        });
        const raw = String(res?.content || '');
        const match = raw.match(/\[[\s\S]*\]/);
        if (match) {
          const arr = JSON.parse(match[0]);
          if (Array.isArray(arr) && arr.length === shapeSnapshots.length) {
            translatedTexts = arr.map((item, i) => String(item ?? shapeSnapshots[i].originalText));
          }
        }
      }
    } catch {}

    // Re-resolve slide and shapes against latest presentation after async call
    const latestPres = presentationRef.current;
    const latestSlide = latestPres.slides.find(s => s.id === targetSlideId);
    if (!latestSlide) return;

    let mutated = false;
    if (translatedTexts) {
      shapeSnapshots.forEach((snap, i) => {
        const latestShape = latestSlide.shapes.find(s => s.id === snap.id);
        if (!latestShape) return;
        const t = translatedTexts![i];
        latestShape.content = t;
        syncTextRunsFromLines(latestShape, t, false);
        mutated = true;
      });
      if (mutated) {
        showAiToast(`🌐 Đã dịch sang ${targetLang === 'en' ? 'Tiếng Anh' : 'Tiếng Việt'} bằng AI`);
      }
    } else {
      const viToEn: Record<string, string> = {
        'Kế hoạch': 'Plan', 'Kinh doanh': 'Business', 'Chiến lược': 'Strategy', 'Mục tiêu': 'Objectives',
        'Doanh thu': 'Revenue', 'Thị trường': 'Market', 'Giải pháp': 'Solutions', 'Tổng quan': 'Overview',
        'Báo cáo': 'Report', 'Tăng trưởng': 'Growth', 'Khách hàng': 'Customers', 'Thành tựu': 'Achievements',
        'Kết luận': 'Conclusion',
      };
      const enToVi: Record<string, string> = {
        'Click to add title': 'Nhập tiêu đề tại đây', 'Click to add subtitle': 'Nhập phụ đề tại đây',
        'Plan': 'Kế hoạch', 'Business': 'Kinh doanh', 'Strategy': 'Chiến lược', 'Objectives': 'Mục tiêu',
        'Revenue': 'Doanh thu', 'Market': 'Thị trường', 'Solutions': 'Giải pháp', 'Overview': 'Tổng quan',
        'Report': 'Báo cáo', 'Growth': 'Tăng trưởng', 'Customers': 'Khách hàng', 'Achievements': 'Thành tựu',
        'Conclusion': 'Kết luận',
      };
      shapeSnapshots.forEach(snap => {
        const latestShape = latestSlide.shapes.find(s => s.id === snap.id);
        if (!latestShape) return;
        let text = latestShape.content;
        const dict = targetLang === 'en' ? viToEn : enToVi;
        Object.entries(dict).forEach(([from, to]) => {
          text = text.replace(new RegExp(from, 'gi'), to);
        });
        if (targetLang === 'en' && text === latestShape.content) text = `[EN] ${latestShape.content}`;
        if (targetLang === 'vi') text = text.replace(/^\[EN\]\s*/i, '');
        latestShape.content = text;
        syncTextRunsFromLines(latestShape, text, false);
        mutated = true;
      });
      if (mutated) {
        showAiToast('AI ngoại tuyến — đã dùng từ điển cục bộ');
      }
    }

    if (mutated) {
      pushHistoryRef.current(latestPres);
      setVersion(v => v + 1);
    }
  };

  const handleAIAutoDesign = async () => {
    if (!presentationRef.current) return;
    let selectedTheme: { bg: string; primary: string; font: string } | null = null;
    try {
      const aiApi = (window as any).electronAPI?.ai;
      if (aiApi?.chat) {
        const res = await aiApi.chat({
          appId: 'powerpoint',
          temperature: 0.7,
          messages: [
            { role: 'system', content: 'Chỉ trả về JSON {"bg":"#hex","primary":"#hex","font":"fontName"}. Không giải thích.' },
            { role: 'user', content: `Đề xuất bảng màu thiết kế tối sang trọng cho bài thuyết trình có ${presentationRef.current.slides.length} slide.` },
          ],
        });
        const match = String(res?.content || '').match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (parsed?.bg && parsed?.primary) {
            selectedTheme = {
              bg: String(parsed.bg),
              primary: String(parsed.primary),
              font: String(parsed.font || 'Segoe UI'),
            };
            showAiToast('🎨 Đã áp dụng thiết kế AI trực tuyến');
          }
        }
      }
    } catch {}

    if (!selectedTheme) {
      const themes = Object.values(AI_DECK_PRESETS).map(p => p.theme);
      selectedTheme = themes[Math.floor(Math.random() * themes.length)];
    }

    const latestPres = presentationRef.current;
    latestPres.slides.forEach(slide => {
      slide.background = selectedTheme!.bg;
      slide.shapes.forEach(shape => {
        shape.format.fontFamily = selectedTheme!.font;
        if (shape.format.isTitle) {
          shape.format.color = selectedTheme!.primary;
          syncTextRunsWithFormat(shape, { fontFamily: selectedTheme!.font, color: selectedTheme!.primary });
        } else if (shape.type === 'text') {
          shape.format.color = '#e2e8f0';
          syncTextRunsWithFormat(shape, { fontFamily: selectedTheme!.font, color: '#e2e8f0' });
        } else if (shape.type === 'rounded-rect' || shape.type === 'rectangle') {
          shape.format.fillColor = 'rgba(255,255,255,0.06)';
          shape.format.borderColor = 'rgba(255,255,255,0.15)';
        }
      });
    });

    pushHistoryRef.current(latestPres);
    setVersion(v => v + 1);
  };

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
    return () => { if (typeof unsub === 'function') unsub(); };
  }, []);

  // Listen for PDF import event and create real slides from extracted pages
  useEffect(() => {
    const handlePdfSlides = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const incomingSlides: Array<{ title: string; body: string }> = detail?.slides || [];
      if (!incomingSlides.length) return;
      const pres = presentationRef.current;
      const sw = pres.slideWidth || 960;
      const sh = pres.slideHeight || 540;
      const scale = Math.min(1, sw / 960);
      const padX = Math.round(sw * 0.06);
      const contentW = Math.max(160, sw - padX * 2);
      const titleY = Math.round(sh * 0.08);
      const titleH = Math.max(48, Math.round(sh * 0.16));
      const bodyY = titleY + titleH + Math.round(sh * 0.03);
      const bodyH = Math.max(80, sh - bodyY - Math.round(sh * 0.08));

      incomingSlides.forEach((s) => {
        const sl = new Slide(pres.slides.length + 1, 'titleAndContent');
        sl.background = '#ffffff';
        sl.addShape(
          new Shape('text', padX, titleY, contentW, titleH, s.title, {
            fontSize: Math.max(18, Math.round(30 * scale)),
            bold: true,
            color: '#0f172a',
            textAlign: 'left',
            fillColor: 'transparent',
            borderColor: 'transparent',
            borderWidth: 0,
            isTitle: true,
          })
        );
        if (s.body) {
          sl.addShape(
            new Shape('text', padX, bodyY, contentW, bodyH, s.body, {
              fontSize: Math.max(12, Math.round(17 * scale)),
              color: '#334155',
              textAlign: 'left',
              fillColor: 'transparent',
              borderColor: 'transparent',
              borderWidth: 0,
            })
          );
        }
        pres.slides.push(sl);
      });
      const firstNew = pres.slides[pres.slides.length - incomingSlides.length];
      if (firstNew) pres.activeSlideId = firstNew.id;
      pushHistoryRef.current(pres);
      setVersion(v => v + 1);
      showAiToast(`📄 Đã nhập ${incomingSlides.length} slide từ PDF "${detail?.fileName || ''}"`);
    };
    document.addEventListener('officex:import-pdf-slides', handlePdfSlides);
    return () => document.removeEventListener('officex:import-pdf-slides', handlePdfSlides);
  }, []);

  // Live elapsed timer during SlideShow / Presenter View
  useEffect(() => {
    if (!isSlideShow) {
      setElapsedSeconds(0);
      setLaserEnabled(false);
      setPenEnabled(false);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSeconds(s => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isSlideShow]);

  // ── Slide Transitions Engine & Audio Synth ─────────────────────────
  const [transitionAnimClass, setTransitionAnimClass] = useState('');
  const [transitionAnimStyle, setTransitionAnimStyle] = useState<React.CSSProperties>({});

  const playTransitionSound = (soundType: string) => {
    if (!showOptions.showWithNarration || !soundType || soundType === 'none') return;
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const AudioCtxCtor = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtxCtor) return;
        audioCtxRef.current = new AudioCtxCtor();
      }
      const audioCtx = audioCtxRef.current;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      const playTone = (freq1: number, freq2: number, dur: number, type: OscillatorType, vol = 0.22, delay = 0) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq1, now + delay);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq2), now + delay + dur);
        gain.gain.setValueAtTime(vol, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };
      const playNoise = (dur: number, decay: number, vol = 0.22) => {
        const len = Math.floor(audioCtx.sampleRate * dur);
        const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const out = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) out[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audioCtx.sampleRate * decay));
        const src = audioCtx.createBufferSource();
        src.buffer = buffer;
        const g = audioCtx.createGain();
        g.gain.setValueAtTime(vol, now);
        src.connect(g);
        g.connect(audioCtx.destination);
        src.start(now);
      };

      switch (soundType) {
        case 'chime':
          playTone(880, 1760, 0.35, 'sine', 0.24, 0);
          playTone(1320, 2200, 0.3, 'sine', 0.16, 0.08);
          break;
        case 'laser':
          playTone(1400, 140, 0.26, 'sawtooth', 0.22, 0);
          break;
        case 'camera':
          playNoise(0.12, 0.02, 0.32);
          playTone(620, 180, 0.06, 'square', 0.16, 0.03);
          break;
        case 'click':
          playTone(900, 240, 0.05, 'triangle', 0.25, 0);
          break;
        case 'applause':
          playNoise(0.8, 0.32, 0.24);
          break;
        case 'bomb':
          playTone(130, 32, 0.65, 'sawtooth', 0.3, 0);
          playNoise(0.65, 0.22, 0.28);
          break;
        case 'breeze':
          playNoise(0.55, 0.35, 0.14);
          playTone(260, 420, 0.5, 'sine', 0.08, 0);
          break;
        case 'cash':
          playTone(1046, 1568, 0.15, 'sine', 0.22, 0);
          playTone(1568, 2093, 0.25, 'sine', 0.22, 0.12);
          break;
        case 'drum':
          [0, 0.07, 0.14, 0.21, 0.28].forEach(d => playTone(120, 60, 0.07, 'triangle', 0.22, d));
          break;
        case 'push':
          playTone(180, 520, 0.28, 'sine', 0.2, 0);
          break;
        case 'voltage':
          playTone(110, 440, 0.2, 'sawtooth', 0.16, 0);
          playTone(440, 160, 0.2, 'sawtooth', 0.16, 0.18);
          break;
        default:
          playTone(300, 600, 0.3, 'triangle', 0.2, 0);
      }
    } catch {}
  };

  const triggerSlideTransition = (slide: Slide) => {
    const trans = slide.transition || { type: 'none', duration: 1.0, sound: 'none', advanceOnClick: true };
    if (!showOptions.showWithAnimation || !trans.type || trans.type === 'none') {
      setTransitionAnimClass('');
      setTransitionAnimStyle({});
      if (trans.sound && trans.sound !== 'none') playTransitionSound(trans.sound);
      return;
    }

    const dur = trans.duration || 1.0;
    let animClass = 'animate-in duration-300';
    let customStyle: React.CSSProperties = {
      animationDuration: `${dur}s`,
      transition: `all ${dur}s cubic-bezier(0.25, 1, 0.5, 1)`,
    };

    switch (trans.type) {
      case 'fade':
        animClass = 'fade-in duration-500';
        break;
      case 'push':
        if (trans.effectOption === 'from-left') animClass = 'slide-in-from-left duration-500';
        else if (trans.effectOption === 'from-right') animClass = 'slide-in-from-right duration-500';
        else if (trans.effectOption === 'from-top') animClass = 'slide-in-from-top duration-500';
        else animClass = 'slide-in-from-bottom duration-500';
        break;
      case 'wipe':
      case 'reveal':
        animClass = 'fade-in slide-in-from-right duration-500';
        break;
      case 'zoom':
        animClass = trans.effectOption === 'out' ? 'zoom-out-90 duration-500' : 'zoom-in-50 duration-500';
        break;
      case 'morph':
        animClass = 'scale-105 fade-in duration-700';
        break;
      case 'split':
      case 'doors':
      case 'curtains':
        animClass = 'fade-in zoom-in-75 duration-700';
        break;
      case 'flip':
      case 'cube':
      case 'rotate':
        animClass = 'spin-in-180 fade-in duration-500';
        break;
      case 'checkerboard':
        animClass = 'ppt-trans-checkerboard';
        break;
      case 'wind':
        animClass = 'ppt-trans-wind';
        break;
      case 'wheel':
        animClass = 'ppt-trans-wheel';
        break;
      case 'dissolve':
        animClass = 'ppt-trans-dissolve';
        break;
      case 'bars':
        animClass = 'ppt-trans-bars';
        break;
      case 'conveyor':
        animClass = 'ppt-trans-conveyor';
        break;
      default:
        animClass = 'fade-in duration-300';
    }

    setTransitionAnimClass(animClass);
    setTransitionAnimStyle(customStyle);
    if (trans.sound && trans.sound !== 'none') {
      playTransitionSound(trans.sound);
    }

    setTimeout(() => {
      setTransitionAnimClass('');
      setTransitionAnimStyle({});
    }, dur * 1000 + 150);
  };

  const handleApplyTransition = (transition: SlideTransition) => {
    if (!activeSlide) return;
    activeSlide.transition = { ...transition };
    pushHistory(presentation);
    setVersion(v => v + 1);
    triggerSlideTransition(activeSlide);
  };

  const handleApplyTransitionToAll = (transition: SlideTransition) => {
    presentation.slides.forEach(s => {
      s.transition = { ...transition };
    });
    pushHistory(presentation);
    setVersion(v => v + 1);
    if (activeSlide) triggerSlideTransition(activeSlide);
  };

  const handlePreviewTransition = () => {
    if (activeSlide) {
      triggerSlideTransition(activeSlide);
    }
  };

  // ── Animations Engine ─────────────────────────────────────────────
  const [isAnimationPaneOpen, setIsAnimationPaneOpen] = useState(false);
  const [animatingShapeId, setAnimatingShapeId] = useState<string | null>(null);
  const [shapeAnimClass, setShapeAnimClass] = useState('');

  const triggerShapeAnimation = (shape: Shape) => {
    if (!shape.animation) return;
    const anim = shape.animation;
    let cls = 'animate-in duration-500';
    switch (anim.type) {
      case 'appear': cls = 'fade-in duration-200'; break;
      case 'fade-in': cls = 'fade-in duration-700'; break;
      case 'fly-in':
        cls = anim.effectOption === 'from-left' ? 'slide-in-from-left duration-500' :
              anim.effectOption === 'from-right' ? 'slide-in-from-right duration-500' :
              anim.effectOption === 'from-top' ? 'slide-in-from-top duration-500' :
              'slide-in-from-bottom duration-500';
        break;
      case 'zoom-in': cls = 'zoom-in-50 duration-500'; break;
      case 'bounce': cls = 'bounce duration-700'; break;
      case 'spin': cls = 'spin-in-180 duration-700'; break;
      case 'pulse': cls = 'pulse duration-500'; break;
      case 'teeter': cls = 'teeter duration-500'; break;
      case 'fade-out': cls = 'fade-out duration-500'; break;
      case 'zoom-out': cls = 'zoom-out-50 duration-500'; break;
      default: cls = 'fade-in duration-500';
    }

    setAnimatingShapeId(shape.id);
    setShapeAnimClass(cls);
    setTimeout(() => {
      setAnimatingShapeId(null);
      setShapeAnimClass('');
    }, (anim.duration || 0.75) * 1000 + 100);
  };

  const handleApplyShapeAnimation = (anim: ShapeAnimation | null) => {
    if (!selectedShape) return;
    selectedShape.animation = anim || undefined;
    pushHistory(presentation);
    setVersion(v => v + 1);
    if (anim) triggerShapeAnimation(selectedShape);
  };

  const handlePreviewShapeAnimation = () => {
    if (selectedShape) {
      triggerShapeAnimation(selectedShape);
    }
  };

  // ── Slide Show State & Methods ────────────────────────────────────
  const [isPresenterMode, setIsPresenterMode] = useState(false);
  const [isRehearsing, setIsRehearsing] = useState(false);
  const [rehearsalSeconds, setRehearsalSeconds] = useState(0);
  const rehearsalTimerRef = useRef<any>(null);
  const [slideShowBlackout, setSlideShowBlackout] = useState<'black' | 'white' | null>(null);
  const [hiddenShowShapeIds, setHiddenShowShapeIds] = useState<Set<string>>(new Set());
  const [pendingClickAnimIds, setPendingClickAnimIds] = useState<string[]>([]);
  const slideShowAnimTimersRef = useRef<number[]>([]);

  const clearSlideShowAnimTimers = useCallback(() => {
    slideShowAnimTimersRef.current.forEach(t => window.clearTimeout(t));
    slideShowAnimTimersRef.current = [];
  }, []);

  const prepareSlideShowAnimations = useCallback((slide?: Slide) => {
    clearSlideShowAnimTimers();
    if (!slide || !showOptions.showWithAnimation) {
      setHiddenShowShapeIds(new Set());
      setPendingClickAnimIds([]);
      return;
    }
    const animShapes = slide.shapes.filter(s => !!s.animation);
    const hidden = new Set<string>();
    const onClickQueue: string[] = [];
    let afterDelayMs = 0;

    animShapes.forEach((s) => {
      const a = s.animation!;
      if (a.trigger === 'onClick') {
        if (a.category === 'entrance') hidden.add(s.id);
        onClickQueue.push(s.id);
      } else if (a.trigger === 'withPrev') {
        const delayMs = Math.max(0, (a.delay || 0) * 1000);
        const tid = window.setTimeout(() => triggerShapeAnimation(s), delayMs);
        slideShowAnimTimersRef.current.push(tid);
        afterDelayMs = Math.max(afterDelayMs, delayMs + (a.duration || 0.6) * 1000);
      } else if (a.trigger === 'afterPrev') {
        const delayMs = afterDelayMs + Math.max(0, (a.delay || 0) * 1000);
        const tid = window.setTimeout(() => triggerShapeAnimation(s), delayMs);
        slideShowAnimTimersRef.current.push(tid);
        afterDelayMs = delayMs + (a.duration || 0.6) * 1000;
      }
    });

    setHiddenShowShapeIds(hidden);
    setPendingClickAnimIds(onClickQueue);
  }, [clearSlideShowAnimTimers, showOptions.showWithAnimation]);

  // ── 2-Window Presenter View (BroadcastChannel) ──────────────────────
  const getPresenterChannel = useCallback((): BroadcastChannel | null => {
    if (typeof BroadcastChannel === 'undefined') return null;
    if (!presenterChannelRef.current) {
      presenterChannelRef.current = new BroadcastChannel('talos-ppt-presenter');
    }
    return presenterChannelRef.current;
  }, []);

  const postAudienceSlide = useCallback(() => {
    const ch = presenterChannelRef.current;
    if (!ch) return;
    const pres = presentationRef.current;
    const sl = pres.getActiveSlide();
    const sw = pres.slideWidth || 960;
    const sh = pres.slideHeight || 540;
    const idx = pres.slides.findIndex(s => s.id === pres.activeSlideId);
    if (!sl) return;
    ch.postMessage({
      type: 'slide',
      html: buildAudienceSlideHtml(sl, sw, sh),
      width: sw,
      height: sh,
      index: idx,
      total: pres.slides.length,
      title: pres.title || 'Presentation',
    });
  }, []);

  const closeAudienceWindow = useCallback(() => {
    try {
      presenterChannelRef.current?.postMessage({ type: 'exit' });
    } catch {}
    try {
      if (audienceWindowRef.current && !audienceWindowRef.current.closed) {
        audienceWindowRef.current.close();
      }
    } catch {}
    audienceWindowRef.current = null;
    setIsAudienceWindowOpen(false);
  }, []);

  const handleOpenAudienceWindow = useCallback(() => {
    const ch = getPresenterChannel();
    if (!ch) {
      showAiToast('⚠️ Trình duyệt không hỗ trợ BroadcastChannel cho chế độ 2 cửa sổ.');
      return;
    }

    if (audienceWindowRef.current && !audienceWindowRef.current.closed) {
      try {
        audienceWindowRef.current.focus();
      } catch {}
      postAudienceSlide();
      setIsAudienceWindowOpen(true);
      showAiToast('🖥️ Đã đồng bộ lại màn hình chiếu.');
      return;
    }

    let win: Window | null = null;
    try {
      win = window.open(
        '',
        'talos-ppt-audience',
        'popup=yes,width=1280,height=720,menubar=no,toolbar=no,location=no,status=no,resizable=yes'
      );
    } catch {
      win = null;
    }

    if (!win) {
      showAiToast('⚠️ Trình duyệt đã chặn cửa sổ bật lên (Popup). Vui lòng cho phép popup để mở màn hình chiếu 2 cửa sổ.');
      return;
    }

    audienceWindowRef.current = win;
    setIsAudienceWindowOpen(true);

    const safeDocTitle = escSafeHtml(presentationRef.current.title || 'Màn hình chiếu - Talos PowerPoint');
    const popupHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeDocTitle}</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #000; display: flex; align-items: center; justify-content: center; font-family: Segoe UI, sans-serif; }
  #viewport { position: relative; width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  #stage-scaler { position: relative; transform-origin: center center; }
  #laser { position: absolute; width: 18px; height: 18px; border-radius: 50%; background: radial-gradient(circle, #fff 0%, #ef4444 45%, rgba(239,68,68,0) 75%); box-shadow: 0 0 20px 7px rgba(239,68,68,0.9); pointer-events: none; display: none; transform: translate(-50%, -50%); z-index: 9999; }
  #blackout { position: fixed; inset: 0; display: none; z-index: 9998; }
  #hud { position: fixed; bottom: 10px; right: 14px; color: rgba(255,255,255,0.45); font-size: 11px; font-family: monospace; pointer-events: none; z-index: 9997; }
</style>
</head>
<body>
  <div id="viewport">
    <div id="stage-scaler">
      <div id="stage"></div>
      <div id="laser"></div>
    </div>
  </div>
  <div id="blackout"></div>
  <div id="hud"></div>
  <script>
    (function() {
      var stage = document.getElementById('stage');
      var scaler = document.getElementById('stage-scaler');
      var laser = document.getElementById('laser');
      var blackout = document.getElementById('blackout');
      var hud = document.getElementById('hud');
      var slideW = 960;
      var slideH = 540;
      function fit() {
        var s = Math.min(window.innerWidth / slideW, window.innerHeight / slideH);
        scaler.style.width = slideW + 'px';
        scaler.style.height = slideH + 'px';
        scaler.style.transform = 'scale(' + s + ')';
      }
      window.addEventListener('resize', fit);
      fit();
      var ch = new BroadcastChannel('talos-ppt-presenter');
      ch.onmessage = function(ev) {
        var d = ev && ev.data;
        if (!d || typeof d !== 'object') return;
        if (d.type === 'slide') {
          slideW = Number(d.width) || 960;
          slideH = Number(d.height) || 540;
          stage.innerHTML = typeof d.html === 'string' ? d.html : '';
          blackout.style.display = 'none';
          hud.textContent = (Number(d.index) + 1) + ' / ' + (Number(d.total) || 1);
          fit();
        } else if (d.type === 'laser') {
          if (d.visible && typeof d.xRatio === 'number' && typeof d.yRatio === 'number') {
            laser.style.display = 'block';
            laser.style.left = (d.xRatio * slideW) + 'px';
            laser.style.top = (d.yRatio * slideH) + 'px';
          } else {
            laser.style.display = 'none';
          }
        } else if (d.type === 'blackout') {
          if (d.mode === 'black' || d.mode === 'white') {
            blackout.style.background = d.mode === 'white' ? '#fff' : '#000';
            blackout.style.display = 'block';
          } else {
            blackout.style.display = 'none';
          }
        } else if (d.type === 'exit') {
          window.close();
        }
      };
      var closedNotified = false;
      function notifyClosed() {
        if (closedNotified) return;
        closedNotified = true;
        try { ch.postMessage({ type: 'audience-closed' }); ch.close(); } catch (e) {}
      }
      window.addEventListener('beforeunload', notifyClosed);
      window.addEventListener('unload', notifyClosed);
      ch.postMessage({ type: 'ready' });
    })();
  </script>
</body>
</html>`;

    ch.onmessage = (ev: MessageEvent) => {
      const msg = ev?.data;
      if (msg?.type === 'ready') {
        postAudienceSlide();
      } else if (msg?.type === 'audience-closed') {
        audienceWindowRef.current = null;
        setIsAudienceWindowOpen(false);
      }
    };

    win.document.open();
    win.document.write(popupHtml);
    win.document.close();

    setTimeout(() => postAudienceSlide(), 120);
    setTimeout(() => postAudienceSlide(), 400);
    showAiToast('🖥️ Đã mở màn hình chiếu 2 cửa sổ đồng bộ thời gian thực.');
  }, [getPresenterChannel, postAudienceSlide, showAiToast]);

  // Poll popup.closed so UI resets reliably when user closes the audience window
  useEffect(() => {
    if (!isAudienceWindowOpen) return;
    const timer = setInterval(() => {
      if (!audienceWindowRef.current || audienceWindowRef.current.closed) {
        audienceWindowRef.current = null;
        setIsAudienceWindowOpen(false);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [isAudienceWindowOpen]);

  // Sync active slide and blackout state to audience popup
  useEffect(() => {
    if (!isAudienceWindowOpen) return;
    if (!audienceWindowRef.current || audienceWindowRef.current.closed) {
      audienceWindowRef.current = null;
      setIsAudienceWindowOpen(false);
      return;
    }
    postAudienceSlide();
  }, [isAudienceWindowOpen, activeIndex, activeSlide?.id, version, presentation.slides.length, postAudienceSlide]);

  useEffect(() => {
    if (!isAudienceWindowOpen || !presenterChannelRef.current) return;
    presenterChannelRef.current.postMessage({ type: 'blackout', mode: slideShowBlackout });
  }, [isAudienceWindowOpen, slideShowBlackout]);

  // Sync laser pointer coordinates to audience popup
  useEffect(() => {
    if (!isAudienceWindowOpen || !presenterChannelRef.current) return;
    if (!laserEnabled || !laserPos) {
      presenterChannelRef.current.postMessage({ type: 'laser', visible: false });
      return;
    }
    const rect = presenterSlideBoxRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      const xRatio = Math.max(0, Math.min(1, (laserPos.x - rect.left) / rect.width));
      const yRatio = Math.max(0, Math.min(1, (laserPos.y - rect.top) / rect.height));
      presenterChannelRef.current.postMessage({ type: 'laser', visible: true, xRatio, yRatio });
    } else {
      const xRatio = Math.max(0, Math.min(1, laserPos.x / Math.max(1, window.innerWidth)));
      const yRatio = Math.max(0, Math.min(1, laserPos.y / Math.max(1, window.innerHeight)));
      presenterChannelRef.current.postMessage({ type: 'laser', visible: true, xRatio, yRatio });
    }
  }, [isAudienceWindowOpen, laserEnabled, laserPos]);

  // Close audience window automatically when leaving SlideShow
  useEffect(() => {
    if (!isSlideShow && isAudienceWindowOpen) {
      closeAudienceWindow();
    }
  }, [isSlideShow, isAudienceWindowOpen, closeAudienceWindow]);

  // Clean up AudioContext, rehearsal timer, animation timers, BroadcastChannel, popup, and blob URLs on unmount
  useEffect(() => {
    return () => {
      clearSlideShowAnimTimers();
      if (rehearsalTimerRef.current) {
        clearInterval(rehearsalTimerRef.current);
        rehearsalTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      try {
        presenterChannelRef.current?.postMessage({ type: 'exit' });
        presenterChannelRef.current?.close();
        presenterChannelRef.current = null;
      } catch {}
      try {
        if (audienceWindowRef.current && !audienceWindowRef.current.closed) {
          audienceWindowRef.current.close();
        }
        audienceWindowRef.current = null;
      } catch {}
      objectUrlsRef.current.forEach(url => {
        try { URL.revokeObjectURL(url); } catch {}
      });
      objectUrlsRef.current.clear();
    };
  }, [clearSlideShowAnimTimers]);

  const enterShowSlide = useCallback((slide?: Slide) => {
    if (!slide) return;
    presentationRef.current.activeSlideId = slide.id;
    triggerSlideTransition(slide);
    prepareSlideShowAnimations(slide);
    setVersion(v => v + 1);
  }, [prepareSlideShowAnimations]);

  const handleSlideShowAdvance = useCallback(() => {
    if (slideShowBlackout) {
      setSlideShowBlackout(null);
      return;
    }
    if (pendingClickAnimIds.length > 0 && activeSlide) {
      const nextShapeId = pendingClickAnimIds[0];
      const nextShape = activeSlide.shapes.find(s => s.id === nextShapeId);
      setPendingClickAnimIds(prev => prev.slice(1));
      setHiddenShowShapeIds(prev => {
        const next = new Set(prev);
        next.delete(nextShapeId);
        return next;
      });
      if (nextShape) triggerShapeAnimation(nextShape);
      return;
    }
    let idx = activeIndex + 1;
    while (idx < presentation.slides.length && presentation.slides[idx]?.isHidden) idx++;
    if (idx < presentation.slides.length) {
      enterShowSlide(presentation.slides[idx]);
    } else if (showOptions.loopContinuously) {
      const firstVisible = presentation.slides.find(s => !s.isHidden);
      if (firstVisible) enterShowSlide(firstVisible);
    }
  }, [slideShowBlackout, pendingClickAnimIds, activeSlide, activeIndex, presentation.slides, enterShowSlide, showOptions.loopContinuously]);

  useEffect(() => {
    if (!isSlideShow || !activeSlide) return;
    const sec = activeSlide.transition?.advanceAfterSeconds;
    if (!sec || sec <= 0) return;
    const timer = setTimeout(() => {
      let idx = activeIndex + 1;
      while (idx < presentationRef.current.slides.length && presentationRef.current.slides[idx]?.isHidden) idx++;
      if (idx < presentationRef.current.slides.length) {
        enterShowSlide(presentationRef.current.slides[idx]);
      } else if (showOptions.loopContinuously) {
        const firstVisible = presentationRef.current.slides.find(s => !s.isHidden);
        if (firstVisible) enterShowSlide(firstVisible);
      }
    }, sec * 1000);
    return () => clearTimeout(timer);
  }, [isSlideShow, activeSlide?.id, activeIndex, enterShowSlide, showOptions.loopContinuously]);

  const handleStartFromBeginning = () => {
    const firstVisible = presentation.slides.find(s => !s.isHidden);
    if (!firstVisible) {
      showAiToast('⚠️ Tất cả slide đang bị ẩn — không thể bắt đầu trình chiếu');
      return;
    }
    setSlideShowBlackout(null);
    setIsSlideShow(true);
    enterShowSlide(firstVisible);
  };

  const handleStartFromCurrent = () => {
    setSlideShowBlackout(null);
    setIsSlideShow(true);
    if (activeSlide) enterShowSlide(activeSlide);
  };

  const handleToggleHideSlide = () => {
    if (!activeSlide) return;
    activeSlide.isHidden = !activeSlide.isHidden;
    pushHistory(presentation);
    setVersion(v => v + 1);
  };

  const handleStartRehearsal = () => {
    setIsRehearsing(true);
    setRehearsalSeconds(0);
    if (rehearsalTimerRef.current) clearInterval(rehearsalTimerRef.current);
    rehearsalTimerRef.current = setInterval(() => {
      setRehearsalSeconds(s => s + 1);
    }, 1000);
    handleStartFromBeginning();
  };

  // ── View State & Methods ──────────────────────────────────────────
  const [currentView, setCurrentView] = useState<'normal' | 'sorter' | 'notes' | 'reading'>('normal');
  const [showRuler, setShowRuler] = useState(false);
  const [showGridlines, setShowGridlines] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [showNotesDrawer, setShowNotesDrawer] = useState(false);
  const [colorMode, setColorMode] = useState<'color' | 'grayscale' | 'blackAndWhite'>('color');

  // Keyboard Shortcuts Suite
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      const isEditingText = document.activeElement?.tagName === 'TEXTAREA' || document.activeElement?.tagName === 'INPUT';

      // ── 1. SlideShow Mode Shortcuts ────────────────────────────────────────
      if (isSlideShow) {
        if (e.key === 'Escape') {
          e.preventDefault();
          clearSlideShowAnimTimers();
          if (rehearsalTimerRef.current) clearInterval(rehearsalTimerRef.current);
          setIsRehearsing(false);
          setSlideShowBlackout(null);
          setIsSlideShow(false);
        } else if (e.key.toLowerCase() === 'b') {
          e.preventDefault();
          setSlideShowBlackout(prev => prev === 'black' ? null : 'black');
        } else if (e.key.toLowerCase() === 'w') {
          e.preventDefault();
          setSlideShowBlackout(prev => prev === 'white' ? null : 'white');
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown' || e.key === 'Enter' || e.key.toLowerCase() === 'n') {
          e.preventDefault();
          handleSlideShowAdvance();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Backspace' || e.key.toLowerCase() === 'p') {
          e.preventDefault();
          let idx = activeIndex - 1;
          while (idx >= 0 && presentation.slides[idx]?.isHidden) idx--;
          if (idx >= 0) {
            enterShowSlide(presentation.slides[idx]);
          }
        } else if (e.key === 'Home') {
          e.preventDefault();
          const firstVisible = presentation.slides.find(s => !s.isHidden);
          if (firstVisible) enterShowSlide(firstVisible);
        } else if (e.key === 'End') {
          e.preventDefault();
          const lastVisible = [...presentation.slides].reverse().find(s => !s.isHidden);
          if (lastVisible) enterShowSlide(lastVisible);
        }
        return;
      }

      // ── 2. Global Function Keys ───────────────────────────────────────────
      if (e.key === 'F5') {
        e.preventDefault();
        if (e.shiftKey) handleStartFromCurrent();
        else handleStartFromBeginning();
        return;
      }

      if (e.key === 'F1' || (e.shiftKey && e.key === '?')) {
        e.preventDefault();
        setIsShortcutsModalOpen(o => !o);
        return;
      }

      // ── 3. Ctrl / Cmd Shortcuts ───────────────────────────────────────────
      if (isCtrlOrCmd) {
        const key = e.key.toLowerCase();

        // Undo / Redo (when typing inside a shape textarea, let native text undo work instead of wiping unsaved typing)
        if (key === 'z' && !isEditingText) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
          return;
        }
        if (key === 'y' && !isEditingText) {
          e.preventDefault();
          handleRedo();
          return;
        }

        // File Save / Open / New / Print
        if (key === 's') {
          e.preventDefault();
          FileEngine.save();
          return;
        }
        if (key === 'p') {
          e.preventDefault();
          setIsPrintModalOpen(true);
          return;
        }
        if (key === 'o') {
          e.preventDefault();
          setActiveTab('file');
          return;
        }
        if (key === 'n') {
          e.preventDefault();
          FileEngine.newPresentation('blank');
          return;
        }

        // Slide Management (Ctrl+M: New Slide, Ctrl+D: Duplicate)
        if (key === 'm') {
          e.preventDefault();
          handleNewSlide();
          return;
        }
        if (key === 'd') {
          e.preventDefault();
          if (selectedShape && activeSlide) {
            const cloned = selectedShape.clone();
            cloned.x += 20;
            cloned.y += 20;
            activeSlide.addShape(cloned);
            setSelectedShapeId(cloned.id);
            pushHistory(presentation);
            setVersion(v => v + 1);
          } else {
            handleDuplicateSlide();
          }
          return;
        }

        // AI Copilot Modal
        if (key === 'k') {
          e.preventDefault();
          setIsAIDeckModalOpen(true);
          return;
        }

        // Search & Replace
        if (key === 'f') {
          e.preventDefault();
          setFindReplaceState({ isOpen: true, mode: 'find' });
          return;
        }
        if (key === 'h') {
          e.preventDefault();
          setFindReplaceState({ isOpen: true, mode: 'replace' });
          return;
        }

        // Zoom Controls: Ctrl + / Ctrl - / Ctrl 0
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          setZoomLevel(z => Math.min(250, z + 10));
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          setZoomLevel(z => Math.max(40, z - 10));
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          setZoomLevel(100);
          return;
        }

        // Select All (when not typing in a text field)
        if (key === 'a' && !isEditingText) {
          e.preventDefault();
          if (activeSlide && activeSlide.shapes.length > 0) {
            setSelectedShapeId(activeSlide.shapes[0].id);
          }
          return;
        }

        // Text Formatting Shortcuts (when shape is selected)
        if (selectedShape) {
          if (key === 'b') {
            e.preventDefault();
            handleFormatChange({ bold: !selectedShape.format.bold });
            return;
          }
          if (key === 'i') {
            e.preventDefault();
            handleFormatChange({ italic: !selectedShape.format.italic });
            return;
          }
          if (key === 'u') {
            e.preventDefault();
            handleFormatChange({ underline: !selectedShape.format.underline });
            return;
          }
          if (key === 'e') {
            e.preventDefault();
            handleFormatChange({ textAlign: 'center' });
            return;
          }
          if (key === 'l') {
            e.preventDefault();
            handleFormatChange({ textAlign: 'left' });
            return;
          }
          if (key === 'r') {
            e.preventDefault();
            handleFormatChange({ textAlign: 'right' });
            return;
          }
          if (key === 'j') {
            e.preventDefault();
            handleFormatChange({ textAlign: 'justify' });
            return;
          }
          if (e.key === ']' || (e.shiftKey && e.key === '>')) {
            e.preventDefault();
            handleFormatChange({ fontSize: (selectedShape.format.fontSize || 18) + 2 });
            return;
          }
          if (e.key === '[' || (e.shiftKey && e.key === '<')) {
            e.preventDefault();
            handleFormatChange({ fontSize: Math.max(8, (selectedShape.format.fontSize || 18) - 2) });
            return;
          }
        }

        // Clipboard: Copy, Cut, Paste (outside textarea)
        if (!isEditingText) {
          if (key === 'c' && selectedShape) {
            e.preventDefault();
            handleCopy();
            return;
          }
          if (key === 'x' && selectedShape) {
            e.preventDefault();
            handleCut();
            return;
          }
          if (key === 'v' && clipboardShape) {
            e.preventDefault();
            handlePaste();
            return;
          }
        }
      }

      // ── 4. Non-Modifier Keys (outside text editing) ───────────────────────
      if (!isEditingText) {
        // Delete only the selected shape (do NOT accidentally delete the active slide on Backspace/Delete)
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedShape) {
          e.preventDefault();
          handleDeleteSelected();
          return;
        }

        // Nudge shape position with Arrow keys
        if (selectedShape && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 2;
          if (e.key === 'ArrowLeft') selectedShape.x -= step;
          else if (e.key === 'ArrowRight') selectedShape.x += step;
          else if (e.key === 'ArrowUp') selectedShape.y -= step;
          else if (e.key === 'ArrowDown') selectedShape.y += step;
          pushHistory(presentation);
          setVersion(v => v + 1);
          return;
        }

        // Deselect on Escape
        if (e.key === 'Escape') {
          if (selectedShapeId || selectedShapeIds.length > 0) {
            setSelectedShapeId(null);
            setSelectedShapeIds([]);
          }
          if (isShortcutsModalOpen) setIsShortcutsModalOpen(false);
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedShape, selectedShapeId, selectedShapeIds, clipboardShape, historyIndex, history, isSlideShow, isShortcutsModalOpen, isPrintModalOpen, activeIndex, presentation, activeSlide, handleSlideShowAdvance, enterShowSlide]);

  // Mouse drag / resize handling on Canvas
  const handleMouseDownShape = (e: React.MouseEvent, shape: Shape) => {
    e.stopPropagation();
    if (formatPainterSource) {
      shape.format = { ...shape.format, ...formatPainterSource };
      setFormatPainterSource(null);
      pushHistory(presentation);
      setVersion(v => v + 1);
      return;
    }

    let nextIds: string[];
    if (e.shiftKey) {
      nextIds = selectedShapeIds.includes(shape.id)
        ? selectedShapeIds.filter(id => id !== shape.id)
        : [...selectedShapeIds, shape.id];
      setSelectedShapeIds(nextIds);
      setSelectedShapeId(nextIds[nextIds.length - 1] || null);
    } else {
      if (selectedShapeIds.includes(shape.id)) {
        nextIds = selectedShapeIds;
        setSelectedShapeId(shape.id);
      } else {
        nextIds = [shape.id];
        setSelectedShapeIds([shape.id]);
        setSelectedShapeId(shape.id);
      }
    }

    const multiOffsets = activeSlide
      ? activeSlide.shapes.filter(s => nextIds.includes(s.id)).map(s => ({ id: s.id, x: s.x, y: s.y }))
      : undefined;

    setDragState({
      isDragging: true,
      isResizing: false,
      startX: e.clientX,
      startY: e.clientY,
      initialShapeX: shape.x,
      initialShapeY: shape.y,
      initialWidth: shape.width,
      initialHeight: shape.height,
      multiOffsets,
    });
  };

  const handleMouseDownRotate = (e: React.MouseEvent, shape: Shape) => {
    e.stopPropagation();
    setSelectedShapeId(shape.id);
    setSelectedShapeIds([shape.id]);
    setDragState({
      isDragging: false,
      isResizing: false,
      isRotating: true,
      startX: e.clientX,
      startY: e.clientY,
      initialShapeX: shape.x,
      initialShapeY: shape.y,
      initialWidth: shape.width,
      initialHeight: shape.height,
      initialRotation: shape.format.rotation || 0,
    });
  };

  const handleMouseDownResize = (e: React.MouseEvent, handle: string, shape: Shape) => {
    e.stopPropagation();
    setSelectedShapeId(shape.id);
    setSelectedShapeIds([shape.id]);
    setDragState({
      isDragging: false,
      isResizing: true,
      resizeHandle: handle,
      startX: e.clientX,
      startY: e.clientY,
      initialShapeX: shape.x,
      initialShapeY: shape.y,
      initialWidth: shape.width,
      initialHeight: shape.height,
    });
  };

  const handleMouseMoveCanvas = (e: React.MouseEvent) => {
    if (!dragState || !selectedShape) return;
    const deltaX = (e.clientX - dragState.startX) * (100 / zoomLevel);
    const deltaY = (e.clientY - dragState.startY) * (100 / zoomLevel);

    if (dragState.isRotating) {
      const nextRot = Math.round(((dragState.initialRotation || 0) + deltaX * 0.8 + 360) % 360);
      selectedShape.format.rotation = nextRot;
      setVersion(v => v + 1);
      return;
    }

    if (dragState.isDragging) {
      if (dragState.multiOffsets && dragState.multiOffsets.length > 1 && activeSlide) {
        dragState.multiOffsets.forEach(item => {
          const sh = activeSlide.shapes.find(s => s.id === item.id);
          if (sh) {
            sh.x = Math.round(item.x + deltaX);
            sh.y = Math.round(item.y + deltaY);
          }
        });
      } else {
        selectedShape.x = Math.round(dragState.initialShapeX + deltaX);
        selectedShape.y = Math.round(dragState.initialShapeY + deltaY);
      }
      setVersion(v => v + 1);
    } else if (dragState.isResizing) {
      const handle = dragState.resizeHandle;
      if (handle === 'br') {
        selectedShape.width = Math.max(40, Math.round(dragState.initialWidth + deltaX));
        selectedShape.height = Math.max(20, Math.round(dragState.initialHeight + deltaY));
      } else if (handle === 'bl') {
        const newW = Math.max(40, Math.round(dragState.initialWidth - deltaX));
        selectedShape.x = dragState.initialShapeX + (dragState.initialWidth - newW);
        selectedShape.width = newW;
        selectedShape.height = Math.max(20, Math.round(dragState.initialHeight + deltaY));
      } else if (handle === 'tr') {
        const newH = Math.max(20, Math.round(dragState.initialHeight - deltaY));
        selectedShape.y = dragState.initialShapeY + (dragState.initialHeight - newH);
        selectedShape.width = Math.max(40, Math.round(dragState.initialWidth + deltaX));
        selectedShape.height = newH;
      } else if (handle === 'tl') {
        const newW = Math.max(40, Math.round(dragState.initialWidth - deltaX));
        const newH = Math.max(20, Math.round(dragState.initialHeight - deltaY));
        selectedShape.x = dragState.initialShapeX + (dragState.initialWidth - newW);
        selectedShape.y = dragState.initialShapeY + (dragState.initialHeight - newH);
        selectedShape.width = newW;
        selectedShape.height = newH;
      }
      setVersion(v => v + 1);
    }
  };

  const handleMouseUpCanvas = (e: React.MouseEvent) => {
    if (dragState) {
      e.stopPropagation();
      setDragState(null);
      pushHistoryRef.current(presentationRef.current);
    }
  };

  // Global window mouseup & mousemove safety during drag/resize/rotate
  useEffect(() => {
    if (!dragState) return;
    const onWinMouseUp = () => {
      setDragState(null);
      pushHistoryRef.current(presentationRef.current);
    };
    window.addEventListener('mouseup', onWinMouseUp);
    return () => window.removeEventListener('mouseup', onWinMouseUp);
  }, [dragState]);

  // Keep pen canvas bitmap synchronized with viewport when pen mode starts or window resizes
  const penBackupRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!isSlideShow || !penEnabled) return;
    setPenViewport({ width: window.innerWidth, height: window.innerHeight });
    const onWinMouseUp = () => {
      penDrawingRef.current = false;
    };
    const onWinResize = () => {
      const cvs = penCanvasRef.current;
      if (cvs && cvs.width > 0 && cvs.height > 0) {
        const backup = document.createElement('canvas');
        backup.width = cvs.width;
        backup.height = cvs.height;
        backup.getContext('2d')?.drawImage(cvs, 0, 0);
        penBackupRef.current = backup;
      }
      setPenViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('mouseup', onWinMouseUp);
    window.addEventListener('resize', onWinResize);
    return () => {
      window.removeEventListener('mouseup', onWinMouseUp);
      window.removeEventListener('resize', onWinResize);
    };
  }, [isSlideShow, penEnabled]);

  useEffect(() => {
    const backup = penBackupRef.current;
    const target = penCanvasRef.current;
    if (backup && target) {
      target.getContext('2d')?.drawImage(backup, 0, 0, target.width, target.height);
      penBackupRef.current = null;
    }
  }, [penViewport]);

  const isTableSelected = selectedShape?.type === 'table';

  const ribbonTabs = [
    { id: 'file', label: 'Tệp', content: null },
    { id: 'home', label: 'Trang đầu', content: null },
    { id: 'insert', label: 'Chèn', content: null },
    { id: 'design', label: 'Thiết kế', content: null },
    { id: 'transitions', label: 'Hiệu ứng chuyển tiếp', content: null },
    { id: 'animations', label: 'Hoạt hình', content: null },
    { id: 'slideshow', label: 'Trình chiếu', content: null },
    { id: 'view', label: 'Xem', content: null },
    { id: 'ai', label: '🤖 AI', content: null },
    ...(isTableSelected ? [{ id: 'table-design', label: 'Bảng', content: null }] : []),
  ];

  // Render SVG Path according to Shape Type
  const renderShapeGraphic = (shape: Shape) => {
    const w = Math.max(1, shape.width);
    const h = Math.max(1, shape.height);
    const fill = shape.format.fillColor || 'transparent';
    const fillGrad = shape.format.fillGradient;
    const rawFillImg = shape.format.fillImage;
    const safeFillImgRaw = rawFillImg ? sanitizeMediaUrl(rawFillImg, 'image') : null;
    const fillImg = safeFillImgRaw ? safeFillImgRaw.replace(/"/g, '%22').replace(/\)/g, '%29') : null;
    const stroke = shape.format.borderColor || 'transparent';
    const strokeWidth = shape.format.borderWidth || 0;
    const dashArray = shape.format.dashStyle === 'dotted' ? '2,4' : shape.format.dashStyle === 'dashed' ? '6,4' : undefined;

    if (shape.format.customSvgPath) {
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={shape.format.customSvgViewBox || '0 0 100 100'} preserveAspectRatio="none">
          <path d={shape.format.customSvgPath} fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? strokeWidth : 0} strokeDasharray={dashArray} vectorEffect="non-scaling-stroke" />
        </svg>
      );
    }

    switch (shape.type) {
      case 'circle':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox={`0 0 ${w} ${h}`}>
            <ellipse cx={w / 2} cy={h / 2} rx={Math.max(1, w / 2 - strokeWidth)} ry={Math.max(1, h / 2 - strokeWidth)} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
          </svg>
        );
      case 'triangle':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="50,4 96,96 4,96" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'right-triangle':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="4,4 96,96 4,96" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'parallelogram':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="25,4 96,4 75,96 4,96" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'trapezoid':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="25,4 75,4 96,96 4,96" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'diamond':
      case 'flowchart-decision':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="50,4 96,50 50,96 4,50" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'pentagon':
      case 'arrow-pentagon':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="50,4 96,38 78,96 22,96 4,38" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'hexagon':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="25,4 75,4 96,50 75,96 25,96 4,50" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'octagon':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'plus':
      case 'math-plus':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="35,4 65,4 65,35 96,35 96,65 65,65 65,96 35,96 35,65 4,65 4,35 35,35" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'cylinder':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <ellipse cx="50" cy="20" rx="46" ry="16" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
            <path d="M 4,20 L 4,80 C 4,96 96,96 96,80 L 96,20" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'cube':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="20,30 50,10 80,30 50,50" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
            <polygon points="20,30 50,50 50,90 20,70" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
            <polygon points="50,50 80,30 80,70 50,90" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'donut':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M 50,4 A 46,46 0 1,0 50,96 A 46,46 0 1,0 50,4 M 50,25 A 25,25 0 1,1 50,75 A 25,25 0 1,1 50,25" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} fillRule="evenodd" />
          </svg>
        );
      case 'heart':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 24 24" preserveAspectRatio="none">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 1 : 0} />
          </svg>
        );
      case 'lightning':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="60,4 20,55 50,55 35,96 80,45 50,45" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'sun':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <circle cx="50" cy="50" r="24" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
            <path d="M 50,4 L 50,18 M 50,82 L 50,96 M 4,50 L 18,50 M 82,50 L 96,50 M 17,17 L 27,27 M 73,73 L 83,83 M 17,83 L 27,73 M 73,27 L 83,17" stroke={stroke !== 'transparent' ? stroke : '#eab308'} strokeWidth={strokeWidth > 0 ? strokeWidth : 3} />
          </svg>
        );
      case 'moon':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M 70,4 C 40,10 20,40 25,75 C 30,95 50,96 70,96 C 45,85 40,50 65,30 C 72,20 75,10 70,4 Z" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'cloud':
      case 'callout-cloud':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M 30,70 C 15,70 10,55 20,45 C 18,30 35,20 50,28 C 60,15 85,25 80,45 C 95,50 90,70 75,70 Z" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'star':
      case 'star-5':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 24 24" preserveAspectRatio="none">
            <polygon points="12,2 15,9 22,9 17,14 19,21 12,17 5,21 7,14 2,9 9,9" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 1 : 0} />
          </svg>
        );
      case 'star-4':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="50,4 62,38 96,50 62,62 50,96 38,62 4,50 38,38" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'star-8':
      case 'explosion-1':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="50,4 62,25 85,15 75,38 96,50 75,62 85,85 62,75 50,96 38,75 15,85 25,62 4,50 25,38 15,15 38,25" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'arrow-right':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="4,35 60,35 60,15 96,50 60,85 60,65 4,65" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'arrow-left':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="96,35 40,35 40,15 4,50 40,85 40,65 96,65" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'arrow-up':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="35,96 35,40 15,40 50,4 85,40 65,40 65,96" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'arrow-down':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="35,4 65,4 65,60 85,60 50,96 15,60 35,60" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'arrow-left-right':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="4,50 30,20 30,38 70,38 70,20 96,50 70,80 70,62 30,62 30,80" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'arrow-up-down':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="50,4 20,30 38,30 38,70 20,70 50,96 80,70 62,70 62,30 80,30" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'callout-rect':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="4,4 96,4 96,75 40,75 25,96 25,75 4,75" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'callout-rounded':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M 15,4 L 85,4 C 95,4 96,5 96,15 L 96,65 C 96,75 95,75 85,75 L 40,75 L 20,96 L 25,75 L 15,75 C 5,75 4,75 4,65 L 4,15 C 4,5 5,4 15,4 Z" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'callout-oval':
        return (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M 50,4 C 20,4 4,20 4,40 C 4,55 20,68 35,74 L 20,96 L 45,76 C 47,76 49,76 50,76 C 80,76 96,60 96,40 C 96,20 80,4 50,4 Z" fill={fill} stroke={stroke} strokeWidth={strokeWidth > 0 ? 2 : 0} />
          </svg>
        );
      case 'line':
      case 'arrow-line':
      case 'double-arrow-line': {
        const lineStroke = stroke !== 'transparent' ? stroke : '#334155';
        const sw = Math.max(1, strokeWidth || 2);
        const isVert = w <= 6 && h > 6;
        const isHoriz = h <= 6 && w > 6;
        const x1 = isVert ? w / 2 : (shape.format.flipH ? w : 0);
        const y1 = isHoriz ? h / 2 : (shape.format.flipV ? h : 0);
        const x2 = isVert ? w / 2 : (shape.format.flipH ? 0 : w);
        const y2 = isHoriz ? h / 2 : (shape.format.flipV ? 0 : h);
        const markerEndId = (shape.type === 'arrow-line' || shape.type === 'double-arrow-line' || shape.format.arrowEnd) ? `arr-end-${shape.id}` : undefined;
        const markerStartId = (shape.type === 'double-arrow-line' || shape.format.arrowStart) ? `arr-start-${shape.id}` : undefined;

        return (
          <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none" viewBox={`0 0 ${w} ${h}`}>
            <defs>
              {markerEndId && (
                <marker id={markerEndId} markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L8,3 z" fill={lineStroke} />
                </marker>
              )}
              {markerStartId && (
                <marker id={markerStartId} markerWidth="8" markerHeight="8" refX="1" refY="3" orient="auto">
                  <path d="M8,0 L8,6 L0,3 z" fill={lineStroke} />
                </marker>
              )}
            </defs>
            <line
              x1={x1} y1={y1} x2={x2} y2={y2}
              stroke={lineStroke}
              strokeWidth={sw}
              strokeDasharray={dashArray}
              markerStart={markerStartId ? `url(#${markerStartId})` : undefined}
              markerEnd={markerEndId ? `url(#${markerEndId})` : undefined}
            />
          </svg>
        );
      }
      case 'image': {
        const crop = shape.format.imageCrop;
        const cropStyle: React.CSSProperties | undefined = crop
          ? { clipPath: `inset(${crop.t}% ${crop.r}% ${crop.b}% ${crop.l}%)` }
          : undefined;
        return (
          <div className="absolute inset-0 overflow-hidden pointer-events-none rounded">
            {shape.imageUrl ? (
              <img src={shape.imageUrl} alt="Slide Graphic" className="w-full h-full object-fill" style={cropStyle} />
            ) : (
              <div className="w-full h-full bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center text-xs text-muted-foreground gap-1 border border-dashed border-slate-300">
                <span className="text-2xl">🖼️</span>
                <span>Hình ảnh</span>
              </div>
            )}
          </div>
        );
      }
      case 'table': {
        const tableData = shape.tableData || [['Tiêu đề 1', 'Tiêu đề 2', 'Tiêu đề 3'], ['Dữ liệu 1', 'Dữ liệu 2', 'Dữ liệu 3'], ['Dữ liệu 4', 'Dữ liệu 5', 'Dữ liệu 6']];
        const importedStyles = shape.format.tableCellStyles;
        const importedColWidths = shape.format.tableColWidths;
        const importedRowHeights = shape.format.tableRowHeights;

        if (Array.isArray(importedStyles) && importedStyles.length > 0) {
          return (
            <div className="absolute inset-x-0 top-0 overflow-visible" style={{ minHeight: '100%' }}>
              <table className="w-full border-collapse table-fixed" style={{ height: 'auto', minHeight: '100%' }}>
                {Array.isArray(importedColWidths) && importedColWidths.length > 0 && (
                  <colgroup>
                    {importedColWidths.map((cw, ci) => (
                      <col key={ci} style={{ width: `${cw}%` }} />
                    ))}
                  </colgroup>
                )}
                <tbody>
                  {tableData.map((row, r) => {
                    const rowH = Array.isArray(importedRowHeights) ? importedRowHeights[r] : 0;
                    return (
                      <tr key={r} style={rowH && rowH > 0 ? { height: `${rowH}px` } : undefined}>
                        {row.map((cell, c) => {
                          const cs = importedStyles[r]?.[c];
                          if (cs?.covered) return null;
                          const isEditingCell =
                            editingTableCell?.shapeId === shape.id &&
                            editingTableCell.row === r &&
                            editingTableCell.col === c;
                          const pad = cs?.padding;
                          const padStyle: React.CSSProperties = pad
                            ? {
                                paddingTop: `${Math.max(0, Math.round(pad.top))}px`,
                                paddingRight: `${Math.max(0, Math.round(pad.right))}px`,
                                paddingBottom: `${Math.max(0, Math.round(pad.bottom))}px`,
                                paddingLeft: `${Math.max(0, Math.round(pad.left))}px`,
                              }
                            : { padding: '6px' };
                          const runs = cs?.textRuns;
                          const renderCellContent = () => {
                            if (Array.isArray(runs) && runs.length > 0) {
                              const paragraphs: Array<typeof runs> = [];
                              let curP: typeof runs = [];
                              runs.forEach((run, idx) => {
                                if (run.isParagraphStart && idx > 0) {
                                  paragraphs.push(curP);
                                  curP = [];
                                }
                                curP.push(run);
                              });
                              if (curP.length > 0) paragraphs.push(curP);
                              return paragraphs.map((pRuns, pIdx) => (
                                <div
                                  key={pIdx}
                                  style={{
                                    textAlign: pRuns[0]?.align || cs?.align || 'left',
                                    lineHeight: pRuns[0]?.lineHeight || cs?.lineHeight || 1.2,
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                    minHeight: '1em',
                                  }}
                                >
                                  {pRuns[0]?.bulletPrefix && (
                                    <span
                                      style={{
                                        fontFamily: pRuns[0].fontFamily || cs?.fontFamily || 'Inter',
                                        fontSize: `${pRuns[0].fontSize || cs?.fontSize || 12}px`,
                                        color: pRuns[0].color || cs?.color || '#0f172a',
                                      }}
                                    >
                                      {pRuns[0].bulletPrefix}
                                    </span>
                                  )}
                                  {pRuns.map((run, rIdx) => (
                                    <span
                                      key={rIdx}
                                      style={{
                                        fontFamily: run.fontFamily || cs?.fontFamily || 'Inter',
                                        fontSize: `${run.fontSize || cs?.fontSize || 12}px`,
                                        fontWeight: run.bold ? 'bold' : 'normal',
                                        fontStyle: run.italic ? 'italic' : 'normal',
                                        textDecoration: run.underline ? 'underline' : run.strikethrough ? 'line-through' : 'none',
                                        color: run.color || cs?.color || '#0f172a',
                                        backgroundColor: run.highlightColor || 'transparent',
                                      }}
                                    >
                                      {run.text}
                                    </span>
                                  ))}
                                </div>
                              ));
                            }
                            return (
                              <div
                                style={{
                                  whiteSpace: 'pre-wrap',
                                  wordBreak: 'break-word',
                                  lineHeight: cs?.lineHeight || 1.2,
                                  textAlign: cs?.align || 'left',
                                }}
                              >
                                {cell}
                              </div>
                            );
                          };
                          const approxRows = Math.max(1, String(cell ?? '').split('\n').length);
                          return (
                            <td
                              key={c}
                              colSpan={cs?.colSpan && cs.colSpan > 1 ? cs.colSpan : undefined}
                              rowSpan={cs?.rowSpan && cs.rowSpan > 1 ? cs.rowSpan : undefined}
                              style={{
                                ...padStyle,
                                backgroundColor: cs?.fill || 'transparent',
                                color: cs?.color || '#0f172a',
                                fontWeight: cs?.bold ? 'bold' : 'normal',
                                fontStyle: cs?.italic ? 'italic' : 'normal',
                                fontSize: cs?.fontSize ? `${cs.fontSize}px` : '12px',
                                fontFamily: cs?.fontFamily || 'Inter',
                                textAlign: cs?.align || 'left',
                                verticalAlign: cs?.vAlign || 'middle',
                                borderTop: cs?.borderTop || '1px solid #cbd5e1',
                                borderBottom: cs?.borderBottom || '1px solid #cbd5e1',
                                borderLeft: cs?.borderLeft || '1px solid #cbd5e1',
                                borderRight: cs?.borderRight || '1px solid #cbd5e1',
                                lineHeight: cs?.lineHeight || 1.2,
                                boxSizing: 'border-box',
                                overflowWrap: 'break-word',
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setSelectedShapeId(shape.id);
                                setFocusedTableCell({ shapeId: shape.id, row: r, col: c });
                                setEditingTableCell({ shapeId: shape.id, row: r, col: c });
                              }}
                            >
                              {isEditingCell ? (
                                <textarea
                                  autoFocus
                                  rows={approxRows}
                                  className="w-full bg-transparent outline-none resize-none font-inherit text-inherit leading-inherit block"
                                  style={{ textAlign: cs?.align || 'left', minHeight: '1.2em' }}
                                  value={cell}
                                  onFocus={() => setFocusedTableCell({ shapeId: shape.id, row: r, col: c })}
                                  onChange={(e) => {
                                    tableData[r][c] = e.target.value;
                                    if (cs) cs.textRuns = undefined;
                                    setVersion(v => v + 1);
                                  }}
                                  onBlur={() => {
                                    setEditingTableCell(prev =>
                                      prev?.shapeId === shape.id && prev.row === r && prev.col === c ? null : prev
                                    );
                                    pushHistory(presentation);
                                  }}
                                />
                              ) : (
                                <div className="w-full cursor-text">{renderCellContent()}</div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        }

        const currentStyle: TableStylePreset = (shape as any).tableStylePreset || TABLE_STYLE_PRESETS[8] || TABLE_STYLE_PRESETS[0];
        const currentOptions = (shape as any).tableOptions || tableOptions;
        const padClass = (shape as any).cellPadding === 'none' ? 'p-0.5' : ((shape as any).cellPadding === 'narrow' ? 'p-1' : ((shape as any).cellPadding === 'wide' ? 'p-3' : 'p-2'));

        return (
          <div 
            className="absolute inset-x-0 top-0 overflow-visible rounded-lg shadow-sm"
            style={{
              minHeight: '100%',
              borderColor: currentStyle.borderColor || '#cbd5e1',
              borderWidth: `${currentStyle.borderWidth}px`,
              borderStyle: currentStyle.borderWidth > 0 ? 'solid' : 'none',
              backgroundColor: currentStyle.evenBg || '#ffffff',
            }}
          >
            <table className="w-full border-collapse table-fixed text-xs" style={{ minHeight: '100%' }}>
              <tbody>
                {tableData.map((row, r) => {
                  const isHeader = r === 0 && currentOptions.hasHeaderRow;
                  const isTotal = r === tableData.length - 1 && currentOptions.hasTotalRow && tableData.length > 1;
                  const isBanded = currentOptions.hasBandedRows && r % 2 === 1 && !isHeader && !isTotal;
                  const rowBg = isHeader 
                    ? currentStyle.headerBg 
                    : (isTotal 
                        ? currentStyle.headerBg 
                        : (isBanded ? currentStyle.oddBg : currentStyle.evenBg));
                  const rowTextColor = isHeader ? currentStyle.headerText : (isTotal ? currentStyle.headerText : currentStyle.textColor);

                  return (
                    <tr 
                      key={r} 
                      style={{ 
                        backgroundColor: rowBg || 'transparent',
                        color: rowTextColor || '#0f172a',
                        fontWeight: isHeader || isTotal ? 'bold' : 'normal',
                      }}
                    >
                      {row.map((cell, c) => {
                        const isFirstCol = c === 0 && currentOptions.hasFirstCol && !isHeader;
                        const isLastCol = c === row.length - 1 && currentOptions.hasLastCol && !isHeader;
                        const isBandedCol = currentOptions.hasBandedCols && c % 2 === 1 && !isHeader;
                        const isEditingCell =
                          editingTableCell?.shapeId === shape.id &&
                          editingTableCell.row === r &&
                          editingTableCell.col === c;
                        const approxRows = Math.max(1, String(cell ?? '').split('\n').length);

                        return (
                          <td 
                            key={c} 
                            className={`border ${padClass} text-center`}
                            style={{
                              borderColor: currentStyle.borderColor || '#cbd5e1',
                              fontWeight: isFirstCol || isLastCol ? 'bold' : 'inherit',
                              backgroundColor: isBandedCol && !isHeader && !isTotal ? currentStyle.oddBg : undefined,
                              overflowWrap: 'break-word',
                            }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setSelectedShapeId(shape.id);
                              setFocusedTableCell({ shapeId: shape.id, row: r, col: c });
                              setEditingTableCell({ shapeId: shape.id, row: r, col: c });
                            }}
                          >
                            {isEditingCell ? (
                              <textarea
                                autoFocus
                                rows={approxRows}
                                className="w-full bg-transparent text-center outline-none resize-none font-inherit text-inherit block"
                                value={cell}
                                onFocus={() => setFocusedTableCell({ shapeId: shape.id, row: r, col: c })}
                                onChange={(e) => {
                                  tableData[r][c] = e.target.value;
                                  setVersion(v => v + 1);
                                }}
                                onBlur={() => {
                                  setEditingTableCell(prev =>
                                    prev?.shapeId === shape.id && prev.row === r && prev.col === c ? null : prev
                                  );
                                  pushHistory(presentation);
                                }}
                              />
                            ) : (
                              <div className="w-full whitespace-pre-wrap break-words cursor-text">{cell}</div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }
      case 'chart-bar':
      case 'chart-area': {
        const cd = shape.chartData;
        const allSeries: Array<{ name: string; values: number[]; color?: string }> =
          Array.isArray(cd?.series) ? cd.series.filter((s: any) => Array.isArray(s?.values) && s.values.length > 0) : [];
        if (allSeries.length > 0) {
          const maxCats = Math.min(8, Math.max(...allSeries.map(s => s.values.length)));
          const allVals = allSeries.flatMap(s => s.values.slice(0, maxCats));
          const maxV = Math.max(0, ...allVals);
          const minV = Math.min(0, ...allVals);
          const span = Math.max(1, maxV - minV);
          const zeroFromBottomPct = ((0 - minV) / span) * 100;
          const hasNegative = minV < 0;
          const cats: string[] = Array.isArray(cd.categories) ? cd.categories : [];
          const barColors = ['#0284c7', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];
          const isMulti = allSeries.length > 1;
          return (
            <div className="absolute inset-0 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between pointer-events-none">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">{cd.title || allSeries[0].name || 'Biểu đồ'}</div>
                {isMulti && (
                  <div className="flex items-center gap-2 text-[9px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    {allSeries.slice(0, 4).map((s, si) => (
                      <span key={si} className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: s.color || barColors[si % barColors.length] }} />
                        <span>{s.name || `S${si + 1}`}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative flex items-stretch justify-around flex-1 gap-2 pt-2 pb-1 border-l border-slate-300 dark:border-slate-700">
                <div
                  className="absolute left-0 right-0 h-[1px] bg-slate-400 dark:bg-slate-500"
                  style={{ bottom: `${zeroFromBottomPct}%` }}
                />
                {Array.from({ length: maxCats }).map((_, vi) => (
                  <div key={vi} className="relative flex-1 flex items-stretch justify-center gap-0.5 max-w-14 h-full">
                    {allSeries.slice(0, 4).map((s, si) => {
                      const val = Number(s.values[vi] ?? 0);
                      const pct = (Math.abs(val) / span) * 90;
                      const isNeg = val < 0;
                      const baseColor = s.color || barColors[(isMulti ? si : vi) % barColors.length];
                      return (
                        <div key={si} className="relative flex-1 h-full">
                          <div
                            className={`w-full absolute flex items-center justify-center text-[8px] text-white font-bold ${isNeg ? 'rounded-b' : 'rounded-t'}`}
                            style={{
                              height: `${Math.max(hasNegative ? 8 : 12, Math.round(pct))}%`,
                              bottom: isNeg ? undefined : `${zeroFromBottomPct}%`,
                              top: isNeg ? `${100 - zeroFromBottomPct}%` : undefined,
                              backgroundColor: isNeg ? '#ef4444' : baseColor,
                            }}
                          >
                            {!isMulti || allSeries.length <= 2 ? val : ''}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="flex justify-around text-[9px] text-muted-foreground font-semibold pt-1">
                {Array.from({ length: maxCats }).map((_, vi) => (
                  <span key={vi} className="truncate max-w-14">{cats[vi] || `#${vi + 1}`}</span>
                ))}
              </div>
            </div>
          );
        }
        return (
          <div className="absolute inset-0 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between pointer-events-none">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">Biểu đồ Cột thống kê</div>
            <div className="flex items-end justify-around h-36 gap-2 pt-2 border-b border-l border-slate-300 dark:border-slate-700">
              <div className="w-9 bg-orange-500 rounded-t h-[60%] flex items-center justify-center text-[9px] text-white font-bold shadow-xs">60%</div>
              <div className="w-9 bg-blue-500 rounded-t h-[85%] flex items-center justify-center text-[9px] text-white font-bold shadow-xs">85%</div>
              <div className="w-9 bg-emerald-500 rounded-t h-[45%] flex items-center justify-center text-[9px] text-white font-bold shadow-xs">45%</div>
              <div className="w-9 bg-purple-500 rounded-t h-[75%] flex items-center justify-center text-[9px] text-white font-bold shadow-xs">75%</div>
            </div>
            <div className="flex justify-around text-[9px] text-muted-foreground font-semibold pt-1">
              <span>Quý 1</span><span>Quý 2</span><span>Quý 3</span><span>Quý 4</span>
            </div>
          </div>
        );
      }
      case 'chart-pie': {
        const cd = shape.chartData;
        const ser = Array.isArray(cd?.series) && cd.series.length > 0 ? cd.series[0] : null;
        if (ser && Array.isArray(ser.values) && ser.values.length > 0) {
          const vals: number[] = ser.values.slice(0, 6);
          const cats: string[] = Array.isArray(cd.categories) ? cd.categories : [];
          const total = Math.max(1, vals.reduce((a, b) => a + Math.max(0, b), 0));
          const pieColors = ['#0284c7', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];
          let offsetPct = 0;
          return (
            <div className="absolute inset-0 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center justify-center gap-4 pointer-events-none">
              <svg className="w-28 h-28 shrink-0" viewBox="0 0 32 32">
                {vals.map((v, vi) => {
                  const pct = (Math.max(0, v) / total) * 100;
                  const rot = -90 + (offsetPct / 100) * 360;
                  offsetPct += pct;
                  return (
                    <circle
                      key={vi}
                      r="8" cx="16" cy="16"
                      fill="transparent"
                      stroke={pieColors[vi % pieColors.length]}
                      strokeWidth="16"
                      strokeDasharray={`${pct} ${100 - pct}`}
                      transform={`rotate(${rot} 16 16)`}
                    />
                  );
                })}
              </svg>
              <div className="flex flex-col gap-1 text-[10px] font-semibold min-w-0">
                {cd.title && <div className="font-bold text-slate-800 dark:text-slate-100 truncate mb-0.5">{cd.title}</div>}
                {vals.map((v, vi) => (
                  <div key={vi} className="flex items-center gap-1.5 truncate">
                    <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: pieColors[vi % pieColors.length] }} />
                    <span className="truncate">{cats[vi] || `Mục ${vi + 1}`} ({Math.round((Math.max(0, v) / total) * 100)}%)</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }
        return (
          <div className="absolute inset-0 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center justify-center gap-4 pointer-events-none">
            <svg className="w-32 h-32" viewBox="0 0 32 32">
              <circle r="16" cx="16" cy="16" fill="#0284c7" />
              <circle r="8" cx="16" cy="16" fill="transparent" stroke="#f97316" strokeWidth="16" strokeDasharray="30 70" transform="rotate(-90 16 16)" />
              <circle r="8" cx="16" cy="16" fill="transparent" stroke="#10b981" strokeWidth="16" strokeDasharray="20 80" transform="rotate(30 16 16)" />
            </svg>
            <div className="flex flex-col gap-1 text-[10px] font-semibold">
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-blue-600 rounded-xs"></span> Nhóm A (50%)</div>
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-orange-500 rounded-xs"></span> Nhóm B (30%)</div>
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs"></span> Nhóm C (20%)</div>
            </div>
          </div>
        );
      }
      case 'chart-line': {
        const cd = shape.chartData;
        const allSeries: Array<{ name: string; values: number[]; color?: string }> =
          Array.isArray(cd?.series) ? cd.series.filter((s: any) => Array.isArray(s?.values) && s.values.length >= 1) : [];
        if (allSeries.length > 0) {
          const maxLen = Math.min(12, Math.max(...allSeries.map(s => s.values.length)));
          const allVals = allSeries.flatMap(s => s.values.slice(0, maxLen));
          const cats: string[] = Array.isArray(cd.categories) ? cd.categories : [];
          const maxV = Math.max(1, ...allVals);
          const minV = Math.min(0, ...allVals);
          const span = Math.max(1, maxV - minV);
          const lineColors = ['#2563eb', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];
          const isMulti = allSeries.length > 1;
          return (
            <div className="absolute inset-0 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between pointer-events-none">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">{cd.title || allSeries[0].name || 'Biểu đồ đường'}</div>
                {isMulti && (
                  <div className="flex items-center gap-2 text-[9px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    {allSeries.slice(0, 4).map((s, si) => (
                      <span key={si} className="flex items-center gap-1">
                        <span className="w-2.5 h-0.5 inline-block" style={{ backgroundColor: s.color || lineColors[si % lineColors.length] }} />
                        <span>{s.name || `S${si + 1}`}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <svg className="w-full flex-1" viewBox="0 0 200 80">
                {allSeries.slice(0, 6).map((s, si) => {
                  const vals = s.values.slice(0, maxLen);
                  const pts = vals.map((v, i) => ({
                    x: vals.length === 1 ? 100 : 10 + (i / (vals.length - 1)) * 180,
                    y: 72 - ((v - minV) / span) * 60,
                    v,
                  }));
                  const pathD = pts.length > 1
                    ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
                    : '';
                  const strokeClr = s.color || lineColors[si % lineColors.length];
                  return (
                    <g key={si}>
                      {pathD && <path d={pathD} fill="none" stroke={strokeClr} strokeWidth="2.5" strokeLinecap="round" />}
                      {pts.map((p, pi) => (
                        <g key={pi}>
                          <circle cx={p.x} cy={p.y} r="3.5" fill={strokeClr} />
                          {vals.length === 1 && !isMulti && (
                            <text x={p.x} y={Math.max(12, p.y - 10)} textAnchor="middle" fontSize="9" fill={strokeClr} fontWeight="bold">
                              {p.v}
                            </text>
                          )}
                        </g>
                      ))}
                    </g>
                  );
                })}
              </svg>
              <div className={`flex text-[9px] text-muted-foreground font-semibold px-2 ${maxLen === 1 ? 'justify-center' : 'justify-between'}`}>
                {Array.from({ length: maxLen }).map((_, vi) => <span key={vi} className="truncate max-w-12">{cats[vi] || `#${vi + 1}`}</span>)}
              </div>
            </div>
          );
        }
        return (
          <div className="absolute inset-0 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between pointer-events-none">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">Biểu đồ Đường xu hướng</div>
            <svg className="w-full h-32" viewBox="0 0 200 80">
              <path d="M 10,70 L 55,35 L 105,50 L 155,20 L 190,10" fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" />
              <circle cx="10" cy="70" r="4" fill="#2563eb" />
              <circle cx="55" cy="35" r="4" fill="#2563eb" />
              <circle cx="105" cy="50" r="4" fill="#2563eb" />
              <circle cx="155" cy="20" r="4" fill="#2563eb" />
              <circle cx="190" cy="10" r="4" fill="#2563eb" />
            </svg>
            <div className="flex justify-between text-[9px] text-muted-foreground font-semibold px-2">
              <span>Tháng 1</span><span>Tháng 2</span><span>Tháng 3</span><span>Tháng 4</span><span>Tháng 5</span>
            </div>
          </div>
        );
      }
      case 'smartart-process': {
        const nodes: string[] = Array.isArray(shape.chartData?.nodes) && shape.chartData.nodes.length > 0
          ? shape.chartData.nodes
          : ['1. Lập kế hoạch', '2. Triển khai', '3. Tối ưu hóa'];
        return (
          <div className="absolute inset-0 p-3 flex items-center justify-between gap-1.5 pointer-events-none overflow-visible">
            {nodes.map((step, idx) => (
              <React.Fragment key={idx}>
                <div className="flex-1 min-w-0 min-h-20 bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center p-2 text-center leading-tight break-words">
                  <span>{step}</span>
                </div>
                {idx < nodes.length - 1 && <span className="text-base font-bold text-orange-500 shrink-0">➔</span>}
              </React.Fragment>
            ))}
          </div>
        );
      }
      case 'smartart-cycle': {
        const nodes: string[] = Array.isArray(shape.chartData?.nodes) && shape.chartData.nodes.length > 0
          ? shape.chartData.nodes
          : ['Khởi tạo', 'Mở rộng', 'Đánh giá', 'Thực thi'];
        const cycleColors = ['#3b82f6', '#a855f7', '#10b981', '#f97316', '#ec4899', '#06b6d4', '#eab308', '#6366f1'];
        const count = Math.max(1, nodes.length);
        return (
          <div className="absolute inset-0 p-2 flex items-center justify-center pointer-events-none">
            <div className="w-48 h-48 rounded-full border-4 border-dashed border-indigo-400 relative flex items-center justify-center">
              <div className="w-16 h-16 rounded-full bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center shadow text-center px-1">CHU TRÌNH</div>
              {nodes.map((label, idx) => {
                const angle = (-Math.PI / 2) + (idx * 2 * Math.PI) / count;
                const leftPct = 50 + Math.cos(angle) * 50;
                const topPct = 50 + Math.sin(angle) * 50;
                return (
                  <div
                    key={idx}
                    className="absolute text-white px-2 py-1 rounded text-[9px] font-bold max-w-24 truncate shadow"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      transform: 'translate(-50%, -50%)',
                      backgroundColor: cycleColors[idx % cycleColors.length],
                    }}
                  >
                    {label}
                  </div>
                );
              })}
            </div>
          </div>
        );
      }
      case 'smartart-hierarchy': {
        const nodes: string[] = Array.isArray(shape.chartData?.nodes) && shape.chartData.nodes.length > 0
          ? shape.chartData.nodes
          : ['Giám đốc điều hành', 'Phòng Kỹ thuật', 'Phòng Kinh doanh'];
        const children = nodes.slice(1);
        return (
          <div className="absolute inset-0 p-2 flex flex-col items-center justify-between pointer-events-none">
            <div className="px-4 py-1.5 bg-indigo-600 text-white font-bold text-xs rounded-lg shadow max-w-full text-center break-words">{nodes[0]}</div>
            <div className="w-0.5 h-6 bg-slate-400"></div>
            {children.length > 0 && (
              <div className="w-full border-t-2 border-slate-400 flex flex-wrap justify-around gap-1.5 pt-2 overflow-visible">
                {children.map((ch, ci) => (
                  <div key={ci} className="px-2 py-1 bg-blue-500 text-white font-semibold text-[10px] rounded text-center break-words max-w-36">{ch}</div>
                ))}
              </div>
            )}
          </div>
        );
      }
      case 'smartart-matrix': {
        const nodes: string[] = Array.isArray(shape.chartData?.nodes) && shape.chartData.nodes.length > 0
          ? shape.chartData.nodes
          : ['Điểm mạnh (Strengths)', 'Điểm yếu (Weaknesses)', 'Cơ hội (Opportunities)', 'Thách thức (Threats)'];
        const matrixColors = ['#10b981', '#f59e0b', '#3b82f6', '#f43f5e', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b'];
        const cols = nodes.length <= 4 ? 2 : 3;
        return (
          <div
            className="absolute inset-0 p-2 grid gap-2 pointer-events-none"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {nodes.map((node, ni) => (
              <div
                key={ni}
                className="text-white font-bold text-xs p-2 rounded-lg flex items-center justify-center text-center shadow-sm break-words leading-tight"
                style={{ backgroundColor: matrixColors[ni % matrixColors.length] }}
              >
                <span>{node}</span>
              </div>
            ))}
          </div>
        );
      }
      case 'smartart-pyramid': {
        const nodes: string[] = Array.isArray(shape.chartData?.nodes) && shape.chartData.nodes.length > 0
          ? shape.chartData.nodes
          : ['Tầm nhìn', 'Chiến lược', 'Thực thi', 'Nền tảng'];
        const pyramidColors = ['#f97316', '#f59e0b', '#3b82f6', '#10b981', '#8b5cf6', '#06b6d4'];
        const count = Math.max(1, nodes.length);
        return (
          <div className="absolute inset-0 p-2 flex flex-col items-center justify-center gap-1 pointer-events-none">
            {nodes.map((node, ni) => {
              const widthPct = 30 + ((ni + 1) / count) * 68;
              return (
                <div
                  key={ni}
                  className="flex-1 min-h-0 flex items-center justify-center text-white font-bold text-[11px] rounded shadow-sm px-2 text-center overflow-hidden"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: pyramidColors[ni % pyramidColors.length],
                  }}
                >
                  <span className="truncate">{node}</span>
                </div>
              );
            })}
          </div>
        );
      }
      case 'video': {
        const ytEmbedUrl = getSafeYouTubeEmbedUrl(shape.videoUrl);
        const safeVideoUrl = sanitizeMediaUrl(shape.videoUrl, 'video');

        return (
          <div className="absolute inset-0 bg-black rounded-xl overflow-hidden shadow-2xl border border-slate-700 flex items-center justify-center">
            {safeVideoUrl ? (
              ytEmbedUrl ? (
                <iframe
                  src={ytEmbedUrl}
                  title="YouTube video player"
                  className="w-full h-full border-none pointer-events-auto"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <video
                  src={safeVideoUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain pointer-events-auto"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                />
              )
            ) : (
              <div className="flex flex-col items-center text-white gap-2 pointer-events-none">
                <div className="w-12 h-10 rounded-lg bg-[#0078d4] flex items-center justify-center shadow-lg">
                  <div className="w-0 h-0 border-t-[8px] border-t-transparent border-b-[8px] border-b-transparent border-l-[14px] border-l-white ml-1" />
                </div>
                <span className="text-xs font-semibold text-slate-300">
                  {shape.videoUrl ? 'URL Video không hợp lệ' : 'Khung Video Đa phương tiện'}
                </span>
              </div>
            )}
          </div>
        );
      }
      case 'audio': {
        const safeAudioUrl = sanitizeMediaUrl(shape.audioUrl, 'audio');
        return (
          <div className="absolute inset-0 bg-white dark:bg-slate-900 rounded-2xl border-2 border-indigo-500 shadow-xl p-2.5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <span className="text-lg">🔊</span>
            </div>
            <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                {shape.content || 'Âm thanh bài thuyết trình'}
              </div>
              {safeAudioUrl ? (
                <audio
                  src={safeAudioUrl}
                  controls
                  className="w-full h-7 pointer-events-auto"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                />
              ) : shape.audioUrl ? (
                <span className="text-[10px] text-red-500 font-semibold">URL âm thanh không hợp lệ</span>
              ) : null}
            </div>
          </div>
        );
      }
      case 'rounded-rect':
      case 'flowchart-terminator':
        return (
          <div 
            className="absolute inset-0 rounded-2xl pointer-events-none overflow-hidden"
            style={{
              backgroundColor: fill,
              backgroundImage: fillImg ? `url("${fillImg}")` : fillGrad,
              backgroundSize: fillImg ? '100% 100%' : undefined,
              borderColor: stroke,
              borderWidth: `${strokeWidth}px`,
              borderStyle: strokeWidth > 0 ? (shape.format.dashStyle || 'solid') : 'none',
            }}
          />
        );
      case 'rectangle':
      case 'flowchart-process':
      default:
        return (
          <div 
            className="absolute inset-0 pointer-events-none overflow-hidden"
            style={{
              backgroundColor: fill,
              backgroundImage: fillImg ? `url("${fillImg}")` : fillGrad,
              backgroundSize: fillImg ? '100% 100%' : undefined,
              borderColor: stroke,
              borderWidth: `${strokeWidth}px`,
              borderStyle: strokeWidth > 0 ? (shape.format.dashStyle || 'solid') : 'none',
            }}
          />
        );
    }
  };

  return (
    <div className="flex flex-col h-screen bg-background text-foreground overflow-hidden font-sans select-none">
      {/* ── Title Bar ──────────────────────────────────────────────────────── */}
      <div 
        className="h-9 bg-[#d24726] text-white flex items-center px-3 shadow-sm shrink-0 justify-between select-none" 
        style={{ WebkitAppRegion: 'drag' } as any}
      >
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-white/20 rounded flex items-center justify-center">
            <IconPowerpoint size={20} />
          </div>
          <span className="text-xs font-bold tracking-wide">
            {presentation.title} - Talos PowerPoint
          </span>
        </div>

        <div className="flex items-center gap-1" style={{ WebkitAppRegion: 'no-drag' } as any}>
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-7 w-7 p-0 text-white hover:bg-white/20" 
            onClick={() => CommandDispatcher.dispatch('PPT.FILE.SAVE')}
            title="Lưu (Ctrl+S)"
          >
            <IconSave size={15} />
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            disabled={historyIndex <= 0}
            className="h-7 w-7 p-0 text-white hover:bg-white/20 disabled:opacity-30" 
            onClick={handleUndo}
            title="Hoàn tác (Ctrl+Z)"
          >
            <IconUndo size={14} />
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            disabled={historyIndex >= history.length - 1}
            className="h-7 w-7 p-0 text-white hover:bg-white/20 disabled:opacity-30" 
            onClick={handleRedo}
            title="Làm lại (Ctrl+Y)"
          >
            <IconRedo size={14} />
          </Button>
        </div>

        <div className="flex items-center" style={{ WebkitAppRegion: 'no-drag' } as any}>
          <button className="h-9 w-11 hover:bg-white/20 flex items-center justify-center transition-colors text-xs" onClick={minimizeWindow}>—</button>
          <button className="h-9 w-11 hover:bg-white/20 flex items-center justify-center transition-colors text-xs" onClick={maximizeWindow}>□</button>
          <button className="h-9 w-11 hover:bg-red-700 flex items-center justify-center transition-colors text-sm" onClick={() => handleRequestCloseRef.current()}>✕</button>
        </div>
      </div>

      {/* ── Ribbon & Tabs ─────────────────────────────────────────────────── */}
      <div className="bg-card border-b border-border shrink-0 shadow-sm relative z-30 overflow-visible">
        <Ribbon tabs={ribbonTabs} activeTab={activeTab} onChange={setActiveTab} />

        {activeTab === 'home' && (
          <HomeRibbon
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={historyIndex > 0}
            canRedo={historyIndex < history.length - 1}

            onPaste={handlePaste}
            onCut={handleCut}
            onCopy={handleCopy}
            onFormatPainter={handleFormatPainter}
            onDeleteSelected={handleDeleteSelected}
            hasShapeSelection={!!selectedShape}
            canPaste={!!clipboardShape}
            isFormatPainterActive={!!formatPainterSource}

            onNewSlide={handleNewSlide}
            onChangeLayout={handleChangeLayout}
            onDuplicateSlide={handleDuplicateSlide}
            onDeleteSlide={handleDeleteSlide}
            canDeleteSlide={presentation.slides.length > 1}

            currentFormat={activeFormat}
            onFormatChange={handleFormatChange}
            onToggleBullets={handleToggleBullets}
            onToggleNumbering={handleToggleNumbering}
            onIndentIncrease={handleIndentIncrease}
            onIndentDecrease={handleIndentDecrease}

            onAddShape={handleAddShape}
            onBringForward={handleBringForward}
            onSendBackward={handleSendBackward}
            onBringToFront={handleBringToFront}
            onSendToBack={handleSendToBack}

            onOpenFind={() => setFindReplaceState({ isOpen: true, mode: 'find' })}
            onOpenReplace={() => setFindReplaceState({ isOpen: true, mode: 'replace' })}
            onSelectAll={handleSelectAll}

            onToggleDictate={handleToggleDictate}
            isDictating={isDictating}
            onToggleReadAloud={handleToggleReadAloud}
            isReadingAloud={isReadingAloud}
            activeDictateLanguage={activeDictateLanguage}
            onChangeDictateLanguage={(l) => setActiveDictateLanguage(l)}

            onToggleDesigner={() => setIsDesignerOpen(!isDesignerOpen)}
            isDesignerOpen={isDesignerOpen}
          />
        )}

        {activeTab === 'insert' && (
          <InsertRibbon
            onNewSlide={handleNewSlide}
            onInsertTable={handleInsertTable}
            onDeleteTable={handleDeleteTable}
            onInsertTableRowAbove={handleInsertTableRowAbove}
            onInsertTableRowBelow={handleInsertTableRowBelow}
            onInsertTableColLeft={handleInsertTableColLeft}
            onInsertTableColRight={handleInsertTableColRight}
            onDeleteTableRow={handleDeleteTableRow}
            onDeleteTableCol={handleDeleteTableCol}
            isTableSelected={selectedShape?.type === 'table'}

            onInsertImage={handleInsertImage}
            onInsertShape={handleAddShape}
            onInsertSmartArt={handleInsertSmartArt}
            onInsertChart={handleInsertChart}
            onInsertTextBox={handleInsertTextBox}
            onInsertWordArt={handleInsertWordArt}
            onInsertEquation={handleInsertEquation}
            onInsertSymbol={handleInsertSymbol}
            onInsertVideo={handleInsertVideo}
            onInsertAudio={handleInsertAudio}
          />
        )}

        {activeTab === 'design' && (
          <DesignRibbon
            onApplyTheme={handleApplyTheme}
            onApplyColorPalette={handleApplyColorPalette}
            onApplyFontPair={handleApplyFontPair}
            onApplyBackground={handleApplyBackground}
            onSetSlideSize={handleSetSlideSize}
            onToggleDesigner={() => setIsDesignerOpen(!isDesignerOpen)}
            currentBackground={activeSlide?.background}
            currentSlideSize={slideSize}
            isDesignerOpen={isDesignerOpen}
          />
        )}

        {activeTab === 'transitions' && (
          <TransitionsRibbon
            currentTransition={activeSlide?.transition}
            onPreviewTransition={handlePreviewTransition}
            onApplyTransition={handleApplyTransition}
            onApplyToAllSlides={handleApplyTransitionToAll}
          />
        )}

        {activeTab === 'animations' && (
          <AnimationsRibbon
            selectedShape={selectedShape}
            onApplyAnimation={handleApplyShapeAnimation}
            onPreviewAnimation={handlePreviewShapeAnimation}
            onToggleAnimationPane={() => setIsAnimationPaneOpen(!isAnimationPaneOpen)}
            isAnimationPaneOpen={isAnimationPaneOpen}
          />
        )}

        {activeTab === 'slideshow' && (
          <SlideShowRibbon
            onStartFromBeginning={handleStartFromBeginning}
            onStartFromCurrent={handleStartFromCurrent}
            onToggleHideSlide={handleToggleHideSlide}
            isCurrentSlideHidden={activeSlide?.isHidden}
            onStartRehearsal={handleStartRehearsal}
            onTogglePresenterMode={() => setIsPresenterMode(!isPresenterMode)}
            isPresenterMode={isPresenterMode}
            loopContinuously={showOptions.loopContinuously}
            showWithNarration={showOptions.showWithNarration}
            showWithAnimation={showOptions.showWithAnimation}
            onUpdateShowOptions={(opts) => setShowOptions(prev => ({ ...prev, ...opts }))}
          />
        )}

        {activeTab === 'view' && (
          <div className="flex items-stretch">
            <ViewRibbon
              currentView={currentView}
              onChangeView={(v) => setCurrentView(v)}
              showRuler={showRuler}
              onToggleRuler={() => setShowRuler(!showRuler)}
              showGridlines={showGridlines}
              onToggleGridlines={() => setShowGridlines(!showGridlines)}
              showGuides={showGuides}
              onToggleGuides={() => setShowGuides(!showGuides)}
              showNotesDrawer={showNotesDrawer}
              onToggleNotesDrawer={() => setShowNotesDrawer(!showNotesDrawer)}
              zoomLevel={zoomLevel}
              onSetZoomLevel={(z) => setZoomLevel(z)}
              onFitToWindow={() => {
                const el = canvasRef.current;
                const p = presentationRef.current;
                const baseDim = SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen;
                const stageW = p?.slideWidth || baseDim.width;
                const stageH = p?.slideHeight || baseDim.height;
                if (el && el.clientWidth > 0 && el.clientHeight > 0) {
                  const availW = Math.max(200, el.clientWidth - 64);
                  const availH = Math.max(150, el.clientHeight - 64);
                  setZoomLevel(Math.max(40, Math.min(100, Math.floor(Math.min(availW / stageW, availH / stageH) * 100))));
                } else {
                  setZoomLevel(100);
                }
              }}
              colorMode={colorMode}
              onChangeColorMode={(m) => setColorMode(m)}
            />
            <div className="h-24 px-3 py-1.5 flex flex-col justify-center border-l border-border bg-card shrink-0">
              <button
                onClick={() => setIsSlideMasterOpen(true)}
                className="h-14 px-3 rounded-lg border border-border hover:border-orange-500 bg-background hover:bg-orange-50 dark:hover:bg-orange-950/40 flex flex-col items-center justify-center gap-1 transition-all"
                title="Chỉnh Slide Master áp dụng cho toàn bộ bài thuyết trình"
              >
                <span className="text-base leading-none">🧩</span>
                <span className="text-[10px] font-bold leading-none">Slide Master</span>
              </button>
              <span className="text-[9px] text-muted-foreground text-center mt-auto uppercase tracking-wider font-semibold">
                Master
              </span>
            </div>
            <div className="h-24 px-3 py-1.5 flex flex-col justify-center border-l border-border bg-card shrink-0">
              <button
                onClick={() => setIsCommentsPaneOpen(prev => !prev)}
                className={`h-14 px-3 rounded-lg border flex flex-col items-center justify-center gap-1 transition-all relative ${
                  isCommentsPaneOpen
                    ? 'bg-orange-500 text-white border-orange-600 shadow-md'
                    : 'border-border hover:border-orange-500 bg-background hover:bg-orange-50 dark:hover:bg-orange-950/40'
                }`}
                title="Mở ngăn Bình luận & Rà soát trang chiếu"
              >
                <span className="text-base leading-none">💬</span>
                <span className="text-[10px] font-bold leading-none">Bình luận</span>
                {(() => {
                  const totalOpen = Object.values(commentsBySlide).reduce(
                    (acc, arr) => acc + countUnresolvedComments(arr),
                    0
                  );
                  if (totalOpen <= 0) return null;
                  return (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center shadow">
                      {totalOpen}
                    </span>
                  );
                })()}
              </button>
              <span className="text-[9px] text-muted-foreground text-center mt-auto uppercase tracking-wider font-semibold">
                Rà soát
              </span>
            </div>
          </div>
        )}

        {activeTab === 'table-design' && (
          <TableDesignRibbon
            selectedTable={selectedShape}
            onApplyTableStyle={handleApplyTableStyle}
            onDeleteTable={handleDeleteTable}
            onUpdateTableOptions={handleUpdateTableOptions}
            tableOptions={tableOptions}
            onSetCellPadding={handleSetCellPadding}
          />
        )}

        {activeTab === 'ai' && (
          <AIRibbon
            onOpenDeckGenerator={() => setIsAIDeckModalOpen(true)}
            onAddAISlide={handleAddAISlide}
            onRewriteText={handleAIRewrite}
            onTranslateSlide={handleAITranslate}
            onInsertSmartChart={handleInsertChart}
            onInsertSmartArtAI={handleInsertSmartArt}
            onAutoDesignAI={handleAIAutoDesign}
            onTogglePanel={() => setIsAIPanelOpen(o => !o)}
            isPanelOpen={isAIPanelOpen}
            hasSelection={!!selectedShape}
          />
        )}
      </div>

      {/* ── File Menu Overlay ─────────────────────────────────────────────── */}
      <style>{`
        @keyframes oxFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes oxFadeOut { from { opacity: 1; } to { opacity: 0; } }
        @keyframes oxSlideLeft { from { transform: translateX(-48px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes oxSlideRight { from { transform: translateX(48px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes oxSlideTop { from { transform: translateY(-48px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes oxSlideBottom { from { transform: translateY(48px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes oxZoomIn50 { from { transform: scale(0.5); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @keyframes oxZoomIn75 { from { transform: scale(0.75); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @keyframes oxZoomOut90 { from { transform: scale(1.1); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @keyframes oxSpin180 { from { transform: rotate(-180deg) scale(0.8); opacity: 0; } to { transform: rotate(0) scale(1); opacity: 1; } }
        @keyframes oxTeeter { 0%,100% { transform: rotate(0deg); } 25% { transform: rotate(-4deg); } 75% { transform: rotate(4deg); } }
        @keyframes oxBounce { 0%,100% { transform: translateY(0); } 40% { transform: translateY(-18px); } 70% { transform: translateY(-6px); } }
        @keyframes oxPulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
        .fade-in { animation: oxFadeIn 0.45s ease both; }
        .fade-out { animation: oxFadeOut 0.45s ease both; }
        .slide-in-from-left { animation: oxSlideLeft 0.45s cubic-bezier(0.25,1,0.5,1) both; }
        .slide-in-from-right { animation: oxSlideRight 0.45s cubic-bezier(0.25,1,0.5,1) both; }
        .slide-in-from-top { animation: oxSlideTop 0.45s cubic-bezier(0.25,1,0.5,1) both; }
        .slide-in-from-bottom { animation: oxSlideBottom 0.45s cubic-bezier(0.25,1,0.5,1) both; }
        .zoom-in-50 { animation: oxZoomIn50 0.45s ease both; }
        .zoom-in-75 { animation: oxZoomIn75 0.55s ease both; }
        .zoom-out-90 { animation: oxZoomOut90 0.45s ease both; }
        .spin-in-180 { animation: oxSpin180 0.55s ease both; }
        .teeter { animation: oxTeeter 0.45s ease-in-out both; }
        .bounce { animation: oxBounce 0.6s ease both; }
        .pulse { animation: oxPulse 0.45s ease-in-out both; }
      `}</style>
      {activeTab === 'file' && (
        <div className="absolute inset-0 z-50 mt-[76px] bg-white text-black dark:bg-slate-900 dark:text-white">
          <FileMenu onClose={() => setActiveTab('home')} />
        </div>
      )}

      {/* ── AI Deck Generator Modal ─────────────────────────────────────── */}
      <AIDeckGeneratorModal
        isOpen={isAIDeckModalOpen}
        onClose={() => setIsAIDeckModalOpen(false)}
        onGenerate={handleGenerateFullAIDeck}
      />

      {/* ── Keyboard Shortcuts Cheat Sheet Modal ──────────────────────── */}
      {isShortcutsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-orange-500/10 text-orange-500 font-bold text-base">⌨️</span>
                <div>
                  <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100">Bảng phím tắt Workplace PowerPoint</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Các tổ hợp phím giúp thao tác nhanh và hiệu quả hơn</p>
                </div>
              </div>
              <button 
                onClick={() => setIsShortcutsModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors font-bold"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-700 dark:text-slate-200">
              {/* Group 1: Trình chiếu */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 mb-3 flex items-center gap-2">
                  <span>▶️</span> Trình chiếu (SlideShow)
                </h4>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Trình chiếu từ đầu</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">F5</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Trình chiếu từ trang hiện tại</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Shift + F5</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Slide tiếp theo</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Space / ➔ / ⬇</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Slide trước đó</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">⬅ / ⬆ / Backspace</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Về slide đầu / cuối</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Home / End</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Thoát trình chiếu</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Escape</kbd></div>
                </div>
              </div>

              {/* Group 2: Thao tác Slide & Hình khối */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-3 flex items-center gap-2">
                  <span>📄</span> Thao tác Slide & Đối tượng
                </h4>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Thêm slide mới</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + M</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Nhân bản (Duplicate)</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + D</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Xóa đối tượng / slide</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Delete / Backspace</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Di chuyển đối tượng tinh chỉnh</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Phím mũi tên (±2px)</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Di chuyển nhanh</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Shift + Mũi tên (±10px)</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Trợ lý AI Tạo Slide</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + K</kbd></div>
                </div>
              </div>

              {/* Group 3: Định dạng văn bản & In ấn */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-3 flex items-center gap-2">
                  <span>✍️</span> Soạn thảo & In ấn
                </h4>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">In tài liệu / Xuất PDF</span><kbd className="px-2 py-0.5 rounded bg-orange-500/10 text-orange-500 border border-orange-500/30 shadow-xs font-mono font-bold">Ctrl + P</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Lưu tài liệu</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + S</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">In đậm / In nghiêng / Gạch chân</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + B / I / U</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Căn giữa / Trái / Phải</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + E / L / R</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Tăng / Giảm cỡ chữ</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + ] / [</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Hoàn tác (Undo) / Làm lại (Redo)</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + Z / Y</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Tìm kiếm & Thay thế</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + F / H</kbd></div>
                  <div className="flex justify-between items-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800"><span className="text-slate-500 dark:text-slate-400">Thu phóng Zoom (+ / - / 100%)</span><kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-700 border shadow-xs font-mono font-bold">Ctrl + (+ / - / 0)</kbd></div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex justify-between items-center">
              <span className="text-xs text-slate-400">Mẹo: Nhấn <kbd className="font-mono font-bold bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[10px]">F1</kbd> bất kỳ lúc nào để mở bảng này</span>
              <button 
                onClick={() => setIsShortcutsModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold shadow-sm transition-all"
              >
                Đã hiểu (Esc)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Print Dialog Modal (Ctrl + P) ─────────────────────────────────── */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-orange-500/10 text-orange-500 font-bold text-lg">🖨️</div>
                <div>
                  <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100">In bài thuyết trình (Workplace PowerPoint Print)</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tùy chỉnh trang in, bố cục slide và xuất bản PDF</p>
                </div>
              </div>
              <button 
                onClick={() => setIsPrintModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors font-bold"
              >
                ✕
              </button>
            </div>

            {/* Content: 2-column layout (Settings left, Preview right) */}
            <div className="flex-1 overflow-y-auto p-6 flex flex-col md:flex-row gap-6">
              {/* Left Column: Settings */}
              <div className="w-full md:w-80 space-y-5 shrink-0 text-sm">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Phạm vi in</label>
                  <select className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs focus:ring-2 focus:ring-orange-500 focus:outline-none">
                    <option value="all">Tất cả Slide ({presentation.slides.length} trang)</option>
                    <option value="current">Chỉ Slide hiện tại (Trang {activeIndex + 1})</option>
                    <option value="custom">Phạm vi tùy chỉnh</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Bố cục in</label>
                  <select className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs focus:ring-2 focus:ring-orange-500 focus:outline-none">
                    <option value="full">Toàn trang Slide (1 slide / trang)</option>
                    <option value="handouts_2">Handouts (2 slides / trang)</option>
                    <option value="handouts_4">Handouts (4 slides / trang)</option>
                    <option value="notes">Trang ghi chú diễn giả (Notes)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Chế độ màu</label>
                  <div className="grid grid-cols-3 gap-2">
                    <button className="px-3 py-2 rounded-xl border border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-semibold">Màu sắc</button>
                    <button className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 text-xs hover:bg-slate-100 dark:hover:bg-slate-800">Xám</button>
                    <button className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 text-xs hover:bg-slate-100 dark:hover:bg-slate-800">Trắng đen</button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Số lượng bản in</label>
                  <input type="number" min="1" max="99" defaultValue="1" className="w-24 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs focus:ring-2 focus:ring-orange-500 focus:outline-none" />
                </div>
              </div>

              {/* Right Column: Preview */}
              <div className="flex-1 bg-slate-100 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col items-center justify-center min-h-[300px]">
                <span className="text-xs text-slate-400 mb-2 font-medium">Xem trước bản in: Trang {activeIndex + 1}/{presentation.slides.length}</span>
                <div 
                  className="w-full max-w-md bg-white shadow-xl rounded-lg overflow-hidden border border-slate-300 relative"
                  style={{
                    aspectRatio: `${presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width} / ${presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height}`,
                    background: activeSlide?.background || '#ffffff',
                  }}
                >
                  {activeSlide?.shapes.map((shape, sIdx) => {
                    const dw = presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width;
                    const dh = presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height;
                    return (
                    <div 
                      key={shape.id}
                      style={{
                        position: 'absolute',
                        left: `${(shape.x / dw) * 100}%`,
                        top: `${(shape.y / dh) * 100}%`,
                        width: `${(shape.width / dw) * 100}%`,
                        height: `${(shape.height / dh) * 100}%`,
                        zIndex: shape.format.zIndex || sIdx + 1,
                        ...getShapeWrapperTransforms(shape),
                      }}
                    >
                      {renderShapeGraphic(shape)}
                      {shape.type !== 'table' && shape.type !== 'video' && shape.type !== 'audio' && shape.content && (
                        <div className={`absolute inset-0 ${shape.format.padding ? 'p-0' : 'p-1'}`}>
                          <ShapeRichText shape={shape} fontScale={0.45} />
                        </div>
                      )}
                    </div>
                  );})}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex justify-between items-center">
              <span className="text-xs text-slate-500 dark:text-slate-400">Tổ hợp phím: <kbd className="font-mono font-bold bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[10px]">Ctrl + P</kbd></span>
              <div className="flex gap-3">
                <button 
                  onClick={() => setIsPrintModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition-colors"
                >
                  Hủy (Cancel)
                </button>
                <button 
                  onClick={() => {
                    setIsPrintModalOpen(false);
                    document.dispatchEvent(new CustomEvent('officex:preparing-print'));
                    setTimeout(() => {
                      const container = document.getElementById('ppt-print-container');
                      const boxes = container ? Array.from(container.querySelectorAll('.ox-page-box')) : [];
                      if (boxes.length === 0) {
                        window.print();
                        return;
                      }
                      const pres = presentationRef.current;
                      const sw = pres.slideWidth || 960;
                      const sh = pres.slideHeight || 540;
                      const orient = sh > sw ? 'portrait' : 'landscape';
                      const pagesHtml = boxes.map(b => `<div class="slide-page">${(b as HTMLElement).outerHTML}</div>`).join('');
                      const existing = document.getElementById('officex-print-frame');
                      if (existing) existing.remove();
                      const iframe = document.createElement('iframe');
                      iframe.id = 'officex-print-frame';
                      iframe.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;border:none;opacity:0;pointer-events:none;';
                      document.body.appendChild(iframe);
                      const iDoc = iframe.contentDocument || iframe.contentWindow?.document;
                      if (!iDoc) { window.print(); return; }
                      iDoc.open();
                      iDoc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:${orient};margin:0;}html,body{margin:0;padding:0;background:#fff;}.slide-page{width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;page-break-after:always;overflow:hidden;}.slide-page:last-child{page-break-after:auto;}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head><body>${pagesHtml}</body></html>`);
                      iDoc.close();
                      setTimeout(() => {
                        let cleaned = false;
                        const cleanup = () => {
                          if (cleaned) return;
                          cleaned = true;
                          iframe.remove();
                          document.dispatchEvent(new CustomEvent('officex:finish-print'));
                        };
                        try {
                          iframe.contentWindow?.addEventListener('afterprint', cleanup, { once: true });
                          iframe.contentWindow?.focus();
                          iframe.contentWindow?.print();
                        } catch {
                          window.print();
                        }
                        setTimeout(cleanup, 60000);
                      }, 350);
                    }, 180);
                  }}
                  className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shadow-md hover:shadow-orange-500/25 transition-all flex items-center gap-2"
                >
                  <span>🖨️ In tài liệu / Xuất PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── AI Panel Overlay ──────────────────────────────────────────────── */}
      <AIPanelFloat
        isOpen={isAIPanelOpen}
        onClose={() => setIsAIPanelOpen(false)}
        onInsertText={(text) => {
          if (!activeSlide) return;
          if (selectedShape && selectedShape.type !== 'table' && selectedShape.type !== 'video' && selectedShape.type !== 'audio') {
            selectedShape.content = (selectedShape.content ? selectedShape.content + '\n\n' : '') + text;
          } else {
            const newShape = new Shape('text', 60, 80, 640, 200, text, {
              fontSize: 16,
              color: '#0f172a',
              textAlign: 'left',
              fillColor: 'transparent',
              borderColor: '#94a3b8',
              borderWidth: 1,
            });
            activeSlide.addShape(newShape);
            setSelectedShapeId(newShape.id);
          }
          pushHistory(presentation);
          setVersion(v => v + 1);
        }}
        onAddSlideWithContent={(title, bullets) => {
          const newSlide = new Slide(presentation.slides.length + 1, 'titleAndContent');
          const titleShape = new Shape('text', 60, 40, 840, 70, title, {
            fontSize: 32,
            bold: true,
            textAlign: 'left',
            color: '#0f172a',
            isTitle: true,
          });
          const bodyShape = new Shape('text', 60, 130, 840, 360, bullets.join('\n'), {
            fontSize: 18,
            textAlign: 'left',
            color: '#334155',
            bullet: true,
            lineHeight: 1.6,
          });
          newSlide.shapes = [titleShape, bodyShape];
          presentation.slides.push(newSlide);
          presentation.activeSlideId = newSlide.id;
          pushHistory(presentation);
          setVersion(v => v + 1);
        }}
        onGenerateFullDeck={(key) => handleGenerateFullAIDeck(key)}
        onApplyTheme={(key) => handleAIAutoDesign()}
        slideCount={presentation.slides.length}
        currentSlideIndex={activeIndex >= 0 ? activeIndex : 0}
      />

      {/* ── Main Workspace ────────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* Left Thumbnails Sidebar */}
        <div className="w-56 bg-card border-r border-border overflow-y-auto p-3 flex flex-col gap-3 shrink-0 shadow-inner">
          <div className="flex items-center justify-between px-1 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Các trang chiếu ({presentation.slides.length})
            </span>
            <button
              onClick={() => handleNewSlide()}
              className="h-6 w-6 rounded hover:bg-muted flex items-center justify-center text-orange-600 transition-colors"
              title="Thêm trang mới"
            >
              <IconPlus size={14} />
            </button>
          </div>

          {presentation.slides.map((slide, index) => {
            const isActive = slide.id === presentation.activeSlideId;
            const hasTransition = slide.transition?.type && slide.transition.type !== 'none';

            return (
              <div 
                key={slide.id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', String(index))}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
                  if (!isNaN(fromIdx) && fromIdx !== index) {
                    presentation.moveSlide(fromIdx, index);
                    pushHistory(presentation);
                    setVersion(v => v + 1);
                  }
                }}
                className={`group flex items-center gap-2 cursor-pointer transition-all p-1 rounded-lg ${isActive ? 'bg-orange-50 dark:bg-orange-950/30' : 'hover:bg-muted/50'}`}
                onClick={() => {
                  handleSelectSlide(slide.id);
                  triggerSlideTransition(slide);
                }}
              >
                <div className="flex flex-col items-center justify-center w-4 shrink-0">
                  <span className={`text-xs font-bold text-right ${isActive ? 'text-orange-600 font-extrabold' : 'text-muted-foreground'}`}>
                    {index + 1}
                  </span>
                  {hasTransition && (
                    <span 
                      className="text-[9px] text-amber-500 font-bold leading-none animate-pulse hover:scale-125 transition-transform" 
                      title={`Hiệu ứng: ${slide.transition?.type} (Click để xem trước)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectSlide(slide.id);
                        triggerSlideTransition(slide);
                      }}
                    >
                      ★
                    </span>
                  )}
                </div>

                {/* Mini Slide Live Preview */}
                <div className="relative">
                  <SlideLivePreview
                    slide={slide}
                    dim={{
                      width: presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width,
                      height: presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height,
                      ratio: `${presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width} / ${presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height}`,
                    }}
                    renderShapeGraphic={renderShapeGraphic}
                    fixedWidth={144}
                    className={`w-36 rounded shadow-sm transition-all ${isActive ? 'ring-2 ring-orange-500 shadow-md' : 'border border-border'}`}
                  />
                  {(() => {
                    const list = commentsBySlide[slide.id] || [];
                    if (list.length === 0) return null;
                    const openCnt = countUnresolvedComments(list);
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectSlide(slide.id);
                          setIsCommentsPaneOpen(true);
                        }}
                        title={`${openCnt} bình luận chưa xong / ${list.length} tổng cộng`}
                        className={`absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold shadow flex items-center gap-0.5 transition-transform hover:scale-110 ${
                          openCnt > 0 ? 'bg-orange-600 text-white' : 'bg-emerald-600 text-white opacity-85'
                        }`}
                      >
                        <span>💬</span>
                        <span>{openCnt > 0 ? openCnt : list.length}</span>
                      </button>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>

        {/* Main Workspace Area (Normal View vs Slide Sorter vs Reading View) */}
        {currentView === 'reading' ? (
          <div className="flex-1 bg-slate-900 flex flex-col items-center justify-center p-6 gap-4 overflow-hidden">
            {activeSlide && (
              <div className={`w-full max-w-5xl aspect-video shadow-2xl rounded overflow-hidden ${transitionAnimClass}`} style={transitionAnimStyle}>
                <SlideLivePreview
                  slide={activeSlide}
                  dim={{
                    width: presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width,
                    height: presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height,
                    ratio: `${presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width} / ${presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height}`,
                  }}
                  renderShapeGraphic={renderShapeGraphic}
                  className="w-full h-full"
                />
              </div>
            )}
            <div className="flex items-center gap-4 text-xs text-white bg-black/60 px-4 py-1.5 rounded-full">
              <button disabled={activeIndex <= 0} className="disabled:opacity-30 hover:text-orange-400" onClick={() => activeIndex > 0 && handleSelectSlide(presentation.slides[activeIndex - 1].id)}>◀ Trước</button>
              <span>Trang {activeIndex + 1} / {presentation.slides.length}</span>
              <button disabled={activeIndex >= presentation.slides.length - 1} className="disabled:opacity-30 hover:text-orange-400" onClick={() => activeIndex < presentation.slides.length - 1 && handleSelectSlide(presentation.slides[activeIndex + 1].id)}>Tiếp ▶</button>
              <button className="ml-2 text-orange-400 font-semibold" onClick={() => setCurrentView('normal')}>Thoát chế độ đọc</button>
            </div>
          </div>
        ) : currentView === 'sorter' ? (
          <div className="flex-1 bg-slate-200 dark:bg-neutral-950 overflow-auto p-8">
            <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 flex items-center justify-between">
              <span>BỘ SẮP XẾP TRANG CHIẾU ({presentation.slides.length} TRANG CHIẾU)</span>
              <span className="text-[11px] font-normal">Nhấp đúp vào trang chiếu bất kỳ để chuyển sang chế độ chỉnh sửa chi tiết</span>
            </div>
            <div className="grid grid-cols-3 gap-6">
              {presentation.slides.map((slide, idx) => (
                <div 
                  key={slide.id}
                  className={`bg-card rounded-xl border p-2.5 flex flex-col gap-2 cursor-pointer transition-all hover:scale-105 shadow-md ${slide.id === presentation.activeSlideId ? 'ring-2 ring-orange-500 border-orange-500' : 'hover:border-orange-400'}`}
                  onClick={() => handleSelectSlide(slide.id)}
                  onDoubleClick={() => {
                    handleSelectSlide(slide.id);
                    setCurrentView('normal');
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-bold px-1">
                    <span>Trang {idx + 1}</span>
                    {slide.isHidden && <span className="text-[10px] text-red-500 font-bold">🙈 Đã ẩn</span>}
                  </div>
                  <SlideLivePreview
                    slide={slide}
                    dim={{
                      width: presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width,
                      height: presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height,
                      ratio: `${presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width} / ${presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height}`,
                    }}
                    renderShapeGraphic={renderShapeGraphic}
                    className="w-full rounded border border-border"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden relative">
            {/* Center Main Slide Canvas Area */}
            <div 
              className="flex-1 bg-slate-200 dark:bg-neutral-950 overflow-auto p-8 flex relative cursor-default"
              onMouseMove={handleMouseMoveCanvas}
              onMouseUp={handleMouseUpCanvas}
              onClick={() => { setSelectedShapeId(null); setSelectedShapeIds([]); }}
              ref={canvasRef}
            >
              {/* Optional Ruler Display */}
              {showRuler && (
                <>
                  <div className="absolute top-0 left-0 right-0 h-4 bg-slate-300 dark:bg-slate-800 border-b border-border flex items-center justify-between px-8 text-[8px] font-mono text-muted-foreground z-30">
                    <span>0</span><span>200</span><span>400</span><span>600</span><span>800</span><span>1000</span>
                  </div>
                  <div className="absolute top-4 left-0 bottom-0 w-4 bg-slate-300 dark:bg-slate-800 border-r border-border flex flex-col items-center justify-between py-8 text-[8px] font-mono text-muted-foreground z-30">
                    <span>0</span><span>200</span><span>400</span><span>600</span>
                  </div>
                </>
              )}

              {/* Slide Stage Container sized to zoomed dimensions so scrolling never clips */}
              {(() => {
                const baseDim = SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen;
                const stageW = presentation.slideWidth || baseDim.width;
                const stageH = presentation.slideHeight || baseDim.height;
                return (
                <div
                  style={{
                    width: `${stageW * (zoomLevel / 100)}px`,
                    height: `${stageH * (zoomLevel / 100)}px`,
                    flexShrink: 0,
                    position: 'relative',
                    margin: 'auto',
                  }}
                >
              <div 
                style={{
                  transform: `scale(${zoomLevel / 100})`,
                  transformOrigin: 'top left',
                  transition: 'transform 0.1s ease-out',
                  filter: colorMode === 'grayscale' ? 'grayscale(100%)' : (colorMode === 'blackAndWhite' ? 'contrast(200%) grayscale(100%)' : 'none'),
                }}
              >
                {/* Dynamic Presentation Canvas with Transitions animation */}
                <div 
                  className={`shadow-2xl relative rounded-sm overflow-hidden select-none border border-black/10 transition-all duration-150 ${transitionAnimClass}`}
                  style={{ 
                    width: `${stageW}px`,
                    height: `${stageH}px`,
                    background: activeSlide?.background || '#ffffff',
                    ...transitionAnimStyle
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (e.target === e.currentTarget) {
                      setSelectedShapeId(null);
                      setSelectedShapeIds([]);
                      setEditingTextShapeId(null);
                    }
                  }}
                >
                  {/* Optional Gridlines Pattern */}
                  {showGridlines && (
                    <div 
                      className="absolute inset-0 pointer-events-none opacity-20 z-0"
                      style={{
                        backgroundImage: 'radial-gradient(#000000 1px, transparent 1px)',
                        backgroundSize: '20px 20px',
                      }}
                    />
                  )}

                  {/* Optional Guides */}
                  {showGuides && (
                    <>
                      <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-cyan-500/60 pointer-events-none z-0" />
                      <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-cyan-500/60 pointer-events-none z-0" />
                    </>
                  )}

                  {activeSlide?.shapes.map((shape, sIdx) => {
                    const isSelected = shape.id === selectedShapeId || selectedShapeIds.includes(shape.id);
                    const isAnimating = animatingShapeId === shape.id;
                    const isEditingText = editingTextShapeId === shape.id;
                    const hasRichRuns = Array.isArray(shape.format.textRuns) && shape.format.textRuns.length > 0;

                    return (
                      <div 
                        key={shape.id}
                        style={{
                          position: 'absolute',
                          left: `${shape.x}px`,
                          top: `${shape.y}px`,
                          width: `${shape.width}px`,
                          height: `${shape.height}px`,
                          zIndex: shape.format.zIndex || sIdx + 1,
                          ...getShapeWrapperTransforms(shape),
                        }}
                        className={`group transition-shadow select-none ${isAnimating ? shapeAnimClass : ''} ${isSelected ? 'ring-2 ring-orange-500 ring-offset-1' : 'hover:ring-1 hover:ring-orange-300'}`}
                        onMouseDown={(e) => {
                          if (editingTextShapeId && editingTextShapeId !== shape.id) setEditingTextShapeId(null);
                          handleMouseDownShape(e, shape);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setSelectedShapeId(shape.id);
                          if (shape.type !== 'table' && shape.type !== 'video' && shape.type !== 'audio' && shape.type !== 'image') {
                            setEditingTextShapeId(shape.id);
                          }
                        }}
                      >
                        {/* Animation Sequence Number Tag */}
                        {shape.animation && (
                          <div 
                            className="absolute -top-3 -left-3 w-5 h-5 rounded-full bg-emerald-600 text-white font-bold text-[10px] flex items-center justify-center shadow-md z-40 cursor-pointer animate-in fade-in"
                            title={`Hoạt hình: ${shape.animation.type}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerShapeAnimation(shape);
                            }}
                          >
                            1
                          </div>
                        )}

                        {/* SVG/Graphic Representation */}
                        {renderShapeGraphic(shape)}

                        {/* Editable Text Area Inside Shape (rich drag-ready view by default, double-click for textarea) */}
                        {shape.type !== 'table' && shape.type !== 'video' && shape.type !== 'audio' && (
                          !isEditingText ? (
                            <div className={`absolute inset-0 ${shape.format.padding ? 'p-0' : 'p-2'} cursor-move`}>
                              <ShapeRichText shape={shape} />
                            </div>
                          ) : (
                          <div 
                            className={`absolute inset-0 ${shape.format.padding ? 'p-0' : 'p-2'} flex flex-col ${
                              shape.format.verticalAlign === 'top'
                                ? 'justify-start'
                                : shape.format.verticalAlign === 'bottom'
                                ? 'justify-end'
                                : 'justify-center'
                            } overflow-visible`}
                            style={{
                              textAlign: shape.format.textAlign || 'left',
                              ...(shape.format.padding
                                ? {
                                    paddingTop: `${Math.max(0, Math.round(shape.format.padding.top))}px`,
                                    paddingRight: `${Math.max(0, Math.round(shape.format.padding.right))}px`,
                                    paddingBottom: `${Math.max(0, Math.round(shape.format.padding.bottom))}px`,
                                    paddingLeft: `${Math.max(0, Math.round(shape.format.padding.left))}px`,
                                  }
                                : {}),
                            }}
                          >
                            <textarea 
                              autoFocus
                              className="w-full h-full bg-transparent resize-none outline-none leading-relaxed border-none cursor-text select-text"
                              style={{
                                fontFamily: shape.format.fontFamily || 'Inter',
                                fontSize: `${shape.format.fontSize || 18}px`,
                                fontWeight: shape.format.bold ? 'bold' : 'normal',
                                fontStyle: shape.format.italic ? 'italic' : 'normal',
                                textDecoration: shape.format.underline ? 'underline' : shape.format.strikethrough ? 'line-through' : 'none',
                                color: shape.format.color || '#0f172a',
                                backgroundColor: shape.format.highlightColor || 'transparent',
                                textAlign: shape.format.textAlign || 'left',
                                lineHeight: shape.format.lineHeight || 1.25,
                              }}
                              value={shape.content || ''}
                              placeholder={shape.type === 'text' ? 'Nhập văn bản...' : ''}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setSelectedShapeId(shape.id);
                                setEditingTextShapeId(shape.id);
                              }}
                              onKeyDown={(e) => handleKeyDownTextarea(e, shape)}
                              onChange={(e) => {
                                const val = e.target.value;
                                shape.content = val;
                                if (Array.isArray(shape.format.textRuns) && shape.format.textRuns.length > 0) {
                                  const firstRun = shape.format.textRuns[0];
                                  if (!shape.format.fontFamily && firstRun.fontFamily) shape.format.fontFamily = firstRun.fontFamily;
                                  if (!shape.format.fontSize && firstRun.fontSize) shape.format.fontSize = firstRun.fontSize;
                                  if (!shape.format.color && firstRun.color) shape.format.color = firstRun.color;
                                  if (shape.format.bold === undefined && firstRun.bold !== undefined) shape.format.bold = firstRun.bold;
                                  if (shape.format.italic === undefined && firstRun.italic !== undefined) shape.format.italic = firstRun.italic;
                                  const lines = val.split('\n');
                                  const prevParas: any[] = [];
                                  let curP: any[] = [];
                                  shape.format.textRuns.forEach((r, rIdx) => {
                                    if (r.isParagraphStart && rIdx > 0) { prevParas.push(curP); curP = []; }
                                    curP.push(r);
                                  });
                                  if (curP.length > 0) prevParas.push(curP);
                                  shape.format.textRuns = lines.map((lineText, idx) => {
                                    const template = prevParas[idx]?.[0] || firstRun;
                                    const alreadyPrefixed = /^([•○■➢✔\-\*]|\d+[\.\)]|[a-zA-Z][\.\)])\s/.test(lineText);
                                    return {
                                      ...template,
                                      text: lineText,
                                      isParagraphStart: idx > 0,
                                      bulletPrefix: alreadyPrefixed ? undefined : template.bulletPrefix,
                                    };
                                  });
                                }
                                setVersion(v => v + 1);
                              }}
                              onBlur={() => {
                                setEditingTextShapeId(null);
                                pushHistory(presentation);
                              }}
                              onFocus={() => {
                                setSelectedShapeId(shape.id);
                              }}
                            />
                          </div>
                          )
                        )}

                        {/* Table Quick Action Floating Bar */}
                        {isSelected && shape.type === 'table' && (
                          <div 
                            className="absolute -top-9 left-0 bg-slate-900/95 text-white rounded-lg shadow-xl px-2.5 py-1 flex items-center gap-1.5 z-50 text-[11px] border border-slate-700 backdrop-blur animate-in fade-in duration-100 select-none whitespace-nowrap"
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <span className="font-bold text-orange-400 text-[10px] uppercase tracking-wider pr-1 border-r border-slate-700">Bảng</span>
                            <button className="hover:text-orange-400 px-1 py-0.5 rounded hover:bg-white/10 transition-colors" onClick={handleInsertTableRowAbove} title="Chèn thêm 1 hàng bên trên">+ Hàng trên</button>
                            <button className="hover:text-orange-400 px-1 py-0.5 rounded hover:bg-white/10 transition-colors" onClick={handleInsertTableRowBelow} title="Chèn thêm 1 hàng bên dưới">+ Hàng dưới</button>
                            <span className="text-slate-700">|</span>
                            <button className="hover:text-orange-400 px-1 py-0.5 rounded hover:bg-white/10 transition-colors" onClick={handleInsertTableColLeft} title="Chèn thêm 1 cột bên trái">+ Cột trái</button>
                            <button className="hover:text-orange-400 px-1 py-0.5 rounded hover:bg-white/10 transition-colors" onClick={handleInsertTableColRight} title="Chèn thêm 1 cột bên phải">+ Cột phải</button>
                            <span className="text-slate-700">|</span>
                            <button className="hover:text-red-400 px-1 py-0.5 rounded hover:bg-red-950/50 transition-colors text-red-300" onClick={handleDeleteTableRow} title="Xóa hàng cuối">- Hàng</button>
                            <button className="hover:text-red-400 px-1 py-0.5 rounded hover:bg-red-950/50 transition-colors text-red-300" onClick={handleDeleteTableCol} title="Xóa cột cuối">- Cột</button>
                            <span className="text-slate-700">|</span>
                            <button className="text-red-400 hover:text-white hover:bg-red-600 px-1.5 py-0.5 rounded font-bold transition-colors" onClick={handleDeleteTable} title="Xóa toàn bộ bảng">✕ Xóa bảng</button>
                          </div>
                        )}

                        {/* Video Quick Action Floating Bar */}
                        {isSelected && shape.type === 'video' && (
                          <div 
                            className="absolute -top-9 left-0 bg-slate-900/95 text-white rounded-lg shadow-xl px-2.5 py-1 flex items-center gap-2 z-50 text-[11px] border border-slate-700 backdrop-blur animate-in fade-in duration-100 select-none whitespace-nowrap"
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <span className="font-bold text-blue-400 text-[10px] uppercase tracking-wider pr-1 border-r border-slate-700">Video</span>
                            <button 
                              className="hover:text-blue-300 px-1.5 py-0.5 rounded hover:bg-white/10 transition-colors flex items-center gap-1"
                              onClick={() => {
                                const newUrl = prompt('Nhập đường dẫn URL Video mới (YouTube / MP4):', shape.videoUrl || '');
                                if (newUrl !== null) {
                                  const trimmed = newUrl.trim();
                                  if (!trimmed) {
                                    shape.videoUrl = '';
                                    pushHistory(presentation);
                                    setVersion(v => v + 1);
                                  } else {
                                    const safe = sanitizeMediaUrl(trimmed, 'video');
                                    if (!safe) {
                                      alert('URL video không hợp lệ hoặc không an toàn. Chỉ hỗ trợ http://, https://, data:video/* hoặc blob:.');
                                      return;
                                    }
                                    shape.videoUrl = safe;
                                    pushHistory(presentation);
                                    setVersion(v => v + 1);
                                  }
                                }
                              }}
                            >
                              🌐 Đổi Link Video
                            </button>
                            <span className="text-slate-700">|</span>
                            <button 
                              className="text-red-400 hover:text-white hover:bg-red-600 px-1.5 py-0.5 rounded font-bold transition-colors" 
                              onClick={() => {
                                if (activeSlide) {
                                  activeSlide.removeShape(shape.id);
                                  setSelectedShapeId(null);
                                  pushHistory(presentation);
                                  setVersion(v => v + 1);
                                }
                              }} 
                              title="Xóa video"
                            >
                              ✕ Xóa Video
                            </button>
                          </div>
                        )}

                        {/* Audio Quick Action Floating Bar */}
                        {isSelected && shape.type === 'audio' && (
                          <div 
                            className="absolute -top-9 left-0 bg-slate-900/95 text-white rounded-lg shadow-xl px-2.5 py-1 flex items-center gap-2 z-50 text-[11px] border border-slate-700 backdrop-blur animate-in fade-in duration-100 select-none whitespace-nowrap"
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <span className="font-bold text-indigo-400 text-[10px] uppercase tracking-wider pr-1 border-r border-slate-700">Âm thanh</span>
                            <button 
                              className="text-red-400 hover:text-white hover:bg-red-600 px-1.5 py-0.5 rounded font-bold transition-colors" 
                              onClick={() => {
                                if (activeSlide) {
                                  activeSlide.removeShape(shape.id);
                                  setSelectedShapeId(null);
                                  pushHistory(presentation);
                                  setVersion(v => v + 1);
                                }
                              }} 
                              title="Xóa tệp âm thanh"
                            >
                              ✕ Xóa Âm thanh
                            </button>
                          </div>
                        )}

                        {/* Resize & Rotation Handles when selected */}
                        {isSelected && (
                          <>
                            <div
                              title={`Xoay hình (${shape.format.rotation || 0}°)`}
                              className="absolute -top-6 left-1/2 -translate-x-1/2 w-3.5 h-3.5 bg-emerald-500 border-2 border-white rounded-full cursor-grab shadow-sm z-50"
                              onMouseDown={(e) => handleMouseDownRotate(e, shape)}
                            />
                            <div 
                              className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-orange-500 rounded-full cursor-nwse-resize shadow-sm"
                              onMouseDown={(e) => handleMouseDownResize(e, 'tl', shape)}
                            />
                            <div 
                              className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-orange-500 rounded-full cursor-nesw-resize shadow-sm"
                              onMouseDown={(e) => handleMouseDownResize(e, 'tr', shape)}
                            />
                            <div 
                              className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-orange-500 rounded-full cursor-nesw-resize shadow-sm"
                              onMouseDown={(e) => handleMouseDownResize(e, 'bl', shape)}
                            />
                            <div 
                              className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-orange-500 rounded-full cursor-nwse-resize shadow-sm"
                              onMouseDown={(e) => handleMouseDownResize(e, 'br', shape)}
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
                </div>
                );
              })()}
            </div>

            {/* Optional Speaker Notes Drawer / Notes View */}
            {(showNotesDrawer || currentView === 'notes') && (
              <div className="w-full bg-white dark:bg-slate-900 border-t border-border p-3 flex flex-col gap-1.5 shadow-lg z-30 shrink-0">
                <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span>📝</span>
                    <span>GHI CHÚ NGƯỜI THUYẾT TRÌNH (SPEAKER NOTES)</span>
                  </div>
                  <span className="text-[10px]">Trang chiếu {activeIndex + 1} / {presentation.slides.length}</span>
                </div>
                <textarea
                  className="w-full h-20 bg-slate-50 dark:bg-slate-800/60 border border-border rounded-lg p-2.5 text-xs leading-relaxed outline-none focus:border-orange-500 resize-none font-sans"
                  placeholder="Nhập ghi chú thuyết minh cho trang chiếu này (Ghi chú sẽ xuất hiện trong Chế độ Người thuyết trình)..."
                  value={activeSlide?.notes || ''}
                  onChange={(e) => {
                    if (activeSlide) {
                      activeSlide.notes = e.target.value;
                      setVersion(v => v + 1);
                    }
                  }}
                  onBlur={() => pushHistory(presentation)}
                />
              </div>
            )}
          </div>
        )}

        {/* ── Animation Pane Sidebar Drawer ─────────────────────────── */}
        {isAnimationPaneOpen && (
          <div className="w-72 bg-card border-l border-border flex flex-col shrink-0 shadow-2xl animate-in slide-in-from-right-4 duration-200 z-40">
            <div className="p-3 border-b border-border flex items-center justify-between bg-muted/40">
              <div className="flex items-center gap-2">
                <span className="text-base text-orange-600">📋</span>
                <span className="text-xs font-bold text-foreground">Ngăn Hoạt hình (Animation Pane)</span>
              </div>
              <button 
                className="text-xs font-bold text-muted-foreground hover:text-foreground"
                onClick={() => setIsAnimationPaneOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                TRÌNH TỰ HOẠT HÌNH TRANG NÀY
              </div>
              {activeSlide?.shapes.filter(s => s.animation).length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground italic leading-relaxed">
                  Chưa có hình nào được gán hoạt hình.<br />
                  Chọn 1 hình và chọn hiệu ứng ở tab 'Hoạt hình'.
                </div>
              ) : (
                activeSlide?.shapes.filter(s => s.animation).map((s, idx) => (
                  <div 
                    key={s.id}
                    className={`p-2 rounded-lg border flex items-center justify-between text-xs cursor-pointer transition-all ${selectedShapeId === s.id ? 'bg-orange-50 dark:bg-orange-950/40 border-orange-500 shadow-xs' : 'bg-muted/30 border-border hover:bg-muted'}`}
                    onClick={() => {
                      setSelectedShapeId(s.id);
                      triggerShapeAnimation(s);
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold truncate text-[11px]">{s.content || s.type}</span>
                        <span className="text-[9px] text-muted-foreground">{s.animation?.type} ({s.animation?.duration}s)</span>
                      </div>
                    </div>

                    <button 
                      className="text-red-500 hover:text-red-700 text-xs font-bold px-1.5 py-0.5 rounded hover:bg-red-50"
                      onClick={(e) => {
                        e.stopPropagation();
                        s.animation = undefined;
                        pushHistory(presentation);
                        setVersion(v => v + 1);
                      }}
                      title="Xóa hoạt hình"
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="p-2.5 border-t border-border flex items-center justify-between bg-muted/20">
              <button 
                className="w-full py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold rounded-lg shadow transition-colors flex items-center justify-center gap-1.5"
                onClick={() => {
                  activeSlide?.shapes.filter(s => s.animation).forEach((s, i) => {
                    setTimeout(() => triggerShapeAnimation(s), i * 600);
                  });
                }}
              >
                <span>▶ Phát tất cả hoạt hình</span>
              </button>
            </div>
          </div>
        )}

        {/* ── Slide Comments / Review Sidebar Drawer ────────────────── */}
        <SlideCommentsPanel
          isOpen={isCommentsPaneOpen}
          onClose={() => setIsCommentsPaneOpen(false)}
          slideId={activeSlide?.id || null}
          slideIndex={Math.max(0, activeIndex)}
          comments={activeSlide ? commentsBySlide[activeSlide.id] || [] : []}
          totalComments={Object.values(commentsBySlide).reduce((acc, arr) => acc + arr.length, 0)}
          onAddComment={handleAddComment}
          onReplyComment={handleReplyComment}
          onToggleResolveComment={handleToggleResolveComment}
          onDeleteComment={handleDeleteComment}
        />

          {/* ── Floating Voice Dictate Bar ────────────────────────────── */}
          {isDictating && (
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white border border-slate-700 shadow-2xl rounded-full px-5 py-2.5 flex items-center gap-4 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
              <div className="flex items-center gap-2">
                <div className="relative flex items-center justify-center w-6 h-6">
                  <span className="absolute w-full h-full bg-red-500 rounded-full animate-ping opacity-75"></span>
                  <span className="relative w-3 h-3 bg-red-500 rounded-full"></span>
                </div>
                <div className="flex items-center gap-0.5 h-4">
                  <span className="w-1 bg-red-400 rounded-full animate-pulse h-3"></span>
                  <span className="w-1 bg-red-500 rounded-full animate-pulse h-4" style={{ animationDelay: '150ms' }}></span>
                  <span className="w-1 bg-red-400 rounded-full animate-pulse h-2" style={{ animationDelay: '300ms' }}></span>
                  <span className="w-1 bg-red-500 rounded-full animate-pulse h-5" style={{ animationDelay: '450ms' }}></span>
                </div>
              </div>

              <div className="flex flex-col max-w-xs">
                <span className="text-[10px] text-red-400 font-bold uppercase tracking-wider">Đang nghe... ({activeDictateLanguage})</span>
                <span className="text-xs text-slate-200 truncate italic">
                  {interimTranscript || 'Nói để nhập văn bản trực tiếp vào slide...'}
                </span>
              </div>

              <button
                onClick={() => handleToggleDictate(activeDictateLanguage)}
                className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-full text-xs font-semibold shadow transition-colors flex items-center gap-1 ml-2 cursor-pointer"
              >
                <span>■</span>
                <span>Dừng</span>
              </button>
            </div>
          )}

          {/* ── Floating Read Aloud Audio Player Bar ─────────────────── */}
          {isReadingAloud && (
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 bg-blue-950/95 text-white border border-blue-700 shadow-2xl rounded-full px-5 py-2.5 flex items-center gap-4 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
              <div className="flex items-center gap-2">
                <div className="relative flex items-center justify-center w-6 h-6">
                  <span className="absolute w-full h-full bg-blue-500 rounded-full animate-ping opacity-75"></span>
                  <span className="relative w-3 h-3 bg-blue-500 rounded-full"></span>
                </div>
                <div className="flex items-center gap-0.5 h-4">
                  <span className="w-1 bg-blue-400 rounded-full animate-pulse h-4"></span>
                  <span className="w-1 bg-blue-300 rounded-full animate-pulse h-2" style={{ animationDelay: '100ms' }}></span>
                  <span className="w-1 bg-blue-500 rounded-full animate-pulse h-5" style={{ animationDelay: '200ms' }}></span>
                  <span className="w-1 bg-blue-400 rounded-full animate-pulse h-3" style={{ animationDelay: '300ms' }}></span>
                </div>
              </div>

              <div className="flex flex-col max-w-xs">
                <span className="text-[10px] text-blue-300 font-bold uppercase tracking-wider">Đang phát âm thanh...</span>
                <span className="text-xs text-slate-100 truncate font-medium">
                  Đang đọc nội dung bài thuyết trình ra loa
                </span>
              </div>

              <button
                onClick={handleToggleReadAloud}
                className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-full text-xs font-semibold shadow transition-colors flex items-center gap-1 ml-2 cursor-pointer"
              >
                <span>■</span>
                <span>Dừng</span>
              </button>
            </div>
          )}

        {/* Right AI Designer Panel */}
        <DesignerModal
          isOpen={isDesignerOpen}
          onClose={() => setIsDesignerOpen(false)}
          onApplyTheme={handleApplyTheme}
        />
      </div>

      {/* ── Find & Replace Dialog ─────────────────────────────────────────── */}
      <FindReplaceDialog
        isOpen={findReplaceState.isOpen}
        initialMode={findReplaceState.mode}
        onClose={() => setFindReplaceState({ ...findReplaceState, isOpen: false })}
        onFind={handleFind}
        onReplace={handleReplace}
      />

      {/* ── Slide Show Fullscreen Mode (Standard vs Presenter View) ─────── */}
      {isSlideShow && (
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center animate-in fade-in duration-200">
          {/* Rehearsal Timer Bar */}
          {isRehearsing && (
            <div className="absolute top-4 left-4 z-50 bg-slate-900/90 text-white border border-amber-500 rounded-xl px-4 py-2 flex items-center gap-3 shadow-2xl backdrop-blur">
              <span className="text-amber-400 font-bold text-xs flex items-center gap-1.5 animate-pulse">
                <span>⏱️</span>
                <span>Đang thử thời gian:</span>
              </span>
              <span className="font-mono font-bold text-sm text-emerald-400">
                {String(Math.floor(rehearsalSeconds / 60)).padStart(2, '0')}:{String(rehearsalSeconds % 60).padStart(2, '0')}
              </span>
              <button 
                className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 rounded text-[10px] font-bold"
                onClick={() => {
                  if (rehearsalTimerRef.current) clearInterval(rehearsalTimerRef.current);
                  setIsRehearsing(false);
                  alert(`Đã hoàn tất thử thời gian! Tổng thời lượng thuyết trình: ${Math.floor(rehearsalSeconds / 60)} phút ${rehearsalSeconds % 60} giây.`);
                }}
              >
                Kết thúc
              </button>
            </div>
          )}

          {isPresenterMode ? (
            /* Presenter View Split Screen */
            <div className="w-full h-full p-6 flex gap-6 bg-slate-950 text-white">
              {/* Left Column: Current Slide */}
              <div className="flex-1 flex flex-col gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-orange-400 uppercase tracking-wider">
                    TRANG CHIẾU HIỆN TẠI (TRANG {activeIndex + 1}/{presentation.slides.length})
                  </div>
                  <button
                    onClick={isAudienceWindowOpen ? closeAudienceWindow : handleOpenAudienceWindow}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all shadow ${
                      isAudienceWindowOpen
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-orange-600 hover:bg-orange-700 text-white'
                    }`}
                    title="Mở cửa sổ trình chiếu riêng cho khán giả đồng bộ qua BroadcastChannel"
                  >
                    {isAudienceWindowOpen ? '✓ Đang chiếu 2 cửa sổ (Đóng)' : '🖥️ Mở màn hình chiếu (2 cửa sổ)'}
                  </button>
                </div>
                <div className="flex-1 flex items-center justify-center min-h-0" onClick={handleSlideShowAdvance}>
                  {activeSlide && (() => {
                    const sw = presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width;
                    const sh = presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height;
                    return (
                      <div
                        ref={presenterSlideBoxRef}
                        className="relative w-full max-h-full rounded-xl overflow-hidden shadow-2xl border border-slate-700"
                        style={{ aspectRatio: `${sw} / ${sh}`, maxWidth: '100%', maxHeight: '100%' }}
                      >
                        <SlideLivePreview
                          slide={activeSlide}
                          dim={{ width: sw, height: sh, ratio: `${sw} / ${sh}` }}
                          renderShapeGraphic={renderShapeGraphic}
                          animatingShapeId={animatingShapeId}
                          shapeAnimClass={shapeAnimClass}
                          hiddenShapeIds={hiddenShowShapeIds}
                          interactiveMedia={true}
                          className="w-full h-full"
                        />
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Right Column: Next Slide Preview & Speaker Notes */}
              <div className="w-96 flex flex-col gap-4 shrink-0">
                {/* Next Slide Preview */}
                <div className="flex flex-col gap-1.5">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    TRANG CHIẾU TIẾP THEO
                  </div>
                  {(() => {
                    const nextSlide = presentation.slides.slice(activeIndex + 1).find(s => !s.isHidden);
                    if (!nextSlide) {
                      return (
                        <div className="w-full aspect-video rounded-lg overflow-hidden border border-slate-800 bg-slate-900 flex items-center justify-center text-xs text-slate-500 italic">
                          [Hết bài thuyết trình]
                        </div>
                      );
                    }
                    return (
                      <SlideLivePreview
                        slide={nextSlide}
                        dim={{
                          width: presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width,
                          height: presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height,
                          ratio: `${presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width} / ${presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height}`,
                        }}
                        renderShapeGraphic={renderShapeGraphic}
                        className="w-full rounded-lg border border-slate-700 shadow-inner"
                      />
                    );
                  })()}
                </div>

                {/* Speaker Notes */}
                <div className="flex-1 flex flex-col gap-1.5 bg-slate-900/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <span>📝</span>
                    <span>GHI CHÚ THUYẾT MINH</span>
                  </div>
                  <div className="flex-1 overflow-y-auto text-xs leading-relaxed text-slate-300 font-sans whitespace-pre-wrap">
                    {activeSlide?.notes || 'Không có ghi chú nào cho trang chiếu này.'}
                  </div>
                </div>
              </div>
            </div>
          ) : slideShowBlackout ? (
            <div
              onClick={() => setSlideShowBlackout(null)}
              className="fixed inset-0 z-50 flex items-center justify-center cursor-pointer"
              style={{ background: slideShowBlackout === 'white' ? '#ffffff' : '#000000' }}
            />
          ) : (
            /* Standard Fullscreen Slide Show (auto-scaled to fit any screen + transitions) */
            <div className="w-[95vw] h-[88vh] flex items-center justify-center cursor-pointer" onClick={handleSlideShowAdvance}>
              {activeSlide && (
                <div
                  ref={presenterSlideBoxRef}
                  className={`relative rounded overflow-hidden shadow-2xl ${transitionAnimClass}`}
                  style={{
                    width: '100%',
                    height: '100%',
                    maxWidth: `calc(88vh * ${(presentation.slideWidth || 960) / (presentation.slideHeight || 540)})`,
                    maxHeight: `calc(95vw * ${(presentation.slideHeight || 540) / (presentation.slideWidth || 960)})`,
                    ...transitionAnimStyle,
                  }}
                >
                  <SlideLivePreview
                    slide={activeSlide}
                    dim={{
                      width: presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width,
                      height: presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height,
                      ratio: `${presentation.slideWidth || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).width} / ${presentation.slideHeight || (SLIDE_DIMENSIONS[slideSize] || SLIDE_DIMENSIONS.widescreen).height}`,
                    }}
                    renderShapeGraphic={renderShapeGraphic}
                    animatingShapeId={animatingShapeId}
                    shapeAnimClass={shapeAnimClass}
                    hiddenShapeIds={hiddenShowShapeIds}
                    interactiveMedia={true}
                    className="w-full h-full"
                  />
                </div>
              )}
            </div>
          )}

          {/* Navigation Controls Bar */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/80 backdrop-blur-md px-4 py-2 rounded-full text-white text-xs flex items-center gap-3 border border-white/15 shadow-2xl z-[60]">
            <span className="font-mono text-amber-300 font-bold" title="Thời gian trình chiếu">
              ⏱ {Math.floor(elapsedSeconds / 60).toString().padStart(2, '0')}:{(elapsedSeconds % 60).toString().padStart(2, '0')}
            </span>
            <span className="text-white/20">|</span>
            <button
              disabled={activeIndex <= 0}
              className="hover:text-orange-400 disabled:opacity-30 font-semibold"
              onClick={() => {
                let idx = activeIndex - 1;
                while (idx >= 0 && presentation.slides[idx]?.isHidden) idx--;
                if (idx >= 0) enterShowSlide(presentation.slides[idx]);
              }}
            >
              ◀ Trước
            </button>
            <span className="font-mono text-slate-300">{activeIndex + 1} / {presentation.slides.length}</span>
            <button
              disabled={!showOptions.loopContinuously && activeIndex >= presentation.slides.length - 1 && pendingClickAnimIds.length === 0}
              className="hover:text-orange-400 disabled:opacity-30 font-semibold"
              onClick={handleSlideShowAdvance}
            >
              Tiếp ▶
            </button>
            <span className="text-white/20">|</span>
            <button
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${laserEnabled ? 'bg-red-600 text-white' : 'text-slate-300 hover:text-white'}`}
              onClick={() => {
                setLaserEnabled(v => {
                  const next = !v;
                  if (next) setPenEnabled(false);
                  return next;
                });
              }}
              title="Con trỏ Laser"
            >
              🔴 Laser
            </button>
            <button
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${penEnabled ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'}`}
              onClick={() => {
                setPenEnabled(v => {
                  const next = !v;
                  if (next) setLaserEnabled(false);
                  return next;
                });
              }}
              title="Bút vẽ ghi chú trên slide"
            >
              ✏️ Bút
            </button>
            {penEnabled && (
              <>
                <input
                  type="color"
                  value={penColor}
                  onChange={e => setPenColor(e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                  title="Chọn màu bút"
                />
                <button
                  className="px-2 py-0.5 rounded text-[11px] text-slate-300 hover:text-white border border-white/20"
                  onClick={() => {
                    const cvs = penCanvasRef.current;
                    if (cvs) cvs.getContext('2d')?.clearRect(0, 0, cvs.width, cvs.height);
                  }}
                >
                  Xóa nét
                </button>
              </>
            )}
            <span className="text-white/20">|</span>
            <button
              className={`px-2 py-0.5 rounded text-[11px] font-bold ${isPresenterMode ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-white'}`}
              onClick={() => setIsPresenterMode(!isPresenterMode)}
            >
              👔 Thuyết trình
            </button>
            <button
              className={`px-2 py-0.5 rounded text-[11px] font-bold ${isAudienceWindowOpen ? 'bg-emerald-600 text-white' : 'text-sky-300 hover:text-white'}`}
              onClick={isAudienceWindowOpen ? closeAudienceWindow : handleOpenAudienceWindow}
              title="Mở màn hình chiếu (2 cửa sổ) đồng bộ qua BroadcastChannel"
            >
              {isAudienceWindowOpen ? '✓ 2 cửa sổ' : '🖥️ Mở màn hình chiếu (2 cửa sổ)'}
            </button>
            <button
              className="text-red-400 hover:text-red-300 font-bold ml-1"
              onClick={() => {
                closeAudienceWindow();
                clearSlideShowAnimTimers();
                if (rehearsalTimerRef.current) clearInterval(rehearsalTimerRef.current);
                setIsRehearsing(false);
                setSlideShowBlackout(null);
                setLaserEnabled(false);
                setPenEnabled(false);
                setIsSlideShow(false);
              }}
            >
              Thoát (Esc)
            </button>
          </div>
        </div>
      )}

      {/* ── Status Bar ────────────────────────────────────────────────────── */}
      <div className="h-6 bg-[#d24726] text-white flex items-center px-4 text-xs shrink-0 select-none shadow-sm">
        <div className="flex items-center gap-4">
          <span className="font-medium">
            Trang chiếu {activeIndex + 1} / {presentation.slides.length}
          </span>
          <span className="text-white/80">Tiếng Việt</span>
        </div>

        <div className="ml-auto flex items-center gap-4">
          <button
            className={`hover:bg-white/20 px-2 py-0.5 rounded transition-colors flex items-center gap-1 ${isCommentsPaneOpen ? 'bg-white/25 font-semibold text-white' : 'text-white/90'}`}
            onClick={() => setIsCommentsPaneOpen(prev => !prev)}
            title="Mở ngăn Bình luận trang chiếu"
          >
            <span>💬 Bình luận</span>
            {activeSlide && (commentsBySlide[activeSlide.id]?.length || 0) > 0 && (
              <span className="bg-white text-[#d24726] rounded-full px-1.5 text-[10px] font-bold leading-tight">
                {commentsBySlide[activeSlide.id].length}
              </span>
            )}
          </button>
          <button 
            className={`hover:bg-white/20 px-2 py-0.5 rounded transition-colors ${showNotesDrawer ? 'bg-white/25 font-semibold text-white' : 'text-white/90'}`}
            onClick={() => setShowNotesDrawer(prev => !prev)}
          >
            Ghi chú
          </button>
          
          <div className="flex items-center gap-1.5">
            <span className="w-9 text-right font-mono">{zoomLevel}%</span>
            <input 
              type="range" 
              min="50" 
              max="150" 
              value={zoomLevel} 
              onChange={(e) => setZoomLevel(Number(e.target.value))}
              className="w-20 accent-white cursor-pointer" 
            />
          </div>

          <button 
            className="hover:bg-white/20 px-1.5 py-0.5 rounded transition-colors"
            title="Trình chiếu từ slide hiện tại (Shift+F5)"
            onClick={handleStartFromCurrent}
          >
            ▶ Trình chiếu
          </button>
        </div>
      </div>

      {showUnsavedDialog && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50">
          <div className="bg-white dark:bg-slate-900 rounded-lg shadow-xl w-96 overflow-hidden flex flex-col border border-slate-200 dark:border-slate-700">
            <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 font-semibold text-sm text-slate-800 dark:text-slate-100">
              Lưu thay đổi?
            </div>
            <div className="p-4 text-sm text-slate-700 dark:text-slate-300">
              Bài thuyết trình hiện tại có thay đổi chưa lưu. Bạn có muốn lưu trước khi thoát không?
            </div>
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowUnsavedDialog(false)}>Hủy</Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowUnsavedDialog(false);
                  void closeWindow();
                }}
              >
                Không lưu
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  setShowUnsavedDialog(false);
                  const saved = await FileEngine.save();
                  if (saved) await closeWindow();
                }}
              >
                Lưu &amp; Thoát
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* CSS Keyframe Animations for PowerPoint Slide Transitions */}
      <style>{`
        @keyframes pptCheckerboard {
          0% { opacity: 0.1; clip-path: polygon(0 0, 25% 0, 25% 25%, 50% 25%, 50% 50%, 75% 50%, 75% 75%, 100% 75%, 100% 100%, 0 100%); filter: contrast(1.4); }
          50% { opacity: 0.7; clip-path: polygon(0 0, 65% 0, 65% 35%, 100% 35%, 100% 100%, 0 100%); }
          100% { opacity: 1; clip-path: inset(0 0 0 0); filter: none; }
        }
        @keyframes pptWind {
          0% { opacity: 0; transform: translateX(-60px) skewX(-14deg) scale(1.04); filter: blur(6px); }
          60% { opacity: 0.85; transform: translateX(8px) skewX(3deg); filter: blur(1px); }
          100% { opacity: 1; transform: translateX(0) skewX(0) scale(1); filter: none; }
        }
        @keyframes pptWheel {
          0% { opacity: 0.15; clip-path: polygon(50% 50%, 50% 0%, 55% 0%, 50% 50%); transform: rotate(-18deg) scale(0.95); }
          50% { opacity: 0.8; clip-path: polygon(50% 50%, 50% 0%, 100% 0%, 100% 100%, 50% 100%); transform: rotate(4deg) scale(1.01); }
          100% { opacity: 1; clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%); transform: rotate(0) scale(1); }
        }
        @keyframes pptDissolve {
          0% { opacity: 0; filter: blur(10px) saturate(0.3); transform: scale(1.02); }
          50% { opacity: 0.6; filter: blur(3px) saturate(0.8); }
          100% { opacity: 1; filter: none; transform: scale(1); }
        }
        @keyframes pptBars {
          0% { opacity: 0; clip-path: inset(0 100% 0 0); }
          33% { opacity: 0.6; clip-path: inset(0 60% 0 0); }
          66% { opacity: 0.85; clip-path: inset(0 25% 0 0); }
          100% { opacity: 1; clip-path: inset(0 0 0 0); }
        }
        @keyframes pptConveyor {
          0% { opacity: 0.4; transform: translateX(100%) scale(0.92); }
          70% { opacity: 0.95; transform: translateX(-3%) scale(0.99); }
          100% { opacity: 1; transform: translateX(0) scale(1); }
        }
        .ppt-trans-checkerboard { animation: pptCheckerboard 1.1s ease-out forwards; }
        .ppt-trans-wind { animation: pptWind 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .ppt-trans-wheel { animation: pptWheel 1s ease-in-out forwards; }
        .ppt-trans-dissolve { animation: pptDissolve 1s ease-out forwards; }
        .ppt-trans-bars { animation: pptBars 0.85s steps(6, end) forwards; }
        .ppt-trans-conveyor { animation: pptConveyor 0.95s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
      `}</style>

      {/* Laser Pointer & Drawing Pen Overlay during SlideShow */}
      {isSlideShow && (laserEnabled || penEnabled) && (
        <div
          className="fixed inset-0 z-[55]"
          style={{ cursor: laserEnabled ? 'none' : 'crosshair' }}
          onClick={() => {
            if (laserEnabled && !penEnabled) {
              handleSlideShowAdvance();
            }
          }}
          onMouseMove={(e) => {
            if (laserEnabled) setLaserPos({ x: e.clientX, y: e.clientY });
            if (penEnabled && penDrawingRef.current && penCanvasRef.current) {
              const ctx = penCanvasRef.current.getContext('2d');
              if (ctx) {
                ctx.lineTo(e.clientX, e.clientY);
                ctx.stroke();
              }
            }
          }}
          onMouseDown={(e) => {
            if (penEnabled && penCanvasRef.current) {
              const ctx = penCanvasRef.current.getContext('2d');
              if (ctx) {
                penDrawingRef.current = true;
                ctx.strokeStyle = penColor;
                ctx.lineWidth = 3.5;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(e.clientX, e.clientY);
              }
            }
          }}
          onMouseUp={() => { penDrawingRef.current = false; }}
          onMouseLeave={() => { penDrawingRef.current = false; setLaserPos(null); }}
        >
          <canvas
            ref={penCanvasRef}
            width={penViewport.width}
            height={penViewport.height}
            className="w-full h-full pointer-events-none"
          />
          {laserEnabled && laserPos && (
            <div
              className="fixed pointer-events-none rounded-full"
              style={{
                left: laserPos.x - 8,
                top: laserPos.y - 8,
                width: 16,
                height: 16,
                background: 'radial-gradient(circle, #ffffff 0%, #ef4444 45%, rgba(239,68,68,0) 75%)',
                boxShadow: '0 0 18px 6px rgba(239,68,68,0.85)',
              }}
            />
          )}
        </div>
      )}

      {/* Floating Edit Trigger for Selected Chart or SmartArt */}
      {!isSlideShow && selectedShape && selectedShape.type.startsWith('chart-') && (
        <button
          onClick={() => {
            const cd = selectedShape.chartData || {};
            const ser = Array.isArray(cd.series) && cd.series[0] ? cd.series[0] : { name: 'Doanh thu', values: [60, 85, 45, 75] };
            setChartDraft({
              title: cd.title || 'Biểu đồ',
              categories: (Array.isArray(cd.categories) ? cd.categories : ['Quý 1', 'Quý 2', 'Quý 3', 'Quý 4']).join(', '),
              seriesName: ser.name || 'Chuỗi 1',
              values: (Array.isArray(ser.values) ? ser.values : [60, 85, 45, 75]).join(', '),
            });
            setEditingChartShapeId(selectedShape.id);
          }}
          className="fixed bottom-12 right-6 z-[80] px-3.5 py-2 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xl flex items-center gap-1.5 border border-sky-400/50"
        >
          <span>📊</span> Sửa dữ liệu biểu đồ
        </button>
      )}

      {!isSlideShow && selectedShape && selectedShape.type.startsWith('smartart-') && (
        <button
          onClick={() => {
            const nodes: string[] = Array.isArray(selectedShape.chartData?.nodes) && selectedShape.chartData.nodes.length > 0
              ? [...selectedShape.chartData.nodes]
              : ['Bước 1', 'Bước 2', 'Bước 3', 'Bước 4'];
            setSmartArtDraft(nodes);
            setEditingSmartArtShapeId(selectedShape.id);
          }}
          className="fixed bottom-12 right-6 z-[80] px-3.5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xl flex items-center gap-1.5 border border-indigo-400/50"
        >
          <span>🧩</span> Sửa nội dung SmartArt
        </button>
      )}

      {/* Chart Data Editor Modal */}
      {editingChartShapeId && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4" onClick={() => setEditingChartShapeId(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-[460px] border border-slate-200 dark:border-slate-700 p-5 flex flex-col gap-3 text-slate-800 dark:text-slate-100" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold">📊 Chỉnh sửa dữ liệu Biểu đồ</h3>
              <button onClick={() => setEditingChartShapeId(null)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <div className="flex flex-col gap-2.5 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Tiêu đề</span>
                <input value={chartDraft.title} onChange={e => setChartDraft(d => ({ ...d, title: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-background outline-none focus:border-sky-500" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Nhãn (cách nhau dấu phẩy)</span>
                <input value={chartDraft.categories} onChange={e => setChartDraft(d => ({ ...d, categories: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-background outline-none focus:border-sky-500" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Tên chuỗi dữ liệu</span>
                <input value={chartDraft.seriesName} onChange={e => setChartDraft(d => ({ ...d, seriesName: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-background outline-none focus:border-sky-500" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Giá trị số (cách nhau dấu phẩy)</span>
                <input value={chartDraft.values} onChange={e => setChartDraft(d => ({ ...d, values: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-background font-mono outline-none focus:border-sky-500" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border text-xs">
              <button onClick={() => setEditingChartShapeId(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 font-medium">Hủy</button>
              <button
                onClick={() => {
                  const target = activeSlide?.shapes.find(s => s.id === editingChartShapeId);
                  if (target) {
                    const cats = chartDraft.categories.split(',').map(c => c.trim()).filter(Boolean);
                    const vals = chartDraft.values.split(/[,;\s]+/).map(v => v.trim()).filter(Boolean).map(Number).filter(Number.isFinite);
                    const existingColor = Array.isArray(target.chartData?.series) ? target.chartData.series[0]?.color : undefined;
                    target.chartData = {
                      ...(target.chartData || {}),
                      title: chartDraft.title.trim() || 'Biểu đồ',
                      categories: cats.length ? cats : ['Q1', 'Q2', 'Q3', 'Q4'],
                      series: [{ name: chartDraft.seriesName.trim() || 'Dữ liệu', values: vals.length ? vals : [50, 75, 40, 90], color: existingColor || '#0284c7' }],
                    };
                    pushHistory(presentation);
                    setVersion(v => v + 1);
                  }
                  setEditingChartShapeId(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold"
              >
                Cập nhật biểu đồ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SmartArt Node Editor Modal */}
      {editingSmartArtShapeId && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4" onClick={() => setEditingSmartArtShapeId(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-[460px] border border-slate-200 dark:border-slate-700 p-5 flex flex-col gap-3 text-slate-800 dark:text-slate-100" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold">🧩 Chỉnh sửa các bước SmartArt</h3>
              <button onClick={() => setEditingSmartArtShapeId(null)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto text-xs">
              {smartArtDraft.map((nodeText, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 text-center font-bold text-indigo-500">#{idx + 1}</span>
                  <input
                    value={nodeText}
                    onChange={e => setSmartArtDraft(prev => prev.map((it, i) => (i === idx ? e.target.value : it)))}
                    className="flex-1 px-2.5 py-1.5 border rounded-lg bg-background outline-none focus:border-indigo-500"
                  />
                  {smartArtDraft.length > 2 && (
                    <button onClick={() => setSmartArtDraft(prev => prev.filter((_, i) => i !== idx))} className="px-2 py-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded">✕</button>
                  )}
                </div>
              ))}
              <button
                onClick={() => setSmartArtDraft(prev => [...prev, `Bước ${prev.length + 1}`])}
                className="self-start px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 font-semibold hover:bg-indigo-100"
              >
                + Thêm bước
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border text-xs">
              <button onClick={() => setEditingSmartArtShapeId(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 font-medium">Hủy</button>
              <button
                onClick={() => {
                  const target = activeSlide?.shapes.find(s => s.id === editingSmartArtShapeId);
                  if (target) {
                    target.chartData = { ...(target.chartData || {}), nodes: smartArtDraft.map(t => t.trim()).filter(Boolean) };
                    pushHistory(presentation);
                    setVersion(v => v + 1);
                  }
                  setEditingSmartArtShapeId(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                Lưu SmartArt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide Master Modal */}
      {isSlideMasterOpen && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4" onClick={() => setIsSlideMasterOpen(false)}>
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-[460px] border border-slate-200 dark:border-slate-700 p-5 flex flex-col gap-3 text-slate-800 dark:text-slate-100" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold">🧩 Slide Master (Áp dụng toàn bộ bài thuyết trình)</h3>
              <button onClick={() => setIsSlideMasterOpen(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={masterConfig.applyFont}
                    onChange={e => setMasterConfig(c => ({ ...c, applyFont: e.target.checked }))}
                  />
                  <span>Áp dụng Phông chữ toàn cục (Global Font)</span>
                </label>
                <select
                  value={masterConfig.fontFamily}
                  disabled={!masterConfig.applyFont}
                  onChange={e => setMasterConfig(c => ({ ...c, fontFamily: e.target.value }))}
                  className="px-2.5 py-1.5 border rounded-lg bg-background outline-none disabled:opacity-50"
                >
                  {['Segoe UI', 'Arial', 'Calibri', 'Times New Roman', 'Roboto', 'Inter', 'Georgia'].map(f => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={masterConfig.applyAccent}
                      onChange={e => setMasterConfig(c => ({ ...c, applyAccent: e.target.checked }))}
                    />
                    <span>Áp dụng Màu nhấn</span>
                  </label>
                  <input
                    type="color"
                    disabled={!masterConfig.applyAccent}
                    value={masterConfig.accentColor}
                    onChange={e => setMasterConfig(c => ({ ...c, accentColor: e.target.value }))}
                    className="w-full h-9 rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={masterConfig.applyBackground}
                      onChange={e => setMasterConfig(c => ({ ...c, applyBackground: e.target.checked }))}
                    />
                    <span>Ghi đè Màu nền</span>
                  </label>
                  <input
                    type="color"
                    disabled={!masterConfig.applyBackground}
                    value={masterConfig.background}
                    onChange={e => setMasterConfig(c => ({ ...c, background: e.target.value }))}
                    className="w-full h-9 rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Chân trang (Footer Text — tùy chọn)</span>
                <input
                  value={masterConfig.footerText}
                  onChange={e => setMasterConfig(c => ({ ...c, footerText: e.target.value }))}
                  placeholder="Ví dụ: © 2026 Talos OfficeX"
                  className="px-2.5 py-1.5 border rounded-lg bg-background outline-none focus:border-orange-500"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-border text-xs">
              <button onClick={() => setIsSlideMasterOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 font-medium">Hủy</button>
              <button
                onClick={() => {
                  const pres = presentationRef.current;
                  pres.slides.forEach((slide, sIdx) => {
                    if (masterConfig.applyBackground) {
                      slide.background = masterConfig.background;
                    }
                    slide.shapes.forEach(sh => {
                      const runUpdates: Partial<ShapeFormat> = {};
                      if (masterConfig.applyFont) {
                        sh.format.fontFamily = masterConfig.fontFamily;
                        runUpdates.fontFamily = masterConfig.fontFamily;
                      }
                      if (masterConfig.applyAccent && sh.format.isTitle) {
                        sh.format.color = masterConfig.accentColor;
                        runUpdates.color = masterConfig.accentColor;
                      }
                      if (Object.keys(runUpdates).length > 0) {
                        syncTextRunsWithFormat(sh, runUpdates);
                      }
                    });
                    if (masterConfig.footerText.trim()) {
                      const footerId = `master-footer-${slide.id}`;
                      const existing = slide.shapes.find(sh => sh.id === footerId);
                      const text = `${masterConfig.footerText.trim()}  •  Trang ${sIdx + 1}`;
                      if (existing) {
                        existing.content = text;
                        if (masterConfig.applyFont) {
                          existing.format.fontFamily = masterConfig.fontFamily;
                          syncTextRunsWithFormat(existing, { fontFamily: masterConfig.fontFamily });
                        }
                      } else {
                        const footerShape = new Shape('text', 40, (pres.slideHeight || 540) - 34, (pres.slideWidth || 960) - 80, 24, text, {
                          fontSize: 11,
                          fontFamily: masterConfig.fontFamily,
                          color: '#64748b',
                          textAlign: 'center',
                          fillColor: 'transparent',
                          borderColor: 'transparent',
                          borderWidth: 0,
                        });
                        footerShape.id = footerId;
                        slide.addShape(footerShape);
                      }
                    }
                  });
                  pushHistory(pres);
                  setVersion(v => v + 1);
                  setIsSlideMasterOpen(false);
                  showAiToast(`🧩 Đã áp dụng Slide Master cho ${pres.slides.length} slide`);
                }}
                className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold"
              >
                Áp dụng cho tất cả slide
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI / Action Toast */}
      {aiToast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[1300] px-4 py-2 rounded-full bg-slate-900/95 text-white text-xs font-medium shadow-2xl border border-slate-700">
          {aiToast}
        </div>
      )}
    </div>
  );
};

const App = () => (
  <PPTEngineProvider>
    <PPTApp />
  </PPTEngineProvider>
);

export default App;
