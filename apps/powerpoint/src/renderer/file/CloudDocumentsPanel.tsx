import React, { useState, useEffect, useCallback } from 'react';
import { FileEngine } from './FileEngine';

export interface CloudDocumentRecord {
  id: string;
  title: string;
  type?: string;
  updatedAt?: string;
  createdAt?: string;
  content?: any;
  ownerId?: string;
}

export interface CloudCollaboratorRecord {
  id?: string;
  userId: string;
  role?: 'OWNER' | 'EDITOR' | 'VIEWER';
  permission?: string;
  user?: {
    id?: string;
    email?: string;
    displayName?: string;
    avatarUrl?: string;
  };
}

interface CloudDocumentsPanelProps {
  mode: 'save' | 'open' | 'share';
  onClose?: () => void;
}

function getDocumentsApi(): any | null {
  return (window as any)?.electronAPI?.api?.documents ?? null;
}

function isAuthError(res: any): boolean {
  if (!res) return false;
  if (res.statusCode === 401 || res.status === 401) return true;
  const msg = String(res.message || res.error || '').toLowerCase();
  return msg.includes('401') || msg.includes('unauthorized') || msg.includes('chưa đăng nhập');
}

function formatCloudDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('vi-VN');
  } catch {
    return String(iso);
  }
}

export const CloudDocumentsPanel: React.FC<CloudDocumentsPanelProps> = ({ mode, onClose }) => {
  const api = getDocumentsApi();
  const [cloudMeta, setCloudMeta] = useState(() => FileEngine.getCloudMeta());
  const [titleInput, setTitleInput] = useState(() => {
    const f = FileEngine.getCurrentFile();
    return (f?.title || f?.name || 'Presentation 1').replace(/\.[^/.]+$/, '');
  });

  const [docs, setDocs] = useState<CloudDocumentRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [collaborators, setCollaborators] = useState<CloudCollaboratorRecord[]>([]);
  const [loadingCollabs, setLoadingCollabs] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<'VIEWER' | 'EDITOR'>('VIEWER');
  const [sharing, setSharing] = useState(false);

  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);

  const refreshCloudMeta = useCallback(() => {
    setCloudMeta(FileEngine.getCloudMeta());
  }, []);

  const loadDocs = useCallback(async () => {
    if (!api?.list) return;
    setLoadingList(true);
    setStatusMsg(null);
    try {
      const res = await api.list();
      if (res && res.success === false) {
        if (isAuthError(res)) {
          setNeedsAuth(true);
          setStatusMsg({
            type: 'warn',
            text: 'Phiên đăng nhập đã hết hạn (401). Vui lòng đăng nhập tài khoản OfficeX để dùng lưu trữ đám mây.',
          });
        } else {
          setStatusMsg({ type: 'error', text: res.message || 'Không thể tải danh sách tệp đám mây.' });
        }
        setDocs([]);
        return;
      }
      setNeedsAuth(false);
      const rawList = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      const pptDocs = rawList.filter((d: CloudDocumentRecord) => !d.type || d.type === 'POWERPOINT');
      setDocs(pptDocs);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (isAuthError(err) || /401|unauthorized/i.test(msg)) {
        setNeedsAuth(true);
        setStatusMsg({
          type: 'warn',
          text: 'Chưa đăng nhập hoặc phiên đã hết hạn (401). Vui lòng đăng nhập lại.',
        });
      } else {
        setStatusMsg({ type: 'error', text: msg || 'Lỗi kết nối máy chủ Cloud.' });
      }
    } finally {
      setLoadingList(false);
    }
  }, [api]);

  const loadCollaborators = useCallback(
    async (docId: string) => {
      if (!api?.collaborators || !docId) return;
      setLoadingCollabs(true);
      try {
        const res = await api.collaborators(docId);
        if (res && res.success === false) {
          if (isAuthError(res)) {
            setNeedsAuth(true);
            setStatusMsg({
              type: 'warn',
              text: 'Cần đăng nhập (401) để xem danh sách người cộng tác.',
            });
          } else {
            setStatusMsg({ type: 'error', text: res.message || 'Không thể tải danh sách cộng tác viên.' });
          }
          return;
        }
        const rawList = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        setCollaborators(rawList);
      } catch (err: any) {
        if (isAuthError(err)) {
          setNeedsAuth(true);
          setStatusMsg({
            type: 'warn',
            text: 'Cần đăng nhập (401) để xem danh sách cộng tác viên.',
          });
        }
      } finally {
        setLoadingCollabs(false);
      }
    },
    [api]
  );

  useEffect(() => {
    refreshCloudMeta();
    if (!api) return;
    if (mode === 'open' || mode === 'save') {
      void loadDocs();
    }
    if (mode === 'share' && FileEngine.getCloudMeta().cloudDocId) {
      void loadCollaborators(FileEngine.getCloudMeta().cloudDocId!);
    }
  }, [mode, api, loadDocs, loadCollaborators, refreshCloudMeta]);

  const handleSaveToCloud = async (saveAsNew = false) => {
    if (!api?.create || !api?.update) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const serialized = FileEngine.getPresentationContent('presentation.json');
      let parsedContent: Record<string, any> = {};
      try {
        parsedContent = JSON.parse(serialized);
      } catch {
        parsedContent = { raw: serialized };
      }
      const cleanTitle = (titleInput || 'Presentation 1').trim() || 'Presentation 1';
      const existingId = saveAsNew ? null : cloudMeta.cloudDocId;

      const res = existingId
        ? await api.update(existingId, { title: cleanTitle, content: parsedContent })
        : await api.create({ title: cleanTitle, type: 'POWERPOINT', content: parsedContent });

      if (res && res.success === false) {
        if (isAuthError(res)) {
          setNeedsAuth(true);
          setStatusMsg({
            type: 'warn',
            text: 'Bạn chưa đăng nhập hoặc phiên đã hết hạn (401). Vui lòng đăng nhập để lưu lên Cloud.',
          });
        } else {
          setStatusMsg({ type: 'error', text: res.message || 'Lưu lên Cloud thất bại.' });
        }
        return;
      }

      const savedDoc = res?.data || res;
      const newId = savedDoc?.id || existingId;
      const updatedAt = savedDoc?.updatedAt || new Date().toISOString();
      if (newId) {
        FileEngine.setCloudMeta(newId, updatedAt);
        FileEngine.updateProperties({ title: cleanTitle });
        setCloudMeta({ cloudDocId: newId, cloudUpdatedAt: updatedAt });
        setStatusMsg({
          type: 'ok',
          text: existingId
            ? `Đã cập nhật "${cleanTitle}" lên Cloud thành công!`
            : `Đã lưu mới "${cleanTitle}" lên Cloud (ID: ${String(newId).slice(0, 8)}…).`,
        });
        if (mode === 'share') void loadCollaborators(newId);
        void loadDocs();
      } else {
        setStatusMsg({ type: 'error', text: 'Máy chủ không trả về mã tài liệu Cloud.' });
      }
    } catch (err: any) {
      if (isAuthError(err)) {
        setNeedsAuth(true);
        setStatusMsg({
          type: 'warn',
          text: 'Chưa đăng nhập tài khoản OfficeX (401). Vui lòng đăng nhập trước khi lưu lên Cloud.',
        });
      } else {
        setStatusMsg({ type: 'error', text: err?.message || 'Lưu lên Cloud thất bại.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCloudDoc = async (docItem: CloudDocumentRecord) => {
    if (!api?.get) return;
    setOpeningId(docItem.id);
    setStatusMsg(null);
    try {
      const res = await api.get(docItem.id);
      if (res && res.success === false) {
        if (isAuthError(res)) {
          setNeedsAuth(true);
          setStatusMsg({
            type: 'warn',
            text: 'Phiên đăng nhập hết hạn (401). Vui lòng đăng nhập lại để mở tệp Cloud.',
          });
        } else {
          setStatusMsg({ type: 'error', text: res.message || 'Không thể mở tài liệu Cloud.' });
        }
        return;
      }
      const data = res?.data || res;
      await FileEngine.loadFromCloud(
        data?.title || docItem.title,
        data?.content,
        data?.id || docItem.id,
        data?.updatedAt || docItem.updatedAt || new Date().toISOString()
      );
      setCloudMeta(FileEngine.getCloudMeta());
      setStatusMsg({ type: 'ok', text: `Đã mở "${data?.title || docItem.title}" từ Cloud.` });
      onClose?.();
    } catch (err: any) {
      if (isAuthError(err)) {
        setNeedsAuth(true);
        setStatusMsg({ type: 'warn', text: 'Cần đăng nhập (401) để mở tệp Cloud.' });
      } else {
        setStatusMsg({ type: 'error', text: err?.message || 'Lỗi khi tải tệp Cloud.' });
      }
    } finally {
      setOpeningId(null);
    }
  };

  const handleShare = async () => {
    if (!api?.share) return;
    const docId = cloudMeta.cloudDocId;
    if (!docId) {
      setStatusMsg({ type: 'warn', text: 'Hãy lưu bài thuyết trình lên Cloud trước khi chia sẻ.' });
      return;
    }
    const email = shareEmail.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatusMsg({ type: 'error', text: 'Vui lòng nhập địa chỉ email hợp lệ.' });
      return;
    }
    setSharing(true);
    setStatusMsg(null);
    try {
      const res = await api.share(docId, email, shareRole);
      if (res && res.success === false) {
        if (isAuthError(res)) {
          setNeedsAuth(true);
          setStatusMsg({ type: 'warn', text: 'Cần đăng nhập (401) để chia sẻ tài liệu.' });
        } else {
          setStatusMsg({ type: 'error', text: res.message || 'Chia sẻ thất bại.' });
        }
        return;
      }
      setShareEmail('');
      setStatusMsg({
        type: 'ok',
        text: `Đã chia sẻ cho ${email} với quyền ${shareRole === 'EDITOR' ? 'Chỉnh sửa (EDITOR)' : 'Chỉ xem (VIEWER)'}.`,
      });
      await loadCollaborators(docId);
    } catch (err: any) {
      if (isAuthError(err)) {
        setNeedsAuth(true);
        setStatusMsg({ type: 'warn', text: 'Cần đăng nhập (401) để chia sẻ tài liệu.' });
      } else {
        setStatusMsg({ type: 'error', text: err?.message || 'Chia sẻ thất bại.' });
      }
    } finally {
      setSharing(false);
    }
  };

  const handleRemoveCollaborator = async (targetUserId: string) => {
    if (!api?.removeCollaborator || !cloudMeta.cloudDocId) return;
    setStatusMsg(null);
    try {
      const res = await api.removeCollaborator(cloudMeta.cloudDocId, targetUserId);
      if (res && res.success === false) {
        if (isAuthError(res)) {
          setNeedsAuth(true);
          setStatusMsg({ type: 'warn', text: 'Cần đăng nhập (401) để gỡ người cộng tác.' });
        } else {
          setStatusMsg({ type: 'error', text: res.message || 'Không thể gỡ cộng tác viên.' });
        }
        return;
      }
      setStatusMsg({ type: 'ok', text: 'Đã gỡ quyền truy cập của cộng tác viên.' });
      await loadCollaborators(cloudMeta.cloudDocId);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Lỗi khi gỡ cộng tác viên.' });
    }
  };

  if (!api) {
    return (
      <div
        style={{
          padding: 16,
          borderRadius: 10,
          border: '1px solid #FDE68A',
          background: '#FFFBEB',
          fontSize: 12,
          color: '#92400E',
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 4 }}>☁️ OfficeX Cloud chưa khả dụng</div>
        <div>
          Tính năng lưu trữ và chia sẻ đám mây yêu cầu chạy trong ứng dụng Desktop OfficeX đã kết nối IPC{' '}
          <code>electronAPI.api.documents</code>.
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        border: '1px solid #DCE8F8',
        borderRadius: 12,
        background: '#F8FBFF',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#1E3A5F' }}>
            ☁️{' '}
            {mode === 'save'
              ? 'Lưu bài thuyết trình lên OfficeX Cloud'
              : mode === 'open'
              ? 'Mở bài thuyết trình từ OfficeX Cloud'
              : 'Chia sẻ Cloud theo Email'}
          </div>
          <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
            {cloudMeta.cloudDocId ? (
              <>
                Đã đồng bộ Cloud · ID: <code>{cloudMeta.cloudDocId.slice(0, 12)}</code> · Cập nhật:{' '}
                {formatCloudDate(cloudMeta.cloudUpdatedAt)}
              </>
            ) : (
              'Chưa liên kết tài liệu Cloud cho bài thuyết trình này.'
            )}
          </div>
        </div>
        {(mode === 'open' || mode === 'save') && (
          <button
            onClick={() => void loadDocs()}
            disabled={loadingList}
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              border: '1px solid #CBD5E1',
              background: '#fff',
              color: '#1E3A5F',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {loadingList ? 'Đang tải…' : '↻ Làm mới'}
          </button>
        )}
      </div>

      {/* Status Alert */}
      {statusMsg && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            fontSize: 12,
            border: `1px solid ${
              statusMsg.type === 'ok' ? '#BBF7D0' : statusMsg.type === 'warn' ? '#FDE68A' : '#FECACA'
            }`,
            background:
              statusMsg.type === 'ok' ? '#F0FDF4' : statusMsg.type === 'warn' ? '#FFFBEB' : '#FEF2F2',
            color:
              statusMsg.type === 'ok' ? '#166534' : statusMsg.type === 'warn' ? '#92400E' : '#991B1B',
          }}
        >
          {statusMsg.text}
        </div>
      )}

      {needsAuth && (
        <div style={{ fontSize: 11, color: '#64748B' }}>
          Gợi ý: Mở mục <strong>Account</strong> ở thanh bên trái để kiểm tra trạng thái đăng nhập tài khoản OfficeX.
        </div>
      )}

      {/* SAVE CONTROLS */}
      {(mode === 'save' || (mode === 'share' && !cloudMeta.cloudDocId)) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Tên bài thuyết trình trên Cloud..."
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                fontSize: 13,
                outline: 'none',
                background: '#fff',
              }}
            />
            <button
              onClick={() => void handleSaveToCloud(false)}
              disabled={saving}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: '#2B579A',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                cursor: saving ? 'wait' : 'pointer',
              }}
            >
              {saving ? 'Đang lưu…' : cloudMeta.cloudDocId ? '☁️ Cập nhật Cloud' : '☁️ Lưu lên Cloud'}
            </button>
            {cloudMeta.cloudDocId && (
              <button
                onClick={() => void handleSaveToCloud(true)}
                disabled={saving}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #2B579A',
                  background: '#fff',
                  color: '#2B579A',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: saving ? 'wait' : 'pointer',
                }}
              >
                Lưu bản mới
              </button>
            )}
          </div>
        </div>
      )}

      {/* OPEN / CLOUD LIST */}
      {(mode === 'open' || mode === 'save') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
          {loadingList ? (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: '#64748B' }}>
              Đang tải danh sách tài liệu Cloud…
            </div>
          ) : docs.length === 0 ? (
            <div
              style={{
                padding: 16,
                textAlign: 'center',
                fontSize: 12,
                color: '#64748B',
                background: '#fff',
                borderRadius: 8,
                border: '1px dashed #CBD5E1',
              }}
            >
              {needsAuth ? 'Đăng nhập để xem các bài thuyết trình Cloud của bạn.' : 'Chưa có bài thuyết trình PowerPoint nào trên Cloud.'}
            </div>
          ) : (
            docs.map((d) => {
              const isCurrent = cloudMeta.cloudDocId === d.id;
              return (
                <div
                  key={d.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: `1px solid ${isCurrent ? '#2B579A' : '#E2E8F0'}`,
                    background: isCurrent ? '#EEF3FB' : '#fff',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#0F172A',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      📊 {d.title} {isCurrent && <span style={{ fontSize: 10, color: '#2B579A' }}>(Đang mở)</span>}
                    </div>
                    <div style={{ fontSize: 11, color: '#64748B' }}>
                      Cập nhật: {formatCloudDate(d.updatedAt)} · ID: {d.id.slice(0, 8)}
                    </div>
                  </div>
                  <button
                    onClick={() => void handleOpenCloudDoc(d)}
                    disabled={openingId === d.id}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 6,
                      border: 'none',
                      background: '#0078D4',
                      color: '#fff',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {openingId === d.id ? 'Đang mở…' : 'Mở'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SHARE CONTROLS */}
      {mode === 'share' && cloudMeta.cloudDocId && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="email"
              value={shareEmail}
              onChange={(e) => setShareEmail(e.target.value)}
              placeholder="Nhập email người được chia sẻ..."
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                fontSize: 12,
                outline: 'none',
                background: '#fff',
              }}
            />
            <select
              value={shareRole}
              onChange={(e) => setShareRole(e.target.value === 'EDITOR' ? 'EDITOR' : 'VIEWER')}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                fontSize: 12,
                background: '#fff',
              }}
            >
              <option value="VIEWER">Chỉ xem (VIEWER)</option>
              <option value="EDITOR">Chỉnh sửa (EDITOR)</option>
            </select>
            <button
              onClick={() => void handleShare()}
              disabled={sharing}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: 'none',
                background: '#107C41',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                cursor: sharing ? 'wait' : 'pointer',
              }}
            >
              {sharing ? 'Đang gửi…' : 'Chia sẻ'}
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
              Danh sách cộng tác viên ({collaborators.length})
            </span>
            <button
              onClick={() => cloudMeta.cloudDocId && void loadCollaborators(cloudMeta.cloudDocId)}
              style={{
                background: 'none',
                border: 'none',
                color: '#2B579A',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ↻ Làm mới
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
            {loadingCollabs ? (
              <div style={{ fontSize: 12, color: '#64748B', padding: 8 }}>Đang tải…</div>
            ) : collaborators.length === 0 ? (
              <div style={{ fontSize: 12, color: '#64748B', padding: 8 }}>Chưa có cộng tác viên nào.</div>
            ) : (
              collaborators.map((c) => {
                const email = c.user?.email || c.userId;
                const name = c.user?.displayName || email;
                const isOwner = c.role === 'OWNER' || c.permission === 'OWNER';
                return (
                  <div
                    key={c.userId || c.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 12px',
                      background: '#fff',
                      border: '1px solid #E2E8F0',
                      borderRadius: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#0F172A' }}>{name}</div>
                      <div style={{ fontSize: 11, color: '#64748B' }}>{email}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: isOwner ? '#FEF3C7' : c.role === 'EDITOR' ? '#DBEAFE' : '#F1F5F9',
                          color: isOwner ? '#92400E' : c.role === 'EDITOR' ? '#1E40AF' : '#475569',
                        }}
                      >
                        {c.role || c.permission || 'VIEWER'}
                      </span>
                      {!isOwner && (
                        <button
                          onClick={() => void handleRemoveCollaborator(c.userId)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: '1px solid #FECACA',
                            background: '#FEF2F2',
                            color: '#B91C1C',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Gỡ
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
