/**
 * ReviewEngine
 *
 * Stateful Review Engine managing Track Changes, Comments (persisted in localStorage),
 * Spellcheck (Vietnamese/English toggle), Document Protection (Read-Only),
 * Word/Character/Reading-time stats, and Accessibility checks.
 */

export interface CommentReply {
  id: string;
  author: string;
  text: string;
  timestamp: number;
}

export interface ReviewComment {
  id: string;
  author: string;
  text: string;
  quote: string;
  timestamp: number;
  resolved: boolean;
  replies: CommentReply[];
}

export interface TrackedChange {
  id: string;
  type: 'insert' | 'delete';
  text: string;
  author: string;
  timestamp: number;
  status: 'pending' | 'accepted' | 'rejected';
}

export type MarkupMode = 'ALL' | 'SIMPLE' | 'NONE' | 'ORIGINAL';
export type ReviewPanelTab = 'comments' | 'changes' | 'stats' | 'accessibility';

export interface ReviewState {
  trackChanges: boolean;
  markupMode: MarkupMode;
  panelOpen: boolean;
  panelTab: ReviewPanelTab;
  spellCheck: boolean;
  language: 'vi' | 'en';
  readOnly: boolean;
  comments: ReviewComment[];
  selectedCommentId: string | null;
  changes: TrackedChange[];
  selectedChangeId: string | null;
  docKey: string;
}

const STORAGE_PREFIX = 'officex_word_review_';

function loadComments(docKey: string): ReviewComment[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + docKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveComments(docKey: string, comments: ReviewComment[]) {
  try {
    localStorage.setItem(STORAGE_PREFIX + docKey, JSON.stringify(comments));
  } catch {}
}

type ReviewListener = (state: ReviewState) => void;

class ReviewEngineImpl {
  private events: Record<string, Function[]> = {};
  private listeners = new Set<ReviewListener>();
  private changesByDoc: Map<string, TrackedChange[]> = new Map();
  private state: ReviewState = {
    trackChanges: false,
    markupMode: 'ALL',
    panelOpen: false,
    panelTab: 'comments',
    spellCheck: true,
    language: 'vi',
    readOnly: false,
    comments: [],
    selectedCommentId: null,
    changes: [],
    selectedChangeId: null,
    docKey: 'default',
  };

  initialize() {
    this.state.comments = loadComments(this.state.docKey);
  }

  dispose() {
    this.events = {};
    this.listeners.clear();
  }

  setDocumentKey(key: string) {
    const safeKey = (key || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    if (safeKey === this.state.docKey) return;
    this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
    this.state.docKey = safeKey;
    this.state.comments = loadComments(safeKey);
    this.state.selectedCommentId = this.state.comments[0]?.id ?? null;
    this.state.changes = (this.changesByDoc.get(safeKey) || []).map(ch => ({ ...ch }));
    this.state.selectedChangeId = this.state.changes[0]?.id ?? null;
    this.emit('CommentsLoaded', { docKey: safeKey });
  }

  resetChangesForCurrentDoc() {
    this.state.changes = [];
    this.state.selectedChangeId = null;
    this.changesByDoc.delete(this.state.docKey);
    this.emit('ChangesReset', { docKey: this.state.docKey });
  }

  getState(): ReviewState {
    return {
      ...this.state,
      comments: this.state.comments.map(c => ({ ...c, replies: [...c.replies] })),
      changes: this.state.changes.map(ch => ({ ...ch })),
    };
  }

  subscribe(callback: ReviewListener): () => void {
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

  // ── Comments CRUD ──────────────────────────────────────────────────
  addComment(text: string, quote = '', author = 'Talos User'): ReviewComment {
    const comment: ReviewComment = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      author,
      text: text.trim() || 'Ghi chú mới',
      quote: quote.trim(),
      timestamp: Date.now(),
      resolved: false,
      replies: [],
    };
    this.state.comments = [comment, ...this.state.comments];
    this.state.selectedCommentId = comment.id;
    this.state.panelOpen = true;
    this.state.panelTab = 'comments';
    saveComments(this.state.docKey, this.state.comments);
    this.emit('CommentAdded', comment);
    return comment;
  }

  replyToComment(commentId: string, text: string, author = 'Talos User') {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.state.comments = this.state.comments.map(c => {
      if (c.id !== commentId) return c;
      return {
        ...c,
        replies: [
          ...c.replies,
          { id: `rep_${Date.now()}`, author, text: trimmed, timestamp: Date.now() },
        ],
      };
    });
    saveComments(this.state.docKey, this.state.comments);
    this.emit('CommentReplied', { commentId });
  }

  toggleResolveComment(commentId: string) {
    this.state.comments = this.state.comments.map(c =>
      c.id === commentId ? { ...c, resolved: !c.resolved } : c
    );
    saveComments(this.state.docKey, this.state.comments);
    this.emit('CommentResolved', { commentId });
  }

  deleteComment(commentId: string) {
    this.state.comments = this.state.comments.filter(c => c.id !== commentId);
    if (this.state.selectedCommentId === commentId) {
      this.state.selectedCommentId = this.state.comments[0]?.id ?? null;
    }
    saveComments(this.state.docKey, this.state.comments);
    this.emit('CommentDeleted', { commentId });
  }

  deleteAllComments() {
    this.state.comments = [];
    this.state.selectedCommentId = null;
    saveComments(this.state.docKey, this.state.comments);
    this.emit('CommentDeleted', { all: true });
  }

  selectComment(commentId: string | null) {
    this.state.selectedCommentId = commentId;
    this.emit('CommentSelected', { commentId });
  }

  // ── Tracked Changes ───────────────────────────────────────────────
  recordChange(type: 'insert' | 'delete', text: string, author = 'Talos User') {
    const clean = text.trim();
    if (!clean) return;
    const change: TrackedChange = {
      id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      text: clean.slice(0, 200),
      author,
      timestamp: Date.now(),
      status: 'pending',
    };
    this.state.changes = [change, ...this.state.changes].slice(0, 100);
    this.state.selectedChangeId = change.id;
    this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
    this.emit('ChangeRecorded', change);
  }

  selectChange(changeId: string | null) {
    this.state.selectedChangeId = changeId;
    this.emit('ChangeSelected', { changeId });
  }

  setChangeStatus(changeId: string, status: 'accepted' | 'rejected') {
    this.state.changes = this.state.changes.map(ch =>
      ch.id === changeId ? { ...ch, status } : ch
    );
    this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
    this.emit(status === 'accepted' ? 'ChangeAccepted' : 'ChangeRejected', { changeId });
  }

  // ── UI controls ───────────────────────────────────────────────────
  openPanel(tab?: ReviewPanelTab) {
    this.state.panelOpen = true;
    if (tab) this.state.panelTab = tab;
    this.emit('PanelChanged', { open: true, tab: this.state.panelTab });
  }

  closePanel() {
    this.state.panelOpen = false;
    this.emit('PanelChanged', { open: false });
  }

  setSpellCheck(enabled: boolean) {
    this.state.spellCheck = enabled;
    this.emit('SpellCheckChanged', { spellCheck: enabled });
  }

  setLanguage(lang: 'vi' | 'en') {
    this.state.language = lang;
    this.emit('LanguageChanged', { language: lang });
  }

  setReadOnly(readOnly: boolean) {
    this.state.readOnly = readOnly;
    this.emit('ProtectChanged', { readOnly });
  }

  // ── Command APIs ──────────────────────────────────────────────────
  Proofing(action: string) {
    if (action === 'spelling' || action === 'grammar' || action === 'autocorrect') {
      this.state.spellCheck = !this.state.spellCheck;
      this.state.panelOpen = true;
      this.state.panelTab = 'stats';
    } else if (action === 'editor' || action === 'dialog' || action === 'thesaurus') {
      this.state.panelOpen = true;
      this.state.panelTab = 'stats';
    }
    this.emit('ProofingAction', { action, spellCheck: this.state.spellCheck });
  }

  TrackChanges(action: string) {
    if (action === 'on') this.state.trackChanges = true;
    else if (action === 'off') this.state.trackChanges = false;
    else if (action === 'toggle') this.state.trackChanges = !this.state.trackChanges;
    else if (action === 'lock') this.state.readOnly = true;
    else if (action === 'unlock') this.state.readOnly = false;
    if (this.state.trackChanges) {
      this.state.panelOpen = true;
      this.state.panelTab = 'changes';
    }
    this.emit(this.state.trackChanges ? 'TrackChangesEnabled' : 'TrackChangesDisabled', {
      trackChanges: this.state.trackChanges,
    });
  }

  DisplayReview(action: string) {
    const upper = action.toUpperCase();
    if (upper === 'ALL' || upper === 'SIMPLE' || upper === 'NONE' || upper === 'ORIGINAL') {
      this.state.markupMode = upper as MarkupMode;
    }
    this.emit('MarkupModeChanged', { markupMode: this.state.markupMode });
  }

  Changes(action: string) {
    const pending = this.state.changes.filter(c => c.status === 'pending');
    if (action === 'acceptall') {
      this.state.changes = this.state.changes.map(c => ({ ...c, status: 'accepted' }));
      this.emit('ChangeAccepted', { all: true });
    } else if (action === 'rejectall') {
      this.state.changes = this.state.changes.map(c => ({ ...c, status: 'rejected' }));
      this.emit('ChangeRejected', { all: true });
    } else if (action === 'accept') {
      const target = this.state.selectedChangeId || pending[0]?.id;
      if (target) this.setChangeStatus(target, 'accepted');
    } else if (action === 'reject') {
      const target = this.state.selectedChangeId || pending[0]?.id;
      if (target) this.setChangeStatus(target, 'rejected');
    } else if (action === 'next' || action === 'previous') {
      if (this.state.changes.length === 0) return;
      const idx = this.state.changes.findIndex(c => c.id === this.state.selectedChangeId);
      const nextIdx = action === 'next'
        ? (idx + 1) % this.state.changes.length
        : (idx - 1 + this.state.changes.length) % this.state.changes.length;
      this.state.selectedChangeId = this.state.changes[nextIdx].id;
      this.state.panelOpen = true;
      this.state.panelTab = 'changes';
      this.emit('ChangeSelected', { changeId: this.state.selectedChangeId });
    }
  }

  Comment(action: string) {
    if (action === 'new') {
      this.state.panelOpen = true;
      this.state.panelTab = 'comments';
      this.emit('CommentNewRequested');
    } else if (action === 'resolve') {
      const id = this.state.selectedCommentId || this.state.comments[0]?.id;
      if (id) this.toggleResolveComment(id);
    } else if (action === 'reopen') {
      const id = this.state.selectedCommentId || this.state.comments[0]?.id;
      if (id) {
        this.state.comments = this.state.comments.map(c => (c.id === id ? { ...c, resolved: false } : c));
        saveComments(this.state.docKey, this.state.comments);
        this.emit('CommentResolved', { commentId: id, resolved: false });
      }
    } else if (action === 'delete') {
      const id = this.state.selectedCommentId || this.state.comments[0]?.id;
      if (id) this.deleteComment(id);
    } else if (action === 'deleteall') {
      this.deleteAllComments();
    } else if (action === 'next' || action === 'previous') {
      if (this.state.comments.length === 0) return;
      const idx = this.state.comments.findIndex(c => c.id === this.state.selectedCommentId);
      const nextIdx = action === 'next'
        ? (idx + 1) % this.state.comments.length
        : (idx - 1 + this.state.comments.length) % this.state.comments.length;
      this.state.selectedCommentId = this.state.comments[nextIdx].id;
      this.state.panelOpen = true;
      this.state.panelTab = 'comments';
      this.emit('CommentSelected', { commentId: this.state.selectedCommentId });
    } else if (action === 'reply') {
      this.state.panelOpen = true;
      this.state.panelTab = 'comments';
      this.emit('CommentReplyRequested');
    }
  }

  ReviewPane(action: string) {
    if (action === 'toggle') {
      this.state.panelOpen = !this.state.panelOpen;
    } else {
      this.state.panelOpen = true;
    }
    this.emit('PanelChanged', { open: this.state.panelOpen, action });
  }

  Compare(action: string) {
    this.state.panelOpen = true;
    this.state.panelTab = 'changes';
    this.emit('CompareCompleted', { action });
  }

  Merge(action: string) {
    this.state.panelOpen = true;
    this.state.panelTab = 'changes';
    this.emit('MergeCompleted', { action });
  }

  Language(action: string) {
    if (action === 'set' || action === 'dialog') {
      this.state.language = this.state.language === 'vi' ? 'en' : 'vi';
    }
    this.state.panelOpen = true;
    this.state.panelTab = 'stats';
    this.emit('LanguageChanged', { language: this.state.language });
  }

  Translate(action: string) {
    this.emit('TranslateRequested', { action });
  }

  Accessibility(action: string) {
    this.state.panelOpen = true;
    this.state.panelTab = 'accessibility';
    this.emit('AccessibilityChecked', { action });
  }

  Protect(action: string) {
    if (action === 'unprotect') this.state.readOnly = false;
    else if (action === 'restrict') this.state.readOnly = !this.state.readOnly;
    else this.state.readOnly = !this.state.readOnly;
    this.emit('ProtectChanged', { readOnly: this.state.readOnly, action });
  }

  Inspect(action: string) {
    this.state.panelOpen = true;
    this.state.panelTab = 'accessibility';
    this.emit('InspectRequested', { action });
  }

  AI(action: string) {
    this.emit('AIReviewCompleted', { action });
  }
}

export const ReviewEngine = new ReviewEngineImpl();
