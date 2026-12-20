import React, { useMemo, useState } from 'react';

export interface SlideCommentReply {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface SlideComment {
  id: string;
  slideId: string;
  author: string;
  text: string;
  createdAt: string;
  resolved: boolean;
  replies: SlideCommentReply[];
}

export type SlideCommentsMap = Record<string, SlideComment[]>;

const COMMENTS_STORAGE_PREFIX = 'officex_ppt_comments_';

export function getCommentsStorageKey(presentationId?: string): string {
  return `${COMMENTS_STORAGE_PREFIX}${presentationId || 'default'}`;
}

export function loadCommentsFromStorage(presentationId?: string): SlideCommentsMap {
  try {
    const raw = localStorage.getItem(getCommentsStorageKey(presentationId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as SlideCommentsMap;
    }
  } catch {}
  return {};
}

export function saveCommentsToStorage(presentationId: string | undefined, map: SlideCommentsMap): void {
  try {
    localStorage.setItem(getCommentsStorageKey(presentationId), JSON.stringify(map));
  } catch {}
}

export function countUnresolvedComments(comments?: SlideComment[]): number {
  if (!Array.isArray(comments)) return 0;
  return comments.filter(c => !c.resolved).length;
}

interface SlideCommentsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  slideId: string | null;
  slideIndex: number;
  comments: SlideComment[];
  totalComments: number;
  onAddComment: (slideId: string, author: string, text: string) => void;
  onReplyComment: (slideId: string, commentId: string, author: string, text: string) => void;
  onToggleResolveComment: (slideId: string, commentId: string) => void;
  onDeleteComment: (slideId: string, commentId: string) => void;
}

function formatCommentTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getInitials(name: string): string {
  const parts = String(name || 'T').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const SlideCommentsPanel: React.FC<SlideCommentsPanelProps> = ({
  isOpen,
  onClose,
  slideId,
  slideIndex,
  comments,
  totalComments,
  onAddComment,
  onReplyComment,
  onToggleResolveComment,
  onDeleteComment,
}) => {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [author, setAuthor] = useState<string>(() => {
    try {
      return localStorage.getItem('officex_ppt_comment_author') || 'Tôi';
    } catch {
      return 'Tôi';
    }
  });
  const [draft, setDraft] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const openCount = useMemo(() => comments.filter(c => !c.resolved).length, [comments]);
  const resolvedCount = useMemo(() => comments.filter(c => c.resolved).length, [comments]);

  const filteredComments = useMemo(() => {
    if (filter === 'open') return comments.filter(c => !c.resolved);
    if (filter === 'resolved') return comments.filter(c => c.resolved);
    return comments;
  }, [comments, filter]);

  if (!isOpen) return null;

  const persistAuthor = (name: string) => {
    setAuthor(name);
    try {
      localStorage.setItem('officex_ppt_comment_author', name);
    } catch {}
  };

  const handleSubmitComment = () => {
    if (!slideId) return;
    const text = draft.trim();
    if (!text) return;
    onAddComment(slideId, author.trim() || 'Tôi', text);
    setDraft('');
  };

  const handleSubmitReply = (commentId: string) => {
    if (!slideId) return;
    const text = replyDraft.trim();
    if (!text) return;
    onReplyComment(slideId, commentId, author.trim() || 'Tôi', text);
    setReplyDraft('');
    setReplyTargetId(null);
  };

  return (
    <div className="w-80 bg-card border-l border-border flex flex-col shrink-0 shadow-2xl animate-in slide-in-from-right-4 duration-200 z-40">
      {/* Header */}
      <div className="p-3 border-b border-border flex items-center justify-between bg-muted/40">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base">💬</span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-foreground truncate flex items-center gap-1.5">
              <span>Bình luận trang {slideIndex + 1}</span>
              {openCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[10px] font-bold leading-none">
                  {openCount}
                </span>
              )}
            </div>
            <div className="text-[10px] text-muted-foreground">
              Tổng cộng: {totalComments} bình luận trong bài
            </div>
          </div>
        </div>
        <button
          className="text-xs font-bold text-muted-foreground hover:text-foreground px-1.5 py-1 rounded hover:bg-muted"
          onClick={onClose}
          title="Đóng ngăn bình luận"
        >
          ✕
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="px-3 pt-2.5 pb-2 border-b border-border flex items-center gap-1 text-[11px]">
        <button
          className={`flex-1 py-1 rounded-md font-semibold transition-colors ${
            filter === 'all' ? 'bg-orange-500 text-white' : 'bg-muted/50 text-muted-foreground hover:bg-muted'
          }`}
          onClick={() => setFilter('all')}
        >
          Tất cả ({comments.length})
        </button>
        <button
          className={`flex-1 py-1 rounded-md font-semibold transition-colors ${
            filter === 'open' ? 'bg-amber-500 text-white' : 'bg-muted/50 text-muted-foreground hover:bg-muted'
          }`}
          onClick={() => setFilter('open')}
        >
          Mở ({openCount})
        </button>
        <button
          className={`flex-1 py-1 rounded-md font-semibold transition-colors ${
            filter === 'resolved' ? 'bg-emerald-600 text-white' : 'bg-muted/50 text-muted-foreground hover:bg-muted'
          }`}
          onClick={() => setFilter('resolved')}
        >
          Xong ({resolvedCount})
        </button>
      </div>

      {/* New Comment Composer */}
      <div className="p-3 border-b border-border bg-muted/15 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider shrink-0">
            Tên:
          </span>
          <input
            type="text"
            value={author}
            onChange={(e) => persistAuthor(e.target.value)}
            placeholder="Tên người nhận xét"
            className="flex-1 px-2 py-1 text-xs rounded border border-border bg-background outline-none focus:border-orange-500"
          />
        </div>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmitComment();
            }
          }}
          disabled={!slideId}
          rows={2}
          placeholder="Nhập bình luận / góp ý cho slide này... (Ctrl+Enter để gửi)"
          className="w-full p-2 text-xs rounded-lg border border-border bg-background outline-none focus:border-orange-500 resize-none font-sans"
        />
        <div className="flex justify-end">
          <button
            onClick={handleSubmitComment}
            disabled={!slideId || !draft.trim()}
            className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors"
          >
            + Thêm bình luận
          </button>
        </div>
      </div>

      {/* Comments List */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
        {filteredComments.length === 0 ? (
          <div className="text-center py-10 text-xs text-muted-foreground italic leading-relaxed">
            {comments.length === 0 ? (
              <>
                Chưa có bình luận nào trên trang chiếu này.
                <br />
                Thêm góp ý phía trên để bắt đầu rà soát.
              </>
            ) : (
              'Không có bình luận nào phù hợp bộ lọc.'
            )}
          </div>
        ) : (
          filteredComments.map((comment) => (
            <div
              key={comment.id}
              className={`rounded-xl border p-2.5 transition-all flex flex-col gap-2 ${
                comment.resolved
                  ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 opacity-80'
                  : 'bg-background border-border shadow-xs'
              }`}
            >
              {/* Comment Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 text-white ${
                      comment.resolved ? 'bg-emerald-600' : 'bg-orange-600'
                    }`}
                  >
                    {getInitials(comment.author)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground truncate flex items-center gap-1.5">
                      <span>{comment.author}</span>
                      {comment.resolved && (
                        <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-emerald-600 text-white leading-none">
                          Đã xong
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {formatCommentTime(comment.createdAt)}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => slideId && onDeleteComment(slideId, comment.id)}
                  className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 px-1.5 py-0.5 rounded text-[11px] font-bold"
                  title="Xóa bình luận"
                >
                  🗑
                </button>
              </div>

              {/* Comment Body */}
              <div className="text-xs text-foreground whitespace-pre-wrap break-words leading-relaxed">
                {comment.text}
              </div>

              {/* Replies */}
              {Array.isArray(comment.replies) && comment.replies.length > 0 && (
                <div className="pl-3 border-l-2 border-orange-200 dark:border-orange-900 flex flex-col gap-1.5 mt-0.5">
                  {comment.replies.map((rep) => (
                    <div
                      key={rep.id}
                      className="bg-muted/40 rounded-lg px-2 py-1.5 text-[11px] flex flex-col gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground truncate">{rep.author}</span>
                        <span className="text-[9px] text-muted-foreground shrink-0">
                          {formatCommentTime(rep.createdAt)}
                        </span>
                      </div>
                      <div className="text-foreground/90 whitespace-pre-wrap break-words">
                        {rep.text}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Inline Reply Composer */}
              {replyTargetId === comment.id && (
                <div className="flex flex-col gap-1.5 pt-1 border-t border-border/60">
                  <input
                    autoFocus
                    type="text"
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSubmitReply(comment.id);
                      } else if (e.key === 'Escape') {
                        setReplyTargetId(null);
                        setReplyDraft('');
                      }
                    }}
                    placeholder="Viết phản hồi..."
                    className="w-full px-2 py-1 text-xs rounded border border-border bg-background outline-none focus:border-orange-500"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={() => {
                        setReplyTargetId(null);
                        setReplyDraft('');
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-muted hover:bg-muted/80"
                    >
                      Hủy
                    </button>
                    <button
                      onClick={() => handleSubmitReply(comment.id)}
                      disabled={!replyDraft.trim()}
                      className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-40"
                    >
                      Gửi trả lời
                    </button>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-1 border-t border-border/50 text-[10px] font-semibold">
                <button
                  onClick={() => {
                    if (replyTargetId === comment.id) {
                      setReplyTargetId(null);
                      setReplyDraft('');
                    } else {
                      setReplyTargetId(comment.id);
                      setReplyDraft('');
                    }
                  }}
                  className="text-orange-600 hover:text-orange-700 hover:underline"
                >
                  ↩ Trả lời
                </button>
                <button
                  onClick={() => slideId && onToggleResolveComment(slideId, comment.id)}
                  className={
                    comment.resolved
                      ? 'text-amber-600 hover:text-amber-700 hover:underline'
                      : 'text-emerald-600 hover:text-emerald-700 hover:underline'
                  }
                >
                  {comment.resolved ? '↺ Mở lại' : '✓ Hoàn tất'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
