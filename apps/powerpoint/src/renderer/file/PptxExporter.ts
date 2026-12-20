import JSZip from 'jszip';
import type { Presentation, Shape, Slide } from '@officex/presentation-core';

function esc(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hex6(color?: string): string | null {
  if (!color || color === 'transparent' || color === 'none') return null;
  const c = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(c)) return c.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(c)) return c.split('').map(x => x + x).join('').toUpperCase();
  return null;
}

const pxToEmu = (px: number) => Math.max(0, Math.round((px || 0) * 9525));

function decodeImage(dataUrl?: string): { bytes: Uint8Array; ext: string } | null {
  if (!dataUrl) return null;
  const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
  if (!m) return null;
  const ext = m[1].toLowerCase().includes('jpeg') || m[1].toLowerCase().includes('jpg') ? 'jpg' : 'png';
  const b64 = m[2];
  if (typeof Buffer !== 'undefined') return { bytes: new Uint8Array(Buffer.from(b64, 'base64')), ext };
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, ext };
}

function mapGeom(type: string): string {
  switch (type) {
    case 'circle':
    case 'ellipse': return 'ellipse';
    case 'roundRect':
    case 'rounded-rect': return 'roundRect';
    case 'triangle': return 'triangle';
    case 'diamond': return 'diamond';
    case 'star':
    case 'star5': return 'star5';
    case 'star6': return 'star6';
    case 'arrow':
    case 'arrow-right': return 'rightArrow';
    case 'arrow-left': return 'leftArrow';
    case 'arrow-up': return 'upArrow';
    case 'arrow-down': return 'downArrow';
    case 'pentagon': return 'pentagon';
    case 'hexagon': return 'hexagon';
    case 'octagon': return 'octagon';
    case 'heart': return 'heart';
    case 'plus': return 'plus';
    case 'cloud': return 'cloud';
    case 'callout': return 'wedgeRectCallout';
    case 'line': return 'line';
    default: return 'rect';
  }
}

function serializeTextBody(shape: Shape): string {
  const fmt = shape.format || {};
  const runs = Array.isArray(fmt.textRuns) && fmt.textRuns.length > 0 ? fmt.textRuns : null;
  const anchor = fmt.verticalAlign === 'top' ? 't' : fmt.verticalAlign === 'bottom' ? 'b' : 'ctr';
  const bodyPr = `<a:bodyPr wrap="square" anchor="${anchor}" lIns="72000" tIns="45000" rIns="72000" bIns="45000"/>`;

  const makeRPr = (r: any) => {
    const sz = Math.round((r.fontSize || fmt.fontSize || 18) * 100);
    const b = (r.bold ?? fmt.bold) ? ' b="1"' : '';
    const i = (r.italic ?? fmt.italic) ? ' i="1"' : '';
    const u = (r.underline ?? fmt.underline) ? ' u="sng"' : '';
    const st = (r.strikethrough ?? fmt.strikethrough) ? ' strike="sngStrike"' : '';
    const col = hex6(r.color || fmt.color) || '0F172A';
    const hlHex = hex6(r.highlightColor || fmt.highlightColor);
    const hlXml = hlHex ? `<a:highlight><a:srgbClr val="${hlHex}"/></a:highlight>` : '';
    const font = esc((r.fontFamily || fmt.fontFamily || 'Inter').split(',')[0].replace(/['"]/g, '').trim());
    return `<a:rPr lang="en-US" sz="${sz}"${b}${i}${u}${st}><a:solidFill><a:srgbClr val="${col}"/></a:solidFill>${hlXml}<a:latin typeface="${font}"/></a:rPr>`;
  };

  const makePPr = (algn: string, bulletPrefix?: string, firstLine?: string) => {
    const listXml = bulletPrefix
      ? (/\d+/.test(bulletPrefix) ? '<a:buAutoNum type="arabicPeriod"/>' : `<a:buChar char="${esc(bulletPrefix.trim()[0] || '•')}"/>`)
      : fmt.bullet && firstLine && /^[•○■➢✔\-\*]\s/.test(firstLine)
      ? `<a:buChar char="${esc(firstLine[0])}"/>`
      : fmt.numbering && firstLine && /^\d+[\.\)]\s/.test(firstLine)
      ? '<a:buAutoNum type="arabicPeriod"/>'
      : '';
    const spcPct = fmt.lineHeight ? `<a:lnSpc><a:spcPct val="${Math.round(fmt.lineHeight * 100000)}"/></a:lnSpc>` : '';
    return `<a:pPr algn="${algn}">${spcPct}${listXml}</a:pPr>`;
  };

  if (runs) {
    const paras: typeof runs[] = [];
    let cur: typeof runs = [];
    runs.forEach((r, idx) => {
      if (r.isParagraphStart && idx > 0) {
        paras.push(cur);
        cur = [];
      }
      cur.push(r);
    });
    if (cur.length > 0) paras.push(cur);

    const pXml = paras.map(pRuns => {
      const algn = pRuns[0]?.align === 'center' ? 'ctr' : pRuns[0]?.align === 'right' ? 'r' : pRuns[0]?.align === 'justify' ? 'just' : (fmt.textAlign === 'center' ? 'ctr' : fmt.textAlign === 'right' ? 'r' : fmt.textAlign === 'justify' ? 'just' : 'l');
      const bp = pRuns[0]?.bulletPrefix;
      const rXml = pRuns.map(r => `<a:r>${makeRPr(r)}<a:t>${esc(r.text || '')}</a:t></a:r>`).join('');
      return `<a:p>${makePPr(algn, bp)}${rXml}</a:p>`;
    }).join('');
    return `<p:txBody>${bodyPr}<a:lstStyle/>${pXml || '<a:p/>'}</p:txBody>`;
  }

  const lines = String(shape.content || '').split('\n');
  const algn = fmt.textAlign === 'center' ? 'ctr' : fmt.textAlign === 'right' ? 'r' : fmt.textAlign === 'justify' ? 'just' : 'l';
  const pXml = lines.map(line =>
    `<a:p>${makePPr(algn, undefined, line)}<a:r>${makeRPr({})}<a:t>${esc(line.replace(/^[•○■➢✔\-\*]\s+/, '').replace(/^\d+[\.\)]\s+/, ''))}</a:t></a:r></a:p>`
  ).join('');
  return `<p:txBody>${bodyPr}<a:lstStyle/>${pXml}</p:txBody>`;
}

export class PptxExporter {
  public static async exportToUint8Array(pres: Presentation): Promise<Uint8Array> {
    const zip = new JSZip();
    const slides = pres.slides && pres.slides.length > 0 ? pres.slides : [];
    const slideW = pres.slideWidth || 960;
    const slideH = pres.slideHeight || 540;
    let imgCounter = 1;
    const mediaFiles: { path: string; bytes: Uint8Array }[] = [];

    for (let sIdx = 0; sIdx < slides.length; sIdx++) {
      const slide = slides[sIdx];
      const slideRels: string[] = [
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>',
      ];
      let relCounter = 2;
      let spId = 2;
      const shapesXml: string[] = [];

      const orderedShapes = [...slide.shapes].sort((a, b) => (a.format?.zIndex || 0) - (b.format?.zIndex || 0));
      for (const shape of orderedShapes) {
        const id = spId++;
        const x = pxToEmu(shape.x);
        const y = pxToEmu(shape.y);
        const cx = Math.max(9525, pxToEmu(shape.width));
        const cy = Math.max(9525, pxToEmu(shape.height));
        const fmt = shape.format || {};
        const rotAttr = fmt.rotation ? ` rot="${Math.round(fmt.rotation * 60000)}"` : '';
        const flipHAttr = fmt.flipH ? ' flipH="1"' : '';
        const flipVAttr = fmt.flipV ? ' flipV="1"' : '';
        const xfrm = `<a:xfrm${rotAttr}${flipHAttr}${flipVAttr}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`;

        if (shape.type === 'image' && shape.imageUrl) {
          const decoded = decodeImage(shape.imageUrl);
          if (decoded) {
            const rId = `rId${relCounter++}`;
            const fileName = `image${imgCounter++}.${decoded.ext}`;
            mediaFiles.push({ path: `ppt/media/${fileName}`, bytes: decoded.bytes });
            slideRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${fileName}"/>`);
            shapesXml.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Image ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
            continue;
          }
        }

        if (shape.type === 'table' && shape.tableData) {
          const rows: any[][] = Array.isArray(shape.tableData)
            ? shape.tableData
            : ((shape.tableData as any).rows || []);
          const legacyCellStyles = (shape.tableData as any).cellStyles || {};
          const richStyles = fmt.tableCellStyles;
          const colWidthsPct = fmt.tableColWidths;
          const numCols = Math.max(1, rows[0]?.length || 1);
          const colW = Math.round(cx / numCols);
          const rowH = Math.round(cy / Math.max(1, rows.length));
          const gridCols = Array.from({ length: numCols }).map((_, ci) => {
            const w = Array.isArray(colWidthsPct) && colWidthsPct[ci] ? Math.round((cx * colWidthsPct[ci]) / 100) : colW;
            return `<a:gridCol w="${w}"/>`;
          }).join('');
          const trs = rows.map((row: any[], rIdx: number) => {
            const tcs = row.map((cell: any, cIdx: number) => {
              const txt = typeof cell === 'object' ? String(cell?.text ?? '') : String(cell ?? '');
              const rSt = richStyles?.[rIdx]?.[cIdx];
              const lSt = legacyCellStyles[`${rIdx},${cIdx}`];
              const fill = hex6(rSt?.fill || lSt?.fillColor || fmt.fillColor);
              const colorHex = hex6(rSt?.color || lSt?.color || fmt.color) || '0F172A';
              const sz = Math.round((rSt?.fontSize || 12) * 100);
              const b = rSt?.bold ? ' b="1"' : '';
              const it = rSt?.italic ? ' i="1"' : '';
              const algn = rSt?.align === 'center' ? 'ctr' : rSt?.align === 'right' ? 'r' : 'l';
              const fillXml = fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '';
              const gridSpan = rSt?.colSpan && rSt.colSpan > 1 ? ` gridSpan="${rSt.colSpan}"` : '';
              const rowSpan = rSt?.rowSpan && rSt.rowSpan > 1 ? ` rowSpan="${rSt.rowSpan}"` : '';
              let covered = '';
              if (rSt?.covered) {
                let isVerticallyCovered = false;
                for (let up = rIdx - 1; up >= 0; up--) {
                  const above = richStyles?.[up]?.[cIdx];
                  if (above && !above.covered) {
                    isVerticallyCovered = Boolean(above.rowSpan && above.rowSpan > (rIdx - up));
                    break;
                  }
                }
                covered = isVerticallyCovered ? ' vMerge="1"' : ' hMerge="1"';
              }
              return `<a:tc${gridSpan}${rowSpan}${covered}><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${algn}"/><a:r><a:rPr lang="en-US" sz="${sz}"${b}${it}><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill></a:rPr><a:t>${esc(txt)}</a:t></a:r></a:p></a:txBody><a:tcPr>${fillXml}</a:tcPr></a:tc>`;
            }).join('');
            return `<a:tr h="${rowH}">${tcs}</a:tr>`;
          }).join('');
          shapesXml.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>${gridCols}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
          continue;
        }

        const fillHex = hex6(fmt.fillColor);
        let fillXml = fillHex ? `<a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>` : '<a:noFill/>';
        if (!fillHex && fmt.fillGradient) {
          const gradCols = Array.from(fmt.fillGradient.matchAll(/#[0-9a-fA-F]{3,6}/g)).map(m => hex6(m[0])).filter(Boolean);
          if (gradCols.length >= 2) {
            fillXml = `<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="${gradCols[0]}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${gradCols[gradCols.length - 1]}"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="1"/></a:gradFill>`;
          }
        }
        const lnHex = hex6(fmt.borderColor);
        const lnW = fmt.borderWidth ? pxToEmu(fmt.borderWidth) : 12700;
        const lnXml = lnHex ? `<a:ln w="${lnW}"><a:solidFill><a:srgbClr val="${lnHex}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>';
        const geom = mapGeom(shape.type);
        const spPr = `<p:spPr>${xfrm}<a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>${fillXml}${lnXml}</p:spPr>`;
        shapesXml.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr${shape.type === 'text' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr>${spPr}${serializeTextBody(shape)}</p:sp>`);
      }

      const bgHex = hex6(slide.background);
      let bgXml = bgHex ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : '';
      if (!bgHex && slide.background && slide.background.includes('gradient')) {
        const bgCols = Array.from(slide.background.matchAll(/#[0-9a-fA-F]{3,6}/g)).map(m => hex6(m[0])).filter(Boolean);
        if (bgCols.length >= 2) {
          bgXml = `<p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="${bgCols[0]}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${bgCols[bgCols.length - 1]}"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`;
        }
      }

      zip.file(`ppt/slides/slide${sIdx + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>${bgXml}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapesXml.join('')}</p:spTree></p:cSld>
</p:sld>`);

      zip.file(`ppt/slides/_rels/slide${sIdx + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${slideRels.join('')}
</Relationships>`);
    }

    for (const m of mediaFiles) zip.file(m.path, m.bytes);

    // Minimal slideMaster1 + slideLayout1 for strict PowerPoint compatibility
    zip.file('ppt/slideMasters/slideMaster1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`);
    zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`);

    zip.file('ppt/slideLayouts/slideLayout1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`);
    zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`);

    const sldIdLst = slides.map((_, idx) => `<p:sldId id="${256 + idx}" r:id="rId${idx + 2}"/>`).join('');
    zip.file('ppt/presentation.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst}</p:sldIdLst>
  <p:sldSz cx="${pxToEmu(slideW)}" cy="${pxToEmu(slideH)}"/>
</p:presentation>`);

    const presSlideRels = slides.map((_, idx) =>
      `<Relationship Id="rId${idx + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${idx + 1}.xml"/>`
    ).join('');
    zip.file('ppt/_rels/presentation.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${presSlideRels}
</Relationships>`);

    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`);

    const sldOverrides = slides.map((_, idx) =>
      `<Override PartName="/ppt/slides/slide${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    ).join('');
    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${sldOverrides}
</Types>`);

    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  public static async exportToBase64(pres: Presentation): Promise<string> {
    const bytes = await this.exportToUint8Array(pres);
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  public static exportToHtml(pres: Presentation, title = 'Presentation'): string {
    const w = Number(pres.slideWidth) || 960;
    const h = Number(pres.slideHeight) || 540;
    const safeCss = (val: unknown, fallback: string): string => {
      const cleaned = String(val ?? '').replace(/[;"'<>\\]/g, '').trim();
      if (!cleaned || /url\s*\(|expression\s*\(|javascript:/i.test(cleaned)) return fallback;
      return cleaned;
    };
    const safeImgSrc = (url: unknown): string | null => {
      const u = String(url ?? '').trim();
      if (!/^(https?:\/\/|data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,)/i.test(u)) return null;
      return esc(u);
    };
    const slidesHtml = (pres.slides || []).map((slide: Slide) => {
      const shapesHtml = slide.shapes.map(s => {
        const x = Number(s.x) || 0;
        const y = Number(s.y) || 0;
        const sw = Number(s.width) || 0;
        const sh = Number(s.height) || 0;
        if (s.type === 'image' && s.imageUrl) {
          const safeSrc = safeImgSrc(s.imageUrl);
          if (!safeSrc) return '';
          return `<img src="${safeSrc}" style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:${sh}px;object-fit:contain" />`;
        }
        const f = s.format || {};
        const bg = safeCss(f.fillGradient || f.fillColor, 'transparent');
        const borderW = Number(f.borderWidth) || 0;
        const borderColor = safeCss(f.borderColor, 'transparent');
        const color = safeCss(f.color, '#0f172a');
        const fontFamily = safeCss(f.fontFamily, 'Inter');
        const fontSize = Number(f.fontSize) || 18;
        const textAlign = safeCss(f.textAlign, 'left');
        return `<div style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:${sh}px;background:${bg};border:${borderW}px solid ${borderColor};color:${color};font-family:${fontFamily},sans-serif;font-size:${fontSize}px;font-weight:${f.bold ? 'bold' : 'normal'};text-align:${textAlign};white-space:pre-wrap;padding:8px;box-sizing:border-box">${esc(s.content || '')}</div>`;
      }).join('');
      const slideBg = safeCss(slide.background, '#fff');
      return `<div class="slide" style="position:relative;width:${w}px;height:${h}px;background:${slideBg};margin:0 auto 16px;overflow:hidden;page-break-after:always;border:1px solid #e2e8f0">${shapesHtml}</div>`;
    }).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:landscape;margin:0}body{margin:0;padding:12px;background:#fff}</style></head><body>${slidesHtml}</body></html>`;
  }

  public static exportToMarkdown(pres: Presentation): string {
    return (pres.slides || []).map((s, idx) => {
      const lines = s.shapes.map(sh => sh.content).filter(Boolean).join('\n');
      return `# Slide ${idx + 1}\n\n${lines}`;
    }).join('\n\n---\n\n');
  }
}
