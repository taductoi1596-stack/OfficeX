import JSZip from 'jszip';
import {
  Presentation,
  Slide,
  Shape,
  ShapeType,
  ShapeFormat,
  SlideLayout,
} from '@officex/presentation-core';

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
};

const PRST_TO_SHAPE: Record<string, ShapeType> = {
  rect: 'rectangle',
  roundRect: 'rounded-rect',
  round1Rect: 'rounded-rect',
  round2SameRect: 'rounded-rect',
  ellipse: 'circle',
  oval: 'circle',
  triangle: 'triangle',
  rtTriangle: 'triangle',
  star4: 'star',
  star5: 'star',
  star6: 'star',
  star8: 'star',
  rightArrow: 'arrow-right',
  leftArrow: 'arrow-left',
  line: 'line',
  straightConnector1: 'line',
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

    // 1. Parse theme colors if available
    const themeColors: Record<string, string> = { ...DEFAULT_THEME_COLORS };
    const themeFile = loadedZip.file('ppt/theme/theme1.xml');
    if (themeFile) {
      const themeXml = await themeFile.async('string');
      this.extractThemeColors(domParser.parseFromString(themeXml, 'application/xml'), themeColors);
    }

    // 2. Parse presentation.xml & rels
    let slideWidthEmu = 12192000; // 16:9 standard 13.333 in
    let slideHeightEmu = 6858000; // 7.5 in
    let slidePaths: string[] = [];

    const presRels = await this.readRels(loadedZip, 'ppt/_rels/presentation.xml.rels', 'ppt', domParser);
    const presFile = loadedZip.file('ppt/presentation.xml');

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

    // Fallback: collect ppt/slides/slideN.xml in natural numeric order
    if (slidePaths.length === 0) {
      slidePaths = Object.keys(loadedZip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
          const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
          return na - nb;
        });
    }

    const canvasW = 960;
    const canvasH = 540;
    const scaleX = canvasW / slideWidthEmu;
    const scaleY = canvasH / slideHeightEmu;

    const cleanTitle = (title || 'Presentation')
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.(pptx?|potx|json|txt)$/i, '') || 'Presentation';

    const presentation = new Presentation(cleanTitle);

    for (let i = 0; i < slidePaths.length; i++) {
      const slidePath = slidePaths[i];
      const slideFile = loadedZip.file(slidePath);
      if (!slideFile) continue;

      const slideXml = await slideFile.async('string');
      const slideDoc = domParser.parseFromString(slideXml, 'application/xml');

      const slideDir = slidePath.includes('/')
        ? slidePath.slice(0, slidePath.lastIndexOf('/'))
        : '';
      const slideBase = slidePath.split('/').pop() ?? '';
      const relsPath = slideDir ? `${slideDir}/_rels/${slideBase}.rels` : `_rels/${slideBase}.rels`;
      const slideRels = await this.readRels(loadedZip, relsPath, slideDir, domParser);

      const slide = new Slide(i + 1, i === 0 ? 'title' : 'titleAndContent');

      // Hidden slide check
      const sldEl = findDescendants(slideDoc, 'sld')[0] || slideDoc.documentElement;
      if (sldEl && getAttr(sldEl, 'show') === '0') {
        slide.isHidden = true;
      }

      // Background color
      const bgColor = this.extractBackgroundColor(slideDoc, themeColors);
      if (bgColor) {
        slide.background = bgColor;
      }

      // Parse shapes from <p:spTree>
      const spTree = findDescendants(slideDoc, 'spTree')[0];
      if (spTree) {
        await this.parseShapeTree(
          spTree,
          slide,
          slideRels,
          loadedZip,
          themeColors,
          scaleX,
          scaleY,
          canvasW,
          canvasH
        );
      }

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

      // Infer cleaner layout tag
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
      if (slide.shapes[0]) {
        slide.shapes[0].content = cleanTitle;
      }
      if (slide.shapes[1]) {
        slide.shapes[1].content = 'Đã mở tệp trình chiếu .ppt (chế độ đọc văn bản)';
      }
    }

    presentation.activeSlideId = presentation.slides[0]?.id ?? null;
    return presentation;
  }

  /**
   * Convert plain text / outline / markdown content into a multi-slide Presentation.
   */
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

    const sections = normalized
      .split(/\n-{3,}\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const blocks =
      sections.length > 1
        ? sections
        : normalized
            .split(/\n{2,}/)
            .reduce<string[]>((acc, para) => {
              const last = acc[acc.length - 1];
              if (!last || last.split('\n').length >= 8) {
                acc.push(para);
              } else {
                acc[acc.length - 1] = `${last}\n\n${para}`;
              }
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

    if (presentation.slides.length === 0) {
      presentation.addSlide('title');
    } else {
      presentation.activeSlideId = presentation.slides[0].id;
    }

    return presentation;
  }

  // ── Internal OOXML helpers ──────────────────────────────────────────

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
      map.set(id, {
        id,
        type,
        target: normalizeZipPath(baseDir, rawTarget),
      });
    }
    return map;
  }

  private static extractThemeColors(doc: any, out: Record<string, string>) {
    const clrScheme = findDescendants(doc, 'clrScheme')[0];
    if (!clrScheme) return;
    for (const child of childElements(clrScheme)) {
      const name = localNameOf(child);
      const color = this.resolveColorNode(child, out);
      if (color) {
        out[name] = color;
        if (name === 'dk1') out.tx1 = color;
        if (name === 'lt1') out.bg1 = color;
        if (name === 'dk2') out.tx2 = color;
        if (name === 'lt2') out.bg2 = color;
      }
    }
  }

  private static resolveColorNode(container: any, themeColors: Record<string, string>): string | null {
    if (!container) return null;
    const srgb = findDescendants(container, 'srgbClr')[0];
    if (srgb) {
      const val = getAttr(srgb, 'val');
      if (val && /^[0-9a-fA-F]{6}$/.test(val)) return `#${val.toLowerCase()}`;
    }
    const scheme = findDescendants(container, 'schemeClr')[0];
    if (scheme) {
      const val = getAttr(scheme, 'val');
      if (val && themeColors[val]) return themeColors[val];
    }
    const prst = findDescendants(container, 'prstClr')[0];
    if (prst) {
      const val = getAttr(prst, 'val');
      if (val && PRESET_COLOR_NAMES[val]) return PRESET_COLOR_NAMES[val];
    }
    return null;
  }

  private static extractBackgroundColor(slideDoc: any, themeColors: Record<string, string>): string | null {
    const bg = findDescendants(slideDoc, 'bg')[0];
    if (!bg) return null;
    const bgPr = firstChild(bg, 'bgPr');
    if (bgPr) {
      const solidFill = firstChild(bgPr, 'solidFill');
      if (solidFill) {
        const c = this.resolveColorNode(solidFill, themeColors);
        if (c) return c;
      }
      const gradFill = firstChild(bgPr, 'gradFill');
      if (gradFill) {
        const gs = findDescendants(gradFill, 'gs')[0];
        const c = this.resolveColorNode(gs, themeColors);
        if (c) return c;
      }
    }
    const bgRef = firstChild(bg, 'bgRef');
    if (bgRef) {
      const c = this.resolveColorNode(bgRef, themeColors);
      if (c) return c;
    }
    return null;
  }

  private static async parseShapeTree(
    container: any,
    slide: Slide,
    slideRels: Map<string, RelEntry>,
    zip: JSZip,
    themeColors: Record<string, string>,
    scaleX: number,
    scaleY: number,
    canvasW: number,
    canvasH: number,
    offsetX = 0,
    offsetY = 0,
    groupScaleX = 1,
    groupScaleY = 1
  ): Promise<void> {
    const children = childElements(container);
    for (const child of children) {
      const name = localNameOf(child);

      if (name === 'sp') {
        const shape = this.parseSp(
          child,
          themeColors,
          scaleX * groupScaleX,
          scaleY * groupScaleY,
          canvasW,
          canvasH,
          offsetX,
          offsetY
        );
        if (shape) slide.addShape(shape);
      } else if (name === 'pic') {
        const shape = await this.parsePic(
          child,
          slideRels,
          zip,
          scaleX * groupScaleX,
          scaleY * groupScaleY,
          offsetX,
          offsetY
        );
        if (shape) slide.addShape(shape);
      } else if (name === 'graphicFrame') {
        const shape = this.parseGraphicFrame(
          child,
          themeColors,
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
        }

        await this.parseShapeTree(
          child,
          slide,
          slideRels,
          zip,
          themeColors,
          scaleX,
          scaleY,
          canvasW,
          canvasH,
          nextOffsetX,
          nextOffsetY,
          nextScaleX,
          nextScaleY
        );
      }
    }
  }

  private static extractTransform(
    spPr: any,
    scaleX: number,
    scaleY: number,
    offsetX = 0,
    offsetY = 0
  ): TransformBox | null {
    if (!spPr) return null;
    const xfrm = firstChild(spPr, 'xfrm');
    if (!xfrm) return null;
    const off = firstChild(xfrm, 'off');
    const ext = firstChild(xfrm, 'ext');
    if (!off && !ext) return null;

    const x = Math.round(offsetX + Number(getAttr(off, 'x') || 0) * scaleX);
    const y = Math.round(offsetY + Number(getAttr(off, 'y') || 0) * scaleY);
    const width = Math.max(8, Math.round(Number(getAttr(ext, 'cx') || 0) * scaleX));
    const height = Math.max(8, Math.round(Number(getAttr(ext, 'cy') || 0) * scaleY));
    const rotRaw = Number(getAttr(xfrm, 'rot') || 0);
    const rotation = rotRaw ? Math.round(rotRaw / 60000) : 0;

    return { x, y, width, height, rotation };
  }

  private static parseSp(
    spNode: any,
    themeColors: Record<string, string>,
    scaleX: number,
    scaleY: number,
    canvasW: number,
    canvasH: number,
    offsetX: number,
    offsetY: number
  ): Shape | null {
    const spPr = firstChild(spNode, 'spPr');
    const nvSpPr = firstChild(spNode, 'nvSpPr');
    const nvPr = nvSpPr ? firstChild(nvSpPr, 'nvPr') : null;
    const ph = nvPr ? firstChild(nvPr, 'ph') : null;
    const phType = getAttr(ph, 'type') || '';

    let box = this.extractTransform(spPr, scaleX, scaleY, offsetX, offsetY);
    if (!box) {
      // Placeholder fallback coordinates when geometry comes from master/layout
      if (phType === 'title' || phType === 'ctrTitle') {
        box = { x: 60, y: 40, width: canvasW - 120, height: 80, rotation: 0 };
      } else if (phType === 'subTitle') {
        box = { x: 100, y: Math.round(canvasH * 0.48), width: canvasW - 200, height: 90, rotation: 0 };
      } else if (phType === 'body') {
        box = { x: 60, y: 140, width: canvasW - 120, height: canvasH - 180, rotation: 0 };
      } else {
        return null;
      }
    }

    // Geometry
    const prstGeom = spPr ? firstChild(spPr, 'prstGeom') : null;
    const prst = getAttr(prstGeom, 'prst') || '';

    // Fill & stroke
    let fill = 'transparent';
    let hasVisibleFill = false;
    if (spPr) {
      const solidFill = firstChild(spPr, 'solidFill');
      const gradFill = firstChild(spPr, 'gradFill');
      const noFill = firstChild(spPr, 'noFill');
      if (solidFill && !noFill) {
        const c = this.resolveColorNode(solidFill, themeColors);
        if (c) {
          fill = c;
          hasVisibleFill = true;
        }
      } else if (gradFill && !noFill) {
        const gs = findDescendants(gradFill, 'gs')[0];
        const c = this.resolveColorNode(gs, themeColors);
        if (c) {
          fill = c;
          hasVisibleFill = true;
        }
      }
    }

    let stroke = 'transparent';
    let strokeWidth = 0;
    const ln = spPr ? firstChild(spPr, 'ln') : null;
    if (ln && !firstChild(ln, 'noFill')) {
      const lnFill = firstChild(ln, 'solidFill');
      const strokeColor = this.resolveColorNode(lnFill, themeColors);
      if (strokeColor) {
        stroke = strokeColor;
        const wEmu = Number(getAttr(ln, 'w') || 12700);
        strokeWidth = Math.max(1, Math.round(wEmu / 12700));
      }
    }

    // Check style reference fill/stroke if shape uses p:style
    if (!hasVisibleFill) {
      const styleNode = firstChild(spNode, 'style');
      if (styleNode) {
        const fillRef = firstChild(styleNode, 'fillRef');
        const idx = Number(getAttr(fillRef, 'idx') || 0);
        if (fillRef && idx > 0) {
          const refColor = this.resolveColorNode(fillRef, themeColors);
          if (refColor) {
            fill = refColor;
            hasVisibleFill = true;
          }
        }
      }
    }

    // Text extraction
    const txBody = firstChild(spNode, 'txBody');
    const textInfo = this.extractTextBody(txBody, themeColors, phType);

    // Skip empty invisible boxes (e.g. blank placeholder footers/slide numbers with no content)
    if (!textInfo.text && !hasVisibleFill && strokeWidth === 0) {
      return null;
    }

    let shapeType: ShapeType = PRST_TO_SHAPE[prst] || (textInfo.text ? 'text' : 'rectangle');
    if ((prst === '' || prst === 'rect') && textInfo.text && !hasVisibleFill && strokeWidth === 0) {
      shapeType = 'text';
    }

    const format: Partial<ShapeFormat> = {
      fontFamily: textInfo.fontFamily || 'Inter, Segoe UI, Arial, sans-serif',
      fontSize: textInfo.fontSize || (phType === 'title' || phType === 'ctrTitle' ? 32 : 16),
      bold: textInfo.bold,
      italic: textInfo.italic,
      underline: textInfo.underline,
      color: textInfo.color || '#1e293b',
      textAlign: textInfo.textAlign || (phType === 'ctrTitle' || phType === 'subTitle' ? 'center' : 'left'),
      fillColor: fill,
      borderColor: stroke,
      borderWidth: strokeWidth,
      borderStyle: strokeWidth > 0 ? 'solid' : 'none',
      rotation: box.rotation || 0,
      isTitle: phType === 'title' || phType === 'ctrTitle',
      isSubtitle: phType === 'subTitle',
      isContent: phType === 'body',
    };

    return new Shape(
      shapeType,
      box.x,
      box.y,
      box.width,
      box.height,
      textInfo.text,
      format
    );
  }

  private static extractTextBody(
    txBody: any,
    themeColors: Record<string, string>,
    phType: string
  ): {
    text: string;
    fontSize?: number;
    fontFamily?: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    color?: string;
    textAlign?: 'left' | 'center' | 'right' | 'justify';
  } {
    if (!txBody) {
      return { text: '', bold: false, italic: false, underline: false };
    }

    const paragraphs = childElements(txBody, 'p');
    const paraTexts: string[] = [];
    let firstFontSize: number | undefined;
    let firstFontFamily: string | undefined;
    let firstColor: string | undefined;
    let firstAlign: 'left' | 'center' | 'right' | 'justify' | undefined;
    let anyBold = false;
    let anyItalic = false;
    let anyUnderline = false;

    for (const p of paragraphs) {
      const pPr = firstChild(p, 'pPr');
      if (pPr && !firstAlign) {
        const algn = getAttr(pPr, 'algn');
        if (algn === 'ctr') firstAlign = 'center';
        else if (algn === 'r') firstAlign = 'right';
        else if (algn === 'just') firstAlign = 'justify';
        else if (algn === 'l') firstAlign = 'left';
      }

      const defRPr = pPr ? firstChild(pPr, 'defRPr') : null;
      if (defRPr) {
        const defSz = Number(getAttr(defRPr, 'sz') || 0);
        if (defSz > 0 && !firstFontSize) firstFontSize = Math.max(10, Math.round(defSz / 100));
        if (getAttr(defRPr, 'b') === '1') anyBold = true;
        if (getAttr(defRPr, 'i') === '1') anyItalic = true;
        if (!firstColor) {
          const sf = firstChild(defRPr, 'solidFill');
          const c = this.resolveColorNode(sf, themeColors);
          if (c) firstColor = c;
        }
      }

      let pText = '';
      for (const node of childElements(p)) {
        const tag = localNameOf(node);
        if (tag === 'r' || tag === 'fld') {
          const rPr = firstChild(node, 'rPr');
          if (rPr) {
            const sz = Number(getAttr(rPr, 'sz') || 0);
            if (sz > 0 && !firstFontSize) firstFontSize = Math.max(10, Math.round(sz / 100));
            if (getAttr(rPr, 'b') === '1') anyBold = true;
            if (getAttr(rPr, 'i') === '1') anyItalic = true;
            const u = getAttr(rPr, 'u');
            if (u && u !== 'none') anyUnderline = true;

            if (!firstFontFamily) {
              const latin = firstChild(rPr, 'latin');
              const tf = getAttr(latin, 'typeface');
              if (tf && !tf.startsWith('+')) firstFontFamily = tf;
            }
            if (!firstColor) {
              const sf = firstChild(rPr, 'solidFill');
              const c = this.resolveColorNode(sf, themeColors);
              if (c) firstColor = c;
            }
          }
          const tEl = firstChild(node, 't');
          if (tEl && tEl.textContent) {
            pText += tEl.textContent;
          }
        } else if (tag === 'br') {
          pText += '\n';
        }
      }

      // Skip standalone slide-number placeholder text in footers
      if (phType === 'sldNum') continue;
      paraTexts.push(pText);
    }

    const joined = paraTexts.join('\n').trim();
    return {
      text: joined,
      fontSize: firstFontSize,
      fontFamily: firstFontFamily,
      bold: anyBold || phType === 'title' || phType === 'ctrTitle',
      italic: anyItalic,
      underline: anyUnderline,
      color: firstColor,
      textAlign: firstAlign,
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
    const blip = blipFill ? firstChild(blipFill, 'blip') : null;
    if (!blip) return null;

    const embedId = getRelAttr(blip, 'embed') || getAttr(blip, 'embed');
    if (!embedId) return null;

    const rel = slideRels.get(embedId);
    if (!rel) return null;

    const imgFile = zip.file(rel.target);
    if (!imgFile) return null;

    const base64 = await imgFile.async('base64');
    const mime = getMimeFromExt(rel.target);
    const dataUrl = `data:${mime};base64,${base64}`;

    return new Shape(
      'image',
      box.x,
      box.y,
      box.width,
      box.height,
      '',
      { rotation: box.rotation || 0 },
      dataUrl
    );
  }

  private static parseGraphicFrame(
    frameNode: any,
    _themeColors: Record<string, string>,
    scaleX: number,
    scaleY: number,
    offsetX: number,
    offsetY: number
  ): Shape | null {
    const tbl = findDescendants(frameNode, 'tbl')[0];
    if (!tbl) return null;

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
        rotation: 0,
      };
    }

    const rows = childElements(tbl, 'tr');
    const tableData: string[][] = [];
    for (const tr of rows) {
      const rowCells: string[] = [];
      const cells = childElements(tr, 'tc');
      for (const tc of cells) {
        const texts = findDescendants(tc, 't').map((t) => t.textContent || '');
        rowCells.push(texts.join(' ').trim());
      }
      if (rowCells.length > 0) {
        tableData.push(rowCells);
      }
    }

    if (tableData.length === 0) return null;

    return new Shape(
      'table',
      box.x,
      box.y,
      box.width,
      box.height,
      '',
      {},
      undefined,
      tableData
    );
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
      const info = this.extractTextBody(txBody, DEFAULT_THEME_COLORS, phType);
      if (info.text) lines.push(info.text);
    }
    return lines.join('\n').trim();
  }

  // ── Legacy Binary .ppt (OLE2 / CFBF) helpers ───────────────────────

  private static toUint8Array(data: ArrayBuffer | Uint8Array | string): Uint8Array {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    // base64 string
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
    // Check OLE2 magic D0 CF 11 E0 A1 B1 1A E1
    if (
      bytes[0] !== 0xd0 ||
      bytes[1] !== 0xcf ||
      bytes[2] !== 0x11 ||
      bytes[3] !== 0xe0
    ) {
      return null;
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sectorShift = view.getUint16(30, true);
    const sectorSize = 1 << (sectorShift || 9);
    const dirFirstSector = view.getUint32(48, true);

    const sectorOffset = (secId: number) => 512 + secId * sectorSize;

    // Build FAT table from DIFAT slots in header (bytes 76..511, 109 uint32s)
    const fat: number[] = [];
    const entriesPerSector = sectorSize / 4;
    for (let i = 0; i < 109; i++) {
      const fatSec = view.getUint32(76 + i * 4, true);
      if (fatSec >= 0xfffffffc) break;
      const off = sectorOffset(fatSec);
      if (off + sectorSize > bytes.length) continue;
      for (let j = 0; j < entriesPerSector; j++) {
        fat.push(view.getUint32(off + j * 4, true));
      }
    }

    const readChain = (startSector: number, maxLen?: number): Uint8Array => {
      const chunks: Uint8Array[] = [];
      const seen = new Set<number>();
      let sec = startSector;
      let total = 0;
      while (sec < 0xfffffffc && !seen.has(sec)) {
        seen.add(sec);
        const off = sectorOffset(sec);
        if (off >= bytes.length) break;
        const sliceEnd = Math.min(off + sectorSize, bytes.length);
        const chunk = bytes.subarray(off, sliceEnd);
        chunks.push(chunk);
        total += chunk.length;
        if (maxLen !== undefined && total >= maxLen) break;
        sec = fat[sec] ?? 0xfffffffe;
      }
      const resultLen = maxLen !== undefined ? Math.min(total, maxLen) : total;
      const out = new Uint8Array(resultLen);
      let pos = 0;
      for (const c of chunks) {
        const take = Math.min(c.length, resultLen - pos);
        out.set(c.subarray(0, take), pos);
        pos += take;
        if (pos >= resultLen) break;
      }
      return out;
    };

    const dirBytes = readChain(dirFirstSector);
    const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
    const numEntries = Math.floor(dirBytes.length / 128);

    for (let i = 0; i < numEntries; i++) {
      const entryOff = i * 128;
      const nameLen = dirView.getUint16(entryOff + 64, true);
      if (nameLen < 2 || nameLen > 64) continue;
      let name = '';
      for (let c = 0; c < nameLen - 2; c += 2) {
        name += String.fromCharCode(dirView.getUint16(entryOff + c, true));
      }
      if (name === streamName) {
        const startSector = dirView.getUint32(entryOff + 116, true);
        const sizeLow = dirView.getUint32(entryOff + 120, true);
        return readChain(startSector, sizeLow);
      }
    }
    return null;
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

        // Container record if recVer === 0x0f
        if (recVer === 0x0f) {
          const isSlide = recType === 0x03ee; // RT_Slide
          const isMaster = recType === 0x03f8; // RT_MainMaster
          if (isSlide) {
            currentSlideTexts = [];
          }
          walkRecords(dataStart, dataEnd, insideSlide || isSlide, insideMaster || isMaster);
          if (isSlide && currentSlideTexts.length > 0) {
            slides.push(currentSlideTexts);
            currentSlideTexts = [];
          }
        } else if (!insideMaster) {
          if (recType === 0x0fa0 && dataEnd > dataStart) {
            // RT_TextCharsAtom (UTF-16LE)
            let str = '';
            for (let p = dataStart; p + 1 < dataEnd; p += 2) {
              const code = view.getUint16(p, true);
              str += code === 13 || code === 11 ? '\n' : String.fromCharCode(code);
            }
            const cleaned = str.replace(/\0/g, '').trim();
            if (cleaned) {
              if (insideSlide) currentSlideTexts.push(cleaned);
            }
          } else if (recType === 0x0fa8 && dataEnd > dataStart) {
            // RT_TextBytesAtom (1-byte Windows-1252)
            let str = '';
            for (let p = dataStart; p < dataEnd; p++) {
              const code = stream[p];
              str += code === 13 || code === 11 ? '\n' : String.fromCharCode(code);
            }
            const cleaned = str.replace(/\0/g, '').trim();
            if (cleaned) {
              if (insideSlide) currentSlideTexts.push(cleaned);
            }
          }
        }

        if (dataEnd <= pos) break;
        pos = dataEnd;
      }
    };

    walkRecords(0, stream.length, false, false);
    if (slides.length === 0 && currentSlideTexts.length > 0) {
      slides.push(currentSlideTexts);
    }
    return slides;
  }

  private static extractReadableFallbackText(bytes: Uint8Array): string[] {
    const out: string[] = [];
    let current = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 32 && b <= 126) || b === 10 || b === 13) {
        current += String.fromCharCode(b);
      } else {
        if (current.trim().length >= 8) {
          out.push(current.trim());
        }
        current = '';
      }
    }
    if (current.trim().length >= 8) out.push(current.trim());
    return out.slice(0, 40);
  }
}
