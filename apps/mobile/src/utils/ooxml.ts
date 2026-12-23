import JSZip from 'jszip';
import type { ExcelSheetData, SlideItem } from '../types';
import { colIndexToLetter, evaluateCellValue } from './formula';

// Strip XML 1.0 illegal control characters before escaping
function xmlEsc(s: string): string {
  return String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function hexColor(raw: string | undefined, fallback: string): string {
  const s = String(raw || '').trim();
  const m6 = s.match(/#?([0-9a-f]{6})$/i);
  if (m6) return m6[1].toUpperCase();
  const m3 = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (m3) return `${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`.toUpperCase();
  return fallback;
}

function sanitizeSheetName(name: string, index: number, used: Set<string>): string {
  let base = (name || `Sheet${index + 1}`)
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/^'+|'+$/g, '')
    .trim()
    .slice(0, 28);
  if (!base || base.toLowerCase() === 'history') base = `Sheet${index + 1}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 25)}_${suffix++}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function checkXmlParseError(doc: Document, label: string) {
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`Tệp ${label} bị lỗi cấu trúc XML.`);
  }
}

function resolveZipPath(baseDir: string, rawTarget: string): string {
  const normTarget = String(rawTarget || '').replace(/\\/g, '/').trim();
  const parts = (normTarget.startsWith('/') ? normTarget.slice(1) : `${baseDir}/${normTarget}`).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

// ── DOCX Import / Export (preserves nested tables, colspan, fontSize, lists) ─
interface RunFmt {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  halfPtSize?: number;
}

function buildRunXml(text: string, fmt: RunFmt): string {
  if (!text) return '';
  const props: string[] = [];
  if (fmt.bold) props.push('<w:b/>');
  if (fmt.italic) props.push('<w:i/>');
  if (fmt.underline) props.push('<w:u w:val="single"/>');
  if (fmt.color) props.push(`<w:color w:val="${fmt.color}"/>`);
  if (fmt.halfPtSize && Number.isFinite(fmt.halfPtSize)) {
    props.push(`<w:sz w:val="${Math.max(12, Math.min(144, Math.round(fmt.halfPtSize)))}"/>`);
  }
  const rPr = props.length ? `<w:rPr>${props.join('')}</w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

function collectInlineRuns(node: Node, inherited: RunFmt): string[] {
  const runs: string[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const t = node.textContent || '';
    if (t) runs.push(buildRunXml(t, inherited));
    return runs;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return runs;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    runs.push('<w:r><w:br/></w:r>');
    return runs;
  }
  const nextFmt: RunFmt = { ...inherited };
  if (tag === 'strong' || tag === 'b' || el.style?.fontWeight === 'bold' || Number(el.style?.fontWeight) >= 600) {
    nextFmt.bold = true;
  }
  if (tag === 'em' || tag === 'i' || el.style?.fontStyle === 'italic') {
    nextFmt.italic = true;
  }
  if (tag === 'u' || el.style?.textDecoration?.includes('underline')) {
    nextFmt.underline = true;
  }
  if (el.style?.color) {
    const rgb = el.style.color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/i);
    if (rgb) {
      nextFmt.color = [rgb[1], rgb[2], rgb[3]]
        .map((x) => parseInt(x, 10).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    } else if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(el.style.color.trim())) {
      nextFmt.color = hexColor(el.style.color, '0F172A');
    }
  }
  if (el.style?.fontSize) {
    const px = parseFloat(el.style.fontSize);
    if (Number.isFinite(px) && px > 0) {
      nextFmt.halfPtSize = px * 1.5; // px -> half-points
    }
  }
  el.childNodes.forEach((child) => runs.push(...collectInlineRuns(child, nextFmt)));
  return runs;
}

function alignXml(el: HTMLElement): string {
  const align = (el.style?.textAlign || '').toLowerCase();
  if (align === 'center' || align === 'right' || align === 'both' || align === 'justify') {
    return `<w:jc w:val="${align === 'justify' ? 'both' : align}"/>`;
  }
  return '';
}

function getDirectTableRows(tableEl: HTMLElement): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = [];
  Array.from(tableEl.children).forEach((child) => {
    const tag = child.tagName.toLowerCase();
    if (tag === 'tr') {
      rows.push(child as HTMLTableRowElement);
    } else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
      Array.from(child.children).forEach((gc) => {
        if (gc.tagName.toLowerCase() === 'tr') rows.push(gc as HTMLTableRowElement);
      });
    }
  });
  return rows;
}

function nodeToOoxmlBlocks(node: Node): string[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const t = (node.textContent || '').trim();
    return t ? [`<w:p>${buildRunXml(t, {})}</w:p>`] : [];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'table') {
    const trElements = getDirectTableRows(el);
    let maxCols = 1;
    const trs: string[] = [];
    // Track active vertical merges (rowspan) per column
    const activeRowSpans: Array<{ remaining: number; colSpan: number }> = [];

    for (const tr of trElements) {
      const cellEls = Array.from(tr.children).filter((c) => {
        const ct = c.tagName.toLowerCase();
        return ct === 'td' || ct === 'th';
      }) as HTMLTableCellElement[];
      if (cellEls.length === 0) continue;

      const cells: string[] = [];
      let colCursor = 0;
      let cellIdx = 0;

      const emitContinuationAt = () => {
        while (activeRowSpans[colCursor] && activeRowSpans[colCursor].remaining > 0) {
          const span = activeRowSpans[colCursor];
          const gs = span.colSpan > 1 ? `<w:gridSpan w:val="${span.colSpan}"/>` : '';
          cells.push(`<w:tc><w:tcPr>${gs}<w:vMerge/></w:tcPr><w:p/></w:tc>`);
          span.remaining -= 1;
          colCursor += span.colSpan;
        }
      };

      while (cellIdx < cellEls.length) {
        emitContinuationAt();
        const cell = cellEls[cellIdx++];
        const isHeader = cell.tagName.toLowerCase() === 'th';
        const colSpan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
        const rowSpan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);
        const tcPrParts: string[] = [];
        if (colSpan > 1) tcPrParts.push(`<w:gridSpan w:val="${colSpan}"/>`);
        if (rowSpan > 1) {
          tcPrParts.push('<w:vMerge w:val="restart"/>');
          activeRowSpans[colCursor] = { remaining: rowSpan - 1, colSpan };
        }
        if (isHeader) tcPrParts.push('<w:shd w:val="clear" w:fill="F1F5F9"/>');

        const hasBlockChild = Array.from(cell.children).some((c) =>
          ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'table'].includes(c.tagName.toLowerCase()),
        );
        const cellBlocks = hasBlockChild
          ? Array.from(cell.childNodes).flatMap((ch) => nodeToOoxmlBlocks(ch))
          : [`<w:p>${collectInlineRuns(cell, isHeader ? { bold: true } : {}).join('')}</w:p>`];
        const content = cellBlocks.length > 0 ? cellBlocks.join('') : '<w:p/>';
        cells.push(`<w:tc><w:tcPr>${tcPrParts.join('')}</w:tcPr>${content}</w:tc>`);
        colCursor += colSpan;
      }
      emitContinuationAt();

      if (colCursor > maxCols) maxCols = colCursor;
      trs.push(`<w:tr>${cells.join('')}</w:tr>`);
    }

    if (trs.length === 0) return [];
    const colWidth = Math.max(1200, Math.floor(9000 / maxCols));
    const gridCols = Array.from({ length: maxCols }, () => `<w:gridCol w:w="${colWidth}"/>`).join('');
    return [
      `<w:tbl><w:tblPr><w:tblBorders>` +
        `<w:top w:val="single" w:sz="4" w:color="CBD5E1"/>` +
        `<w:left w:val="single" w:sz="4" w:color="CBD5E1"/>` +
        `<w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>` +
        `<w:right w:val="single" w:sz="4" w:color="CBD5E1"/>` +
        `<w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/>` +
        `<w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/>` +
        `</w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${trs.join('')}</w:tbl>`,
    ];
  }

  if (tag === 'ul' || tag === 'ol') {
    const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
    const collectNestedLists = (root: Element): Element[] => {
      const found: Element[] = [];
      Array.from(root.children).forEach((ch) => {
        const ct = ch.tagName.toLowerCase();
        if (ct === 'ul' || ct === 'ol') {
          found.push(ch);
        } else {
          found.push(...collectNestedLists(ch));
        }
      });
      return found;
    };
    return items.flatMap((li, i) => {
      const bullet = tag === 'ol' ? `${i + 1}. ` : '• ';
      const nestedLists = collectNestedLists(li);
      const inlineClone = li.cloneNode(true) as HTMLElement;
      inlineClone.querySelectorAll('ul, ol').forEach((n) => n.remove());
      const runs = [buildRunXml(bullet, {}), ...collectInlineRuns(inlineClone, {})].join('');
      return [
        `<w:p><w:pPr><w:ind w:left="360"/></w:pPr>${runs}</w:p>`,
        ...nestedLists.flatMap((nl) => nodeToOoxmlBlocks(nl)),
      ];
    });
  }

  if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
    const style = tag === 'h1' ? 'Heading1' : 'Heading2';
    const runs = collectInlineRuns(el, { bold: true }).join('');
    return [`<w:p><w:pPr><w:pStyle w:val="${style}"/>${alignXml(el)}</w:pPr>${runs}</w:p>`];
  }

  if (tag === 'p' || tag === 'div') {
    const hasBlockChild = Array.from(el.children).some((c) =>
      ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'table'].includes(c.tagName.toLowerCase()),
    );
    if (hasBlockChild) {
      const out: string[] = [];
      el.childNodes.forEach((ch) => out.push(...nodeToOoxmlBlocks(ch)));
      return out;
    }
    const runs = collectInlineRuns(el, {}).join('');
    const jc = alignXml(el);
    return [`<w:p>${jc ? `<w:pPr>${jc}</w:pPr>` : ''}${runs}</w:p>`];
  }

  const runs = collectInlineRuns(el, {}).join('');
  return runs ? [`<w:p>${runs}</w:p>`] : [];
}

export async function exportWordToDocxBase64(title: string, html: string): Promise<string> {
  const tmp = new DOMParser().parseFromString(html, 'text/html').body;
  const blocks: string[] = [];
  tmp.childNodes.forEach((node) => blocks.push(...nodeToOoxmlBlocks(node)));
  if (blocks.length === 0) {
    blocks.push(`<w:p>${buildRunXml(title || 'Talos Document', { bold: true })}</w:p>`);
  }

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="36"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="28"/></w:rPr></w:style>
</w:styles>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${blocks.join('')}<w:sectPr/></w:body>
</w:document>`,
  );

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ToBase64(bytes);
}

function isToggleOn(el: Element, localName: string): boolean {
  const found = el.getElementsByTagNameNS('*', localName)[0];
  if (!found) return false;
  const val = (found.getAttribute('w:val') ?? found.getAttribute('val') ?? '').toLowerCase();
  return val !== '0' && val !== 'false';
}

function renderDocxParagraphHtml(p: Element): string {
  const styleEl = p.getElementsByTagNameNS('*', 'pStyle')[0];
  const pStyle = styleEl?.getAttribute('w:val') || styleEl?.getAttribute('val') || '';
  const runs = Array.from(p.getElementsByTagNameNS('*', 'r'));
  const inner = runs
    .map((r) => {
      const parts: string[] = [];
      Array.from(r.childNodes).forEach((ch) => {
        const ln = (ch as Element).localName;
        if (ln === 't') parts.push(xmlEsc(ch.textContent || ''));
        else if (ln === 'br') parts.push('<br/>');
      });
      if (parts.length === 0) return '';
      let out = parts.join('');
      if (isToggleOn(r, 'b')) out = `<strong>${out}</strong>`;
      if (isToggleOn(r, 'i')) out = `<em>${out}</em>`;
      if (isToggleOn(r, 'u')) out = `<u>${out}</u>`;
      return out;
    })
    .join('');
  if (!inner.trim()) return '';
  if (/Heading1|Title/i.test(pStyle)) return `<h1>${inner}</h1>`;
  if (/Heading2/i.test(pStyle)) return `<h2>${inner}</h2>`;
  return `<p>${inner}</p>`;
}

export async function importDocxToHtml(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('Tệp DOCX không hợp lệ (thiếu word/document.xml).');
  const xmlText = await docFile.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  checkXmlParseError(doc, 'DOCX');

  const body = doc.getElementsByTagNameNS('*', 'body')[0];
  if (!body) return '<p></p>';

  const htmlBlocks: string[] = [];
  Array.from(body.childNodes).forEach((node) => {
    const ln = (node as Element).localName;
    if (ln === 'p') {
      const h = renderDocxParagraphHtml(node as Element);
      if (h) htmlBlocks.push(h);
    } else if (ln === 'tbl') {
      const rowsHtml = Array.from((node as Element).childNodes)
        .filter((r) => (r as Element).localName === 'tr')
        .map((tr) => {
          const cellsHtml = Array.from((tr as Element).childNodes)
            .filter((c) => (c as Element).localName === 'tc')
            .map((tc) => {
              const pHtml = Array.from((tc as Element).childNodes)
                .filter((p) => (p as Element).localName === 'p')
                .map((p) => renderDocxParagraphHtml(p as Element))
                .join('');
              return `<td>${pHtml || ''}</td>`;
            })
            .join('');
          return `<tr>${cellsHtml}</tr>`;
        })
        .join('');
      if (rowsHtml) htmlBlocks.push(`<table><tbody>${rowsHtml}</tbody></table>`);
    }
  });

  return htmlBlocks.join('\n') || '<p></p>';
}

// ── XLSX / CSV Import / Export (Multi-sheet + leading zeros + rels order) ──
const XLSX_NUM_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i;

export async function exportExcelToXlsxBase64(sheetsInput: ExcelSheetData | ExcelSheetData[]): Promise<string> {
  const sheets = Array.isArray(sheetsInput) ? sheetsInput : [sheetsInput];
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [['']] }];
  const usedNames = new Set<string>();
  const zip = new JSZip();

  const sheetOverrides: string[] = [];
  const wbSheets: string[] = [];
  const wbRels: string[] = [];

  safeSheets.forEach((sheet, sIdx) => {
    const sheetNum = sIdx + 1;
    const cleanName = sanitizeSheetName(sheet.name, sIdx, usedNames);
    sheetOverrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    );
    wbSheets.push(`<sheet name="${xmlEsc(cleanName)}" sheetId="${sheetNum}" r:id="rId${sheetNum}"/>`);
    wbRels.push(
      `<Relationship Id="rId${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`,
    );

    const rowsXml = sheet.rows
      .map((row, rIdx) => {
        const cells = row
          .map((raw, cIdx) => {
            if (!raw) return '';
            const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
            if (raw.startsWith('=')) {
              const val = evaluateCellValue(sheet.rows, rIdx, cIdx);
              const isNum = XLSX_NUM_RE.test(val.trim());
              return `<c r="${ref}"><f>${xmlEsc(raw.slice(1))}</f>${isNum ? `<v>${val.trim()}</v>` : ''}</c>`;
            }
            // Preserve leading zeros (phone numbers, bank accounts like 0869041596, tax IDs) as strings
            if (XLSX_NUM_RE.test(raw.trim())) {
              return `<c r="${ref}"><v>${raw.trim()}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(raw)}</t></is></c>`;
          })
          .filter(Boolean)
          .join('');
        return cells ? `<row r="${rIdx + 1}">${cells}</row>` : '';
      })
      .filter(Boolean)
      .join('');

    zip.file(
      `xl/worksheets/sheet${sheetNum}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`,
    );
  });

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheetOverrides.join('\n  ')}
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels.join('')}</Relationships>`,
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheets.join('')}</sheets>
</workbook>`,
  );

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ToBase64(bytes);
}

export async function importXlsxToSheets(buffer: ArrayBuffer): Promise<ExcelSheetData[]> {
  const MAX_ROWS = 500;
  const MAX_COLS = 50;
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // Shared strings
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssDoc = parser.parseFromString(await ssFile.async('text'), 'application/xml');
    checkXmlParseError(ssDoc, 'XLSX sharedStrings');
    Array.from(ssDoc.getElementsByTagNameNS('*', 'si')).forEach((si) => {
      const txt = Array.from(si.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent || '')
        .join('');
      sharedStrings.push(txt);
    });
  }

  // Resolve exact sheet names & targets via workbook.xml + workbook.xml.rels
  const relTargets = new Map<string, string>();
  const wbRelsFile = zip.file('xl/_rels/workbook.xml.rels');
  if (wbRelsFile) {
    const relDoc = parser.parseFromString(await wbRelsFile.async('text'), 'application/xml');
    checkXmlParseError(relDoc, 'XLSX workbook.xml.rels');
    Array.from(relDoc.getElementsByTagNameNS('*', 'Relationship')).forEach((rel) => {
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      if (id && target) {
        relTargets.set(id, resolveZipPath('xl', target));
      }
    });
  }

  let sheetEntries: Array<{ name: string; path: string }> = [];
  const wbFile = zip.file('xl/workbook.xml');
  if (wbFile) {
    const wbDoc = parser.parseFromString(await wbFile.async('text'), 'application/xml');
    checkXmlParseError(wbDoc, 'XLSX workbook');
    Array.from(wbDoc.getElementsByTagNameNS('*', 'sheet')).forEach((sh, idx) => {
      const name = sh.getAttribute('name') || `Sheet${idx + 1}`;
      const rId = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '';
      const targetPath = relTargets.get(rId);
      if (targetPath && zip.file(targetPath)) {
        sheetEntries.push({ name, path: targetPath });
      }
    });
  }

  if (sheetEntries.length === 0) {
    const fallbackFiles = Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = parseInt(a.match(/sheet(\d+)/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/sheet(\d+)/i)?.[1] || '0', 10);
        return na - nb;
      });
    sheetEntries = fallbackFiles.map((path, i) => ({ name: `Sheet${i + 1}`, path }));
  }

  if (sheetEntries.length === 0) throw new Error('Tệp XLSX không chứa sheet nào.');

  const result: ExcelSheetData[] = [];
  for (const entry of sheetEntries) {
    const sXml = await zip.file(entry.path)!.async('text');
    const sDoc = parser.parseFromString(sXml, 'application/xml');
    checkXmlParseError(sDoc, `XLSX ${entry.name}`);
    const cells: Array<{ r: number; c: number; val: string }> = [];
    let maxRow = 20;
    let maxCol = 8;

    Array.from(sDoc.getElementsByTagNameNS('*', 'row')).forEach((rowEl) => {
      const rAttr = parseInt(rowEl.getAttribute('r') || '0', 10) - 1;
      Array.from(rowEl.getElementsByTagNameNS('*', 'c')).forEach((cEl) => {
        const ref = cEl.getAttribute('r') || '';
        const m = ref.match(/^([A-Z]+)(\d+)$/i);
        if (!m) return;
        let col = 0;
        for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
        col -= 1;
        const row = rAttr >= 0 ? rAttr : parseInt(m[2], 10) - 1;
        if (row >= MAX_ROWS || col >= MAX_COLS) return;
        if (row + 1 > maxRow) maxRow = row + 1;
        if (col + 1 > maxCol) maxCol = col + 1;

        const fEl = cEl.getElementsByTagNameNS('*', 'f')[0];
        const vEl = cEl.getElementsByTagNameNS('*', 'v')[0];
        const isEl = cEl.getElementsByTagNameNS('*', 'is')[0];
        const type = cEl.getAttribute('t');
        let val = '';
        if (fEl?.textContent) {
          val = `=${fEl.textContent}`;
        } else if (type === 's' && vEl?.textContent) {
          val = sharedStrings[parseInt(vEl.textContent, 10)] || '';
        } else if (type === 'b' && vEl?.textContent) {
          val = vEl.textContent === '1' ? 'TRUE' : 'FALSE';
        } else if (type === 'inlineStr' && isEl) {
          val = isEl.textContent || '';
        } else if (vEl?.textContent) {
          val = vEl.textContent;
        }
        if (val) cells.push({ r: row, c: col, val });
      });
    });

    const grid: string[][] = Array.from({ length: maxRow }, () => Array(maxCol).fill(''));
    for (const cell of cells) {
      grid[cell.r][cell.c] = cell.val;
    }
    result.push({ name: entry.name, rows: grid });
  }
  return result;
}

// RFC 4180 CSV parser (strips UTF-8 BOM, auto-detects ',' vs ';', handles quotes & multiline)
export function importCsvToSheets(csvText: string, fileName: string): ExcelSheetData[] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  // Count unquoted ',' vs ';' across first few complete RFC-4180 records
  let commaCount = 0;
  let semiCount = 0;
  let scanQuoted = false;
  let scannedRows = 0;
  for (let i = 0; i < cleanText.length && scannedRows < 5; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (scanQuoted) {
      if (ch === '"' && next === '"') i++;
      else if (ch === '"') scanQuoted = false;
    } else if (ch === '"') {
      scanQuoted = true;
    } else if (ch === ',') {
      commaCount++;
    } else if (ch === ';') {
      semiCount++;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      scannedRows++;
    }
  }
  const delimiter = semiCount > commaCount ? ';' : ',';

  const parsed: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      parsed.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      parsed.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    parsed.push(row);
  }

  // Only trim trailing empty rows so interior row indices stay accurate
  while (parsed.length > 0 && parsed[parsed.length - 1].every((c) => c.length === 0)) {
    parsed.pop();
  }
  const rowCount = Math.max(20, parsed.length + 3);
  const colCount = Math.max(8, ...parsed.map((r) => r.length));
  const rows: string[][] = Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: colCount }, (_, c) => parsed[r]?.[c] ?? ''),
  );
  return [{ name: fileName.replace(/\.csv$/i, '').slice(0, 20) || 'CSV', rows }];
}

// ── PPTX Import / Export (MS PowerPoint-compliant OOXML skeleton) ──────────
const MINIMAL_THEME_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Talos">
  <a:themeElements>
    <a:clrScheme name="Talos">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="E2E8F0"/></a:lt2>
      <a:accent1><a:srgbClr val="3B82F6"/></a:accent1><a:accent2><a:srgbClr val="10B981"/></a:accent2>
      <a:accent3><a:srgbClr val="F97316"/></a:accent3><a:accent4><a:srgbClr val="8B5CF6"/></a:accent4>
      <a:accent5><a:srgbClr val="EC4899"/></a:accent5><a:accent6><a:srgbClr val="38BDF8"/></a:accent6>
      <a:hlink><a:srgbClr val="3B82F6"/></a:hlink><a:folHlink><a:srgbClr val="8B5CF6"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Talos">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Talos">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;

export async function exportPptToPptxBase64(slidesInput: SlideItem[]): Promise<string> {
  const slides =
    slidesInput.length > 0
      ? slidesInput
      : [{ id: 's1', title: 'Slide 1', body: '', bgColor: '#0f172a', accentColor: '#f97316' }];
  const zip = new JSZip();

  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('');
  const slideRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('');
  const slideOverrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides}
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  );
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
  ${slideRels}
</Relationships>`,
  );
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIds}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
  );
  zip.file('ppt/theme/theme1.xml', MINIMAL_THEME_XML);
  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );
  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles>
    <p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3200" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle>
    <p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="2000"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:defRPr></a:lvl1pPr></p:bodyStyle>
    <p:otherStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:defRPr></a:lvl1pPr></p:otherStyle>
  </p:txStyles>
</p:sldMaster>`,
  );
  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );
  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
  );

  slides.forEach((sl, i) => {
    const bgHex = hexColor(sl.bgColor, '0F172A');
    const accentHex = hexColor(sl.accentColor, 'F97316');
    const bodyParas = (sl.body || '')
      .split('\n')
      .map(
        (line) =>
          `<a:p><a:r><a:rPr lang="vi-VN" sz="2000"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:rPr><a:t>${xmlEsc(line)}</a:t></a:r></a:p>`,
      )
      .join('');

    zip.file(
      `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`,
    );
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="AccentBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="540000"/><a:ext cx="1100000" cy="70000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="${accentHex}"/></a:solidFill>
        </p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="750000"/><a:ext cx="10820400" cy="1143000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="vi-VN" sz="3200" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>${xmlEsc(sl.title)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="4" name="Content"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="2100000"/><a:ext cx="10820400" cy="4000000"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>${bodyParas}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`,
    );
  });

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ToBase64(bytes);
}

export async function importPptxToSlides(buffer: ArrayBuffer): Promise<SlideItem[]> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // Follow presentation.xml sldIdLst ordering when available
  let slideFiles: string[] = [];
  const presFile = zip.file('ppt/presentation.xml');
  const presRelsFile = zip.file('ppt/_rels/presentation.xml.rels');
  if (presFile && presRelsFile) {
    const presDoc = parser.parseFromString(await presFile.async('text'), 'application/xml');
    checkXmlParseError(presDoc, 'PPTX presentation.xml');
    const relDoc = parser.parseFromString(await presRelsFile.async('text'), 'application/xml');
    checkXmlParseError(relDoc, 'PPTX presentation.xml.rels');
    const relMap = new Map<string, string>();
    Array.from(relDoc.getElementsByTagNameNS('*', 'Relationship')).forEach((rel) => {
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      if (id && target) {
        relMap.set(id, resolveZipPath('ppt', target));
      }
    });
    Array.from(presDoc.getElementsByTagNameNS('*', 'sldId')).forEach((sid) => {
      const rId = sid.getAttribute('r:id') || sid.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '';
      const target = relMap.get(rId);
      if (target && zip.file(target)) slideFiles.push(target);
    });
  }

  if (slideFiles.length === 0) {
    slideFiles = Object.keys(zip.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
        const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
        return na - nb;
      });
  }
  if (slideFiles.length === 0) throw new Error('Tệp PPTX không chứa slide nào.');

  const slides: SlideItem[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.file(slideFiles[i])!.async('text');
    const doc = parser.parseFromString(xml, 'application/xml');
    checkXmlParseError(doc, `PPTX slide ${i + 1}`);
    const spList = Array.from(doc.getElementsByTagNameNS('*', 'sp'));
    const texts = spList
      .map((sp) => {
        const paras = Array.from(sp.getElementsByTagNameNS('*', 'p')).map((p) =>
          Array.from(p.getElementsByTagNameNS('*', 't'))
            .map((t) => t.textContent || '')
            .join('')
            .trim(),
        );
        return paras.filter(Boolean).join('\n');
      })
      .filter(Boolean);
    slides.push({
      id: `imported_slide_${i + 1}`,
      title: texts[0] || `Slide ${i + 1}`,
      body: texts.slice(1).join('\n') || '',
      bgColor: '#0f172a',
      accentColor: '#f97316',
    });
  }
  return slides;
}
