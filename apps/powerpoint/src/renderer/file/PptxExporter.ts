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

// Match standard PowerPoint widescreen coordinate space (960px canvas == 12,192,000 EMU == 13.333 in, so 1px == 1pt == 12,700 EMU)
const pxToEmu = (px: number) => Math.max(0, Math.round((px || 0) * 12700));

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

function serializeRunsToParagraphs(
  runs: any[] | null | undefined,
  rawText: string,
  defaults: {
    fontFamily?: string;
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    color?: string;
    highlightColor?: string;
    textAlign?: string;
    lineHeight?: number;
    bullet?: boolean;
    numbering?: boolean;
  }
): string {
  const makeRPr = (r: any) => {
    const sz = Math.round((r.fontSize || defaults.fontSize || 18) * 100);
    const b = (r.bold ?? defaults.bold) ? ' b="1"' : '';
    const i = (r.italic ?? defaults.italic) ? ' i="1"' : '';
    const u = (r.underline ?? defaults.underline) ? ' u="sng"' : '';
    const st = (r.strikethrough ?? defaults.strikethrough) ? ' strike="sngStrike"' : '';
    const col = hex6(r.color || defaults.color) || '0F172A';
    const hlHex = hex6(r.highlightColor || defaults.highlightColor);
    const hlXml = hlHex ? `<a:highlight><a:srgbClr val="${hlHex}"/></a:highlight>` : '';
    const font = esc((r.fontFamily || defaults.fontFamily || 'Inter').split(',')[0].replace(/['"]/g, '').trim());
    return `<a:rPr lang="en-US" sz="${sz}"${b}${i}${u}${st}><a:solidFill><a:srgbClr val="${col}"/></a:solidFill>${hlXml}<a:latin typeface="${font}"/></a:rPr>`;
  };

  const makePPr = (algn: string, bulletPrefix?: string, firstLine?: string, lineHeight?: number, indentLeft?: number) => {
    const listXml = bulletPrefix
      ? (/\d+/.test(bulletPrefix) ? '<a:buAutoNum type="arabicPeriod"/>' : `<a:buChar char="${esc(bulletPrefix.trim()[0] || '•')}"/>`)
      : defaults.bullet && firstLine && /^[•○■➢✔\-\*]\s/.test(firstLine)
      ? `<a:buChar char="${esc(firstLine[0])}"/>`
      : defaults.numbering && firstLine && /^\d+[\.\)]\s/.test(firstLine)
      ? '<a:buAutoNum type="arabicPeriod"/>'
      : '';
    const lh = lineHeight || defaults.lineHeight;
    const spcPct = lh ? `<a:lnSpc><a:spcPct val="${Math.round(lh * 100000)}"/></a:lnSpc>` : '';
    const marL = indentLeft && indentLeft > 0 ? ` marL="${pxToEmu(indentLeft)}"` : '';
    return `<a:pPr algn="${algn}"${marL}>${spcPct}${listXml}</a:pPr>`;
  };

  if (Array.isArray(runs) && runs.length > 0) {
    const paras: any[][] = [];
    let cur: any[] = [];
    runs.forEach((r, idx) => {
      if (r.isParagraphStart && idx > 0) {
        paras.push(cur);
        cur = [];
      }
      cur.push(r);
    });
    if (cur.length > 0) paras.push(cur);

    return paras.map(pRuns => {
      const pAl = pRuns[0]?.align || defaults.textAlign;
      const algn = pAl === 'center' ? 'ctr' : pAl === 'right' ? 'r' : pAl === 'justify' ? 'just' : 'l';
      const bp = pRuns[0]?.bulletPrefix;
      const rXml = pRuns.map(r =>
        r.text === '\n'
          ? `<a:br>${makeRPr(r)}</a:br>`
          : `<a:r>${makeRPr(r)}<a:t>${esc(r.text || '')}</a:t></a:r>`
      ).join('');
      return `<a:p>${makePPr(algn, bp, undefined, pRuns[0]?.lineHeight, pRuns[0]?.indentLeft)}${rXml}</a:p>`;
    }).join('') || '<a:p/>';
  }

  const lines = String(rawText || '').split('\n');
  const algn = defaults.textAlign === 'center' ? 'ctr' : defaults.textAlign === 'right' ? 'r' : defaults.textAlign === 'justify' ? 'just' : 'l';
  return lines.map(line =>
    `<a:p>${makePPr(algn, undefined, line)}<a:r>${makeRPr({})}<a:t>${esc(line.replace(/^[•○■➢✔\-\*]\s+/, '').replace(/^\d+[\.\)]\s+/, ''))}</a:t></a:r></a:p>`
  ).join('');
}

function serializeTextBody(shape: Shape): string {
  const fmt = shape.format || {};
  const anchor = fmt.verticalAlign === 'top' ? 't' : fmt.verticalAlign === 'bottom' ? 'b' : 'ctr';
  const lIns = fmt.padding ? pxToEmu(fmt.padding.left) : 91440;
  const rIns = fmt.padding ? pxToEmu(fmt.padding.right) : 91440;
  const tIns = fmt.padding ? pxToEmu(fmt.padding.top) : 45720;
  const bIns = fmt.padding ? pxToEmu(fmt.padding.bottom) : 45720;
  const bodyPr = `<a:bodyPr wrap="square" anchor="${anchor}" lIns="${lIns}" tIns="${tIns}" rIns="${rIns}" bIns="${bIns}"/>`;

  const pXml = serializeRunsToParagraphs(fmt.textRuns, String(shape.content || ''), {
    fontFamily: fmt.fontFamily,
    fontSize: fmt.fontSize,
    bold: fmt.bold,
    italic: fmt.italic,
    underline: fmt.underline,
    strikethrough: fmt.strikethrough,
    color: fmt.color,
    highlightColor: fmt.highlightColor,
    textAlign: fmt.textAlign,
    lineHeight: fmt.lineHeight,
    bullet: fmt.bullet,
    numbering: fmt.numbering,
  });
  return `<p:txBody>${bodyPr}<a:lstStyle/>${pXml}</p:txBody>`;
}

function serializeBorderLn(tag: 'lnL' | 'lnR' | 'lnT' | 'lnB', cssBorder?: string): string {
  if (!cssBorder) return '';
  const trimmed = cssBorder.trim().toLowerCase();
  if (trimmed === 'none' || trimmed === '0' || trimmed.includes('transparent')) {
    return `<a:${tag}><a:noFill/></a:${tag}>`;
  }
  const widthMatch = cssBorder.match(/(\d+(?:\.\d+)?)px/);
  const wPx = widthMatch ? Math.max(0.5, parseFloat(widthMatch[1])) : 1;
  const colorMatch = cssBorder.match(/#[0-9a-fA-F]{3,6}/);
  const colHex = colorMatch ? hex6(colorMatch[0]) : null;
  if (!colHex) return `<a:${tag}><a:noFill/></a:${tag}>`;
  const dash = trimmed.includes('dotted') ? '<a:prstDash val="dot"/>' : trimmed.includes('dashed') ? '<a:prstDash val="dash"/>' : '';
  return `<a:${tag} w="${pxToEmu(wPx)}"><a:solidFill><a:srgbClr val="${colHex}"/></a:solidFill>${dash}</a:${tag}>`;
}

export class PptxExporter {
  public static async exportToUint8Array(pres: Presentation): Promise<Uint8Array> {
    const zip = new JSZip();
    const slides = pres.slides && pres.slides.length > 0 ? pres.slides : [];
    const slideW = pres.slideWidth || 960;
    const slideH = pres.slideHeight || 540;
    let imgCounter = 1;
    let chartCounter = 1;
    const mediaFiles: { path: string; bytes: Uint8Array }[] = [];
    const chartOverrides: string[] = [];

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
        const cx = Math.max(12700, pxToEmu(shape.width));
        const cy = Math.max(12700, pxToEmu(shape.height));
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
            const crop = fmt.imageCrop;
            const srcRect = crop
              ? `<a:srcRect l="${Math.round(crop.l * 1000)}" t="${Math.round(crop.t * 1000)}" r="${Math.round(crop.r * 1000)}" b="${Math.round(crop.b * 1000)}"/>`
              : '';
            shapesXml.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Image ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rId}"/>${srcRect}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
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
          const rowHeightsPx = fmt.tableRowHeights;
          const numCols = Math.max(1, rows[0]?.length || 1);
          const colW = Math.round(cx / numCols);
          const defaultRowH = Math.round(cy / Math.max(1, rows.length));
          const gridCols = Array.from({ length: numCols }).map((_, ci) => {
            const w = Array.isArray(colWidthsPct) && colWidthsPct[ci] ? Math.round((cx * colWidthsPct[ci]) / 100) : colW;
            return `<a:gridCol w="${w}"/>`;
          }).join('');
          const trs = rows.map((row: any[], rIdx: number) => {
            const rH = Array.isArray(rowHeightsPx) && rowHeightsPx[rIdx] > 0 ? pxToEmu(rowHeightsPx[rIdx]) : defaultRowH;
            const tcs = row.map((cell: any, cIdx: number) => {
              const txt = typeof cell === 'object' ? String(cell?.text ?? '') : String(cell ?? '');
              const rSt = richStyles?.[rIdx]?.[cIdx];
              const lSt = legacyCellStyles[`${rIdx},${cIdx}`];
              const fill = hex6(rSt?.fill || lSt?.fillColor || fmt.fillColor);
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
              const pXml = serializeRunsToParagraphs(rSt?.textRuns, txt, {
                fontFamily: rSt?.fontFamily || fmt.fontFamily,
                fontSize: rSt?.fontSize || 12,
                bold: rSt?.bold,
                italic: rSt?.italic,
                color: rSt?.color || lSt?.color || fmt.color,
                textAlign: rSt?.align || 'left',
                lineHeight: rSt?.lineHeight || 1.2,
              });
              const marAttrs = rSt?.padding
                ? ` marL="${pxToEmu(rSt.padding.left)}" marR="${pxToEmu(rSt.padding.right)}" marT="${pxToEmu(rSt.padding.top)}" marB="${pxToEmu(rSt.padding.bottom)}"`
                : '';
              const anchorAttr = rSt?.vAlign === 'top' ? ' anchor="t"' : rSt?.vAlign === 'bottom' ? ' anchor="b"' : rSt?.vAlign === 'middle' ? ' anchor="ctr"' : '';
              const bordersXml = [
                serializeBorderLn('lnL', rSt?.borderLeft),
                serializeBorderLn('lnR', rSt?.borderRight),
                serializeBorderLn('lnT', rSt?.borderTop),
                serializeBorderLn('lnB', rSt?.borderBottom),
              ].join('');
              return `<a:tc${gridSpan}${rowSpan}${covered}><a:txBody><a:bodyPr/><a:lstStyle/>${pXml}</a:txBody><a:tcPr${marAttrs}${anchorAttr}>${bordersXml}${fillXml}</a:tcPr></a:tc>`;
            }).join('');
            return `<a:tr h="${rH}">${tcs}</a:tr>`;
          }).join('');
          shapesXml.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>${gridCols}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
          continue;
        }

        if (String(shape.type).startsWith('chart-') && shape.chartData) {
          const cd = shape.chartData;
          const allSeries: Array<{ name: string; values: number[]; color?: string }> =
            Array.isArray(cd.series) ? cd.series.filter((sr: any) => Array.isArray(sr?.values) && sr.values.length > 0) : [];
          if (allSeries.length > 0) {
            const cIdx = chartCounter++;
            const chartFile = `ppt/charts/chart${cIdx}.xml`;
            const rId = `rId${relCounter++}`;
            slideRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${cIdx}.xml"/>`);
            chartOverrides.push(`<Override PartName="/${chartFile}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
            const cats: string[] = Array.isArray(cd.categories) ? cd.categories : [];
            const palette = ['0284C7', 'F97316', '10B981', '8B5CF6', 'EAB308', 'EC4899'];
            const serXml = allSeries.map((sr, si) => {
              const vals = sr.values.map(v => Number(v) || 0);
              const catPts = vals.map((_, vi) => `<c:pt idx="${vi}"><c:v>${esc(cats[vi] || `#${vi + 1}`)}</c:v></c:pt>`).join('');
              const valPts = vals.map((v, vi) => `<c:pt idx="${vi}"><c:v>${v}</c:v></c:pt>`).join('');
              const clr = hex6(sr.color) || palette[si % palette.length];
              const spPrXml = shape.type === 'chart-line'
                ? `<c:spPr><a:ln w="25400"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill></a:ln></c:spPr>`
                : `<c:spPr><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>`;
              return `<c:ser><c:idx val="${si}"/><c:order val="${si}"/><c:tx><c:v>${esc(sr.name || `Series ${si + 1}`)}</c:v></c:tx>${spPrXml}<c:cat><c:strLit><c:ptCount val="${vals.length}"/>${catPts}</c:strLit></c:cat><c:val><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${valPts}</c:numLit></c:val></c:ser>`;
            }).join('');
            const axesXml = `<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="2"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:tickLblPos val="nextTo"/><c:crossAx val="1"/><c:crosses val="autoZero"/></c:valAx>`;
            const plotXml = shape.type === 'chart-pie'
              ? `<c:pieChart><c:varyColors val="1"/>${serXml}</c:pieChart>`
              : shape.type === 'chart-line'
              ? `<c:lineChart><c:grouping val="standard"/>${serXml}<c:axId val="1"/><c:axId val="2"/></c:lineChart>${axesXml}`
              : `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>${serXml}<c:axId val="1"/><c:axId val="2"/></c:barChart>${axesXml}`;
            const titleXml = cd.title
              ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200" b="1"/><a:t>${esc(String(cd.title))}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`
              : '';
            zip.file(chartFile, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart>${titleXml}<c:autoTitleDeleted val="${cd.title ? '0' : '1'}"/><c:plotArea><c:layout/>${plotXml}</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend></c:chart></c:chartSpace>`);
            shapesXml.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Chart ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rId}"/></a:graphicData></a:graphic></p:graphicFrame>`);
            continue;
          }
        }

        if (String(shape.type).startsWith('smartart-') && Array.isArray(shape.chartData?.nodes) && shape.chartData.nodes.length > 0) {
          const nodes: string[] = shape.chartData.nodes;
          const colors = ['F97316', '3B82F6', '10B981', '8B5CF6', 'F59E0B', 'EC4899'];
          const count = Math.max(1, nodes.length);
          const gapEmu = pxToEmu(8);
          const nodeCx = Math.max(12700, Math.round((cx - gapEmu * (count - 1)) / count));
          const nodeCy = Math.max(12700, Math.round(cy * 0.6));
          const nodeY = Math.round(y + (cy - nodeCy) / 2);
          nodes.forEach((label, ni) => {
            const nid = ni === 0 ? id : spId++;
            const nx = Math.round(x + ni * (nodeCx + gapEmu));
            const clr = colors[ni % colors.length];
            shapesXml.push(`<p:sp><p:nvSpPr><p:cNvPr id="${nid}" name="SmartArt Node ${nid}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${nx}" y="${nodeY}"/><a:ext cx="${nodeCx}" cy="${nodeCy}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="ctr" lIns="45720" rIns="45720" tIns="22860" bIns="22860"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="1200" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>${esc(String(label))}</a:t></a:r></a:p></p:txBody></p:sp>`);
          });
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
  ${chartOverrides.join('')}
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
    const renderRunsHtml = (runs: any[] | undefined, fallbackText: string, fFont: string, fSize: number, fColor: string) => {
      if (Array.isArray(runs) && runs.length > 0) {
        return runs.map((r, ri) => {
          const br = r.isParagraphStart && ri > 0 ? '<br/>' : '';
          const dec = r.underline ? 'underline' : r.strikethrough ? 'line-through' : 'none';
          return `${br}<span style="font-family:${safeCss(r.fontFamily || fFont, 'Inter')},sans-serif;font-size:${Number(r.fontSize || fSize)}px;font-weight:${r.bold ? 'bold' : 'normal'};font-style:${r.italic ? 'italic' : 'normal'};text-decoration:${dec};color:${safeCss(r.color || fColor, '#0f172a')};">${esc((r.bulletPrefix || '') + (r.text || ''))}</span>`;
        }).join('');
      }
      return esc(fallbackText);
    };

    const slidesHtml = (pres.slides || []).map((slide: Slide) => {
      const ordered = [...slide.shapes].sort((a, b) => (a.format?.zIndex || 0) - (b.format?.zIndex || 0));
      const shapesHtml = ordered.map(s => {
        const x = Number(s.x) || 0;
        const y = Number(s.y) || 0;
        const sw = Number(s.width) || 0;
        const sh = Number(s.height) || 0;
        const f = s.format || {};
        const rot = Number.isFinite(Number(f.rotation)) && f.rotation ? `transform:rotate(${Number(f.rotation)}deg);` : '';

        if (s.type === 'image' && s.imageUrl) {
          const safeSrc = safeImgSrc(s.imageUrl);
          if (!safeSrc) return '';
          const crop = f.imageCrop
            ? `clip-path:inset(${f.imageCrop.t}% ${f.imageCrop.r}% ${f.imageCrop.b}% ${f.imageCrop.l}%);`
            : '';
          return `<img src="${safeSrc}" style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:${sh}px;object-fit:fill;${crop}${rot}" />`;
        }

        if (s.type === 'table' && Array.isArray(s.tableData)) {
          const importedStyles = f.tableCellStyles;
          const colWidths = f.tableColWidths;
          const rowHeights = f.tableRowHeights;
          const colgroupHtml = Array.isArray(colWidths) && colWidths.length > 0
            ? `<colgroup>${colWidths.map(cw => `<col style="width:${Number(cw) || 0}%;"/>`).join('')}</colgroup>`
            : '';
          const rowsHtml = s.tableData.map((row, ri) => {
            const rh = Array.isArray(rowHeights) && rowHeights[ri] > 0 ? `height:${Number(rowHeights[ri])}px;` : '';
            const cellsHtml = (Array.isArray(row) ? row : []).map((c, ci) => {
              const cs = importedStyles?.[ri]?.[ci];
              if (cs?.covered) return '';
              const txt = typeof c === 'object' ? String((c as any)?.text ?? '') : String(c ?? '');
              const inner = renderRunsHtml(cs?.textRuns, txt, cs?.fontFamily || f.fontFamily || 'Inter', cs?.fontSize || 12, cs?.color || '#0f172a');
              const pad = cs?.padding
                ? `padding:${cs.padding.top}px ${cs.padding.right}px ${cs.padding.bottom}px ${cs.padding.left}px;`
                : 'padding:6px;';
              const spanAttrs = `${cs?.colSpan && cs.colSpan > 1 ? ` colspan="${Number(cs.colSpan)}"` : ''}${cs?.rowSpan && cs.rowSpan > 1 ? ` rowspan="${Number(cs.rowSpan)}"` : ''}`;
              return `<td${spanAttrs} style="border-top:${safeCss(cs?.borderTop, '1px solid #cbd5e1')};border-bottom:${safeCss(cs?.borderBottom, '1px solid #cbd5e1')};border-left:${safeCss(cs?.borderLeft, '1px solid #cbd5e1')};border-right:${safeCss(cs?.borderRight, '1px solid #cbd5e1')};background:${safeCss(cs?.fill, 'transparent')};color:${safeCss(cs?.color, '#0f172a')};font-weight:${cs?.bold ? 'bold' : 'normal'};font-style:${cs?.italic ? 'italic' : 'normal'};font-size:${Number(cs?.fontSize || 12)}px;font-family:${safeCss(cs?.fontFamily || f.fontFamily, 'Inter')},sans-serif;text-align:${safeCss(cs?.align, 'left')};vertical-align:${safeCss(cs?.vAlign, 'middle')};line-height:${Number(cs?.lineHeight) || 1.2};white-space:pre-wrap;word-break:break-word;${pad}box-sizing:border-box;">${inner}</td>`;
            }).join('');
            return `<tr style="${rh}">${cellsHtml}</tr>`;
          }).join('');
          return `<table style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:auto;border-collapse:collapse;table-layout:fixed;background:${safeCss(f.fillColor, 'transparent')};${rot}">${colgroupHtml}<tbody>${rowsHtml}</tbody></table>`;
        }

        if (s.type.startsWith('chart-') && s.chartData) {
          const cd = s.chartData;
          const summary = Array.isArray(cd.series)
            ? cd.series.map((ser: any) => `${esc(ser.name)}: ${(ser.values || []).join(', ')}`).join('<br/>')
            : '';
          return `<div style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:${sh}px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:10px;box-sizing:border-box;font-family:Inter,sans-serif;font-size:12px;color:#0f172a;${rot}"><div style="font-weight:bold;margin-bottom:6px;">${esc(cd.title || 'Biểu đồ')}</div><div>${summary}</div></div>`;
        }

        if (s.type.startsWith('smartart-') && Array.isArray(s.chartData?.nodes)) {
          const items = s.chartData.nodes.map((n: string) => `<div style="flex:1;background:#f97316;color:#fff;padding:8px;border-radius:8px;text-align:center;font-size:12px;font-weight:bold;">${esc(n)}</div>`).join('');
          return `<div style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:${sh}px;display:flex;align-items:center;gap:8px;${rot}">${items}</div>`;
        }

        const bg = safeCss(f.fillGradient || f.fillColor, 'transparent');
        const borderW = Number(f.borderWidth) || 0;
        const borderColor = safeCss(f.borderColor, 'transparent');
        const color = safeCss(f.color, '#0f172a');
        const fontFamily = safeCss(f.fontFamily, 'Inter');
        const fontSize = Number(f.fontSize) || 18;
        const textAlign = safeCss(f.textAlign, 'left');
        const vJustify = f.verticalAlign === 'top' ? 'flex-start' : f.verticalAlign === 'bottom' ? 'flex-end' : 'center';
        const padCss = f.padding
          ? `padding:${Math.max(0, f.padding.top)}px ${Math.max(0, f.padding.right)}px ${Math.max(0, f.padding.bottom)}px ${Math.max(0, f.padding.left)}px;`
          : 'padding:4px 8px;';
        const inner = renderRunsHtml(f.textRuns, String(s.content || ''), fontFamily, fontSize, color);
        return `<div style="position:absolute;left:${x}px;top:${y}px;width:${sw}px;height:${sh}px;display:flex;flex-direction:column;justify-content:${vJustify};background:${bg};border:${borderW}px solid ${borderColor};color:${color};font-family:${fontFamily},sans-serif;font-size:${fontSize}px;font-weight:${f.bold ? 'bold' : 'normal'};font-style:${f.italic ? 'italic' : 'normal'};text-align:${textAlign};line-height:${Number(f.lineHeight) || 1.25};white-space:pre-wrap;word-break:break-word;overflow:visible;${padCss}box-sizing:border-box;${rot}"><div>${inner}</div></div>`;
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
