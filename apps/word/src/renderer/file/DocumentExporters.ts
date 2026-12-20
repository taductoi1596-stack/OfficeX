/**
 * DocumentExporters.ts
 *
 * Real standards-compliant exporters for RTF, XML, ODT (via JSZip),
 * EPUB 3 (via JSZip), and Canvas PNG/JPG/WEBP image export.
 */
import JSZip from 'jszip';
import type { DocModel } from '../document/DocumentTypes';

function escXml(s: string): string {
  return String(s || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanRunText(r: { text?: string; fmt?: { inlineImage?: string } }): string {
  if (r.fmt?.inlineImage) return '';
  return String(r.text || '').replace(/\uFFFC/g, '');
}

function escRtf(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const ch = text[i];
    if (ch === '\r') {
      continue;
    } else if (ch === '\\' || ch === '{' || ch === '}') {
      out += '\\' + ch;
    } else if (ch === '\n') {
      out += '\\line ';
    } else if (ch === '\t') {
      out += '\\tab ';
    } else if (code >= 32 && code < 128) {
      out += ch;
    } else if (code <= 0x7fff) {
      out += `\\u${code}?`;
    } else {
      out += `\\u${code - 65536}?`;
    }
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function exportToRtf(doc: DocModel | null, fallbackText = ''): string {
  const header = '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Calibri;}{\\f1 Times New Roman;}}\\viewkind4\\uc1\\pard\\f0\\fs24 ';
  if (!doc?.paras?.length) {
    const escapedLines = fallbackText.split(/\r?\n/).map(line => escRtf(line)).join('\\par\n');
    return `${header}${escapedLines}\\par}`;
  }
  const parts: string[] = [];
  for (const p of doc.paras) {
    const align = p.fmt?.align === 'center' ? '\\qc'
      : p.fmt?.align === 'right' ? '\\qr'
      : p.fmt?.align === 'justify' ? '\\qj'
      : '\\ql';
    const runsRtf = (p.runs || []).map(r => {
      const txt = cleanRunText(r);
      if (!txt) return '';
      const f = r.fmt || {};
      const prefix = [
        f.bold ? '\\b' : '',
        f.italic ? '\\i' : '',
        f.underline ? '\\ul' : '',
        f.strike ? '\\strike' : '',
        f.fontSize ? `\\fs${Math.round(f.fontSize * 2)}` : '',
      ].join('');
      const suffix = [
        f.fontSize ? '\\fs24' : '',
        f.strike ? '\\strike0' : '',
        f.underline ? '\\ulnone' : '',
        f.italic ? '\\i0' : '',
        f.bold ? '\\b0' : '',
      ].join('');
      return `${prefix}${prefix ? ' ' : ''}${escRtf(txt)}${suffix}`;
    }).join('');
    parts.push(`\\pard${align} ${runsRtf}\\par`);
  }
  return `${header}\n${parts.join('\n')}\n}`;
}

export function exportToXml(
  doc: DocModel | null,
  meta: { title?: string; author?: string; subject?: string; keywords?: string; company?: string } = {},
  fallbackText = ''
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<document xmlns="urn:officex:word:document:1.0">',
    '  <metadata>',
    `    <title>${escXml(meta.title || 'Untitled Document')}</title>`,
    `    <author>${escXml(meta.author || '')}</author>`,
    `    <subject>${escXml(meta.subject || '')}</subject>`,
    `    <keywords>${escXml(meta.keywords || '')}</keywords>`,
    `    <company>${escXml(meta.company || '')}</company>`,
    `    <exportedAt>${new Date().toISOString()}</exportedAt>`,
    '  </metadata>',
    '  <body>',
  ];

  if (!doc?.paras?.length) {
    for (const para of fallbackText.split(/\r?\n/)) {
      lines.push(`    <paragraph><run>${escXml(para)}</run></paragraph>`);
    }
  } else {
    for (const p of doc.paras) {
      const attrs: string[] = [];
      if (p.fmt?.styleId) attrs.push(`style="${escXml(p.fmt.styleId)}"`);
      if (p.fmt?.align) attrs.push(`align="${escXml(p.fmt.align)}"`);
      if (p.fmt?.listType) attrs.push(`list="${escXml(p.fmt.listType)}"`);
      const attrStr = attrs.length ? ' ' + attrs.join(' ') : '';
      const runs = (p.runs || []).map(r => {
        if (r.fmt?.inlineImage) {
          return `<image width="${r.fmt.imageWidth || 0}" height="${r.fmt.imageHeight || 0}" />`;
        }
        const rf: string[] = [];
        if (r.fmt?.bold) rf.push('bold="true"');
        if (r.fmt?.italic) rf.push('italic="true"');
        if (r.fmt?.underline) rf.push('underline="true"');
        if (r.fmt?.fontSize) rf.push(`size="${r.fmt.fontSize}"`);
        if (r.fmt?.color) rf.push(`color="${escXml(r.fmt.color)}"`);
        const rfStr = rf.length ? ' ' + rf.join(' ') : '';
        return `<run${rfStr}>${escXml(cleanRunText(r))}</run>`;
      }).join('');
      lines.push(`    <paragraph${attrStr}>${runs}</paragraph>`);
    }
  }

  lines.push('  </body>', '</document>');
  return lines.join('\n');
}

export async function exportToOdtBase64(doc: DocModel | null, title = 'Document', fallbackText = ''): Promise<string> {
  const zip = new JSZip();
  // ODF requires mimetype as the first uncompressed entry
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });

  zip.file('META-INF/manifest.xml', `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`);

  zip.file('meta.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
  <office:meta><dc:title>${escXml(title)}</dc:title></office:meta>
</office:document-meta>`);

  zip.file('styles.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:styles>
    <style:style style:name="Standard" style:family="paragraph" style:class="text"/>
    <style:style style:name="Heading_20_1" style:family="paragraph" style:parent-style-name="Standard">
      <style:text-properties fo:font-size="18pt" fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="Heading_20_2" style:family="paragraph" style:parent-style-name="Standard">
      <style:text-properties fo:font-size="14pt" fo:font-weight="bold"/>
    </style:style>
  </office:styles>
</office:document-styles>`);

  const parasXml: string[] = [];
  if (!doc?.paras?.length) {
    for (const line of fallbackText.split(/\r?\n/)) {
      parasXml.push(`<text:p text:style-name="Standard">${escXml(line)}</text:p>`);
    }
  } else {
    for (const p of doc.paras) {
      const text = (p.runs || []).map(r => escXml(cleanRunText(r))).join('');
      const st = (p.fmt?.styleId || '').toLowerCase();
      if (st.includes('heading1') || st === 'h1') {
        parasXml.push(`<text:h text:style-name="Heading_20_1" text:outline-level="1">${text}</text:h>`);
      } else if (st.includes('heading2') || st === 'h2') {
        parasXml.push(`<text:h text:style-name="Heading_20_2" text:outline-level="2">${text}</text:h>`);
      } else {
        const inner = (p.runs || []).map(r => {
          const t = escXml(cleanRunText(r));
          if (!t) return '';
          if (r.fmt?.bold && r.fmt?.italic) return `<text:span text:style-name="BoldItalic">${t}</text:span>`;
          if (r.fmt?.bold) return `<text:span text:style-name="Bold">${t}</text:span>`;
          if (r.fmt?.italic) return `<text:span text:style-name="Italic">${t}</text:span>`;
          return t;
        }).join('');
        parasXml.push(`<text:p text:style-name="Standard">${inner}</text:p>`);
      }
    }
  }

  zip.file('content.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:automatic-styles>
    <style:style style:name="Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
    <style:style style:name="Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
    <style:style style:name="BoldItalic" style:family="text"><style:text-properties fo:font-weight="bold" fo:font-style="italic"/></style:style>
  </office:automatic-styles>
  <office:body><office:text>${parasXml.join('\n')}</office:text></office:body>
</office:document-content>`);

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return bytesToBase64(bytes);
}

export async function exportToEpubBase64(doc: DocModel | null, title = 'Document', author = 'OfficeX', fallbackText = ''): Promise<string> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`);

  const bodyBlocks: string[] = [];
  if (!doc?.paras?.length) {
    for (const line of fallbackText.split(/\r?\n/)) {
      bodyBlocks.push(`<p>${escXml(line) || '&#160;'}</p>`);
    }
  } else {
    for (const p of doc.paras) {
      const inner = (p.runs || []).map(r => {
        let t = escXml(cleanRunText(r));
        if (!t) return '';
        if (r.fmt?.bold) t = `<strong>${t}</strong>`;
        if (r.fmt?.italic) t = `<em>${t}</em>`;
        return t;
      }).join('');
      const st = (p.fmt?.styleId || '').toLowerCase();
      if (st.includes('heading1') || st === 'h1') bodyBlocks.push(`<h1>${inner}</h1>`);
      else if (st.includes('heading2') || st === 'h2') bodyBlocks.push(`<h2>${inner}</h2>`);
      else bodyBlocks.push(`<p>${inner || '&#160;'}</p>`);
    }
  }

  zip.file('OEBPS/chapter1.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="vi">
<head><meta charset="utf-8"/><title>${escXml(title)}</title></head>
<body>${bodyBlocks.join('\n')}</body>
</html>`);

  zip.file('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="vi">
<head><meta charset="utf-8"/><title>Navigation</title></head>
<body><nav epub:type="toc"><ol><li><a href="chapter1.xhtml">${escXml(title)}</a></li></ol></nav></body>
</html>`);

  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:officex-${Date.now()}</dc:identifier>
    <dc:title>${escXml(title)}</dc:title>
    <dc:creator>${escXml(author)}</dc:creator>
    <dc:language>vi</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="ch1"/></spine>
</package>`);

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return bytesToBase64(bytes);
}

export function renderDocumentToImageDataUrl(
  text: string,
  title: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png'
): string {
  const width = 794;
  const paddingX = 64;
  const paddingY = 64;
  const maxWidth = width - paddingX * 2;
  const lineHeight = 24;

  const tempCanvas = document.createElement('canvas');
  const tctx = tempCanvas.getContext('2d');
  if (!tctx) return '';
  tctx.font = '15px "Segoe UI", Arial, sans-serif';

  const wrappedLines: string[] = [];
  const rawLines = (text || '(Tài liệu trống)').split(/\r?\n/);
  for (const raw of rawLines) {
    if (!raw.trim()) {
      wrappedLines.push('');
      continue;
    }
    const words = raw.split(/\s+/);
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (tctx.measureText(candidate).width > maxWidth && current) {
        wrappedLines.push(current);
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) wrappedLines.push(current);
  }

  const height = Math.max(1123, paddingY * 2 + 48 + wrappedLines.length * lineHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#2b579a';
  ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(title || 'Document', paddingX, paddingY);

  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(paddingX, paddingY + 14);
  ctx.lineTo(width - paddingX, paddingY + 14);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.font = '15px "Segoe UI", Arial, sans-serif';
  wrappedLines.forEach((line, i) => {
    ctx.fillText(line, paddingX, paddingY + 46 + i * lineHeight);
  });

  return canvas.toDataURL(mimeType, 0.92);
}
