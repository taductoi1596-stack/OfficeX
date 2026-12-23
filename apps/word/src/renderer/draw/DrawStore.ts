/**
 * DrawStore.ts
 *
 * Reactive ink/drawing store for Word's Draw tab.
 * Persists strokes per document in localStorage.
 */

export type DrawTool = 'select' | 'pen' | 'highlighter' | 'eraser';

export interface InkPoint {
  x: number;
  y: number;
}

export interface InkStroke {
  id: string;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  width: number;
  points: InkPoint[];
  pageIdx?: number;
}

export interface DrawState {
  tool: DrawTool;
  color: string;
  penWidth: number;
  highlighterWidth: number;
  eraserWidth: number;
  docKey: string;
  strokes: InkStroke[];
}

const STORAGE_PREFIX = 'officex_word_ink_';

function fnv1aHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0');
}

function sanitizeDocKey(key: string): string {
  const raw = key || 'default';
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
  return `${clean}_${fnv1aHash(raw)}`;
}

function distToSegment(p: InkPoint, a: InkPoint, b: InkPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function strokeIntersectsEraser(stroke: InkStroke, eraserPoints: InkPoint[], eraserWidth: number): boolean {
  if (!stroke.points.length || !eraserPoints.length) return false;
  const threshold = (eraserWidth + stroke.width) / 2;

  for (const ep of eraserPoints) {
    if (stroke.points.length === 1) {
      if (Math.hypot(ep.x - stroke.points[0].x, ep.y - stroke.points[0].y) <= threshold) return true;
      continue;
    }
    for (let i = 0; i < stroke.points.length - 1; i++) {
      if (distToSegment(ep, stroke.points[i], stroke.points[i + 1]) <= threshold) return true;
    }
  }
  // Also check stroke points against eraser segments (handles fast eraser swipes)
  for (let i = 0; i < eraserPoints.length - 1; i++) {
    const a = eraserPoints[i];
    const b = eraserPoints[i + 1];
    for (const sp of stroke.points) {
      if (distToSegment(sp, a, b) <= threshold) return true;
    }
  }
  return false;
}

function loadStrokes(docKey: string): InkStroke[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + docKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s: any) =>
          s &&
          (s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'eraser') &&
          typeof s.color === 'string' &&
          typeof s.width === 'number' &&
          Array.isArray(s.points)
      )
      .map((s: any) => ({
        ...s,
        pageIdx: typeof s.pageIdx === 'number' && Number.isFinite(s.pageIdx) && s.pageIdx >= 0 ? Math.floor(s.pageIdx) : 0,
      }));
  } catch {
    return [];
  }
}

function saveStrokes(docKey: string, strokes: InkStroke[]) {
  try {
    if (strokes.length === 0) {
      localStorage.removeItem(STORAGE_PREFIX + docKey);
    } else {
      localStorage.setItem(STORAGE_PREFIX + docKey, JSON.stringify(strokes));
    }
  } catch (err: any) {
    const isQuota = err?.name === 'QuotaExceededError' || err?.code === 22 || err?.code === 1014;
    if (isQuota) {
      console.warn('[DrawStore] localStorage quota exceeded while saving ink strokes.', err);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('officex:draw-warning', {
          detail: { code: 'QUOTA_EXCEEDED', message: 'Bộ nhớ cục bộ đã đầy — không thể lưu thêm nét vẽ mới.' },
        }));
      }
    } else {
      console.warn('[DrawStore] Failed to save ink strokes:', err);
    }
  }
}

type DrawListener = (state: DrawState) => void;

class DrawStoreImpl {
  private listeners = new Set<DrawListener>();
  private state: DrawState = {
    tool: 'select',
    color: '#1d4ed8',
    penWidth: 3,
    highlighterWidth: 18,
    eraserWidth: 20,
    docKey: 'default',
    strokes: loadStrokes('default'),
  };

  getState(): DrawState {
    return {
      ...this.state,
      strokes: [...this.state.strokes],
    };
  }

  getActiveWidth(): number {
    if (this.state.tool === 'highlighter') return this.state.highlighterWidth;
    if (this.state.tool === 'eraser') return this.state.eraserWidth;
    return this.state.penWidth;
  }

  subscribe(listener: DrawListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private emit() {
    const snap = this.getState();
    this.listeners.forEach((fn) => fn(snap));
  }

  setDocKey(rawKey: string) {
    const safeKey = sanitizeDocKey(rawKey);
    if (safeKey === this.state.docKey) return;
    this.state.docKey = safeKey;
    this.state.strokes = loadStrokes(safeKey);
    this.emit();
  }

  /** Preserve current in-memory ink strokes when a newly created/unsaved doc gets its first path or cloud ID. */
  migrateDocKey(rawKey: string) {
    const safeKey = sanitizeDocKey(rawKey);
    if (safeKey === this.state.docKey) return;
    const prevKey = this.state.docKey;
    const currentStrokes = [...this.state.strokes];
    this.state.docKey = safeKey;
    if (currentStrokes.length > 0) {
      this.state.strokes = currentStrokes;
      saveStrokes(safeKey, currentStrokes);
      try {
        localStorage.removeItem(`${STORAGE_PREFIX}${prevKey}`);
      } catch {}
    } else {
      this.state.strokes = loadStrokes(safeKey);
    }
    this.emit();
  }

  setTool(tool: DrawTool) {
    if (this.state.tool === tool) return;
    this.state.tool = tool;
    this.emit();
  }

  setColor(color: string) {
    this.state.color = color;
    this.emit();
  }

  setWidth(width: number) {
    const w = Math.max(1, Math.min(64, Math.round(width)));
    if (this.state.tool === 'highlighter') {
      this.state.highlighterWidth = w;
    } else if (this.state.tool === 'eraser') {
      this.state.eraserWidth = w;
    } else {
      this.state.penWidth = w;
    }
    this.emit();
  }

  addStroke(stroke: Omit<InkStroke, 'id'>) {
    if (!stroke.points.length) return;
    if (stroke.tool === 'eraser') {
      this.eraseAtPoints(stroke.pageIdx ?? 0, stroke.points, stroke.width);
      return;
    }
    const item: InkStroke = {
      ...stroke,
      pageIdx: typeof stroke.pageIdx === 'number' && stroke.pageIdx >= 0 ? Math.floor(stroke.pageIdx) : 0,
      id: `ink_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.state.strokes = [...this.state.strokes, item];
    saveStrokes(this.state.docKey, this.state.strokes);
    this.emit();
  }

  eraseAtPoints(pageIdx: number, eraserPoints: InkPoint[], eraserWidth: number): number {
    if (!eraserPoints.length || this.state.strokes.length === 0) return 0;
    const before = this.state.strokes.length;
    const next = this.state.strokes.filter((s) => {
      if ((s.pageIdx ?? 0) !== pageIdx) return true;
      return !strokeIntersectsEraser(s, eraserPoints, eraserWidth);
    });
    const removed = before - next.length;
    if (removed > 0) {
      this.state.strokes = next;
      saveStrokes(this.state.docKey, this.state.strokes);
      this.emit();
    }
    return removed;
  }

  undo(pageIdx?: number) {
    if (this.state.strokes.length === 0) return;
    if (typeof pageIdx === 'number') {
      let removeIdx = -1;
      for (let i = this.state.strokes.length - 1; i >= 0; i--) {
        if ((this.state.strokes[i].pageIdx ?? 0) === pageIdx) {
          removeIdx = i;
          break;
        }
      }
      if (removeIdx === -1) return;
      this.state.strokes = this.state.strokes.filter((_, i) => i !== removeIdx);
    } else {
      this.state.strokes = this.state.strokes.slice(0, -1);
    }
    saveStrokes(this.state.docKey, this.state.strokes);
    this.emit();
  }

  clear() {
    if (this.state.strokes.length === 0) return;
    this.state.strokes = [];
    saveStrokes(this.state.docKey, this.state.strokes);
    this.emit();
  }
}

export const DrawStore = new DrawStoreImpl();
