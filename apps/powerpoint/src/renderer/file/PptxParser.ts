import JSZip from 'jszip';
import {
  Presentation,
  Slide,
  Shape,
  ShapeType,
  ShapeFormat,
  SlideLayout,
  PptTextRun,
  PptTableCellStyle,
} from '@officex/presentation-core';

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

function localNameOf(node: any): string {
  if (!node) return '';
  if (node.localName) return String(node.localName);
  const name = String(node.nodeName || node.tagName || '');
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

function childElements(parent: any, targetLocalName?: string): any[] {
  const result: any[] = [];
  if (!parent || !parent.childNodes) return result;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1) {
      if (!targetLocalName || localNameOf(child) === targetLocalName) {
        result.push(child);
      }
    }
  }
  return result;
}

function firstChild(parent: any, targetLocalName: string): any | null {
  if (!parent || !parent.childNodes) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && localNameOf(child) === targetLocalName) {
      return child;
    }
  }
  return null;
}

function findDescendants(root: any, targetLocalName: string): any[] {
  const result: any[] = [];
  if (!root || !root.childNodes) return result;
  const walk = (node: any) => {
    if (!node || !node.childNodes) return;
    for (let i = 0; i < node.childNodes.length; i++) {
      const child = node.childNodes[i];
      if (child.nodeType === 1) {
        if (localNameOf(child) === targetLocalName) {
          result.push(child);
        }
        walk(child);
      }
    }
  };
  walk(root);
  return result;
}

function getAttr(node: any, attrName: string): string | null {
  if (!node || !node.attributes) return null;
  if (typeof node.getAttribute === 'function') {
    const direct = node.getAttribute(attrName);
    if (direct !== null && direct !== '') return direct;
  }
  for (let i = 0; i < node.attributes.length; i++) {
    const a = node.attributes[i];
    if (a.name === attrName || a.localName === attrName || String(a.name).endsWith(`:${attrName}`)) {
      return a.value;
    }
  }
  return null;
}

function getRelAttr(node: any, localName: string): string | null {
  if (!node || !node.attributes) return null;
  if (typeof node.getAttribute === 'function') {
    const rPrefixed = node.getAttribute(`r:${localName}`);
    if (rPrefixed) return rPrefixed;
  }
  for (let i = 0; i < node.attributes.length; i++) {
    const a = node.attributes[i];
    const name = String(a.name || '');
    if (
      name === `r:${localName}` ||
      (name.includes(':') && (a.localName === localName || name.endsWith(`:${localName}`)))
    ) {
      return a.value;
    }
  }
  return null;
}

function normalizeZipPath(baseDir: string, target: string): string {
  const cleaned = target.replace(/\\/g, '/');
  if (cleaned.startsWith('/')) {
    return cleaned.replace(/^\/+/, '');
  }
  const parts = (baseDir ? `${baseDir}/${cleaned}` : cleaned).split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function getDirOf(pathStr: string): string {
  return pathStr.includes('/') ? pathStr.slice(0, pathStr.lastIndexOf('/')) : '';
}

function getRelsPathFor(partPath: string): string {
  const dir = getDirOf(partPath);
  const base = partPath.split('/').pop() ?? '';
  return dir ? `${dir}/_rels/${base}.rels` : `_rels/${base}.rels`;
}

function getMimeFromExt(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'gif': return 'image/gif';
    case 'webp': return 'image/webp';
    case 'svg': return 'image/svg+xml';
    case 'bmp': return 'image/bmp';
    default: return 'image/png';
  }
}

interface RelEntry {
  id: string;
  type: string;
  target: string;
}

interface TransformBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  flipH?: boolean;
  flipV?: boolean;
}

interface ThemeData {
  colors: Record<string, string>;
  majorFont: string;
  minorFont: string;
}

interface PlaceholderDef {
  box?: TransformBox;
  textStyle?: {
    fontSize?: number;
    fontFamily?: string;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    textAlign?: 'left' | 'center' | 'right' | 'justify';
  };
}

const DEFAULT_THEME_COLORS: Record<string, string> = {
  dk1: '#000000',
  lt1: '#ffffff',
  dk2: '#1f497d',
  lt2: '#eeece1',
  tx1: '#000000',
  bg1: '#ffffff',
  tx2: '#1f497d',
  bg2: '#eeece1',
  accent1: '#4f81bd',
  accent2: '#c0504d',
  accent3: '#9bbb59',
  accent4: '#8064a2',
  accent5: '#4bacc6',
  accent6: '#f79646',
  hlink: '#0563c1',
  folHlink: '#954f72',
};

const PRST_TO_SHAPE: Record<string, ShapeType> = {
  rect: 'rectangle',
  roundRect: 'rounded-rect',
  round1Rect: 'rounded-rect',
  round2SameRect: 'rounded-rect',
  snip1Rect: 'rectangle',
  snip2SameRect: 'rectangle',
  ellipse: 'circle',
  oval: 'circle',
  triangle: 'triangle',
  rtTriangle: 'right-triangle',
  parallelogram: 'parallelogram',
  trapezoid: 'trapezoid',
  nonIsoscelesTrapezoid: 'trapezoid',
  pentagon: 'pentagon',
  homePlate: 'pentagon',
  chevron: 'pentagon',
  hexagon: 'hexagon',
  octagon: 'octagon',
  plus: 'plus',
  mathPlus: 'plus',
  can: 'cylinder',
  cylinder: 'cylinder',
  cube: 'cube',
  donut: 'donut',
  lightningBolt: 'lightning',
  sun: 'sun',
  moon: 'moon',
  cloud: 'cloud',
  star4: 'star-4',
  star5: 'star',
  star6: 'star',
  star8: 'star-8',
  rightArrow: 'arrow-right',
  leftArrow: 'arrow-left',
  upArrow: 'arrow-up',
  downArrow: 'arrow-down',
  leftRightArrow: 'arrow-left-right',
  upDownArrow: 'arrow-up-down',
  wedgeRectCallout: 'callout-rect',
  wedgeRoundRectCallout: 'callout-rounded',
  wedgeEllipseCallout: 'callout-oval',
  line: 'line',
  straightConnector1: 'line',
  bentConnector3: 'line',
  diamond: 'diamond',
  heart: 'heart',
};

const PRESET_COLOR_NAMES: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  gray: '#808080',
  grey: '#808080',
  orange: '#ffa500',
  purple: '#800080',
  dkBlue: '#00008b',
  ltGray: '#d3d3d3',
};

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      case bn: h = (rn - gn) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

export class PptxParser {
  /**
   * Parse a .pptx / .potx OOXML file (base64, ArrayBuffer, or Uint8Array) into a Presentation.
   */
  public static async parse(
    data: string | ArrayBuffer | Uint8Array,
    title?: string
  ): Promise<Presentation> {
    const zip = new JSZip();
    const loadedZip =
      typeof data === 'string'
        ? await zip.loadAsync(data, { base64: true })
        : await zip.loadAsync(data);

    const domParser = getDOMParser();

    // 1. Parse presentation.xml & rels
    let slideWidthEmu = 12192000; // 16:9 standard
    let slideHeightEmu = 6858000;
    let slidePaths: string[] = [];

    const presRels = await this.readRels(loadedZip, 'ppt/_rels/presentation.xml.rels', 'ppt', domParser);
    const presFile = loadedZip.file('ppt/presentation.xml');

    // Find primary theme from presentation.xml.rels (fallback ppt/theme/theme1.xml)
    let defaultThemePath = 'ppt/theme/theme1.xml';
    for (const rel of presRels.values()) {
      if (rel.type.includes('/theme') || rel.target.includes('theme/')) {
        defaultThemePath = rel.target;
        break;
      }
    }
    const baseTheme = await this.loadTheme(loadedZip, defaultThemePath, domParser);

    if (presFile) {
      const presXml = await presFile.async('string');
      const presDoc = domParser.parseFromString(presXml, 'application/xml');

      const sldSz = findDescendants(presDoc, 'sldSz')[0];
      if (sldSz) {
        const cx = Number(getAttr(sldSz, 'cx'));
        const cy = Number(getAttr(sldSz, 'cy'));
        if (cx > 0 && cy > 0) {
          slideWidthEmu = cx;
          slideHeightEmu = cy;
        }
      }

      const sldIds = findDescendants(presDoc, 'sldId');
      for (const sldId of sldIds) {
        const rId = getAttr(sldId, 'id');
        const relId = getRelAttr(sldId, 'id') || (rId && presRels.has(rId) ? rId : null);
        if (relId && presRels.has(relId)) {
          slidePaths.push(presRels.get(relId)!.target);
        }
      }
    }

    if (slidePaths.length === 0) {
      slidePaths = Object.keys(loadedZip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
          const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
          return na - nb;
        });
    }

    // Preserve native slide aspect ratio cleanly centered around width=960
    const canvasW = 960;
    const canvasH = Math.max(360, Math.min(1360, Math.round(canvasW * (slideHeightEmu / slideWidthEmu))));
    const scaleX = canvasW / slideWidthEmu;
    const scaleY = canvasH / slideHeightEmu;

    const cleanTitle = (title || 'Presentation')
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.(pptx?|potx|json|txt)$/i, '') || 'Presentation';

    const presentation = new Presentation(cleanTitle);
    presentation.slideWidth = canvasW;
    presentation.slideHeight = canvasH;

    // Cache loaded layouts/masters to parse multi-slide decks quickly
    const docCache = new Map<string, any>();
    const relsCache = new Map<string, Map<string, RelEntry>>();
    const themeCache = new Map<string, ThemeData>([[defaultThemePath, baseTheme]]);

    const getDoc = async (p: string) => {
      if (docCache.has(p)) return docCache.get(p);
      const f = loadedZip.file(p);
      if (!f) return null;
      const d = domParser.parseFromString(await f.async('string'), 'application/xml');
      docCache.set(p, d);
      return d;
    };

    const getRels = async (p: string) => {
      const rp = getRelsPathFor(p);
      if (relsCache.has(rp)) return relsCache.get(rp)!;
      const r = await this.readRels(loadedZip, rp, getDirOf(p), domParser);
      relsCache.set(rp, r);
      return r;
    };

    for (let i = 0; i < slidePaths.length; i++) {
      const slidePath = slidePaths[i];
      const slideDoc = await getDoc(slidePath);
      if (!slideDoc) continue;

      const slideRels = await getRels(slidePath);

      // Follow slide -> slideLayout -> slideMaster -> theme inheritance chain
      let layoutPath: string | null = null;
      let masterPath: string | null = null;
      let layoutDoc: any = null;
      let masterDoc: any = null;
      let layoutRels = new Map<string, RelEntry>();
      let masterRels = new Map<string, RelEntry>();
      let slideTheme = baseTheme;

      for (const rel of slideRels.values()) {
        if (rel.type.includes('slideLayout')) {
          layoutPath = rel.target;
          break;
        }
      }
      if (layoutPath) {
        layoutDoc = await getDoc(layoutPath);
        layoutRels = await getRels(layoutPath);
        for (const rel of layoutRels.values()) {
          if (rel.type.includes('slideMaster')) {
            masterPath = rel.target;
            break;
          }
        }
      }
      if (masterPath) {
        masterDoc = await getDoc(masterPath);
        masterRels = await getRels(masterPath);
        for (const rel of masterRels.values()) {
          if (rel.type.includes('/theme')) {
            if (!themeCache.has(rel.target)) {
              themeCache.set(rel.target, await this.loadTheme(loadedZip, rel.target, domParser));
            }
            slideTheme = themeCache.get(rel.target)!;
            break;
          }
        }
      }

      const slide = new Slide(i + 1, i === 0 ? 'title' : 'titleAndContent');

      const sldEl = findDescendants(slideDoc, 'sld')[0] || slideDoc.documentElement;
      if (sldEl && getAttr(sldEl, 'show') === '0') {
        slide.isHidden = true;
      }

      // 2a. Background inheritance: slide -> layout -> master
      const bgSlide = await this.extractBackgroundCss(slideDoc, slideRels, loadedZip, slideTheme);
      const bgLayout = !bgSlide && layoutDoc ? await this.extractBackgroundCss(layoutDoc, layoutRels, loadedZip, slideTheme) : null;
      const bgMaster = !bgSlide && !bgLayout && masterDoc ? await this.extractBackgroundCss(masterDoc, masterRels, loadedZip, slideTheme) : null;
      const resolvedBg = bgSlide || bgLayout || bgMaster;
      if (resolvedBg) {
        slide.background = resolvedBg;
      }

      // 2b. Placeholder map from Master + Layout (for omitted xfrm & default styles)
      const phMap = new Map<string, PlaceholderDef>();
      if (masterDoc) {
        this.collectPlaceholderDefs(masterDoc, slideTheme, scaleX, scaleY, phMap);
      }
      if (layoutDoc) {
        this.collectPlaceholderDefs(layoutDoc, slideTheme, scaleX, scaleY, phMap);
      }

      // 2c. Decorative non-placeholder shapes from Master -> Layout -> Slide shapes
      const showMasterOnLayout = layoutDoc ? getAttr(findDescendants(layoutDoc, 'sldLayout')[0] || layoutDoc.documentElement, 'showMasterSp') !== '0' : true;
      const showMasterOnSlide = getAttr(sldEl, 'showMasterSp') !== '0';

      if (masterDoc && showMasterOnLayout && showMasterOnSlide) {
        const mTree = findDescendants(masterDoc, 'spTree')[0];
        if (mTree) {
          await this.parseShapeTree(mTree, slide, masterRels, loadedZip, slideTheme, scaleX, scaleY, canvasW, canvasH, phMap, { skipPlaceholders: true });
        }
      }
      if (layoutDoc && showMasterOnSlide) {
        const lTree = findDescendants(layoutDoc, 'spTree')[0];
        if (lTree) {
          await this.parseShapeTree(lTree, slide, layoutRels, loadedZip, slideTheme, scaleX, scaleY, canvasW, canvasH, phMap, { skipPlaceholders: true });
        }
      }

      // 2d. Slide's own shapes
      const spTree = findDescendants(slideDoc, 'spTree')[0];
      if (spTree) {
        await this.parseShapeTree(spTree, slide, slideRels, loadedZip, slideTheme, scaleX, scaleY, canvasW, canvasH, phMap, { skipPlaceholders: false });
      }

      // Assign explicit ascending zIndex matching PowerPoint XML paint order
      slide.shapes.forEach((s, idx) => {
        s.format.zIndex = idx + 1;
      });

      // Extract speaker notes if linked
      for (const rel of slideRels.values()) {
        if (rel.type.includes('notesSlide')) {
          const notesFile = loadedZip.file(rel.target);
          if (notesFile) {
            const notesXml = await notesFile.async('string');
            const notesDoc = domParser.parseFromString(notesXml, 'application/xml');
            slide.notes = this.extractNotesText(notesDoc);
          }
          break;
        }
      }

      if (i > 0 && slide.shapes.length === 0) {
        slide.layout = 'blank';
      }

      presentation.slides.push(slide);
    }

    if (presentation.slides.length === 0) {
      presentation.addSlide('title');
    } else {
      presentation.activeSlideId = presentation.slides[0].id;
    }

    return presentation;
  }

  /**
   * Parse legacy binary .ppt (OLE2 / CFBF PowerPoint 97-2003) files cleanly.
   */
  public static parseLegacyPpt(
    data: ArrayBuffer | Uint8Array | string,
    title?: string,
    fallbackText?: string
  ): Presentation {
    const bytes = this.toUint8Array(data);
    const cleanTitle = (title || 'Presentation')
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.(pptx?|potx|txt)$/i, '') || 'Presentation';

    const presentation = new Presentation(cleanTitle);

    const stream = this.extractOle2Stream(bytes, 'PowerPoint Document');
    const slideGroups = stream ? this.extractPptDocumentSlides(stream) : [];

    if (slideGroups.length > 0) {
      slideGroups.forEach((lines, idx) => {
        const slide = new Slide(idx + 1, idx === 0 ? 'title' : 'titleAndContent');
        const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
        const heading = nonEmpty[0] || `Slide ${idx + 1}`;
        const body = nonEmpty.slice(1).join('\n');

        slide.addShape(
          new Shape('text', 60, idx === 0 ? 150 : 40, 840, 90, heading, {
            fontSize: idx === 0 ? 36 : 26,
            bold: true,
            color: '#1e293b',
            textAlign: idx === 0 ? 'center' : 'left',
          })
        );

        if (body) {
          slide.addShape(
            new Shape('text', 60, idx === 0 ? 260 : 145, 840, 340, body, {
              fontSize: 18,
              color: '#334155',
              textAlign: idx === 0 ? 'center' : 'left',
            })
          );
        }

        presentation.slides.push(slide);
      });
    } else if (fallbackText && fallbackText.trim() && !fallbackText.startsWith('[')) {
      return this.parseTextToPresentation(fallbackText, cleanTitle);
    } else {
      const recovered = this.extractReadableFallbackText(bytes);
      if (recovered.length > 0) {
        return this.parseTextToPresentation(recovered.join('\n'), cleanTitle);
      }
      const slide = presentation.addSlide('title');
      if (slide.shapes[0]) slide.shapes[0].content = cleanTitle;
      if (slide.shapes[1]) slide.shapes[1].content = 'Đã mở tệp trình chiếu .ppt (chế độ đọc văn bản)';
    }

    presentation.activeSlideId = presentation.slides[0]?.id ?? null;
    return presentation;
  }

  public static parseTextToPresentation(text: string, title?: string): Presentation {
    const cleanTitle = (title || 'Presentation')
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.(pptx?|potx|txt|md|json)$/i, '') || 'Presentation';

    const presentation = new Presentation(cleanTitle);
    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (!normalized) {
      presentation.addSlide('title');
      return presentation;
    }

    const sections = normalized.split(/\n-{3,}\n/).map((s) => s.trim()).filter(Boolean);
    const blocks =
      sections.length > 1
        ? sections
        : normalized.split(/\n{2,}/).reduce<string[]>((acc, para) => {
            const last = acc[acc.length - 1];
            if (!last || last.split('\n').length >= 8) acc.push(para);
            else acc[acc.length - 1] = `${last}\n\n${para}`;
            return acc;
          }, []);

    blocks.forEach((block, idx) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const slide = new Slide(idx + 1, idx === 0 ? 'title' : 'titleAndContent');
      const heading = lines[0]?.replace(/^#+\s*/, '') || `Slide ${idx + 1}`;
      const body = lines.slice(1).join('\n');

      slide.addShape(
        new Shape('text', 60, idx === 0 ? 150 : 40, 840, 80, heading, {
          fontSize: idx === 0 ? 34 : 26,
          bold: true,
          color: '#1e293b',
          textAlign: idx === 0 ? 'center' : 'left',
        })
      );

      if (body) {
        slide.addShape(
          new Shape('text', 60, idx === 0 ? 250 : 140, 840, 340, body, {
            fontSize: 18,
            color: '#334155',
            textAlign: idx === 0 ? 'center' : 'left',
          })
        );
      }
      presentation.slides.push(slide);
    });

    if (presentation.slides.length === 0) presentation.addSlide('title');
    else presentation.activeSlideId = presentation.slides[0].id;

    return presentation;
  }

  // ── Relationships & Theme Loading ──────────────────────────────────────

  private static async readRels(
    zip: JSZip,
    relsPath: string,
    baseDir: string,
    domParser: { parseFromString: (xml: string, mime: string) => any }
  ): Promise<Map<string, RelEntry>> {
    const map = new Map<string, RelEntry>();
    const file = zip.file(relsPath);
    if (!file) return map;

    const xml = await file.async('string');
    const doc = domParser.parseFromString(xml, 'application/xml');
    const rels = findDescendants(doc, 'Relationship');
    for (const rel of rels) {
      const id = getAttr(rel, 'Id') || '';
      const type = getAttr(rel, 'Type') || '';
      const rawTarget = getAttr(rel, 'Target') || '';
      const targetMode = getAttr(rel, 'TargetMode') || '';
      if (!id || !rawTarget || targetMode === 'External') continue;
      map.set(id, { id, type, target: normalizeZipPath(baseDir, rawTarget) });
    }
    return map;
  }

  private static async loadTheme(
    zip: JSZip,
    themePath: string,
    domParser: { parseFromString: (xml: string, mime: string) => any }
  ): Promise<ThemeData> {
    const colors: Record<string, string> = { ...DEFAULT_THEME_COLORS };
    let majorFont = 'Calibri Light';
    let minorFont = 'Calibri';

    const f = zip.file(themePath);
    if (!f) return { colors, majorFont, minorFont };

    const doc = domParser.parseFromString(await f.async('string'), 'application/xml');
    const clrScheme = findDescendants(doc, 'clrScheme')[0];
    if (clrScheme) {
      for (const child of childElements(clrScheme)) {
        const name = localNameOf(child);
        const resolved = this.resolveColorDetailed(child, colors);
        if (resolved) {
          colors[name] = resolved.hex;
          if (name === 'dk1') colors.tx1 = resolved.hex;
          if (name === 'lt1') colors.bg1 = resolved.hex;
          if (name === 'dk2') colors.tx2 = resolved.hex;
          if (name === 'lt2') colors.bg2 = resolved.hex;
        }
      }
    }

    const fontScheme = findDescendants(doc, 'fontScheme')[0];
    if (fontScheme) {
      const maj = firstChild(fontScheme, 'majorFont');
      const min = firstChild(fontScheme, 'minorFont');
      const majLat = maj ? firstChild(maj, 'latin') : null;
      const minLat = min ? firstChild(min, 'latin') : null;
      const majTf = majLat ? getAttr(majLat, 'typeface') : null;
      const minTf = minLat ? getAttr(minLat, 'typeface') : null;
      if (majTf) majorFont = majTf;
      if (minTf) minorFont = minTf;
    }

    return { colors, majorFont, minorFont };
  }

  private static resolveColorDetailed(
    container: any,
    themeColors: Record<string, string>
  ): { hex: string; css: string; alpha: number } | null {
    if (!container) return null;

    let colorNode: any = null;
    let baseHex: string | null = null;

    const srgb = firstChild(container, 'srgbClr') || (localNameOf(container) === 'srgbClr' ? container : null);
    if (srgb) {
      const val = getAttr(srgb, 'val');
      if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
        colorNode = srgb;
        baseHex = `#${val.toLowerCase()}`;
      }
    }

    if (!baseHex) {
      const scheme = firstChild(container, 'schemeClr') || (localNameOf(container) === 'schemeClr' ? container : null);
      if (scheme) {
        const val = getAttr(scheme, 'val');
        if (val && themeColors[val]) {
          colorNode = scheme;
          baseHex = themeColors[val];
        }
      }
    }

    if (!baseHex) {
      const sys = firstChild(container, 'sysClr');
      if (sys) {
        const lastClr = getAttr(sys, 'lastClr') || getAttr(sys, 'val');
        if (lastClr && /^[0-9a-fA-F]{6}$/.test(lastClr)) {
          colorNode = sys;
          baseHex = `#${lastClr.toLowerCase()}`;
        }
      }
    }

    if (!baseHex) {
      const scrgb = firstChild(container, 'scrgbClr');
      if (scrgb) {
        const r = Math.round((Number(getAttr(scrgb, 'r') || 0) / 100000) * 255);
        const g = Math.round((Number(getAttr(scrgb, 'g') || 0) / 100000) * 255);
        const b = Math.round((Number(getAttr(scrgb, 'b') || 0) / 100000) * 255);
        colorNode = scrgb;
        baseHex = rgbToHex(r, g, b);
      }
    }

    if (!baseHex) {
      const prst = firstChild(container, 'prstClr');
      if (prst) {
        const val = getAttr(prst, 'val');
        if (val && PRESET_COLOR_NAMES[val]) {
          colorNode = prst;
          baseHex = PRESET_COLOR_NAMES[val];
        }
      }
    }

    if (!baseHex) {
      // Fallback: search descendants
      const nestedSrgb = findDescendants(container, 'srgbClr')[0];
      if (nestedSrgb) return this.resolveColorDetailed(nestedSrgb, themeColors);
      const nestedScheme = findDescendants(container, 'schemeClr')[0];
      if (nestedScheme) return this.resolveColorDetailed(nestedScheme, themeColors);
      return null;
    }

    let [r, g, b] = hexToRgb(baseHex);
    let alpha = 1;

    if (colorNode) {
      const mods = childElements(colorNode);
      let lumMod: number | null = null;
      let lumOff: number | null = null;
      let satMod: number | null = null;
      let tint: number | null = null;
      let shade: number | null = null;

      for (const m of mods) {
        const mn = localNameOf(m);
        const v = Number(getAttr(m, 'val') || 0) / 100000;
        if (mn === 'lumMod') lumMod = v;
        else if (mn === 'lumOff') lumOff = v;
        else if (mn === 'satMod') satMod = v;
        else if (mn === 'tint') tint = v;
        else if (mn === 'shade') shade = v;
        else if (mn === 'alpha') alpha = Math.max(0, Math.min(1, v));
      }

      if (lumMod !== null || lumOff !== null || satMod !== null) {
        let [h, s, l] = rgbToHsl(r, g, b);
        if (satMod !== null) s = Math.max(0, Math.min(1, s * satMod));
        if (lumMod !== null) l = l * lumMod;
        if (lumOff !== null) l = l + lumOff;
        l = Math.max(0, Math.min(1, l));
        [r, g, b] = hslToRgb(h, s, l);
      }

      if (tint !== null) {
        r = r + (255 - r) * (1 - tint);
        g = g + (255 - g) * (1 - tint);
        b = b + (255 - b) * (1 - tint);
      }
      if (shade !== null) {
        r = r * shade;
        g = g * shade;
        b = b * shade;
      }
    }

    const hex = rgbToHex(r, g, b);
    const css = alpha < 0.99 ? `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Number(alpha.toFixed(2))})` : hex;
    return { hex, css, alpha };
  }

  private static resolveColorNode(container: any, themeColors: Record<string, string>): string | null {
    return this.resolveColorDetailed(container, themeColors)?.css ?? null;
  }

  private static extractGradientCss(gradFill: any, themeColors: Record<string, string>): { css: string; primaryColor: string } | null {
    const gsNodes = findDescendants(gradFill, 'gs');
    if (gsNodes.length === 0) return null;

    const stops: { pos: number; color: string }[] = [];
    for (const gs of gsNodes) {
      const pos = Math.max(0, Math.min(100, Math.round(Number(getAttr(gs, 'pos') || 0) / 1000)));
      const c = this.resolveColorNode(gs, themeColors);
      if (c) stops.push({ pos, color: c });
    }
    if (stops.length === 0) return null;
    stops.sort((a, b) => a.pos - b.pos);

    const lin = firstChild(gradFill, 'lin');
    let deg = 135;
    if (lin) {
      const ang = Number(getAttr(lin, 'ang') || 0);
      // OOXML ang = clockwise from 3 o'clock in 60000ths; CSS 0deg is bottom-to-top
      deg = Math.round(ang / 60000 + 90) % 360;
    }
    const stopsStr = stops.map((s) => `${s.color} ${s.pos}%`).join(', ');
    return {
      css: `linear-gradient(${deg}deg, ${stopsStr})`,
      primaryColor: stops[0].color,
    };
  }

  private static async extractBlipDataUrl(
    blipFill: any,
    rels: Map<string, RelEntry>,
    zip: JSZip
  ): Promise<string | null> {
    if (!blipFill) return null;
    const blip = firstChild(blipFill, 'blip') || findDescendants(blipFill, 'blip')[0];
    if (!blip) return null;
    const embedId = getRelAttr(blip, 'embed') || getAttr(blip, 'embed');
    if (!embedId) return null;
    const rel = rels.get(embedId);
    if (!rel) return null;
    const imgFile = zip.file(rel.target);
    if (!imgFile) return null;
    const b64 = await imgFile.async('base64');
    return `data:${getMimeFromExt(rel.target)};base64,${b64}`;
  }

  private static async extractBackgroundCss(
    doc: any,
    rels: Map<string, RelEntry>,
    zip: JSZip,
    theme: ThemeData
  ): Promise<string | null> {
    const bg = findDescendants(doc, 'bg')[0];
    if (!bg) return null;

    const bgPr = firstChild(bg, 'bgPr');
    if (bgPr) {
      const solidFill = firstChild(bgPr, 'solidFill');
      if (solidFill) {
        const c = this.resolveColorNode(solidFill, theme.colors);
        if (c) return c;
      }
      const gradFill = firstChild(bgPr, 'gradFill');
      if (gradFill) {
        const grad = this.extractGradientCss(gradFill, theme.colors);
        if (grad) return grad.css;
      }
      const blipFill = firstChild(bgPr, 'blipFill');
      if (blipFill) {
        const dataUrl = await this.extractBlipDataUrl(blipFill, rels, zip);
        if (dataUrl) return `url("${dataUrl}") center / cover no-repeat`;
      }
    }

    const bgRef = firstChild(bg, 'bgRef');
    if (bgRef) {
      const c = this.resolveColorNode(bgRef, theme.colors);
      if (c) return c;
    }
    return null;
  }

  // ── Master / Layout Placeholder Inheritance ────────────────────────────

  private static phKey(phType: string, phIdx: string): string {
    return `${phType || 'any'}#${phIdx || ''}`;
  }

  private static collectPlaceholderDefs(
    doc: any,
    theme: ThemeData,
    scaleX: number,
    scaleY: number,
    out: Map<string, PlaceholderDef>
  ) {
    const spList = findDescendants(doc, 'sp');
    for (const sp of spList) {
      const nvSpPr = firstChild(sp, 'nvSpPr');
      const nvPr = nvSpPr ? firstChild(nvSpPr, 'nvPr') : null;
      const ph = nvPr ? firstChild(nvPr, 'ph') : null;
      if (!ph) continue;

      const phType = getAttr(ph, 'type') || '';
      const phIdx = getAttr(ph, 'idx') || '';
      const spPr = firstChild(sp, 'spPr');
      const box = this.extractTransform(spPr, scaleX, scaleY, 0, 0) || undefined;
      const txBody = firstChild(sp, 'txBody');
      const info = txBody ? this.extractTextBody(txBody, theme, phType, undefined, scaleX, scaleY, scaleX) : undefined;

      const def: PlaceholderDef = {
        box,
        textStyle: info
          ? {
              fontSize: info.fontSize,
              fontFamily: info.fontFamily,
              bold: info.bold,
              italic: info.italic,
              color: info.color,
              textAlign: info.textAlign,
            }
          : undefined,
      };

      const keys = [this.phKey(phType, phIdx)];
      if (phType) keys.push(this.phKey(phType, ''));
      if (phIdx) keys.push(this.phKey('', phIdx));

      for (const k of keys) {
        const prev = out.get(k);
        out.set(k, {
          box: def.box || prev?.box,
          textStyle: { ...(prev?.textStyle || {}), ...(def.textStyle || {}) },
        });
      }
    }
  }

  // ── Shape Tree & Individual Elements ───────────────────────────────────

  private static async parseShapeTree(
    container: any,
    slide: Slide,
    rels: Map<string, RelEntry>,
    zip: JSZip,
    theme: ThemeData,
    scaleX: number,
    scaleY: number,
    canvasW: number,
    canvasH: number,
    phMap: Map<string, PlaceholderDef>,
    options: { skipPlaceholders?: boolean; offsetX?: number; offsetY?: number; groupScaleX?: number; groupScaleY?: number; baseScaleX?: number } = {}
  ): Promise<void> {
    const offsetX = options.offsetX ?? 0;
    const offsetY = options.offsetY ?? 0;
    const groupScaleX = options.groupScaleX ?? 1;
    const groupScaleY = options.groupScaleY ?? 1;
    const baseScaleX = options.baseScaleX ?? scaleX;

    for (const child of childElements(container)) {
      const name = localNameOf(child);

      if (name === 'sp') {
        if (options.skipPlaceholders) {
          const nvSpPr = firstChild(child, 'nvSpPr');
          const nvPr = nvSpPr ? firstChild(nvSpPr, 'nvPr') : null;
          if (nvPr && firstChild(nvPr, 'ph')) continue;
        }
        const shape = await this.parseSp(
          child,
          rels,
          zip,
          theme,
          scaleX * groupScaleX,
          scaleY * groupScaleY,
          canvasW,
          canvasH,
          offsetX,
          offsetY,
          phMap,
          baseScaleX
        );
        if (shape) slide.addShape(shape);
      } else if (name === 'cxnSp') {
        const shape = this.parseConnector(
          child,
          theme,
          scaleX * groupScaleX,
          scaleY * groupScaleY,
          offsetX,
          offsetY
        );
        if (shape) slide.addShape(shape);
      } else if (name === 'pic') {
        if (options.skipPlaceholders) {
          const nvPicPr = firstChild(child, 'nvPicPr');
          const nvPr = nvPicPr ? firstChild(nvPicPr, 'nvPr') : null;
          if (nvPr && firstChild(nvPr, 'ph')) continue;
        }
        const shape = await this.parsePic(
          child,
          rels,
          zip,
          scaleX * groupScaleX,
          scaleY * groupScaleY,
          offsetX,
          offsetY
        );
        if (shape) slide.addShape(shape);
      } else if (name === 'graphicFrame') {
        if (options.skipPlaceholders) continue;
        const shape = await this.parseGraphicFrame(
          child,
          rels,
          zip,
          theme,
          scaleX * groupScaleX,
          scaleY * groupScaleY,
          offsetX,
          offsetY
        );
        if (shape) slide.addShape(shape);
      } else if (name === 'grpSp') {
        const grpSpPr = firstChild(child, 'grpSpPr');
        const xfrm = grpSpPr ? firstChild(grpSpPr, 'xfrm') : null;
        let nextOffsetX = offsetX;
        let nextOffsetY = offsetY;
        let nextScaleX = groupScaleX;
        let nextScaleY = groupScaleY;
        let grpRot = 0;

        if (xfrm) {
          const off = firstChild(xfrm, 'off');
          const ext = firstChild(xfrm, 'ext');
          const chOff = firstChild(xfrm, 'chOff');
          const chExt = firstChild(xfrm, 'chExt');
          const gx = Number(getAttr(off, 'x') || 0);
          const gy = Number(getAttr(off, 'y') || 0);
          const gcx = Number(getAttr(ext, 'cx') || 0);
          const gcy = Number(getAttr(ext, 'cy') || 0);
          const cx = Number(getAttr(chOff, 'x') || 0);
          const cy = Number(getAttr(chOff, 'y') || 0);
          const ccx = Number(getAttr(chExt, 'cx') || 0);
          const ccy = Number(getAttr(chExt, 'cy') || 0);

          const ratioX = ccx > 0 && gcx > 0 ? gcx / ccx : 1;
          const ratioY = ccy > 0 && gcy > 0 ? gcy / ccy : 1;
          nextScaleX = groupScaleX * ratioX;
          nextScaleY = groupScaleY * ratioY;
          nextOffsetX = offsetX + (gx - cx * ratioX) * scaleX * groupScaleX;
          nextOffsetY = offsetY + (gy - cy * ratioY) * scaleY * groupScaleY;
          grpRot = Math.round((Number(getAttr(xfrm, 'rot') || 0)) / 60000);
        }

        const beforeCount = slide.shapes.length;
        await this.parseShapeTree(
          child,
          slide,
          rels,
          zip,
          theme,
          scaleX,
          scaleY,
          canvasW,
          canvasH,
          phMap,
          {
            skipPlaceholders: options.skipPlaceholders,
            offsetX: nextOffsetX,
            offsetY: nextOffsetY,
            groupScaleX: nextScaleX,
            groupScaleY: nextScaleY,
            baseScaleX,
          }
        );
        if (grpRot) {
          for (let k = beforeCount; k < slide.shapes.length; k++) {
            slide.shapes[k].format.rotation = (slide.shapes[k].format.rotation || 0) + grpRot;
          }
        }
      }
    }
  }

  private static extractTransform(
    spPr: any,
    scaleX: number,
    scaleY: number,
    offsetX = 0,
    offsetY = 0,
    minSize = 4
  ): TransformBox | null {
    if (!spPr) return null;
    const xfrm = firstChild(spPr, 'xfrm');
    if (!xfrm) return null;
    const off = firstChild(xfrm, 'off');
    const ext = firstChild(xfrm, 'ext');
    if (!off && !ext) return null;

    const x = Math.round(offsetX + Number(getAttr(off, 'x') || 0) * scaleX);
    const y = Math.round(offsetY + Number(getAttr(off, 'y') || 0) * scaleY);
    const width = Math.max(minSize, Math.round(Number(getAttr(ext, 'cx') || 0) * scaleX));
    const height = Math.max(minSize, Math.round(Number(getAttr(ext, 'cy') || 0) * scaleY));
    const rotRaw = Number(getAttr(xfrm, 'rot') || 0);
    const rotation = rotRaw ? Math.round(rotRaw / 60000) : 0;
    const flipH = getAttr(xfrm, 'flipH') === '1';
    const flipV = getAttr(xfrm, 'flipV') === '1';

    return { x, y, width, height, rotation, flipH, flipV };
  }

  private static extractCustomGeometryPath(spPr: any): { path: string; viewBox: string } | null {
    const custGeom = spPr ? firstChild(spPr, 'custGeom') : null;
    if (!custGeom) return null;
    const pathLst = firstChild(custGeom, 'pathLst');
    if (!pathLst) return null;
    const pathNodes = childElements(pathLst, 'path');
    if (pathNodes.length === 0) return null;

    let maxW = 0;
    let maxH = 0;
    const cmds: string[] = [];

    for (const pNode of pathNodes) {
      const pw = Number(getAttr(pNode, 'w') || 100);
      const ph = Number(getAttr(pNode, 'h') || 100);
      if (pw > maxW) maxW = pw;
      if (ph > maxH) maxH = ph;

      for (const cmd of childElements(pNode)) {
        const cn = localNameOf(cmd);
        if (cn === 'moveTo') {
          const pt = firstChild(cmd, 'pt');
          if (pt) cmds.push(`M ${getAttr(pt, 'x') || 0} ${getAttr(pt, 'y') || 0}`);
        } else if (cn === 'lnTo') {
          const pt = firstChild(cmd, 'pt');
          if (pt) cmds.push(`L ${getAttr(pt, 'x') || 0} ${getAttr(pt, 'y') || 0}`);
        } else if (cn === 'cubicBezTo') {
          const pts = childElements(cmd, 'pt');
          if (pts.length >= 3) {
            cmds.push(
              `C ${getAttr(pts[0], 'x') || 0} ${getAttr(pts[0], 'y') || 0}, ${getAttr(pts[1], 'x') || 0} ${getAttr(pts[1], 'y') || 0}, ${getAttr(pts[2], 'x') || 0} ${getAttr(pts[2], 'y') || 0}`
            );
          }
        } else if (cn === 'quadBezTo') {
          const pts = childElements(cmd, 'pt');
          if (pts.length >= 2) {
            cmds.push(
              `Q ${getAttr(pts[0], 'x') || 0} ${getAttr(pts[0], 'y') || 0}, ${getAttr(pts[1], 'x') || 0} ${getAttr(pts[1], 'y') || 0}`
            );
          }
        } else if (cn === 'close') {
          cmds.push('Z');
        }
      }
    }

    if (cmds.length === 0) return null;
    return {
      path: cmds.join(' '),
      viewBox: `0 0 ${maxW || 100} ${maxH || 100}`,
    };
  }

  private static extractOuterShadow(spPr: any, theme: ThemeData): string | undefined {
    const effectLst = spPr ? firstChild(spPr, 'effectLst') : null;
    const outerShdw = effectLst ? firstChild(effectLst, 'outerShdw') : null;
    if (!outerShdw) return undefined;
    const blur = Math.max(2, Math.round(Number(getAttr(outerShdw, 'blurRad') || 50800) / 12700));
    const dist = Math.round(Number(getAttr(outerShdw, 'dist') || 38100) / 12700);
    const dir = (Number(getAttr(outerShdw, 'dir') || 2700000) / 60000) * (Math.PI / 180);
    const dx = Math.round(Math.cos(dir) * dist);
    const dy = Math.round(Math.sin(dir) * dist);
    const color = this.resolveColorNode(outerShdw, theme.colors) || 'rgba(0,0,0,0.28)';
    return `${dx}px ${dy}px ${blur}px ${color}`;
  }

  private static parseConnector(
    cxnNode: any,
    theme: ThemeData,
    scaleX: number,
    scaleY: number,
    offsetX: number,
    offsetY: number
  ): Shape | null {
    const spPr = firstChild(cxnNode, 'spPr');
    const box = this.extractTransform(spPr, scaleX, scaleY, offsetX, offsetY, 2);
    if (!box) return null;

    let stroke = '#334155';
    let strokeWidth = 2;
    let dashStyle: 'solid' | 'dashed' | 'dotted' = 'solid';
    let arrowStart = false;
    let arrowEnd = false;

    const ln = spPr ? firstChild(spPr, 'ln') : null;
    if (ln && !firstChild(ln, 'noFill')) {
      const c = this.resolveColorNode(firstChild(ln, 'solidFill') || ln, theme.colors);
      if (c) stroke = c;
      const wEmu = Number(getAttr(ln, 'w') || 19050);
      strokeWidth = Math.max(1, Math.round(wEmu / 12700));
      const dash = getAttr(firstChild(ln, 'prstDash'), 'val') || '';
      if (dash.includes('dot')) dashStyle = 'dotted';
      else if (dash.includes('dash')) dashStyle = 'dashed';

      const head = firstChild(ln, 'headEnd');
      const tail = firstChild(ln, 'tailEnd');
      if (head && (getAttr(head, 'type') || 'none') !== 'none') arrowStart = true;
      if (tail && (getAttr(tail, 'type') || 'none') !== 'none') arrowEnd = true;
    }

    const shapeType: ShapeType = arrowStart && arrowEnd
      ? 'double-arrow-line'
      : arrowEnd || arrowStart
      ? 'arrow-line'
      : 'line';

    return new Shape(shapeType, box.x, box.y, Math.max(2, box.width), Math.max(2, box.height), '', {
      fillColor: 'transparent',
      borderColor: stroke,
      borderWidth: strokeWidth,
      borderStyle: dashStyle,
      dashStyle,
      arrowStart,
      arrowEnd,
      rotation: box.rotation,
      flipH: box.flipH,
      flipV: box.flipV,
    });
  }

  private static async parseSp(
    spNode: any,
    rels: Map<string, RelEntry>,
    zip: JSZip,
    theme: ThemeData,
    scaleX: number,
    scaleY: number,
    canvasW: number,
    canvasH: number,
    offsetX: number,
    offsetY: number,
    phMap: Map<string, PlaceholderDef>,
    baseScaleX?: number
  ): Promise<Shape | null> {
    const spPr = firstChild(spNode, 'spPr');
    const nvSpPr = firstChild(spNode, 'nvSpPr');
    const nvPr = nvSpPr ? firstChild(nvSpPr, 'nvPr') : null;
    const ph = nvPr ? firstChild(nvPr, 'ph') : null;
    const phType = getAttr(ph, 'type') || '';
    const phIdx = getAttr(ph, 'idx') || '';

    const inherited =
      phMap.get(this.phKey(phType, phIdx)) ||
      (phType ? phMap.get(this.phKey(phType, '')) : undefined) ||
      (phIdx ? phMap.get(this.phKey('', phIdx)) : undefined);

    let box = this.extractTransform(spPr, scaleX, scaleY, offsetX, offsetY);
    if (!box) {
      if (inherited?.box) {
        box = { ...inherited.box };
      } else if (phType === 'title' || phType === 'ctrTitle') {
        box = { x: 60, y: 40, width: canvasW - 120, height: 80, rotation: 0 };
      } else if (phType === 'subTitle') {
        box = { x: 100, y: Math.round(canvasH * 0.48), width: canvasW - 200, height: 90, rotation: 0 };
      } else if (phType === 'body' || phType === 'obj') {
        box = { x: 60, y: 140, width: canvasW - 120, height: canvasH - 180, rotation: 0 };
      } else {
        return null;
      }
    }

    const prstGeom = spPr ? firstChild(spPr, 'prstGeom') : null;
    const prst = getAttr(prstGeom, 'prst') || '';
    const customGeom = this.extractCustomGeometryPath(spPr);

    // Fill: solidFill | gradFill | blipFill | p:style/fillRef
    let fill = 'transparent';
    let fillGradient: string | undefined;
    let fillImage: string | undefined;
    let fillOpacity = 1;
    let hasVisibleFill = false;

    if (spPr) {
      const solidFill = firstChild(spPr, 'solidFill');
      const gradFill = firstChild(spPr, 'gradFill');
      const blipFill = firstChild(spPr, 'blipFill');
      const noFill = firstChild(spPr, 'noFill');
      if (solidFill && !noFill) {
        const det = this.resolveColorDetailed(solidFill, theme.colors);
        if (det) {
          fill = det.css;
          fillOpacity = det.alpha;
          hasVisibleFill = true;
        }
      } else if (gradFill && !noFill) {
        const g = this.extractGradientCss(gradFill, theme.colors);
        if (g) {
          fillGradient = g.css;
          fill = g.primaryColor;
          hasVisibleFill = true;
        }
      } else if (blipFill && !noFill) {
        const imgUrl = await this.extractBlipDataUrl(blipFill, rels, zip);
        if (imgUrl) {
          fillImage = imgUrl;
          hasVisibleFill = true;
        }
      }
    }

    // Stroke
    let stroke = 'transparent';
    let strokeWidth = 0;
    let dashStyle: 'solid' | 'dashed' | 'dotted' = 'solid';
    let arrowStart = false;
    let arrowEnd = false;
    const ln = spPr ? firstChild(spPr, 'ln') : null;
    if (ln && !firstChild(ln, 'noFill')) {
      const lnFill = firstChild(ln, 'solidFill');
      const strokeColor = this.resolveColorNode(lnFill, theme.colors);
      if (strokeColor) {
        stroke = strokeColor;
        const wEmu = Number(getAttr(ln, 'w') || 12700);
        strokeWidth = Math.max(1, Math.round(wEmu / 12700));
      }
      const dash = getAttr(firstChild(ln, 'prstDash'), 'val') || '';
      if (dash.includes('dot')) dashStyle = 'dotted';
      else if (dash.includes('dash')) dashStyle = 'dashed';
      const head = firstChild(ln, 'headEnd');
      const tail = firstChild(ln, 'tailEnd');
      if (head && (getAttr(head, 'type') || 'none') !== 'none') arrowStart = true;
      if (tail && (getAttr(tail, 'type') || 'none') !== 'none') arrowEnd = true;
    }

    // Fallback style refs (<p:style>)
    const styleNode = firstChild(spNode, 'style');
    if (styleNode) {
      if (!hasVisibleFill && !(spPr && firstChild(spPr, 'noFill'))) {
        const fillRef = firstChild(styleNode, 'fillRef');
        if (fillRef && Number(getAttr(fillRef, 'idx') || 0) > 0) {
          const det = this.resolveColorDetailed(fillRef, theme.colors);
          if (det) {
            fill = det.css;
            hasVisibleFill = true;
          }
        }
      }
      if (strokeWidth === 0 && !(ln && firstChild(ln, 'noFill'))) {
        const lnRef = firstChild(styleNode, 'lnRef');
        if (lnRef && Number(getAttr(lnRef, 'idx') || 0) > 0) {
          const rc = this.resolveColorNode(lnRef, theme.colors);
          if (rc) {
            stroke = rc;
            strokeWidth = 1;
          }
        }
      }
    }

    const txBody = firstChild(spNode, 'txBody');
    const textInfo = this.extractTextBody(txBody, theme, phType, inherited?.textStyle, scaleX, scaleY, baseScaleX ?? scaleX);

    if (!textInfo.text && !hasVisibleFill && strokeWidth === 0 && !customGeom) {
      return null;
    }

    let shapeType: ShapeType = PRST_TO_SHAPE[prst] || (textInfo.text && !hasVisibleFill && strokeWidth === 0 ? 'text' : 'rectangle');
    if ((prst === '' || prst === 'rect') && textInfo.text && !hasVisibleFill && strokeWidth === 0) {
      shapeType = 'text';
    }
    if (shapeType === 'line' && (arrowStart || arrowEnd)) {
      shapeType = arrowStart && arrowEnd ? 'double-arrow-line' : 'arrow-line';
    }

    const defaultTitleSize = phType === 'title' || phType === 'ctrTitle' ? 32 : phType === 'subTitle' ? 20 : 16;

    const format: Partial<ShapeFormat> = {
      fontFamily: textInfo.fontFamily || inherited?.textStyle?.fontFamily || theme.minorFont || 'Inter, Segoe UI, Arial, sans-serif',
      fontSize: textInfo.fontSize || inherited?.textStyle?.fontSize || defaultTitleSize,
      bold: textInfo.bold,
      italic: textInfo.italic,
      underline: textInfo.underline,
      strikethrough: textInfo.strikethrough,
      color: textInfo.color || inherited?.textStyle?.color || '#1e293b',
      textAlign: textInfo.textAlign || inherited?.textStyle?.textAlign || (phType === 'ctrTitle' || phType === 'subTitle' ? 'center' : 'left'),
      verticalAlign: textInfo.verticalAlign || (phType === 'title' || phType === 'ctrTitle' ? 'middle' : 'top'),
      lineHeight: textInfo.lineHeight || 1.25,
      padding: textInfo.padding,
      bullet: textInfo.hasBullets,
      fillColor: fill,
      fillGradient,
      fillImage,
      borderColor: stroke,
      borderWidth: strokeWidth,
      borderStyle: strokeWidth > 0 ? dashStyle : 'none',
      dashStyle,
      arrowStart,
      arrowEnd,
      customSvgPath: customGeom?.path,
      customSvgViewBox: customGeom?.viewBox,
      shadowCss: this.extractOuterShadow(spPr, theme),
      opacity: fillOpacity < 1 ? fillOpacity : 1,
      rotation: box.rotation || 0,
      flipH: box.flipH,
      flipV: box.flipV,
      isTitle: phType === 'title' || phType === 'ctrTitle',
      isSubtitle: phType === 'subTitle',
      isContent: phType === 'body',
      textRuns: textInfo.runs.length > 0 ? textInfo.runs : undefined,
    };

    return new Shape(shapeType, box.x, box.y, box.width, box.height, textInfo.text, format);
  }

  private static extractTextBody(
    txBody: any,
    theme: ThemeData,
    phType: string,
    inheritedStyle?: PlaceholderDef['textStyle'],
    scaleX?: number,
    scaleY?: number,
    ptBaseScaleX?: number
  ): {
    text: string;
    runs: PptTextRun[];
    fontSize?: number;
    fontFamily?: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strikethrough: boolean;
    color?: string;
    textAlign?: 'left' | 'center' | 'right' | 'justify';
    verticalAlign?: 'top' | 'middle' | 'bottom';
    lineHeight?: number;
    padding?: { top: number; right: number; bottom: number; left: number };
    hasBullets: boolean;
  } {
    if (!txBody) {
      return {
        text: '',
        runs: [],
        bold: false,
        italic: false,
        underline: false,
        strikethrough: false,
        hasBullets: false,
      };
    }

    const bodyPr = firstChild(txBody, 'bodyPr');
    let verticalAlign: 'top' | 'middle' | 'bottom' | undefined;
    let padding: { top: number; right: number; bottom: number; left: number } | undefined;
    let fontScalePct = 1;
    let lnSpcFactor = 1;
    let hasLnSpcReduction = false;
    if (bodyPr) {
      const anchor = getAttr(bodyPr, 'anchor');
      if (anchor === 'ctr') verticalAlign = 'middle';
      else if (anchor === 'b') verticalAlign = 'bottom';
      else if (anchor === 't') verticalAlign = 'top';

      const sx = scaleX && scaleX > 0 ? scaleX : 1 / 12700;
      const sy = scaleY && scaleY > 0 ? scaleY : 1 / 12700;
      const emuToPxX = (v: string | null, defaultEmu: number) =>
        Math.max(0, Math.round((v !== null ? Number(v) : defaultEmu) * sx));
      const emuToPxY = (v: string | null, defaultEmu: number) =>
        Math.max(0, Math.round((v !== null ? Number(v) : defaultEmu) * sy));
      padding = {
        left: emuToPxX(getAttr(bodyPr, 'lIns'), 91440),
        right: emuToPxX(getAttr(bodyPr, 'rIns'), 91440),
        top: emuToPxY(getAttr(bodyPr, 'tIns'), 45720),
        bottom: emuToPxY(getAttr(bodyPr, 'bIns'), 45720),
      };

      const normAutofit = firstChild(bodyPr, 'normAutofit');
      if (normAutofit) {
        const fsAttr = getAttr(normAutofit, 'fontScale');
        if (fsAttr !== null && Number(fsAttr) > 0) {
          fontScalePct = Math.max(0.25, Math.min(1, Number(fsAttr) / 100000));
        }
        const lsAttr = getAttr(normAutofit, 'lnSpcReduction');
        if (lsAttr !== null && Number(lsAttr) > 0) {
          lnSpcFactor = Math.max(0.5, Math.min(1, 1 - Number(lsAttr) / 100000));
          hasLnSpcReduction = true;
        }
      }
    }

    const ptToPx = (() => {
      const ref = ptBaseScaleX ?? scaleX;
      const raw = ref && ref > 0 ? ref * 12700 : 1;
      return Math.max(0.5, Math.min(2, raw)) * fontScalePct;
    })();
    const scalePtSz = (rawSzHundredths: number): number =>
      Math.max(6, Math.round((rawSzHundredths / 100) * ptToPx));

    const lstStyle = firstChild(txBody, 'lstStyle');
    const getLstDefRPr = (lvl: number): any => {
      if (!lstStyle) return null;
      const lvlNode = firstChild(lstStyle, `lvl${lvl + 1}pPr`) || firstChild(lstStyle, 'defPPr');
      return lvlNode ? firstChild(lvlNode, 'defRPr') : null;
    };

    const resolveFontName = (node: any): string | undefined => {
      if (!node) return undefined;
      const latin = firstChild(node, 'latin');
      const ea = firstChild(node, 'ea');
      const tf = (latin && getAttr(latin, 'typeface')) || (ea && getAttr(ea, 'typeface'));
      if (!tf) return undefined;
      if (tf === '+mj-lt' || tf === '+mj-ea') return theme.majorFont;
      if (tf === '+mn-lt' || tf === '+mn-ea') return theme.minorFont;
      return tf;
    };

    const paragraphs = childElements(txBody, 'p');
    const paraTexts: string[] = [];
    const richRuns: PptTextRun[] = [];
    let firstFontSize: number | undefined;
    let firstFontFamily: string | undefined;
    let firstColor: string | undefined;
    let firstAlign: 'left' | 'center' | 'right' | 'justify' | undefined;
    let firstLineHeight: number | undefined;
    let firstBold = false;
    let firstItalic = false;
    let firstUnderline = false;
    let firstStrike = false;
    let hasBullets = false;
    let autoNumCounter = 1;

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const p = paragraphs[pIdx];
      if (phType === 'sldNum') continue;

      const pPr = firstChild(p, 'pPr');
      let pAlign: 'left' | 'center' | 'right' | 'justify' | undefined = inheritedStyle?.textAlign;
      let pLineHeight: number | undefined;
      let bulletPrefix = '';
      let pIndentLeft: number | undefined;

      if (pPr) {
        const algn = getAttr(pPr, 'algn');
        if (algn === 'ctr') pAlign = 'center';
        else if (algn === 'r') pAlign = 'right';
        else if (algn === 'just') pAlign = 'justify';
        else if (algn === 'l') pAlign = 'left';

        const marLAttr = getAttr(pPr, 'marL');
        if (marLAttr !== null && Number(marLAttr) > 0) {
          const sx = scaleX && scaleX > 0 ? scaleX : 1 / 12700;
          pIndentLeft = Math.min(120, Math.round(Number(marLAttr) * sx));
        }

        const lnSpc = firstChild(pPr, 'lnSpc');
        const spcPct = lnSpc ? firstChild(lnSpc, 'spcPct') : null;
        if (spcPct) {
          const pct = Number(getAttr(spcPct, 'val') || 100000) / 100000;
          if (pct > 0.5 && pct <= 3) pLineHeight = Number(pct.toFixed(2));
        }

        const buNone = firstChild(pPr, 'buNone');
        const buChar = firstChild(pPr, 'buChar');
        const buAuto = firstChild(pPr, 'buAutoNum');
        if (!buNone && (buChar || buAuto)) {
          hasBullets = true;
          if (buChar) {
            const ch = getAttr(buChar, 'char') || '•';
            bulletPrefix = ch.charCodeAt(0) >= 0xf000 ? '• ' : `${ch} `;
          } else if (buAuto) {
            bulletPrefix = `${autoNumCounter++}. `;
          }
        }
      }

      if (hasLnSpcReduction) {
        pLineHeight = Math.max(0.85, Number(((pLineHeight ?? 1.15) * lnSpcFactor).toFixed(2)));
      }

      if (!firstAlign && pAlign) firstAlign = pAlign;
      if (!firstLineHeight && pLineHeight) firstLineHeight = pLineHeight;

      const pLvl = pPr ? Math.max(0, Math.min(8, Number(getAttr(pPr, 'lvl') || 0) || 0)) : 0;
      const lstDefRPr = getLstDefRPr(pLvl);
      const defRPr = (pPr ? firstChild(pPr, 'defRPr') : null) || lstDefRPr;
      const defSzRaw = (defRPr && Number(getAttr(defRPr, 'sz'))) || (lstDefRPr && Number(getAttr(lstDefRPr, 'sz'))) || 0;
      const pDefSz = defSzRaw > 0
        ? scalePtSz(defSzRaw)
        : inheritedStyle?.fontSize
        ? Math.max(6, Math.round(inheritedStyle.fontSize * fontScalePct))
        : undefined;
      const pDefBold = defRPr && getAttr(defRPr, 'b') !== null
        ? getAttr(defRPr, 'b') === '1'
        : lstDefRPr && getAttr(lstDefRPr, 'b') !== null
        ? getAttr(lstDefRPr, 'b') === '1'
        : Boolean(inheritedStyle?.bold);
      const pDefItalic = defRPr && getAttr(defRPr, 'i') !== null
        ? getAttr(defRPr, 'i') === '1'
        : lstDefRPr && getAttr(lstDefRPr, 'i') !== null
        ? getAttr(lstDefRPr, 'i') === '1'
        : Boolean(inheritedStyle?.italic);
      const pDefColor =
        (defRPr && this.resolveColorNode(firstChild(defRPr, 'solidFill'), theme.colors)) ||
        (lstDefRPr && this.resolveColorNode(firstChild(lstDefRPr, 'solidFill'), theme.colors)) ||
        inheritedStyle?.color;
      const pDefFont = resolveFontName(defRPr) || resolveFontName(lstDefRPr) || inheritedStyle?.fontFamily;

      let pText = '';
      let isFirstRunInPara = true;

      for (const node of childElements(p)) {
        const tag = localNameOf(node);
        if (tag === 'r' || tag === 'fld') {
          const rPr = firstChild(node, 'rPr');
          const rSzRaw = rPr ? Number(getAttr(rPr, 'sz') || 0) : 0;
          const rSz = rSzRaw > 0 ? scalePtSz(rSzRaw) : pDefSz;
          const rBold = rPr && getAttr(rPr, 'b') !== null ? getAttr(rPr, 'b') === '1' : pDefBold;
          const rItalic = rPr && getAttr(rPr, 'i') !== null ? getAttr(rPr, 'i') === '1' : pDefItalic;
          const uAttr = rPr ? getAttr(rPr, 'u') : null;
          const rUnderline = Boolean(uAttr && uAttr !== 'none');
          const sAttr = rPr ? getAttr(rPr, 'strike') : null;
          const rStrike = Boolean(sAttr && sAttr !== 'noStrike');
          const rFont = resolveFontName(rPr) || pDefFont;
          const rColor = (rPr && this.resolveColorNode(firstChild(rPr, 'solidFill'), theme.colors)) || pDefColor;
          const rHigh = rPr ? this.resolveColorNode(firstChild(rPr, 'highlight'), theme.colors) || undefined : undefined;

          const tEl = firstChild(node, 't');
          const rawText = tEl?.textContent || '';
          if (!rawText) continue;

          if (richRuns.length === 0) {
            firstBold = rBold;
            firstItalic = rItalic;
            firstUnderline = rUnderline;
            firstStrike = rStrike;
          }
          if (!firstFontSize && rSz) firstFontSize = rSz;
          if (!firstFontFamily && rFont) firstFontFamily = rFont;
          if (!firstColor && rColor) firstColor = rColor;

          richRuns.push({
            text: rawText,
            fontFamily: rFont,
            fontSize: rSz,
            bold: rBold,
            italic: rItalic,
            underline: rUnderline,
            strikethrough: rStrike,
            color: rColor,
            highlightColor: rHigh,
            isParagraphStart: isFirstRunInPara,
            bulletPrefix: isFirstRunInPara && bulletPrefix ? bulletPrefix : undefined,
            align: pAlign,
            lineHeight: pLineHeight,
            indentLeft: pIndentLeft,
          });
          pText += rawText;
          isFirstRunInPara = false;
        } else if (tag === 'br') {
          pText += '\n';
          richRuns.push({ text: '\n', isParagraphStart: false });
        }
      }

      if (pText || richRuns.length > 0) {
        paraTexts.push(`${bulletPrefix}${pText}`);
      } else {
        paraTexts.push('');
        richRuns.push({ text: '', isParagraphStart: true });
      }
    }

    const joined = paraTexts.join('\n').trim();
    const isTitlePh = phType === 'title' || phType === 'ctrTitle';

    return {
      text: joined,
      runs: joined ? richRuns : [],
      fontSize: firstFontSize,
      fontFamily: firstFontFamily,
      bold: firstBold || (isTitlePh && richRuns.length === 0),
      italic: firstItalic,
      underline: firstUnderline,
      strikethrough: firstStrike,
      color: firstColor,
      textAlign: firstAlign,
      verticalAlign,
      lineHeight: firstLineHeight,
      padding,
      hasBullets,
    };
  }

  private static async parsePic(
    picNode: any,
    slideRels: Map<string, RelEntry>,
    zip: JSZip,
    scaleX: number,
    scaleY: number,
    offsetX: number,
    offsetY: number
  ): Promise<Shape | null> {
    const spPr = firstChild(picNode, 'spPr');
    const box = this.extractTransform(spPr, scaleX, scaleY, offsetX, offsetY);
    if (!box) return null;

    const blipFill = firstChild(picNode, 'blipFill');
    const dataUrl = await this.extractBlipDataUrl(blipFill, slideRels, zip);
    if (!dataUrl) return null;

    let imageCrop: { l: number; t: number; r: number; b: number } | undefined;
    const srcRect = blipFill ? firstChild(blipFill, 'srcRect') : null;
    if (srcRect) {
      const pct = (attr: string) => Math.max(0, Math.min(49, Number(getAttr(srcRect, attr) || 0) / 1000));
      const l = pct('l');
      const t = pct('t');
      const r = pct('r');
      const b = pct('b');
      if (l > 0 || t > 0 || r > 0 || b > 0) {
        imageCrop = { l, t, r, b };
      }
    }

    return new Shape(
      'image',
      box.x,
      box.y,
      box.width,
      box.height,
      '',
      {
        rotation: box.rotation || 0,
        flipH: box.flipH,
        flipV: box.flipV,
        imageCrop,
      },
      dataUrl
    );
  }

  private static async parseGraphicFrame(
    frameNode: any,
    slideRels: Map<string, RelEntry>,
    zip: JSZip,
    theme: ThemeData,
    scaleX: number,
    scaleY: number,
    offsetX: number,
    offsetY: number
  ): Promise<Shape | null> {
    const xfrm = firstChild(frameNode, 'xfrm');
    let box: TransformBox = { x: 80, y: 120, width: 760, height: 280, rotation: 0 };
    if (xfrm) {
      const off = firstChild(xfrm, 'off');
      const ext = firstChild(xfrm, 'ext');
      box = {
        x: Math.round(offsetX + Number(getAttr(off, 'x') || 0) * scaleX),
        y: Math.round(offsetY + Number(getAttr(off, 'y') || 0) * scaleY),
        width: Math.max(40, Math.round(Number(getAttr(ext, 'cx') || 0) * scaleX)),
        height: Math.max(40, Math.round(Number(getAttr(ext, 'cy') || 0) * scaleY)),
        rotation: Math.round(Number(getAttr(xfrm, 'rot') || 0) / 60000),
      };
    }

    // 1. Table <a:tbl>
    const tbl = findDescendants(frameNode, 'tbl')[0];
    if (tbl) {
      const tblGrid = firstChild(tbl, 'tblGrid');
      let colWidths: number[] | undefined;
      if (tblGrid) {
        const rawW = childElements(tblGrid, 'gridCol').map((gc) => Math.max(20, Math.round(Number(getAttr(gc, 'w') || 0) * scaleX)));
        const sumW = rawW.reduce((a, b) => a + b, 0);
        if (rawW.length > 0 && sumW > 0) {
          colWidths = rawW.map((w) => Math.round((w / sumW) * 1000) / 10); // % widths
        }
      }

      const tblPr = firstChild(tbl, 'tblPr');
      const isFirstRowStyled = tblPr ? getAttr(tblPr, 'firstRow') !== '0' : false;
      const isBandRow = tblPr ? getAttr(tblPr, 'bandRow') === '1' : false;
      const hasTblStyleId = Boolean(tblPr && firstChild(tblPr, 'tableStyleId'));

      const rows = childElements(tbl, 'tr');
      const tableData: string[][] = [];
      const tableCellStyles: PptTableCellStyle[][] = [];
      const rowHeights: number[] = [];

      const parseSideBorder = (lnNode: any, fallback: string): string => {
        if (!lnNode) return fallback;
        if (firstChild(lnNode, 'noFill')) return 'none';
        const wAttr = getAttr(lnNode, 'w');
        if (wAttr === '0') return 'none';
        const wEmu = Number(wAttr || 12700);
        const wPx = Math.max(1, Math.round(wEmu * scaleX));
        const bc = this.resolveColorNode(firstChild(lnNode, 'solidFill'), theme.colors);
        if (!bc) return fallback;
        const dash = getAttr(firstChild(lnNode, 'prstDash'), 'val') || '';
        const bStyle = dash.includes('dot') ? 'dotted' : dash.includes('dash') ? 'dashed' : 'solid';
        return `${wPx}px ${bStyle} ${bc}`;
      };

      const emuPadX = (v: string | null, defaultEmu: number) =>
        Math.max(0, Math.round((v !== null ? Number(v) : defaultEmu) * scaleX));
      const emuPadY = (v: string | null, defaultEmu: number) =>
        Math.max(0, Math.round((v !== null ? Number(v) : defaultEmu) * scaleY));

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const tr = rows[rIdx];
        const rawRowH = Number(getAttr(tr, 'h') || 0);
        const rowH = rawRowH > 0 ? Math.max(20, Math.round(rawRowH * scaleY)) : 0;

        const rowCells: string[] = [];
        const rowStyles: PptTableCellStyle[] = [];
        for (const tc of childElements(tr, 'tc')) {
          const txBody = firstChild(tc, 'txBody');
          const tInfo = this.extractTextBody(txBody, theme, '', undefined, scaleX, scaleY, scaleX);
          const cellText = tInfo.text || findDescendants(tc, 't').map((t) => t.textContent || '').join(' ').trim();
          rowCells.push(cellText);

          const tcPr = firstChild(tc, 'tcPr');
          let fill: string | undefined;
          let borderTop = '1px solid #cbd5e1';
          let borderBottom = '1px solid #cbd5e1';
          let borderLeft = '1px solid #cbd5e1';
          let borderRight = '1px solid #cbd5e1';
          let vAlign: 'top' | 'middle' | 'bottom' = 'middle';
          let cellPadding = { left: emuPadX(null, 91440), right: emuPadX(null, 91440), top: emuPadY(null, 45720), bottom: emuPadY(null, 45720) };

          if (tcPr) {
            const sf = firstChild(tcPr, 'solidFill');
            const gf = firstChild(tcPr, 'gradFill');
            if (sf) fill = this.resolveColorNode(sf, theme.colors) || undefined;
            else if (gf) fill = this.extractGradientCss(gf, theme.colors)?.primaryColor;
            const anchor = getAttr(tcPr, 'anchor');
            if (anchor === 't') vAlign = 'top';
            else if (anchor === 'b') vAlign = 'bottom';

            const lnL = firstChild(tcPr, 'lnL');
            const lnR = firstChild(tcPr, 'lnR');
            const lnT = firstChild(tcPr, 'lnT');
            const lnB = firstChild(tcPr, 'lnB');
            if (lnL || lnR || lnT || lnB) {
              borderTop = parseSideBorder(lnT, 'none');
              borderBottom = parseSideBorder(lnB, 'none');
              borderLeft = parseSideBorder(lnL, 'none');
              borderRight = parseSideBorder(lnR, 'none');
            }

            cellPadding = {
              left: emuPadX(getAttr(tcPr, 'marL'), 91440),
              right: emuPadX(getAttr(tcPr, 'marR'), 91440),
              top: emuPadY(getAttr(tcPr, 'marT'), 45720),
              bottom: emuPadY(getAttr(tcPr, 'marB'), 45720),
            };
          }

          if (!fill && hasTblStyleId && isFirstRowStyled && rIdx === 0) {
            fill = theme.colors.accent1 || '#1e293b';
          } else if (!fill && isBandRow && rIdx > 0 && rIdx % 2 === 1) {
            fill = 'rgba(0,0,0,0.03)';
          }

          const colSpan = Number(getAttr(tc, 'gridSpan') || 1) || 1;
          const rowSpan = Number(getAttr(tc, 'rowSpan') || 1) || 1;
          const covered = getAttr(tc, 'hMerge') === '1' || getAttr(tc, 'vMerge') === '1';

          rowStyles.push({
            fill,
            color: tInfo.color || (isFirstRowStyled && rIdx === 0 && fill ? '#ffffff' : '#0f172a'),
            bold: tInfo.bold || (isFirstRowStyled && rIdx === 0 && tInfo.runs.length === 0),
            italic: tInfo.italic,
            fontSize: tInfo.fontSize || 12,
            fontFamily: tInfo.fontFamily,
            align: tInfo.textAlign || 'left',
            vAlign,
            borderTop,
            borderBottom,
            borderLeft,
            borderRight,
            padding: cellPadding,
            lineHeight: tInfo.lineHeight || 1.2,
            textRuns: tInfo.runs.length > 0 ? tInfo.runs : undefined,
            colSpan,
            rowSpan,
            covered,
          });
        }
        if (rowCells.length > 0) {
          tableData.push(rowCells);
          tableCellStyles.push(rowStyles);
          rowHeights.push(rowH);
        }
      }

      if (tableData.length === 0) return null;
      const totalRowH = rowHeights.reduce((sum, h) => sum + (h || 0), 0);
      const hasAllRowHeights = rowHeights.length > 0 && rowHeights.every((h) => h > 0);
      const finalTableH = Math.max(box.height, hasAllRowHeights ? totalRowH : 0);

      return new Shape(
        'table',
        box.x,
        box.y,
        box.width,
        finalTableH,
        '',
        {
          tableCellStyles,
          tableColWidths: colWidths,
          tableRowHeights: hasAllRowHeights ? rowHeights : undefined,
        },
        undefined,
        tableData
      );
    }

    // 2. Chart <c:chart r:id="..."/>
    const chartEl = findDescendants(frameNode, 'chart')[0];
    if (chartEl) {
      const rId = getRelAttr(chartEl, 'id') || getAttr(chartEl, 'id');
      const rel = rId ? slideRels.get(rId) : undefined;
      if (rel) {
        const chartFile = zip.file(rel.target);
        if (chartFile) {
          const domParser = getDOMParser();
          const cDoc = domParser.parseFromString(await chartFile.async('string'), 'application/xml');
          const chartInfo = this.parseChartXml(cDoc, theme);
          return new Shape(chartInfo.shapeType, box.x, box.y, box.width, box.height, '', { rotation: box.rotation }, undefined, undefined, chartInfo.data);
        }
      }
      return new Shape('chart-bar', box.x, box.y, box.width, box.height, '', { rotation: box.rotation });
    }

    // 3. SmartArt Diagram <dgm:relIds r:dm="..."/>
    const dgmEl = findDescendants(frameNode, 'relIds')[0];
    if (dgmEl) {
      const dmId = getRelAttr(dgmEl, 'dm') || getAttr(dgmEl, 'dm');
      const loId = getRelAttr(dgmEl, 'lo') || getAttr(dgmEl, 'lo');
      const dmRel = dmId ? slideRels.get(dmId) : undefined;
      const loRel = loId ? slideRels.get(loId) : undefined;
      let nodes: string[] = [];
      let dgmType: ShapeType = 'smartart-process';
      if (loRel?.target.toLowerCase().includes('hierarchy') || loRel?.target.toLowerCase().includes('org')) {
        dgmType = 'smartart-hierarchy';
      } else if (loRel?.target.toLowerCase().includes('cycle')) {
        dgmType = 'smartart-cycle';
      }
      if (dmRel) {
        const dFile = zip.file(dmRel.target);
        if (dFile) {
          const domParser = getDOMParser();
          const dDoc = domParser.parseFromString(await dFile.async('string'), 'application/xml');
          const pts = findDescendants(dDoc, 'pt');
          const rawLabels: string[] = [];
          for (const pt of pts) {
            const pType = getAttr(pt, 'type') || '';
            if (pType === 'doc' || pType === 'pres' || pType === 'parTrans' || pType === 'sibTrans') continue;
            const txt = findDescendants(pt, 't').map((t) => t.textContent || '').join(' ').trim();
            if (txt) rawLabels.push(txt);
          }
          nodes = rawLabels.slice(0, 8);
        }
      }
      return new Shape(dgmType, box.x, box.y, box.width, box.height, '', { rotation: box.rotation }, undefined, undefined, { nodes });
    }

    return null;
  }

  private static parseChartXml(
    chartDoc: any,
    theme: ThemeData
  ): { shapeType: ShapeType; data: any } {
    let shapeType: ShapeType = 'chart-bar';
    if (findDescendants(chartDoc, 'pieChart')[0] || findDescendants(chartDoc, 'doughnutChart')[0]) {
      shapeType = 'chart-pie';
    } else if (findDescendants(chartDoc, 'lineChart')[0] || findDescendants(chartDoc, 'areaChart')[0]) {
      shapeType = 'chart-line';
    }

    const titleNode = findDescendants(chartDoc, 'title')[0];
    const title = titleNode ? findDescendants(titleNode, 't').map((t) => t.textContent || '').join('').trim() : '';

    const serList = findDescendants(chartDoc, 'ser');
    const categories: string[] = [];
    const series: { name: string; values: number[]; color?: string }[] = [];
    const palette = [theme.colors.accent1, theme.colors.accent2, theme.colors.accent3, theme.colors.accent4, theme.colors.accent5, theme.colors.accent6];

    serList.forEach((ser, sIdx) => {
      const txNode = firstChild(ser, 'tx');
      const serName = txNode ? findDescendants(txNode, 'v').map((v) => v.textContent || '').join('') : `Series ${sIdx + 1}`;
      if (categories.length === 0) {
        const cat = firstChild(ser, 'cat');
        if (cat) {
          for (const pt of findDescendants(cat, 'pt')) {
            const v = firstChild(pt, 'v')?.textContent || '';
            if (v) categories.push(v);
          }
        }
      }
      const valNode = firstChild(ser, 'val');
      const values: number[] = [];
      if (valNode) {
        for (const pt of findDescendants(valNode, 'pt')) {
          const num = Number(firstChild(pt, 'v')?.textContent || 0);
          values.push(isNaN(num) ? 0 : num);
        }
      }
      const spPr = firstChild(ser, 'spPr');
      const color = (spPr && this.resolveColorNode(firstChild(spPr, 'solidFill'), theme.colors)) || palette[sIdx % palette.length];
      if (values.length > 0) {
        series.push({ name: serName, values, color });
      }
    });

    return { shapeType, data: { title, categories, series } };
  }

  private static extractNotesText(notesDoc: any): string {
    const spList = findDescendants(notesDoc, 'sp');
    const lines: string[] = [];
    for (const sp of spList) {
      const nvSpPr = firstChild(sp, 'nvSpPr');
      const nvPr = nvSpPr ? firstChild(nvSpPr, 'nvPr') : null;
      const ph = nvPr ? firstChild(nvPr, 'ph') : null;
      const phType = getAttr(ph, 'type') || '';
      if (phType === 'sldNum' || phType === 'sldImg') continue;
      const txBody = firstChild(sp, 'txBody');
      const info = this.extractTextBody(txBody, { colors: DEFAULT_THEME_COLORS, majorFont: 'Calibri', minorFont: 'Calibri' }, phType);
      if (info.text) lines.push(info.text);
    }
    return lines.join('\n').trim();
  }

  // ── Legacy Binary .ppt (OLE2 / CFBF with DIFAT + MiniFAT) ─────────────

  private static toUint8Array(data: ArrayBuffer | Uint8Array | string): Uint8Array {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (typeof atob === 'function') {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    return new Uint8Array(Buffer.from(data, 'base64'));
  }

  private static extractOle2Stream(bytes: Uint8Array, streamName: string): Uint8Array | null {
    if (bytes.length < 512) return null;
    if (bytes[0] !== 0xd0 || bytes[1] !== 0xcf || bytes[2] !== 0x11 || bytes[3] !== 0xe0) return null;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sectorSize = 1 << (view.getUint16(30, true) || 9);
    const miniSectorSize = 1 << Math.max(6, view.getUint16(32, true));
    const fatCount = view.getUint32(44, true);
    const dirFirstSector = view.getInt32(48, true);
    const miniCutoff = view.getUint32(56, true) || 4096;
    const firstMiniFatSector = view.getInt32(60, true);
    const firstDifatSector = view.getInt32(68, true);

    const sectorOffset = (secId: number) => 512 + secId * sectorSize;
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
    let guard = 0;
    while (difatSec >= 0 && fatCount > 109 && fatSectors.length < fatCount && !fatSectors.includes(difatSec) && guard++ < 64) {
      const secData = readSector(difatSec);
      if (!secData) break;
      const sv = new DataView(secData.buffer, secData.byteOffset, secData.byteLength);
      const entries = sectorSize / 4 - 1;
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

    const readChain = (startSector: number, maxLen?: number): Uint8Array => {
      const chunks: Uint8Array[] = [];
      const seen = new Set<number>();
      let sec = startSector;
      let total = 0;
      while (sec >= 0 && sec < fat.length && !seen.has(sec)) {
        seen.add(sec);
        const chunk = readSector(sec);
        if (!chunk) break;
        chunks.push(chunk);
        total += chunk.length;
        if (maxLen !== undefined && total >= maxLen) break;
        sec = fat[sec];
      }
      const resultLen = maxLen !== undefined ? Math.min(total, maxLen) : total;
      const out = new Uint8Array(resultLen);
      let pos = 0;
      for (const c of chunks) {
        const take = Math.min(c.length, resultLen - pos);
        if (take <= 0) break;
        out.set(c.subarray(0, take), pos);
        pos += take;
      }
      return out;
    };

    const dirBytes = readChain(dirFirstSector);
    const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
    const numEntries = Math.floor(dirBytes.length / 128);
    let rootStart = -1, rootSize = 0, targetStart = -1, targetSize = 0;

    for (let i = 0; i < numEntries; i++) {
      const entryOff = i * 128;
      const nameLen = dirView.getUint16(entryOff + 64, true);
      if (nameLen < 2 || nameLen > 64) continue;
      let name = '';
      for (let c = 0; c < nameLen - 2; c += 2) {
        name += String.fromCharCode(dirView.getUint16(entryOff + c, true));
      }
      const objType = dirBytes[entryOff + 66];
      const sSec = dirView.getInt32(entryOff + 116, true);
      const sSize = dirView.getUint32(entryOff + 120, true);
      if (objType === 5) { rootStart = sSec; rootSize = sSize; }
      else if (name === streamName) { targetStart = sSec; targetSize = sSize; }
    }

    if (targetStart < 0 || targetSize === 0) return null;
    if (targetSize < miniCutoff && rootStart >= 0 && firstMiniFatSector >= 0 && !fatSectors.includes(firstMiniFatSector)) {
      const rootStream = readChain(rootStart, rootSize);
      const miniBytes = readChain(firstMiniFatSector);
      const mv = new DataView(miniBytes.buffer, miniBytes.byteOffset, miniBytes.byteLength);
      const miniFat: number[] = [];
      for (let i = 0; i + 4 <= miniBytes.length; i += 4) miniFat.push(mv.getInt32(i, true));
      const out = new Uint8Array(targetSize);
      let sec = targetStart, pos = 0;
      const seen = new Set<number>();
      while (sec >= 0 && sec < miniFat.length && pos < targetSize && !seen.has(sec)) {
        seen.add(sec);
        const off = sec * miniSectorSize;
        if (off + miniSectorSize > rootStream.length) break;
        const take = Math.min(miniSectorSize, targetSize - pos);
        out.set(rootStream.subarray(off, off + take), pos);
        pos += take;
        sec = miniFat[sec];
      }
      return out;
    }

    return readChain(targetStart, targetSize);
  }

  private static extractPptDocumentSlides(stream: Uint8Array): string[][] {
    const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
    const slides: string[][] = [];
    let currentSlideTexts: string[] = [];

    const walkRecords = (start: number, end: number, insideSlide: boolean, insideMaster: boolean) => {
      let pos = start;
      while (pos + 8 <= end) {
        const verInst = view.getUint16(pos, true);
        const recVer = verInst & 0x0f;
        const recType = view.getUint16(pos + 2, true);
        const recLen = view.getUint32(pos + 4, true);
        const dataStart = pos + 8;
        const dataEnd = Math.min(end, dataStart + recLen);

        if (recVer === 0x0f) {
          const isSlide = recType === 0x03ee; // RT_Slide
          const isSlideList = recType === 0x0ff0; // RT_SlideListWithText
          const isMaster = recType === 0x03f8; // RT_MainMaster
          if (isSlide) currentSlideTexts = [];
          walkRecords(dataStart, dataEnd, insideSlide || isSlide || isSlideList, insideMaster || isMaster);
          if ((isSlide || isSlideList) && currentSlideTexts.length > 0) {
            slides.push(currentSlideTexts);
            currentSlideTexts = [];
          }
        } else if (!insideMaster) {
          if (recType === 0x0fa0 && dataEnd > dataStart) {
            let str = '';
            for (let p = dataStart; p + 1 < dataEnd; p += 2) {
              const code = view.getUint16(p, true);
              str += code === 13 || code === 11 ? '\n' : String.fromCharCode(code);
            }
            const cleaned = str.replace(/\0/g, '').trim();
            if (cleaned && insideSlide) currentSlideTexts.push(cleaned);
          } else if (recType === 0x0fa8 && dataEnd > dataStart) {
            let str = '';
            for (let p = dataStart; p < dataEnd; p++) {
              const code = stream[p];
              str += code === 13 || code === 11 ? '\n' : String.fromCharCode(code);
            }
            const cleaned = str.replace(/\0/g, '').trim();
            if (cleaned && insideSlide) currentSlideTexts.push(cleaned);
          }
        }

        if (dataEnd <= pos) break;
        pos = dataEnd;
      }
    };

    walkRecords(0, stream.length, false, false);
    if (slides.length === 0 && currentSlideTexts.length > 0) slides.push(currentSlideTexts);
    return slides;
  }

  private static extractReadableFallbackText(bytes: Uint8Array): string[] {
    const out: string[] = [];
    let current = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 32 && b <= 126) || b === 10 || b === 13) current += String.fromCharCode(b);
      else {
        if (current.trim().length >= 8) out.push(current.trim());
        current = '';
      }
    }
    if (current.trim().length >= 8) out.push(current.trim());
    return out.slice(0, 40);
  }
}
