import JSZip from 'jszip';
import { Workbook, getColName, getCellRef } from '@officex/spreadsheet-core';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toArgbHex(hex?: string): string | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `FF${clean.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    return clean.toUpperCase();
  }
  return null;
}

interface BorderSide {
  style: string;
  color: string | null;
}

interface BorderKey {
  top: BorderSide | null;
  bottom: BorderSide | null;
  left: BorderSide | null;
  right: BorderSide | null;
}

interface StyleKey {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  fontSize: number;
  fontFamily: string;
  color: string | null;
  bg: string | null;
  align: string | null;
  vAlign: string | null;
  wrapText: boolean;
  numFmtCode: string | null;
  borderKey: string;
}

function parseBorderSide(val: any): BorderSide | null {
  if (!val) return null;
  if (typeof val === 'object') {
    const c = toArgbHex(val.color) || 'FF000000';
    const st = val.style === 'dashed' ? 'dashed' : val.style === 'thick' || val.width >= 2 ? 'medium' : 'thin';
    return { style: st, color: c };
  }
  if (typeof val === 'string') {
    const parts = val.trim().split(/\s+/);
    const width = parseFloat(parts[0]) || 1;
    const styleRaw = parts[1] || 'solid';
    const color = toArgbHex(parts[2] || parts[1]) || 'FF000000';
    const st = styleRaw === 'dashed' ? 'dashed' : width >= 2 ? 'medium' : 'thin';
    return { style: st, color };
  }
  return null;
}

function resolveNumFmtCode(fmt: any): string | null {
  const nf = fmt?.numberFormat;
  if (!nf || nf === 'general') return null;
  if (nf === 'number' || nf === 'comma') return '#,##0.00';
  if (nf === 'currency' || nf === 'accounting') return '#,##0" ₫"';
  if (nf === 'percentage') return '0.00%';
  if (nf === 'scientific') return '0.00E+00';
  if (nf === 'short_date' || nf === 'date') return 'yyyy-mm-dd';
  if (nf === 'long_date') return 'mmmm d, yyyy';
  if (nf === 'time') return 'hh:mm:ss';
  if (nf === 'fraction') return '# ?/?';
  if (nf === 'text') return '@';
  return typeof nf === 'string' && nf.length > 0 ? nf : null;
}

export interface XlsxExportOptions {
  colWidths?: Record<number, number>;
  rowHeights?: Record<number, number>;
  pageOrientation?: 'portrait' | 'landscape';
  fitToPage?: boolean;
  printHeader?: string;
  printFooter?: string;
}

export class XlsxExporter {
  /**
   * Export an OfficeX Workbook into a standard OOXML .xlsx Uint8Array buffer.
   */
  public static async exportToUint8Array(workbook: Workbook, options?: XlsxExportOptions): Promise<Uint8Array> {
    const zip = new JSZip();

    const sharedStrings: string[] = [];
    const sharedStringMap = new Map<string, number>();
    const addSharedString = (s: string): number => {
      const existing = sharedStringMap.get(s);
      if (existing !== undefined) return existing;
      const idx = sharedStrings.length;
      sharedStrings.push(s);
      sharedStringMap.set(s, idx);
      return idx;
    };

    const fonts: { bold: boolean; italic: boolean; underline: boolean; strikethrough: boolean; fontSize: number; fontFamily: string; color: string | null }[] = [
      { bold: false, italic: false, underline: false, strikethrough: false, fontSize: 11, fontFamily: 'Calibri', color: null },
    ];
    const fontMap = new Map<string, number>();
    fontMap.set('false|false|false|false|11|Calibri|', 0);

    const fills: (string | null)[] = [null, 'gray125'];
    const fillMap = new Map<string, number>();

    const borders: BorderKey[] = [{ top: null, bottom: null, left: null, right: null }];
    const borderMap = new Map<string, number>();
    borderMap.set('|||', 0);

    const customNumFmts: { id: number; code: string }[] = [];
    const numFmtMap = new Map<string, number>();
    let nextNumFmtId = 164;

    const xfs: { fontId: number; fillId: number; borderId: number; numFmtId: number; align: string | null; vAlign: string | null; wrapText: boolean }[] = [
      { fontId: 0, fillId: 0, borderId: 0, numFmtId: 0, align: null, vAlign: null, wrapText: false },
    ];
    const xfMap = new Map<string, number>();
    xfMap.set('0|0|0|0|||false', 0);

    const getStyleIndex = (fmt: any): number => {
      if (!fmt || typeof fmt !== 'object') return 0;
      const bTop = parseBorderSide(fmt.borderTop ?? fmt.borders?.top);
      const bBot = parseBorderSide(fmt.borderBottom ?? fmt.borders?.bottom);
      const bLeft = parseBorderSide(fmt.borderLeft ?? fmt.borders?.left);
      const bRight = parseBorderSide(fmt.borderRight ?? fmt.borders?.right);
      const borderKey = [bTop, bBot, bLeft, bRight]
        .map(b => (b ? `${b.style}:${b.color || ''}` : ''))
        .join('|');

      const key: StyleKey = {
        bold: fmt.fontWeight === 'bold' || fmt.bold === true,
        italic: fmt.fontStyle === 'italic' || fmt.italic === true,
        underline: fmt.textDecoration === 'underline' || fmt.underline === true,
        strikethrough: fmt.strikethrough === true || fmt.textDecoration === 'line-through',
        fontSize: typeof fmt.fontSize === 'number' && fmt.fontSize > 0 ? fmt.fontSize : 11,
        fontFamily: typeof fmt.fontFamily === 'string' && fmt.fontFamily.trim() ? fmt.fontFamily.trim() : 'Calibri',
        color: toArgbHex(fmt.color),
        bg: toArgbHex(fmt.backgroundColor),
        align: fmt.textAlign === 'center' || fmt.textAlign === 'right' || fmt.textAlign === 'left' ? fmt.textAlign : null,
        vAlign: fmt.verticalAlign === 'top' || fmt.verticalAlign === 'bottom' || fmt.verticalAlign === 'middle' ? fmt.verticalAlign : null,
        wrapText: fmt.whiteSpace === 'normal' || fmt.wrapText === true,
        numFmtCode: resolveNumFmtCode(fmt),
        borderKey,
      };

      if (
        !key.bold && !key.italic && !key.underline && !key.strikethrough &&
        key.fontSize === 11 && key.fontFamily === 'Calibri' &&
        !key.color && !key.bg && !key.align && !key.vAlign && !key.wrapText &&
        !key.numFmtCode && borderKey === '|||'
      ) {
        return 0;
      }

      const fKey = `${key.bold}|${key.italic}|${key.underline}|${key.strikethrough}|${key.fontSize}|${key.fontFamily}|${key.color || ''}`;
      let fontId = fontMap.get(fKey);
      if (fontId === undefined) {
        fontId = fonts.length;
        fonts.push({
          bold: key.bold,
          italic: key.italic,
          underline: key.underline,
          strikethrough: key.strikethrough,
          fontSize: key.fontSize,
          fontFamily: key.fontFamily,
          color: key.color,
        });
        fontMap.set(fKey, fontId);
      }

      let fillId = 0;
      if (key.bg && key.bg !== 'FFFFFFFF' && key.bg !== '00000000') {
        const existingFill = fillMap.get(key.bg);
        if (existingFill !== undefined) {
          fillId = existingFill;
        } else {
          fillId = fills.length;
          fills.push(key.bg);
          fillMap.set(key.bg, fillId);
        }
      }

      let borderId = 0;
      if (borderKey !== '|||') {
        const existingBorder = borderMap.get(borderKey);
        if (existingBorder !== undefined) {
          borderId = existingBorder;
        } else {
          borderId = borders.length;
          borders.push({ top: bTop, bottom: bBot, left: bLeft, right: bRight });
          borderMap.set(borderKey, borderId);
        }
      }

      let numFmtId = 0;
      if (key.numFmtCode) {
        const existingNf = numFmtMap.get(key.numFmtCode);
        if (existingNf !== undefined) {
          numFmtId = existingNf;
        } else {
          numFmtId = nextNumFmtId++;
          numFmtMap.set(key.numFmtCode, numFmtId);
          customNumFmts.push({ id: numFmtId, code: key.numFmtCode });
        }
      }

      const xKey = `${fontId}|${fillId}|${borderId}|${numFmtId}|${key.align || ''}|${key.vAlign || ''}|${key.wrapText}`;
      let xfId = xfMap.get(xKey);
      if (xfId === undefined) {
        xfId = xfs.length;
        xfs.push({ fontId, fillId, borderId, numFmtId, align: key.align, vAlign: key.vAlign, wrapText: key.wrapText });
        xfMap.set(xKey, xfId);
      }
      return xfId;
    };

    const sheets = workbook.sheets.length > 0 ? workbook.sheets : [];

    // Generate each worksheet XML
    for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
      const sheet = sheets[sIdx];
      const cellsMap = sheet.getCellsMap();

      // Group cells by row sorted ascending
      const rowsMap = new Map<number, { col: number; cell: any }[]>();
      for (const cell of cellsMap.values()) {
        const hasVal = cell.value !== null && cell.value !== undefined && cell.value !== '';
        const hasFormula = Boolean(cell.formula && cell.formula.trim() !== '');
        const styleIdx = getStyleIndex(cell.format);
        if (!hasVal && !hasFormula && styleIdx === 0) continue;

        if (!rowsMap.has(cell.row)) rowsMap.set(cell.row, []);
        rowsMap.get(cell.row)!.push({ col: cell.col, cell });
      }

      if (sheet.hiddenRows) {
        for (const hr of sheet.hiddenRows) {
          if (!rowsMap.has(hr)) rowsMap.set(hr, []);
        }
      }

      const sortedRows = Array.from(rowsMap.keys()).sort((a, b) => a - b);
      let sheetDataXml = '';

      for (const r of sortedRows) {
        const rowCells = rowsMap.get(r)!.sort((a, b) => a.col - b.col);
        let cellsXml = '';
        for (const { col, cell } of rowCells) {
          const ref = getCellRef(r, col);
          const styleIdx = getStyleIndex(cell.format);
          const sAttr = styleIdx > 0 ? ` s="${styleIdx}"` : '';

          const rawFormula = cell.formula && typeof cell.formula === 'string'
            ? cell.formula.replace(/^=/, '')
            : '';

          const isTextFormat = cell.format?.numberFormat === 'text';
          let numericVal: number | null = null;
          if (typeof cell.value === 'number' && !isNaN(cell.value)) {
            numericVal = cell.value;
          } else if (typeof cell.value === 'string' && !isTextFormat) {
            const trimmed = cell.value.trim();
            if (/^-?\d+(\.\d+)?$/.test(trimmed) && !/^0\d+/.test(trimmed)) {
              const n = Number(trimmed);
              if (Number.isFinite(n)) numericVal = n;
            }
          }

          const isErrStr = typeof cell.value === 'string' && /^#(REF|DIV\/0|VALUE|NAME|N\/A|NUM|NULL)[!?]?$/i.test(cell.value.trim());
          if (rawFormula) {
            if (isErrStr) {
              cellsXml += `<c r="${ref}" t="e"${sAttr}><f>${escapeXml(rawFormula)}</f><v>${escapeXml(cell.value.trim())}</v></c>`;
            } else {
              const valPart = numericVal !== null ? `<v>${numericVal}</v>` : '';
              cellsXml += `<c r="${ref}"${sAttr}><f>${escapeXml(rawFormula)}</f>${valPart}</c>`;
            }
          } else if (isErrStr) {
            cellsXml += `<c r="${ref}" t="e"${sAttr}><v>${escapeXml(cell.value.trim())}</v></c>`;
          } else if (numericVal !== null) {
            cellsXml += `<c r="${ref}"${sAttr}><v>${numericVal}</v></c>`;
          } else if (typeof cell.value === 'boolean') {
            cellsXml += `<c r="${ref}" t="b"${sAttr}><v>${cell.value ? 1 : 0}</v></c>`;
          } else if (cell.value !== null && cell.value !== undefined && cell.value !== '') {
            const strIdx = addSharedString(String(cell.value));
            cellsXml += `<c r="${ref}" t="s"${sAttr}><v>${strIdx}</v></c>`;
          } else if (styleIdx > 0) {
            cellsXml += `<c r="${ref}"${sAttr}/>`;
          }
        }
        const customH = options?.rowHeights?.[r];
        const isHidden = sheet.hiddenRows?.has(r) || customH === 0;
        const rowAttrs = [
          `r="${r}"`,
          isHidden ? 'hidden="1"' : '',
          customH && customH > 0 ? `ht="${(customH * 0.75).toFixed(2)}" customHeight="1"` : '',
        ].filter(Boolean).join(' ');
        if (cellsXml || isHidden || customH) {
          sheetDataXml += `<row ${rowAttrs}>${cellsXml}</row>`;
        }
      }

      let colsXml = '';
      if (options?.colWidths) {
        const colEntries = Object.entries(options.colWidths)
          .map(([c, w]) => ({ col: Number(c), width: Number(w) }))
          .filter(e => Number.isFinite(e.col) && e.col >= 1 && e.width > 0)
          .sort((a, b) => a.col - b.col);
        if (colEntries.length > 0) {
          const tags = colEntries
            .map(e => `<col min="${e.col}" max="${e.col}" width="${Math.max(4, +(e.width / 7.2).toFixed(2))}" customWidth="1"/>`)
            .join('');
          colsXml = `<cols>${tags}</cols>`;
        }
      }

      let mergeXml = '';
      if (sheet.mergedCells && sheet.mergedCells.length > 0) {
        const items = sheet.mergedCells
          .map((m) => `<mergeCell ref="${getColName(m.start.col)}${m.start.row}:${getColName(m.end.col)}${m.end.row}"/>`)
          .join('');
        mergeXml = `<mergeCells count="${sheet.mergedCells.length}">${items}</mergeCells>`;
      }

      const sheetPrXml = options?.fitToPage ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : '';
      const pageSetupXml = options?.pageOrientation || options?.fitToPage
        ? `<pageSetup orientation="${options.pageOrientation || 'portrait'}"${options.fitToPage ? ' fitToWidth="1" fitToHeight="0"' : ''} paperSize="9"/>`
        : '';
      const hfXml = options?.printHeader || options?.printFooter
        ? `<headerFooter>${options.printHeader ? `<oddHeader>${escapeXml(options.printHeader)}</oddHeader>` : ''}${options.printFooter ? `<oddFooter>${escapeXml(options.printFooter)}</oddFooter>` : ''}</headerFooter>`
        : '';

      const wsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${sheetPrXml}
  ${colsXml}
  <sheetData>${sheetDataXml}</sheetData>
  ${mergeXml}
  ${pageSetupXml}
  ${hfXml}
</worksheet>`;

      zip.file(`xl/worksheets/sheet${sIdx + 1}.xml`, wsXml);
    }

    // Shared Strings XML
    const siXml = sharedStrings
      .map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`)
      .join('');
    const sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">
  ${siXml}
</sst>`;
    zip.file('xl/sharedStrings.xml', sstXml);

    const numFmtsXml = customNumFmts.length > 0
      ? `<numFmts count="${customNumFmts.length}">${customNumFmts.map(n => `<numFmt numFmtId="${n.id}" formatCode="${escapeXml(n.code)}"/>`).join('')}</numFmts>`
      : '';

    // Styles XML
    const fontsXml = fonts
      .map((f) => {
        const b = f.bold ? '<b/>' : '';
        const i = f.italic ? '<i/>' : '';
        const u = f.underline ? '<u/>' : '';
        const strike = f.strikethrough ? '<strike/>' : '';
        const c = f.color ? `<color rgb="${f.color}"/>` : '';
        return `<font>${b}${i}${u}${strike}<sz val="${f.fontSize}"/>${c}<name val="${escapeXml(f.fontFamily)}"/></font>`;
      })
      .join('');

    const fillsXml = fills
      .map((fill) => {
        if (fill === null) return '<fill><patternFill patternType="none"/></fill>';
        if (fill === 'gray125') return '<fill><patternFill patternType="gray125"/></fill>';
        return `<fill><patternFill patternType="solid"><fgColor rgb="${fill}"/><bgColor indexed="64"/></patternFill></fill>`;
      })
      .join('');

    const renderBorderSide = (tag: string, side: BorderSide | null) =>
      side ? `<${tag} style="${side.style}">${side.color ? `<color rgb="${side.color}"/>` : ''}</${tag}>` : `<${tag}/>`;

    const bordersXml = borders
      .map(b => `<border>${renderBorderSide('left', b.left)}${renderBorderSide('right', b.right)}${renderBorderSide('top', b.top)}${renderBorderSide('bottom', b.bottom)}<diagonal/></border>`)
      .join('');

    const xfsXml = xfs
      .map((xf) => {
        const vMap: Record<string, string> = { top: 'top', middle: 'center', bottom: 'bottom' };
        const vVal = xf.vAlign ? vMap[xf.vAlign] || 'center' : 'center';
        const hasAlign = Boolean(xf.align || xf.vAlign || xf.wrapText);
        const alignTag = hasAlign
          ? `<alignment${xf.align ? ` horizontal="${xf.align}"` : ''} vertical="${vVal}"${xf.wrapText ? ' wrapText="1"' : ''}/>`
          : '';
        const applyAlign = hasAlign ? ' applyAlignment="1"' : '';
        const applyFont = xf.fontId > 0 ? ' applyFont="1"' : '';
        const applyFill = xf.fillId > 0 ? ' applyFill="1"' : '';
        const applyBorder = xf.borderId > 0 ? ' applyBorder="1"' : '';
        const applyNf = xf.numFmtId > 0 ? ' applyNumberFormat="1"' : '';
        return `<xf numFmtId="${xf.numFmtId}" fontId="${xf.fontId}" fillId="${xf.fillId}" borderId="${xf.borderId}" xfId="0"${applyNf}${applyFont}${applyFill}${applyBorder}${applyAlign}>${alignTag}</xf>`;
      })
      .join('');

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${numFmtsXml}
  <fonts count="${fonts.length}">${fontsXml}</fonts>
  <fills count="${fills.length}">${fillsXml}</fills>
  <borders count="${borders.length}">${bordersXml}</borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${xfs.length}">${xfsXml}</cellXfs>
</styleSheet>`;
    zip.file('xl/styles.xml', stylesXml);

    // Workbook XML & Rels
    const sheetsTag = sheets
      .map((s, idx) => `<sheet name="${escapeXml(s.name || `Sheet${idx + 1}`)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
      .join('');
    const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetsTag}</sheets>
</workbook>`;
    zip.file('xl/workbook.xml', wbXml);

    const wsRels = sheets
      .map((_, idx) => `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`)
      .join('');
    const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wsRels}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;
    zip.file('xl/_rels/workbook.xml.rels', wbRelsXml);

    // Root rels & Content_Types
    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    );

    const sheetOverrides = sheets
      .map((_, idx) => `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('');
    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheetOverrides}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;
    zip.file('[Content_Types].xml', contentTypesXml);

    return zip.generateAsync({ type: 'uint8array' });
  }

  public static async exportToOdsBase64(workbook: Workbook): Promise<string> {
    const zip = new JSZip();
    zip.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet', { compression: 'STORE' });
    zip.file(
      'META-INF/manifest.xml',
      `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`
    );
    const tablesXml = (workbook.sheets || []).map((sheet) => {
      const cellsMap = sheet.getCellsMap();
      let maxR = 1;
      let maxC = 1;
      for (const c of cellsMap.values()) {
        if (c.value === null || c.value === undefined || c.value === '') continue;
        if (c.row > maxR) maxR = c.row;
        if (c.col > maxC) maxC = c.col;
      }
      const rowsXml: string[] = [];
      for (let r = 1; r <= maxR; r++) {
        const cellTags: string[] = [];
        for (let c = 1; c <= maxC; c++) {
          const cell = cellsMap.get(`${r},${c}`);
          const v = cell?.value;
          if (v === null || v === undefined || v === '') {
            cellTags.push('<table:table-cell/>');
          } else if (typeof v === 'number' && Number.isFinite(v)) {
            cellTags.push(`<table:table-cell office:value-type="float" office:value="${v}"><text:p>${v}</text:p></table:table-cell>`);
          } else {
            cellTags.push(`<table:table-cell office:value-type="string"><text:p>${escapeXml(String(v))}</text:p></table:table-cell>`);
          }
        }
        rowsXml.push(`<table:table-row>${cellTags.join('')}</table:table-row>`);
      }
      return `<table:table table:name="${escapeXml(sheet.name || 'Sheet1')}">${rowsXml.join('')}</table:table>`;
    }).join('');
    zip.file(
      'content.xml',
      `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:spreadsheet>${tablesXml}</office:spreadsheet></office:body></office:document-content>`
    );
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  public static async exportToBase64(workbook: Workbook, options?: XlsxExportOptions): Promise<string> {
    const zipBytes = await this.exportToUint8Array(workbook, options);
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(zipBytes).toString('base64');
    }
    let binary = '';
    for (let i = 0; i < zipBytes.length; i++) {
      binary += String.fromCharCode(zipBytes[i]);
    }
    return btoa(binary);
  }
}
