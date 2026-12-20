/**
 * FileEngine.ts
 *
 * Enterprise File Engine for OfficeX PPT.
 * Central orchestrator for all file operations.
 * All UI must go through this engine via CommandDispatcher → FileCommandRegistry → FileEngine.
 */

import { FilePermissionEngine } from './FilePermissionEngine';
import { FileStorageEngine, StorageProvider } from './FileStorageEngine';
import { FileRecoveryEngine } from './FileRecoveryEngine';
import { EditorAPI } from '../editorApi';

export interface FileInfo {
  PresentationId: string;
  name: string;
  path: string | null;
  provider: StorageProvider;
  isModified: boolean;
  isReadOnly: boolean;
  isProtected: boolean;
  PPTCount: number;
  pageCount: number;
  charCount: number;
  size: number;
  created: Date;
  modified: Date;
  author: string;
  title: string;
  subject: string;
  keyPPTs: string;
  company: string;
  category: string;
  tags: string[];
}

export type FileEvent =
  | 'file:new' | 'file:opened' | 'file:closed' | 'file:saved'
  | 'file:exported' | 'file:imported' | 'file:renamed' | 'file:deleted'
  | 'file:recovery' | 'version:created' | 'version:restored'
  | 'autosave:triggered' | 'file:error';

class FileEngineImpl {
  private currentFile: FileInfo | null = null;
  private listeners: Map<FileEvent, Array<(data?: any) => void>> = new Map();
  private _docId = `doc_${Date.now()}`;
  private _dataProvider?: (targetPath?: string) => string;
  private _binaryExporter?: (targetPath?: string) => Promise<any>;
  private _onLoad?: (content: any) => void;

  setDataProvider(provider: (targetPath?: string) => string) {
    this._dataProvider = provider;
  }

  setBinaryExporter(exporter: (targetPath?: string) => Promise<any>) {
    this._binaryExporter = exporter;
  }

  setOnLoad(callback: (content: any) => void) {
    this._onLoad = callback;
  }

  // ── Init ────────────────────────────────────────────────────────────

  initialize() {
    // Mark this Presentation as open (crash detection)
    FileRecoveryEngine.markPresentationOpen(this._docId);

    // Enable auto-save
    FileStorageEngine.enableAutoSave(() => {
      this.autoSave();
    });

    this.currentFile = {
      PresentationId: this._docId,
      name: 'Presentation 1',
      path: null,
      provider: 'local',
      isModified: false,
      isReadOnly: false,
      isProtected: false,
      PPTCount: 0,
      pageCount: 1,
      charCount: 0,
      size: 0,
      created: new Date(),
      modified: new Date(),
      author: 'User',
      title: 'Presentation 1',
      subject: '',
      keyPPTs: '',
      company: '',
      category: '',
      tags: [],
    };

    // Check for unrecovered Presentations on startup
    const unrecovered = FileRecoveryEngine.getUnrecoveredPresentations();
    if (unrecovered.length > 0) {
      console.log(`[FileEngine] Found ${unrecovered.length} unrecovered Presentation(s).`);
    }
  }

  dispose() {
    FileStorageEngine.disableAutoSave();
    if (this.currentFile) {
      FileRecoveryEngine.markPresentationClosed(this.currentFile.PresentationId);
    }
  }

  getCurrentFile(): FileInfo | null { return this.currentFile; }

  // ── Event System ────────────────────────────────────────────────────

  on(event: FileEvent, fn: (data?: any) => void): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event)!.push(fn);
    return () => {
      const arr = this.listeners.get(event)!;
      this.listeners.set(event, arr.filter(f => f !== fn));
    };
  }

  private emit(event: FileEvent, data?: any) {
    this.listeners.get(event)?.forEach(fn => fn(data));
  }

  // ── New Presentation ────────────────────────────────────────────────────

  newPresentation(type: 'blank' | 'default' | 'empty' = 'blank') {
    this._docId = `doc_${Date.now()}`;
    this.currentFile = {
      PresentationId: this._docId,
      name: 'Presentation 1',
      path: null,
      provider: 'local',
      isModified: false,
      isReadOnly: false,
      isProtected: false,
      PPTCount: 0,
      pageCount: 1,
      charCount: 0,
      size: 0,
      created: new Date(),
      modified: new Date(),
      author: 'User',
      title: 'Presentation 1',
      subject: '',
      keyPPTs: '',
      company: '',
      category: '',
      tags: [],
    };
    EditorAPI.getLegacy()?.clearPresentation?.();
    if (type === 'default') {
      // Default template might have some predefined styles/text
    } else if (type === 'empty') {
      // Strictly empty
    }
    this.emit('file:new', this.currentFile);
  }

  openWelcomeScreen() {
    // Navigate to welcome screen
    console.log('[FileEngine] Open Welcome Screen');
  }

  // ── Open ────────────────────────────────────────────────────────────

  async openLocal(): Promise<boolean> {
    const path = await FileStorageEngine.showOpenDialog([
      { name: 'PowerPoint Presentations', extensions: ['pptx', 'ppt', 'potx', 'odp', 'txt', 'json'] },
      { name: 'All Files', extensions: ['*'] },
    ]);
    if (!path) return false;
    return this.openFromPath(path);
  }

  async openFromPath(path: string): Promise<boolean> {
    FilePermissionEngine.require('read');
    const result = await FileStorageEngine.readFile(path, 'local');
    if (!result.success || !result.file) {
      this.emit('file:error', result.error);
      return false;
    }
    if (this.currentFile) {
      this.currentFile.name = result.file.name;
      this.currentFile.path = path;
      this.currentFile.modified = result.file.modified;
      this.currentFile.isModified = false;
    } else {
      this.currentFile = {
        PresentationId: `doc_${Date.now()}`,
        name: result.file.name,
        path: path,
        title: result.file.name,
        subject: '',
        keyPPTs: '',
        company: '',
        category: '',
        tags: [],
        size: result.file.size,
        created: new Date(),
        modified: result.file.modified,
        author: 'Tới Tạ',
        PPTCount: 0,
        charCount: 0,
        pageCount: 1,
        isModified: false,
        isReadOnly: false,
        isProtected: false,
        provider: 'local',
      };
    }
    
    // Set text in legacy API / editor canvas
    const contentToSet = result.data !== undefined ? result.data : '';
    if (this._onLoad) {
      this._onLoad(contentToSet);
    } else {
      const legacy = EditorAPI.getLegacy();
      if (legacy?.setContent) {
        legacy.setContent(contentToSet);
      } else if (legacy?.clearPresentation && legacy?.insertTextAtSelection) {
        legacy.clearPresentation();
        legacy.insertTextAtSelection(contentToSet);
      } else if (legacy?.insertTextAtSelection) {
        legacy.insertTextAtSelection(contentToSet);
      }
    }

    FileStorageEngine.addToRecent(result.file);
    this.emit('file:opened', this.currentFile);
    this.emit('file:renamed', this.currentFile);
    return true;
  }

  async openReadOnly(path: string): Promise<boolean> {
    const ok = await this.openFromPath(path);
    if (ok && this.currentFile) {
      this.currentFile.isReadOnly = true;
      FilePermissionEngine.setReadOnly(this.currentFile.PresentationId, true);
    }
    return ok;
  }

  async openAndRepair(): Promise<boolean> {
    const path = await FileStorageEngine.showOpenDialog([
      { name: 'PPT Presentations', extensions: ['pptx', 'ppt', 'ods', 'csv'] },
      { name: 'All Files', extensions: ['*'] },
    ]);
    if (!path) return false;
    console.log(`[FileEngine] Attempting to repair: ${path}`);
    return this.openFromPath(path);
  }

  async openSafe(path: string): Promise<boolean> {
    console.log(`[FileEngine] Opening in safe mode: ${path}`);
    return this.openFromPath(path);
  }

  async openWorkspace(): Promise<boolean> {
    console.log(`[FileEngine] Opening Workspace...`);
    return true; // Stub
  }

  async restoreWorkspace(): Promise<boolean> {
    console.log(`[FileEngine] Restoring Workspace...`);
    return true; // Stub
  }

  async openFolder(): Promise<boolean> {
    console.log(`[FileEngine] Opening Folder...`);
    return true; // Stub
  }

  async openProject(): Promise<boolean> {
    console.log(`[FileEngine] Opening Project...`);
    return true; // Stub
  }

  async restoreAutoRecovery(): Promise<boolean> {
    console.log(`[FileEngine] Restoring Auto Recovery...`);
    return true; // Stub
  }

  async openExample(): Promise<boolean> {
    console.log(`[FileEngine] Opening Example document...`);
    this.newPresentation();
    EditorAPI.getLegacy()?.insertTextAtSelection?.('This is a sample document.');
    return true;
  }

  async openLastPresentation(): Promise<boolean> {
    const recent = FileStorageEngine.getRecentFiles();
    if (recent.length > 0) {
      return this.openFromPath(recent[0].path);
    }
    return false;
  }

  async openStartupPresentation(): Promise<boolean> {
    console.log(`[FileEngine] Opening Startup document...`);
    return this.openLastPresentation();
  }


  // ── Close ────────────────────────────────────────────────────────────

  close(): boolean {
    if (this.currentFile?.isModified) {
      // In a full app, we'd show a save dialog. For now auto-save.
      this.autoSave();
    }
    if (this.currentFile) {
      FileRecoveryEngine.markPresentationClosed(this.currentFile.PresentationId);
      this.emit('file:closed', this.currentFile);
    }
    this.currentFile = null;
    return true;
  }

  closeAll(): boolean {
    return this.close();
  }

  closeWithoutSave(): boolean {
    if (this.currentFile) {
      FileRecoveryEngine.markPresentationClosed(this.currentFile.PresentationId);
      this.emit('file:closed', this.currentFile);
    }
    this.currentFile = null;
    return true;
  }

  async saveAndClose(): Promise<boolean> {
    const saved = await this.save();
    if (saved) {
      return this.close();
    }
    return false;
  }

  // ── Save ────────────────────────────────────────────────────────────

  async save(): Promise<boolean> {
    if (!this.currentFile) {
      this.newPresentation('blank');
    }
    if (!this.currentFile!.path) {
      return this.saveAs();
    }
    FilePermissionEngine.require('write', this.currentFile!.PresentationId);

    const path = this.currentFile!.path!;
    const content = await this.getPresentationExportContent(path);

    const result = await FileStorageEngine.writeFile(path, content, this.currentFile!.provider);
    if (!result.success) {
      this.emit('file:error', result.error);
      return false;
    }

    this.currentFile!.isModified = false;
    this.currentFile!.modified = new Date();
    this.emit('file:saved', this.currentFile!);
    return true;
  }

  async saveAs(): Promise<boolean> {
    if (!this.currentFile) {
      this.newPresentation('blank');
    }
    FilePermissionEngine.require('write');

    const defaultName = this.currentFile?.name || 'Presentation_1.pptx';
    const path = await FileStorageEngine.showSaveDialog(defaultName, [
      { name: 'PPT Presentation', extensions: ['pptx'] },
      { name: 'PDF', extensions: ['pdf'] },
      { name: 'Web Page', extensions: ['html'] },
      { name: 'Markdown', extensions: ['md'] },
      { name: 'All Files', extensions: ['*'] },
    ]);
    if (!path) return false;

    if (path.toLowerCase().endsWith('.pdf')) {
      const pdfOk = await this.tryExportPdf(path);
      if (!pdfOk) {
        this.emit('file:error', 'Xuất PDF thất bại.');
        return false;
      }
      if (this.currentFile) {
        const fileName = path.split(/[\\/]/).pop() ?? path;
        this.currentFile.path = path;
        this.currentFile.name = fileName;
        this.currentFile.title = fileName;
        this.currentFile.isModified = false;
        this.currentFile.modified = new Date();
        this.emit('file:saved', this.currentFile);
        this.emit('file:renamed', this.currentFile);
      }
      return true;
    }

    const content = await this.getPresentationExportContent(path);
    const result = await FileStorageEngine.writeFile(path, content, 'local');
    if (!result.success) {
      this.emit('file:error', result.error);
      return false;
    }

    if (this.currentFile) {
      const fileName = path.split(/[\\/]/).pop() ?? path;
      this.currentFile.path = path;
      this.currentFile.name = fileName;
      this.currentFile.title = fileName;
      this.currentFile.isModified = false;
      this.currentFile.modified = new Date();
      this.emit('file:saved', this.currentFile);
      this.emit('file:renamed', this.currentFile);
    }
    return true;
  }

  async saveCopy(): Promise<boolean> {
    if (!this.currentFile) {
      this.newPresentation('blank');
    }
    const defaultName = `Copy_of_${this.currentFile?.name || 'Presentation_1.pptx'}`;
    const path = await FileStorageEngine.showSaveDialog(defaultName);
    if (!path) return false;
    const content = await this.getPresentationExportContent(path);
    await FileStorageEngine.writeFile(path, content, 'local');
    return true;
  }

  async saveAll(): Promise<void> {
    await this.save();
  }

  async saveIfDirty(): Promise<boolean> {
    if (this.currentFile?.isModified) {
      return this.save();
    }
    return true;
  }

  async saveBackground(): Promise<boolean> {
    // Simulate a non-blocking background save
    this.autoSave();
    return true;
  }

  async saveAsFormat(format: string): Promise<boolean> {
    if (!this.currentFile) return false;
    FilePermissionEngine.require('write');

    const filterMap: Record<string, { name: string; ext: string }> = {
      pdf:      { name: 'PDF Presentation', ext: 'pdf' },
      pptx:     { name: 'PowerPoint Presentation', ext: 'pptx' },
      ppt:      { name: 'PowerPoint 97-2003 (PPTX Compatible)', ext: 'pptx' },
      potx:     { name: 'PowerPoint Template', ext: 'potx' },
      html:     { name: 'HTML Presentation', ext: 'html' },
      markdown: { name: 'Markdown', ext: 'md' },
      txt:      { name: 'Plain Text', ext: 'txt' },
      json:     { name: 'Talos Presentation JSON', ext: 'json' },
    };
    
    const filter = filterMap[format];
    if (!filter) return false;

    const path = await FileStorageEngine.showSaveDialog(
      this.currentFile.name.replace(/\.[^/.]+$/, "") + "." + filter.ext,
      [{ name: filter.name, extensions: [filter.ext] }]
    );
    
    if (!path) return false;

    if (format === 'pdf') {
      const pdfOk = await this.tryExportPdf(path);
      if (!pdfOk) {
        this.emit('file:error', 'Xuất PDF thất bại.');
        return false;
      }
      this.currentFile.path = path;
      this.currentFile.name = path.split(/[\\/]/).pop() ?? path;
      this.currentFile.isModified = false;
      this.currentFile.modified = new Date();
      this.emit('file:saved', this.currentFile);
      return true;
    }

    const content = await this.getPresentationExportContent(path);
    const result = await FileStorageEngine.writeFile(path, content, 'local');
    if (!result.success) {
      this.emit('file:error', result.error);
      return false;
    }

    this.currentFile.path = path;
    this.currentFile.name = path.split(/[\\/]/).pop() ?? path;
    this.currentFile.isModified = false;
    this.currentFile.modified = new Date();
    this.emit('file:saved', this.currentFile);
    return true;
  }

  async saveVersion(label?: string, comment?: string): Promise<void> {
    if (!this.currentFile) return;
    const content = this.getPresentationContent();
    const version = FileRecoveryEngine.createVersion(this.currentFile.PresentationId, content, label, comment);
    this.emit('version:created', version);
  }

  private async autoSave() {
    if (!this.currentFile || !this.currentFile.isModified) return;
    const content = this.getPresentationContent();
    FileRecoveryEngine.saveRecoveryPoint(
      this.currentFile.PresentationId,
      this.currentFile.name,
      content,
      'autosave'
    );
    this.emit('autosave:triggered', this.currentFile);
    console.log('[FileEngine] Auto-saved recovery point.');
  }

  markModified() {
    if (this.currentFile) this.currentFile.isModified = true;
  }

  // ── Export ──────────────────────────────────────────────────────────

  async exportAs(format: string): Promise<boolean> {
    if (!this.currentFile) return false;
    FilePermissionEngine.require('export');

    const filterMap: Record<string, { name: string; ext: string }> = {
      pdf:      { name: 'PDF Presentation', ext: 'pdf' },
      pptx:     { name: 'PowerPoint Presentation', ext: 'pptx' },
      html:     { name: 'HTML Presentation', ext: 'html' },
      markdown: { name: 'Markdown', ext: 'md' },
      txt:      { name: 'Plain Text', ext: 'txt' },
      xml:      { name: 'XML Presentation', ext: 'xml' },
      json:     { name: 'JSON', ext: 'json' },
      png:      { name: 'PNG Slide Image', ext: 'png' },
      jpg:      { name: 'JPEG Slide Image', ext: 'jpg' },
    };

    const fmtKey = format.toLowerCase();
    const filter = filterMap[fmtKey] || { name: `${fmtKey.toUpperCase()} File`, ext: fmtKey };

    const path = await FileStorageEngine.showSaveDialog(
      `${this.currentFile.name.replace(/\.[^/.]+$/, '')}.${filter.ext}`,
      [{ name: filter.name, extensions: [filter.ext] }]
    );
    if (!path) return false;

    if (fmtKey === 'pdf') {
      const pdfOk = await this.tryExportPdf(path);
      if (!pdfOk) {
        this.emit('file:error', 'Xuất PDF thất bại.');
        return false;
      }
      this.emit('file:exported', { path, format: fmtKey });
      return true;
    }

    if (fmtKey === 'xml') {
      const xml = this.buildXmlExport();
      const result = await FileStorageEngine.writeFile(path, xml, 'local');
      if (result.success) this.emit('file:exported', { path, format: fmtKey });
      return result.success;
    }

    if (fmtKey === 'png' || fmtKey === 'jpg') {
      const dataUrl = await this.renderCurrentSlideToImage(fmtKey === 'png' ? 'image/png' : 'image/jpeg');
      if (!dataUrl) return false;
      const base64 = dataUrl.split(',')[1] || '';
      const result = await FileStorageEngine.writeFile(path, { isBinary: true, base64, fileType: fmtKey }, 'local');
      if (!result.success) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = path.split(/[\\/]/).pop() || `slide.${filter.ext}`;
        a.click();
      }
      this.emit('file:exported', { path, format: fmtKey });
      return true;
    }

    const content = await this.getPresentationExportContent(path);
    const result = await FileStorageEngine.writeFile(path, content, 'local');
    if (result.success) this.emit('file:exported', { path, format: fmtKey });
    return result.success;
  }

  private buildXmlExport(): string {
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    try {
      const raw = this.getPresentationContent();
      const pres = JSON.parse(raw);
      const slides = Array.isArray(pres?.slides) ? pres.slides : [];
      const slidesXml = slides.map((sl: any, idx: number) => {
        const shapes = Array.isArray(sl?.shapes) ? sl.shapes : [];
        const shapesXml = shapes
          .map(
            (sh: any) =>
              `      <Shape id="${esc(sh.id)}" type="${esc(sh.type)}" x="${Number(sh.x) || 0}" y="${Number(sh.y) || 0}" width="${Number(sh.width) || 0}" height="${Number(sh.height) || 0}">${esc(sh.content || '')}</Shape>`
          )
          .join('\n');
        return `    <Slide index="${idx + 1}" id="${esc(sl.id)}" background="${esc(sl.background || '#ffffff')}">\n      <Notes>${esc(sl.notes || '')}</Notes>\n${shapesXml}\n    </Slide>`;
      }).join('\n');
      return `<?xml version="1.0" encoding="UTF-8"?>\n<Presentation title="${esc(this.currentFile?.name || 'Presentation')}" width="${Number(pres?.slideWidth) || 960}" height="${Number(pres?.slideHeight) || 540}">\n  <Slides>\n${slidesXml}\n  </Slides>\n</Presentation>`;
    } catch {
      return `<?xml version="1.0" encoding="UTF-8"?>\n<Presentation title="${esc(this.currentFile?.name || 'Presentation')}" />`;
    }
  }

  private async renderCurrentSlideToImage(mimeType: 'image/png' | 'image/jpeg'): Promise<string | null> {
    try {
      const raw = this.getPresentationContent();
      const pres = JSON.parse(raw);
      const activeId = pres?.activeSlideId;
      const slide = (pres?.slides || []).find((s: any) => s.id === activeId) || pres?.slides?.[0];
      const w = Number(pres?.slideWidth) || 960;
      const h = Number(pres?.slideHeight) || 540;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = slide?.background && !String(slide.background).includes('gradient') ? slide.background : '#1e293b';
      ctx.fillRect(0, 0, w, h);

      if (slide?.background && String(slide.background).includes('gradient')) {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(1, '#312e81');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      const shapes = Array.isArray(slide?.shapes) ? slide.shapes : [];
      for (const sh of shapes) {
        const x = Number(sh.x) || 0;
        const y = Number(sh.y) || 0;
        const sw = Number(sh.width) || 120;
        const shh = Number(sh.height) || 60;
        const fmt = sh.format || {};
        if (fmt.fillColor && fmt.fillColor !== 'transparent') {
          ctx.fillStyle = fmt.fillColor;
          ctx.fillRect(x, y, sw, shh);
        }
        if (fmt.borderColor && fmt.borderColor !== 'transparent' && (fmt.borderWidth || 0) > 0) {
          ctx.strokeStyle = fmt.borderColor;
          ctx.lineWidth = fmt.borderWidth || 1;
          ctx.strokeRect(x, y, sw, shh);
        }
        if (sh.content) {
          const fs = Number(fmt.fontSize) || 18;
          ctx.fillStyle = fmt.color || '#0f172a';
          ctx.font = `${fmt.bold ? 'bold ' : ''}${fs}px ${fmt.fontFamily || 'Segoe UI'}, sans-serif`;
          const lines = String(sh.content).split('\n');
          lines.forEach((line, li) => {
            ctx.fillText(line.slice(0, 90), x + 10, y + fs + 10 + li * (fs * 1.35));
          });
        }
      }
      return canvas.toDataURL(mimeType, 0.92);
    } catch {
      return null;
    }
  }

  // ── Import ──────────────────────────────────────────────────────────

  async importFrom(format: string): Promise<boolean> {
    FilePermissionEngine.require('import');

    const filterMap: Record<string, { name: string; extensions: string[] }> = {
      docx:     { name: 'PPT Presentation', extensions: ['docx', 'doc'] },
      odt:      { name: 'OpenPresentation Text', extensions: ['odt'] },
      rtf:      { name: 'Rich Text Format', extensions: ['rtf'] },
      html:     { name: 'HTML Presentation', extensions: ['html', 'htm'] },
      markdown: { name: 'Markdown', extensions: ['md', 'markdown'] },
      txt:      { name: 'Plain Text', extensions: ['txt'] },
      xml:      { name: 'XML Presentation', extensions: ['xml'] },
      json:     { name: 'JSON', extensions: ['json'] },
      pdf:      { name: 'PDF Presentation', extensions: ['pdf'] },
    };

    const filter = filterMap[format];
    const path = await FileStorageEngine.showOpenDialog(filter ? [filter] : undefined);
    if (!path) return false;

    // Special handling for PDF: use IPC pdf:extractText first, then fixed pdfjsLib.getDocument fallback
    if (format === 'pdf') {
      try {
        let extractedText = '';

        // 1. Primary: Electron IPC pdf:extractText
        const api = (window as any).electronAPI;
        const ipc = (window as any).ipc || api;
        try {
          if (api?.pdf?.extractText) {
            extractedText = String((await api.pdf.extractText(path)) || '');
          } else if (ipc?.invoke) {
            extractedText = String((await ipc.invoke('pdf:extractText', path)) || '');
          }
        } catch {}

        // 2. Fallback: PDF.js (note: getDocument, NOT getPresentation!)
        if (!extractedText.trim()) {
          const cached = (FileStorageEngine as any)._browserFileCache?.get(path);
          const file: File | null = cached?.file || null;
          if (file) {
            const pdfjsLib = await this._loadPdfJs();
            if (pdfjsLib?.getDocument) {
              const arrayBuffer = await file.arrayBuffer();
              const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
              const pageTexts: string[] = [];
              for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const content = await page.getTextContent();
                const pageText = content.items.map((item: any) => item.str).join(' ').trim();
                if (pageText) pageTexts.push(pageText);
              }
              extractedText = pageTexts.join('\n\n');
            }
          }
        }

        if (extractedText.trim()) {
          // Split extracted text into clean slides
          const chunks = extractedText
            .split(/\n{2,}|\f+/)
            .map(c => c.trim())
            .filter(Boolean);
          const slideChunks = chunks.length > 0 ? chunks : [extractedText.trim()];
          const detailSlides = slideChunks.slice(0, 20).map((chunk, idx) => {
            const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean);
            const title = (lines[0] || `Trang ${idx + 1}`).slice(0, 90);
            const body = lines.slice(1).join('\n') || (lines.length === 1 ? '' : chunk);
            return { title, body };
          });

          // Dispatch custom event so PPTApp can create real slides cleanly
          document.dispatchEvent(new CustomEvent('officex:import-pdf-slides', { detail: { slides: detailSlides, fileName: path.split(/[\\/]/).pop() || 'PDF' } }));
          this.emit('file:imported', { path, format });
          return true;
        }

        alert('Không thể đọc nội dung file PDF này. Vui lòng thử file PDF khác hoặc chuyển đổi sang .pptx trước.');
        return false;
      } catch (err: any) {
        console.error('PDF import error:', err);
        alert('Lỗi khi đọc file PDF: ' + (err?.message || 'Unknown error'));
        return false;
      }
    }

    // For non-PDF formats, read as text normally
    const result = await FileStorageEngine.readFile(path, 'local');
    if (!result.success) {
      this.emit('file:error', result.error);
      return false;
    }

    if (result.data) {
      EditorAPI.getLegacy()?.insertTextAtSelection?.(result.data);
    }
    this.emit('file:imported', { path, format });
    return true;
  }

  /** Dynamically load PDF.js from CDN */
  private async _loadPdfJs(): Promise<any> {
    try {
      if ((window as any).pdfjsLib) return (window as any).pdfjsLib;
      return await new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
        script.onload = () => {
          const lib = (window as any).pdfjsLib;
          if (lib) lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          resolve(lib || null);
        };
        script.onerror = () => resolve(null);
        document.head.appendChild(script);
      });
    } catch {
      return null;
    }
  }

  // ── Print ────────────────────────────────────────────────────────────

  print(): void {
    FilePermissionEngine.require('print');
    document.dispatchEvent(new CustomEvent('officex:open-print-menu'));
    this.emit('file:exported', { format: 'print' });
  }

  // ── Exit ─────────────────────────────────────────────────────────────
  private exitHandler: (() => void | Promise<void>) | null = null;

  setExitHandler(cb: (() => void | Promise<void>) | null): void {
    this.exitHandler = cb;
  }

  async exit(): Promise<void> {
    if (this.exitHandler) {
      await this.exitHandler();
      return;
    }
    if (this.currentFile?.isModified) {
      const saved = await this.save();
      if (!saved) return;
    }
    const ipc = (window as any).ipc;
    if (ipc) {
      await ipc.invoke('window-close');
    }
  }

  async forceExit(): Promise<void> {
    const ipc = (window as any).ipc;
    if (ipc) {
      await ipc.invoke('window-close');
    }
  }

  async saveAllAndExit(): Promise<void> {
    await this.saveAll();
    return this.exit();
  }

  // ── File Operations ──────────────────────────────────────────────────

  async rename(newName: string): Promise<boolean> {
    if (!this.currentFile) return false;
    FilePermissionEngine.require('rename', this.currentFile.PresentationId);
    const old = this.currentFile.name;
    this.currentFile.name = newName;
    this.currentFile.title = newName;
    this.emit('file:renamed', { old, newName });
    return true;
  }

  async duplicate(): Promise<boolean> {
    if (!this.currentFile) return false;
    return this.saveCopy();
  }

  async revealInExplorer(): Promise<void> {
    if (this.currentFile?.path) {
      await FileStorageEngine.revealInExplorer(this.currentFile.path);
    }
  }

  // ── Properties ──────────────────────────────────────────────────────

  updateProperties(props: Partial<Pick<FileInfo, 'title' | 'author' | 'subject' | 'keyPPTs' | 'company' | 'category' | 'tags' | 'path' | 'name'>>) {
    if (this.currentFile) {
      Object.assign(this.currentFile, props);
      this.emit('file:renamed', this.currentFile);
    }
  }

  getFileInfo(): FileInfo | null {
    if (!this.currentFile) return null;
    const text = this.getPresentationContent() || EditorAPI.getLegacy()?.getSelectedText?.() || '';
    let slideCount = this.currentFile.pageCount || 1;
    let plain = text;
    if (text.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed?.slides)) {
          slideCount = parsed.slides.length;
          plain = parsed.slides.flatMap((s: any) => (s.shapes || []).map((sh: any) => sh.content || '')).join(' ');
        }
      } catch {}
    }
    return {
      ...this.currentFile,
      pageCount: slideCount,
      PPTCount: plain ? plain.split(/\s+/).filter(Boolean).length : 0,
      charCount: plain ? plain.length : 0,
    };
  }

  // ── Security ─────────────────────────────────────────────────────────

  setReadOnly(enabled: boolean) {
    if (!this.currentFile) return;
    this.currentFile.isReadOnly = enabled;
    FilePermissionEngine.setReadOnly(this.currentFile.PresentationId, enabled);
  }

  setProtected(enabled: boolean) {
    if (!this.currentFile) return;
    this.currentFile.isProtected = enabled;
    FilePermissionEngine.setProtected(this.currentFile.PresentationId, enabled);
  }

  // ── Auto Save Config ─────────────────────────────────────────────────

  enableAutoSave() { FileStorageEngine.enableAutoSave(() => this.autoSave()); }
  disableAutoSave() { FileStorageEngine.disableAutoSave(); }
  setAutoSaveInterval(ms: number) { FileStorageEngine.setAutoSaveInterval(ms); }
  isAutoSaveEnabled() { return FileStorageEngine.isAutoSaveEnabled(); }

  // ── Version / Recovery ───────────────────────────────────────────────

  getVersions() {
    return this.currentFile ? FileRecoveryEngine.getVersions(this.currentFile.PresentationId) : [];
  }

  async restoreVersion(versionId: string): Promise<boolean> {
    const ver = FileRecoveryEngine.getVersion(versionId);
    if (!ver) return false;
    if (this._onLoad) {
      await this._onLoad(ver.content);
    } else {
      EditorAPI.getLegacy()?.insertTextAtSelection?.(ver.content);
    }
    this.emit('version:restored', ver);
    return true;
  }

  getRecoveryPoints() {
    return this.currentFile ? FileRecoveryEngine.getRecoveryPoints(this.currentFile.PresentationId) : [];
  }

  async restoreRecoveryPoint(id: string): Promise<boolean> {
    const points = this.getRecoveryPoints();
    const point = points.find(p => p.id === id);
    if (!point) return false;
    if (this._onLoad) {
      await this._onLoad(point.content);
    } else {
      EditorAPI.getLegacy()?.insertTextAtSelection?.(point.content);
    }
    this.emit('file:recovery', point);
    return true;
  }

  // ── Helpers ──────────────────────────────────────────────────────────

  getPresentationContent(targetPath?: string): string {
    if (this._dataProvider) {
      return this._dataProvider(targetPath || this.currentFile?.path || '');
    }
    const legacy = EditorAPI.getLegacy();
    if (legacy?.getFullPresentationText) {
      return legacy.getFullPresentationText();
    }
    return legacy?.getSelectedText?.() ?? '';
  }

  async getPresentationExportContent(targetPath?: string): Promise<any> {
    const target = (targetPath || this.currentFile?.path || '').toLowerCase();
    if ((target.endsWith('.pptx') || target.endsWith('.ppt') || target.endsWith('.potx')) && this._binaryExporter) {
      return await this._binaryExporter(targetPath);
    }
    return this.getPresentationContent(targetPath);
  }

  private async tryExportPdf(targetPath: string): Promise<boolean> {
    const html = this.getPresentationContent(targetPath.replace(/\.pdf$/i, '.html'));
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc?.invoke) {
      const res = await ipc.invoke('pdf:exportHtml', { outputPath: targetPath, html, orientation: 'landscape' }).catch(() => null);
      if (res && typeof res === 'object' ? Boolean(res.success) : Boolean(res)) return true;
    }
    return false;
  }

  getPagesData(): { doc: any, layout: any, pages: any[] } | null {
    const legacy = EditorAPI.getLegacy();
    return legacy?.getPagesData?.() || null;
  }
}

export const FileEngine = new FileEngineImpl();
