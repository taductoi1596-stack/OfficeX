/**
 * ReviewEngine
 *
 * Stateful Review Engine managing Track Changes, Comments (persisted in localStorage),
 * Spellcheck (Vietnamese/English toggle), Document Protection (Read-Only),
 * Word/Character/Reading-time stats, and Accessibility checks.
 */

import { EditorAPI } from '../editorApi';
import { FileEngine } from '../file/FileEngine';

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
  beforeText?: string;
  afterText?: string;
  rangeStart?: number;
  rangeEnd?: number;
  contextBefore?: string;
  contextAfter?: string;
}

export interface TrackedChangeMeta {
  beforeText?: string;
  afterText?: string;
  rangeStart?: number;
  rangeEnd?: number;
  contextBefore?: string;
  contextAfter?: string;
}

function fnv1aHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0');
}

function stripObjectFmt(fmt: any): any {
  if (!fmt || typeof fmt !== 'object') return {};
  const copy = { ...fmt };
  delete copy.inlineImage;
  delete copy.imageWidth;
  delete copy.imageHeight;
  delete copy.imageRotation;
  delete copy.imageFlipH;
  delete copy.imageFlipV;
  delete copy.inlineSmartArtId;
  return copy;
}

/**
 * Pure helper: replace [start, end) in a DocModel's flattened paragraph text
 * while preserving run formatting as much as possible.
 */
function replaceDocModelTextRange(doc: any, start: number, end: number, replacement: string): { doc: any; caretPara: number; caretOffset: number } | null {
  if (!doc || !Array.isArray(doc.paras) || doc.paras.length === 0) return null;

  const paras: any[] = doc.paras.map((p: any) => ({
    ...p,
    runs: Array.isArray(p.runs) ? p.runs.map((r: any) => ({ ...r, fmt: { ...(r.fmt || {}) } })) : [{ id: `r_${Date.now()}`, text: '', fmt: {} }],
  }));

  // Map global offsets to (paraIdx, offsetInPara)
  const paraStarts: number[] = [];
  let cursor = 0;
  for (let i = 0; i < paras.length; i++) {
    paraStarts.push(cursor);
    const pLen = paras[i].runs.reduce((sum: number, r: any) => sum + (r.text?.length || 0), 0);
    cursor += pLen + (i < paras.length - 1 ? 1 : 0); // +1 for '\n'
  }
  const totalLen = cursor;
  if (start < 0 || end < start || end > totalLen) return null;

  const locate = (globalPos: number): { paraIdx: number; offset: number } => {
    for (let i = 0; i < paras.length; i++) {
      const pStart = paraStarts[i];
      const pLen = paras[i].runs.reduce((sum: number, r: any) => sum + (r.text?.length || 0), 0);
      if (globalPos <= pStart + pLen) {
        return { paraIdx: i, offset: globalPos - pStart };
      }
    }
    const lastIdx = paras.length - 1;
    const lastLen = paras[lastIdx].runs.reduce((sum: number, r: any) => sum + (r.text?.length || 0), 0);
    return { paraIdx: lastIdx, offset: lastLen };
  };

  const s = locate(start);
  const e = locate(end);

  const sliceRuns = (runs: any[], from: number, to: number): any[] => {
    const out: any[] = [];
    let pos = 0;
    for (const r of runs) {
      const t = r.text || '';
      const rEnd = pos + t.length;
      if (rEnd <= from || pos >= to) {
        // outside slice
      } else {
        const a = Math.max(0, from - pos);
        const b = Math.min(t.length, to - pos);
        if (b > a) {
          out.push({ ...r, id: `${r.id || 'r'}_${Math.random().toString(36).slice(2, 6)}`, text: t.slice(a, b) });
        }
      }
      pos = rEnd;
    }
    return out;
  };

  const getFmtAt = (runs: any[], offset: number): any => {
    let pos = 0;
    for (const r of runs) {
      const t = r.text || '';
      if (offset <= pos + t.length) return stripObjectFmt(r.fmt);
      pos += t.length;
    }
    return runs.length > 0 ? stripObjectFmt(runs[runs.length - 1].fmt) : {};
  };

  const startPara = paras[s.paraIdx];
  const endPara = paras[e.paraIdx];
  const startParaLen = startPara.runs.reduce((sum: number, r: any) => sum + (r.text?.length || 0), 0);
  const endParaLen = endPara.runs.reduce((sum: number, r: any) => sum + (r.text?.length || 0), 0);

  const prefixRuns = sliceRuns(startPara.runs, 0, s.offset);
  const suffixRuns = sliceRuns(endPara.runs, e.offset, endParaLen);
  const insFmt = getFmtAt(startPara.runs, Math.min(s.offset, startParaLen));

  const repLines = replacement.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const mergedParas: any[] = [];

  if (repLines.length === 1) {
    const midRuns = repLines[0] ? [{ id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: repLines[0], fmt: insFmt }] : [];
    const combinedRuns = [...prefixRuns, ...midRuns, ...suffixRuns];
    mergedParas.push({
      ...startPara,
      runs: combinedRuns.length > 0 ? combinedRuns : [{ id: `r_${Date.now()}`, text: '', fmt: insFmt }],
    });
  } else {
    for (let li = 0; li < repLines.length; li++) {
      const lineText = repLines[li];
      const lineRun = lineText ? [{ id: `r_${Date.now()}_${li}_${Math.random().toString(36).slice(2, 5)}`, text: lineText, fmt: insFmt }] : [];
      if (li === 0) {
        const runs = [...prefixRuns, ...lineRun];
        mergedParas.push({
          ...startPara,
          runs: runs.length > 0 ? runs : [{ id: `r_${Date.now()}_${li}`, text: '', fmt: insFmt }],
        });
      } else if (li === repLines.length - 1) {
        const runs = [...lineRun, ...suffixRuns];
        mergedParas.push({
          ...endPara,
          id: `p_${Date.now()}_${li}_${Math.random().toString(36).slice(2, 5)}`,
          runs: runs.length > 0 ? runs : [{ id: `r_${Date.now()}_${li}`, text: '', fmt: insFmt }],
        });
      } else {
        mergedParas.push({
          ...startPara,
          id: `p_${Date.now()}_${li}_${Math.random().toString(36).slice(2, 5)}`,
          runs: lineRun.length > 0 ? lineRun : [{ id: `r_${Date.now()}_${li}`, text: '', fmt: insFmt }],
        });
      }
    }
  }

  paras.splice(s.paraIdx, e.paraIdx - s.paraIdx + 1, ...mergedParas);
  const caretPara = s.paraIdx + repLines.length - 1;
  const lastLineLen = repLines[repLines.length - 1].length;
  const caretOffset = repLines.length === 1 ? s.offset + lastLineLen : lastLineLen;

  return { doc: { ...doc, paras }, caretPara, caretOffset };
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
  private _suppressTracking = false;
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
    const raw = key || 'default';
    const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
    const safeKey = `${clean}_${fnv1aHash(raw)}`;
    if (safeKey === this.state.docKey) return;
    this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
    this.state.docKey = safeKey;
    this.state.comments = loadComments(safeKey);
    this.state.selectedCommentId = this.state.comments[0]?.id ?? null;
    this.state.changes = (this.changesByDoc.get(safeKey) || []).map(ch => ({ ...ch }));
    this.state.selectedChangeId = this.state.changes[0]?.id ?? null;
    this.emit('CommentsLoaded', { docKey: safeKey });
  }

  /** Preserve current in-memory comments & tracked changes on first Save / Save As / Cloud Save. */
  migrateDocumentKey(key: string) {
    const raw = key || 'default';
    const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
    const safeKey = `${clean}_${fnv1aHash(raw)}`;
    if (safeKey === this.state.docKey) return;
    const prevKey = this.state.docKey;
    const currentComments = this.state.comments.map(c => ({ ...c, replies: [...c.replies] }));
    const currentChanges = this.state.changes.map(ch => ({ ...ch }));
    this.changesByDoc.delete(prevKey);
    this.state.docKey = safeKey;
    if (currentComments.length > 0) {
      this.state.comments = currentComments;
      saveComments(safeKey, currentComments);
      try {
        localStorage.removeItem(`${STORAGE_PREFIX}${prevKey}`);
      } catch {}
    } else {
      this.state.comments = loadComments(safeKey);
    }
    this.state.selectedCommentId = this.state.comments[0]?.id ?? null;
    if (currentChanges.length > 0) {
      this.state.changes = currentChanges;
      this.changesByDoc.set(safeKey, currentChanges.map(ch => ({ ...ch })));
    } else {
      this.state.changes = (this.changesByDoc.get(safeKey) || []).map(ch => ({ ...ch }));
    }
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
  isTrackingSuppressed(): boolean {
    return this._suppressTracking;
  }

  recordChange(
    type: 'insert' | 'delete',
    text: string,
    author = 'Talos User',
    meta?: TrackedChangeMeta
  ) {
    if (this._suppressTracking) return;
    const raw = text;
    const clean = raw.trim();
    if (!clean) return;
    const change: TrackedChange = {
      id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      text: clean.slice(0, 200),
      author,
      timestamp: Date.now(),
      status: 'pending',
      beforeText: meta?.beforeText !== undefined ? meta.beforeText : (type === 'delete' ? raw : ''),
      afterText: meta?.afterText !== undefined ? meta.afterText : (type === 'insert' ? raw : ''),
      rangeStart: meta?.rangeStart,
      rangeEnd: meta?.rangeEnd,
      contextBefore: meta?.contextBefore !== undefined ? meta.contextBefore.slice(-16) : undefined,
      contextAfter: meta?.contextAfter !== undefined ? meta.contextAfter.slice(0, 16) : undefined,
    };
    this.state.changes = [change, ...this.state.changes].slice(0, 100);
    this.state.selectedChangeId = change.id;
    this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
    this.emit('ChangeRecorded', change);
  }

  /**
   * Shift pending tracked change offsets when an edit occurs strictly before them
   * (including whitespace-only edits) so deletion anchors do not drift needlessly.
   */
  shiftOffsetsForEdit(editStart: number, deletedLen: number, insertedLen: number) {
    const delta = insertedLen - deletedLen;
    if (delta === 0) return;
    const editEnd = editStart + deletedLen;
    let changed = false;
    this.state.changes = this.state.changes.map((ch) => {
      if (ch.status !== 'pending' || typeof ch.rangeStart !== 'number') return ch;
      if (editEnd <= ch.rangeStart) {
        changed = true;
        return {
          ...ch,
          rangeStart: ch.rangeStart + delta,
          rangeEnd: typeof ch.rangeEnd === 'number' ? ch.rangeEnd + delta : undefined,
        };
      }
      return ch;
    });
    if (changed) {
      this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
    }
  }

  selectChange(changeId: string | null) {
    this.state.selectedChangeId = changeId;
    this.emit('ChangeSelected', { changeId });
  }

  private applyTextChange(start: number, end: number, replacement: string, fullTextAfter: string): boolean {
    const legacy = EditorAPI.getLegacy();
    if (!legacy) return false;
    this._suppressTracking = true;
    try {
      const model = legacy.getDocModel?.();
      if (model && legacy.commitDocModel) {
        const res = replaceDocModelTextRange(model, start, end, replacement);
        if (res) {
          legacy.commitDocModel(res.doc, { paraIdx: res.caretPara, charOffset: res.caretOffset }, null);
          this.emit('DocumentReverted', { text: fullTextAfter });
          return true;
        }
      }
      if (legacy.setContent) {
        legacy.setContent(fullTextAfter);
        this.emit('DocumentReverted', { text: fullTextAfter });
        return true;
      }
      return false;
    } finally {
      this._suppressTracking = false;
    }
  }

  acceptChange(changeId: string): { ok: boolean; message: string } {
    const ch = this.state.changes.find(c => c.id === changeId);
    if (!ch || ch.status !== 'pending') {
      return { ok: false, message: 'Không tìm thấy thay đổi đang chờ xử lý.' };
    }
    this.setChangeStatus(changeId, 'accepted');
    const msg = 'Đã chấp nhận thay đổi.';
    this.emit('Toast', { message: msg });
    return { ok: true, message: msg };
  }

  rejectChange(changeId: string, emitToast = true): { ok: boolean; message: string } {
    const ch = this.state.changes.find(c => c.id === changeId);
    if (!ch || ch.status !== 'pending') {
      return { ok: false, message: 'Không tìm thấy thay đổi đang chờ xử lý.' };
    }

    const currentText = FileEngine.getFullDocumentText() || '';
    const beforeText = ch.beforeText ?? (ch.type === 'delete' ? ch.text : '');
    const afterText = ch.afterText ?? (ch.type === 'insert' ? ch.text : '');

    let matchStart = -1;
    let matchEnd = -1;

    if (typeof ch.rangeStart === 'number' && typeof ch.rangeEnd === 'number') {
      const expectedEnd = ch.rangeStart + afterText.length;
      if (
        ch.rangeStart >= 0 &&
        expectedEnd <= currentText.length &&
        currentText.slice(ch.rangeStart, expectedEnd) === afterText
      ) {
        let contextOk = true;
        if (ch.type === 'delete') {
          if (ch.contextBefore !== undefined && ch.contextBefore.length > 0) {
            const actualBefore = currentText.slice(Math.max(0, ch.rangeStart - ch.contextBefore.length), ch.rangeStart);
            if (actualBefore !== ch.contextBefore) contextOk = false;
          }
          if (contextOk && ch.contextAfter !== undefined && ch.contextAfter.length > 0) {
            const actualAfter = currentText.slice(expectedEnd, expectedEnd + ch.contextAfter.length);
            if (actualAfter !== ch.contextAfter) contextOk = false;
          }
          // If both anchors were explicitly recorded as empty, only allow restoring into an empty document
          if (
            contextOk &&
            ch.contextBefore !== undefined &&
            ch.contextAfter !== undefined &&
            ch.contextBefore.length === 0 &&
            ch.contextAfter.length === 0 &&
            currentText.length !== 0
          ) {
            contextOk = false;
          }
        }
        if (contextOk) {
          matchStart = ch.rangeStart;
          matchEnd = expectedEnd;
        }
      }
    }

    // Fallback: if afterText is non-empty and occurs uniquely, match it safely
    if (matchStart === -1 && afterText.length > 0) {
      const firstIdx = currentText.indexOf(afterText);
      if (firstIdx !== -1 && currentText.indexOf(afterText, firstIdx + 1) === -1) {
        matchStart = firstIdx;
        matchEnd = firstIdx + afterText.length;
      }
    }

    if (matchStart === -1) {
      const msg = 'Không thể hoàn tác: vùng văn bản này đã được chỉnh sửa ở nơi khác.';
      if (emitToast) this.emit('Toast', { message: msg });
      return { ok: false, message: msg };
    }

    const nextText = currentText.slice(0, matchStart) + beforeText + currentText.slice(matchEnd);
    const applied = this.applyTextChange(matchStart, matchEnd, beforeText, nextText);
    if (!applied) {
      const msg = 'Không thể cập nhật nội dung trình soạn thảo để hoàn tác thay đổi.';
      if (emitToast) this.emit('Toast', { message: msg });
      return { ok: false, message: msg };
    }

    this.setChangeStatus(changeId, 'rejected');
    // Keep offsets of other pending changes after this reverted region aligned
    this.shiftOffsetsForEdit(matchStart, matchEnd - matchStart, beforeText.length);
    const msg = ch.type === 'insert'
      ? `Đã hoàn tác (xóa phần thêm mới: "${ch.text.slice(0, 32)}").`
      : `Đã hoàn tác (khôi phục phần đã xóa: "${ch.text.slice(0, 32)}").`;
    if (emitToast) this.emit('Toast', { message: msg });
    return { ok: true, message: msg };
  }

  rejectAllChanges(): { reverted: number; skipped: number; message: string } {
    // state.changes is newest-first, so iterating in order reverts in reverse chronological order
    const pendingIds = this.state.changes.filter(c => c.status === 'pending').map(c => c.id);
    let reverted = 0;
    let skipped = 0;
    for (const id of pendingIds) {
      const res = this.rejectChange(id, false);
      if (res.ok) reverted++;
      else skipped++;
    }
    const message =
      pendingIds.length === 0
        ? 'Không có thay đổi nào đang chờ xử lý.'
        : skipped === 0
          ? `Đã hoàn tác tất cả ${reverted} thay đổi.`
          : `Đã hoàn tác ${reverted} thay đổi, bỏ qua ${skipped} thay đổi do văn bản đã bị sửa ở nơi khác.`;
    this.emit('Toast', { message });
    return { reverted, skipped, message };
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
      const count = pending.length;
      this.state.changes = this.state.changes.map(c => c.status === 'pending' ? { ...c, status: 'accepted' } : c);
      this.changesByDoc.set(this.state.docKey, this.state.changes.map(ch => ({ ...ch })));
      this.emit('ChangeAccepted', { all: true });
      this.emit('Toast', { message: count > 0 ? `Đã chấp nhận ${count} thay đổi.` : 'Không có thay đổi nào đang chờ.' });
    } else if (action === 'rejectall') {
      this.rejectAllChanges();
    } else if (action === 'accept') {
      const target = this.state.selectedChangeId || pending[0]?.id;
      if (target) this.acceptChange(target);
    } else if (action === 'reject') {
      const target = this.state.selectedChangeId || pending[0]?.id;
      if (target) this.rejectChange(target);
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
    this.emit('CompareRequested', { action });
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
