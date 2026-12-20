/**
 * ReferenceEngine
 *
 * Stateful References Engine managing Table of Contents (auto-generated from
 * document headings), Footnotes, Endnotes, Citations, Bibliographies, Captions,
 * Cross References, Bookmarks, Index, and Academic Styles.
 */

export type CitationStyle = 'APA' | 'MLA' | 'CHICAGO' | 'IEEE' | 'ISO690' | 'HARVARD';

export interface CitationSource {
  id: string;
  author: string;
  title: string;
  year: string;
  publisher?: string;
  type: 'book' | 'article' | 'website' | 'report';
}

export interface NoteItem {
  id: string;
  number: number;
  kind: 'footnote' | 'endnote';
  text: string;
}

class ReferenceEngineImpl {
  private events: Record<string, Function[]> = {};
  private style: CitationStyle = 'APA';
  private sources: CitationSource[] = [
    {
      id: 'src_default_1',
      author: 'Nguyen, V. A.',
      title: 'Kỹ thuật soạn thảo văn bản hiện đại',
      year: '2026',
      publisher: 'NXB Khoa học',
      type: 'book',
    },
  ];
  private footnoteCount = 0;
  private endnoteCount = 0;
  private figureCount = 0;
  private tableCaptionCount = 0;
  private equationCaptionCount = 0;
  private notes: NoteItem[] = [];
  private bookmarks: string[] = [];
  private indexEntries: string[] = [];

  initialize() {
    // Boot sequence
  }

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

  getStyle(): CitationStyle {
    return this.style;
  }

  getSources(): CitationSource[] {
    return [...this.sources];
  }

  addSource(source: Omit<CitationSource, 'id'>): CitationSource {
    const item: CitationSource = {
      ...source,
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.sources.push(item);
    this.emit('SourcesUpdated', this.getSources());
    return item;
  }

  deleteSource(id: string) {
    this.sources = this.sources.filter(s => s.id !== id);
    this.emit('SourcesUpdated', this.getSources());
  }

  formatInlineCitation(source: CitationSource, style: CitationStyle = this.style): string {
    const lastName = source.author.split(',')[0].trim() || source.author;
    switch (style) {
      case 'MLA': return `(${lastName})`;
      case 'IEEE': {
        const idx = Math.max(1, this.sources.findIndex(s => s.id === source.id) + 1);
        return `[${idx}]`;
      }
      case 'CHICAGO': return `(${lastName} ${source.year})`;
      case 'HARVARD':
      case 'ISO690':
      case 'APA':
      default:
        return `(${lastName}, ${source.year})`;
    }
  }

  formatBibliographyEntry(source: CitationSource, index: number, style: CitationStyle = this.style): string {
    const pub = source.publisher ? `. ${source.publisher}` : '';
    switch (style) {
      case 'IEEE':
        return `[${index + 1}] ${source.author}, "${source.title}," ${source.year}${pub}.`;
      case 'MLA':
        return `${source.author}. ${source.title}.${pub ? ` ${source.publisher},` : ''} ${source.year}.`;
      case 'CHICAGO':
        return `${source.author}. ${source.year}. ${source.title}${pub}.`;
      case 'APA':
      default:
        return `${source.author} (${source.year}). ${source.title}${pub}.`;
    }
  }

  nextFootnoteNumber(): number {
    this.footnoteCount += 1;
    return this.footnoteCount;
  }

  nextEndnoteNumber(): number {
    this.endnoteCount += 1;
    return this.endnoteCount;
  }

  addNote(kind: 'footnote' | 'endnote', text: string): NoteItem {
    const num = kind === 'footnote' ? this.nextFootnoteNumber() : this.nextEndnoteNumber();
    const note: NoteItem = { id: `note_${Date.now()}`, number: num, kind, text };
    this.notes.push(note);
    return note;
  }

  nextCaption(kind: 'figure' | 'table' | 'equation'): string {
    if (kind === 'table') {
      this.tableCaptionCount += 1;
      return `Bảng ${this.tableCaptionCount}`;
    }
    if (kind === 'equation') {
      this.equationCaptionCount += 1;
      return `Phương trình ${this.equationCaptionCount}`;
    }
    this.figureCount += 1;
    return `Hình ${this.figureCount}`;
  }

  addBookmark(name: string) {
    if (name.trim() && !this.bookmarks.includes(name.trim())) {
      this.bookmarks.push(name.trim());
    }
  }

  getBookmarks(): string[] {
    return [...this.bookmarks];
  }

  addIndexEntry(term: string) {
    if (term.trim() && !this.indexEntries.includes(term.trim())) {
      this.indexEntries.push(term.trim());
    }
  }

  getIndexEntries(): string[] {
    return [...this.indexEntries];
  }

  // Command APIs
  InsertTOC(type: string) {
    this.emit('TOCInserted', { type });
  }

  UpdateTOC(action: string) {
    this.emit('TOCUpdated', { action });
  }

  InsertFootnote(action: string) {
    this.emit('FootnoteAction', { action });
  }

  InsertEndnote(action: string) {
    this.emit('EndnoteAction', { action });
  }

  InsertCitation(action: string) {
    this.emit('CitationAction', { action });
  }

  InsertBibliography(action: string) {
    this.emit('BibliographyUpdated', { action });
  }

  InsertCaption(action: string) {
    this.emit('CaptionInserted', { action });
  }

  InsertCrossReference(action: string) {
    this.emit('CrossReferenceInserted', { action });
  }

  InsertBookmark(action: string) {
    this.emit('BookmarkAction', { action });
  }

  InsertIndex(action: string) {
    this.emit('IndexAction', { action });
  }

  InsertTableFigures(action: string) {
    this.emit('TableFiguresInserted', { action });
  }

  InsertAuthorities(action: string) {
    this.emit('AuthoritiesAction', { action });
  }

  Navigation(action: string) {
    this.emit('NavigationAction', { action });
  }

  UpdateFields(action: string) {
    this.emit('FieldsUpdated', { action });
  }

  AcademicStyle(style: string) {
    const upper = style.toUpperCase() as CitationStyle;
    if (['APA', 'MLA', 'CHICAGO', 'IEEE', 'ISO690', 'HARVARD'].includes(upper)) {
      this.style = upper;
    }
    this.emit('AcademicStyleChanged', { style: this.style });
  }

  GenerateAI(action: string) {
    this.emit('ReferenceValidated', { action });
  }
}

export const ReferenceEngine = new ReferenceEngineImpl();
