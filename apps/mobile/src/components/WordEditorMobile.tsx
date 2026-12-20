import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Heading1,
  Heading2,
  Italic,
  List,
  Save,
  Share2,
  Sparkles,
  Table2,
  Underline,
  Undo2,
  Redo2,
} from 'lucide-react';
import { PlatformBridge } from '../bridge/PlatformBridge';
import { exportWordToDocxBase64 } from '../utils/ooxml';

interface WordEditorMobileProps {
  title: string;
  fileName: string;
  initialHtml: string;
  onBack: () => void;
  onSaveDraft: (title: string, html: string) => void;
  onOpenAi: (contextText: string) => void;
  onToast: (msg: string) => void;
}

function sanitizeHtml(raw: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw || '', 'text/html');
    doc.querySelectorAll('script, iframe, object, embed, link, meta, style').forEach((el) => el.remove());
    doc.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.toLowerCase().trim();
        if (name.startsWith('on') || ((name === 'href' || name === 'src') && val.startsWith('javascript:'))) {
          el.removeAttribute(attr.name);
        }
      }
    });
    return doc.body.innerHTML;
  } catch {
    return '';
  }
}

export default function WordEditorMobile({
  title: initialTitle,
  fileName,
  initialHtml,
  onBack,
  onSaveDraft,
  onOpenAi,
  onToast,
}: WordEditorMobileProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(initialTitle);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const safeInitialHtml = useMemo(() => sanitizeHtml(initialHtml), [initialHtml]);

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
    setDirty(true);
  };

  const insertTable = () => {
    const html =
      '<table><thead><tr><th>Cột 1</th><th>Cột 2</th><th>Cột 3</th></tr></thead><tbody><tr><td>Nội dung</td><td>Nội dung</td><td>Nội dung</td></tr><tr><td>Nội dung</td><td>Nội dung</td><td>Nội dung</td></tr></tbody></table><p></p>';
    exec('insertHTML', html);
  };

  const handleSave = (share = false) => {
    const html = sanitizeHtml(editorRef.current?.innerHTML || '');
    onSaveDraft(title, html);
    setDirty(false);
    if (!share) {
      onToast('Đã lưu bản nháp vào máy.');
    }
  };

  const handleBack = () => {
    if (dirty) {
      const html = sanitizeHtml(editorRef.current?.innerHTML || '');
      onSaveDraft(title, html);
      onToast('Đã tự động lưu bản nháp.');
    }
    onBack();
  };

  const handleExport = async () => {
    try {
      setBusy(true);
      const html = sanitizeHtml(editorRef.current?.innerHTML || '');
      onSaveDraft(title, html);
      setDirty(false);
      const b64 = await exportWordToDocxBase64(title, html);
      const outName = fileName.toLowerCase().endsWith('.docx') ? fileName : `${title || 'TalosDocument'}.docx`;
      await PlatformBridge.files.saveBinaryAndShare(
        outName,
        b64,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        true,
      );
      onToast(`Đã xuất ${outName}`);
    } catch (err: any) {
      onToast(`Lỗi xuất DOCX: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#090d16]">
      {/* Top bar */}
      <div className="safe-top bg-[#111827] border-b border-slate-800 px-3 py-2 flex items-center gap-2">
        <button onClick={handleBack} className="p-2 rounded-xl hover:bg-slate-800 text-slate-200">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <input
          value={title}
          onChange={(e) => {
            setDirty(true);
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
        <ToolBtn icon={<Undo2 className="w-4 h-4" />} onClick={() => exec('undo')} />
        <ToolBtn icon={<Redo2 className="w-4 h-4" />} onClick={() => exec('redo')} />
        <div className="w-px h-5 bg-slate-700 mx-1 shrink-0" />
        <ToolBtn icon={<Heading1 className="w-4 h-4" />} onClick={() => exec('formatBlock', 'H1')} />
        <ToolBtn icon={<Heading2 className="w-4 h-4" />} onClick={() => exec('formatBlock', 'H2')} />
        <ToolBtn icon={<Bold className="w-4 h-4" />} onClick={() => exec('bold')} />
        <ToolBtn icon={<Italic className="w-4 h-4" />} onClick={() => exec('italic')} />
        <ToolBtn icon={<Underline className="w-4 h-4" />} onClick={() => exec('underline')} />
        <div className="w-px h-5 bg-slate-700 mx-1 shrink-0" />
        <ToolBtn icon={<AlignLeft className="w-4 h-4" />} onClick={() => exec('justifyLeft')} />
        <ToolBtn icon={<AlignCenter className="w-4 h-4" />} onClick={() => exec('justifyCenter')} />
        <ToolBtn icon={<AlignRight className="w-4 h-4" />} onClick={() => exec('justifyRight')} />
        <ToolBtn icon={<List className="w-4 h-4" />} onClick={() => exec('insertUnorderedList')} />
        <ToolBtn icon={<Table2 className="w-4 h-4" />} onClick={insertTable} />
      </div>

      {/* Document A4 canvas */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-900/60">
        <div className="mx-auto max-w-[780px] min-h-[calc(100%-1rem)] bg-white text-slate-900 rounded-xl shadow-2xl p-5 sm:p-8">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => setDirty(true)}
            className="talos-doc-editor min-h-[60vh] outline-none text-[15px] leading-relaxed"
            dangerouslySetInnerHTML={{ __html: safeInitialHtml }}
          />
        </div>
      </div>
    </div>
  );
}

function ToolBtn({ icon, onClick }: { icon: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="p-2 rounded-lg text-slate-200 hover:bg-slate-800 active:bg-blue-600/30 shrink-0"
    >
      {icon}
    </button>
  );
}
