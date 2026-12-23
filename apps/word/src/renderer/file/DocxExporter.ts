import JSZip from 'jszip';
import type { DocModel, DocPara, DocRun } from '../document/DocumentTypes';
import { sanitizeCssColor, sanitizeFontFamily, sanitizeImageUrl } from '../utils/sanitize';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexColor(color?: string): string | null {
  if (!color || color === 'transparent' || color === 'none') return null;
  const clean = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return clean.split('').map(c => c + c).join('').toUpperCase();
  }
  return null;
}

const pxToTwip = (px: number) => Math.max(0, Math.round(px * 15));
const pxToEmu = (px: number) => Math.max(9525, Math.round(px * 9525));

interface MediaItem {
  rId: string;
  fileName: string;
  bytes: Uint8Array;
  ext: string;
}

function decodeDataUrl(dataUrl: string): { bytes: Uint8Array; ext: string } | null {
  const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) return null;
  const rawExt = m[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg'
    : rawExt.includes('svg') ? 'svg'
    : rawExt.includes('png') ? 'png'
    : rawExt.includes('gif') ? 'gif'
    : 'png';
  const b64 = m[2];
  if (typeof Buffer !== 'undefined') {
    return { bytes: new Uint8Array(Buffer.from(b64, 'base64')), ext };
  }
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return { bytes: arr, ext };
}

function serializeRunXml(run: DocRun, mediaList: MediaItem[], nextRidFn: () => string, imgIdxFn: () => number): string {
  const f = run.fmt || {};
  const rPrParts: string[] = [];
  if (f.fontFamily) {
    const fn = esc(f.fontFamily.replace(/['"]/g, '').split(',')[0].trim() || 'Times New Roman');
    rPrParts.push(`<w:rFonts w:ascii="${fn}" w:hAnsi="${fn}" w:cs="${fn}"/>`);
  }
  if (f.bold) rPrParts.push('<w:b/>');
  if (f.italic) rPrParts.push('<w:i/>');
  if (f.doubleUnderline) rPrParts.push('<w:u w:val="double"/>');
  else if (f.underline) rPrParts.push('<w:u w:val="single"/>');
  if (f.doubleStrike) rPrParts.push('<w:dstrike/>');
  else if (f.strike) rPrParts.push('<w:strike/>');
  if (f.smallCaps) rPrParts.push('<w:smallCaps/>');
  if (f.allCaps) rPrParts.push('<w:caps/>');
  if (f.superscript) rPrParts.push('<w:vertAlign w:val="superscript"/>');
  else if (f.subscript) rPrParts.push('<w:vertAlign w:val="subscript"/>');
  const col = hexColor(f.color);
  if (col) rPrParts.push(`<w:color w:val="${col}"/>`);
  if (f.highlight && f.highlight !== 'transparent') {
    const hlMap: Record<string, string> = {
      '#ffff00': 'yellow', '#fef08a': 'yellow', '#00ff00': 'green', '#bbf7d0': 'green',
      '#00ffff': 'cyan', '#a5f3fc': 'cyan', '#ff00ff': 'magenta', '#fbcfe8': 'magenta',
      '#0000ff': 'blue', '#ff0000': 'red', '#000000': 'black',
    };
    const hl = hlMap[f.highlight.toLowerCase()] || 'yellow';
    rPrParts.push(`<w:highlight w:val="${hl}"/>`);
  }
  if (f.fontSize) rPrParts.push(`<w:sz w:val="${Math.round(f.fontSize * 2)}"/><w:szCs w:val="${Math.round(f.fontSize * 2)}"/>`);
  const rPr = rPrParts.length ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

  if (f.inlineImage) {
    const decoded = decodeDataUrl(f.inlineImage);
    if (decoded) {
      const rId = nextRidFn();
      const idx = imgIdxFn();
      const fileName = `image${idx}.${decoded.ext}`;
      mediaList.push({ rId, fileName, bytes: decoded.bytes, ext: decoded.ext });
      const cx = pxToEmu(f.imageWidth || 240);
      const cy = pxToEmu(f.imageHeight || 160);
      return `<w:r>${rPr}<w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${idx}" name="Picture ${idx}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${idx}" name="${fileName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
  }

  const rawText = run.text || '';
  if (!rawText) return '';

  // Split around dynamic {PAGE} and {NUMPAGES} fields and tabs
  const parts = rawText.split(/(\{PAGE\}|\{NUMPAGES\}|\t)/g);
  return parts.map(part => {
    if (!part) return '';
    if (part === '{PAGE}') return `<w:fldSimple w:instr=" PAGE "><w:r>${rPr}<w:t>1</w:t></w:r></w:fldSimple>`;
    if (part === '{NUMPAGES}') return `<w:fldSimple w:instr=" NUMPAGES "><w:r>${rPr}<w:t>1</w:t></w:r></w:fldSimple>`;
    if (part === '\t') return `<w:r>${rPr}<w:tab/></w:r>`;
    return `<w:r>${rPr}<w:t xml:space="preserve">${esc(part)}</w:t></w:r>`;
  }).join('');
}

function serializeParaXml(
  para: DocPara,
  mediaList: MediaItem[],
  nextRidFn: () => string,
  imgIdxFn: () => number,
  extraSectPrXml = ''
): string {
  const f = para.fmt || {};
  const pPr: string[] = [];
  if (f.pageBreak) pPr.push('<w:pageBreakBefore/>');
  if (f.keepTogether) pPr.push('<w:keepLines/>');
  if (f.keepNext) pPr.push('<w:keepNext/>');
  if (f.listType) {
    const ilvl = Math.max(0, Math.min(8, f.listLevel ?? 0));
    const numId = f.listType === 'bullet' ? 1 : 2;
    pPr.push(`<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`);
  }
  if (f.align) {
    const jc = f.align === 'justify' ? 'both' : f.align;
    pPr.push(`<w:jc w:val="${jc}"/>`);
  }
  if (f.tabStops && f.tabStops.length > 0) {
    const tabs = f.tabStops
      .map(t => `<w:tab w:val="${t.align || 'left'}" w:pos="${pxToTwip(t.pos)}"/>`)
      .join('');
    pPr.push(`<w:tabs>${tabs}</w:tabs>`);
  }
  if (f.spaceBefore !== undefined || f.spaceAfter !== undefined || f.lineSpacing || f.lineSpacingPx) {
    const sb = f.spaceBefore ? ` w:before="${pxToTwip(f.spaceBefore)}"` : '';
    const sa = f.spaceAfter ? ` w:after="${pxToTwip(f.spaceAfter)}"` : '';
    let lsVal = '';
    if (f.lineSpacingRule === 'exact' || f.lineSpacingRule === 'atLeast') {
      const exactPx = f.lineSpacingPx ?? (f.lineSpacing ? f.lineSpacing * 16 : 0);
      if (exactPx > 0) lsVal = ` w:line="${pxToTwip(exactPx)}" w:lineRule="${f.lineSpacingRule}"`;
    } else if (f.lineSpacing) {
      lsVal = ` w:line="${Math.round(f.lineSpacing * 240)}" w:lineRule="auto"`;
    }
    if (sb || sa || lsVal) pPr.push(`<w:spacing${sb}${sa}${lsVal}/>`);
  }
  if (f.leftIndent || f.rightIndent || f.firstLineIndent) {
    const li = f.leftIndent ? ` w:left="${pxToTwip(f.leftIndent)}"` : '';
    const ri = f.rightIndent ? ` w:right="${pxToTwip(f.rightIndent)}"` : '';
    const fl = f.firstLineIndent
      ? (f.firstLineIndent < 0 ? ` w:hanging="${pxToTwip(-f.firstLineIndent)}"` : ` w:firstLine="${pxToTwip(f.firstLineIndent)}"`)
      : '';
    pPr.push(`<w:ind${li}${ri}${fl}/>`);
  }
  if (!f.tableId) {
    const sh = hexColor(f.shading);
    if (sh) pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${sh}"/>`);
  }
  if (extraSectPrXml) {
    pPr.push(extraSectPrXml);
  }
  const pPrXml = pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : '';

  const runsXml = (para.runs || []).map(r => serializeRunXml(r, mediaList, nextRidFn, imgIdxFn)).join('');
  return `<w:p>${pPrXml}${runsXml}</w:p>`;
}

function serializeTableXml(tblParas: DocPara[], mediaList: MediaItem[], nextRidFn: () => string, imgIdxFn: () => number): string {
  const firstFmt = tblParas[0]?.fmt || {};
  const colWidths = firstFmt.tableColWidths || [];
  const gridCols = colWidths.map(w => `<w:gridCol w:w="${pxToTwip(w)}"/>`).join('');

  // Group cells by rowIdx
  const rowMap = new Map<number, DocPara[][]>();
  const cellMap = new Map<string, DocPara[]>();
  for (const p of tblParas) {
    const cid = p.fmt?.tableCellId || p.id;
    if (!cellMap.has(cid)) cellMap.set(cid, []);
    cellMap.get(cid)!.push(p);
  }
  const seenCells = new Set<string>();
  for (const p of tblParas) {
    const cid = p.fmt?.tableCellId || p.id;
    if (seenCells.has(cid)) continue;
    seenCells.add(cid);
    const rIdx = p.fmt?.tableRowIdx ?? 0;
    if (!rowMap.has(rIdx)) rowMap.set(rIdx, []);
    rowMap.get(rIdx)!.push(cellMap.get(cid)!);
  }

  const rowIndices = Array.from(rowMap.keys()).sort((a, b) => a - b);
  const rowsXml = rowIndices.map(rIdx => {
    const cells = rowMap.get(rIdx)!.sort((a, b) => (a[0].fmt?.tableColIdx ?? 0) - (b[0].fmt?.tableColIdx ?? 0));
    const tcsXml = cells.map(cellParas => {
      const cf = cellParas[0].fmt || {};
      const tcPr: string[] = [];
      const colSpan = cf.tableColSpan || 1;
      const cIdx = cf.tableColIdx || 0;
      const cellW = colWidths.slice(cIdx, cIdx + colSpan).reduce((a, b) => a + b, 0) || 120;
      tcPr.push(`<w:tcW w:w="${pxToTwip(cellW)}" w:type="dxa"/>`);
      if (colSpan > 1) tcPr.push(`<w:gridSpan w:val="${colSpan}"/>`);
      if (cf.isCovered) {
        tcPr.push('<w:vMerge/>');
        return `<w:tc><w:tcPr>${tcPr.join('')}</w:tcPr><w:p/></w:tc>`;
      }
      if ((cf.tableRowSpan || 1) > 1) tcPr.push('<w:vMerge w:val="restart"/>');
      const bg = hexColor(cf.shading || cf.tableBg);
      if (bg) tcPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>`);
      const borders = cf.borders || cf.tableBorders;
      if (borders) {
        const bTags = (['top', 'left', 'bottom', 'right'] as const).map(side => {
          const b = borders[side];
          if (!b) return '';
          if ((b as any).style === 'none' || b.width === 0) {
            return `<w:${side} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;
          }
          const bCol = hexColor(b.color) || 'CBD5E1';
          const val = b.style === 'dashed' ? 'dashed' : b.style === 'dotted' ? 'dotted' : b.style === 'double' ? 'double' : 'single';
          const sz = Math.max(4, Math.round((b.width || 1) * 8));
          return `<w:${side} w:val="${val}" w:sz="${sz}" w:space="0" w:color="${bCol}"/>`;
        }).join('');
        if (bTags) tcPr.push(`<w:tcBorders>${bTags}</w:tcBorders>`);
      }
      if (cf.cellVAlign) {
        const va = cf.cellVAlign === 'middle' ? 'center' : cf.cellVAlign;
        tcPr.push(`<w:vAlign w:val="${va}"/>`);
      }
      const pXml = cellParas.map(cp => serializeParaXml(cp, mediaList, nextRidFn, imgIdxFn)).join('');
      return `<w:tc><w:tcPr>${tcPr.join('')}</w:tcPr>${pXml || '<w:p/>'}</w:tc>`;
    }).join('');
    const rowFmt = cells[0]?.[0]?.fmt;
    const trPrParts: string[] = [];
    if (rowFmt?.minRowHeight) trPrParts.push(`<w:trHeight w:val="${pxToTwip(rowFmt.minRowHeight)}"/>`);
    if (rowFmt?.tableHeaderRow) trPrParts.push('<w:tblHeader/>');
    if (rowFmt?.cantSplit) trPrParts.push('<w:cantSplit/>');
    const trPr = trPrParts.length ? `<w:trPr>${trPrParts.join('')}</w:trPr>` : '';
    return `<w:tr>${trPr}${tcsXml}</w:tr>`;
  }).join('');

  const firstBorders = firstFmt.tableBorders || firstFmt.borders;
  const hasExplicitBorderless =
    firstBorders &&
    (['top', 'left', 'bottom', 'right'] as const).every(
      side => !firstBorders[side] || (firstBorders[side] as any).style === 'none' || firstBorders[side]!.width === 0
    );
  const tblPr = hasExplicitBorderless
    ? `<w:tblPr><w:tblBorders><w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders></w:tblPr>`
    : `<w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders></w:tblPr>`;
  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
}

function serializeBlocks(
  paras: DocPara[],
  mediaList: MediaItem[],
  nextRidFn: () => string,
  imgIdxFn: () => number,
  trailingSectPrXml = ''
): string {
  const out: string[] = [];
  let i = 0;
  let embeddedSectPr = false;
  while (i < paras.length) {
    const p = paras[i];
    if (p.fmt?.tableId) {
      const tId = p.fmt.tableId;
      const tblParas: DocPara[] = [];
      while (i < paras.length && paras[i].fmt?.tableId === tId) {
        tblParas.push(paras[i]);
        i++;
      }
      out.push(serializeTableXml(tblParas, mediaList, nextRidFn, imgIdxFn));
    } else {
      const isLast = i === paras.length - 1;
      const sectXml = isLast && trailingSectPrXml ? trailingSectPrXml : '';
      if (sectXml) embeddedSectPr = true;
      out.push(serializeParaXml(p, mediaList, nextRidFn, imgIdxFn, sectXml));
      i++;
    }
  }
  if (trailingSectPrXml && !embeddedSectPr) {
    out.push(`<w:p><w:pPr>${trailingSectPrXml}</w:pPr></w:p>`);
  }
  return out.join('');
}

export class DocxExporter {
  public static async exportToUint8Array(doc: DocModel): Promise<Uint8Array> {
    const zip = new JSZip();
    const docMedia: MediaItem[] = [];
    let ridCounter = 1;
    let imgCounter = 1;
    let hfFileCounter = 1;
    const nextRid = () => `rId${ridCounter++}`;
    const nextImgIdx = () => imgCounter++;

    const sectionsList = (doc.sections && doc.sections.length > 0)
      ? doc.sections
      : [{
          id: 'sec_0',
          startParaIdx: 0,
          endParaIdx: Math.max(0, (doc.paras || []).length - 1),
          breakType: 'Continuous' as const,
          pageSetup: { width: 794, height: 1123, marginTop: 96, marginBottom: 96, marginLeft: 96, marginRight: 96 },
          headers: [],
          footers: [],
          headerFooterSettings: { differentFirstPage: false, differentOddEven: false, linkToPrevious: false },
        }];

    const hfOverrides: string[] = [];
    const docRels: string[] = [];
    const paras = doc.paras || [];

    const buildSectionPrXml = (sec: any, nextSecBreakType?: string): string => {
      const ps = sec?.pageSetup || { width: 794, height: 1123, marginTop: 96, marginBottom: 96, marginLeft: 96, marginRight: 96 };
      const isLandscape = ps.width > ps.height;
      const hfRefs: string[] = [];

      const emitHfPart = (kind: 'header' | 'footer', part: any) => {
        if (!part || !part.paras?.length) return;
        const partMedia: MediaItem[] = [];
        let partRid = 1;
        const partXml = serializeBlocks(part.paras, partMedia, () => `rId${partRid++}`, nextImgIdx);
        const idx = hfFileCounter++;
        const fileName = `${kind}${idx}.xml`;
        const rootTag = kind === 'header' ? 'w:hdr' : 'w:ftr';
        zip.file(`word/${fileName}`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${rootTag} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${partXml}</${rootTag}>`);
        for (const m of partMedia) {
          zip.file(`word/media/${m.fileName}`, m.bytes);
        }
        if (partMedia.length > 0) {
          const partRels = partMedia.map(m =>
            `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
          ).join('');
          zip.file(`word/_rels/${fileName}.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${partRels}</Relationships>`);
        }
        const rId = nextRid();
        const relType = kind === 'header'
          ? 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header'
          : 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer';
        const cType = kind === 'header'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';
        docRels.push(`<Relationship Id="${rId}" Type="${relType}" Target="${fileName}"/>`);
        hfRefs.push(`<w:${kind}Reference w:type="${part.type || 'default'}" r:id="${rId}"/>`);
        hfOverrides.push(`<Override PartName="/word/${fileName}" ContentType="${cType}"/>`);
      };

      (['default', 'first', 'even'] as const).forEach(t => {
        emitHfPart('header', sec?.headers?.find((h: any) => h.type === t && h.paras?.length));
        emitHfPart('footer', sec?.footers?.find((f: any) => f.type === t && f.paras?.length));
      });

      const titlePg = sec?.headerFooterSettings?.differentFirstPage ? '<w:titlePg/>' : '';
      const breakVal = nextSecBreakType === 'Continuous' ? 'continuous'
        : nextSecBreakType === 'OddPage' ? 'oddPage'
        : nextSecBreakType === 'EvenPage' ? 'evenPage'
        : nextSecBreakType ? 'nextPage' : '';
      const typeXml = breakVal ? `<w:type w:val="${breakVal}"/>` : '';
      return `<w:sectPr>${hfRefs.join('')}${titlePg}${typeXml}<w:pgSz w:w="${pxToTwip(ps.width)}" w:h="${pxToTwip(ps.height)}"${isLandscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${pxToTwip(ps.marginTop)}" w:right="${pxToTwip(ps.marginRight)}" w:bottom="${pxToTwip(ps.marginBottom)}" w:left="${pxToTwip(ps.marginLeft)}" w:header="${pxToTwip(ps.headerDist ?? 36)}" w:footer="${pxToTwip(ps.footerDist ?? 36)}" w:gutter="0"/></w:sectPr>`;
    };

    const bodyChunks: string[] = [];
    let finalSectPrXml = '';
    for (let sIdx = 0; sIdx < sectionsList.length; sIdx++) {
      const sec = sectionsList[sIdx];
      const isLastSec = sIdx === sectionsList.length - 1;
      const startIdx = Math.max(0, sec.startParaIdx ?? 0);
      const endIdx = isLastSec ? paras.length - 1 : Math.min(paras.length - 1, sec.endParaIdx ?? paras.length - 1);
      const slice = startIdx <= endIdx ? paras.slice(startIdx, endIdx + 1) : [];
      const sectXml = buildSectionPrXml(sec, isLastSec ? undefined : sectionsList[sIdx + 1]?.breakType);
      if (isLastSec) {
        finalSectPrXml = sectXml;
        bodyChunks.push(serializeBlocks(slice, docMedia, nextRid, nextImgIdx));
      } else {
        bodyChunks.push(serializeBlocks(slice, docMedia, nextRid, nextImgIdx, sectXml));
      }
    }

    const hasOddEven = sectionsList.some((s: any) => s?.headerFooterSettings?.differentOddEven);
    const hasLists = paras.some(p => Boolean(p.fmt?.listType));

    const numRid = hasLists ? nextRid() : '';
    if (hasLists) {
      docRels.push(`<Relationship Id="${numRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>`);
      hfOverrides.push('<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>');
      zip.file('word/numbering.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num></w:numbering>`);
    }

    const setRid = hasOddEven ? nextRid() : '';
    if (hasOddEven) {
      docRels.push(`<Relationship Id="${setRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>`);
      hfOverrides.push('<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>');
      zip.file('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:evenAndOddHeaders/></w:settings>`);
    }

    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${bodyChunks.join('')}${finalSectPrXml}</w:body>
</w:document>`;
    zip.file('word/document.xml', docXml);

    for (const m of docMedia) {
      zip.file(`word/media/${m.fileName}`, m.bytes);
    }

    const mediaRels = docMedia.map(m =>
      `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
    ).join('');

    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRels.join('')}
  ${mediaRels}
</Relationships>`);

    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);

    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="gif" ContentType="image/gif"/>
  <Default Extension="svg" ContentType="image/svg+xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  ${hfOverrides.join('')}
</Types>`);

    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  public static async exportToBase64(doc: DocModel): Promise<string> {
    const bytes = await this.exportToUint8Array(doc);
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  public static exportToHtml(doc: DocModel, title: string = 'Document'): string {
    const firstSec = doc.sections?.[0];
    const ps = firstSec?.pageSetup;
    const isLandscape = ps && ps.width > ps.height;
    const pageCss = ps
      ? `@page { size: ${isLandscape ? 'landscape' : 'portrait'}; margin: ${Math.round(ps.marginTop * 0.75)}pt ${Math.round(ps.marginRight * 0.75)}pt ${Math.round(ps.marginBottom * 0.75)}pt ${Math.round(ps.marginLeft * 0.75)}pt; }`
      : '';
    const renderRuns = (runs: DocRun[] | undefined, defaultImgW = 240) =>
      (runs || []).map(r => {
        if (r.fmt?.inlineImage) {
          const safeSrc = sanitizeImageUrl(r.fmt.inlineImage);
          if (!safeSrc) return '';
          const imgW = Math.max(1, Math.min(2000, Math.round(Number(r.fmt.imageWidth) || defaultImgW)));
          return `<img src="${esc(safeSrc)}" style="max-width:100%;width:${imgW}px" />`;
        }
        const rf = r.fmt || {};
        const safeColor = sanitizeCssColor(rf.color);
        const safeFont = sanitizeFontFamily(rf.fontFamily);
        const safeSize = Number(rf.fontSize);
        const st = [
          rf.bold ? 'font-weight:bold' : '',
          rf.italic ? 'font-style:italic' : '',
          rf.underline ? 'text-decoration:underline' : rf.strike ? 'text-decoration:line-through' : '',
          safeColor ? `color:${esc(safeColor)}` : '',
          Number.isFinite(safeSize) && safeSize > 0 ? `font-size:${safeSize}pt` : '',
          safeFont ? `font-family:${esc(safeFont)}` : '',
        ].filter(Boolean).join(';');
        return `<span style="${st}">${esc(r.text || '')}</span>`;
      }).join('');

    const renderBorderSide = (b: any, fallback: string) => {
      if (!b) return fallback;
      if (b.style === 'none' || b.width === 0) return 'none';
      const col = sanitizeCssColor(b.color) || '#cbd5e1';
      const st = b.style === 'dashed' ? 'dashed' : b.style === 'dotted' ? 'dotted' : b.style === 'double' ? 'double' : 'solid';
      return `${Math.max(1, Number(b.width) || 1)}px ${st} ${esc(col)}`;
    };

    const renderBlocks = (parasList: DocPara[]): string[] => {
      const out: string[] = [];
      let i = 0;
      while (i < parasList.length) {
        const p = parasList[i];
        if (p.fmt?.tableId) {
          const tId = p.fmt.tableId;
          const colWidths = p.fmt.tableColWidths || [];
          const colgroup = colWidths.length > 0
            ? `<colgroup>${colWidths.map(cw => `<col style="width:${Math.max(10, Math.round(cw))}px"/>`).join('')}</colgroup>`
            : '';
          const rows = new Map<number, DocPara[]>();
          while (i < parasList.length && parasList[i].fmt?.tableId === tId) {
            const rIdx = parasList[i].fmt?.tableRowIdx ?? 0;
            if (!rows.has(rIdx)) rows.set(rIdx, []);
            rows.get(rIdx)!.push(parasList[i]);
            i++;
          }
          const trs = Array.from(rows.keys()).sort((a, b) => a - b).map(rIdx => {
            const tds = rows.get(rIdx)!
              .filter(cp => !cp.fmt?.isCovered)
              .map(cp => {
                const runsHtml = renderRuns(cp.runs, 160) || '&nbsp;';
                const csNum = Number(cp.fmt?.tableColSpan) || 1;
                const rsNum = Number(cp.fmt?.tableRowSpan) || 1;
                const cs = csNum > 1 ? ` colspan="${Math.round(csNum)}"` : '';
                const rs = rsNum > 1 ? ` rowspan="${Math.round(rsNum)}"` : '';
                const bg = sanitizeCssColor(cp.fmt?.shading || cp.fmt?.tableBg) || 'transparent';
                const b = cp.fmt?.borders || cp.fmt?.tableBorders;
                const bCss = b
                  ? `border-top:${renderBorderSide(b.top, '1px solid #cbd5e1')};border-bottom:${renderBorderSide(b.bottom, '1px solid #cbd5e1')};border-left:${renderBorderSide(b.left, '1px solid #cbd5e1')};border-right:${renderBorderSide(b.right, '1px solid #cbd5e1')};`
                  : 'border:1px solid #cbd5e1;';
                const va = cp.fmt?.cellVAlign === 'bottom' ? 'bottom' : cp.fmt?.cellVAlign === 'top' ? 'top' : 'middle';
                return `<td${cs}${rs} style="${bCss}padding:6px;background:${esc(bg)};vertical-align:${va}">${runsHtml}</td>`;
              }).join('');
            return `<tr>${tds}</tr>`;
          }).join('');
          out.push(`<table style="border-collapse:collapse;width:100%;margin:8px 0">${colgroup}<tbody>${trs}</tbody></table>`);
        } else {
          const runsHtml = renderRuns(p.runs, 240);
          const f = p.fmt || {};
          const pb = f.pageBreak ? 'page-break-before:always;' : '';
          const rawAlign = String(f.align || '').toLowerCase();
          const safeAlign = ['left', 'center', 'right', 'justify'].includes(rawAlign) ? rawAlign : '';
          const align = safeAlign ? `text-align:${safeAlign};` : '';
          const mt = Number.isFinite(Number(f.spaceBefore)) ? Math.max(0, Number(f.spaceBefore)) : 0;
          const mb = Number.isFinite(Number(f.spaceAfter)) ? Math.max(0, Number(f.spaceAfter)) : 6;
          const ml = f.leftIndent ? `margin-left:${Math.max(0, Math.round(f.leftIndent))}px;` : '';
          const mr = f.rightIndent ? `margin-right:${Math.max(0, Math.round(f.rightIndent))}px;` : '';
          const ti = f.firstLineIndent ? `text-indent:${Math.round(f.firstLineIndent)}px;` : '';
          const lh = f.lineSpacingRule === 'exact' && f.lineSpacingPx
            ? `line-height:${Math.max(10, Math.round(f.lineSpacingPx))}px;`
            : f.lineSpacing
            ? `line-height:${f.lineSpacing};`
            : '';
          out.push(`<p style="margin:${mt}px 0 ${mb}px 0;${ml}${mr}${ti}${lh}${pb}${align}">${runsHtml || '&nbsp;'}</p>`);
          i++;
        }
      }
      return out;
    };

    const defaultHdr = firstSec?.headers?.find((h: any) => h.type === 'default' && h.paras?.length);
    const defaultFtr = firstSec?.footers?.find((f: any) => f.type === 'default' && f.paras?.length);
    const hdrHtml = defaultHdr ? `<header style="border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-bottom:12px;color:#475569;font-size:10pt">${renderBlocks(defaultHdr.paras).join('\n')}</header>` : '';
    const ftrHtml = defaultFtr ? `<footer style="border-top:1px solid #e2e8f0;padding-top:6px;margin-top:12px;color:#475569;font-size:10pt">${renderBlocks(defaultFtr.paras).join('\n')}</footer>` : '';
    const blocks = renderBlocks(doc.paras || []);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${pageCss} body{font-family:'Times New Roman',Arial,sans-serif;line-height:1.4;color:#0f172a;padding:24px}</style></head><body>${hdrHtml}${blocks.join('\n')}${ftrHtml}</body></html>`;
  }

  public static exportToMarkdown(doc: DocModel): string {
    return (doc.paras || []).map(p => {
      const text = (p.runs || []).map(r => {
        let t = r.text || '';
        if (!t) return '';
        if (r.fmt?.bold) t = `**${t}**`;
        if (r.fmt?.italic) t = `*${t}*`;
        if (r.fmt?.strike) t = `~~${t}~~`;
        return t;
      }).join('');
      const st = (p.fmt?.styleId || '').toLowerCase();
      if (st.includes('heading1') || st === 'h1') return `# ${text}`;
      if (st.includes('heading2') || st === 'h2') return `## ${text}`;
      if (st.includes('heading3') || st === 'h3') return `### ${text}`;
      if (p.fmt?.listType === 'bullet') return `- ${text}`;
      if (p.fmt?.listType === 'number' || p.fmt?.listType === 'multilevel') return `1. ${text}`;
      return text;
    }).join('\n\n');
  }
}
