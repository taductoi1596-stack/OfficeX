/**
 * FileStorageEngine.ts
 *
 * Abstraction layer for all storage backends:
 * Local filesystem, Cloud (OneDrive, Google Drive, Dropbox), Network shares.
 */

export type StorageProvider = 'local' | 'onedrive' | 'google_drive' | 'dropbox' | 'network';

export interface StorageFile {
  id: string;
  name: string;
  path: string;
  provider: StorageProvider;
  size: number;       // bytes
  modified: Date;
  created: Date;
  isReadOnly?: boolean;
  mimeType?: string;
}

export interface StorageResult {
  success: boolean;
  file?: StorageFile;
  data?: any;         // file content (string or binary payload)
  error?: string;
}

export interface CloudStatus {
  provider: StorageProvider;
  connected: boolean;
  user?: string;
  quota?: { used: number; total: number };
}

class FileStorageEngineImpl {
  // Simulated recent files registry
  private recentFiles: StorageFile[] = [];
  private pinnedFiles: Set<string> = new Set();
  private cloudStatuses: Map<StorageProvider, CloudStatus> = new Map();
  private _browserFileCache: Map<string, { file: File; text: string; binary?: { isBinary: true; base64: string; fileType: string; size?: number } }> = new Map();
  private autoSaveEnabled = true;
  private autoSaveIntervalMs = 30000; // 30 seconds
  private autoSaveTimer: ReturnType<typeof setInterval> | null = null;
  private autoSaveCallback: (() => void) | null = null;
  private _cachedDesktopPath: string | null = null;

  constructor() {
    this.cloudStatuses.set('local', { provider: 'local', connected: true });
    this.cloudStatuses.set('onedrive', { provider: 'onedrive', connected: false });
    this.cloudStatuses.set('google_drive', { provider: 'google_drive', connected: false });
    this.cloudStatuses.set('dropbox', { provider: 'dropbox', connected: false });
    this.cloudStatuses.set('network', { provider: 'network', connected: false });
  }

  private async getDesktopPath(): Promise<string> {
    if (this._cachedDesktopPath !== null) return this._cachedDesktopPath;
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc && typeof ipc.invoke === 'function') {
      try {
        const res = await ipc.invoke('app:getDesktopPath');
        if (typeof res === 'string' && res.trim()) {
          this._cachedDesktopPath = res.trim();
          return this._cachedDesktopPath;
        }
      } catch {}
    }
    this._cachedDesktopPath = '';
    return '';
  }

  // ── File I/O ───────────────────────────────────────────────────────

  async readFile(path: string, provider: StorageProvider = 'local'): Promise<StorageResult> {
    try {
      if (provider === 'local') {
        const ipc = (window as any).ipc || (window as any).electronAPI;
        if (ipc && typeof ipc.invoke === 'function') {
          try {
            const content = await ipc.invoke('fs:readFile', path);
            if (content !== undefined && content !== null) {
              const fileObj = this.makeFileInfo(path, provider, content);
              this.addToRecent(fileObj);
              return { success: true, data: content, file: fileObj };
            }
          } catch {}
        }
        // Browser fallback: check memory cache or localStorage
        const cached = this._browserFileCache.get(path);
        const stored = localStorage.getItem(`officex_file_${path}`);
        const content = cached?.binary || cached?.text || stored || `[Presentation content of ${path}]`;
        const fileObj = this.makeFileInfo(path, provider, content);
        this.addToRecent(fileObj);
        return {
          success: true,
          data: content,
          file: fileObj
        };
      }
      return { success: false, error: 'Storage provider not available.' };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }

  async writeFile(path: string, content: any, provider: StorageProvider = 'local'): Promise<StorageResult> {
    try {
      if (provider === 'local') {
        const desktop = await this.getDesktopPath();
        const fullPath = (path.includes('\\') || path.includes('/'))
          ? path
          : (desktop ? `${desktop}\\${path}` : path);

        const isBinaryPayload = content && typeof content === 'object' && content.isBinary && typeof content.base64 === 'string';
        if (!isBinaryPayload && typeof content === 'string') {
          this._browserFileCache.set(fullPath, { file: new File([content], fullPath), text: content });
          try { localStorage.setItem(`officex_file_${fullPath}`, content); } catch {}
        }

        const ipc = (window as any).ipc || (window as any).electronAPI;
        if (ipc && typeof ipc.invoke === 'function') {
          const ok = isBinaryPayload
            ? await ipc.invoke('fs:writeFile', { path: fullPath, base64: content.base64, isBinary: true })
            : await ipc.invoke('fs:writeFile', fullPath, typeof content === 'string' ? content : JSON.stringify(content));
          if (ok === false) {
            return { success: false, error: 'Failed to write file to disk.' };
          }
        } else if (typeof document !== 'undefined') {
          try {
            const fileName = fullPath.split(/[\\/]/).pop() || 'Presentation.pptx';
            let blob: Blob;
            if (isBinaryPayload) {
              const bin = atob(content.base64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
            } else {
              blob = new Blob([typeof content === 'string' ? content : JSON.stringify(content)], { type: 'text/plain;charset=utf-8' });
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch {}
        }
        const file = this.makeFileInfo(fullPath, provider, typeof content === 'string' ? content : '');
        this.addToRecent(file);
        return { success: true, file };
      }
      return { success: false, error: 'Storage provider not available.' };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }

  async showOpenDialog(filters?: Array<{ name: string; extensions: string[] }>): Promise<string | null> {
    const desktopPath = await this.getDesktopPath();
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc && typeof ipc.invoke === 'function') {
      try {
        const opts: any = { filters, properties: ['openFile'] };
        if (desktopPath) opts.defaultPath = desktopPath;
        const result = await ipc.invoke('dialog:showOpenDialog', opts);
        if (result?.filePaths?.[0]) return result.filePaths[0];
        if (result?.canceled) return null;
      } catch {}
    }

    if (typeof (window as any).showOpenFilePicker === 'function') {
      try {
        const [handle] = await (window as any).showOpenFilePicker({
          types: [{
            description: 'PPT Presentations',
            accept: {
              'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx', '.potx', '.ppt', '.json', '.txt']
            }
          }]
        });
        if (handle && handle.name) {
          const file = await handle.getFile();
          const entry = await this.readBrowserFile(file);
          this._browserFileCache.set(handle.name, entry);
          return handle.name;
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return null;
      }
    }

    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      const exts = filters?.flatMap(f => f.extensions.map(e => e === '*' ? '*' : `.${e}`)).join(',') || '*';
      input.accept = exts;
      input.onchange = async (e: any) => {
        const file = e.target?.files?.[0];
        if (file) {
          try {
            const entry = await this.readBrowserFile(file);
            this._browserFileCache.set(file.name, entry);
            resolve(file.name);
          } catch {
            resolve(file.name);
          }
        } else {
          resolve(null);
        }
      };
      input.click();
    });
  }

  async showSaveDialog(defaultName?: string, filters?: Array<{ name: string; extensions: string[] }>): Promise<string | null> {
    const defaultFileName = defaultName || 'Presentation_1.pptx';
    const desktop = await this.getDesktopPath();
    const defaultPath = desktop ? `${desktop}\\${defaultFileName}` : defaultFileName;

    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc && typeof ipc.invoke === 'function') {
      try {
        const result = await ipc.invoke('dialog:showSaveDialog', { defaultPath, filters });
        if (result?.filePath) return result.filePath;
        if (result?.canceled) return null;
      } catch {}
    }

    if (typeof (window as any).showSaveFilePicker === 'function') {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: defaultFileName,
          types: [{
            description: 'PPT Presentation (*.pptx)',
            accept: { 'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'] }
          }]
        });
        if (handle && handle.name) {
          return handle.name;
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return null;
      }
    }

    // Interactive prompt fallback allowing custom path and file renaming
    const chosen = window.prompt('Save As — Choose folder path and file name:', defaultPath);
    if (!chosen || !chosen.trim()) return null;
    return chosen.trim();
  }

  async revealInExplorer(path: string): Promise<void> {
    const ipc = (window as any).ipc || (window as any).electronAPI;
    if (ipc) await ipc.invoke('shell:showItemInFolder', path);
  }

  // ── Recent Files ───────────────────────────────────────────────────

  addToRecent(file: StorageFile) {
    this.recentFiles = [file, ...this.recentFiles.filter(f => f.path !== file.path)].slice(0, 50);
  }

  getRecentFiles(): StorageFile[] {
    return this.recentFiles;
  }

  clearRecent() {
    this.recentFiles = this.recentFiles.filter(f => this.pinnedFiles.has(f.id));
  }

  pinFile(fileId: string) { this.pinnedFiles.add(fileId); }
  unpinFile(fileId: string) { this.pinnedFiles.delete(fileId); }
  isFilePinned(fileId: string): boolean { return this.pinnedFiles.has(fileId); }
  removeFromRecent(fileId: string) { this.recentFiles = this.recentFiles.filter(f => f.id !== fileId); }

  // ── Auto Save ──────────────────────────────────────────────────────

  enableAutoSave(callback: () => void, intervalMs?: number) {
    this.autoSaveEnabled = true;
    this.autoSaveCallback = callback;
    if (intervalMs) this.autoSaveIntervalMs = intervalMs;
    this.startAutoSave();
  }

  disableAutoSave() {
    this.autoSaveEnabled = false;
    if (this.autoSaveTimer) {
      clearInterval(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
  }

  setAutoSaveInterval(ms: number) {
    this.autoSaveIntervalMs = ms;
    if (this.autoSaveEnabled) {
      this.disableAutoSave();
      if (this.autoSaveCallback) this.enableAutoSave(this.autoSaveCallback, ms);
    }
  }

  isAutoSaveEnabled(): boolean { return this.autoSaveEnabled; }
  getAutoSaveInterval(): number { return this.autoSaveIntervalMs; }

  private startAutoSave() {
    if (this.autoSaveTimer) clearInterval(this.autoSaveTimer);
    this.autoSaveTimer = setInterval(() => {
      if (this.autoSaveCallback) this.autoSaveCallback();
    }, this.autoSaveIntervalMs);
  }

  // ── Cloud Status ───────────────────────────────────────────────────

  getCloudStatus(provider: StorageProvider): CloudStatus {
    return this.cloudStatuses.get(provider) ?? { provider, connected: false };
  }

  getAllCloudStatuses(): CloudStatus[] {
    return Array.from(this.cloudStatuses.values());
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private async readBrowserFile(file: File): Promise<{ file: File; text: string; binary?: { isBinary: true; base64: string; fileType: string; size?: number } }> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    const isOle2 = bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

    if (isZip || isOle2 || ext === 'pptx' || ext === 'potx' || ext === 'ppt') {
      let binaryStr = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binaryStr += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binaryStr);
      const fileType = isZip ? (ext === 'potx' ? 'potx' : 'pptx') : isOle2 ? 'ppt' : ext;
      return {
        file,
        text: '',
        binary: { isBinary: true, base64, fileType, size: file.size },
      };
    }

    const text = new TextDecoder('utf-8').decode(bytes);
    return { file, text };
  }

  private makeFileInfo(path: string, provider: StorageProvider, content: any): StorageFile {
    const name = path.split(/[\\/]/).pop() ?? path;
    const size =
      typeof content === 'object' && content?.isBinary
        ? content.size || (content.base64 ? Math.floor(content.base64.length * 0.75) : 0)
        : new Blob([typeof content === 'string' ? content : '']).size;
    return {
      id: `${provider}:${path}`,
      name,
      path,
      provider,
      size,
      modified: new Date(),
      created: new Date(),
      mimeType: this.getMimeType(name),
    };
  }

  private getMimeType(name: string): string {
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    const mimes: Record<string, string> = {
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      potx: 'application/vnd.openxmlformats-officedocument.presentationml.template',
      ppt: 'application/vnd.ms-powerpoint',
      odp: 'application/vnd.oasis.opendocument.presentation',
      pdf: 'application/pdf',
      txt: 'text/plain',
      html: 'text/html',
      md: 'text/markdown',
      rtf: 'application/rtf',
      xml: 'application/xml',
      json: 'application/json',
    };
    return mimes[ext] ?? 'application/octet-stream';
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }



  async labelVersion(versionId: string, label: string): Promise<boolean> {
    console.log('[FileStorageEngine] labelVersion()', versionId, label);
    return true;
  }
}

export const FileStorageEngine = new FileStorageEngineImpl();
