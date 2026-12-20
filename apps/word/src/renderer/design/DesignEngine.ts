/**
 * DesignEngine.ts
 *
 * Stateful Design Engine for Talos Word.
 * Controls Themes (curated palettes), Font Sets, Paragraph Spacing,
 * Style Sets, Effects, Watermark, Page Color, and Page Borders.
 * Emits live updates applied directly to the document canvas.
 */

export interface ThemePalette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  heading: string;
  text: string;
  surface: string;
  swatches: string[];
}

export interface FontSet {
  id: string;
  name: string;
  headingFont: string;
  bodyFont: string;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number;
  angle: number;
  fontSize: number;
  imageUrl?: string;
}

export interface PageBorderConfig {
  style: 'none' | 'box' | 'shadow' | '3d' | 'double' | 'dashed' | 'dotted' | 'art';
  color: string;
  width: number;
}

export type SpacingPreset = 'normal' | 'none' | 'compact' | 'open' | 'relaxed';
export type StyleSetId = 'modern' | 'classic' | 'elegant' | 'pro' | 'minimal';
export type DesignEffectId = 'none' | 'shadow' | 'reflection' | 'glow' | 'soft_edge' | 'bevel' | 'rotation';

export interface DesignState {
  themeId: string;
  fontSetId: string;
  spacing: SpacingPreset;
  styleSet: StyleSetId;
  effect: DesignEffectId;
  watermark: WatermarkConfig;
  pageColor: string;
  pageBackgroundImage: string;
  pageBorder: PageBorderConfig;
  customAccent?: string;
  customHeadingFont?: string;
  customBodyFont?: string;
}

export const THEME_PALETTES: ThemePalette[] = [
  {
    id: 'office',
    name: 'Office Classic',
    primary: '#2b579a',
    secondary: '#1e3f70',
    accent: '#4472c4',
    heading: '#1f3864',
    text: '#1f2937',
    surface: '#ffffff',
    swatches: ['#2b579a', '#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#70ad47'],
  },
  {
    id: 'corporate',
    name: 'Corporate Navy',
    primary: '#0f2c59',
    secondary: '#1d5b79',
    accent: '#468b97',
    heading: '#0f2c59',
    text: '#1e293b',
    surface: '#f8fafc',
    swatches: ['#0f2c59', '#1d5b79', '#468b97', '#ef6262', '#f3aa60', '#94a3b8'],
  },
  {
    id: 'emerald',
    name: 'Emerald Studio',
    primary: '#065f46',
    secondary: '#047857',
    accent: '#10b981',
    heading: '#064e3b',
    text: '#1c1917',
    surface: '#f0fdf4',
    swatches: ['#065f46', '#047857', '#10b981', '#f59e0b', '#0ea5e9', '#64748b'],
  },
  {
    id: 'academic',
    name: 'Academic Burgundy',
    primary: '#7f1d1d',
    secondary: '#991b1b',
    accent: '#b45309',
    heading: '#450a0a',
    text: '#1c1917',
    surface: '#fffbeb',
    swatches: ['#7f1d1d', '#991b1b', '#b45309', '#d97706', '#57534e', '#a8a29e'],
  },
  {
    id: 'violet',
    name: 'Modern Violet',
    primary: '#4c1d95',
    secondary: '#6d28d9',
    accent: '#8b5cf6',
    heading: '#2e1065',
    text: '#1e1b4b',
    surface: '#faf5ff',
    swatches: ['#4c1d95', '#6d28d9', '#8b5cf6', '#ec4899', '#06b6d4', '#6366f1'],
  },
  {
    id: 'slate',
    name: 'Minimal Slate',
    primary: '#0f172a',
    secondary: '#334155',
    accent: '#0284c7',
    heading: '#0f172a',
    text: '#1e293b',
    surface: '#ffffff',
    swatches: ['#0f172a', '#334155', '#475569', '#0284c7', '#64748b', '#94a3b8'],
  },
];

export const FONT_SETS: FontSet[] = [
  { id: 'default', name: 'Office (Calibri / Segoe UI)', headingFont: "'Segoe UI', Calibri, sans-serif", bodyFont: "Calibri, 'Segoe UI', Arial, sans-serif" },
  { id: 'classic', name: 'Classic (Georgia / Times)', headingFont: "Georgia, 'Times New Roman', serif", bodyFont: "'Times New Roman', Georgia, serif" },
  { id: 'modern', name: 'Modern (Inter / Arial)', headingFont: "Inter, 'Segoe UI', Arial, sans-serif", bodyFont: "Inter, Arial, sans-serif" },
  { id: 'editorial', name: 'Editorial (Cambria / Garamond)', headingFont: "Cambria, Georgia, serif", bodyFont: "Garamond, 'Times New Roman', serif" },
  { id: 'tech', name: 'Technical (Trebuchet / Consolas)', headingFont: "'Trebuchet MS', 'Segoe UI', sans-serif", bodyFont: "Consolas, 'Courier New', monospace" },
];

export const DEFAULT_DESIGN_STATE: DesignState = {
  themeId: 'office',
  fontSetId: 'default',
  spacing: 'normal',
  styleSet: 'modern',
  effect: 'none',
  watermark: {
    enabled: false,
    text: 'CONFIDENTIAL',
    color: '#94a3b8',
    opacity: 0.22,
    angle: -32,
    fontSize: 64,
  },
  pageColor: '#ffffff',
  pageBackgroundImage: '',
  pageBorder: {
    style: 'none',
    color: '#2b579a',
    width: 2,
  },
};

type Listener = (state: DesignState) => void;

class DesignEngineImpl {
  private state: DesignState = {
    ...DEFAULT_DESIGN_STATE,
    watermark: { ...DEFAULT_DESIGN_STATE.watermark },
    pageBorder: { ...DEFAULT_DESIGN_STATE.pageBorder },
  };
  private listeners = new Set<Listener>();
  private events: Record<string, Function[]> = {};

  getState(): DesignState {
    return {
      ...this.state,
      watermark: { ...this.state.watermark },
      pageBorder: { ...this.state.pageBorder },
    };
  }

  getActiveTheme(): ThemePalette {
    const found = THEME_PALETTES.find(t => t.id === this.state.themeId) || THEME_PALETTES[0];
    if (this.state.customAccent) {
      return { ...found, accent: this.state.customAccent, primary: this.state.customAccent };
    }
    return found;
  }

  getActiveFontSet(): FontSet {
    const found = FONT_SETS.find(f => f.id === this.state.fontSetId) || FONT_SETS[0];
    return {
      ...found,
      headingFont: this.state.customHeadingFont || found.headingFont,
      bodyFont: this.state.customBodyFont || found.bodyFont,
    };
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.getState());
    return () => this.listeners.delete(fn);
  }

  on(event: string, callback: Function): () => void {
    if (!this.events[event]) this.events[event] = [];
    this.events[event].push(callback);
    return () => {
      this.events[event] = (this.events[event] || []).filter(cb => cb !== callback);
    };
  }

  private emit(event: string, payload?: any) {
    this.events[event]?.forEach(cb => cb(payload));
    const snapshot = this.getState();
    this.listeners.forEach(fn => fn(snapshot));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('officex:design-changed', { detail: snapshot }));
    }
  }

  requestDialog(dialog: 'watermark' | 'pageColor' | 'border' | 'theme' | 'fonts' | 'colors') {
    this.emit('DialogRequested', { dialog });
  }

  setTheme(themeId: string) {
    const palette = THEME_PALETTES.find(t => t.id === themeId) || THEME_PALETTES[0];
    this.state = {
      ...this.state,
      themeId: palette.id,
      customAccent: undefined,
      pageBorder: this.state.pageBorder.style !== 'none'
        ? { ...this.state.pageBorder, color: palette.primary }
        : this.state.pageBorder,
    };
    this.emit('ThemeChanged', { theme: palette });
  }

  setAccentColor(color: string) {
    this.state = { ...this.state, customAccent: color };
    this.emit('ColorsChanged', { accent: color });
  }

  resetColors() {
    this.state = { ...this.state, customAccent: undefined };
    this.emit('ColorsChanged', { reset: true });
  }

  setFontSet(fontSetId: string) {
    const fs = FONT_SETS.find(f => f.id === fontSetId) || FONT_SETS[0];
    this.state = {
      ...this.state,
      fontSetId: fs.id,
      customHeadingFont: undefined,
      customBodyFont: undefined,
    };
    this.emit('FontsChanged', { fontSet: fs });
  }

  setCustomFonts(headingFont?: string, bodyFont?: string) {
    this.state = {
      ...this.state,
      customHeadingFont: headingFont ?? this.state.customHeadingFont,
      customBodyFont: bodyFont ?? this.state.customBodyFont,
    };
    this.emit('FontsChanged', { customHeadingFont: this.state.customHeadingFont, customBodyFont: this.state.customBodyFont });
  }

  resetFonts() {
    this.state = { ...this.state, fontSetId: 'default', customHeadingFont: undefined, customBodyFont: undefined };
    this.emit('FontsChanged', { reset: true });
  }

  setSpacing(spacing: SpacingPreset) {
    this.state = { ...this.state, spacing };
    this.emit('SpacingChanged', { spacing });
  }

  setStyleSet(styleSet: StyleSetId) {
    this.state = { ...this.state, styleSet };
    this.emit('StyleSetChanged', { styleSet });
  }

  setEffect(effect: DesignEffectId) {
    this.state = { ...this.state, effect };
    this.emit('EffectChanged', { effect });
  }

  setWatermark(patch: Partial<WatermarkConfig>) {
    this.state = {
      ...this.state,
      watermark: {
        ...this.state.watermark,
        ...patch,
      },
    };
    this.emit('WatermarkChanged', this.state.watermark);
  }

  removeWatermark() {
    this.state = {
      ...this.state,
      watermark: { ...this.state.watermark, enabled: false, imageUrl: undefined },
    };
    this.emit('WatermarkChanged', this.state.watermark);
  }

  setPageColor(color: string) {
    this.state = { ...this.state, pageColor: color, pageBackgroundImage: '' };
    this.emit('PageColorChanged', { pageColor: color });
  }

  setPageBackground(cssBackground: string) {
    this.state = { ...this.state, pageBackgroundImage: cssBackground };
    this.emit('PageBackgroundChanged', { background: cssBackground });
  }

  removePageBackground() {
    this.state = { ...this.state, pageBackgroundImage: '', pageColor: '#ffffff' };
    this.emit('PageBackgroundChanged', { removed: true });
  }

  setPageBorder(patch: Partial<PageBorderConfig>) {
    this.state = {
      ...this.state,
      pageBorder: {
        ...this.state.pageBorder,
        ...patch,
      },
    };
    this.emit('PageBorderChanged', this.state.pageBorder);
  }

  removePageBorder() {
    this.state = {
      ...this.state,
      pageBorder: { ...this.state.pageBorder, style: 'none' },
    };
    this.emit('PageBorderChanged', this.state.pageBorder);
  }

  resetAll() {
    this.state = {
      ...DEFAULT_DESIGN_STATE,
      watermark: { ...DEFAULT_DESIGN_STATE.watermark },
      pageBorder: { ...DEFAULT_DESIGN_STATE.pageBorder },
    };
    this.emit('Reset', this.state);
  }

  saveThemeToStorage() {
    try {
      localStorage.setItem('officex_word_saved_theme', JSON.stringify(this.state));
      this.emit('ThemeSaved', this.state);
    } catch {}
  }

  loadThemeFromStorage() {
    try {
      const raw = localStorage.getItem('officex_word_saved_theme');
      if (raw) {
        const parsed = JSON.parse(raw);
        this.state = {
          ...DEFAULT_DESIGN_STATE,
          ...parsed,
          watermark: { ...DEFAULT_DESIGN_STATE.watermark, ...(parsed.watermark || {}) },
          pageBorder: { ...DEFAULT_DESIGN_STATE.pageBorder, ...(parsed.pageBorder || {}) },
        };
        this.emit('ThemeChanged', this.state);
      }
    } catch {}
  }
}

export const DesignEngine = new DesignEngineImpl();
