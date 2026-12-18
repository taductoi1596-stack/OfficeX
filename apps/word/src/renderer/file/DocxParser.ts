import JSZip from 'jszip';
import type {
  DocModel,
  DocPara,
  DocRun,
  RunFmt,
  ParaFmt,
  ParaBorders,
  BorderDef,
  BorderStyle,
  PageSetup,
} from '../document/DocumentTypes';
import type { DocSection, BreakType } from '../section/SectionTypes';
import type { HeaderFooterModel, HeaderFooterType } from '../headerfooter/HeaderFooterTypes';

function uid(): string {
  return 'p_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
}

function getDOMParser(): { parseFromString: (xml: string, mime: string) => any } {
  if (typeof DOMParser !== 'undefined') {
    const dp = new DOMParser();
    return {
      parseFromString: (xml: string, mime: string) =>
        dp.parseFromString(xml, mime as DOMParserSupportedType),
    };
  }
  try {
    const { DOMParser: XMLDOMParser } = require('@xmldom/xmldom');
    return new XMLDOMParser();
  } catch {
    throw new Error('No DOMParser available in this environment');
  }
}

function twipsToPx(twips: number): number {
  return Math.round(twips / 15); // 1440 twips = 96px -> 1px = 15 twips
}

function eightPtToPx(eighths: number): number {
  if (!eighths || eighths <= 0) return 1;
  return Math.max(1, Math.min(8, Math.round((eighths / 8) * (96 / 72))));
}

function getMimeType(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'gif': return 'image/gif';
    case 'webp': return 'image/webp';
    case 'bmp': return 'image/bmp';
    case 'svg': return 'image/svg+xml';
    default: return 'image/png';
  }
}

function localNameOf(el: any): string {
  if (!el) return '';
  if (el.localName) return String(el.localName);
  const raw = String(el.tagName || el.nodeName || '');
  const idx = raw.indexOf(':');
  return idx >= 0 ? raw.slice(idx + 1) : raw;
}

function tagMatches(el: any, localName: string): boolean {
  return localNameOf(el).toLowerCase() === localName.toLowerCase();
}

function directChildren(parent: any, localName?: string): any[] {
  const out: any[] = [];
  if (!parent || !parent.childNodes) return out;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const ch = parent.childNodes[i];
    if (ch && ch.nodeType === 1) {
      if (!localName || tagMatches(ch, localName)) out.push(ch);
    }
  }
  return out;
}

function directChild(parent: any, localName: string): any | null {
  if (!parent || !parent.childNodes) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const ch = parent.childNodes[i];
    if (ch && ch.nodeType === 1 && tagMatches(ch, localName)) return ch;
  }
  return null;
}

function findDescendants(root: any, localName: string): any[] {
  const out: any[] = [];
  if (!root || !root.childNodes) return out;
  const walk = (n: any) => {
    if (!n || !n.childNodes) return;
    for (let i = 0; i < n.childNodes.length; i++) {
      const ch = n.childNodes[i];
      if (ch && ch.nodeType === 1) {
        if (tagMatches(ch, localName)) out.push(ch);
        walk(ch);
      }
    }
  };
  walk(root);
  return out;
}

function getAttr(el: any, attrName: string): string | null {
  if (!el) return null;
  if (typeof el.getAttribute === 'function') {
    const wAttr = el.getAttribute('w:' + attrName);
    if (wAttr !== null && wAttr !== '') return wAttr;
    const direct = el.getAttribute(attrName);
    if (direct !== null && direct !== '') return direct;
  }
  if (el.attributes) {
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      if (a.localName === attrName || a.name === attrName || String(a.name).endsWith(`:${attrName}`)) {
        return a.value;
      }
    }
  }
  return null;
}

function getRelAttr(el: any, attrName: string): string | null {
  if (!el) return null;
  if (typeof el.getAttribute === 'function') {
    const r = el.getAttribute('r:' + attrName);
    if (r) return r;
  }
  return getAttr(el, attrName);
}

function normalizeZipPath(baseDir: string, target: string): string {
  const cleaned = target.replace(/\\/g, '/');
  if (cleaned.startsWith('/')) return cleaned.replace(/^\/+/, '');
  const parts = (baseDir ? `${baseDir}/${cleaned}` : cleaned).split('/');
  const resolved: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') resolved.pop();
    else resolved.push(p);
  }
  return resolved.join('/');
}

const DEFAULT_THEME_COLORS: Record<string, string> = {
  dark1: '#000000', dk1: '#000000', text1: '#000000', tx1: '#000000',
  light1: '#ffffff', lt1: '#ffffff', background1: '#ffffff', bg1: '#ffffff',
  dark2: '#1f497d', dk2: '#1f497d', text2: '#1f497d', tx2: '#1f497d',
  light2: '#eeece1', lt2: '#eeece1', background2: '#eeece1', bg2: '#eeece1',
  accent1: '#4472c4', accent2: '#ed7d31', accent3: '#a5a5a5',
  accent4: '#ffc000', accent5: '#5b9bd5', accent6: '#70ad47',
  hyperlink: '#0563c1', hlink: '#0563c1',
  followedHyperlink: '#954f72', folHlink: '#954f72',
};

function applyTintShade(hex: string, tintHex?: string | null, shadeHex?: string | null): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  if (tintHex && /^[0-9a-fA-F]{1,2}$/.test(tintHex)) {
    const f = parseInt(tintHex, 16) / 255;
    r = Math.round(r + (255 - r) * (1 - f));
    g = Math.round(g + (255 - g) * (1 - f));
    b = Math.round(b + (255 - b) * (1 - f));
  }
  if (shadeHex && /^[0-9a-fA-F]{1,2}$/.test(shadeHex)) {
    const f = parseInt(shadeHex, 16) / 255;
    r = Math.round(r * f);
    g = Math.round(g * f);
    b = Math.round(b * f);
  }
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface ParsedTheme {
  colors: Record<string, string>;
  majorFont: string;
  minorFont: string;
}

interface ParsedStyle {
  id: string;
  type: string;
  basedOn?: string;
  runFmt: Partial<RunFmt>;
  paraFmt: Partial<ParaFmt>;
  tblBorders?: ParaBorders & { insideH?: BorderDef; insideV?: BorderDef };
  tblBg?: string;
  tblCellPadding?: number;
  headerRowStyle?: { runFmt?: Partial<RunFmt>; shading?: string };
  bandedRowStyle?: { shading?: string };
}

interface NumberingLvl {
  numFmt: string;
  lvlText: string;
  start: number;
  leftIndent?: number;
  hangingIndent?: number;
  bulletChar?: string;
  bulletFont?: string;
}

interface NumberingInfo {
  abstractNums: Map<string, Map<number, NumberingLvl>>;
  nums: Map<string, { abstractNumId: string; overrides: Map<number, NumberingLvl> }>;
}

interface TableGridBorders extends ParaBorders {
  insideH?: BorderDef;
  insideV?: BorderDef;
}

function mapBorderStyle(wVal: string | null): BorderStyle | 'none' {
  const v = (wVal || 'single').toLowerCase();
  if (v === 'none' || v === 'nil') return 'none';
  if (v === 'double' || v === 'triple') return 'double';
  if (v.includes('dash') || v === 'dotdash' || v === 'dotdotdash') return 'dashed';
  if (v === 'dotted') return 'dotted';
  if (v === 'thick') return 'thick';
  return 'single';
}

const HIGHLIGHT_COLOR_MAP: Record<string, string> = {
  yellow: '#ffff00',
  green: '#00ff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  blue: '#0000ff',
  red: '#ff0000',
  darkBlue: '#000080',
  darkCyan: '#008080',
  darkGreen: '#008000',
  darkMagenta: '#800080',
  darkRed: '#800000',
  darkYellow: '#808000',
  darkGray: '#808080',
  lightGray: '#d3d3d3',
  black: '#000000',
  white: '#ffffff',
};

export class DocxParser {
  /**
   * Parse a .docx file buffer / Uint8Array / base64 into an OfficeX DocModel.
   */
  public static async parse(data: ArrayBuffer | Uint8Array | string): Promise<DocModel> {
    let zipInput: any = data;
    let loadOptions: any = undefined;

    if (typeof data === 'string') {
      const trimmed = data.trim();
      if (trimmed.startsWith('data:')) {
        const base64Index = trimmed.indexOf('base64,');
        if (base64Index !== -1) {
          zipInput = trimmed.substring(base64Index + 7);
          loadOptions = { base64: true };
        }
      } else if (trimmed.startsWith('UEsDB') || /^[A-Za-z0-9+/=\r\n]+$/.test(trimmed.slice(0, 100))) {
        zipInput = trimmed;
        loadOptions = { base64: true };
      } else if (data.startsWith('PK\x03\x04')) {
        const len = data.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = data.charCodeAt(i) & 0xff;
        }
        zipInput = bytes;
      }
    }

    const zip = await JSZip.loadAsync(zipInput, loadOptions);
    const parser = getDOMParser();

    // 1. Parse theme (colors + major/minor fonts)
    const theme = await this.parseTheme(zip, parser);

    // 2. Parse word/styles.xml (docDefaults + style hierarchy + table styles)
    const styleRegistry = await this.parseStyles(zip, parser, theme);

    // 3. Parse word/numbering.xml (bullets & multi-level numbering)
    const numbering = await this.parseNumbering(zip, parser);

    // 4. Parse word/_rels/document.xml.rels (images + headers/footers)
    const docRels = await this.readRels(zip, 'word/_rels/document.xml.rels', 'word', parser);

    // 5. Read word/document.xml
    const docFile = zip.file('word/document.xml');
    if (!docFile) {
      throw new Error('Invalid .docx file: word/document.xml not found');
    }

    const docXmlText = await docFile.async('text');
    const xmlDoc = parser.parseFromString(docXmlText, 'text/xml');
    const body = directChild(directChild(xmlDoc, 'document') || xmlDoc.documentElement, 'body') || findDescendants(xmlDoc, 'body')[0];
    if (!body) {
      throw new Error('Invalid .docx file: body element not found');
    }

    // Default page setup
    const defaultPageSetup: PageSetup = {
      width: 816,
      height: 1056,
      marginTop: 96,
      marginBottom: 96,
      marginLeft: 96,
      marginRight: 96,
    };

    const rawDocSectPr = directChild(body, 'sectPr');
    const basePageSetup = rawDocSectPr
      ? this.parseSectPrPageSetup(rawDocSectPr, defaultPageSetup, theme)
      : { ...defaultPageSetup };

    const paras: DocPara[] = [];
    const sections: DocSection[] = [];
    let currentSectionStart = 0;
    let currentBreakType: BreakType = 'Continuous';

    const ctx: ParseContext = {
      zip,
      parser,
      theme,
      styles: styleRegistry.styles,
      docDefaultRunFmt: styleRegistry.docDefaultRunFmt,
      docDefaultParaFmt: styleRegistry.docDefaultParaFmt,
      numbering,
      imageCache: new Map<string, string>(),
    };

    const docImages = await this.loadRelImages(zip, docRels);

    // Pre-collect final page setup to estimate initial content width for tables
    let activeContentW = Math.max(120, basePageSetup.width - basePageSetup.marginLeft - basePageSetup.marginRight);
    let pendingPageBreakBeforeNextPara = false;

    const pushParaWithPendingBreak = (p: DocPara) => {
      if (pendingPageBreakBeforeNextPara) {
        p.fmt = { ...p.fmt, pageBreak: true };
        pendingPageBreakBeforeNextPara = false;
      }
      paras.push(p);
    };

    // Walk top-level children of <w:body> (supporting w:p, w:tbl, w:sdt, w:sectPr)
    const bodyItems = this.flattenContainerNodes(directChildren(body));
    for (const child of bodyItems) {
      if (tagMatches(child, 'p')) {
        const res = await this.processParagraph(child, ctx, docImages, activeContentW);
        for (const bp of res.boxedParas) {
          pushParaWithPendingBreak(bp);
        }
        pushParaWithPendingBreak(res.para);
        if (res.endsWithPageBreak) {
          pendingPageBreakBeforeNextPara = true;
        }

        // Check mid-document section break inside <w:pPr><w:sectPr>
        const pPr = directChild(child, 'pPr');
        const midSectPr = pPr ? directChild(pPr, 'sectPr') : null;
        if (midSectPr) {
          const endIdx = Math.max(currentSectionStart, paras.length - 1);
          const secSetup = this.parseSectPrPageSetup(midSectPr, defaultPageSetup, theme);
          const { headers, footers, differentFirstPage, differentOddEven } = await this.parseSectionHeadersFooters(
            midSectPr,
            docRels,
            ctx,
            secSetup
          );
          sections.push({
            id: uid(),
            startParaIdx: currentSectionStart,
            endParaIdx: endIdx,
            breakType: currentBreakType,
            pageSetup: secSetup,
            headers,
            footers,
            headerFooterSettings: {
              differentFirstPage,
              differentOddEven,
              linkToPrevious: false,
            },
          });
          currentSectionStart = paras.length;
          const typeEl = directChild(midSectPr, 'type');
          const tVal = (getAttr(typeEl, 'val') || 'nextPage').toLowerCase();
          currentBreakType = tVal === 'continuous'
            ? 'Continuous'
            : tVal === 'evenpage'
            ? 'EvenPage'
            : tVal === 'oddpage'
            ? 'OddPage'
            : 'NextPage';
          activeContentW = Math.max(120, secSetup.width - secSetup.marginLeft - secSetup.marginRight);
        }
      } else if (tagMatches(child, 'tbl')) {
        const tblParas = await this.processTable(child, ctx, docImages, activeContentW);
        for (let ti = 0; ti < tblParas.length; ti++) {
          if (ti === 0 && pendingPageBreakBeforeNextPara) {
            tblParas[ti].fmt = { ...tblParas[ti].fmt, pageBreak: true };
            pendingPageBreakBeforeNextPara = false;
          }
          paras.push(tblParas[ti]);
        }
      }
    }

    if (paras.length === 0) {
      paras.push({ id: uid(), runs: [{ id: uid(), text: '', fmt: {} }], fmt: {} });
    }

    // Finalize trailing section
    if (sections.length === 0 || currentSectionStart < paras.length) {
      const { headers, footers, differentFirstPage, differentOddEven } = rawDocSectPr
        ? await this.parseSectionHeadersFooters(rawDocSectPr, docRels, ctx, basePageSetup)
        : { headers: [], footers: [], differentFirstPage: false, differentOddEven: false };

      sections.push({
        id: uid(),
        startParaIdx: currentSectionStart,
        endParaIdx: paras.length - 1,
        breakType: sections.length === 0 ? 'Continuous' : currentBreakType,
        pageSetup: basePageSetup,
        headers,
        footers,
        headerFooterSettings: {
          differentFirstPage,
          differentOddEven,
          linkToPrevious: false,
        },
      });
    }

    return { paras, sections };
  }

  /**
   * Parse legacy Microsoft Word 97-2003 binary (.doc / CFBF OLE2) cleanly from buffer/base64.
   */
  public static parseLegacyDoc(data: ArrayBuffer | Uint8Array | string, fallbackText = ''): DocModel {
    let bytes: Uint8Array | null = null;
    try {
      if (data instanceof Uint8Array) {
        bytes = data;
      } else if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data);
      } else if (typeof data === 'string' && data.trim()) {
        const cleaned = data.trim().replace(/^data:[^;]+;base64,/, '');
        if (typeof Buffer !== 'undefined') {
          bytes = new Uint8Array(Buffer.from(cleaned, 'base64'));
        } else {
          const bin = atob(cleaned);
          bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        }
      }
    } catch {
      bytes = null;
    }

    let extracted = '';
    if (bytes && bytes.length >= 512 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      const wordStream = this.extractOle2Stream(bytes, 'WordDocument');
      if (wordStream && wordStream.length >= 64) {
        extracted = this.extractWord97TextFromStream(wordStream);
      }
    }

    if (!extracted || extracted.trim().length < 4) {
      extracted = fallbackText;
    }

    const lines = (extracted || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');

    const paras: DocPara[] = (lines.length > 0 ? lines : ['[Word 97-2003 Document: Tệp định dạng nhị phân cũ]']).map((line) => ({
      id: uid(),
      runs: [{ id: uid(), text: line, fmt: { fontFamily: 'Times New Roman', fontSize: 12 } }],
      fmt: { align: 'left', spaceAfter: 4, lineSpacing: 1.15 },
    }));

    return {
      paras,
      sections: [{
        id: uid(),
        startParaIdx: 0,
        endParaIdx: paras.length - 1,
        breakType: 'Continuous',
        pageSetup: { width: 794, height: 1123, marginTop: 96, marginBottom: 96, marginLeft: 96, marginRight: 96 },
        headers: [],
        footers: [],
      }],
    };
  }

  private static extractWord97TextFromStream(stream: Uint8Array): string {
    // Word FIB: offset 0x0018 = fcMin (4 bytes), offset 0x001C = fcMac (4 bytes)
    const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
    const fcMin = dv.getUint32(0x18, true);
    const fcMac = dv.getUint32(0x1c, true);
    if (fcMin >= 512 && fcMac > fcMin && fcMac <= stream.length) {
      const slice = stream.slice(fcMin, fcMac);
      // Detect UTF-16LE vs 8-bit single-byte ANSI
      let zeroOddCount = 0;
      const sampleLen = Math.min(slice.length, 400);
      for (let i = 1; i < sampleLen; i += 2) {
        if (slice[i] === 0) zeroOddCount++;
      }
      if (zeroOddCount > sampleLen * 0.25 && slice.length % 2 === 0) {
        let out = '';
        for (let i = 0; i + 1 < slice.length; i += 2) {
          const code = slice[i] | (slice[i + 1] << 8);
          if (code === 13 || code === 7) out += '\n';
          else if (code === 9) out += '\t';
          else if (code >= 32) out += String.fromCharCode(code);
        }
        if (out.trim().length > 0) return out.trim();
      } else {
        let out = '';
        for (let i = 0; i < slice.length; i++) {
          const b = slice[i];
          if (b === 13 || b === 7) out += '\n';
          else if (b === 9) out += '\t';
          else if (b >= 32 && b < 127) out += String.fromCharCode(b);
        }
        if (out.trim().length > 0) return out.trim();
      }
    }

    // Fallback: extract cleanest UTF-16LE runs from WordDocument stream
    const chunks: string[] = [];
    let cur = '';
    for (let i = 0; i + 1 < stream.length; i += 2) {
      const code = stream[i] | (stream[i + 1] << 8);
      const isPrintable =
        (code >= 32 && code <= 126) ||
        (code >= 0x00c0 && code <= 0x024f) ||
        (code >= 0x1e00 && code <= 0x1eff) ||
        code === 13 ||
        code === 10 ||
        code === 9;
      if (isPrintable) {
        cur += code === 13 ? '\n' : String.fromCharCode(code);
      } else {
        if (cur.trim().length >= 6) chunks.push(cur.trim());
        cur = '';
      }
    }
    if (cur.trim().length >= 6) chunks.push(cur.trim());
    return chunks.join('\n');
  }

  private static extractOle2Stream(bytes: Uint8Array, streamName: string): Uint8Array | null {
    if (bytes.length < 512) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sectorSize = 1 << view.getUint16(30, true);
    const miniSectorSize = 1 << Math.max(6, view.getUint16(32, true));
    const fatCount = view.getUint32(44, true);
    const firstDirSector = view.getInt32(48, true);
    const miniStreamCutoff = view.getUint32(56, true) || 4096;
    const firstMiniFatSector = view.getInt32(60, true);
    const firstDifatSector = view.getInt32(68, true);

    const sectorOffset = (sec: number) => 512 + sec * sectorSize;
    const readSector = (sec: number): Uint8Array | null => {
      const off = sectorOffset(sec);
      if (sec < 0 || off + sectorSize > bytes.length) return null;
      return bytes.subarray(off, off + sectorSize);
    };

    const fatSectors: number[] = [];
    for (let i = 0; i < 109; i++) {
      if (fatCount > 0 && fatSectors.length >= fatCount) break;
      const s = view.getInt32(76 + i * 4, true);
      if (s < 0) break;
      fatSectors.push(s);
    }
    let difatSec = firstDifatSector;
    let difatGuard = 0;
    while (difatSec >= 0 && fatCount > 109 && fatSectors.length < fatCount && !fatSectors.includes(difatSec) && difatGuard++ < 64) {
      const secData = readSector(difatSec);
      if (!secData) break;
      const sv = new DataView(secData.buffer, secData.byteOffset, secData.byteLength);
      const entries = (sectorSize / 4) - 1;
      for (let i = 0; i < entries && fatSectors.length < fatCount; i++) {
        const s = sv.getInt32(i * 4, true);
        if (s >= 0) fatSectors.push(s);
      }
      difatSec = sv.getInt32(entries * 4, true);
    }

    const fat: number[] = [];
    for (const s of fatSectors) {
      const secData = readSector(s);
      if (!secData) continue;
      const sv = new DataView(secData.buffer, secData.byteOffset, secData.byteLength);
      for (let i = 0; i < sectorSize; i += 4) fat.push(sv.getInt32(i, true));
    }

    const readChain = (start: number, maxSize?: number): Uint8Array => {
      const parts: Uint8Array[] = [];
      let cur = start;
      let total = 0;
      const visited = new Set<number>();
      while (cur >= 0 && cur < fat.length && !visited.has(cur)) {
        visited.add(cur);
        const secData = readSector(cur);
        if (!secData) break;
        parts.push(secData);
        total += secData.length;
        if (maxSize !== undefined && total >= maxSize) break;
        cur = fat[cur];
      }
      const out = new Uint8Array(maxSize !== undefined ? Math.min(total, maxSize) : total);
      let pos = 0;
      for (const p of parts) {
        const copyLen = Math.min(p.length, out.length - pos);
        if (copyLen <= 0) break;
        out.set(p.subarray(0, copyLen), pos);
        pos += copyLen;
      }
      return out;
    };

    const dirBytes = readChain(firstDirSector);
    let rootStartSector = -1;
    let rootSize = 0;
    let targetStart = -1;
    let targetSize = 0;

    for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
      const nameLen = dirBytes[off + 64] | (dirBytes[off + 65] << 8);
      if (nameLen < 2 || nameLen > 64) continue;
      let name = '';
      for (let j = 0; j < nameLen - 2; j += 2) {
        name += String.fromCharCode(dirBytes[off + j] | (dirBytes[off + j + 1] << 8));
      }
      const objType = dirBytes[off + 66];
      const dv = new DataView(dirBytes.buffer, dirBytes.byteOffset + off, 128);
      const sSec = dv.getInt32(116, true);
      const sSize = dv.getUint32(120, true);
      if (objType === 5) {
        rootStartSector = sSec;
        rootSize = sSize;
      } else if (name.toLowerCase() === streamName.toLowerCase()) {
        targetStart = sSec;
        targetSize = sSize;
      }
    }

    if (targetStart < 0 || targetSize === 0) return null;
    if (targetSize < miniStreamCutoff && rootStartSector >= 0 && firstMiniFatSector >= 0 && !fatSectors.includes(firstMiniFatSector)) {
      const rootStream = readChain(rootStartSector, rootSize);
      const miniFatBytes = readChain(firstMiniFatSector);
      const miniFat: number[] = [];
      const mv = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
      for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(mv.getInt32(i, true));
      const out = new Uint8Array(targetSize);
      let cur = targetStart;
      let pos = 0;
      const visited = new Set<number>();
      while (cur >= 0 && cur < miniFat.length && pos < targetSize && !visited.has(cur)) {
        visited.add(cur);
        const mOff = cur * miniSectorSize;
        if (mOff + miniSectorSize > rootStream.length) break;
        const copyLen = Math.min(miniSectorSize, targetSize - pos);
        out.set(rootStream.subarray(mOff, mOff + copyLen), pos);
        pos += copyLen;
        cur = miniFat[cur];
      }
      return out;
    }

    return readChain(targetStart, targetSize);
  }

  // ── Relationships & Media ──────────────────────────────────────────────

  private static async readRels(
    zip: JSZip,
    relsPath: string,
    baseDir: string,
    parser: { parseFromString: (xml: string, mime: string) => any }
  ): Promise<Map<string, { id: string; type: string; target: string }>> {
    const map = new Map<string, { id: string; type: string; target: string }>();
    try {
      const relsFile = zip.file(relsPath);
      if (!relsFile) return map;
      const relsXml = await relsFile.async('text');
      const relsDoc = parser.parseFromString(relsXml, 'text/xml');
      const relNodes = relsDoc.getElementsByTagName('Relationship');
      for (let i = 0; i < relNodes.length; i++) {
        const rel = relNodes[i];
        const id = rel.getAttribute('Id') || '';
        const target = rel.getAttribute('Target') || '';
        const type = rel.getAttribute('Type') || '';
        const mode = rel.getAttribute('TargetMode') || '';
        if (!id || !target || mode === 'External') continue;
        map.set(id, { id, type, target: normalizeZipPath(baseDir, target) });
      }
    } catch {}
    return map;
  }

  private static async loadRelImages(
    zip: JSZip,
    rels: Map<string, { id: string; type: string; target: string }>
  ): Promise<Map<string, string>> {
    const imgMap = new Map<string, string>();
    for (const [id, rel] of rels.entries()) {
      if (rel.type.includes('image') || rel.target.includes('media/')) {
        const f = zip.file(rel.target) || zip.file(`word/${rel.target}`);
        if (f) {
          const b64 = await f.async('base64');
          imgMap.set(id, `data:${getMimeType(rel.target)};base64,${b64}`);
        }
      }
    }
    return imgMap;
  }

  // ── Theme Parsing ──────────────────────────────────────────────────────

  private static async parseTheme(
    zip: JSZip,
    parser: { parseFromString: (xml: string, mime: string) => any }
  ): Promise<ParsedTheme> {
    const colors: Record<string, string> = { ...DEFAULT_THEME_COLORS };
    let majorFont = 'Calibri Light';
    let minorFont = 'Calibri';

    try {
      const themeFile = zip.file('word/theme/theme1.xml');
      if (!themeFile) return { colors, majorFont, minorFont };
      const doc = parser.parseFromString(await themeFile.async('text'), 'text/xml');

      const clrScheme = findDescendants(doc, 'clrScheme')[0];
      if (clrScheme) {
        for (const ch of directChildren(clrScheme)) {
          const name = localNameOf(ch);
          const srgb = directChild(ch, 'srgbClr');
          const sys = directChild(ch, 'sysClr');
          const val = (srgb && getAttr(srgb, 'val')) || (sys && getAttr(sys, 'lastClr'));
          if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
            const hex = `#${val.toLowerCase()}`;
            colors[name] = hex;
            if (name === 'dk1') { colors.dark1 = hex; colors.text1 = hex; colors.tx1 = hex; }
            if (name === 'lt1') { colors.light1 = hex; colors.background1 = hex; colors.bg1 = hex; }
            if (name === 'dk2') { colors.dark2 = hex; colors.text2 = hex; colors.tx2 = hex; }
            if (name === 'lt2') { colors.light2 = hex; colors.background2 = hex; colors.bg2 = hex; }
            if (name === 'hlink') { colors.hyperlink = hex; }
            if (name === 'folHlink') { colors.followedHyperlink = hex; }
          }
        }
      }

      const fontScheme = findDescendants(doc, 'fontScheme')[0];
      if (fontScheme) {
        const maj = directChild(fontScheme, 'majorFont');
        const min = directChild(fontScheme, 'minorFont');
        const majLatin = maj ? directChild(maj, 'latin') : null;
        const minLatin = min ? directChild(min, 'latin') : null;
        const majFace = majLatin ? getAttr(majLatin, 'typeface') : null;
        const minFace = minLatin ? getAttr(minLatin, 'typeface') : null;
        if (majFace) majorFont = majFace;
        if (minFace) minorFont = minFace;
      }
    } catch {}

    return { colors, majorFont, minorFont };
  }

  private static resolveThemeColor(
    val: string | null,
    themeColor: string | null,
    themeTint: string | null,
    themeShade: string | null,
    theme: ParsedTheme
  ): string | undefined {
    if (val && val !== 'auto' && val !== 'none') {
      const clean = val.replace('#', '');
      if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`;
      if (/^[0-9a-fA-F]{3}$/.test(clean)) return `#${clean.toLowerCase()}`;
    }
    if (themeColor && theme.colors[themeColor]) {
      return applyTintShade(theme.colors[themeColor], themeTint, themeShade);
    }
    return undefined;
  }

  // ── Styles Parsing (word/styles.xml) ───────────────────────────────────

  private static parseBorderDef(node: any, theme: ParsedTheme): BorderDef | undefined {
    if (!node) return undefined;
    const val = getAttr(node, 'val');
    const style = mapBorderStyle(val);
    if (style === 'none') return undefined;
    const sz = parseInt(getAttr(node, 'sz') || '4', 10);
    const width = eightPtToPx(isNaN(sz) ? 4 : sz);
    const color =
      this.resolveThemeColor(getAttr(node, 'color'), getAttr(node, 'themeColor'), getAttr(node, 'themeTint'), getAttr(node, 'themeShade'), theme) ||
      '#000000';
    return { style, width, color };
  }

  private static parseBordersElement(bordersNode: any, theme: ParsedTheme): TableGridBorders | undefined {
    if (!bordersNode) return undefined;
    const out: TableGridBorders = {};
    let hasAny = false;
    const mapEdge = (tag: 'top' | 'bottom' | 'left' | 'right' | 'insideH' | 'insideV', xmlTag: string) => {
      const el = directChild(bordersNode, xmlTag);
      if (!el) return;
      const val = (getAttr(el, 'val') || '').toLowerCase();
      if (val === 'none' || val === 'nil') {
        out[tag] = { style: 'single', width: 0, color: 'transparent' };
        hasAny = true;
        return;
      }
      const def = this.parseBorderDef(el, theme);
      if (def) {
        out[tag] = def;
        hasAny = true;
      }
    };
    mapEdge('top', 'top');
    mapEdge('bottom', 'bottom');
    mapEdge('left', 'left');
    mapEdge('left', 'start');
    mapEdge('right', 'right');
    mapEdge('right', 'end');
    mapEdge('insideH', 'insideH');
    mapEdge('insideV', 'insideV');
    return hasAny ? out : undefined;
  }

  private static parseShadingElement(shdNode: any, theme: ParsedTheme): string | undefined {
    if (!shdNode) return undefined;
    const fill = getAttr(shdNode, 'fill');
    const themeFill = getAttr(shdNode, 'themeFill');
    const themeFillTint = getAttr(shdNode, 'themeFillTint');
    const themeFillShade = getAttr(shdNode, 'themeFillShade');
    const fromFill = this.resolveThemeColor(fill, themeFill, themeFillTint, themeFillShade, theme);
    if (fromFill) return fromFill;
    const val = (getAttr(shdNode, 'val') || '').toLowerCase();
    if (val === 'solid') {
      const clr = getAttr(shdNode, 'color');
      const tClr = getAttr(shdNode, 'themeColor');
      return this.resolveThemeColor(clr, tClr, getAttr(shdNode, 'themeTint'), getAttr(shdNode, 'themeShade'), theme);
    }
    return undefined;
  }

  private static parseRunFmtNode(rPr: any, theme: ParsedTheme): Partial<RunFmt> {
    const fmt: Partial<RunFmt> = {};
    if (!rPr) return fmt;

    const b = directChild(rPr, 'b');
    if (b) {
      const val = getAttr(b, 'val');
      fmt.bold = val === null || (val !== 'false' && val !== '0' && val !== 'off');
    }
    const it = directChild(rPr, 'i');
    if (it) {
      const val = getAttr(it, 'val');
      fmt.italic = val === null || (val !== 'false' && val !== '0' && val !== 'off');
    }
    const u = directChild(rPr, 'u');
    if (u) {
      const val = getAttr(u, 'val') || 'single';
      if (val === 'none') {
        fmt.underline = false;
      } else {
        fmt.underline = true;
        if (val === 'double') fmt.doubleUnderline = true;
      }
    }
    const strike = directChild(rPr, 'strike');
    if (strike) {
      const val = getAttr(strike, 'val');
      fmt.strike = val === null || (val !== 'false' && val !== '0' && val !== 'off');
    }
    const caps = directChild(rPr, 'caps');
    if (caps) {
      const val = getAttr(caps, 'val');
      fmt.allCaps = val === null || (val !== 'false' && val !== '0');
    }
    const smallCaps = directChild(rPr, 'smallCaps');
    if (smallCaps) {
      const val = getAttr(smallCaps, 'val');
      fmt.smallCaps = val === null || (val !== 'false' && val !== '0');
    }
    const vert = directChild(rPr, 'vertAlign');
    if (vert) {
      const val = getAttr(vert, 'val');
      if (val === 'superscript') fmt.superscript = true;
      else if (val === 'subscript') fmt.subscript = true;
    }
    const sz = directChild(rPr, 'sz');
    if (sz) {
      const val = parseInt(getAttr(sz, 'val') || '0', 10);
      if (!isNaN(val) && val > 0) fmt.fontSize = Math.round((val / 2) * 10) / 10;
    }
    const rFonts = directChild(rPr, 'rFonts');
    if (rFonts) {
      const explicit = getAttr(rFonts, 'ascii') || getAttr(rFonts, 'hAnsi') || getAttr(rFonts, 'cs') || getAttr(rFonts, 'eastAsia');
      const themeFont = getAttr(rFonts, 'asciiTheme') || getAttr(rFonts, 'hAnsiTheme');
      if (explicit) fmt.fontFamily = explicit;
      else if (themeFont) {
        fmt.fontFamily = themeFont.startsWith('major') ? theme.majorFont : theme.minorFont;
      }
    }
    const color = directChild(rPr, 'color');
    if (color) {
      const c = this.resolveThemeColor(
        getAttr(color, 'val'),
        getAttr(color, 'themeColor'),
        getAttr(color, 'themeTint'),
        getAttr(color, 'themeShade'),
        theme
      );
      if (c) fmt.color = c;
    }
    const highlight = directChild(rPr, 'highlight');
    if (highlight) {
      const val = getAttr(highlight, 'val');
      if (val && val !== 'none') fmt.highlight = HIGHLIGHT_COLOR_MAP[val] || val;
    } else {
      const shd = directChild(rPr, 'shd');
      const bg = this.parseShadingElement(shd, theme);
      if (bg) fmt.highlight = bg;
    }

    return fmt;
  }

  private static parseParaFmtNode(pPr: any, theme: ParsedTheme): {
    fmt: Partial<ParaFmt>;
    pStyleId?: string;
    numId?: string;
    ilvl?: number;
  } {
    const fmt: Partial<ParaFmt> = {};
    if (!pPr) return { fmt };

    const pStyle = directChild(pPr, 'pStyle');
    const pStyleId = pStyle ? getAttr(pStyle, 'val') || undefined : undefined;
    if (pStyleId) fmt.styleId = pStyleId;

    const jc = directChild(pPr, 'jc');
    if (jc) {
      const val = getAttr(jc, 'val') || '';
      if (val === 'center') fmt.align = 'center';
      else if (val === 'right' || val === 'end') fmt.align = 'right';
      else if (val === 'both' || val === 'justify') fmt.align = 'justify';
      else if (val === 'distribute') fmt.align = 'distributed';
      else fmt.align = 'left';
    }

    const spacing = directChild(pPr, 'spacing');
    if (spacing) {
      const before = parseInt(getAttr(spacing, 'before') || '', 10);
      const after = parseInt(getAttr(spacing, 'after') || '', 10);
      if (!isNaN(before) && before >= 0) fmt.spaceBefore = twipsToPx(before);
      if (!isNaN(after) && after >= 0) fmt.spaceAfter = twipsToPx(after);

      const lineVal = parseInt(getAttr(spacing, 'line') || '', 10);
      const lineRule = (getAttr(spacing, 'lineRule') || 'auto').toLowerCase();
      if (!isNaN(lineVal) && lineVal > 0) {
        if (lineRule === 'exact') {
          fmt.lineSpacingRule = 'exact';
          fmt.lineSpacingPx = Math.max(10, twipsToPx(lineVal));
        } else if (lineRule === 'atleast') {
          fmt.lineSpacingRule = 'atLeast';
          fmt.lineSpacingPx = Math.max(10, twipsToPx(lineVal));
        } else {
          fmt.lineSpacingRule = 'auto';
          fmt.lineSpacing = Math.max(0.85, Math.min(3.5, Number((lineVal / 240).toFixed(2))));
        }
      }
    }

    const ind = directChild(pPr, 'ind');
    if (ind) {
      const left = parseInt(getAttr(ind, 'left') || getAttr(ind, 'start') || '', 10);
      const right = parseInt(getAttr(ind, 'right') || getAttr(ind, 'end') || '', 10);
      const firstLine = parseInt(getAttr(ind, 'firstLine') || '', 10);
      const hanging = parseInt(getAttr(ind, 'hanging') || '', 10);
      if (!isNaN(left) && left >= 0) fmt.leftIndent = twipsToPx(left);
      if (!isNaN(right) && right >= 0) fmt.rightIndent = twipsToPx(right);
      if (!isNaN(firstLine) && firstLine > 0) fmt.firstLineIndent = twipsToPx(firstLine);
      if (!isNaN(hanging) && hanging > 0) fmt.hangingIndent = twipsToPx(hanging);
    }

    const tabsEl = directChild(pPr, 'tabs');
    if (tabsEl) {
      const tabStops: NonNullable<ParaFmt['tabStops']> = [];
      for (const t of directChildren(tabsEl, 'tab')) {
        const val = (getAttr(t, 'val') || 'left').toLowerCase();
        if (val === 'clear') continue;
        const posTwips = parseInt(getAttr(t, 'pos') || '0', 10);
        if (!isNaN(posTwips) && posTwips > 0) {
          tabStops.push({
            pos: twipsToPx(posTwips),
            align: (val === 'center' || val === 'right' || val === 'decimal' ? val : 'left'),
            leader: getAttr(t, 'leader') || undefined,
          });
        }
      }
      if (tabStops.length > 0) {
        tabStops.sort((a, b) => a.pos - b.pos);
        fmt.tabStops = tabStops;
      }
    }

    const shd = directChild(pPr, 'shd');
    const bg = this.parseShadingElement(shd, theme);
    if (bg) fmt.shading = bg;

    const pBdr = directChild(pPr, 'pBdr');
    if (pBdr) {
      const parsedBdr = this.parseBordersElement(pBdr, theme);
      if (parsedBdr) fmt.borders = parsedBdr;
    }

    if (directChild(pPr, 'pageBreakBefore')) {
      fmt.pageBreak = true;
    }
    if (directChild(pPr, 'keepNext')) {
      fmt.keepNext = true;
    }
    if (directChild(pPr, 'keepLines')) {
      fmt.keepTogether = true;
    }

    let numId: string | undefined;
    let ilvl: number | undefined;
    const numPr = directChild(pPr, 'numPr');
    if (numPr) {
      const ilvlEl = directChild(numPr, 'ilvl');
      const numIdEl = directChild(numPr, 'numId');
      const nid = numIdEl ? getAttr(numIdEl, 'val') : null;
      if (nid && nid !== '0') {
        numId = nid;
        ilvl = parseInt((ilvlEl && getAttr(ilvlEl, 'val')) || '0', 10) || 0;
      } else if (nid === '0') {
        fmt.listType = null;
      }
    }

    return { fmt, pStyleId, numId, ilvl };
  }

  private static async parseStyles(
    zip: JSZip,
    parser: { parseFromString: (xml: string, mime: string) => any },
    theme: ParsedTheme
  ): Promise<{
    styles: Map<string, ParsedStyle>;
    docDefaultRunFmt: Partial<RunFmt>;
    docDefaultParaFmt: Partial<ParaFmt>;
  }> {
    const rawStyles = new Map<string, ParsedStyle>();
    let docDefaultRunFmt: Partial<RunFmt> = { fontFamily: theme.minorFont, fontSize: 11 };
    let docDefaultParaFmt: Partial<ParaFmt> = { lineSpacing: 1.08, spaceAfter: twipsToPx(160) };

    try {
      const stylesFile = zip.file('word/styles.xml');
      if (!stylesFile) return { styles: rawStyles, docDefaultRunFmt, docDefaultParaFmt };
      const doc = parser.parseFromString(await stylesFile.async('text'), 'text/xml');
      const root = directChild(doc, 'styles') || doc.documentElement;
      if (!root) return { styles: rawStyles, docDefaultRunFmt, docDefaultParaFmt };

      const docDefaults = directChild(root, 'docDefaults');
      if (docDefaults) {
        const rPrDef = directChild(directChild(docDefaults, 'rPrDefault'), 'rPr');
        const pPrDef = directChild(directChild(docDefaults, 'pPrDefault'), 'pPr');
        if (rPrDef) docDefaultRunFmt = { ...docDefaultRunFmt, ...this.parseRunFmtNode(rPrDef, theme) };
        if (pPrDef) docDefaultParaFmt = { ...docDefaultParaFmt, ...this.parseParaFmtNode(pPrDef, theme).fmt };
      }

      for (const st of directChildren(root, 'style')) {
        const id = getAttr(st, 'styleId');
        const type = getAttr(st, 'type') || 'paragraph';
        if (!id) continue;
        const basedOnEl = directChild(st, 'basedOn');
        const basedOn = basedOnEl ? getAttr(basedOnEl, 'val') || undefined : undefined;
        const rPr = directChild(st, 'rPr');
        const pPr = directChild(st, 'pPr');
        const tblPr = directChild(st, 'tblPr');
        const tcPr = directChild(st, 'tcPr');

        const parsed: ParsedStyle = {
          id,
          type,
          basedOn,
          runFmt: rPr ? this.parseRunFmtNode(rPr, theme) : {},
          paraFmt: pPr ? this.parseParaFmtNode(pPr, theme).fmt : {},
        };

        if (tblPr) {
          const tblB = directChild(tblPr, 'tblBorders');
          if (tblB) parsed.tblBorders = this.parseBordersElement(tblB, theme);
          const tblShd = directChild(tblPr, 'shd');
          if (tblShd) parsed.tblBg = this.parseShadingElement(tblShd, theme);
          const tblCellMar = directChild(tblPr, 'tblCellMar');
          if (tblCellMar) {
            const leftMar = directChild(tblCellMar, 'left') || directChild(tblCellMar, 'start');
            const w = leftMar ? parseInt(getAttr(leftMar, 'w') || '0', 10) : 0;
            if (w > 0) parsed.tblCellPadding = twipsToPx(w);
          }
        }
        if (tcPr) {
          const tcShd = directChild(tcPr, 'shd');
          if (tcShd && !parsed.tblBg) parsed.tblBg = this.parseShadingElement(tcShd, theme);
        }

        for (const tsp of directChildren(st, 'tblStylePr')) {
          const tspType = getAttr(tsp, 'type');
          const tspRPr = directChild(tsp, 'rPr');
          const tspTcPr = directChild(tsp, 'tcPr');
          const tspShd = tspTcPr ? this.parseShadingElement(directChild(tspTcPr, 'shd'), theme) : undefined;
          if (tspType === 'firstRow') {
            parsed.headerRowStyle = {
              runFmt: tspRPr ? this.parseRunFmtNode(tspRPr, theme) : undefined,
              shading: tspShd,
            };
          } else if (tspType === 'band1Horz') {
            parsed.bandedRowStyle = { shading: tspShd };
          }
        }

        rawStyles.set(id, parsed);
      }

      // Flatten basedOn inheritance chains cleanly
      const resolved = new Map<string, ParsedStyle>();
      const resolveStyle = (id: string, visiting = new Set<string>()): ParsedStyle | undefined => {
        if (resolved.has(id)) return resolved.get(id);
        const cur = rawStyles.get(id);
        if (!cur) return undefined;
        if (visiting.has(id) || !cur.basedOn) {
          resolved.set(id, cur);
          return cur;
        }
        visiting.add(id);
        const base = resolveStyle(cur.basedOn, visiting);
        const merged: ParsedStyle = base
          ? {
              ...cur,
              runFmt: { ...base.runFmt, ...cur.runFmt },
              paraFmt: { ...base.paraFmt, ...cur.paraFmt },
              tblBorders: cur.tblBorders || base.tblBorders,
              tblBg: cur.tblBg || base.tblBg,
              tblCellPadding: cur.tblCellPadding ?? base.tblCellPadding,
              headerRowStyle: cur.headerRowStyle || base.headerRowStyle,
              bandedRowStyle: cur.bandedRowStyle || base.bandedRowStyle,
            }
          : cur;
        resolved.set(id, merged);
        return merged;
      };
      for (const id of rawStyles.keys()) resolveStyle(id);
      return { styles: resolved, docDefaultRunFmt, docDefaultParaFmt };
    } catch {}

    return { styles: rawStyles, docDefaultRunFmt, docDefaultParaFmt };
  }

  // ── Numbering Parsing (word/numbering.xml) ─────────────────────────────

  private static async parseNumbering(
    zip: JSZip,
    parser: { parseFromString: (xml: string, mime: string) => any }
  ): Promise<NumberingInfo> {
    const abstractNums = new Map<string, Map<number, NumberingLvl>>();
    const nums = new Map<string, { abstractNumId: string; overrides: Map<number, NumberingLvl> }>();

    try {
      const numFile = zip.file('word/numbering.xml');
      if (!numFile) return { abstractNums, nums };
      const doc = parser.parseFromString(await numFile.async('text'), 'text/xml');
      const root = directChild(doc, 'numbering') || doc.documentElement;
      if (!root) return { abstractNums, nums };

      const parseLvlNode = (lvlNode: any): NumberingLvl => {
        const numFmt = getAttr(directChild(lvlNode, 'numFmt'), 'val') || 'decimal';
        const lvlText = getAttr(directChild(lvlNode, 'lvlText'), 'val') || '';
        const start = parseInt(getAttr(directChild(lvlNode, 'start'), 'val') || '1', 10) || 1;
        const pPr = directChild(lvlNode, 'pPr');
        const ind = pPr ? directChild(pPr, 'ind') : null;
        const rPr = directChild(lvlNode, 'rPr');
        const rFonts = rPr ? directChild(rPr, 'rFonts') : null;
        const leftTwips = ind ? parseInt(getAttr(ind, 'left') || '0', 10) : 0;
        const hangTwips = ind ? parseInt(getAttr(ind, 'hanging') || '0', 10) : 0;

        let bulletChar: string | undefined;
        if (numFmt === 'bullet') {
          const ch = lvlText;
          // Remap common Wingdings/Symbol private-use glyphs to standard Unicode bullets
          if (!ch || ch.charCodeAt(0) >= 0xf000) {
            const ilvl = parseInt(getAttr(lvlNode, 'ilvl') || '0', 10) || 0;
            bulletChar = ['•', '◦', '▪'][ilvl % 3];
          } else {
            bulletChar = ch;
          }
        }
        return {
          numFmt,
          lvlText,
          start,
          leftIndent: leftTwips > 0 ? twipsToPx(leftTwips) : undefined,
          hangingIndent: hangTwips > 0 ? twipsToPx(hangTwips) : undefined,
          bulletChar,
          bulletFont: rFonts ? (getAttr(rFonts, 'ascii') || undefined) : undefined,
        };
      };

      for (const abs of directChildren(root, 'abstractNum')) {
        const absId = getAttr(abs, 'abstractNumId');
        if (!absId) continue;
        const lvls = new Map<number, NumberingLvl>();
        for (const lvl of directChildren(abs, 'lvl')) {
          const ilvl = parseInt(getAttr(lvl, 'ilvl') || '0', 10) || 0;
          lvls.set(ilvl, parseLvlNode(lvl));
        }
        abstractNums.set(absId, lvls);
      }

      for (const n of directChildren(root, 'num')) {
        const numId = getAttr(n, 'numId');
        const absRef = directChild(n, 'abstractNumId');
        const absId = absRef ? getAttr(absRef, 'val') : null;
        if (!numId || !absId) continue;
        const overrides = new Map<number, NumberingLvl>();
        for (const ov of directChildren(n, 'lvlOverride')) {
          const ilvl = parseInt(getAttr(ov, 'ilvl') || '0', 10) || 0;
          const lvl = directChild(ov, 'lvl');
          if (lvl) overrides.set(ilvl, parseLvlNode(lvl));
        }
        nums.set(numId, { abstractNumId: absId, overrides });
      }
    } catch {}

    return { abstractNums, nums };
  }

  private static resolveNumberingFmt(numId: string, ilvl: number, numbering: NumberingInfo): Partial<ParaFmt> {
    const numEntry = numbering.nums.get(numId);
    if (!numEntry) return {};
      const lvl = numEntry.overrides.get(ilvl) || numbering.abstractNums.get(numEntry.abstractNumId)?.get(ilvl);
      if (!lvl) return {};

      const indentPatch: Partial<ParaFmt> = {};
      if (lvl.leftIndent !== undefined) indentPatch.leftIndent = lvl.leftIndent;
      if (lvl.hangingIndent !== undefined) indentPatch.firstLineIndent = -lvl.hangingIndent;

      if (lvl.numFmt === 'bullet') {
        return {
          ...indentPatch,
          listType: 'bullet',
          listLevel: ilvl,
          bulletType: 'symbol',
          bulletChar: lvl.bulletChar || ['•', '◦', '▪'][ilvl % 3],
        };
      }

      let listFormat = 'decimal';
      if (lvl.numFmt === 'lowerLetter') listFormat = 'lower-alpha';
      else if (lvl.numFmt === 'upperLetter') listFormat = 'upper-alpha';
      else if (lvl.numFmt === 'lowerRoman') listFormat = 'lower-roman';
      else if (lvl.numFmt === 'upperRoman') listFormat = 'upper-roman';

      const suffix = lvl.lvlText.endsWith(')') ? ')' : lvl.lvlText.endsWith('.') ? '.' : '.';
      return {
        ...indentPatch,
        listType: /%[2-9]/.test(lvl.lvlText) ? 'multilevel' : 'number',
        listLevel: ilvl,
        listFormat,
        numberSuffix: suffix,
        listStartAt: lvl.start > 1 ? lvl.start : undefined,
      };
  }

  // ── Page Setup & Headers / Footers ─────────────────────────────────────

  private static parseSectPrPageSetup(sectPr: any, fallback: PageSetup, theme: ParsedTheme): PageSetup {
    const ps: PageSetup = { ...fallback };
    const pgSz = directChild(sectPr, 'pgSz');
    if (pgSz) {
      const w = parseInt(getAttr(pgSz, 'w') || '12240', 10);
      const h = parseInt(getAttr(pgSz, 'h') || '15840', 10);
      const orient = (getAttr(pgSz, 'orient') || '').toLowerCase();
      if (!isNaN(w) && w > 0) ps.width = twipsToPx(w);
      if (!isNaN(h) && h > 0) ps.height = twipsToPx(h);
      if (orient === 'landscape' && ps.width < ps.height) {
        const tmp = ps.width;
        ps.width = ps.height;
        ps.height = tmp;
      }
    }
    const pgMar = directChild(sectPr, 'pgMar');
    if (pgMar) {
      const top = parseInt(getAttr(pgMar, 'top') || '1440', 10);
      const bottom = parseInt(getAttr(pgMar, 'bottom') || '1440', 10);
      const left = parseInt(getAttr(pgMar, 'left') || '1440', 10);
      const right = parseInt(getAttr(pgMar, 'right') || '1440', 10);
      const hdr = parseInt(getAttr(pgMar, 'header') || '', 10);
      const ftr = parseInt(getAttr(pgMar, 'footer') || '', 10);
      if (!isNaN(top)) ps.marginTop = twipsToPx(Math.abs(top));
      if (!isNaN(bottom)) ps.marginBottom = twipsToPx(Math.abs(bottom));
      if (!isNaN(left)) ps.marginLeft = twipsToPx(left);
      if (!isNaN(right)) ps.marginRight = twipsToPx(right);
      if (!isNaN(hdr) && hdr >= 0) ps.headerDist = twipsToPx(hdr);
      if (!isNaN(ftr) && ftr >= 0) ps.footerDist = twipsToPx(ftr);
    }
    const colsEl = directChild(sectPr, 'cols');
    if (colsEl) {
      const num = parseInt(getAttr(colsEl, 'num') || '1', 10);
      if (!isNaN(num) && num > 1) ps.cols = Math.min(3, num);
    }
    const pgBorders = directChild(sectPr, 'pgBorders');
    if (pgBorders) {
      const parsedBdr = this.parseBordersElement(pgBorders, theme);
      const sample = parsedBdr?.top || parsedBdr?.bottom || parsedBdr?.left || parsedBdr?.right;
      if (parsedBdr && sample) {
        ps.pageBorder = {
          style: sample.style === 'thick' ? 'solid' : (sample.style === 'single' ? 'solid' : sample.style),
          width: sample.width,
          color: sample.color,
          top: Boolean(parsedBdr.top),
          bottom: Boolean(parsedBdr.bottom),
          left: Boolean(parsedBdr.left),
          right: Boolean(parsedBdr.right),
          applyTo: getAttr(pgBorders, 'display') === 'firstPage' ? 'firstPage' : 'all',
        };
      }
    }
    return ps;
  }

  private static async parseSectionHeadersFooters(
    sectPr: any,
    docRels: Map<string, { id: string; type: string; target: string }>,
    ctx: ParseContext,
    pageSetup: PageSetup
  ): Promise<{
    headers: HeaderFooterModel[];
    footers: HeaderFooterModel[];
    differentFirstPage: boolean;
    differentOddEven: boolean;
  }> {
    const headers: HeaderFooterModel[] = [];
    const footers: HeaderFooterModel[] = [];
    const differentFirstPage = Boolean(directChild(sectPr, 'titlePg'));
    let differentOddEven = false;
    const contentW = Math.max(120, pageSetup.width - pageSetup.marginLeft - pageSetup.marginRight);

    const parseHFPart = async (targetPath: string, typeVal: string): Promise<HeaderFooterModel | null> => {
      const file = ctx.zip.file(targetPath);
      if (!file) return null;
      const xml = await file.async('text');
      const doc = ctx.parser.parseFromString(xml, 'text/xml');
      const root = doc.documentElement;
      if (!root) return null;

      const fileName = targetPath.split('/').pop() || '';
      const relsPath = `word/_rels/${fileName}.rels`;
      const hfRels = await this.readRels(ctx.zip, relsPath, 'word', ctx.parser);
      const hfImgs = await this.loadRelImages(ctx.zip, hfRels);

      const hfParas: DocPara[] = [];
      for (const ch of this.flattenContainerNodes(directChildren(root))) {
        if (tagMatches(ch, 'p')) {
          const res = await this.processParagraph(ch, ctx, hfImgs, contentW);
          hfParas.push(...res.boxedParas, res.para);
        } else if (tagMatches(ch, 'tbl')) {
          const tp = await this.processTable(ch, ctx, hfImgs, contentW);
          hfParas.push(...tp);
        }
      }

      const hfType: HeaderFooterType =
        typeVal === 'first' ? 'first' : typeVal === 'even' ? 'even' : 'default';
      if (hfType === 'even') differentOddEven = true;

      return { id: uid(), type: hfType, paras: hfParas };
    };

    for (const hr of directChildren(sectPr, 'headerReference')) {
      const rId = getRelAttr(hr, 'id');
      const hType = (getAttr(hr, 'type') || 'default').toLowerCase();
      const rel = rId ? docRels.get(rId) : undefined;
      if (rel) {
        const model = await parseHFPart(rel.target, hType);
        if (model && model.paras.some(p => p.runs.some(r => r.text.trim() || r.fmt.inlineImage))) {
          headers.push(model);
        }
      }
    }

    for (const fr of directChildren(sectPr, 'footerReference')) {
      const rId = getRelAttr(fr, 'id');
      const fType = (getAttr(fr, 'type') || 'default').toLowerCase();
      const rel = rId ? docRels.get(rId) : undefined;
      if (rel) {
        const model = await parseHFPart(rel.target, fType);
        if (model && model.paras.some(p => p.runs.some(r => r.text.trim() || r.fmt.inlineImage))) {
          footers.push(model);
        }
      }
    }

    return { headers, footers, differentFirstPage, differentOddEven };
  }

  // ── Container & Node Unwrapping (SDT / AlternateContent) ───────────────

  private static unwrapAlternateContent(node: any): any[] {
    if (tagMatches(node, 'AlternateContent')) {
      const choice = directChild(node, 'Choice');
      if (choice) return directChildren(choice);
      const fb = directChild(node, 'Fallback');
      if (fb) return directChildren(fb);
      return [];
    }
    return [node];
  }

  private static flattenContainerNodes(nodes: any[]): any[] {
    const out: any[] = [];
    for (const n of nodes) {
      if (tagMatches(n, 'AlternateContent')) {
        out.push(...this.flattenContainerNodes(this.unwrapAlternateContent(n)));
      } else if (tagMatches(n, 'sdt')) {
        const content = directChild(n, 'sdtContent');
        if (content) out.push(...this.flattenContainerNodes(directChildren(content)));
      } else if (tagMatches(n, 'ins')) {
        out.push(...this.flattenContainerNodes(directChildren(n)));
      } else if (tagMatches(n, 'del')) {
        // Skip deleted revision content
      } else {
        out.push(n);
      }
    }
    return out;
  }

  // ── Paragraph & Run Processing ─────────────────────────────────────────

  private static async processParagraph(
    pNode: any,
    ctx: ParseContext,
    imageMap: Map<string, string>,
    availWidthPx: number,
    tableMeta?: Partial<ParaFmt>,
    extraRunFmt?: Partial<RunFmt>
  ): Promise<{ para: DocPara; boxedParas: DocPara[]; endsWithPageBreak: boolean }> {
    const pPr = directChild(pNode, 'pPr');
    const { fmt: rawParaFmt, pStyleId, numId, ilvl } = this.parseParaFmtNode(pPr, ctx.theme);

    const styleObj = pStyleId ? ctx.styles.get(pStyleId) : ctx.styles.get('Normal');
    const numFmt = numId !== undefined ? this.resolveNumberingFmt(numId, ilvl ?? 0, ctx.numbering) : {};

    const baseDefaults = tableMeta
      ? { ...ctx.docDefaultParaFmt, spaceBefore: 0, spaceAfter: 0 }
      : ctx.docDefaultParaFmt;

    // Combine: defaults -> named style -> numbering -> direct pPr -> table metadata
    const paraFmt: ParaFmt = {
      ...baseDefaults,
      ...(styleObj?.paraFmt || {}),
      ...numFmt,
      ...rawParaFmt,
      ...(tableMeta || {}),
    };

    const pDefaultRunFmt: RunFmt = {
      ...ctx.docDefaultRunFmt,
      ...(styleObj?.runFmt || {}),
      ...(extraRunFmt || {}),
      ...(pPr && directChild(pPr, 'rPr') ? this.parseRunFmtNode(directChild(pPr, 'rPr'), ctx.theme) : {}),
    };

    const runs: DocRun[] = [];
    const boxedParas: DocPara[] = [];
    let endsWithPageBreak = false;
    let inFieldInstr = false;
    let currentFieldName = '';

    const extractRunChildren = async (rNode: any, runFmt: RunFmt) => {
      for (const rawSub of directChildren(rNode)) {
        for (const subChild of this.unwrapAlternateContent(rawSub)) {
          const tag = localNameOf(subChild).toLowerCase();
          if (tag === 'rpr') continue;

          if (tag === 'fldchar') {
            const ft = (getAttr(subChild, 'fldCharType') || '').toLowerCase();
            if (ft === 'begin') {
              inFieldInstr = true;
              currentFieldName = '';
            } else if (ft === 'separate') {
              inFieldInstr = false;
            } else if (ft === 'end') {
              inFieldInstr = false;
              currentFieldName = '';
            }
          } else if (tag === 'instrtext') {
            const instr = (subChild.textContent || '').trim().toUpperCase();
            if (instr.startsWith('PAGE') && !instr.startsWith('PAGEREF')) currentFieldName = 'PAGE';
            else if (instr.startsWith('NUMPAGES')) currentFieldName = 'NUMPAGES';
          } else if (tag === 't') {
            let txt = subChild.textContent || '';
            if (currentFieldName === 'PAGE') {
              txt = '{PAGE}';
              currentFieldName = '';
            } else if (currentFieldName === 'NUMPAGES') {
              txt = '{NUMPAGES}';
              currentFieldName = '';
            }
            if (txt && !inFieldInstr) {
              runs.push({ id: uid(), text: txt, fmt: runFmt });
            }
          } else if (tag === 'br') {
            const brType = (getAttr(subChild, 'type') || '').toLowerCase();
            if (brType === 'page') {
              endsWithPageBreak = true;
            } else {
              runs.push({ id: uid(), text: '\n', fmt: runFmt });
            }
          } else if (tag === 'tab') {
            runs.push({ id: uid(), text: '\t', fmt: runFmt });
          } else if (tag === 'drawing' || tag === 'pict') {
            // Check for TextBox inside drawing/pict first (wps:txbx / w:txbxContent)
            const txbxList = findDescendants(subChild, 'txbxContent');
            if (txbxList.length > 0) {
              // Avoid duplicate fallback textboxes inside AlternateContent
              const tbTarget = txbxList[0];
              for (const tpNode of directChildren(tbTarget, 'p')) {
                const subRes = await this.processParagraph(tpNode, ctx, imageMap, Math.max(120, availWidthPx - 16));
                boxedParas.push({
                  ...subRes.para,
                  fmt: {
                    ...subRes.para.fmt,
                    borders: subRes.para.fmt.borders || {
                      top: { width: 1, style: 'single', color: '#cbd5e1' },
                      bottom: { width: 1, style: 'single', color: '#cbd5e1' },
                      left: { width: 1, style: 'single', color: '#cbd5e1' },
                      right: { width: 1, style: 'single', color: '#cbd5e1' },
                    },
                    leftIndent: subRes.para.fmt.leftIndent ?? 8,
                    rightIndent: subRes.para.fmt.rightIndent ?? 8,
                  },
                });
              }
            } else {
              // Embedded image
              const blips = findDescendants(subChild, 'blip');
              const vImages = findDescendants(subChild, 'imagedata');
              const rId =
                (blips[0] && (getRelAttr(blips[0], 'embed') || getAttr(blips[0], 'embed'))) ||
                (vImages[0] && (getRelAttr(vImages[0], 'id') || getAttr(vImages[0], 'id'))) ||
                '';
              if (rId && imageMap.has(rId)) {
                const maxImgW = Math.max(24, Math.min(600, availWidthPx));
                let w = Math.min(360, maxImgW);
                let h = Math.round(w * 0.75);
                const extent = findDescendants(subChild, 'extent')[0];
                if (extent) {
                  const cx = parseInt(getAttr(extent, 'cx') || '0', 10);
                  const cy = parseInt(getAttr(extent, 'cy') || '0', 10);
                  if (cx > 0 && cy > 0) {
                    const origW = Math.round(cx / 9525);
                    const origH = Math.round(cy / 9525);
                    w = Math.min(maxImgW, Math.max(8, origW));
                    h = Math.max(8, Math.round((origH * w) / Math.max(1, origW)));
                  }
                }
                runs.push({
                  id: uid(),
                  text: '\uFFFC',
                  fmt: {
                    ...runFmt,
                    inlineImage: imageMap.get(rId)!,
                    imageWidth: w,
                    imageHeight: h,
                  },
                });
              }
            }
          }
        }
      }
    };

    for (const child of this.flattenContainerNodes(directChildren(pNode))) {
      if (tagMatches(child, 'r')) {
        const directRPr = directChild(child, 'rPr');
        const rStyleId = directRPr ? getAttr(directChild(directRPr, 'rStyle'), 'val') : null;
        const rStyleFmt = rStyleId ? ctx.styles.get(rStyleId)?.runFmt || {} : {};
        const runFmt: RunFmt = {
          ...pDefaultRunFmt,
          ...rStyleFmt,
          ...(directRPr ? this.parseRunFmtNode(directRPr, ctx.theme) : {}),
        };
        await extractRunChildren(child, runFmt);
      } else if (tagMatches(child, 'hyperlink')) {
        for (const lr of this.flattenContainerNodes(directChildren(child))) {
          if (tagMatches(lr, 'r')) {
            const directRPr = directChild(lr, 'rPr');
            const runFmt: RunFmt = {
              ...pDefaultRunFmt,
              ...(directRPr ? this.parseRunFmtNode(directRPr, ctx.theme) : {}),
              color: '#0563c1',
              underline: true,
            };
            await extractRunChildren(lr, runFmt);
          }
        }
      } else if (tagMatches(child, 'fldSimple')) {
        const instr = (getAttr(child, 'instr') || '').trim().toUpperCase();
        const fieldText = instr.startsWith('NUMPAGES') ? '{NUMPAGES}' : instr.startsWith('PAGE') ? '{PAGE}' : '';
        if (fieldText) {
          runs.push({ id: uid(), text: fieldText, fmt: pDefaultRunFmt });
        } else {
          for (const fr of directChildren(child, 'r')) {
            const directRPr = directChild(fr, 'rPr');
            const runFmt: RunFmt = { ...pDefaultRunFmt, ...(directRPr ? this.parseRunFmtNode(directRPr, ctx.theme) : {}) };
            await extractRunChildren(fr, runFmt);
          }
        }
      }
    }

    // Merge consecutive runs with identical formatting to keep document clean & fast
    const mergedRuns: DocRun[] = [];
    for (const r of runs) {
      const prev = mergedRuns[mergedRuns.length - 1];
      if (
        prev &&
        !r.fmt.inlineImage &&
        !prev.fmt.inlineImage &&
        JSON.stringify(prev.fmt) === JSON.stringify(r.fmt)
      ) {
        prev.text += r.text;
      } else {
        mergedRuns.push(r);
      }
    }

    if (mergedRuns.length === 0) {
      mergedRuns.push({ id: uid(), text: '', fmt: pDefaultRunFmt });
    }

    return {
      para: { id: uid(), runs: mergedRuns, fmt: paraFmt },
      boxedParas,
      endsWithPageBreak,
    };
  }

  // ── Table Processing ───────────────────────────────────────────────────

  private static async processTable(
    tblNode: any,
    ctx: ParseContext,
    imageMap: Map<string, string>,
    contentW: number
  ): Promise<DocPara[]> {
    const out: DocPara[] = [];
    const tableId = uid();

    const trNodes = directChildren(tblNode, 'tr');
    const numRows = trNodes.length;
    if (numRows === 0) return out;

    const tblPr = directChild(tblNode, 'tblPr');
    const tblStyleEl = tblPr ? directChild(tblPr, 'tblStyle') : null;
    const tblStyleId = tblStyleEl ? getAttr(tblStyleEl, 'val') || undefined : undefined;
    const tblStyleObj = tblStyleId ? ctx.styles.get(tblStyleId) : undefined;

    const tblBordersRaw = tblPr ? this.parseBordersElement(directChild(tblPr, 'tblBorders'), ctx.theme) : undefined;
    const effectiveTblBorders: TableGridBorders | undefined = tblBordersRaw || tblStyleObj?.tblBorders;

    const tblBg =
      (tblPr && this.parseShadingElement(directChild(tblPr, 'shd'), ctx.theme)) ||
      tblStyleObj?.tblBg;

    let defaultCellPad = tblStyleObj?.tblCellPadding ?? 6;
    let defaultCellPadY = 4;
    const tblCellMar = tblPr ? directChild(tblPr, 'tblCellMar') : null;
    if (tblCellMar) {
      const leftMar = directChild(tblCellMar, 'left') || directChild(tblCellMar, 'start');
      const marW = leftMar ? parseInt(getAttr(leftMar, 'w') || '0', 10) : 0;
      if (marW > 0) defaultCellPad = Math.max(2, twipsToPx(marW));
      const topMar = directChild(tblCellMar, 'top');
      const marH = topMar ? parseInt(getAttr(topMar, 'w') || '0', 10) : 0;
      if (marH > 0) defaultCellPadY = Math.max(2, twipsToPx(marH));
    }

    // Target overall table width (w:tblW dxa or pct)
    let targetTableW = contentW;
    let hasTargetPctOrFull = false;
    const tblWEl = tblPr ? directChild(tblPr, 'tblW') : null;
    if (tblWEl) {
      const twVal = parseInt(getAttr(tblWEl, 'w') || '0', 10);
      const twType = (getAttr(tblWEl, 'type') || 'dxa').toLowerCase();
      if (twType === 'pct' && twVal > 0) {
        targetTableW = Math.max(120, Math.round(contentW * Math.min(1, twVal / 5000)));
        hasTargetPctOrFull = twVal >= 4800;
      } else if (twType === 'dxa' && twVal > 0) {
        targetTableW = Math.min(contentW, Math.max(120, twipsToPx(twVal)));
      }
    }

    // 1. Parse column grid widths in px (twips / 15)
    const tblGrid = directChild(tblNode, 'tblGrid');
    let colWidths: number[] = [];
    if (tblGrid) {
      colWidths = directChildren(tblGrid, 'gridCol').map((gc) => {
        const w = parseInt(getAttr(gc, 'w') || '1440', 10);
        return Math.max(24, twipsToPx(isNaN(w) ? 1440 : w));
      });
    }

    // Determine max logical column count across all rows (handling absent tblGrid or extra cols)
    let maxLogicalCols = colWidths.length;
    for (const tr of trNodes) {
      let rowCols = 0;
      for (const tc of directChildren(tr, 'tc')) {
        const tcPr = directChild(tc, 'tcPr');
        const gs = tcPr ? parseInt(getAttr(directChild(tcPr, 'gridSpan'), 'val') || '1', 10) : 1;
        rowCols += Math.max(1, isNaN(gs) ? 1 : gs);
      }
      if (rowCols > maxLogicalCols) maxLogicalCols = rowCols;
    }

    if (colWidths.length === 0 && maxLogicalCols > 0) {
      const evenW = Math.max(40, Math.floor(targetTableW / maxLogicalCols));
      colWidths = new Array(maxLogicalCols).fill(evenW);
    } else if (colWidths.length < maxLogicalCols) {
      const avg = colWidths.length > 0 ? Math.round(colWidths.reduce((a, b) => a + b, 0) / colWidths.length) : 80;
      while (colWidths.length < maxLogicalCols) colWidths.push(avg);
    }

    // Proportionally fit table to target width (shrink if wider than contentW; expand if 100% pct table was narrower)
    const sumColW = colWidths.reduce((a, b) => a + b, 0);
    if (sumColW > 0 && (sumColW > contentW || (hasTargetPctOrFull && sumColW < targetTableW * 0.92))) {
      const scale = (sumColW > contentW ? contentW : targetTableW) / sumColW;
      colWidths = colWidths.map((w) => Math.max(24, Math.floor(w * scale)));
    }

    // 2. Track vertical merges (w:vMerge) across rows
    interface ActiveVMerge {
      anchorParas: DocPara[];
      rowSpan: number;
    }
    const vMergeSlots = new Map<number, ActiveVMerge>();

    for (let rIdx = 0; rIdx < numRows; rIdx++) {
      const trNode = trNodes[rIdx];
      const rowId = uid();
      const trPr = directChild(trNode, 'trPr');
      const isTblHeader = Boolean(trPr && directChild(trPr, 'tblHeader')) || (Boolean(tblStyleObj?.headerRowStyle) && rIdx === 0);
      const isCantSplit = Boolean(trPr && directChild(trPr, 'cantSplit'));

      let minRowHeight: number | undefined;
      if (trPr) {
        const trHeight = directChild(trPr, 'trHeight');
        if (trHeight) {
          const hVal = parseInt(getAttr(trHeight, 'val') || '0', 10);
          if (!isNaN(hVal) && hVal > 0) minRowHeight = twipsToPx(hVal);
        }
      }

      const tcNodes = directChildren(trNode, 'tc');
      let colCursor = 0;

      for (const tcNode of tcNodes) {
        const cellId = uid();
        const tcPr = directChild(tcNode, 'tcPr');

        let colSpan = 1;
        let vMergeVal: string | null = null;
        let hasVMerge = false;
        let cellShading: string | undefined;
        let cellBorders: TableGridBorders | undefined;
        let cellVAlign: 'top' | 'middle' | 'bottom' | undefined;
        let cellPad = defaultCellPad;
        let cellPadY = defaultCellPadY;

        if (tcPr) {
          const gridSpanEl = directChild(tcPr, 'gridSpan');
          if (gridSpanEl) {
            colSpan = Math.max(1, parseInt(getAttr(gridSpanEl, 'val') || '1', 10) || 1);
          }
          const vMergeEl = directChild(tcPr, 'vMerge');
          if (vMergeEl) {
            hasVMerge = true;
            vMergeVal = getAttr(vMergeEl, 'val');
          }
          cellShading = this.parseShadingElement(directChild(tcPr, 'shd'), ctx.theme);
          const tcBdrEl = directChild(tcPr, 'tcBorders');
          if (tcBdrEl) cellBorders = this.parseBordersElement(tcBdrEl, ctx.theme);
          const vAlignEl = directChild(tcPr, 'vAlign');
          if (vAlignEl) {
            const va = (getAttr(vAlignEl, 'val') || '').toLowerCase();
            if (va === 'center' || va === 'middle') cellVAlign = 'middle';
            else if (va === 'bottom') cellVAlign = 'bottom';
            else if (va === 'top') cellVAlign = 'top';
          }
          const tcMar = directChild(tcPr, 'tcMar');
          if (tcMar) {
            const lm = directChild(tcMar, 'left') || directChild(tcMar, 'start');
            const lw = lm ? parseInt(getAttr(lm, 'w') || '0', 10) : 0;
            if (lw > 0) cellPad = Math.max(2, twipsToPx(lw));
            const tm = directChild(tcMar, 'top');
            const th = tm ? parseInt(getAttr(tm, 'w') || '0', 10) : 0;
            if (th > 0) cellPadY = Math.max(2, twipsToPx(th));
          }
        }

        const cIdx = colCursor;
        colCursor += colSpan;

        // Determine resolved borders for this cell (edge vs insideH/insideV, overridden by tcBorders)
        const fallbackBorder: BorderDef = { width: 1, style: 'single', color: '#D1D5DB' };
        const baseTop = effectiveTblBorders
          ? (rIdx === 0 ? effectiveTblBorders.top : effectiveTblBorders.insideH || effectiveTblBorders.top)
          : fallbackBorder;
        const baseBottom = effectiveTblBorders
          ? (rIdx === numRows - 1 ? effectiveTblBorders.bottom : effectiveTblBorders.insideH || effectiveTblBorders.bottom)
          : fallbackBorder;
        const baseLeft = effectiveTblBorders
          ? (cIdx === 0 ? effectiveTblBorders.left : effectiveTblBorders.insideV || effectiveTblBorders.left)
          : fallbackBorder;
        const baseRight = effectiveTblBorders
          ? (cIdx + colSpan >= maxLogicalCols ? effectiveTblBorders.right : effectiveTblBorders.insideV || effectiveTblBorders.right)
          : fallbackBorder;

        const cleanZeroBorder = (b?: BorderDef) => (b && b.width > 0 ? b : undefined);
        const resolvedBorders: ParaBorders = {
          top: cleanZeroBorder(cellBorders?.top !== undefined ? cellBorders.top : baseTop),
          bottom: cleanZeroBorder(cellBorders?.bottom !== undefined ? cellBorders.bottom : baseBottom),
          left: cleanZeroBorder(cellBorders?.left !== undefined ? cellBorders.left : baseLeft),
          right: cleanZeroBorder(cellBorders?.right !== undefined ? cellBorders.right : baseRight),
        };

        const rowBgFallback =
          rIdx === 0 && isTblHeader
            ? tblStyleObj?.headerRowStyle?.shading
            : rIdx % 2 === 1
            ? tblStyleObj?.bandedRowStyle?.shading
            : undefined;
        const resolvedBg = cellShading || rowBgFallback || tblBg;

        const isVMergeContinuation = hasVMerge && vMergeVal !== 'restart';
        const isVMergeRestart = hasVMerge && vMergeVal === 'restart';

        const cellWidthPx = Math.max(
          24,
          colWidths.slice(cIdx, cIdx + colSpan).reduce((a, b) => a + b, 0) - cellPad * 2
        );

        const tableMeta: Partial<ParaFmt> = {
          tableId,
          tableRowId: rowId,
          tableCellId: cellId,
          tableRowIdx: rIdx,
          tableColIdx: cIdx,
          tableColSpan: colSpan,
          tableRowSpan: 1,
          isCovered: isVMergeContinuation,
          tableColWidths: colWidths,
          tableHeaderRow: isTblHeader,
          tableCellPadding: cellPad,
          tableCellPadY: cellPadY,
          cellVAlign,
          minRowHeight,
          cantSplit: isCantSplit,
          shading: resolvedBg,
          tableBg: resolvedBg,
          borders: resolvedBorders,
          tableBorders: resolvedBorders,
        };

        const tblHeaderExtraRunFmt = isTblHeader ? tblStyleObj?.headerRowStyle?.runFmt : undefined;
        const createdCellParas: DocPara[] = [];
        for (const tcChild of this.flattenContainerNodes(directChildren(tcNode))) {
          if (tagMatches(tcChild, 'p')) {
            const res = await this.processParagraph(tcChild, ctx, imageMap, cellWidthPx, tableMeta, tblHeaderExtraRunFmt);
            createdCellParas.push(...res.boxedParas, res.para);
          } else if (tagMatches(tcChild, 'tbl')) {
            // Flatten nested table paragraphs gracefully inside cell width
            const nestedTextLines = findDescendants(tcChild, 'p');
            for (const np of nestedTextLines) {
              const res = await this.processParagraph(np, ctx, imageMap, cellWidthPx, tableMeta, tblHeaderExtraRunFmt);
              createdCellParas.push(res.para);
            }
          }
        }

        if (createdCellParas.length === 0) {
          createdCellParas.push({
            id: uid(),
            runs: [{ id: uid(), text: '', fmt: { ...ctx.docDefaultRunFmt } }],
            fmt: tableMeta,
          });
        }

        if (isVMergeContinuation && vMergeSlots.has(cIdx)) {
          const active = vMergeSlots.get(cIdx)!;
          active.rowSpan++;
          for (const ap of active.anchorParas) {
            ap.fmt.tableRowSpan = active.rowSpan;
          }
        } else if (isVMergeRestart) {
          vMergeSlots.set(cIdx, { anchorParas: createdCellParas, rowSpan: 1 });
        } else {
          vMergeSlots.delete(cIdx);
        }

        out.push(...createdCellParas);
      }
    }

    return out;
  }
}

interface ParseContext {
  zip: JSZip;
  parser: { parseFromString: (xml: string, mime: string) => any };
  theme: ParsedTheme;
  styles: Map<string, ParsedStyle>;
  docDefaultRunFmt: Partial<RunFmt>;
  docDefaultParaFmt: Partial<ParaFmt>;
  numbering: NumberingInfo;
  imageCache: Map<string, string>;
}
