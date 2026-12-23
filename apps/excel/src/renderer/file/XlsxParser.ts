import JSZip from 'jszip';
import { Workbook, Worksheet, parseCellRef } from '@officex/spreadsheet-core';

export interface XlsxParseResult {
  workbook: Workbook;
  maxRow: number;
  maxCol: number;
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
}

interface CellBorderSet {
  top?: string;
  bottom?: string;
  left?: string;
  right?: string;
}

interface CellStyleInfo {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  textAlign?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  whiteSpace?: 'normal' | 'nowrap';
  numberFormat?: string;
  borders?: CellBorderSet;
}

const DEFAULT_INDEXED_COLORS: string[] = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
  '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#C0C0C0', '#808080',
  '#9999FF', '#993366', '#FFFFCC', '#CCFFFF', '#660066', '#FF8080', '#0066CC', '#CCCCFF',
  '#000080', '#FF00FF', '#FFFF00', '#00FFFF', '#800080', '#800000', '#008080', '#0000FF',
  '#00CCFF', '#CCFFFF', '#CCFFCC', '#FFFF99', '#99CCFF', '#FF99CC', '#CC99FF', '#FFCC99',
  '#3366FF', '#33CCCC', '#99CC00', '#FFCC00', '#FF9900', '#FF6600', '#666699', '#969696',
  '#003366', '#339966', '#003300', '#333300', '#993300', '#993366', '#333399', '#333333',
];

const DEFAULT_THEME_COLORS: string[] = [
  '#FFFFFF', // 0: lt1
  '#000000', // 1: dk1
  '#E7E6E6', // 2: lt2
  '#44546A', // 3: dk2
  '#4472C4', // 4: accent1
  '#ED7D31', // 5: accent2
  '#A5A5A5', // 6: accent3
  '#FFC000', // 7: accent4
  '#5B9BD5', // 8: accent5
  '#70AD47', // 9: accent6
  '#0563C1', // 10: hlink
  '#954F72', // 11: folHlink
];

function getDOMParser(): { parseFromString: (xml: string, mime: string) => any } {
  if (typeof DOMParser !== 'undefined') {
    return new DOMParser();
  }
  try {
    const { DOMParser: XMLDOMParser } = require('@xmldom/xmldom');
    return new XMLDOMParser();
  } catch {
    throw new Error('No DOMParser available in this environment');
  }
}

function localNameOf(node: any): string {
  if (!node) return '';
  if (node.localName) return String(node.localName);
  const raw = String(node.tagName || node.nodeName || '');
  const idx = raw.indexOf(':');
  return idx >= 0 ? raw.slice(idx + 1) : raw;
}

function directChildren(parent: any, target?: string): any[] {
  const out: any[] = [];
  if (!parent || !parent.childNodes) return out;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const ch = parent.childNodes[i];
    if (ch && ch.nodeType === 1) {
      if (!target || localNameOf(ch) === target) out.push(ch);
    }
  }
  return out;
}

function directChild(parent: any, target: string): any | null {
  if (!parent || !parent.childNodes) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const ch = parent.childNodes[i];
    if (ch && ch.nodeType === 1 && localNameOf(ch) === target) return ch;
  }
  return null;
}

function extractRichTextExcludingPhonetic(container: any): string {
  if (!container || !container.childNodes) return '';
  let out = '';
  const walk = (n: any) => {
    if (!n || !n.childNodes) return;
    for (let i = 0; i < n.childNodes.length; i++) {
      const ch = n.childNodes[i];
      if (ch.nodeType === 1) {
        const ln = localNameOf(ch);
        if (ln === 'rPh' || ln === 'phoneticPr') continue;
        if (ln === 't') {
          out += ch.textContent || '';
        } else {
          walk(ch);
        }
      }
    }
  };
  walk(container);
  return out;
}

function applyTint(hex: string, tint: number): string {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean) || isNaN(tint) || tint === 0) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const adj = (ch: number) => {
    if (tint < 0) return Math.max(0, Math.min(255, Math.round(ch * (1 + tint))));
    return Math.max(0, Math.min(255, Math.round(ch * (1 - tint) + 255 * tint)));
  };
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(adj(r))}${toHex(adj(g))}${toHex(adj(b))}`;
}

function resolveColorNode(colorNode: any, themeColors: string[]): string | undefined {
  if (!colorNode) return undefined;
  const rgb = colorNode.getAttribute('rgb');
  const tintAttr = colorNode.getAttribute('tint');
  const tint = tintAttr !== null && tintAttr !== '' ? parseFloat(tintAttr) : 0;

  let base: string | undefined;
  if (rgb) {
    base = rgb.length === 8 ? `#${rgb.substring(2).toUpperCase()}` : `#${rgb.toUpperCase()}`;
  } else {
    const themeAttr = colorNode.getAttribute('theme');
    if (themeAttr !== null && themeAttr !== '') {
      const idx = parseInt(themeAttr, 10);
      if (!isNaN(idx) && themeColors[idx]) {
        base = themeColors[idx];
      }
    } else {
      const idxAttr = colorNode.getAttribute('indexed');
      if (idxAttr !== null && idxAttr !== '') {
        const idx = parseInt(idxAttr, 10);
        if (!isNaN(idx) && DEFAULT_INDEXED_COLORS[idx] && idx < 64) {
          base = DEFAULT_INDEXED_COLORS[idx];
        }
      }
    }
  }
  if (!base) return undefined;
  return tint !== 0 ? applyTint(base, tint) : base;
}

function borderStyleToCss(borderSideNode: any, themeColors: string[]): string | undefined {
  if (!borderSideNode) return undefined;
  const st = borderSideNode.getAttribute('style');
  if (!st || st === 'none') return undefined;
  const colorNode = directChild(borderSideNode, 'color');
  const color = resolveColorNode(colorNode, themeColors) || '#000000';
  if (st === 'medium' || st === 'mediumDashed' || st === 'mediumDashDot' || st === 'mediumDashDotDot' || st === 'slantDashDot') {
    const cssSt = st.toLowerCase().includes('dash') ? 'dashed' : 'solid';
    return `2px ${cssSt} ${color}`;
  }
  if (st === 'thick') return `3px solid ${color}`;
  if (st === 'double') return `3px double ${color}`;
  if (st === 'dotted' || st === 'hair') return `1px dotted ${color}`;
  if (st.toLowerCase().includes('dash')) return `1px dashed ${color}`;
  return `1px solid ${color}`;
}

function normalizeZipTarget(target: string): string {
  const clean = target.replace(/\\/g, '/').trim();
  if (clean.startsWith('/')) return clean.replace(/^\/+/, '');
  const parts = (`xl/${clean}`).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function isPercentageFormatCode(fmtCode: string): boolean {
  if (!fmtCode) return false;
  const stripped = fmtCode
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '');
  return stripped.includes('%');
}

function isDateFormatCode(fmtCode: string): boolean {
  if (!fmtCode) return false;
  const stripped = fmtCode
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '');
  return /[ydm]/i.test(stripped) && !/h+[:.]m+/i.test(stripped) && !stripped.includes('#') && !stripped.includes('0.');
}

function isTimeFormatCode(fmtCode: string): boolean {
  if (!fmtCode) return false;
  const stripped = fmtCode
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '');
  return /h+[:.]m+/i.test(stripped);
}

export class XlsxParser {
  /**
   * Parse an XLSX file from base64 or ArrayBuffer.
   */
  public static async parse(data: string | ArrayBuffer | Uint8Array): Promise<XlsxParseResult> {
    const zip = new JSZip();
    const loadedZip = typeof data === 'string'
      ? await zip.loadAsync(data, { base64: true })
      : await zip.loadAsync(data);

    const domParser = getDOMParser();

    // 0. Theme colors (for Excel theme-based fills, font colors, borders)
    const themeColors = [...DEFAULT_THEME_COLORS];
    const themeFile = loadedZip.file('xl/theme/theme1.xml');
    if (themeFile) {
      try {
        const themeXml = await themeFile.async('text');
        const themeDoc = domParser.parseFromString(themeXml, 'application/xml');
        const clrScheme = themeDoc.getElementsByTagName('a:clrScheme')[0] || themeDoc.getElementsByTagName('clrScheme')[0];
        if (clrScheme) {
          const order = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
          order.forEach((slot, idx) => {
            const slotNode = directChild(clrScheme, slot);
            if (!slotNode) return;
            const srgb = directChild(slotNode, 'srgbClr');
            const sys = directChild(slotNode, 'sysClr');
            const val = srgb?.getAttribute('val') || sys?.getAttribute('lastClr') || sys?.getAttribute('val');
            if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
              themeColors[idx] = `#${val.toUpperCase()}`;
            }
          });
        }
      } catch (err) {
        console.warn('[XlsxParser] Error parsing theme1.xml:', err);
      }
    }

    // 1. Shared Strings Table (excluding phonetic <rPh> runs)
    const sharedStrings: string[] = [];
    const sstFile = loadedZip.file('xl/sharedStrings.xml');
    if (sstFile) {
      const sstXml = await sstFile.async('text');
      const sstDoc = domParser.parseFromString(sstXml, 'application/xml');
      const siNodes = sstDoc.getElementsByTagName('si');
      for (let i = 0; i < siNodes.length; i++) {
        sharedStrings.push(extractRichTextExcludingPhonetic(siNodes[i]));
      }
    }

    // 2. Styles
    const cellStyles: CellStyleInfo[] = [];
    const stylesFile = loadedZip.file('xl/styles.xml');
    if (stylesFile) {
      try {
        const stylesXml = await stylesFile.async('text');
        const stylesDoc = domParser.parseFromString(stylesXml, 'application/xml');

        // Parse fills (preserve black #000000; only skip patternType="none")
        const fills: (string | undefined)[] = [];
        const fillsParent = stylesDoc.getElementsByTagName('fills')[0];
        const fillNodes = fillsParent ? directChildren(fillsParent, 'fill') : [];
        for (let i = 0; i < fillNodes.length; i++) {
          const patternFill = directChild(fillNodes[i], 'patternFill');
          const pType = patternFill?.getAttribute('patternType') || '';
          if (!patternFill || pType === 'none' || pType === 'gray125') {
            fills.push(undefined);
            continue;
          }
          const fgColor = directChild(patternFill, 'fgColor');
          fills.push(resolveColorNode(fgColor, themeColors));
        }

        // Parse borders
        const bordersList: (CellBorderSet | undefined)[] = [];
        const bordersParent = stylesDoc.getElementsByTagName('borders')[0];
        const borderNodes = bordersParent ? directChildren(bordersParent, 'border') : [];
        for (let i = 0; i < borderNodes.length; i++) {
          const bn = borderNodes[i];
          const bSet: CellBorderSet = {};
          const top = borderStyleToCss(directChild(bn, 'top'), themeColors);
          const bottom = borderStyleToCss(directChild(bn, 'bottom'), themeColors);
          const left = borderStyleToCss(directChild(bn, 'left'), themeColors);
          const right = borderStyleToCss(directChild(bn, 'right'), themeColors);
          if (top) bSet.top = top;
          if (bottom) bSet.bottom = bottom;
          if (left) bSet.left = left;
          if (right) bSet.right = right;
          bordersList.push(Object.keys(bSet).length > 0 ? bSet : undefined);
        }

        // Parse custom numFmts
        const customNumFmts = new Map<number, string>();
        const numFmtNodes = stylesDoc.getElementsByTagName('numFmt');
        for (let i = 0; i < numFmtNodes.length; i++) {
          const nid = parseInt(numFmtNodes[i].getAttribute('numFmtId') || '-1', 10);
          const code = numFmtNodes[i].getAttribute('formatCode') || '';
          if (nid >= 0 && code) customNumFmts.set(nid, code);
        }

        // Parse fonts
        const fonts: { bold?: boolean; italic?: boolean; underline?: boolean; strikethrough?: boolean; fontFamily?: string; fontSize?: number; color?: string }[] = [];
        const fontsParent = stylesDoc.getElementsByTagName('fonts')[0];
        const fontNodes = fontsParent ? directChildren(fontsParent, 'font') : [];
        for (let i = 0; i < fontNodes.length; i++) {
          const fontNode = fontNodes[i];
          const bNode = directChild(fontNode, 'b');
          const b = Boolean(bNode && bNode.getAttribute('val') !== '0' && bNode.getAttribute('val') !== 'false');
          const iNode = directChild(fontNode, 'i');
          const it = Boolean(iNode && iNode.getAttribute('val') !== '0' && iNode.getAttribute('val') !== 'false');
          const uNode = directChild(fontNode, 'u');
          const u = Boolean(uNode && uNode.getAttribute('val') !== 'none');
          const stNode = directChild(fontNode, 'strike');
          const st = Boolean(stNode && stNode.getAttribute('val') !== '0' && stNode.getAttribute('val') !== 'false');
          const nameNode = directChild(fontNode, 'name');
          const fontFamily = nameNode?.getAttribute('val') || undefined;
          const szNode = directChild(fontNode, 'sz');
          const sz = szNode ? parseFloat(szNode.getAttribute('val') || '11') : 11;
          const color = resolveColorNode(directChild(fontNode, 'color'), themeColors);
          fonts.push({ bold: b, italic: it, underline: u, strikethrough: st, fontFamily, fontSize: sz, color });
        }

        // Parse cellXfs (style index mapping)
        const cellXfs = stylesDoc.getElementsByTagName('cellXfs')[0];
        if (cellXfs) {
          const xfNodes = directChildren(cellXfs, 'xf');
          for (let i = 0; i < xfNodes.length; i++) {
            const xf = xfNodes[i];
            const fontId = parseInt(xf.getAttribute('fontId') || '0', 10);
            const fillId = parseInt(xf.getAttribute('fillId') || '0', 10);
            const borderId = parseInt(xf.getAttribute('borderId') || '0', 10);
            const numFmtId = parseInt(xf.getAttribute('numFmtId') || '0', 10);
            const applyAlignment = xf.getAttribute('applyAlignment') === '1';
            let textAlign: 'left' | 'center' | 'right' | undefined;
            let verticalAlign: 'top' | 'middle' | 'bottom' | undefined;
            let whiteSpace: 'normal' | 'nowrap' | undefined;
            const alignNode = directChild(xf, 'alignment');
            if (alignNode && (applyAlignment || alignNode.getAttribute('wrapText') || alignNode.getAttribute('horizontal') || alignNode.getAttribute('vertical'))) {
              const hAlign = alignNode.getAttribute('horizontal');
              if (hAlign === 'center' || hAlign === 'centerContinuous') textAlign = 'center';
              else if (hAlign === 'right') textAlign = 'right';
              else if (hAlign === 'left') textAlign = 'left';

              const vAlign = alignNode.getAttribute('vertical');
              if (vAlign === 'top') verticalAlign = 'top';
              else if (vAlign === 'center') verticalAlign = 'middle';
              else if (vAlign === 'bottom') verticalAlign = 'bottom';

              if (alignNode.getAttribute('wrapText') === '1') whiteSpace = 'normal';
            }

            let numberFormat: string | undefined;
            const fmtCode = customNumFmts.get(numFmtId) || '';
            if ((numFmtId >= 14 && numFmtId <= 17) || numFmtId === 22 || isDateFormatCode(fmtCode)) {
              numberFormat = 'short_date';
            } else if ((numFmtId >= 18 && numFmtId <= 21) || isTimeFormatCode(fmtCode)) {
              numberFormat = 'time';
            } else if (numFmtId === 9 || numFmtId === 10 || isPercentageFormatCode(fmtCode)) {
              numberFormat = 'percentage';
            } else if (numFmtId === 49) {
              numberFormat = 'text';
            } else if (numFmtId === 3 || numFmtId === 4) {
              numberFormat = 'number';
            }

            const font = fonts[fontId] || {};
            const bg = fillId > 0 ? fills[fillId] : undefined;
            const borders = borderId > 0 ? bordersList[borderId] : undefined;

            cellStyles.push({
              bold: font.bold,
              italic: font.italic,
              underline: font.underline,
              strikethrough: font.strikethrough,
              fontFamily: font.fontFamily,
              fontSize: font.fontSize,
              color: font.color,
              backgroundColor: bg,
              textAlign,
              verticalAlign,
              whiteSpace,
              numberFormat,
              borders,
            });
          }
        }
      } catch (err) {
        console.warn('[XlsxParser] Error parsing styles:', err);
      }
    }

    // 3. Sheet list in workbook.xml
    interface SheetMeta {
      name: string;
      sheetId: string;
      rId: string;
      path: string;
    }
    const sheetsMeta: SheetMeta[] = [];

    const relsFile = loadedZip.file('xl/_rels/workbook.xml.rels');
    const rIdToTarget: Record<string, string> = {};
    if (relsFile) {
      const relsXml = await relsFile.async('text');
      const relsDoc = domParser.parseFromString(relsXml, 'application/xml');
      const relNodes = relsDoc.getElementsByTagName('Relationship');
      for (let i = 0; i < relNodes.length; i++) {
        const id = relNodes[i].getAttribute('Id') || '';
        const target = relNodes[i].getAttribute('Target') || '';
        if (id && target) {
          rIdToTarget[id] = normalizeZipTarget(target);
        }
      }
    }

    const wbFile = loadedZip.file('xl/workbook.xml');
    if (wbFile) {
      const wbXml = await wbFile.async('text');
      const wbDoc = domParser.parseFromString(wbXml, 'application/xml');
      const sheetNodes = wbDoc.getElementsByTagName('sheet');
      for (let i = 0; i < sheetNodes.length; i++) {
        const name = sheetNodes[i].getAttribute('name') || `Sheet${i + 1}`;
        const sheetId = sheetNodes[i].getAttribute('sheetId') || String(i + 1);
        const rId = sheetNodes[i].getAttribute('r:id') || sheetNodes[i].getAttribute('id') || `rId${i + 1}`;
        const sheetPath = rIdToTarget[rId] || `xl/worksheets/sheet${i + 1}.xml`;
        sheetsMeta.push({ name, sheetId, rId, path: sheetPath });
      }
    }

    if (sheetsMeta.length === 0) {
      sheetsMeta.push({ name: 'Sheet1', sheetId: '1', rId: 'rId1', path: 'xl/worksheets/sheet1.xml' });
    }

    const wb = new Workbook();
    wb.sheets = [];

    let overallMaxRow = 1;
    let overallMaxCol = 1;
    const colMaxChars: Record<number, number> = {};
    const explicitColWidths: Record<number, number> = {};
    const explicitRowHeights: Record<number, number> = {};

    // 4. Parse Worksheets
    for (let sIdx = 0; sIdx < sheetsMeta.length; sIdx++) {
      const meta = sheetsMeta[sIdx];
      const wsFile = loadedZip.file(meta.path) || loadedZip.file(`xl/${meta.path}`) || loadedZip.file(`xl/worksheets/${meta.name}.xml`);
      const sheet = new Worksheet(meta.name);
      wb.sheets.push(sheet);
      if (!wb.activeSheetId) wb.activeSheetId = sheet.id;

      if (!wsFile) continue;

      const wsXml = await wsFile.async('text');
      const wsDoc = domParser.parseFromString(wsXml, 'application/xml');

      // Column widths (<cols><col min max width customWidth/></cols>)
      const colNodes = wsDoc.getElementsByTagName('col');
      for (let i = 0; i < colNodes.length; i++) {
        const colNode = colNodes[i];
        const minC = parseInt(colNode.getAttribute('min') || '0', 10);
        const maxC = parseInt(colNode.getAttribute('max') || String(minC), 10);
        const wAttr = colNode.getAttribute('width');
        const hidden = colNode.getAttribute('hidden') === '1';
        if (minC >= 1 && maxC >= minC && (wAttr !== null || hidden)) {
          const px = hidden ? 0 : Math.min(600, Math.max(40, Math.round(parseFloat(wAttr || '10') * 7.5 + 12)));
          // Only record primary sheet widths cleanly (keep widest if multi-sheet)
          const cappedMax = Math.min(maxC, 200);
          for (let c = minC; c <= cappedMax; c++) {
            if (sIdx === 0 || explicitColWidths[c] === undefined) {
              explicitColWidths[c] = px;
            }
          }
        }
      }

      // Row heights (<row r="..." ht="..."/>)
      const rowNodes = wsDoc.getElementsByTagName('row');
      for (let i = 0; i < rowNodes.length; i++) {
        const rowNode = rowNodes[i];
        const rNum = parseInt(rowNode.getAttribute('r') || '0', 10);
        const htAttr = rowNode.getAttribute('ht');
        const hidden = rowNode.getAttribute('hidden') === '1';
        if (rNum >= 1 && (htAttr !== null || hidden)) {
          const px = hidden ? 0 : Math.min(400, Math.max(16, Math.round(parseFloat(htAttr || '18') * (96 / 72))));
          if (sIdx === 0 || explicitRowHeights[rNum] === undefined) {
            explicitRowHeights[rNum] = px;
          }
        }
      }

      // Merged Cells
      const mergeNodes = wsDoc.getElementsByTagName('mergeCell');
      for (let i = 0; i < mergeNodes.length; i++) {
        const ref = mergeNodes[i].getAttribute('ref');
        if (ref) {
          const parts = ref.split(':');
          const startRef = parseCellRef(parts[0]);
          const endRef = parts[1] ? parseCellRef(parts[1]) : startRef;
          if (startRef && endRef) {
            sheet.mergedCells.push({
              start: { row: startRef.row, col: startRef.col },
              end: { row: endRef.row, col: endRef.col },
            });
          }
        }
      }

      // Track shared formulas (t="shared" si="...")
      const sharedFormulas = new Map<string, { masterRow: number; masterCol: number; text: string }>();

      // Cell Data
      const cNodes = wsDoc.getElementsByTagName('c');
      for (let i = 0; i < cNodes.length; i++) {
        const cNode = cNodes[i];
        const rAttr = cNode.getAttribute('r');
        if (!rAttr) continue;

        const coords = parseCellRef(rAttr);
        if (!coords) continue;

        const { row, col } = coords;
        if (row > overallMaxRow) overallMaxRow = row;
        if (col > overallMaxCol) overallMaxCol = col;

        const t = cNode.getAttribute('t');
        const s = cNode.getAttribute('s');
        const styleIdx = s ? parseInt(s, 10) : -1;

        const vNode = cNode.getElementsByTagName('v')[0];
        const fNode = cNode.getElementsByTagName('f')[0];
        const isNode = cNode.getElementsByTagName('is')[0];

        let cellValue: any = null;
        let formula: string | null = null;

        if (fNode) {
          const fType = fNode.getAttribute('t');
          const si = fNode.getAttribute('si');
          const fText = (fNode.textContent || '').trim();
          if (fType === 'shared' && si !== null) {
            if (fText) {
              sharedFormulas.set(si, { masterRow: row, masterCol: col, text: fText });
              formula = `=${fText}`;
            } else {
              const master = sharedFormulas.get(si);
              if (master) {
                const dRow = row - master.masterRow;
                const dCol = col - master.masterCol;
                const shifted = master.text.replace(/("[^"]*")|((?:'[^']+'|[A-Za-z0-9_]+)!)|(\$?)([A-Z]+)(\$?)([0-9]+)(?![A-Z0-9_(!])/gi, (full, strLit, sheetPrefix, cPin, cStr, rPin, rStr) => {
                  if (strLit || sheetPrefix) return full;
                  let nc = 0;
                  for (let k = 0; k < cStr.length; k++) nc = nc * 26 + (cStr.toUpperCase().charCodeAt(k) - 64);
                  let nr = parseInt(rStr, 10);
                  if (!cPin) nc = Math.max(1, nc + dCol);
                  if (!rPin) nr = Math.max(1, nr + dRow);
                  let cOut = '';
                  while (nc > 0) { const mod = (nc - 1) % 26; cOut = String.fromCharCode(65 + mod) + cOut; nc = Math.floor((nc - 1) / 26); }
                  return `${cPin}${cOut}${rPin}${nr}`;
                });
                formula = `=${shifted}`;
              }
            }
          } else if (fText) {
            formula = `=${fText}`;
          }
        }

        if (t === 's' && vNode) {
          const idx = parseInt(vNode.textContent || '0', 10);
          cellValue = sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (t === 'b' && vNode) {
          cellValue = vNode.textContent === '1';
        } else if (t === 'inlineStr') {
          cellValue = isNode ? extractRichTextExcludingPhonetic(isNode) : '';
        } else if (t === 'str') {
          cellValue = vNode ? vNode.textContent || '' : '';
        } else if (vNode) {
          const raw = vNode.textContent || '';
          const num = Number(raw);
          cellValue = !isNaN(num) && raw.trim() !== '' ? num : raw;
        }

        const cell = sheet.getCell(row, col);
        if (cellValue !== null) cell.value = cellValue;
        if (formula) cell.formula = formula;

        if (styleIdx >= 0 && cellStyles[styleIdx]) {
          const style = cellStyles[styleIdx];
          const fmt: any = {};
          if (style.bold) fmt.fontWeight = 'bold';
          if (style.italic) fmt.fontStyle = 'italic';
          if (style.underline) fmt.textDecoration = 'underline';
          else if (style.strikethrough) fmt.textDecoration = 'line-through';
          if (style.fontFamily) fmt.fontFamily = style.fontFamily;
          if (style.fontSize) fmt.fontSize = style.fontSize;
          if (style.color) fmt.color = style.color;
          if (style.backgroundColor) fmt.backgroundColor = style.backgroundColor;
          if (style.textAlign) fmt.textAlign = style.textAlign;
          if (style.verticalAlign) fmt.verticalAlign = style.verticalAlign;
          if (style.whiteSpace) fmt.whiteSpace = style.whiteSpace;
          if (style.numberFormat) fmt.numberFormat = style.numberFormat;
          if (style.borders) fmt.borders = { ...style.borders };
          cell.format = { ...cell.format, ...fmt };
        }

        const strVal = String(cellValue ?? formula ?? '');
        if (!colMaxChars[col] || strVal.length > colMaxChars[col]) {
          colMaxChars[col] = strVal.length;
        }
      }
    }

    const colWidths: Record<number, number> = {};
    for (let c = 1; c <= Math.max(overallMaxCol, 26); c++) {
      if (explicitColWidths[c] !== undefined) {
        colWidths[c] = explicitColWidths[c];
      } else {
        const chars = colMaxChars[c] || 0;
        colWidths[c] = chars === 0 ? 96 : Math.min(450, Math.max(96, Math.ceil(chars * 7.8 + 28)));
      }
    }

    return {
      workbook: wb,
      maxRow: overallMaxRow,
      maxCol: overallMaxCol,
      colWidths,
      rowHeights: explicitRowHeights,
    };
  }
}
