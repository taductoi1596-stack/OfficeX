/**
 * FileEngine.ts
 *
 * Enterprise File Engine for OfficeX Word.
 * Central orchestrator for all file operations.
 * All UI must go through this engine via CommandDispatcher → FileCommandRegistry → FileEngine.
 */

import { FilePermissionEngine } from './FilePermissionEngine';
import { FileStorageEngine, StorageProvider } from './FileStorageEngine';
import { FileRecoveryEngine } from './FileRecoveryEngine';
import { EditorAPI } from '../editorApi';
import { DocxParser } from './DocxParser';
import { DocxExporter } from './DocxExporter';
import {
  exportToRtf,
  exportToXml,
  exportToOdtBase64,
  exportToEpubBase64,
  renderDocumentToImageDataUrl,
} from './DocumentExporters';
import { escHtml } from '../utils/sanitize';
import {
  encryptDocumentString,
  decryptDocumentEnvelope,
  parseEncryptedEnvelope,
} from '../utils/cryptoDoc';

export interface FileInfo {
  documentId: string;
  name: string;
  path: string | null;
  provider: StorageProvider;
  isModified: boolean;
  isReadOnly: boolean;
  isProtected: boolean;
  wordCount: number;
  pageCount: number;
  charCount: number;
  size: number;
  created: Date;
  modified: Date;
  author: string;
  title: string;
  subject: string;
  keywords: string;
  company: string;
  category: string;
  tags: string[];
  cloudDocId?: string | null;
  cloudUpdatedAt?: string | null;
}

export type DecryptPasswordPrompter = (opts: {
  fileName: string;
  errorMessage?: string;
  mode?: 'decrypt' | 'encrypt';
}) => Promise<string | null>;

export type FileEvent =
  | 'file:new' | 'file:opened' | 'file:closed' | 'file:saved'
  | 'file:exported' | 'file:imported' | 'file:renamed' | 'file:deleted'
  | 'file:recovery' | 'version:created' | 'version:restored'
  | 'autosave:triggered' | 'file:error' | 'file:modified';

class FileEngineImpl {
  private currentFile: FileInfo | null = null;
  private listeners: Map<FileEvent, Array<(data?: any) => void>> = new Map();
  private _docId = `doc_${Date.now()}`;
  private _protectionPassword: string | null = null;
  private _decryptPrompter: DecryptPasswordPrompter | null = null;

  setDecryptPasswordPrompter(fn: DecryptPasswordPrompter | null) {
    this._decryptPrompter = fn;
  }

  setProtectionPassword(password: string | null) {
    const clean = password && password.length > 0 ? password : null;
    this._protectionPassword = clean;
    if (this.currentFile) {
      FilePermissionEngine.setPasswordProtected(this.currentFile.documentId, Boolean(clean));
      this.emit('file:renamed', this.currentFile);
    }
  }

  hasProtectionPassword(): boolean {
    return Boolean(this._protectionPassword);
  }

  /**
   * Transition current file metadata when a Cloud document is opened so
   * protection/read-only state is reset and listeners (`file:opened`) sync cleanly.
   */
  markCloudDocumentOpened(meta: { cloudDocId: string; title: string; updatedAt?: string | null }) {
    if (this.currentFile) {
      FileRecoveryEngine.markDocumentClosed(this.currentFile.documentId);
    }
    this._docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this._protectionPassword = null;
    FileRecoveryEngine.markDocumentOpen(this._docId);
    FilePermissionEngine.setReadOnly(this._docId, false);
    FilePermissionEngine.setProtected(this._docId, false);
    FilePermissionEngine.setPasswordProtected(this._docId, false);
    this.currentFile = {
      documentId: this._docId,
      name: meta.title,
      path: null,
      provider: 'local',
      isModified: false,
      isReadOnly: false,
      isProtected: false,
      wordCount: 0,
      pageCount: 1,
      charCount: 0,
      size: 0,
      created: new Date(),
      modified: meta.updatedAt ? new Date(meta.updatedAt) : new Date(),
      author: 'User',
      title: meta.title,
      subject: '',
      keywords: '',
      company: '',
      category: '',
      tags: [],
      cloudDocId: meta.cloudDocId,
      cloudUpdatedAt: meta.updatedAt ?? null,
    };
    this.emit('file:opened', this.currentFile);
    this.emit('file:renamed', this.currentFile);
  }

  setCloudMeta(cloudDocId: string | null, cloudUpdatedAt?: string | null) {
    if (!this.currentFile) return;
    this.currentFile.cloudDocId = cloudDocId;
    this.currentFile.cloudUpdatedAt = cloudUpdatedAt ?? null;
    this.emit('file:renamed', this.currentFile);
  }

  // ── Init ────────────────────────────────────────────────────────────

  initialize() {
    // Mark this document as open (crash detection)
    FileRecoveryEngine.markDocumentOpen(this._docId);

    // Enable auto-save
    FileStorageEngine.enableAutoSave(() => {
      this.autoSave();
    });

    this.currentFile = {
      documentId: this._docId,
      name: 'Document 1',
      path: null,
      provider: 'local',
      isModified: false,
      isReadOnly: false,
      isProtected: false,
      wordCount: 0,
      pageCount: 1,
      charCount: 0,
      size: 0,
      created: new Date(),
      modified: new Date(),
      author: 'User',
      title: 'Document 1',
      subject: '',
      keywords: '',
      company: '',
      category: '',
      tags: [],
    };

    // Check for unrecovered documents on startup
    const unrecovered = FileRecoveryEngine.getUnrecoveredDocuments();
    if (unrecovered.length > 0) {
      console.log(`[FileEngine] Found ${unrecovered.length} unrecovered document(s).`);
    }
  }

  dispose() {
    FileStorageEngine.disableAutoSave();
    if (this.currentFile) {
      FileRecoveryEngine.markDocumentClosed(this.currentFile.documentId);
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

  // ── New Document ────────────────────────────────────────────────────

  newDocument(type: 'blank' | 'default' | 'empty' = 'blank') {
    if (this.currentFile) {
      FileRecoveryEngine.markDocumentClosed(this.currentFile.documentId);
    }
    this._docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this._protectionPassword = null;
    FileRecoveryEngine.markDocumentOpen(this._docId);
    this.currentFile = {
      documentId: this._docId,
      name: 'Document 1',
      path: null,
      provider: 'local',
      isModified: false,
      isReadOnly: false,
      isProtected: false,
      wordCount: 0,
      pageCount: 1,
      charCount: 0,
      size: 0,
      created: new Date(),
      modified: new Date(),
      author: 'User',
      title: 'Document 1',
      subject: '',
      keywords: '',
      company: '',
      category: '',
      tags: [],
      cloudDocId: null,
      cloudUpdatedAt: null,
    };
    EditorAPI.getLegacy()?.clearDocument?.();
    if (type === 'default') {
      // Default template might have some predefined styles/text
    } else if (type === 'empty') {
      // Strictly empty
    }
    if (this.currentFile) {
      this.currentFile.isModified = false;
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
      { name: 'Word & OfficeX Documents', extensions: ['docx', 'doc', 'oxdoc', 'odt', 'rtf', 'txt'] },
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

    // Decrypt BEFORE mutating currentFile / _docId / recovery tracking so
    // cancel or failed decryption leaves the previous document completely intact.
    let fileData = result.data;
    let nextProtectionPassword: string | null = null;

    if (typeof fileData === 'string') {
      const envelope = parseEncryptedEnvelope(fileData);
      if (envelope) {
        let decrypted: string | null = null;
        let usedPassword: string | null = null;
        let lastErr: string | undefined;

        for (let attempt = 0; attempt < 5; attempt++) {
          let pwd: string | null = null;
          if (this._decryptPrompter) {
            pwd = await this._decryptPrompter({
              fileName: result.file.name,
              errorMessage: lastErr,
              mode: 'decrypt',
            });
          } else {
            const promptMsg = lastErr
              ? `${lastErr}\nNhập mật khẩu để mở "${result.file.name}":`
              : `Tệp "${result.file.name}" đã được mã hóa. Nhập mật khẩu:`;
            pwd = window.prompt(promptMsg);
          }
          if (pwd === null) {
            this.emit('file:error', 'Đã hủy mở tệp được mã hóa.');
            return false;
          }
          try {
            decrypted = await decryptDocumentEnvelope(envelope, pwd);
            usedPassword = pwd;
            break;
          } catch (err: any) {
            lastErr = err?.message || 'Mật khẩu không đúng. Vui lòng thử lại.';
          }
        }

        if (decrypted === null) {
          this.emit('file:error', lastErr || 'Không thể giải mã tệp.');
          return false;
        }
        fileData = decrypted;
        nextProtectionPassword = usedPassword;
      }
    }

    if (this.currentFile) {
      FileRecoveryEngine.markDocumentClosed(this.currentFile.documentId);
    }
    this._docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this._protectionPassword = nextProtectionPassword;
    FileRecoveryEngine.markDocumentOpen(this._docId);
    FilePermissionEngine.setReadOnly(this._docId, false);
    FilePermissionEngine.setProtected(this._docId, false);
    FilePermissionEngine.setPasswordProtected(this._docId, Boolean(nextProtectionPassword));
    this.currentFile = {
      documentId: this._docId,
      name: result.file.name,
      path: path,
      title: result.file.name,
      subject: '',
      keywords: '',
      company: '',
      category: '',
      tags: [],
      size: result.file.size,
      created: result.file.created || new Date(),
      modified: result.file.modified || new Date(),
      author: 'User',
      wordCount: 0,
      charCount: 0,
      pageCount: 1,
      isModified: false,
      isReadOnly: false,
      isProtected: false,
      provider: 'local',
      cloudDocId: null,
      cloudUpdatedAt: null,
    };

    // Render content into editor canvas
    const legacy = EditorAPI.getLegacy();

    try {
      if (fileData && typeof fileData === 'object' && fileData.isBinary) {
        if (fileData.fileType === 'docx') {
          const docModel = await DocxParser.parse(fileData.base64 || fileData.arrayBuffer);
          if (legacy?.setDocModel) {
            legacy.setDocModel(docModel);
          } else if (legacy?.setContent) {
            legacy.setContent(JSON.stringify(docModel));
          }
        } else if (fileData.fileType === 'pdf') {
          const text = await this.extractPdfText(path, fileData);
          if (text) {
            legacy?.setContent?.(text);
          } else {
            legacy?.setContent?.('[PDF Document: Không thể trích xuất văn bản từ tệp này]');
          }
        } else if (fileData.fileType === 'doc') {
          const fallbackText = fileData.text || '';
          const docModel = DocxParser.parseLegacyDoc(
            fileData.base64 || fileData.arrayBuffer || '',
            fallbackText
          );
          if (legacy?.setDocModel) {
            legacy.setDocModel(docModel);
          } else if (legacy?.setContent) {
            legacy.setContent(fallbackText || '[Word 97-2003 Document: Tệp định dạng nhị phân cũ]');
          }
        }
      } else if (typeof fileData === 'string') {
        const trimmed = fileData.trim();
        // Check if string is actually base64 DOCX or raw PK zip header
        if (fileData.startsWith('PK\x03\x04') || fileData.startsWith('UEsDB')) {
          try {
            const docModel = await DocxParser.parse(fileData);
            if (legacy?.setDocModel) legacy.setDocModel(docModel);
            else legacy?.setContent?.(JSON.stringify(docModel));
          } catch {
            legacy?.setContent?.(fileData);
          }
        } else if (trimmed.startsWith('{') && trimmed.includes('"paras"')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (parsed && Array.isArray(parsed.paras)) {
              if (legacy?.setDocModel) legacy.setDocModel(parsed);
              else legacy?.setContent?.(fileData);
            } else {
              legacy?.setContent?.(fileData);
            }
          } catch {
            legacy?.setContent?.(fileData);
          }
        } else {
          legacy?.setContent?.(fileData);
        }
      }
    } catch (err: any) {
      console.error('[FileEngine] Error rendering opened file:', err);
      if (typeof fileData === 'string') {
        legacy?.setContent?.(fileData);
      }
    }

    if (this.currentFile) {
      this.currentFile.isModified = false;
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
      FilePermissionEngine.setReadOnly(this.currentFile.documentId, true);
    }
    return ok;
  }

  async openAndRepair(): Promise<boolean> {
    const path = await FileStorageEngine.showOpenDialog([
      { name: 'Word Documents', extensions: ['docx', 'doc', 'odt', 'rtf'] },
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
    console.log(`[FileEngine] Opening Example Document...`);
    this.newDocument();
    const legacy = EditorAPI.getLegacy();
    if (legacy?.setContent) {
      legacy.setContent('This is a sample document.');
    } else {
      legacy?.insertTextAtSelection?.('This is a sample document.');
    }
    return true;
  }

  async openLastDocument(): Promise<boolean> {
    const recent = FileStorageEngine.getRecentFiles();
    if (recent.length > 0) {
      return this.openFromPath(recent[0].path);
    }
    return false;
  }

  async openStartupDocument(): Promise<boolean> {
    console.log(`[FileEngine] Opening Startup Document...`);
    return this.openLastDocument();
  }


  // ── Close ────────────────────────────────────────────────────────────

  // Đánh dấu document đã bị thay đổi (chưa lưu)
  markModified() {
    if (this.currentFile && !this.currentFile.isModified) {
      this.currentFile.isModified = true;
      this.emit('file:modified', this.currentFile);
    }
  }

  // Đặt lại trạng thái chưa chỉnh sửa (ví dụ khi mới mở file hoặc vừa lưu)
  resetModified() {
    if (this.currentFile) {
      this.currentFile.isModified = false;
      this.emit('file:saved', this.currentFile);
    }
  }

  isModified(): boolean {
    return this.currentFile?.isModified ?? false;
  }

  /**
   * Chỉ cần hỏi lưu khi document đã bị chỉnh sửa (isModified=true).
   * Trang trắng mới mở (path=null, isModified=false) → KHÔNG hỏi.
   * Mở file cũ chưa sửa (path có, isModified=false) → KHÔNG hỏi.
   */
  needsSavePrompt(): boolean {
    if (!this.currentFile) return false;
    return this.currentFile.isModified;
  }


  private closeHandler: (() => void | Promise<void>) | null = null;

  setCloseHandler(cb: (() => void | Promise<void>) | null): void {
    this.closeHandler = cb;
  }

  close(): boolean {
    if (this.closeHandler) {
      void this.closeHandler();
      return true;
    }
    return this.closeWithoutSave();
  }

  closeAll(): boolean {
    return this.close();
  }

  closeWithoutSave(): boolean {
    if (this.currentFile) {
      FileRecoveryEngine.markDocumentClosed(this.currentFile.documentId);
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
      this.newDocument('blank');
    }
    if (!this.currentFile!.path) {
      return this.saveAs();
    }
    // Legacy binary .doc is read-only; prompt to save as modern .docx so formatting is preserved cleanly
    if (this.currentFile!.path.toLowerCase().endsWith('.doc')) {
      return this.saveAs();
    }
    FilePermissionEngine.require('write', this.currentFile!.documentId);

    const path = this.currentFile!.path!;
    let content: any;
    try {
      content = await this.getExportContent(path);
    } catch (err: any) {
      this.emit('file:error', err?.message || 'Không thể tạo nội dung tệp để lưu.');
      return false;
    }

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
      this.newDocument('blank');
    }
    FilePermissionEngine.require('write');

    const rawDefaultName = this.currentFile?.name || 'Document_1.docx';
    const defaultName = rawDefaultName.toLowerCase().endsWith('.doc')
      ? rawDefaultName.replace(/\.doc$/i, '.docx')
      : rawDefaultName;
    const path = await FileStorageEngine.showSaveDialog(defaultName, [
      { name: 'Word Document', extensions: ['docx'] },
      { name: 'OfficeX Document (Encrypted)', extensions: ['oxdoc'] },
      { name: 'PDF', extensions: ['pdf'] },
      { name: 'Web Page', extensions: ['html'] },
      { name: 'Markdown', extensions: ['md'] },
      { name: 'Plain Text', extensions: ['txt'] },
      { name: 'All Files', extensions: ['*'] },
    ]);
    if (!path) return false;

    if (path.toLowerCase().endsWith('.pdf')) {
      const pdfOk = await this.tryExportPdf(path);
      if (!pdfOk) {
        this.emit('file:error', 'Xuất PDF thất bại.');
        return false;
      }
      this.emit('file:exported', { path, format: 'pdf' });
      return true;
    }

    const isOxdoc = path.toLowerCase().endsWith('.oxdoc');
    let content: any;
    let chosenOxdocPassword: string | null = null;
    try {
      const exportRes = await this.getExportContentWithPassword(path);
      content = exportRes.content;
      chosenOxdocPassword = exportRes.oxdocPassword;
    } catch (err: any) {
      this.emit('file:error', err?.message || 'Không thể tạo nội dung tệp để lưu.');
      return false;
    }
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
      if (isOxdoc && chosenOxdocPassword) {
        this._protectionPassword = chosenOxdocPassword;
        FilePermissionEngine.setPasswordProtected(this.currentFile.documentId, true);
      } else if (!isOxdoc && this._protectionPassword) {
        this._protectionPassword = null;
        FilePermissionEngine.setPasswordProtected(this.currentFile.documentId, false);
      }
      this.emit('file:saved', this.currentFile);
      this.emit('file:renamed', this.currentFile);
    }
    return true;
  }

  async saveCopy(): Promise<boolean> {
    if (!this.currentFile) {
      this.newDocument('blank');
    }
    const defaultName = `Copy_of_${this.currentFile?.name || 'Document_1.docx'}`;
    const path = await FileStorageEngine.showSaveDialog(defaultName);
    if (!path) return false;
    let content: any;
    try {
      content = await this.getExportContent(path);
    } catch (err: any) {
      this.emit('file:error', err?.message || 'Không thể tạo bản sao tệp.');
      return false;
    }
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
      pdf:      { name: 'PDF Document', ext: 'pdf' },
      docx:     { name: 'Word Document', ext: 'docx' },
      doc:      { name: 'Word Document (DOCX Compatible)', ext: 'docx' },
      dotx:     { name: 'Word Template', ext: 'dotx' },
      odt:      { name: 'OpenDocument Text', ext: 'odt' },
      rtf:      { name: 'Rich Text Format', ext: 'rtf' },
      html:     { name: 'HTML Document', ext: 'html' },
      markdown: { name: 'Markdown', ext: 'md' },
      txt:      { name: 'Plain Text', ext: 'txt' },
      xml:      { name: 'XML Document', ext: 'xml' },
      json:     { name: 'JSON Document', ext: 'json' },
      oxdoc:    { name: 'OfficeX Document (.oxdoc)', ext: 'oxdoc' },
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
      this.emit('file:exported', { path, format: 'pdf' });
      return true;
    }

    const isOxdoc = path.toLowerCase().endsWith('.oxdoc');
    let content: any;
    let chosenOxdocPassword: string | null = null;
    try {
      const exportRes = await this.getExportContentWithPassword(path);
      content = exportRes.content;
      chosenOxdocPassword = exportRes.oxdocPassword;
    } catch (err: any) {
      this.emit('file:error', err?.message || 'Không thể tạo nội dung tệp để lưu.');
      return false;
    }
    const result = await FileStorageEngine.writeFile(path, content, 'local');
    if (!result.success) {
      this.emit('file:error', result.error);
      return false;
    }

    const fileName = path.split(/[\\/]/).pop() ?? path;
    this.currentFile.path = path;
    this.currentFile.name = fileName;
    this.currentFile.title = fileName;
    this.currentFile.isModified = false;
    this.currentFile.modified = new Date();
    if (isOxdoc && chosenOxdocPassword) {
      this._protectionPassword = chosenOxdocPassword;
      FilePermissionEngine.setPasswordProtected(this.currentFile.documentId, true);
    } else if (!isOxdoc && this._protectionPassword) {
      this._protectionPassword = null;
      FilePermissionEngine.setPasswordProtected(this.currentFile.documentId, false);
    }
    this.emit('file:saved', this.currentFile);
    this.emit('file:renamed', this.currentFile);
    return true;
  }

  async saveVersion(label?: string, comment?: string): Promise<void> {
    if (!this.currentFile) return;
    const content = this.getDocumentContent();
    const version = FileRecoveryEngine.createVersion(this.currentFile.documentId, content, label, comment);
    this.emit('version:created', version);
  }

  private async autoSave() {
    if (!this.currentFile || !this.currentFile.isModified) return;
    if (this._protectionPassword) {
      // Never write decrypted / password-protected document content to localStorage in plaintext.
      return;
    }
    const content = this.getDocumentContent();
    FileRecoveryEngine.saveRecoveryPoint(
      this.currentFile.documentId,
      this.currentFile.name,
      content,
      'autosave'
    );
    this.emit('autosave:triggered', this.currentFile);
    console.log('[FileEngine] Auto-saved recovery point.');
  }

  // ── Export ──────────────────────────────────────────────────────────

  async exportAs(format: string): Promise<boolean> {
    if (!this.currentFile) return false;
    FilePermissionEngine.require('export');

    const filterMap: Record<string, { name: string; ext: string }> = {
      pdf:      { name: 'PDF Document', ext: 'pdf' },
      docx:     { name: 'Word Document', ext: 'docx' },
      odt:      { name: 'OpenDocument Text', ext: 'odt' },
      rtf:      { name: 'Rich Text Format', ext: 'rtf' },
      html:     { name: 'HTML Document', ext: 'html' },
      markdown: { name: 'Markdown', ext: 'md' },
      txt:      { name: 'Plain Text', ext: 'txt' },
      xml:      { name: 'XML Document', ext: 'xml' },
      json:     { name: 'JSON', ext: 'json' },
      epub:     { name: 'EPUB eBook', ext: 'epub' },
      png:      { name: 'PNG Image', ext: 'png' },
      jpg:      { name: 'JPEG Image', ext: 'jpg' },
      webp:     { name: 'WEBP Image', ext: 'webp' },
      image:    { name: 'PNG Image', ext: 'png' },
    };

    const filter = filterMap[format];
    if (!filter) return false;

    if (format === 'png' || format === 'jpg' || format === 'webp' || format === 'image') {
      const mime = format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      const dataUrl = renderDocumentToImageDataUrl(
        this.getFullDocumentText(),
        this.currentFile.name,
        mime
      );
      if (!dataUrl) {
        this.emit('file:error', 'Không thể tạo ảnh từ tài liệu.');
        return false;
      }
      const path = await FileStorageEngine.showSaveDialog(
        `${this.currentFile.name.replace(/\.[^/.]+$/, '')}.${filter.ext}`,
        [{ name: filter.name, extensions: [filter.ext] }]
      );
      if (!path) return false;
      const base64 = dataUrl.split(',')[1] || '';
      const res = await FileStorageEngine.writeFile(path, { isBinary: true, base64, fileType: filter.ext }, 'local');
      if (res.success) {
        this.emit('file:exported', { path, format });
        return true;
      }
      this.emit('file:error', res.error || 'Không thể lưu file ảnh.');
      return false;
    }

    const path = await FileStorageEngine.showSaveDialog(
      `${this.currentFile.name.replace(/\.[^/.]+$/, '')}.${filter.ext}`,
      [{ name: filter.name, extensions: [filter.ext] }]
    );
    if (!path) return false;

    if (format === 'pdf') {
      const pdfOk = await this.tryExportPdf(path);
      if (!pdfOk) {
        this.emit('file:error', 'Xuất PDF thất bại.');
        return false;
      }
      this.emit('file:exported', { path, format });
      return true;
    }

    const content = await this.getExportContent(path);
    const result = await FileStorageEngine.writeFile(path, content, 'local');
    if (result.success) this.emit('file:exported', { path, format });
    return result.success;
  }

  // ── Import ──────────────────────────────────────────────────────────

  async importFrom(format: string): Promise<boolean> {
    FilePermissionEngine.require('import');

    const filterMap: Record<string, { name: string; extensions: string[] }> = {
      docx:     { name: 'Word Document', extensions: ['docx', 'doc'] },
      odt:      { name: 'OpenDocument Text', extensions: ['odt'] },
      rtf:      { name: 'Rich Text Format', extensions: ['rtf'] },
      html:     { name: 'HTML Document', extensions: ['html', 'htm'] },
      markdown: { name: 'Markdown', extensions: ['md', 'markdown'] },
      txt:      { name: 'Plain Text', extensions: ['txt'] },
      xml:      { name: 'XML Document', extensions: ['xml'] },
      json:     { name: 'JSON', extensions: ['json'] },
      pdf:      { name: 'PDF Document', extensions: ['pdf'] },
    };

    const filter = filterMap[format];
    const path = await FileStorageEngine.showOpenDialog(filter ? [filter] : undefined);
    if (!path) return false;

    // Special handling for DOCX import
    if (format === 'docx') {
      const result = await FileStorageEngine.readFile(path, 'local');
      if (!result.success || !result.data) {
        this.emit('file:error', result.error);
        return false;
      }
      try {
        const raw = result.data;
        const input = (raw && typeof raw === 'object' && raw.isBinary) ? (raw.base64 || raw.arrayBuffer) : raw;
        const docModel = await DocxParser.parse(input);
        const legacy = EditorAPI.getLegacy();
        if (legacy && Array.isArray(docModel?.paras)) {
          if (legacy.insertDocModel) {
            legacy.insertDocModel(docModel);
          } else if (legacy.getDocModel && legacy.commitDocModel) {
            const cur = legacy.getDocModel();
            const merged = {
              ...cur,
              paras: [...(cur?.paras || []), ...docModel.paras],
              smartArts: { ...(cur?.smartArts || {}), ...(docModel.smartArts || {}) },
            };
            legacy.commitDocModel(merged, { paraIdx: Math.max(0, merged.paras.length - 1), charOffset: 0 }, null);
          } else if (legacy.setDocModel) {
            legacy.setDocModel(docModel);
          }
        }
        this.emit('file:imported', { path, format });
        return true;
      } catch (err: any) {
        console.error('[FileEngine] Error importing docx:', err);
        return false;
      }
    }

    // Special handling for PDF: read and extract text
    if (format === 'pdf') {
      try {
        const text = await this.extractPdfText(path);
        if (text) {
          EditorAPI.getLegacy()?.insertTextAtSelection?.(text);
          this.emit('file:imported', { path, format });
          return true;
        }
        this.emit('file:error', 'Không thể đọc nội dung file PDF này. Vui lòng thử file PDF khác hoặc chuyển đổi sang .docx trước.');
        return false;
      } catch (err: any) {
        console.error('PDF import error:', err);
        this.emit('file:error', 'Lỗi khi đọc file PDF: ' + (err?.message || 'Unknown error'));
        return false;
      }
    }

    // For non-PDF/non-DOCX formats, read as text normally
    const result = await FileStorageEngine.readFile(path, 'local');
    if (!result.success) {
      this.emit('file:error', result.error);
      return false;
    }

    if (result.data) {
      EditorAPI.getLegacy()?.insertTextAtSelection?.(typeof result.data === 'string' ? result.data : JSON.stringify(result.data));
    }
    this.emit('file:imported', { path, format });
    return true;
  }

  /** Shared helper to extract text from PDF via IPC or PDF.js */
  private async extractPdfText(path: string, fileData?: any): Promise<string> {
    // 1. Try IPC extraction
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc && typeof ipc.invoke === 'function') {
      try {
        const text = await ipc.invoke('pdf:extractText', path);
        if (text && text.trim().length > 0) return text.trim();
      } catch {}
    }

    // 2. Try PDF.js CDN
    try {
      const pdfjsLib = await this._loadPdfJs();
      if (pdfjsLib) {
        let arrayBuffer = fileData?.arrayBuffer;
        if (!arrayBuffer && fileData?.base64) {
          const binaryString = atob(fileData.base64);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
          arrayBuffer = bytes.buffer;
        }
        if (!arrayBuffer) {
          const cached = (FileStorageEngine as any)._browserFileCache?.get(path);
          if (cached?.file) {
            arrayBuffer = await cached.file.arrayBuffer();
          }
        }
        if (arrayBuffer) {
          const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          let allText = '';
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            const pageText = content.items.map((item: any) => item.str).join(' ');
            allText += pageText + '\n\n';
          }
          if (allText.trim().length > 0) return allText.trim();
        }
      }
    } catch (e) {
      console.warn('[FileEngine] PDF.js extraction error:', e);
    }
    return '';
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
    FilePermissionEngine.require('rename', this.currentFile.documentId);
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

  updateProperties(props: Partial<Pick<FileInfo, 'title' | 'author' | 'subject' | 'keywords' | 'company' | 'category' | 'tags' | 'path' | 'name'>>) {
    if (this.currentFile) {
      Object.assign(this.currentFile, props);
      this.emit('file:renamed', this.currentFile);
    }
  }

  getFileInfo(): FileInfo | null {
    if (!this.currentFile) return null;
    // Update word/char counts from full document text
    const text = this.getFullDocumentText();
    return {
      ...this.currentFile,
      wordCount: text ? text.split(/\s+/).filter(Boolean).length : 0,
      charCount: text ? text.length : 0,
    };
  }

  // ── Security ─────────────────────────────────────────────────────────

  setReadOnly(enabled: boolean) {
    if (!this.currentFile) return;
    this.currentFile.isReadOnly = enabled;
    FilePermissionEngine.setReadOnly(this.currentFile.documentId, enabled);
  }

  setProtected(enabled: boolean) {
    if (!this.currentFile) return;
    this.currentFile.isProtected = enabled;
    FilePermissionEngine.setProtected(this.currentFile.documentId, enabled);
  }

  // ── Auto Save Config ─────────────────────────────────────────────────

  enableAutoSave() { FileStorageEngine.enableAutoSave(() => this.autoSave()); }
  disableAutoSave() { FileStorageEngine.disableAutoSave(); }
  setAutoSaveInterval(ms: number) { FileStorageEngine.setAutoSaveInterval(ms); }
  isAutoSaveEnabled() { return FileStorageEngine.isAutoSaveEnabled(); }

  // ── Version / Recovery ───────────────────────────────────────────────

  getVersions() {
    return this.currentFile ? FileRecoveryEngine.getVersions(this.currentFile.documentId) : [];
  }

  async restoreVersion(versionId: string): Promise<boolean> {
    const ver = FileRecoveryEngine.getVersion(versionId);
    if (!ver) return false;
    const legacy = EditorAPI.getLegacy();
    if (legacy?.setContent) {
      legacy.setContent(ver.content);
    } else {
      legacy?.insertTextAtSelection?.(ver.content);
    }
    this.emit('version:restored', ver);
    return true;
  }

  getRecoveryPoints() {
    return this.currentFile ? FileRecoveryEngine.getRecoveryPoints(this.currentFile.documentId) : [];
  }

  async restoreRecoveryPoint(id: string): Promise<boolean> {
    const points = this.getRecoveryPoints();
    const point = points.find(p => p.id === id);
    if (!point) return false;
    const legacy = EditorAPI.getLegacy();
    if (legacy?.setContent) {
      legacy.setContent(point.content);
    } else {
      legacy?.insertTextAtSelection?.(point.content);
    }
    this.updateProperties({ title: `Recovered - ${point.documentName}` });
    this.markModified();
    this.emit('file:recovery', point);
    return true;
  }

  // ── Helpers ──────────────────────────────────────────────────────────

  private async getExportContentWithPassword(targetPath: string): Promise<{ content: any; oxdocPassword: string | null }> {
    const lower = (targetPath || '').toLowerCase();
    const legacy = EditorAPI.getLegacy();
    const model = legacy?.getDocModel?.() || null;
    const title = this.currentFile?.title || this.currentFile?.name || 'Document';
    const fullText = this.getFullDocumentText();

    if (lower.endsWith('.oxdoc')) {
      let pwd = this._protectionPassword;
      if (!pwd) {
        if (this._decryptPrompter) {
          pwd = await this._decryptPrompter({
            fileName: targetPath.split(/[\\/]/).pop() || this.currentFile?.name || 'Document.oxdoc',
            mode: 'encrypt',
          });
        }
        if (!pwd || pwd.length < 4) {
          throw new Error('Không thể lưu .oxdoc dạng văn bản rõ. Vui lòng đặt mật khẩu bảo vệ (tối thiểu 4 ký tự) trước khi lưu .oxdoc.');
        }
      }
      const rawJson = this.getDocumentContent();
      const envelope = await encryptDocumentString(rawJson, pwd);
      return { content: JSON.stringify(envelope, null, 2), oxdocPassword: pwd };
    }
    if (lower.endsWith('.rtf')) {
      return { content: exportToRtf(model, fullText), oxdocPassword: null };
    }
    if (lower.endsWith('.xml')) {
      return {
        content: exportToXml(model, {
          title,
          author: this.currentFile?.author,
          subject: this.currentFile?.subject,
          keywords: this.currentFile?.keywords,
          company: this.currentFile?.company,
        }, fullText),
        oxdocPassword: null,
      };
    }
    if (lower.endsWith('.odt')) {
      const base64 = await exportToOdtBase64(model, title, fullText);
      return { content: { isBinary: true, base64, fileType: 'odt' }, oxdocPassword: null };
    }
    if (lower.endsWith('.epub')) {
      const base64 = await exportToEpubBase64(model, title, this.currentFile?.author || 'OfficeX', fullText);
      return { content: { isBinary: true, base64, fileType: 'epub' }, oxdocPassword: null };
    }
    if (model) {
      if (lower.endsWith('.docx') || lower.endsWith('.dotx') || lower.endsWith('.doc')) {
        const base64 = await DocxExporter.exportToBase64(model);
        return { content: { isBinary: true, base64, fileType: 'docx' }, oxdocPassword: null };
      }
      if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        return { content: DocxExporter.exportToHtml(model, title), oxdocPassword: null };
      }
      if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
        return { content: DocxExporter.exportToMarkdown(model), oxdocPassword: null };
      }
      if (lower.endsWith('.txt')) {
        return { content: fullText, oxdocPassword: null };
      }
    }
    if (lower.endsWith('.txt')) return { content: fullText, oxdocPassword: null };
    return { content: this.getDocumentContent(), oxdocPassword: null };
  }

  async getExportContent(targetPath: string): Promise<any> {
    const { content } = await this.getExportContentWithPassword(targetPath);
    return content;
  }

  private async tryExportPdf(targetPath: string): Promise<boolean> {
    const legacy = EditorAPI.getLegacy();
    const model = legacy?.getDocModel?.();
    const html = model
      ? DocxExporter.exportToHtml(model, this.currentFile?.name || 'Document')
      : `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(this.currentFile?.name || 'Document')}</title></head><body><pre>${escHtml(this.getFullDocumentText())}</pre></body></html>`;
    const ps = model?.sections?.[0]?.pageSetup;
    const orientation: 'portrait' | 'landscape' = ps && ps.width > ps.height ? 'landscape' : 'portrait';
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc?.invoke) {
      const res = await ipc.invoke('pdf:exportHtml', { outputPath: targetPath, html, orientation }).catch(() => null);
      if (res && typeof res === 'object' ? Boolean(res.success) : Boolean(res)) return true;
    }
    return false;
  }

  getDocumentContent(): string {
    const legacy = EditorAPI.getLegacy();
    if (legacy?.getDocModel) {
      try {
        const model = legacy.getDocModel();
        if (model) return JSON.stringify(model);
      } catch {}
    }
    if (legacy?.getFullDocumentText) {
      return legacy.getFullDocumentText();
    }
    return legacy?.getSelectedText?.() ?? '';
  }

  getFullDocumentText(): string {
    const legacy = EditorAPI.getLegacy();
    if (legacy?.getFullDocumentText) {
      return legacy.getFullDocumentText();
    }
    if (legacy?.getDocModel) {
      try {
        const model = legacy.getDocModel();
        if (model?.paras) {
          return model.paras.map((p: any) => (p.runs || []).map((r: any) => r.text || '').join('')).join('\n');
        }
      } catch {}
    }
    return '';
  }

  getPagesData(): { doc: any, layout: any, pages: any[] } | null {
    const legacy = EditorAPI.getLegacy();
    return legacy?.getPagesData?.() || null;
  }
}

export const FileEngine = new FileEngineImpl();
if (typeof window !== 'undefined') {
  (window as any).FileEngine = FileEngine;
  (window as any).DocxParser = DocxParser;
}
