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

function sanitizeDocKey(key: string): string {
  return (key || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

function loadStrokes(docKey: string): InkStroke[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + docKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s: any) =>
        s &&
        (s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'eraser') &&
        typeof s.color === 'string' &&
        typeof s.width === 'number' &&
        Array.isArray(s.points)
    );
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
  } catch {
    // Ignore storage quota errors cleanly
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
    const item: InkStroke = {
      ...stroke,
      id: `ink_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.state.strokes = [...this.state.strokes, item];
    saveStrokes(this.state.docKey, this.state.strokes);
    this.emit();
  }

  undo() {
    if (this.state.strokes.length === 0) return;
    this.state.strokes = this.state.strokes.slice(0, -1);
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
