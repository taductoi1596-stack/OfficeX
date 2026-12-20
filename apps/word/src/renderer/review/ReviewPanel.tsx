import React, { useMemo, useState } from 'react';
import { ReviewEngine, ReviewState } from './ReviewEngine';
import { EditorAPI } from '../editorApi';
import { FileEngine } from '../file/FileEngine';

export function inspectDocumentIssues() {
  const doc = EditorAPI.getLegacy()?.getDocModel?.();
  const text = FileEngine.getFullDocumentText() || '';
  const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
  const charsWithSpaces = text.length;
  const charsNoSpaces = text.replace(/\s+/g, '').length;
  const paras = doc?.paras || [];
  const tableIds = new Set<string>();
  let imagesTotal = 0;
  let imagesMissingAlt = 0;
  let emptyHeadings = 0;
  let nonEmptyParas = 0;

  for (const p of paras) {
    if (p.fmt?.tableId) tableIds.add(p.fmt.tableId);
    const pText = (p.runs || []).map((r: any) => r.text || '').join('').trim();
    if (pText) nonEmptyParas++;
    const styleId = (p.fmt?.styleId || '').toLowerCase();
    if ((styleId.includes('heading') || /^h[1-6]$/.test(styleId)) && !pText) {
      emptyHeadings++;
    }
    for (const r of p.runs || []) {
      if (r.fmt?.inlineImage) {
        imagesTotal++;
        if (!r.fmt?.altText && !(r.fmt as any)?.imageAlt) {
          imagesMissingAlt++;
        }
      }
    }
  }

  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0).length;
  const readingMinutes = Math.max(words > 0 ? 1 : 0, Math.ceil(words / 200));
  const speakingMinutes = Math.max(words > 0 ? 1 : 0, Math.ceil(words / 130));
  const commentsCount = ReviewEngine.getState().comments.length;
  const pendingChanges = ReviewEngine.getState().changes.filter(c => c.status === 'pending').length;

  return {
    words,
    charsWithSpaces,
    charsNoSpaces,
    paragraphs: nonEmptyParas,
    sentences,
    tables: tableIds.size,
    imagesTotal,
    imagesMissingAlt,
    emptyHeadings,
    readingMinutes,
    speakingMinutes,
    commentsCount,
    pendingChanges,
  };
}

export function ReviewPanel({ state, docVersion }: { state: ReviewState; docVersion: number }) {
  const [newCommentText, setNewCommentText] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const stats = useMemo(() => inspectDocumentIssues(), [docVersion, state.comments.length, state.changes.length]);

  const handleAddComment = () => {
    const quote = EditorAPI.getLegacy()?.getSelectedText?.() || '';
    const text = newCommentText.trim() || (quote ? `Nhận xét cho "${quote.slice(0, 40)}"` : 'Ghi chú mới');
    ReviewEngine.addComment(text, quote);
    setNewCommentText('');
  };

  const handleReply = (commentId: string) => {
    const draft = (replyDrafts[commentId] || '').trim();
    if (!draft) return;
    ReviewEngine.replyToComment(commentId, draft);
    setReplyDrafts(prev => ({ ...prev, [commentId]: '' }));
  };

  return (
    <div className="w-72 bg-white dark:bg-slate-800 border-l border-slate-200 dark:border-slate-700 flex flex-col shrink-0 z-10 shadow-sm no-print">
      <div className="h-8 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between px-3 shrink-0">
        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">Review</span>
        <button
          onClick={() => ReviewEngine.closePanel()}
          className="text-slate-400 hover:text-red-500 text-sm px-1"
          title="Close Review Pane"
        >
          ×
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-700 text-[10px] font-medium shrink-0">
        {([
          { id: 'comments', label: `Cmt (${state.comments.length})` },
          { id: 'changes', label: `Chg (${state.changes.filter(c => c.status === 'pending').length})` },
          { id: 'stats', label: 'Stats' },
          { id: 'accessibility', label: 'A11y' },
        ] as const).map(tab => (
          <button
            key={tab.id}
            onClick={() => ReviewEngine.openPanel(tab.id)}
            className={`py-2 border-b-2 transition-colors ${
              state.panelTab === tab.id
                ? 'border-blue-600 text-blue-700 dark:text-blue-400 bg-blue-50/50 dark:bg-slate-700/50'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {state.panelTab === 'comments' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <textarea
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder="Nhập ghi chú / bình luận mới..."
                rows={2}
                className="w-full p-2 border border-slate-300 dark:border-slate-600 rounded text-xs bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              />
              <div className="flex gap-1.5">
                <button
                  onClick={handleAddComment}
                  className="flex-1 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 font-medium text-[11px]"
                >
                  + New Comment
                </button>
                {state.comments.length > 0 && (
                  <button
                    onClick={() => ReviewEngine.deleteAllComments()}
                    className="px-2 py-1.5 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100 text-[11px]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {state.comments.length === 0 ? (
              <div className="text-[11px] text-slate-400 text-center py-6">Chưa có bình luận nào.</div>
            ) : (
              state.comments.map(c => (
                <div
                  key={c.id}
                  onClick={() => ReviewEngine.selectComment(c.id)}
                  className={`p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    state.selectedCommentId === c.id
                      ? 'border-blue-400 bg-blue-50/40 dark:bg-slate-700/60'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40'
                  } ${c.resolved ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-[11px] text-slate-800 dark:text-slate-100">{c.author}</span>
                    <span className="text-[9px] text-slate-400">{new Date(c.timestamp).toLocaleTimeString()}</span>
                  </div>
                  {c.quote && (
                    <div className="text-[10px] italic text-slate-500 border-l-2 border-amber-400 pl-2 mb-1 line-clamp-2">
                      “{c.quote}”
                    </div>
                  )}
                  <div className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{c.text}</div>

                  {c.replies.length > 0 && (
                    <div className="mt-2 pl-2 border-l border-slate-300 dark:border-slate-600 flex flex-col gap-1">
                      {c.replies.map(rep => (
                        <div key={rep.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="font-semibold">{rep.author}:</span> {rep.text}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-1 mt-2">
                    <input
                      value={replyDrafts[c.id] || ''}
                      onChange={(e) => setReplyDrafts(prev => ({ ...prev, [c.id]: e.target.value }))}
                      onKeyDown={(e) => e.key === 'Enter' && handleReply(c.id)}
                      placeholder="Trả lời..."
                      className="flex-1 h-6 px-1.5 text-[10px] border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                    />
                    <button onClick={() => handleReply(c.id)} className="px-2 h-6 bg-slate-200 dark:bg-slate-700 rounded text-[10px]">
                      Gửi
                    </button>
                  </div>

                  <div className="flex gap-2 mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700 text-[10px]">
                    <button
                      onClick={(e) => { e.stopPropagation(); ReviewEngine.toggleResolveComment(c.id); }}
                      className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                    >
                      {c.resolved ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); ReviewEngine.deleteComment(c.id); }}
                      className="text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {state.panelTab === 'changes' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between p-2 rounded bg-slate-100 dark:bg-slate-700/60">
              <span className="font-medium text-[11px]">Track Changes</span>
              <button
                onClick={() => ReviewEngine.TrackChanges('toggle')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${state.trackChanges ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-slate-700'}`}
              >
                {state.trackChanges ? 'ON' : 'OFF'}
              </button>
            </div>
            <button
              onClick={() => ReviewEngine.Compare('documents')}
              className="w-full py-1.5 px-2 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-medium flex items-center justify-center gap-1.5"
            >
              ⇄ So sánh 2 tài liệu
            </button>
            {state.changes.some(c => c.status === 'pending') && (
              <div className="flex gap-1.5">
                <button onClick={() => ReviewEngine.Changes('acceptall')} className="flex-1 py-1 bg-emerald-600 text-white rounded text-[10px]">Accept All</button>
                <button onClick={() => ReviewEngine.Changes('rejectall')} className="flex-1 py-1 bg-red-600 text-white rounded text-[10px]">Reject All</button>
              </div>
            )}
            {state.changes.length === 0 ? (
              <div className="text-[11px] text-slate-400 text-center py-6">
                {state.trackChanges ? 'Bắt đầu chỉnh sửa tài liệu để ghi nhận thay đổi.' : 'Bật Track Changes để theo dõi thêm/xoá.'}
              </div>
            ) : (
              state.changes.map(ch => (
                <div
                  key={ch.id}
                  onClick={() => ReviewEngine.selectChange(ch.id)}
                  className={`p-2 rounded border text-[11px] cursor-pointer ${
                    ch.type === 'insert'
                      ? 'border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/30'
                      : 'border-red-200 bg-red-50/60 dark:bg-red-950/30'
                  } ${state.selectedChangeId === ch.id ? 'ring-2 ring-blue-400' : ''} ${ch.status !== 'pending' ? 'opacity-60' : ''}`}
                >
                  <div className="flex justify-between font-semibold text-[10px] mb-0.5">
                    <span className={ch.type === 'insert' ? 'text-emerald-700' : 'text-red-700'}>
                      {ch.type === 'insert' ? '+ Inserted' : '- Deleted'}
                    </span>
                    <span className="uppercase text-[9px] text-slate-500">{ch.status}</span>
                  </div>
                  <div className={ch.type === 'delete' ? 'line-through text-red-700' : 'text-emerald-900 dark:text-emerald-100'}>
                    {ch.text}
                  </div>
                  {ch.status === 'pending' && (
                    <div className="flex gap-2 mt-1.5 text-[10px]">
                      <button
                        onClick={(e) => { e.stopPropagation(); ReviewEngine.acceptChange(ch.id); }}
                        className="text-emerald-700 hover:underline font-medium"
                      >
                        Accept
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); ReviewEngine.rejectChange(ch.id); }}
                        className="text-red-600 hover:underline font-medium"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {state.panelTab === 'stats' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Từ (Words)', value: stats.words.toLocaleString() },
                { label: 'Ký tự', value: stats.charsWithSpaces.toLocaleString() },
                { label: 'Không khoảng trắng', value: stats.charsNoSpaces.toLocaleString() },
                { label: 'Đoạn văn', value: stats.paragraphs },
                { label: 'Thời gian đọc', value: `~${stats.readingMinutes} phút` },
                { label: 'Thời gian nói', value: `~${stats.speakingMinutes} phút` },
              ].map(item => (
                <div key={item.label} className="p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
                  <div className="text-base font-bold text-blue-700 dark:text-blue-400">{item.value}</div>
                  <div className="text-[10px] text-slate-500">{item.label}</div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 dark:border-slate-700 pt-3 flex flex-col gap-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-700 dark:text-slate-200">Kiểm tra chính tả</span>
                <input
                  type="checkbox"
                  checked={state.spellCheck}
                  onChange={(e) => ReviewEngine.setSpellCheck(e.target.checked)}
                  className="accent-blue-600"
                />
              </label>
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-200">Ngôn ngữ</span>
                <select
                  value={state.language}
                  onChange={(e) => ReviewEngine.setLanguage(e.target.value as 'vi' | 'en')}
                  className="h-6 text-[11px] border border-slate-300 dark:border-slate-600 rounded px-1 bg-white dark:bg-slate-900"
                >
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                </select>
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-700 dark:text-slate-200">Chỉ đọc (Protect)</span>
                <input
                  type="checkbox"
                  checked={state.readOnly}
                  onChange={(e) => ReviewEngine.setReadOnly(e.target.checked)}
                  className="accent-red-600"
                />
              </label>
            </div>
          </div>
        )}

        {state.panelTab === 'accessibility' && (() => {
          const openCommentsCount = state.comments.filter(c => !c.resolved).length;
          return (
          <div className="flex flex-col gap-2">
            {[
              { ok: stats.imagesMissingAlt === 0, label: `Ảnh thiếu Alt text: ${stats.imagesMissingAlt}/${stats.imagesTotal}` },
              { ok: stats.emptyHeadings === 0, label: `Tiêu đề trống: ${stats.emptyHeadings}` },
              { ok: stats.tables >= 0, label: `Bảng trong tài liệu: ${stats.tables}` },
              { ok: stats.words > 0, label: stats.words > 0 ? 'Có nội dung văn bản' : 'Tài liệu đang trống' },
              { ok: openCommentsCount === 0, label: `Bình luận đang mở: ${openCommentsCount}` },
            ].map(item => (
              <div
                key={item.label}
                className={`p-2 rounded border text-[11px] flex items-center gap-2 ${
                  item.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:text-amber-200'
                }`}
              >
                <span>{item.ok ? '✓' : '⚠'}</span>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
          );
        })()}
      </div>
    </div>
  );
}
