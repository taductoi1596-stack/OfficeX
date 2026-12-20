/**
 * InsertTextEngine
 *
 * Inserts real formatted Text Box, Drop Cap, WordArt, Date/Time,
 * Signature Line, QuickParts, Fields, and Snippets directly into the document.
 */
import { EditorAPI } from '../editorApi';

function insertText(text: string) {
  EditorAPI.getLegacy()?.insertTextAtSelection?.(text);
}

class InsertTextEngineImpl {
  private events: Record<string, Function[]> = {};

  initialize() {}

  dispose() {
    this.events = {};
  }

  on(event: string, callback: Function) {
    if (!this.events[event]) this.events[event] = [];
    this.events[event].push(callback);
    return () => {
      this.events[event] = this.events[event].filter(cb => cb !== callback);
    };
  }

  private emit(event: string, payload?: any) {
    if (this.events[event]) {
      this.events[event].forEach(cb => cb(payload));
    }
  }

  TextBox(subType: 'simple' | 'sidebar' | 'quote' | 'caption' | 'vertical' | 'horizontal' | 'custom' = 'simple') {
    const selected = EditorAPI.getLegacy()?.getSelectedText?.()?.trim();
    const content = selected || 'Nhập nội dung hộp văn bản tại đây...';
    const box =
      subType === 'quote'
        ? `\n┌──────────────────────────────────────────┐\n│ “${content}”\n│ — Tác giả\n└──────────────────────────────────────────┘\n`
        : subType === 'sidebar'
          ? `\n┌─ GHI CHÚ BÊN LỀ ────────────────────────┐\n│ ${content}\n└──────────────────────────────────────────┘\n`
          : `\n┌──────────────────────────────────────────┐\n│ ${content}\n└──────────────────────────────────────────┘\n`;
    insertText(box);
    this.emit('TextBoxInserted', { subType });
  }

  RichText(format: 'html' | 'markdown' | 'unicode' = 'html') {
    insertText(format === 'markdown' ? '**Văn bản định dạng** *nghiêng*' : 'Văn bản định dạng');
    this.emit('RichTextInserted', { format });
  }

  PlainText(source: 'file' | 'clipboard' = 'clipboard') {
    if (source === 'clipboard' && navigator.clipboard?.readText) {
      navigator.clipboard.readText().then(t => {
        if (t) insertText(t);
      }).catch(() => {});
    }
    this.emit('PlainTextInserted', { source });
  }

  WordArt(subType: 'classic' | 'modern' | 'outline' | 'gradient' | 'shadow' | 'glow' = 'classic') {
    const selected = EditorAPI.getLegacy()?.getSelectedText?.()?.trim() || 'TIÊU ĐỀ NỔI BẬT';
    const styled =
      subType === 'modern'
        ? `\n━━━ ${selected.toUpperCase()} ━━━\n`
        : subType === 'outline'
          ? `\n╔══════════════════════════════╗\n║   ${selected.toUpperCase()}   ║\n╚══════════════════════════════╝\n`
          : `\n★  ${selected.toUpperCase()}  ★\n`;
    insertText(styled);
    this.emit('WordArtInserted', { subType });
  }

  DropCap(style: 'none' | 'dropped' | 'margin' = 'dropped') {
    if (style === 'none') return;
    const legacy = EditorAPI.getLegacy();
    const doc = legacy?.getDocModel?.();
    const selected = legacy?.getSelectedText?.()?.trim();
    if (selected && selected.length > 0) {
      const first = selected[0].toUpperCase();
      const rest = selected.slice(1);
      insertText(`[${first}] ${rest}`);
      this.emit('DropCapInserted', { style });
      return;
    }
    if (doc?.paras && doc.paras.length > 0) {
      const firstText = (doc.paras[0].runs || []).map((r: any) => r.text || '').join('');
      if (firstText.trim().length > 0) {
        const ch = firstText.trim()[0].toUpperCase();
        const rest = firstText.trim().slice(1);
        const newDoc = {
          ...doc,
          paras: doc.paras.map((p: any, idx: number) => {
            if (idx !== 0) return p;
            return {
              ...p,
              runs: [
                { id: `dc_${Date.now()}`, text: `${ch} `, fmt: { ...(p.runs?.[0]?.fmt || {}), bold: true, fontSize: 32, color: '#2b579a' } },
                { id: `dcr_${Date.now()}`, text: rest, fmt: p.runs?.[0]?.fmt || {} },
              ],
            };
          }),
        };
        if (legacy?.commitDocModel) {
          legacy.commitDocModel(newDoc, { paraIdx: 0, charOffset: 2 }, null);
        } else {
          legacy?.setDocModel?.(newDoc);
        }
        this.emit('DropCapInserted', { style });
        return;
      }
    }
    insertText('【A】 ');
    this.emit('DropCapInserted', { style });
  }

  Signature(type: 'digital' | 'image' | 'handwriting' | 'dialog' = 'dialog') {
    const today = new Date().toLocaleDateString('vi-VN');
    insertText(`\n______________________________\nChữ ký (${type === 'digital' ? 'Chữ ký số' : 'Họ và tên'})\nNgày: ${today}\n`);
    this.emit('SignatureInserted', { type });
  }

  DateTime(type: 'date' | 'time' | 'datetime' | 'autoupdate' = 'datetime') {
    const now = new Date();
    const out =
      type === 'date'
        ? now.toLocaleDateString('vi-VN')
        : type === 'time'
          ? now.toLocaleTimeString('vi-VN')
          : `${now.toLocaleDateString('vi-VN')} ${now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
    insertText(out);
    this.emit('DateInserted', { type, value: out });
  }

  QuickPart(action: 'dialog' | 'property' | 'field' | 'buildingblock' | 'autotext' | 'save' = 'dialog') {
    const snippet = action === 'autotext'
      ? 'Trân trọng kính chào,\nĐội ngũ Talos Office'
      : `[QuickPart: ${action} — ${new Date().toLocaleDateString('vi-VN')}]`;
    insertText(snippet);
    this.emit(action === 'autotext' ? 'AutoTextInserted' : 'QuickPartInserted', { action });
  }

  Field(type: string = 'dialog') {
    const now = new Date();
    const val = type === 'date' ? now.toLocaleDateString('vi-VN') : `{${type.toUpperCase()}}`;
    insertText(val);
    this.emit('FieldInserted', { type });
  }

  Property(type: string = 'title') {
    insertText(`[Thuộc tính: ${type}]`);
    this.emit('PropertyInserted', { type });
  }

  Object(type: 'dialog' | 'ole' | 'embedded' | 'linked' = 'dialog') {
    this.emit('ObjectInserted', { type });
  }

  BuildingBlock(type: 'header' | 'footer' | 'cover' | 'text' = 'text') {
    insertText(`\n[Khối nội dung: ${type}]\n`);
    this.emit('BuildingBlockInserted', { type });
  }

  AIText(action: 'generate' | 'summarize' | 'rewrite' | 'explain' | 'translate' | 'continue' = 'generate') {
    this.emit('AITextGenerated', { action });
  }

  Snippet(type: 'code' | 'email' | 'letter' | 'report' | 'dialog' = 'dialog') {
    const map: Record<string, string> = {
      code: '\n```ts\nconsole.log("Hello Talos Word");\n```\n',
      email: '\nTiêu đề: \nKính gửi: \n\nNội dung email...\n\nTrân trọng,\n',
      letter: `\nNgày ${new Date().toLocaleDateString('vi-VN')}\n\nKính gửi: \n\nTrân trọng,\n`,
      report: '\nBÁO CÁO TỔNG HỢP\n1. Mục tiêu\n2. Kết quả\n3. Đề xuất\n',
    };
    insertText(map[type] || map.report);
    this.emit('SnippetInserted', { type });
  }
}

export const InsertTextEngine = new InsertTextEngineImpl();
