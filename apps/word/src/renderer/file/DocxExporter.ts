import JSZip from 'jszip';
import type { DocModel, DocPara, DocRun } from '../document/DocumentTypes';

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
  const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
  if (!m) return null;
  const rawExt = m[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt.includes('png') ? 'png' : 'png';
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
  if (f.underline) rPrParts.push('<w:u w:val="single"/>');
  if (f.strike) rPrParts.push('<w:strike/>');
  const col = hexColor(f.color);
  if (col) rPrParts.push(`<w:color w:val="${col}"/>`);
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

function serializeParaXml(para: DocPara, mediaList: MediaItem[], nextRidFn: () => string, imgIdxFn: () => number, extraPrefix = ''): string {
  const f = para.fmt || {};
  const pPr: string[] = [];
  if (f.pageBreak) pPr.push('<w:pageBreakBefore/>');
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
  if (f.spaceBefore !== undefined || f.spaceAfter !== undefined || f.lineSpacing) {
    const sb = f.spaceBefore ? ` w:before="${pxToTwip(f.spaceBefore)}"` : '';
    const sa = f.spaceAfter ? ` w:after="${pxToTwip(f.spaceAfter)}"` : '';
    const ls = f.lineSpacing ? ` w:line="${Math.round(f.lineSpacing * 240)}" w:lineRule="auto"` : '';
    pPr.push(`<w:spacing${sb}${sa}${ls}/>`);
  }
  if (f.leftIndent || f.rightIndent || f.firstLineIndent) {
    const li = f.leftIndent ? ` w:left="${pxToTwip(f.leftIndent)}"` : '';
    const ri = f.rightIndent ? ` w:right="${pxToTwip(f.rightIndent)}"` : '';
    const fl = f.firstLineIndent ? ` w:firstLine="${pxToTwip(f.firstLineIndent)}"` : '';
    pPr.push(`<w:ind${li}${ri}${fl}/>`);
  }
  const pPrXml = pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : '';

  const listPrefix = extraPrefix || (f.listType === 'bullet' ? '• ' : '');
  const prefixRun = listPrefix ? `<w:r><w:t xml:space="preserve">${esc(listPrefix)}</w:t></w:r>` : '';
  const runsXml = (para.runs || []).map(r => serializeRunXml(r, mediaList, nextRidFn, imgIdxFn)).join('');
  return `<w:p>${pPrXml}${prefixRun}${runsXml}</w:p>`;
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
    const tcsXml = cells.filter(cp => !cp[0].fmt?.isCovered).map(cellParas => {
      const cf = cellParas[0].fmt || {};
      const tcPr: string[] = [];
      const colSpan = cf.tableColSpan || 1;
      const cIdx = cf.tableColIdx || 0;
      const cellW = colWidths.slice(cIdx, cIdx + colSpan).reduce((a, b) => a + b, 0) || 120;
      tcPr.push(`<w:tcW w:w="${pxToTwip(cellW)}" w:type="dxa"/>`);
      if (colSpan > 1) tcPr.push(`<w:gridSpan w:val="${colSpan}"/>`);
      if ((cf.tableRowSpan || 1) > 1) tcPr.push('<w:vMerge w:val="restart"/>');
      const bg = hexColor(cf.shading || cf.tableBg);
      if (bg) tcPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>`);
      const borders = cf.borders || cf.tableBorders;
      if (borders) {
        const bTags = (['top', 'left', 'bottom', 'right'] as const).map(side => {
          const b = borders[side];
          if (!b) return '';
          const bCol = hexColor(b.color) || 'CBD5E1';
          const val = b.style === 'dashed' ? 'dashed' : 'single';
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
    const hPx = cells[0]?.[0]?.fmt?.minRowHeight;
    const trPr = hPx ? `<w:trPr><w:trHeight w:val="${pxToTwip(hPx)}"/></w:trPr>` : '';
    return `<w:tr>${trPr}${tcsXml}</w:tr>`;
  }).join('');

  const tblPr = `<w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders></w:tblPr>`;
  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl>`;
}

function serializeBlocks(paras: DocPara[], mediaList: MediaItem[], nextRidFn: () => string, imgIdxFn: () => number): string {
  const out: string[] = [];
  let i = 0;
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
      out.push(serializeParaXml(p, mediaList, nextRidFn, imgIdxFn));
      i++;
    }
  }
  return out.join('');
}

export class DocxExporter {
  public static async exportToUint8Array(doc: DocModel): Promise<Uint8Array> {
    const zip = new JSZip();
    const mediaList: MediaItem[] = [];
    let ridCounter = 1;
    let imgCounter = 1;
    const nextRid = () => `rId${ridCounter++}`;
    const nextImgIdx = () => imgCounter++;

    const bodyXml = serializeBlocks(doc.paras || [], mediaList, nextRid, nextImgIdx);

    const sec = doc.sections?.[0];
    const ps = sec?.pageSetup || { width: 794, height: 1123, marginTop: 96, marginBottom: 96, marginLeft: 96, marginRight: 96 };
    const isLandscape = ps.width > ps.height;

    const hfRefs: string[] = [];
    const hfOverrides: string[] = [];
    const hfRels: string[] = [];

    const firstHeader = sec?.headers?.find(h => h.type === 'default' && h.paras?.length) || sec?.headers?.[0];
    if (firstHeader && firstHeader.paras?.length) {
      const hXml = serializeBlocks(firstHeader.paras, mediaList, nextRid, nextImgIdx);
      zip.file('word/header1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${hXml}</w:hdr>`);
      const rId = nextRid();
      hfRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`);
      hfRefs.push(`<w:headerReference w:type="default" r:id="${rId}"/>`);
      hfOverrides.push('<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>');
    }

    const firstFooter = sec?.footers?.find(f => f.type === 'default' && f.paras?.length) || sec?.footers?.[0];
    if (firstFooter && firstFooter.paras?.length) {
      const fXml = serializeBlocks(firstFooter.paras, mediaList, nextRid, nextImgIdx);
      zip.file('word/footer1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${fXml}</w:ftr>`);
      const rId = nextRid();
      hfRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`);
      hfRefs.push(`<w:footerReference w:type="default" r:id="${rId}"/>`);
      hfOverrides.push('<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>');
    }

    const sectPrXml = `<w:sectPr>${hfRefs.join('')}<w:pgSz w:w="${pxToTwip(ps.width)}" w:h="${pxToTwip(ps.height)}"${isLandscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${pxToTwip(ps.marginTop)}" w:right="${pxToTwip(ps.marginRight)}" w:bottom="${pxToTwip(ps.marginBottom)}" w:left="${pxToTwip(ps.marginLeft)}" w:header="${pxToTwip(ps.headerDist ?? 36)}" w:footer="${pxToTwip(ps.footerDist ?? 36)}" w:gutter="0"/></w:sectPr>`;

    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${bodyXml}${sectPrXml}</w:body>
</w:document>`;
    zip.file('word/document.xml', docXml);

    for (const m of mediaList) {
      zip.file(`word/media/${m.fileName}`, m.bytes);
    }

    const mediaRels = mediaList.map(m =>
      `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
    ).join('');

    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${hfRels.join('')}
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
    const ps = doc.sections?.[0]?.pageSetup;
    const isLandscape = ps && ps.width > ps.height;
    const pageCss = ps
      ? `@page { size: ${isLandscape ? 'landscape' : 'portrait'}; margin: ${Math.round(ps.marginTop * 0.75)}pt ${Math.round(ps.marginRight * 0.75)}pt ${Math.round(ps.marginBottom * 0.75)}pt ${Math.round(ps.marginLeft * 0.75)}pt; }`
      : '';
    const blocks: string[] = [];
    const paras = doc.paras || [];
    let i = 0;
    while (i < paras.length) {
      const p = paras[i];
      if (p.fmt?.tableId) {
        const tId = p.fmt.tableId;
        const rows = new Map<number, DocPara[]>();
        while (i < paras.length && paras[i].fmt?.tableId === tId) {
          const rIdx = paras[i].fmt?.tableRowIdx ?? 0;
          if (!rows.has(rIdx)) rows.set(rIdx, []);
          rows.get(rIdx)!.push(paras[i]);
          i++;
        }
        const trs = Array.from(rows.keys()).sort((a, b) => a - b).map(rIdx => {
          const tds = rows.get(rIdx)!
            .filter(cp => !cp.fmt?.isCovered)
            .map(cp => {
              const txt = (cp.runs || []).map(r => esc(r.text || '')).join('') || '&nbsp;';
              const bg = cp.fmt?.shading || cp.fmt?.tableBg || 'transparent';
              return `<td style="border:1px solid #cbd5e1;padding:6px;background:${bg}">${txt}</td>`;
            }).join('');
          return `<tr>${tds}</tr>`;
        }).join('');
        blocks.push(`<table style="border-collapse:collapse;width:100%;margin:8px 0">${trs}</table>`);
      } else {
        const runsHtml = (p.runs || []).map(r => {
          if (r.fmt?.inlineImage) return `<img src="${r.fmt.inlineImage}" style="max-width:100%;width:${r.fmt.imageWidth || 240}px" />`;
          const f = r.fmt || {};
          const st = [
            f.bold ? 'font-weight:bold' : '',
            f.italic ? 'font-style:italic' : '',
            f.underline ? 'text-decoration:underline' : '',
            f.color ? `color:${f.color}` : '',
            f.fontSize ? `font-size:${f.fontSize}pt` : '',
            f.fontFamily ? `font-family:${f.fontFamily}` : '',
          ].filter(Boolean).join(';');
          return `<span style="${st}">${esc(r.text || '')}</span>`;
        }).join('');
        const pb = p.fmt?.pageBreak ? 'page-break-before:always;' : '';
        const align = p.fmt?.align ? `text-align:${p.fmt.align};` : '';
        blocks.push(`<p style="margin:0 0 6px 0;${pb}${align}">${runsHtml || '&nbsp;'}</p>`);
        i++;
      }
    }
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${pageCss} body{font-family:'Times New Roman',Arial,sans-serif;line-height:1.4;color:#0f172a;padding:24px}</style></head><body>${blocks.join('\n')}</body></html>`;
  }

  public static exportToMarkdown(doc: DocModel): string {
    return (doc.paras || [])
      .map(p => (p.runs || []).map(r => r.text || '').join(''))
      .join('\n\n');
  }
}
