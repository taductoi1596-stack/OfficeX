import type { ExcelSheetData, SlideItem } from '../types';
import { colIndexToLetter, formatCellDisplay } from './formula';

const SAFE_IMG_DATA_URL_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_ALIGN_SET = new Set(['left', 'center', 'right']);
const SAFE_COLOR_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|rgb\(\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*\))$/i;

function sanitizeAlign(raw?: string): 'left' | 'center' | 'right' | null {
  const val = String(raw ?? '').trim().toLowerCase();
  return SAFE_ALIGN_SET.has(val) ? (val as 'left' | 'center' | 'right') : null;
}

function sanitizeColor(raw?: string): string | null {
  const val = String(raw ?? '').trim();
  return SAFE_COLOR_RE.test(val) ? val : null;
}

function sanitizeGradient(raw?: string): string | null {
  const val = String(raw ?? '').trim();
  if (!val) return null;
  if (/["'<>\\;]/.test(val)) return null;
  if (/url\s*\(|expression\s*\(|javascript:|data:|vbscript:/i.test(val)) return null;
  if (!/^linear-gradient\((?:[a-z0-9#%,.\s()-]+)\)$/i.test(val)) return null;
  let depth = 0;
  for (let i = 0; i < val.length; i++) {
    const ch = val[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth < 0) return null;
      if (depth === 0 && i !== val.length - 1) return null;
    }
  }
  return depth === 0 ? val : null;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrintableShell(title: string, bodyContent: string): string {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 12pt;
      line-height: 1.55;
    }
    h1 { font-size: 19pt; color: #1e3a8a; margin: 0 0 8pt; }
    h2 { font-size: 14pt; color: #0f172a; margin: 12pt 0 6pt; }
    p { margin: 0 0 6pt; }
    table { width: 100%; border-collapse: collapse; margin: 8pt 0; font-size: 9.5pt; }
    th, td { border: 1px solid #cbd5e1; padding: 5pt 6pt; text-align: left; vertical-align: top; word-break: break-word; }
    th { background: #f1f5f9; font-weight: 700; }
    img { max-width: 100%; height: auto; border-radius: 4px; }
    blockquote { border-left: 3px solid #3b82f6; padding-left: 10pt; color: #475569; margin: 8pt 0; font-style: italic; }
    .print-doc-title {
      font-size: 10pt;
      color: #64748b;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6pt;
      margin-bottom: 12pt;
      display: flex;
      justify-content: space-between;
    }
    .slide-print-page {
      page-break-after: always;
      break-after: page;
      border-radius: 10px;
      padding: 28pt;
      margin-bottom: 16pt;
      min-height: 135mm;
      color: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: center;
      position: relative;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .slide-print-page:last-child { page-break-after: auto; break-after: auto; }
    .slide-accent { width: 48pt; height: 4pt; border-radius: 2pt; margin-bottom: 14pt; }
    .slide-title { font-size: 22pt; font-weight: 800; margin: 0 0 10pt; color: #ffffff; }
    .slide-body { font-size: 13pt; white-space: pre-line; color: #e2e8f0; line-height: 1.6; }
    .slide-two-col { display: flex; gap: 18pt; }
    .slide-two-col > div { flex: 1; }
    .slide-num { position: absolute; right: 16pt; bottom: 12pt; font-size: 9pt; color: rgba(255,255,255,0.65); }
    .slide-img { max-height: 60mm; margin-top: 12pt; object-fit: contain; }
  </style>
</head>
<body>${bodyContent}</body>
</html>`;
}

export function buildWordPrintableHtml(title: string, sanitizedHtml: string): string {
  const header = `<div class="print-doc-title"><span><strong>${escapeHtml(title)}</strong></span><span>Talos Office</span></div>`;
  return buildPrintableShell(title, `${header}${sanitizedHtml}`);
}

export function buildExcelPrintableHtml(
  title: string,
  sheet: ExcelSheetData,
  computedGrid: string[][],
): string {
  const rows = sheet.rows || [];
  let maxRow = 0;
  let maxCol = 0;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < (rows[r]?.length || 0); c++) {
      const val = (computedGrid[r]?.[c] ?? rows[r]?.[c] ?? '').trim();
      if (val) {
        if (r + 1 > maxRow) maxRow = r + 1;
        if (c + 1 > maxCol) maxCol = c + 1;
      }
    }
  }
  maxRow = Math.max(1, maxRow);
  maxCol = Math.max(1, maxCol);

  const thead = `<tr><th style="width:28px">#</th>${Array.from({ length: maxCol }, (_, c) => `<th>${colIndexToLetter(c)}</th>`).join('')}</tr>`;
  const tbody = Array.from({ length: maxRow }, (_, r) => {
    const tds = Array.from({ length: maxCol }, (_, c) => {
      const val = computedGrid[r]?.[c] ?? rows[r]?.[c] ?? '';
      const styleKey = `${r}:${c}`;
      const st = sheet.cellStyles?.[styleKey];
      const css: string[] = [];
      if (st?.bold || (r === 0 && val)) css.push('font-weight:700');
      const safeAlign = sanitizeAlign(st?.align);
      if (safeAlign) css.push(`text-align:${safeAlign}`);
      const safeBg = sanitizeColor(st?.bgColor);
      if (safeBg) css.push(`background:${safeBg}`);
      const safeColor = sanitizeColor(st?.textColor);
      if (safeColor) css.push(`color:${safeColor}`);
      return `<td style="${escapeHtml(css.join(';'))}">${escapeHtml(formatCellDisplay(val, st?.format))}</td>`;
    }).join('');
    return `<tr><th>${r + 1}</th>${tds}</tr>`;
  }).join('');

  const body = `<div class="print-doc-title"><span><strong>${escapeHtml(title)}</strong> — ${escapeHtml(sheet.name)}</span><span>Talos Office</span></div><table><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
  return buildPrintableShell(`${title} - ${sheet.name}`, body);
}

export function buildSlidesPrintableHtml(title: string, slides: SlideItem[]): string {
  const pages = slides
    .map((sl, idx) => {
      const safeBgColor = sanitizeColor(sl.bgColor) || '#0f172a';
      const safeAccent = sanitizeColor(sl.accentColor) || '#f97316';
      const bg = sanitizeGradient(sl.bgGradient) || `linear-gradient(135deg, ${safeBgColor}, #020617)`;
      const layout = sl.layout || 'bullets';
      const safeImg = sl.imageDataUrl && SAFE_IMG_DATA_URL_RE.test(sl.imageDataUrl)
        ? `<img class="slide-img" src="${escapeHtml(sl.imageDataUrl)}" alt="" />`
        : '';

      let content = '';
      if (layout === 'two-column') {
        content = `<div class="slide-two-col"><div class="slide-body">${escapeHtml(sl.body)}</div><div class="slide-body">${escapeHtml(sl.bodyRight || '')}</div></div>${safeImg}`;
      } else if (layout === 'quote') {
        content = `<div class="slide-body" style="${escapeHtml(`font-size:17pt;font-style:italic;border-left:4px solid ${safeAccent};padding-left:14pt`)}">&ldquo;${escapeHtml(sl.body)}&rdquo;</div>${safeImg}`;
      } else {
        content = `<div class="slide-body">${escapeHtml(sl.body)}</div>${safeImg}`;
      }

      return `<section class="slide-print-page" style="${escapeHtml(`background:${bg}`)}">
        <div class="slide-accent" style="${escapeHtml(`background:${safeAccent}`)}"></div>
        <h2 class="slide-title">${escapeHtml(sl.title || `Slide ${idx + 1}`)}</h2>
        ${content}
        <span class="slide-num">${idx + 1} / ${slides.length}</span>
      </section>`;
    })
    .join('');

  return buildPrintableShell(title, pages);
}

export function printHtmlDocument(title: string, fullHtml: string): 'native' | 'web' {
  if (typeof window !== 'undefined' && window.TalosNative?.printHtml) {
    window.TalosNative.printHtml(title || 'TalosDocument', fullHtml);
    return 'native';
  }

  // Web / desktop preview fallback using an isolated hidden iframe
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument || win?.document;
  if (doc && win) {
    doc.open();
    doc.write(fullHtml);
    doc.close();
    window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 2000);
      }
    }, 250);
  } else {
    iframe.remove();
    window.print();
  }
  return 'web';
}
