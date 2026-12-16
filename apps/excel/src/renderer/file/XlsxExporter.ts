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

interface StyleKey {
  bold: boolean;
  italic: boolean;
  fontSize: number;
  color: string | null;
  bg: string | null;
  align: string | null;
}

export class XlsxExporter {
  /**
   * Export an OfficeX Workbook into a standard OOXML .xlsx Uint8Array buffer.
   */
  public static async exportToUint8Array(workbook: Workbook): Promise<Uint8Array> {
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

    // Style tables (index 0 is always default)
    const fonts: { bold: boolean; italic: boolean; fontSize: number; color: string | null }[] = [
      { bold: false, italic: false, fontSize: 11, color: null },
    ];
    const fontMap = new Map<string, number>();
    fontMap.set('false|false|11|', 0);

    const fills: (string | null)[] = [null, 'gray125']; // OOXML requires 0=none, 1=gray125
    const fillMap = new Map<string, number>();

    const xfs: { fontId: number; fillId: number; align: string | null }[] = [
      { fontId: 0, fillId: 0, align: null },
    ];
    const xfMap = new Map<string, number>();
    xfMap.set('0|0|', 0);

    const getStyleIndex = (fmt: any): number => {
      if (!fmt || typeof fmt !== 'object') return 0;
      const key: StyleKey = {
        bold: fmt.fontWeight === 'bold' || fmt.bold === true,
        italic: fmt.fontStyle === 'italic' || fmt.italic === true,
        fontSize: typeof fmt.fontSize === 'number' && fmt.fontSize > 0 ? fmt.fontSize : 11,
        color: toArgbHex(fmt.color),
        bg: toArgbHex(fmt.backgroundColor),
        align: fmt.textAlign === 'center' || fmt.textAlign === 'right' || fmt.textAlign === 'left' ? fmt.textAlign : null,
      };

      // Filter out default black/white no-ops unless explicitly needed
      if (!key.bold && !key.italic && key.fontSize === 11 && !key.color && !key.bg && !key.align) {
        return 0;
      }

      const fKey = `${key.bold}|${key.italic}|${key.fontSize}|${key.color || ''}`;
      let fontId = fontMap.get(fKey);
      if (fontId === undefined) {
        fontId = fonts.length;
        fonts.push({ bold: key.bold, italic: key.italic, fontSize: key.fontSize, color: key.color });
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

      const xKey = `${fontId}|${fillId}|${key.align || ''}`;
      let xfId = xfMap.get(xKey);
      if (xfId === undefined) {
        xfId = xfs.length;
        xfs.push({ fontId, fillId, align: key.align });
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

          if (rawFormula) {
            const valPart = typeof cell.value === 'number' && !isNaN(cell.value)
              ? `<v>${cell.value}</v>`
              : '';
            cellsXml += `<c r="${ref}"${sAttr}><f>${escapeXml(rawFormula)}</f>${valPart}</c>`;
          } else if (typeof cell.value === 'number' && !isNaN(cell.value)) {
            cellsXml += `<c r="${ref}"${sAttr}><v>${cell.value}</v></c>`;
          } else if (typeof cell.value === 'boolean') {
            cellsXml += `<c r="${ref}" t="b"${sAttr}><v>${cell.value ? 1 : 0}</v></c>`;
          } else if (cell.value !== null && cell.value !== undefined && cell.value !== '') {
            const strIdx = addSharedString(String(cell.value));
            cellsXml += `<c r="${ref}" t="s"${sAttr}><v>${strIdx}</v></c>`;
          } else if (styleIdx > 0) {
            cellsXml += `<c r="${ref}"${sAttr}/>`;
          }
        }
        if (cellsXml) {
          sheetDataXml += `<row r="${r}">${cellsXml}</row>`;
        }
      }

      let mergeXml = '';
      if (sheet.mergedCells && sheet.mergedCells.length > 0) {
        const items = sheet.mergedCells
          .map((m) => `<mergeCell ref="${getColName(m.start.col)}${m.start.row}:${getColName(m.end.col)}${m.end.row}"/>`)
          .join('');
        mergeXml = `<mergeCells count="${sheet.mergedCells.length}">${items}</mergeCells>`;
      }

      const wsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>${sheetDataXml}</sheetData>
  ${mergeXml}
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

    // Styles XML
    const fontsXml = fonts
      .map((f) => {
        const b = f.bold ? '<b/>' : '';
        const i = f.italic ? '<i/>' : '';
        const c = f.color ? `<color rgb="${f.color}"/>` : '';
        return `<font>${b}${i}<sz val="${f.fontSize}"/>${c}<name val="Calibri"/></font>`;
      })
      .join('');

    const fillsXml = fills
      .map((fill) => {
        if (fill === null) return '<fill><patternFill patternType="none"/></fill>';
        if (fill === 'gray125') return '<fill><patternFill patternType="gray125"/></fill>';
        return `<fill><patternFill patternType="solid"><fgColor rgb="${fill}"/><bgColor indexed="64"/></patternFill></fill>`;
      })
      .join('');

    const xfsXml = xfs
      .map((xf) => {
        const alignTag = xf.align ? `<alignment horizontal="${xf.align}" vertical="center"/>` : '';
        const applyAlign = xf.align ? ' applyAlignment="1"' : '';
        const applyFont = xf.fontId > 0 ? ' applyFont="1"' : '';
        const applyFill = xf.fillId > 0 ? ' applyFill="1"' : '';
        return `<xf numFmtId="0" fontId="${xf.fontId}" fillId="${xf.fillId}" borderId="0" xfId="0"${applyFont}${applyFill}${applyAlign}>${alignTag}</xf>`;
      })
      .join('');

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="${fonts.length}">${fontsXml}</fonts>
  <fills count="${fills.length}">${fillsXml}</fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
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

  public static async exportToBase64(workbook: Workbook): Promise<string> {
    const zipBytes = await this.exportToUint8Array(workbook);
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
