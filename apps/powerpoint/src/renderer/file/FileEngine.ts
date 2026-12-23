/**
 * FileEngine.ts
 *
 * Enterprise File Engine for OfficeX PPT.
 * Central orchestrator for all file operations.
 * All UI must go through this engine via CommandDispatcher → FileCommandRegistry → FileEngine.
 */

import JSZip from 'jszip';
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
  cloudDocId?: string | null;
  cloudUpdatedAt?: string | null;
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
  private _onLoad?: (content: any) => void | Promise<void>;

  setDataProvider(provider: (targetPath?: string) => string) {
    this._dataProvider = provider;
  }

  setBinaryExporter(exporter: (targetPath?: string) => Promise<any>) {
    this._binaryExporter = exporter;
  }

  setOnLoad(callback: (content: any) => void | Promise<void>) {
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
      await this._onLoad(contentToSet);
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
      // Do NOT overwrite currentFile.path with .pdf so Ctrl+S keeps saving the presentation cleanly
      this.emit('file:exported', { path, format: 'pdf' });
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
      // Do NOT overwrite currentFile.path with .pdf
      this.emit('file:exported', { path, format: 'pdf' });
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
      const raw = this.getPresentationContent('presentation.json');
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

  private drawCanvasGradient(ctx: CanvasRenderingContext2D, cssBg: string, x: number, y: number, w: number, h: number): boolean {
    const colors = Array.from(cssBg.matchAll(/(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))/g)).map(m => m[0]);
    if (colors.length < 2) return false;
    const angleMatch = cssBg.match(/(-?\d+(?:\.\d+)?)deg/i);
    const angleDeg = angleMatch ? Number(angleMatch[1]) : 135;
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const halfLen = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * halfLen,
      cy - Math.sin(rad) * halfLen,
      cx + Math.cos(rad) * halfLen,
      cy + Math.sin(rad) * halfLen
    );
    colors.forEach((col, i) => {
      try {
        grad.addColorStop(i / Math.max(1, colors.length - 1), col);
      } catch {}
    });
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    return true;
  }

  private loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      if (!/^data:/i.test(src)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  private wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const out: string[] = [];
    const safeMax = Math.max(40, maxWidth);
    const paragraphs = String(text || '').split('\n');
    for (const para of paragraphs) {
      if (!para) {
        out.push('');
        continue;
      }
      const words = para.split(/(\s+)/);
      let line = '';
      for (const word of words) {
        const test = line + word;
        if (ctx.measureText(test).width > safeMax && line.trim()) {
          out.push(line.trimEnd());
          line = word.trimStart();
        } else {
          line = test;
        }
      }
      out.push(line.trimEnd());
    }
    return out;
  }

  private async renderCurrentSlideToImage(
    mimeType: 'image/png' | 'image/jpeg',
    skipExternalImages = false,
    slideIndex?: number
  ): Promise<string | null> {
    try {
      const raw = this.getPresentationContent('presentation.json');
      const pres = JSON.parse(raw);
      const slides = Array.isArray(pres?.slides) ? pres.slides : [];
      const activeId = pres?.activeSlideId;
      const slide =
        typeof slideIndex === 'number' && slideIndex >= 0 && slideIndex < slides.length
          ? slides[slideIndex]
          : slides.find((s: any) => s.id === activeId) || slides[0];
      const w = Number(pres?.slideWidth) || 960;
      const h = Number(pres?.slideHeight) || 540;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      // Slide background (solid or linear-gradient)
      const bg = String(slide?.background || '#ffffff').trim();
      if (bg.includes('gradient')) {
        if (!this.drawCanvasGradient(ctx, bg, 0, 0, w, h)) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
      } else {
        ctx.fillStyle = bg || '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }

      const shapes = Array.isArray(slide?.shapes)
        ? [...slide.shapes].sort((a: any, b: any) => (a?.format?.zIndex || 0) - (b?.format?.zIndex || 0))
        : [];
      for (const sh of shapes) {
        const x = Number(sh.x) || 0;
        const y = Number(sh.y) || 0;
        const sw = Number(sh.width) || 120;
        const shh = Number(sh.height) || 60;
        const fmt = sh.format || {};

        ctx.save();
        if (fmt.opacity !== undefined) {
          ctx.globalAlpha = Math.max(0, Math.min(1, Number(fmt.opacity)));
        }
        if (fmt.rotation) {
          ctx.translate(x + sw / 2, y + shh / 2);
          ctx.rotate((Number(fmt.rotation) * Math.PI) / 180);
          ctx.translate(-(x + sw / 2), -(y + shh / 2));
        }

        // Fill (gradient or solid)
        if (fmt.fillGradient && String(fmt.fillGradient).includes('gradient')) {
          this.drawCanvasGradient(ctx, String(fmt.fillGradient), x, y, sw, shh);
        } else if (fmt.fillColor && fmt.fillColor !== 'transparent') {
          ctx.fillStyle = fmt.fillColor;
          ctx.fillRect(x, y, sw, shh);
        }

        // Border
        if (fmt.borderColor && fmt.borderColor !== 'transparent' && (fmt.borderWidth || 0) > 0) {
          ctx.strokeStyle = fmt.borderColor;
          ctx.lineWidth = Number(fmt.borderWidth) || 1;
          ctx.strokeRect(x, y, sw, shh);
        }

        // Image shape
        if (sh.type === 'image' && sh.imageUrl) {
          const imgUrlStr = String(sh.imageUrl);
          if (skipExternalImages && !imgUrlStr.startsWith('data:')) {
            ctx.restore();
            continue;
          }
          try {
            const img = await this.loadImageForCanvas(imgUrlStr);
            if (img && img.naturalWidth > 0) {
              const imgRatio = img.naturalWidth / img.naturalHeight;
              const boxRatio = sw / Math.max(1, shh);
              let dw = sw;
              let dh = shh;
              let dx = x;
              let dy = y;
              if (imgRatio > boxRatio) {
                dh = sw / imgRatio;
                dy = y + (shh - dh) / 2;
              } else {
                dw = shh * imgRatio;
                dx = x + (sw - dw) / 2;
              }
              ctx.drawImage(img, dx, dy, dw, dh);
            }
          } catch {}
          ctx.restore();
          continue;
        }

        // Chart shapes (bar / area / line / pie)
        if (String(sh.type).startsWith('chart-') && sh.chartData) {
          const cd = sh.chartData;
          const allSeries: Array<{ name: string; values: number[]; color?: string }> =
            Array.isArray(cd.series) ? cd.series.filter((s: any) => Array.isArray(s?.values) && s.values.length > 0) : [];
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, y, sw, shh);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, sw, shh);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 12px Segoe UI, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(String(cd.title || allSeries[0]?.name || 'Biểu đồ'), x + 10, y + 18, Math.max(20, sw - 20));
          const palette = ['#0284c7', '#f97316', '#10b981', '#8b5cf6', '#eab308', '#ec4899'];
          if (sh.type === 'chart-pie' && allSeries[0]) {
            const vals = allSeries[0].values.slice(0, 6).map(v => Math.max(0, Number(v) || 0));
            const total = Math.max(1, vals.reduce((a, b) => a + b, 0));
            const cxPie = x + Math.min(sw * 0.35, shh * 0.5);
            const cyPie = y + shh * 0.56;
            const rad = Math.max(14, Math.min(sw * 0.25, shh * 0.32));
            let ang = -Math.PI / 2;
            vals.forEach((v, vi) => {
              const slice = (v / total) * Math.PI * 2;
              ctx.beginPath();
              ctx.moveTo(cxPie, cyPie);
              ctx.arc(cxPie, cyPie, rad, ang, ang + slice);
              ctx.closePath();
              ctx.fillStyle = palette[vi % palette.length];
              ctx.fill();
              ang += slice;
            });
          } else if (sh.type === 'chart-line' && allSeries.length > 0) {
            const plotX = x + 14;
            const plotY = y + 30;
            const plotW = Math.max(20, sw - 28);
            const plotH = Math.max(20, shh - 48);
            const allV = allSeries.flatMap(s => s.values);
            const maxV = Math.max(1, ...allV);
            const minV = Math.min(0, ...allV);
            const span = Math.max(1, maxV - minV);
            allSeries.slice(0, 6).forEach((ser, si) => {
              const col = ser.color || palette[si % palette.length];
              ctx.strokeStyle = col;
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ser.values.forEach((v, vi) => {
                const px = plotX + (ser.values.length <= 1 ? plotW / 2 : (vi / (ser.values.length - 1)) * plotW);
                const py = plotY + plotH - ((v - minV) / span) * plotH;
                if (vi === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              });
              ctx.stroke();
            });
          } else if (allSeries.length > 0) {
            const plotX = x + 14;
            const plotY = y + 30;
            const plotW = Math.max(20, sw - 28);
            const plotH = Math.max(20, shh - 48);
            const maxCats = Math.min(8, Math.max(...allSeries.map(s => s.values.length)));
            const maxV = Math.max(1, ...allSeries.flatMap(s => s.values.slice(0, maxCats)));
            const groupW = plotW / Math.max(1, maxCats);
            const barCount = Math.min(4, allSeries.length);
            const barW = Math.max(6, (groupW * 0.72) / barCount);
            for (let ci = 0; ci < maxCats; ci++) {
              for (let si = 0; si < barCount; si++) {
                const val = Math.max(0, Number(allSeries[si].values[ci] ?? 0));
                const bh = (val / maxV) * plotH;
                const bx = plotX + ci * groupW + groupW * 0.14 + si * barW;
                const by = plotY + plotH - bh;
                ctx.fillStyle = allSeries[si].color || palette[(barCount > 1 ? si : ci) % palette.length];
                ctx.fillRect(bx, by, barW - 1, bh);
              }
            }
          }
          ctx.restore();
          continue;
        }

        // SmartArt shapes
        if (String(sh.type).startsWith('smartart-') && Array.isArray(sh.chartData?.nodes)) {
          const nodes: string[] = sh.chartData.nodes;
          const colors = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899'];
          const count = Math.max(1, nodes.length);
          const gap = 8;
          const bw = (sw - gap * (count - 1)) / count;
          nodes.forEach((label, ni) => {
            const bx = x + ni * (bw + gap);
            const by = y + shh * 0.25;
            const bh = shh * 0.5;
            ctx.fillStyle = colors[ni % colors.length];
            ctx.fillRect(bx, by, bw, bh);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 11px Segoe UI, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(label || ''), bx + bw / 2, by + bh / 2, Math.max(12, bw - 8));
          });
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.restore();
          continue;
        }

        // Table shape
        if (sh.type === 'table' && sh.tableData) {
          const rows: any[][] = Array.isArray(sh.tableData)
            ? sh.tableData
            : Array.isArray(sh.tableData.rows)
            ? sh.tableData.rows
            : [];
          const cellStylesLegacy = (!Array.isArray(sh.tableData) && sh.tableData.cellStyles) || {};
          const richStyles = fmt.tableCellStyles;
          const rowCount = Math.max(1, rows.length);
          const colCount = Math.max(1, rows[0]?.length || 1);
          const rowHeightsArr: number[] | null =
            Array.isArray(fmt.tableRowHeights) && fmt.tableRowHeights.length === rowCount
              ? fmt.tableRowHeights
              : null;
          const colWidthsPct: number[] | null =
            Array.isArray(fmt.tableColWidths) && fmt.tableColWidths.length === colCount
              ? fmt.tableColWidths
              : null;

          let curY = y;
          for (let r = 0; r < rows.length; r++) {
            const row = Array.isArray(rows[r]) ? rows[r] : [];
            const rowH = rowHeightsArr && rowHeightsArr[r] > 0 ? Number(rowHeightsArr[r]) : shh / rowCount;
            let curX = x;
            for (let c = 0; c < colCount; c++) {
              const cw = colWidthsPct ? (sw * Number(colWidthsPct[c] || 0)) / 100 : sw / colCount;
              const rSt = richStyles?.[r]?.[c];
              const lSt = cellStylesLegacy[`${r},${c}`];
              if (rSt?.covered) {
                curX += cw;
                continue;
              }
              const cellFill = rSt?.fill || lSt?.fillColor || (r === 0 && !richStyles ? '#f1f5f9' : 'transparent');
              if (cellFill && cellFill !== 'transparent') {
                ctx.fillStyle = cellFill;
                ctx.fillRect(curX, curY, cw, rowH);
              }
              const drawSide = (css: string | undefined, x1: number, y1: number, x2: number, y2: number) => {
                const raw = css || '#cbd5e1';
                if (raw === 'none' || raw.includes('transparent')) return;
                const colMatch = raw.match(/#[0-9a-fA-F]{3,6}|rgba?\([^)]+\)/);
                ctx.strokeStyle = colMatch ? colMatch[0] : '#cbd5e1';
                const wMatch = raw.match(/(\d+(?:\.\d+)?)px/);
                ctx.lineWidth = wMatch ? Math.max(0.5, parseFloat(wMatch[1])) : 1;
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
              };
              drawSide(rSt?.borderTop, curX, curY, curX + cw, curY);
              drawSide(rSt?.borderBottom, curX, curY + rowH, curX + cw, curY + rowH);
              drawSide(rSt?.borderLeft, curX, curY, curX, curY + rowH);
              drawSide(rSt?.borderRight, curX + cw, curY, curX + cw, curY + rowH);

              const cellVal = typeof row[c] === 'object' ? String(row[c]?.text ?? '') : String(row[c] ?? '');
              const cfs = Number(rSt?.fontSize) || 12;
              const lh = cfs * (Number(rSt?.lineHeight) || 1.2);
              const padL = rSt?.padding ? Number(rSt.padding.left) : 6;
              const padR = rSt?.padding ? Number(rSt.padding.right) : 6;
              ctx.fillStyle = rSt?.color || lSt?.color || fmt.color || '#0f172a';
              ctx.font = `${rSt?.italic ? 'italic ' : ''}${rSt?.bold || (r === 0 && !richStyles) ? 'bold ' : ''}${cfs}px ${rSt?.fontFamily || fmt.fontFamily || 'Segoe UI'}, sans-serif`;
              ctx.textBaseline = 'top';
              ctx.textAlign = rSt?.align === 'right' ? 'right' : rSt?.align === 'center' ? 'center' : 'left';
              const wrapped = this.wrapCanvasLines(ctx, cellVal, Math.max(12, cw - padL - padR));
              const totalTextH = wrapped.length * lh;
              let ty = curY + Math.max(2, (rowH - totalTextH) / 2);
              if (rSt?.vAlign === 'top') ty = curY + (rSt?.padding ? Number(rSt.padding.top) : 4);
              else if (rSt?.vAlign === 'bottom') ty = curY + rowH - totalTextH - (rSt?.padding ? Number(rSt.padding.bottom) : 4);
              const tx = rSt?.align === 'right' ? curX + cw - padR : rSt?.align === 'center' ? curX + cw / 2 : curX + padL;
              wrapped.forEach((ln, li) => {
                ctx.fillText(ln, tx, ty + li * lh);
              });
              curX += cw;
            }
            curY += rowH;
          }
          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';
          ctx.restore();
          continue;
        }

        // Rich textRuns or plain content
        const padT = fmt.padding ? Math.max(0, Number(fmt.padding.top)) : 4;
        const padR = fmt.padding ? Math.max(0, Number(fmt.padding.right)) : 8;
        const padL = fmt.padding ? Math.max(0, Number(fmt.padding.left)) : 8;
        const pad = padT;
        const innerW = Math.max(20, sw - padL - padR);
        const runs = Array.isArray(fmt.textRuns) && fmt.textRuns.length > 0 ? fmt.textRuns : null;
        if (runs) {
          const paras: any[][] = [];
          let cur: any[] = [];
          runs.forEach((r: any, idx: number) => {
            if (r.isParagraphStart && idx > 0) {
              paras.push(cur);
              cur = [];
            }
            cur.push(r);
          });
          if (cur.length > 0) paras.push(cur);

          let cursorY = y + pad;
          const lhMult = Number(fmt.lineHeight) || 1.35;
          for (const pRuns of paras) {
            const pAlign = pRuns[0]?.align || fmt.textAlign || 'left';
            const prefix = pRuns[0]?.bulletPrefix ? `${pRuns[0].bulletPrefix}` : '';
            const maxFs = Math.max(
              Number(fmt.fontSize) || 18,
              ...pRuns.map((r: any) => Number(r.fontSize || fmt.fontSize || 18))
            );
            const lineH = maxFs * lhMult;
            let cursorX = x + pad;

            // Compute total single-line width for center/right alignment
            const runItems = pRuns.map((r: any, ri: number) => {
              const fs = Number(r.fontSize || fmt.fontSize || 18);
              const ff = String(r.fontFamily || fmt.fontFamily || 'Segoe UI');
              const fontStr = `${r.italic ?? fmt.italic ? 'italic ' : ''}${r.bold ?? fmt.bold ? 'bold ' : ''}${fs}px ${ff}, sans-serif`;
              const txt = (ri === 0 ? prefix : '') + String(r.text || '');
              ctx.font = fontStr;
              return { r, fs, fontStr, txt, width: ctx.measureText(txt).width };
            });
            const totalW = runItems.reduce((acc, it) => acc + it.width, 0);
            if (totalW <= innerW) {
              if (pAlign === 'center') cursorX = x + (sw - totalW) / 2;
              else if (pAlign === 'right') cursorX = x + sw - pad - totalW;
              for (const it of runItems) {
                ctx.font = it.fontStr;
                ctx.fillStyle = it.r.color || fmt.color || '#0f172a';
                ctx.fillText(it.txt, cursorX, cursorY + it.fs);
                cursorX += it.width;
              }
              cursorY += lineH;
            } else {
              // Wrap at paragraph-line level across runs so adjacent runs never overlap
              type Seg = { txt: string; fs: number; fontStr: string; color: string; width: number };
              const lines: Seg[][] = [[]];
              let curLineW = 0;
              for (const it of runItems) {
                ctx.font = it.fontStr;
                const color = it.r.color || fmt.color || '#0f172a';
                const tokens = it.txt.split(/(\s+)/).filter(Boolean);
                for (const tok of tokens) {
                  const tw = ctx.measureText(tok).width;
                  const curLine = lines[lines.length - 1];
                  if (curLineW + tw > innerW && curLine.length > 0 && tok.trim().length > 0) {
                    lines.push([]);
                    curLineW = 0;
                  }
                  const target = lines[lines.length - 1];
                  if (target.length === 0 && tok.trim().length === 0) continue;
                  target.push({ txt: tok, fs: it.fs, fontStr: it.fontStr, color, width: tw });
                  curLineW += tw;
                }
              }
              for (const ln of lines) {
                const lw = ln.reduce((a, s) => a + s.width, 0);
                let lx = x + pad;
                if (pAlign === 'center') lx = x + (sw - lw) / 2;
                else if (pAlign === 'right') lx = x + sw - pad - lw;
                for (const seg of ln) {
                  ctx.font = seg.fontStr;
                  ctx.fillStyle = seg.color;
                  ctx.fillText(seg.txt, lx, cursorY + seg.fs);
                  lx += seg.width;
                }
                cursorY += lineH;
              }
            }
          }
        } else if (sh.content) {
          const fs = Number(fmt.fontSize) || 18;
          const lh = fs * (Number(fmt.lineHeight) || 1.35);
          ctx.fillStyle = fmt.color || '#0f172a';
          ctx.font = `${fmt.italic ? 'italic ' : ''}${fmt.bold ? 'bold ' : ''}${fs}px ${fmt.fontFamily || 'Segoe UI'}, sans-serif`;
          const align = fmt.textAlign === 'center' ? 'center' : fmt.textAlign === 'right' ? 'right' : 'left';
          ctx.textAlign = align;
          const tx = align === 'center' ? x + sw / 2 : align === 'right' ? x + sw - pad : x + pad;
          const wrapped = this.wrapCanvasLines(ctx, String(sh.content), innerW);
          wrapped.forEach((line, li) => {
            ctx.fillText(line, tx, y + pad + fs + li * lh);
          });
          ctx.textAlign = 'left';
        }

        ctx.restore();
      }
      try {
        return canvas.toDataURL(mimeType, 0.92);
      } catch {
        // Fallback if a cross-origin image tainted the canvas: re-render without external images
        if (!skipExternalImages) {
          return this.renderCurrentSlideToImage(mimeType, true, slideIndex);
        }
        return null;
      }
    } catch {
      return null;
    }
  }

  async exportAllSlidesPngZip(): Promise<{ ok: boolean; count: number; fileName?: string; error?: string }> {
    try {
      if (!this.currentFile) {
        return { ok: false, count: 0, error: 'Chưa có bài thuyết trình nào đang mở.' };
      }
      const raw = this.getPresentationContent('presentation.json');
      const pres = JSON.parse(raw);
      const slides = Array.isArray(pres?.slides) ? pres.slides : [];
      if (slides.length === 0) {
        return { ok: false, count: 0, error: 'Bài thuyết trình không có trang chiếu nào.' };
      }

      const zip = new JSZip();
      let renderedCount = 0;

      for (let i = 0; i < slides.length; i++) {
        const dataUrl = await this.renderCurrentSlideToImage('image/png', false, i);
        if (!dataUrl) continue;
        const base64 = dataUrl.split(',')[1];
        if (!base64) continue;
        const fileEntry = `slide-${String(i + 1).padStart(2, '0')}.png`;
        zip.file(fileEntry, base64, { base64: true });
        renderedCount++;
      }

      if (renderedCount === 0) {
        return { ok: false, count: 0, error: 'Không thể kết xuất hình ảnh trang chiếu.' };
      }

      const baseName = (pres?.title || this.currentFile.name || 'presentation')
        .replace(/\.[^/.]+$/, '')
        .replace(/[<>:"/\\|?*]+/g, '_')
        .trim() || 'presentation';
      const zipFileName = `${baseName}-slides.zip`;

      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = zipFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

      this.emit('file:exported', { path: zipFileName, format: 'zip', count: renderedCount });
      return { ok: true, count: renderedCount, fileName: zipFileName };
    } catch (err: any) {
      const msg = err?.message || 'Xuất ZIP PNG thất bại.';
      this.emit('file:error', msg);
      return { ok: false, count: 0, error: msg };
    }
  }

  setCloudMeta(cloudDocId: string | null, cloudUpdatedAt: string | null = null): void {
    if (!this.currentFile) {
      this.newPresentation('blank');
    }
    if (this.currentFile) {
      this.currentFile.cloudDocId = cloudDocId;
      this.currentFile.cloudUpdatedAt = cloudUpdatedAt;
      if (cloudDocId) {
        this.currentFile.isModified = false;
        this.currentFile.modified = cloudUpdatedAt ? new Date(cloudUpdatedAt) : new Date();
      }
      this.emit('file:saved', this.currentFile);
    }
  }

  getCloudMeta(): { cloudDocId: string | null; cloudUpdatedAt: string | null } {
    return {
      cloudDocId: this.currentFile?.cloudDocId || null,
      cloudUpdatedAt: this.currentFile?.cloudUpdatedAt || null,
    };
  }

  async loadFromCloud(
    title: string,
    content: any,
    cloudDocId: string,
    cloudUpdatedAt?: string | null
  ): Promise<boolean> {
    if (!this.currentFile) {
      this.newPresentation('blank');
    }
    const serialized = typeof content === 'string' ? content : JSON.stringify(content ?? {});
    if (this.currentFile) {
      this.currentFile.name = title || this.currentFile.name;
      this.currentFile.title = title || this.currentFile.title;
      this.currentFile.path = null;
      this.currentFile.cloudDocId = cloudDocId;
      this.currentFile.cloudUpdatedAt = cloudUpdatedAt || new Date().toISOString();
      this.currentFile.isModified = false;
      this.currentFile.modified = this.currentFile.cloudUpdatedAt
        ? new Date(this.currentFile.cloudUpdatedAt)
        : new Date();
    }
    if (this._onLoad) {
      await this._onLoad(serialized);
    }
    this.emit('file:opened', this.currentFile);
    this.emit('file:renamed', this.currentFile);
    return true;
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
          const detailSlides: Array<{ title: string; body: string }> = [];

          const paginateLongText = (text: string, maxLen = 700): string[] => {
            const parts: string[] = [];
            let remaining = text.trim();
            while (remaining.length > maxLen) {
              let cut = remaining.lastIndexOf('. ', maxLen);
              if (cut < maxLen * 0.5) cut = remaining.lastIndexOf(' ', maxLen);
              if (cut < maxLen * 0.4) cut = maxLen;
              else cut = remaining[cut] === '.' ? cut + 1 : cut;
              parts.push(remaining.slice(0, cut).trim());
              remaining = remaining.slice(cut).trim();
            }
            if (remaining) parts.push(remaining);
            return parts;
          };

          slideChunks.forEach((chunk, idx) => {
            const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean);
            if (lines.length === 1 && chunk.length > 90) {
              const pages = paginateLongText(chunk, 700);
              pages.forEach((pageText, pIdx) => {
                const heading = pages.length > 1
                  ? `Trang ${idx + 1} (${pIdx + 1}/${pages.length})`
                  : `Trang ${idx + 1}`;
                detailSlides.push({ title: heading, body: pageText });
              });
            } else {
              const title = (lines[0] || `Trang ${idx + 1}`).slice(0, 90);
              const body = lines.slice(1).join('\n');
              if (body.length > 900) {
                const pages = paginateLongText(body, 700);
                pages.forEach((pageText, pIdx) => {
                  detailSlides.push({
                    title: pIdx === 0 ? title : `${title} (${pIdx + 1}/${pages.length})`,
                    body: pageText,
                  });
                });
              } else {
                detailSlides.push({ title, body });
              }
            }
          });

          const finalSlides = detailSlides.slice(0, 50);

          // Dispatch custom event so PPTApp can create real slides cleanly
          document.dispatchEvent(new CustomEvent('officex:import-pdf-slides', { detail: { slides: finalSlides, fileName: path.split(/[\\/]/).pop() || 'PDF' } }));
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
    const text = this.getPresentationContent('presentation.json') || EditorAPI.getLegacy()?.getSelectedText?.() || '';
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
    let orientation: 'landscape' | 'portrait' = 'landscape';
    try {
      const pres = JSON.parse(this.getPresentationContent('presentation.json'));
      if ((Number(pres?.slideHeight) || 540) > (Number(pres?.slideWidth) || 960)) {
        orientation = 'portrait';
      }
    } catch {}
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc?.invoke) {
      const res = await ipc.invoke('pdf:exportHtml', { outputPath: targetPath, html, orientation }).catch(() => null);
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
