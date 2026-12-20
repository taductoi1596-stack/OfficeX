/**
 * InsertObjectEngine
 *
 * Inserts real File Attachment chips into the document via file picker,
 * plus handles object/OLE/document insertion actions.
 */
import { EditorAPI } from '../editorApi';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

class InsertObjectEngineImpl {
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

  private pickAndInsertFileChip(label = 'Đính kèm') {
    const input = document.createElement('input');
    input.type = 'file';
    input.onchange = (e: any) => {
      const file: File | undefined = e.target?.files?.[0];
      if (!file) return;
      const chip = `[📎 ${label}: ${file.name} (${formatBytes(file.size)}) — ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}]`;
      EditorAPI.getLegacy()?.insertTextAtSelection?.(` ${chip} `);
      this.emit('ObjectInserted', { name: file.name, size: file.size, type: file.type });
    };
    input.click();
  }

  Object(action: string = 'dialog') {
    this.pickAndInsertFileChip('File');
    this.emit('ObjectAction', { action });
  }

  OLE(action: string = 'dialog') {
    if (action === 'activate') this.emit('OLEActivated');
    else if (action === 'update') this.emit('OLEUpdated');
    else this.pickAndInsertFileChip('OLE');
  }

  OfficeDocument(type: string) {
    EditorAPI.getLegacy()?.insertTextAtSelection?.(` [📄 Tài liệu ${type}] `);
    this.emit('ObjectInserted', { format: 'office', type });
  }

  Document(type: string) {
    this.pickAndInsertFileChip(type.toUpperCase());
  }

  CAD(type: string) {
    this.pickAndInsertFileChip(type.toUpperCase());
  }

  Archive(type: string) {
    this.pickAndInsertFileChip(type.toUpperCase());
  }

  ActiveX(type: string) {
    EditorAPI.getLegacy()?.insertTextAtSelection?.(` [⚙ Control: ${type}] `);
    this.emit('ObjectInserted', { format: 'activex', type });
  }

  Link(action: 'update' | 'break' | 'refresh' | 'repair') {
    if (action === 'break') this.emit('LinkBroken');
    else this.emit('ObjectUpdated', { action });
  }

  Edit(action: 'open' | 'edit' | 'rename' | 'replace' | 'delete' | 'duplicate' | 'convert') {
    if (action === 'delete') this.emit('ObjectDeleted');
    else if (action === 'convert') this.emit('ObjectConverted');
    else if (action === 'open') this.emit('ObjectOpened');
    else this.emit('ObjectUpdated', { action });
  }

  Display(action: 'icon' | 'preview' | 'thumbnail' | 'full') {
    this.emit('ObjectUpdated', { action });
  }

  Security(action: 'lock' | 'unlock' | 'readonly' | 'permission') {
    this.emit('ObjectUpdated', { action });
  }

  AI(action: 'summarize' | 'extract' | 'describe' | 'convert' | 'classify') {
    if (action === 'extract') this.emit('AIExtractCompleted');
  }
}

export const InsertObjectEngine = new InsertObjectEngineImpl();
