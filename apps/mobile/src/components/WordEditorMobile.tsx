import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  CalendarDays,
  Heading1,
  Heading2,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  Palette,
  Printer,
  Redo2,
  Replace,
  Save,
  Search,
  Share2,
  Sparkles,
  Table2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';
import { isSafeImageDataUrl, readAndResizeImageFile } from '../utils/image';
import { exportWordToDocxBase64 } from '../utils/ooxml';
import { buildWordPrintableHtml, printHtmlDocument } from '../utils/print';

interface WordEditorMobileProps {
  title: string;
  fileName: string;
  initialHtml: string;
  autoSaveEnabled?: boolean;
  autoSaveIntervalSec?: number;
  onBack: () => void;
  onSaveDraft: (title: string, html: string) => Promise<void> | void;
  onRegisterBackHandler?: (fn: (() => void) | null) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

const SAFE_HTML_TAGS = new Set([
  'p', 'div', 'span', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
  'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'blockquote',
  'a', 'img',
]);
const SAFE_CSS_PROPS = new Set([
  'color', 'background-color', 'font-size', 'font-weight', 'font-style',
  'text-align', 'text-decoration', 'max-width', 'height', 'border-radius',
]);
const SAFE_HREF_RE = /^(?:https?:\/\/|mailto:)/i;

const TEXT_COLORS = ['#0f172a', '#1e3a8a', '#dc2626', '#059669', '#d97706', '#7c3aed', '#475569'];
const HIGHLIGHT_COLORS = ['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff'];
const FONT_SIZES = ['12px', '14px', '16px', '18px', '22px', '28px'];

function sanitizeHtml(raw: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw || '', 'text/html');
    const cleanNode = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) return;
      if (node.nodeType !== Node.ELEMENT_NODE) {
        node.parentNode?.removeChild(node);
        return;
      }
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (
        ['script', 'iframe', 'object', 'embed', 'link', 'meta', 'style', 'svg', 'math', 'form', 'button', 'input', 'textarea', 'select', 'noscript', 'template', 'base'].includes(tag)
      ) {
        el.remove();
        return;
      }
      if (!SAFE_HTML_TAGS.has(tag)) {
        const parent = el.parentNode;
        if (parent) {
          const moved = Array.from(el.childNodes);
          moved.forEach((child) => parent.insertBefore(child, el));
          parent.removeChild(el);
          moved.forEach(cleanNode);
        }
        return;
      }

      if (tag === 'img') {
        const src = el.getAttribute('src') || '';
        if (!isSafeImageDataUrl(src)) {
          el.remove();
          return;
        }
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if (tag === 'img' && name === 'src') {
          if (!isSafeImageDataUrl(attr.value)) el.removeAttribute(attr.name);
        } else if (tag === 'img' && (name === 'alt' || name === 'width' || name === 'height')) {
          if ((name === 'width' || name === 'height') && !/^\d{1,4}(?:%|px)?$/.test(attr.value.trim())) {
            el.removeAttribute(attr.name);
          }
        } else if (tag === 'a' && name === 'href') {
          const cleanedHref = attr.value.trim();
          if (!SAFE_HREF_RE.test(cleanedHref)) el.removeAttribute(attr.name);
        } else if (tag === 'a' && (name === 'target' || name === 'rel')) {
          // normalize below
        } else if (name === 'colspan' || name === 'rowspan') {
          const n = parseInt(attr.value, 10);
          if (!Number.isFinite(n) || n < 1 || n > 20) el.removeAttribute(attr.name);
        } else if (name === 'style') {
          const safeDecls: string[] = [];
          attr.value.split(';').forEach((decl) => {
            const idx = decl.indexOf(':');
            if (idx <= 0) return;
            const prop = decl.slice(0, idx).trim().toLowerCase();
            const val = decl.slice(idx + 1).trim();
            if (
              SAFE_CSS_PROPS.has(prop) &&
              val &&
              !/url\s*\(|expression\s*\(|javascript:|data:|vbscript:/i.test(val.replace(/[\s\u0000-\u001F]/g, ''))
            ) {
              safeDecls.push(`${prop}:${val}`);
            }
          });
          if (safeDecls.length > 0) el.setAttribute('style', safeDecls.join(';'));
          else el.removeAttribute('style');
        } else {
          el.removeAttribute(attr.name);
        }
      }

      if (tag === 'a') {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }

      Array.from(el.childNodes).forEach(cleanNode);
    };
    Array.from(doc.body.childNodes).forEach(cleanNode);
    return doc.body.innerHTML;
  } catch {
    return '';
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtmlAttr(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export default function WordEditorMobile({
  title: initialTitle,
  fileName,
  initialHtml,
  autoSaveEnabled = true,
  autoSaveIntervalSec = 30,
  onBack,
  onSaveDraft,
  onRegisterBackHandler,
  onOpenAi,
  onToast,
}: WordEditorMobileProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(initialTitle);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editSeqRef = useRef(0);
  const markDirty = () => {
    editSeqRef.current += 1;
    setDirty(true);
  };
  const [stats, setStats] = useState({ words: 0, chars: 0 });
  const [fontSize, setFontSize] = useState('16px');
  const [activePopover, setActivePopover] = useState<'none' | 'textColor' | 'highlight' | 'table' | 'link'>('none');
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkText, setLinkText] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCount, setFindCount] = useState(0);

  const safeInitialHtml = useMemo(() => sanitizeHtml(initialHtml), [initialHtml]);

  const recalcStats = () => {
    const text = editorRef.current?.innerText || '';
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.replace(/\r?\n/g, '').length;
    setStats({ words, chars });
  };

  useEffect(() => {
    recalcStats();
  }, [safeInitialHtml]);

  useEffect(() => {
    if (!findOpen || !findQuery.trim()) {
      setFindCount(0);
      return;
    }
    const text = editorRef.current?.innerText || '';
    const matches = text.match(new RegExp(escapeRegExp(findQuery), 'gi'));
    setFindCount(matches ? matches.length : 0);
  }, [findOpen, findQuery, dirty]);

  // Auto-save timer
  useEffect(() => {
    if (!autoSaveEnabled || !dirty) return;
    const ms = Math.max(5, autoSaveIntervalSec) * 1000;
    const timer = window.setTimeout(async () => {
      const capturedSeq = editSeqRef.current;
      const html = sanitizeHtml(editorRef.current?.innerHTML || '');
      await onSaveDraft(title, html);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [autoSaveEnabled, autoSaveIntervalSec, dirty, title, onSaveDraft]);

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
    markDirty();
    recalcStats();
  };

  const applyFontSize = (px: string) => {
    setFontSize(px);
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      document.execCommand('fontSize', false, '4');
      editorRef.current?.querySelectorAll('font[size="4"]').forEach((el) => {
        const span = document.createElement('span');
        span.style.fontSize = px;
        span.append(...Array.from(el.childNodes));
        el.replaceWith(span);
      });
      markDirty();
    } else if (editorRef.current) {
      editorRef.current.style.fontSize = px;
    }
  };

  const applyHighlight = (color: string) => {
    setActivePopover('none');
    if (color === 'transparent') {
      exec('hiliteColor', 'transparent');
      exec('backColor', 'transparent');
    } else {
      exec('hiliteColor', color);
    }
  };

  const insertCustomTable = () => {
    const rCount = Math.max(1, Math.min(10, tableRows));
    const cCount = Math.max(1, Math.min(8, tableCols));
    const headerCells = Array.from({ length: cCount }, (_, c) => `<th>Cột ${c + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, rCount - 1) }, () =>
      `<tr>${Array.from({ length: cCount }, () => '<td>Nội dung</td>').join('')}</tr>`,
    ).join('');
    const html = `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p></p>`;
    exec('insertHTML', html);
    setActivePopover('none');
  };

  const insertLink = () => {
    const url = linkUrl.trim();
    if (!SAFE_HREF_RE.test(url)) {
      onToast('Link phải bắt đầu bằng https://, http:// hoặc mailto:');
      return;
    }
    const label = linkText.trim() || url;
    const html = `<a href="${escapeHtmlAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtmlAttr(label)}</a> `;
    exec('insertHTML', html);
    setLinkUrl('https://');
    setLinkText('');
    setActivePopover('none');
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImageFile(file, 1024, 0.82);
      if (!isSafeImageDataUrl(dataUrl)) {
        onToast('Ảnh không hợp lệ.');
        return;
      }
      exec('insertHTML', `<p><img src="${dataUrl}" alt="Hình ảnh" /></p><p></p>`);
      onToast('Đã chèn hình ảnh.');
    } catch (err: any) {
      onToast(err?.message || 'Không chèn được ảnh.');
    }
  };

  const insertDate = () => {
    const formatted = new Date().toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    exec('insertText', formatted);
  };

  const replaceInEditor = (replaceAll: boolean) => {
    if (!findQuery || !editorRef.current) return;
    const re = new RegExp(escapeRegExp(findQuery), replaceAll ? 'gi' : 'i');
    let replaced = 0;

    const walker = document.createTreeWalker(editorRef.current, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      nodes.push(current as Text);
      current = walker.nextNode();
    }

    for (const textNode of nodes) {
      const orig = textNode.nodeValue || '';
      if (!re.test(orig)) continue;
      re.lastIndex = 0;
      const next = orig.replace(re, () => {
        replaced += 1;
        return replaceQuery;
      });
      if (next !== orig) {
        textNode.nodeValue = next;
        if (!replaceAll) break;
      }
    }

    if (replaced > 0) {
      markDirty();
      recalcStats();
      const remaining = (editorRef.current.innerText || '').match(new RegExp(escapeRegExp(findQuery), 'gi'));
      setFindCount(remaining ? remaining.length : 0);
      onToast(`Đã thay thế ${replaced} vị trí.`);
    } else {
      onToast('Không tìm thấy từ khóa phù hợp.');
    }
  };

  const handleSave = async (share = false) => {
    try {
      const capturedSeq = editSeqRef.current;
      const html = sanitizeHtml(editorRef.current?.innerHTML || '');
      await onSaveDraft(title, html);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
      if (!share) {
        onToast('Đã lưu bản nháp vào máy.');
      }
    } catch (err: any) {
      onToast(`Lỗi lưu bản nháp: ${err?.message || err}`);
    }
  };

  const handlePrintPdf = () => {
    const html = sanitizeHtml(editorRef.current?.innerHTML || '');
    const printable = buildWordPrintableHtml(title || 'TalosDocument', html);
    const mode = printHtmlDocument(title || 'TalosDocument', printable);
    onToast(mode === 'native' ? 'Đang mở hộp thoại In / Lưu PDF...' : 'Đang mở cửa sổ in trình duyệt...');
  };

  const handleBack = async () => {
    if (dirty) {
      const html = sanitizeHtml(editorRef.current?.innerHTML || '');
      await onSaveDraft(title, html);
      onToast('Đã tự động lưu bản nháp.');
    }
    onBack();
  };

  React.useEffect(() => {
    onRegisterBackHandler?.(() => {
      void handleBack();
    });
    return () => onRegisterBackHandler?.(null);
  });

  const handleExport = async () => {
    try {
      setBusy(true);
      const capturedSeq = editSeqRef.current;
      const html = sanitizeHtml(editorRef.current?.innerHTML || '');
      await onSaveDraft(title, html);
      if (editSeqRef.current === capturedSeq) {
        setDirty(false);
      }
      const b64 = await exportWordToDocxBase64(title, html);
      const base = (title || fileName.replace(/\.docx$/i, '') || 'TalosDocument').trim();
      const outName = base.toLowerCase().endsWith('.docx') ? base : `${base}.docx`;
      await PlatformBridge.files.saveBinaryAndShare(
        outName,
        b64,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        true,
      );
      onToast(`Đã xuất ${outName}`);
    } catch (err: any) {
      if (/cancel/i.test(String(err?.message || err))) return;
      onToast(`Lỗi xuất DOCX: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#090d16]">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleImagePick}
      />

      {/* Top bar */}
      <div className="safe-top bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-1.5">
        <button onClick={handleBack} className="p-2 rounded-xl hover:bg-slate-800 text-slate-200">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <input
          value={title}
          onChange={(e) => {
            markDirty();
            setTitle(e.target.value);
          }}
          className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white outline-none truncate"
          placeholder="Tên tài liệu..."
        />
        <button
          onClick={() => onOpenAi(editorRef.current?.innerText?.slice(0, 2000) || '')}
          className="p-2 rounded-xl bg-purple-600/20 text-purple-300 border border-purple-500/30"
          title="Talos AI"
        >
          <Sparkles className="w-4 h-4" />
        </button>
        <button
          onClick={handlePrintPdf}
          className="p-2 rounded-xl bg-slate-800 text-slate-200"
          title="In / Xuất PDF"
        >
          <Printer className="w-4 h-4" />
        </button>
        <button
          onClick={() => handleSave(false)}
          className="p-2 rounded-xl bg-blue-600/20 text-blue-300 border border-blue-500/30"
          title="Lưu nháp"
        >
          <Save className="w-4 h-4" />
        </button>
        <button
          onClick={handleExport}
          disabled={busy}
          className="p-2 rounded-xl bg-blue-600 text-white disabled:opacity-50"
          title="Xuất DOCX"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable touch toolbar */}
      <div className="bg-[#0f172a] border-b border-slate-800 px-2 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
        <ToolBtn icon={<Undo2 className="w-4 h-4" />} title="Hoàn tác" onClick={() => exec('undo')} />
        <ToolBtn icon={<Redo2 className="w-4 h-4" />} title="Làm lại" onClick={() => exec('redo')} />
        <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />
        <select
          value={fontSize}
          onChange={(e) => applyFontSize(e.target.value)}
          className="bg-slate-800 text-slate-100 text-[11px] font-semibold rounded-lg px-1.5 py-1.5 outline-none border border-slate-700 shrink-0"
          title="Cỡ chữ"
        >
          {FONT_SIZES.map((sz) => (
            <option key={sz} value={sz}>
              {sz}
            </option>
          ))}
        </select>
        <ToolBtn icon={<Heading1 className="w-4 h-4" />} title="Tiêu đề 1" onClick={() => exec('formatBlock', 'H1')} />
        <ToolBtn icon={<Heading2 className="w-4 h-4" />} title="Tiêu đề 2" onClick={() => exec('formatBlock', 'H2')} />
        <ToolBtn icon={<Bold className="w-4 h-4" />} title="Đậm" onClick={() => exec('bold')} />
        <ToolBtn icon={<Italic className="w-4 h-4" />} title="Nghiêng" onClick={() => exec('italic')} />
        <ToolBtn icon={<Underline className="w-4 h-4" />} title="Gạch chân" onClick={() => exec('underline')} />
        <ToolBtn
          icon={<Palette className="w-4 h-4" />}
          title="Màu chữ"
          active={activePopover === 'textColor'}
          onClick={() => setActivePopover((p) => (p === 'textColor' ? 'none' : 'textColor'))}
        />
        <ToolBtn
          icon={<Highlighter className="w-4 h-4" />}
          title="Tô nền chữ"
          active={activePopover === 'highlight'}
          onClick={() => setActivePopover((p) => (p === 'highlight' ? 'none' : 'highlight'))}
        />
        <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />
        <ToolBtn icon={<AlignLeft className="w-4 h-4" />} title="Căn trái" onClick={() => exec('justifyLeft')} />
        <ToolBtn icon={<AlignCenter className="w-4 h-4" />} title="Căn giữa" onClick={() => exec('justifyCenter')} />
        <ToolBtn icon={<AlignRight className="w-4 h-4" />} title="Căn phải" onClick={() => exec('justifyRight')} />
        <ToolBtn icon={<List className="w-4 h-4" />} title="Danh sách" onClick={() => exec('insertUnorderedList')} />
        <div className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />
        <ToolBtn
          icon={<Table2 className="w-4 h-4" />}
          title="Chèn bảng"
          active={activePopover === 'table'}
          onClick={() => setActivePopover((p) => (p === 'table' ? 'none' : 'table'))}
        />
        <ToolBtn
          icon={<Link2 className="w-4 h-4" />}
          title="Chèn link"
          active={activePopover === 'link'}
          onClick={() => setActivePopover((p) => (p === 'link' ? 'none' : 'link'))}
        />
        <ToolBtn
          icon={<ImagePlus className="w-4 h-4" />}
          title="Chèn ảnh"
          onClick={() => imageInputRef.current?.click()}
        />
        <ToolBtn icon={<CalendarDays className="w-4 h-4" />} title="Chèn ngày" onClick={insertDate} />
        <ToolBtn
          icon={<Search className="w-4 h-4" />}
          title="Tìm & thay thế"
          active={findOpen}
          onClick={() => setFindOpen((v) => !v)}
        />
      </div>

      {/* Inline tool popovers */}
      {activePopover === 'textColor' && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] text-slate-400 shrink-0">Màu chữ:</span>
          {TEXT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                exec('foreColor', c);
                setActivePopover('none');
              }}
              className="w-7 h-7 rounded-full border border-slate-500 shrink-0"
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            onChange={(e) => exec('foreColor', e.target.value)}
            className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer shrink-0"
            title="Chọn màu tùy chỉnh"
          />
        </div>
      )}

      {activePopover === 'highlight' && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] text-slate-400 shrink-0">Nền chữ:</span>
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => applyHighlight(c)}
              className="w-7 h-7 rounded-full border border-slate-500 shrink-0 flex items-center justify-center text-[10px] text-slate-300"
              style={{ background: c === 'transparent' ? '#0f172a' : c }}
            >
              {c === 'transparent' ? '×' : ''}
            </button>
          ))}
        </div>
      )}

      {activePopover === 'table' && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-2.5 flex items-center gap-3 flex-wrap text-xs">
          <label className="flex items-center gap-1.5 text-slate-300">
            Dòng:
            <input
              type="number"
              min={1}
              max={10}
              value={tableRows}
              onChange={(e) => setTableRows(Number(e.target.value) || 2)}
              className="w-12 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            Cột:
            <input
              type="number"
              min={1}
              max={8}
              value={tableCols}
              onChange={(e) => setTableCols(Number(e.target.value) || 2)}
              className="w-12 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
            />
          </label>
          <button
            onClick={insertCustomTable}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold"
          >
            Chèn bảng {tableRows}×{tableCols}
          </button>
          <button onClick={() => setActivePopover('none')} className="p-1 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activePopover === 'link' && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-2.5 space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <input
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
            />
            <button onClick={() => setActivePopover('none')} className="p-1 text-slate-400">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="Văn bản hiển thị (tùy chọn)"
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
            />
            <button onClick={insertLink} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold">
              Chèn
            </button>
          </div>
        </div>
      )}

      {/* Find & Replace Bar */}
      {findOpen && (
        <div className="bg-[#111827] border-b border-slate-800 px-3 py-2 space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Tìm từ khóa..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
            />
            <span className="text-[11px] text-slate-400 shrink-0">{findCount} kq</span>
            <button onClick={() => setFindOpen(false)} className="p-1 text-slate-400">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Replace className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Thay bằng..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
            />
            <button
              onClick={() => replaceInEditor(false)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-semibold shrink-0"
            >
              1 từ
            </button>
            <button
              onClick={() => replaceInEditor(true)}
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-bold shrink-0"
            >
              Tất cả
            </button>
          </div>
        </div>
      )}

      {/* Document A4 canvas */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-900/60">
        <div className="mx-auto max-w-[780px] min-h-[calc(100%-1rem)] bg-white text-slate-900 rounded-xl shadow-2xl p-5 sm:p-8">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => {
              markDirty();
              recalcStats();
            }}
            className="talos-doc-editor min-h-[60vh] outline-none text-[15px] leading-relaxed"
            dangerouslySetInnerHTML={{ __html: safeInitialHtml }}
          />
        </div>
      </div>

      {/* Live status bar */}
      <div className="safe-bottom bg-[#111827] border-t border-slate-800 px-3 py-1.5 flex items-center justify-between text-[11px] text-slate-400">
        <div className="flex items-center gap-3">
          <span>{stats.words} từ</span>
          <span>{stats.chars} ký tự</span>
        </div>
        <span>{dirty ? 'Chưa lưu' : 'Đã lưu'}</span>
      </div>
    </div>
  );
}

function ToolBtn({
  icon,
  title,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  title?: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`p-2 rounded-lg shrink-0 ${
        active ? 'bg-blue-600/30 text-blue-300' : 'text-slate-200 hover:bg-slate-800 active:bg-blue-600/30'
      }`}
    >
      {icon}
    </button>
  );
}
