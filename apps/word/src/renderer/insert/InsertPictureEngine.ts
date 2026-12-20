/**
 * InsertPictureEngine
 *
 * Handles inserting pictures from device, online URL (clean modal event instead of alert),
 * drag-drop, and clipboard paste.
 */
import { EditorAPI } from '../editorApi';
import { sanitizeImageUrl } from '../utils/sanitize';

class InsertPictureEngineImpl {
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

  Picture(action: string) {
    if (action === 'file') {
      this.openFilePicker();
    } else if (action === 'online') {
      this.emit('OnlineImageModalRequested');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('officex:open-online-image-modal'));
      }
    }
  }

  insertFromUrl(url: string, width = 420, height = 280) {
    const clean = sanitizeImageUrl(url);
    if (!clean) {
      this.emit('ImageError', { message: 'URL ảnh không hợp lệ hoặc không được hỗ trợ.' });
      return;
    }
    const clampedW = Math.min(700, Math.max(40, Number.isFinite(width) && width > 0 ? Math.round(width) : 420));
    const clampedH = Math.min(900, Math.max(40, Number.isFinite(height) && height > 0 ? Math.round(height) : 280));
    const api = EditorAPI.getLegacy() as any;
    if (api?.insertImage) {
      api.insertImage(clean, clampedW, clampedH);
    }
    this.emit('ImageInserted', { url: clean, width: clampedW, height: clampedH });
  }

  private openFilePicker() {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png, image/jpeg, image/gif, image/bmp, image/tiff, image/webp, image/svg+xml, image/x-icon, image/heic, image/avif';
    input.onchange = (e: any) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        this.processImages(Array.from(files));
      }
    };
    input.click();
  }

  private async processImages(files: File[]) {
    for (const file of files) {
      await this.processSingleImage(file);
    }
  }

  private processSingleImage(file: File): Promise<void> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        const img = new Image();
        img.onload = () => {
          this.insertIntoDocument(img, file.name);
          resolve();
        };
        img.onerror = () => {
          this.emit('ImageError', { message: `Không thể tải ảnh: ${file.name}` });
          resolve();
        };
        img.src = dataUrl;
      };
      reader.onerror = () => {
        this.emit('ImageError', { message: `Không thể đọc file: ${file.name}` });
        resolve();
      };
      reader.readAsDataURL(file);
    });
  }

  private insertIntoDocument(img: HTMLImageElement, _filename: string) {
    const maxPrintableWidth = 600;
    let finalWidth = img.width || 400;
    let finalHeight = img.height || 300;
    if (finalWidth > maxPrintableWidth) {
      const ratio = maxPrintableWidth / finalWidth;
      finalWidth = maxPrintableWidth;
      finalHeight = Math.round(finalHeight * ratio);
    }
    const api = EditorAPI.getLegacy() as any;
    if (api?.insertImage) {
      api.insertImage(img.src, finalWidth, finalHeight);
    }
    this.emit('ImageInserted', { width: finalWidth, height: finalHeight });
  }

  handleDrop(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      const imageFiles = Array.from(e.dataTransfer.files).filter(file => file.type.startsWith('image/'));
      if (imageFiles.length > 0) {
        this.processImages(imageFiles);
      }
    }
  }

  handlePaste(e: ClipboardEvent) {
    if (!e.clipboardData) return;
    const items = Array.from(e.clipboardData.items);
    const imageItems = items.filter(item => item.kind === 'file' && item.type.startsWith('image/'));
    if (imageItems.length > 0) {
      e.preventDefault();
      const files = imageItems.map(item => item.getAsFile()).filter(Boolean) as File[];
      if (files.length > 0) {
        this.processImages(files);
        return;
      }
    }
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      const imageFiles = Array.from(e.clipboardData.files).filter(file => file.type.startsWith('image/'));
      if (imageFiles.length > 0) {
        e.preventDefault();
        this.processImages(imageFiles);
      }
    }
  }
}

export const InsertPictureEngine = new InsertPictureEngineImpl();
