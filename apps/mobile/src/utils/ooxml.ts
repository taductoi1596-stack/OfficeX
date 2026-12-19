import JSZip from 'jszip';
import type { ExcelSheetData, SlideItem } from '../types';
import { colIndexToLetter, evaluateCellValue } from './formula';

function xmlEsc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// ── DOCX Import / Export ───────────────────────────────────────────────────
export async function exportWordToDocxBase64(title: string, html: string): Promise<string> {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const blocks: Array<{ text: string; heading?: '1' | '2'; bold?: boolean }> = [];

  tmp.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent || '').trim();
      if (t) blocks.push({ text: t });
      return;
    }
    const el = node as HTMLElement;
    const tag = el.tagName?.toLowerCase();
    const text = (el.innerText || el.textContent || '').trim();
    if (!text) return;
    if (tag === 'h1') blocks.push({ text, heading: '1', bold: true });
    else if (tag === 'h2' || tag === 'h3') blocks.push({ text, heading: '2', bold: true });
    else blocks.push({ text });
  });

  if (blocks.length === 0) blocks.push({ text: title });

  const bodyXml = blocks
    .map((b) => {
      const pPr = b.heading ? `<w:pPr><w:pStyle w:val="Heading${b.heading}"/></w:pPr>` : '';
      const rPr = b.bold
        ? `<w:rPr><w:b/><w:sz w:val="${b.heading === '1' ? 36 : 28}"/></w:rPr>`
        : '<w:rPr><w:sz w:val="22"/></w:rPr>';
      return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${xmlEsc(b.text)}</w:t></w:r></w:p>`;
    })
    .join('');

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="36"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="28"/></w:rPr></w:style>
</w:styles>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}<w:sectPr/></w:body>
</w:document>`,
  );

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ToBase64(bytes);
}

export async function importDocxToHtml(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('Tệp DOCX không hợp lệ (thiếu word/document.xml).');
  const xmlText = await docFile.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));
  const htmlBlocks: string[] = [];

  for (const p of paragraphs) {
    const pStyle = p.getElementsByTagNameNS('*', 'pStyle')[0]?.getAttribute('w:val') || '';
    const runs = Array.from(p.getElementsByTagNameNS('*', 'r'));
    const inner = runs
      .map((r) => {
        const ts = Array.from(r.getElementsByTagNameNS('*', 't'))
          .map((t) => xmlEsc(t.textContent || ''))
          .join('');
        if (!ts) return '';
        const hasBold = r.getElementsByTagNameNS('*', 'b').length > 0;
        const hasItalic = r.getElementsByTagNameNS('*', 'i').length > 0;
        let out = ts;
        if (hasBold) out = `<strong>${out}</strong>`;
        if (hasItalic) out = `<em>${out}</em>`;
        return out;
      })
      .join('');
    if (!inner.trim()) continue;
    if (/Heading1|Title/i.test(pStyle)) htmlBlocks.push(`<h1>${inner}</h1>`);
    else if (/Heading2/i.test(pStyle)) htmlBlocks.push(`<h2>${inner}</h2>`);
    else htmlBlocks.push(`<p>${inner}</p>`);
  }

  return htmlBlocks.join('\n') || '<p></p>';
}

// ── XLSX / CSV Import / Export ─────────────────────────────────────────────
export async function exportExcelToXlsxBase64(sheet: ExcelSheetData): Promise<string> {
  const zip = new JSZip();
  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const cells = row
        .map((raw, cIdx) => {
          if (!raw) return '';
          const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
          if (raw.startsWith('=')) {
            const val = evaluateCellValue(sheet.rows, rIdx, cIdx);
            const isNum = /^-?\d+(\.\d+)?$/.test(val);
            return `<c r="${ref}"><f>${xmlEsc(raw.slice(1))}</f>${isNum ? `<v>${val}</v>` : ''}</c>`;
          }
          if (/^-?\d+(\.\d+)?$/.test(raw.trim())) {
            return `<c r="${ref}"><v>${raw.trim()}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(raw)}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');
      return cells ? `<row r="${rIdx + 1}">${cells}</row>` : '';
    })
    .filter(Boolean)
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${xmlEsc(sheet.name || 'Sheet1')}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`,
  );

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ToBase64(bytes);
}

export async function importXlsxToSheets(buffer: ArrayBuffer): Promise<ExcelSheetData[]> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // Shared strings
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssDoc = parser.parseFromString(await ssFile.async('text'), 'application/xml');
    Array.from(ssDoc.getElementsByTagNameNS('*', 'si')).forEach((si) => {
      const txt = Array.from(si.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent || '')
        .join('');
      sharedStrings.push(txt);
    });
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort();
  if (sheetFiles.length === 0) throw new Error('Tệp XLSX không chứa sheet nào.');

  const result: ExcelSheetData[] = [];
  for (let i = 0; i < sheetFiles.length; i++) {
    const sXml = await zip.file(sheetFiles[i])!.async('text');
    const sDoc = parser.parseFromString(sXml, 'application/xml');
    const grid: string[][] = Array.from({ length: 25 }, () => Array(10).fill(''));
    Array.from(sDoc.getElementsByTagNameNS('*', 'row')).forEach((rowEl) => {
      const rAttr = parseInt(rowEl.getAttribute('r') || '0', 10) - 1;
      Array.from(rowEl.getElementsByTagNameNS('*', 'c')).forEach((cEl) => {
        const ref = cEl.getAttribute('r') || '';
        const m = ref.match(/^([A-Z]+)(\d+)$/i);
        if (!m) return;
        let col = 0;
        for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
        col -= 1;
        const row = rAttr >= 0 ? rAttr : parseInt(m[2], 10) - 1;
        while (grid.length <= row) grid.push(Array(Math.max(10, col + 1)).fill(''));
        grid.forEach((g) => { while (g.length <= col) g.push(''); });

        const fEl = cEl.getElementsByTagNameNS('*', 'f')[0];
        const vEl = cEl.getElementsByTagNameNS('*', 'v')[0];
        const isEl = cEl.getElementsByTagNameNS('*', 'is')[0];
        const type = cEl.getAttribute('t');
        if (fEl?.textContent) {
          grid[row][col] = `=${fEl.textContent}`;
        } else if (type === 's' && vEl?.textContent) {
          grid[row][col] = sharedStrings[parseInt(vEl.textContent, 10)] || '';
        } else if (type === 'inlineStr' && isEl) {
          grid[row][col] = isEl.textContent || '';
        } else if (vEl?.textContent) {
          grid[row][col] = vEl.textContent;
        }
      });
    });
    result.push({ name: `Sheet${i + 1}`, rows: grid });
  }
  return result;
}

export function importCsvToSheets(csvText: string, fileName: string): ExcelSheetData[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.length > 0);
  const parsed = lines.map((line) => line.split(',').map((c) => c.replace(/^"|"$/g, '').trim()));
  const rowCount = Math.max(20, parsed.length + 3);
  const colCount = Math.max(8, ...parsed.map((r) => r.length));
  const rows: string[][] = Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: colCount }, (_, c) => parsed[r]?.[c] ?? ''),
  );
  return [{ name: fileName.replace(/\.csv$/i, '').slice(0, 20) || 'CSV', rows }];
}

// ── PPTX Import / Export ───────────────────────────────────────────────────
export async function exportPptToPptxBase64(slides: SlideItem[]): Promise<string> {
  const zip = new JSZip();
  const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('');
  const presRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('');
  const overrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${overrides}
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
  );
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels}</Relationships>`,
  );
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>${sldIds}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>`,
  );

  slides.forEach((sl, i) => {
    const bodyParas = sl.body
      .split('\n')
      .map((line) => `<a:p><a:r><a:rPr lang="vi-VN" sz="2000"/><a:t>${xmlEsc(line)}</a:t></a:r></a:p>`)
      .join('');
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="685800"/><a:ext cx="10820400" cy="1143000"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="vi-VN" sz="3200" b="1"/><a:t>${xmlEsc(sl.title)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="2100000"/><a:ext cx="10820400" cy="4000000"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>${bodyParas}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
    );
  });

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ToBase64(bytes);
}

export async function importPptxToSlides(buffer: ArrayBuffer): Promise<SlideItem[]> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });
  if (slideFiles.length === 0) throw new Error('Tệp PPTX không chứa slide nào.');

  const parser = new DOMParser();
  const slides: SlideItem[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.file(slideFiles[i])!.async('text');
    const doc = parser.parseFromString(xml, 'application/xml');
    const spList = Array.from(doc.getElementsByTagNameNS('*', 'sp'));
    const texts = spList
      .map((sp) =>
        Array.from(sp.getElementsByTagNameNS('*', 't'))
          .map((t) => t.textContent || '')
          .join('')
          .trim(),
      )
      .filter(Boolean);
    slides.push({
      id: `imported_slide_${i + 1}`,
      title: texts[0] || `Slide ${i + 1}`,
      body: texts.slice(1).join('\n') || '',
      bgColor: '#0f172a',
      accentColor: '#f97316',
    });
  }
  return slides;
}
