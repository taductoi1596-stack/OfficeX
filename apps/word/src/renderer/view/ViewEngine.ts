/**
 * ViewEngine
 *
 * Stateful View Engine managing Print Layout, Read Mode, Web Layout, Draft View,
 * Ruler, Gridlines, Navigation Pane, Zoom, Split Window, Page Display, Dark Mode.
 */

export type ViewMode = 'print' | 'read' | 'web' | 'outline' | 'draft' | 'fullscreen' | 'focus';
export type DarkModeSetting = 'light' | 'dark' | 'page';
export type PageDisplayMode = 'single' | 'double' | 'continuous' | 'horizontal' | 'vertical';

export interface ViewState {
  mode: ViewMode;
  showRuler: boolean;
  showGridlines: boolean;
  showNavigation: boolean;
  showStatusBar: boolean;
  showBookmarks: boolean;
  showMinimap: boolean;
  splitWindow: boolean;
  darkMode: DarkModeSetting;
  pageDisplay: PageDisplayMode;
  navTab: 'headings' | 'pages' | 'results';
  zoomLevel: number;
  lineFocus: boolean;
  textSpacing: boolean;
}

const DEFAULT_VIEW_STATE: ViewState = {
  mode: 'print',
  showRuler: true,
  showGridlines: false,
  showNavigation: false,
  showStatusBar: true,
  showBookmarks: false,
  showMinimap: false,
  splitWindow: false,
  darkMode: 'light',
  pageDisplay: 'single',
  navTab: 'headings',
  zoomLevel: 100,
  lineFocus: false,
  textSpacing: false,
};

type ViewListener = (state: ViewState) => void;

class ViewEngineImpl {
  private events: Record<string, Function[]> = {};
  private listeners = new Set<ViewListener>();
  private state: ViewState = { ...DEFAULT_VIEW_STATE };

  initialize() {
    // Boot sequence
  }

  dispose() {
    this.events = {};
    this.listeners.clear();
  }

  getState(): ViewState {
    return { ...this.state };
  }

  subscribe(callback: ViewListener): () => void {
    this.listeners.add(callback);
    callback(this.getState());
    return () => this.listeners.delete(callback);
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
    const snapshot = this.getState();
    this.listeners.forEach(fn => fn(snapshot));
  }

  SetMode(mode: string) {
    if (mode === 'dialog') {
      this.state.mode = this.state.mode === 'print' ? 'read' : 'print';
    } else if (['print', 'read', 'web', 'outline', 'draft', 'fullscreen', 'focus'].includes(mode)) {
      this.state.mode = mode as ViewMode;
    }
    this.emit('ViewChanged', { mode: this.state.mode });
  }

  Show(item: string) {
    if (item === 'ruler') {
      this.state.showRuler = !this.state.showRuler;
    } else if (item === 'gridlines') {
      this.state.showGridlines = !this.state.showGridlines;
    } else if (item === 'navigation') {
      this.state.showNavigation = !this.state.showNavigation;
    } else if (item === 'statusbar') {
      this.state.showStatusBar = !this.state.showStatusBar;
    } else if (item === 'bookmarks') {
      this.state.showBookmarks = !this.state.showBookmarks;
    } else if (item === 'minimap') {
      this.state.showMinimap = !this.state.showMinimap;
    }
    this.emit('ShowChanged', { item, state: this.getState() });
  }

  SetShow(item: 'ruler' | 'gridlines' | 'navigation' | 'statusbar', visible: boolean) {
    if (item === 'ruler') this.state.showRuler = visible;
    if (item === 'gridlines') this.state.showGridlines = visible;
    if (item === 'navigation') this.state.showNavigation = visible;
    if (item === 'statusbar') this.state.showStatusBar = visible;
    this.emit('ShowChanged', { item, visible });
  }

  Zoom(level: string, customValue?: number) {
    if (level === 'in') {
      this.state.zoomLevel = Math.min(400, this.state.zoomLevel + 10);
    } else if (level === 'out') {
      this.state.zoomLevel = Math.max(25, this.state.zoomLevel - 10);
    } else if (level === '100') {
      this.state.zoomLevel = 100;
    } else if (level === 'custom' && typeof customValue === 'number') {
      this.state.zoomLevel = Math.min(400, Math.max(25, Math.round(customValue)));
    } else if (level === 'dialog') {
      this.emit('ZoomDialogRequested');
      return;
    }
    this.emit('ZoomChanged', { level, zoomLevel: this.state.zoomLevel });
  }

  SyncZoomFromEditor(zoomPercent: number) {
    this.state.zoomLevel = Math.round(zoomPercent);
  }

  Window(action: string) {
    if (action === 'split') {
      this.state.splitWindow = !this.state.splitWindow;
      this.emit(this.state.splitWindow ? 'WindowSplit' : 'WindowMerged');
    } else if (action === 'remove_split') {
      this.state.splitWindow = false;
      this.emit('WindowMerged');
    } else if (action === 'new') {
      this.emit('NewWindowRequested');
    } else if (action === 'sidebyside') {
      this.state.splitWindow = true;
      this.emit('WindowSplit');
    } else {
      this.emit('WindowAction', { action });
    }
  }

  Navigation(action: string) {
    if (action === 'headings' || action === 'pages' || action === 'results') {
      this.state.navTab = action;
      this.state.showNavigation = true;
    } else {
      this.state.showNavigation = !this.state.showNavigation;
    }
    this.emit('NavigationOpened', { action, open: this.state.showNavigation });
  }

  ShowPane(pane: string) {
    this.emit('PaneAction', { action: 'show', pane });
  }

  HidePane(pane: string) {
    this.emit('PaneAction', { action: 'hide', pane });
  }

  PageDisplay(display: string) {
    if (['single', 'double', 'continuous', 'horizontal', 'vertical'].includes(display)) {
      this.state.pageDisplay = display as PageDisplayMode;
    }
    this.emit('PageDisplayChanged', { display: this.state.pageDisplay });
  }

  DarkMode(mode: string) {
    if (mode === 'dialog' || mode === 'toggle') {
      this.state.darkMode = this.state.darkMode === 'light' ? 'dark' : 'light';
    } else if (mode === 'dark' || mode === 'ui') {
      this.state.darkMode = 'dark';
    } else if (mode === 'page') {
      this.state.darkMode = this.state.darkMode === 'page' ? 'dark' : 'page';
    } else if (mode === 'light') {
      this.state.darkMode = 'light';
    }
    this.emit(this.state.darkMode === 'light' ? 'DarkModeDisabled' : 'DarkModeEnabled', {
      darkMode: this.state.darkMode,
    });
  }

  Immersive(action: string) {
    if (action === 'linefocus') this.state.lineFocus = !this.state.lineFocus;
    if (action === 'textspacing') this.state.textSpacing = !this.state.textSpacing;
    if (action === 'dialog' || action === 'readcolor') {
      this.state.mode = this.state.mode === 'read' ? 'print' : 'read';
    }
    this.emit('ImmersiveChanged', { action, state: this.getState() });
  }

  Performance(level: string) {
    this.emit('PerformanceChanged', { level });
  }

  AI(action: string) {
    this.emit('AIViewOpened', { action });
  }
}

export const ViewEngine = new ViewEngineImpl();
