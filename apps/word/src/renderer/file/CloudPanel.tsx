/**
 * CloudPanel.tsx
 *
 * Cloud Save / Open / Delete / Share panel inside FileMenu Backstage.
 * Uses window.electronAPI?.api?.documents and window.electronAPI?.api?.auth.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { FileEngine } from './FileEngine';
import { EditorAPI } from '../editorApi';
import { ReviewEngine } from '../review/ReviewEngine';
import { parseEncryptedEnvelope } from '../utils/cryptoDoc';

interface CloudDoc {
  id: string;
  title: string;
  type?: string;
  updatedAt?: string;
  createdAt?: string;
  version?: number;
  ownerId?: string;
  content?: any;
}

interface CloudCollaborator {
  id: string;
  userId: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  permission?: string;
  user?: {
    id?: string;
    email?: string;
    displayName?: string;
    avatarUrl?: string;
  };
}

function getDocsApi() {
  return (window as any).electronAPI?.api?.documents;
}

function getAuthApi() {
  return (window as any).electronAPI?.api?.auth;
}

function isUnauthenticated(res: any): boolean {
  if (!res) return false;
  if (res.statusCode === 401) return true;
  const msg = String(res.message || res.error || '').toLowerCase();
  return (
    msg.includes('401') ||
    msg.includes('unauthorized') ||
    msg.includes('unauthenticated') ||
    msg.includes('no refresh token')
  );
}

function normalizeDocList(raw: any): CloudDoc[] {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.items)) return raw.items;
  if (Array.isArray(raw?.documents)) return raw.documents;
  if (Array.isArray(raw?.data)) return raw.data;
  return [];
}

function formatCloudDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN');
}

export function CloudPanel({ onClose }: { onClose: () => void }) {
  const docsApi = getDocsApi();
  const authApi = getAuthApi();

  const [authRequired, setAuthRequired] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [docs, setDocs] = useState<CloudDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const curFile = FileEngine.getCurrentFile();
  const [docTitle, setDocTitle] = useState(curFile?.title || curFile?.name || 'Document 1');
  const [cloudDocId, setCloudDocId] = useState<string | null>(curFile?.cloudDocId || null);
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState<string | null>(curFile?.cloudUpdatedAt || null);
  const [saving, setSaving] = useState(false);

  // Share / Collaborators panel state
  const [shareTarget, setShareTarget] = useState<CloudDoc | null>(null);
  const [collaborators, setCollaborators] = useState<CloudCollaborator[]>([]);
  const [collabLoading, setCollabLoading] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<'VIEWER' | 'EDITOR'>('VIEWER');
  const [shareBusy, setShareBusy] = useState(false);

  const fetchDocs = useCallback(async () => {
    if (!docsApi) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      if (authApi?.status) {
        const st = await authApi.status();
        if (st && st.authenticated === false) {
          setAuthRequired(true);
          setCurrentUserId(null);
          setDocs([]);
          return;
        }
        const uid = st?.user?.id || st?.userId || st?.data?.user?.id || null;
        if (uid) setCurrentUserId(String(uid));
      }
      const res = await docsApi.list();
      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          setDocs([]);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Không thể tải danh sách tài liệu Cloud.' });
        return;
      }
      setAuthRequired(false);
      setDocs(normalizeDocList(res.data));
    } catch (err: any) {
      if (isUnauthenticated(err)) {
        setAuthRequired(true);
      } else {
        setStatusMsg({ type: 'err', text: err?.message || 'Lỗi kết nối Cloud API.' });
      }
    } finally {
      setLoading(false);
    }
  }, [docsApi, authApi]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authApi?.login || !loginEmail.trim() || !loginPassword) return;
    setLoginBusy(true);
    setStatusMsg(null);
    try {
      const res = await authApi.login(loginEmail.trim(), loginPassword);
      if (!res?.success) {
        setStatusMsg({ type: 'err', text: res?.message || 'Đăng nhập Cloud thất bại.' });
        return;
      }
      const uid = res?.user?.id || res?.data?.user?.id || null;
      if (uid) setCurrentUserId(String(uid));
      setLoginPassword('');
      setAuthRequired(false);
      setStatusMsg({ type: 'ok', text: 'Đã đăng nhập Cloud thành công!' });
      await fetchDocs();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi đăng nhập Cloud.' });
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await authApi?.logout?.();
    } catch {}
    setAuthRequired(true);
    setCurrentUserId(null);
    setDocs([]);
    setShareTarget(null);
    setCollaborators([]);
    setCloudDocId(null);
    setCloudUpdatedAt(null);
    FileEngine.setCloudMeta(null, null);
    setStatusMsg({ type: 'ok', text: 'Đã đăng xuất khỏi Cloud.' });
  };

  const buildCloudPayloadContent = () => {
    const legacy = EditorAPI.getLegacy();
    const model = legacy?.getDocModel?.();
    if (model && Array.isArray(model.paras)) {
      return model;
    }
    return { text: FileEngine.getFullDocumentText() || '', format: 'plain' };
  };

  const handleSaveToCloud = async (forceCreate = false) => {
    if (!docsApi) return;
    const title = (docTitle || '').trim() || 'Untitled Document';
    setSaving(true);
    setStatusMsg(null);
    try {
      const content = buildCloudPayloadContent();
      const useUpdate = Boolean(cloudDocId) && !forceCreate;
      const res = useUpdate
        ? await docsApi.update(cloudDocId!, { title, content })
        : await docsApi.create({ title, type: 'WORD', content });

      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Lưu lên Cloud thất bại.' });
        return;
      }

      const saved = res.data || {};
      const nextId = saved.id || cloudDocId;
      const nextUpdated = saved.updatedAt || new Date().toISOString();
      setCloudDocId(nextId || null);
      setCloudUpdatedAt(nextUpdated);
      FileEngine.updateProperties({ title, name: title });
      FileEngine.setCloudMeta(nextId || null, nextUpdated);
      FileEngine.resetModified();
      setStatusMsg({
        type: 'ok',
        text: useUpdate
          ? `Đã cập nhật "${title}" trên Cloud.`
          : `Đã tạo bản mới "${title}" trên Cloud.`,
      });
      await fetchDocs();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi khi lưu lên Cloud.' });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCloudDoc = async (doc: CloudDoc) => {
    if (!docsApi) return;
    if (doc.type && String(doc.type).toUpperCase() !== 'WORD') {
      setStatusMsg({
        type: 'err',
        text: `Không thể mở tài liệu loại "${doc.type}" trong Word. Chỉ hỗ trợ tài liệu WORD.`,
      });
      return;
    }
    if (FileEngine.isModified()) {
      const confirmed = window.confirm(
        'Tài liệu hiện tại có thay đổi chưa lưu. Bỏ các thay đổi này và mở tài liệu Cloud?'
      );
      if (!confirmed) return;
    }
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await docsApi.get(doc.id);
      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Không thể mở tài liệu Cloud.' });
        return;
      }
      const fetched = res.data || doc;
      if (fetched.type && String(fetched.type).toUpperCase() !== 'WORD') {
        setStatusMsg({
          type: 'err',
          text: `Không thể mở tài liệu loại "${fetched.type}" trong Word. Chỉ hỗ trợ tài liệu WORD.`,
        });
        return;
      }
      const content = fetched.content;
      const isEncrypted =
        Boolean(parseEncryptedEnvelope(content)) ||
        (content && typeof content === 'object' && typeof content.text === 'string' && Boolean(parseEncryptedEnvelope(content.text)));
      if (isEncrypted) {
        setStatusMsg({
          type: 'err',
          text: 'Tài liệu Cloud này đang được mã hóa (.oxdoc). Vui lòng tải tệp về và mở cục bộ để giải mã bằng mật khẩu.',
        });
        return;
      }

      const legacy = EditorAPI.getLegacy();
      if (content && typeof content === 'object' && Array.isArray(content.paras)) {
        if (legacy?.setDocModel) legacy.setDocModel(content);
        else legacy?.setContent?.(JSON.stringify(content));
      } else if (content && typeof content === 'object' && typeof content.text === 'string') {
        legacy?.setContent?.(content.text);
      } else if (typeof content === 'string') {
        legacy?.setContent?.(content);
      } else {
        legacy?.setContent?.('');
      }
      const nextTitle = fetched.title || doc.title || 'Cloud Document';
      const nextCloudId = fetched.id || doc.id;
      const nextUpdatedAt = fetched.updatedAt || null;
      ReviewEngine.setReadOnly(false);
      FileEngine.markCloudDocumentOpened({
        cloudDocId: nextCloudId,
        title: nextTitle,
        updatedAt: nextUpdatedAt,
      });
      setCloudDocId(nextCloudId);
      setCloudUpdatedAt(nextUpdatedAt);
      setDocTitle(nextTitle);
      onClose();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi khi mở tài liệu Cloud.' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCloudDoc = async (doc: CloudDoc) => {
    if (!docsApi) return;
    const confirmed = window.confirm(`Xóa tài liệu Cloud "${doc.title}"?`);
    if (!confirmed) return;
    setStatusMsg(null);
    try {
      const res = await docsApi.delete(doc.id);
      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Không thể xóa tài liệu Cloud.' });
        return;
      }
      if (cloudDocId === doc.id) {
        setCloudDocId(null);
        setCloudUpdatedAt(null);
        FileEngine.setCloudMeta(null, null);
      }
      if (shareTarget?.id === doc.id) {
        setShareTarget(null);
        setCollaborators([]);
      }
      setStatusMsg({ type: 'ok', text: `Đã xóa "${doc.title}".` });
      await fetchDocs();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi khi xóa tài liệu.' });
    }
  };

  const loadCollaborators = async (doc: CloudDoc) => {
    if (!docsApi) return;
    setShareTarget(doc);
    setCollabLoading(true);
    setStatusMsg(null);
    try {
      const res = await docsApi.collaborators(doc.id);
      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Không thể tải danh sách cộng tác viên.' });
        setCollaborators([]);
        return;
      }
      setCollaborators(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi khi tải cộng tác viên.' });
      setCollaborators([]);
    } finally {
      setCollabLoading(false);
    }
  };

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docsApi || !shareTarget || !shareEmail.trim()) return;
    setShareBusy(true);
    setStatusMsg(null);
    try {
      const res = await docsApi.share(shareTarget.id, shareEmail.trim(), shareRole);
      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Chia sẻ thất bại.' });
        return;
      }
      setStatusMsg({ type: 'ok', text: `Đã chia sẻ cho ${shareEmail.trim()} (${shareRole}).` });
      setShareEmail('');
      await loadCollaborators(shareTarget);
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi khi chia sẻ tài liệu.' });
    } finally {
      setShareBusy(false);
    }
  };

  const handleRemoveCollaborator = async (targetUserId: string, label: string) => {
    if (!docsApi || !shareTarget) return;
    setStatusMsg(null);
    try {
      const res = await docsApi.removeCollaborator(shareTarget.id, targetUserId);
      if (!res?.success) {
        if (isUnauthenticated(res)) {
          setAuthRequired(true);
          return;
        }
        setStatusMsg({ type: 'err', text: res?.message || 'Không thể gỡ quyền cộng tác viên.' });
        return;
      }
      setStatusMsg({ type: 'ok', text: `Đã gỡ quyền của ${label}.` });
      await loadCollaborators(shareTarget);
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Lỗi khi gỡ cộng tác viên.' });
    }
  };

  if (!docsApi) {
    return (
      <div style={{ maxWidth: 560, padding: 24, borderRadius: 12, border: '1px solid #FCD34D', background: '#FFFBEB', color: '#92400E', fontSize: 13 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>☁️ OfficeX Cloud chưa khả dụng</div>
        <div>
          Chế độ hiện tại không kết nối tới Desktop IPC (`window.electronAPI.api.documents`).
          Hãy chạy ứng dụng bằng OfficeX Desktop để lưu, mở và chia sẻ tài liệu trên Cloud.
        </div>
      </div>
    );
  }

  if (authRequired) {
    return (
      <div style={{ maxWidth: 460, padding: 28, borderRadius: 14, border: '1px solid #DCE8F8', background: '#F8FAFF' }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: '#1E3A5F', marginBottom: 6 }}>
          🔐 Đăng nhập OfficeX Cloud
        </div>
        <p style={{ fontSize: 12, color: '#64748B', marginBottom: 18, marginTop: 0 }}>
          Phiên Cloud chưa được xác thực (401). Vui lòng đăng nhập tài khoản OfficeX để lưu, mở và chia sẻ tài liệu trực tuyến.
        </p>

        {statusMsg && (
          <div style={{
            padding: '8px 12px', borderRadius: 6, marginBottom: 14, fontSize: 12,
            background: statusMsg.type === 'err' ? '#FEF2F2' : '#F0FDF4',
            border: `1px solid ${statusMsg.type === 'err' ? '#FECACA' : '#BBF7D0'}`,
            color: statusMsg.type === 'err' ? '#B91C1C' : '#166534',
          }}>
            {statusMsg.text}
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Email</label>
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="name@company.com"
              style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Mật khẩu</label>
            <input
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="••••••••"
              style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
            />
          </div>
          <button
            type="submit"
            disabled={loginBusy}
            style={{ padding: '10px 16px', borderRadius: 8, border: 'none', background: '#2B579A', color: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer', opacity: loginBusy ? 0.6 : 1 }}
          >
            {loginBusy ? 'Đang đăng nhập...' : 'Đăng nhập Cloud'}
          </button>
        </form>
      </div>
    );
  }

  const filteredDocs = docs.filter((d) => {
    const isWordDoc = !d.type || String(d.type).toUpperCase() === 'WORD';
    if (!isWordDoc) return false;
    return !search.trim() || String(d.title || '').toLowerCase().includes(search.trim().toLowerCase());
  });

  const explicitShareRole =
    (shareTarget as any)?.role ||
    (shareTarget as any)?.userRole ||
    (shareTarget as any)?.permission ||
    null;
  const myCollabEntry = currentUserId
    ? collaborators.find((c) => c.userId === currentUserId || c.user?.id === currentUserId)
    : undefined;
  const resolvedShareRole =
    explicitShareRole ||
    myCollabEntry?.role ||
    (currentUserId && shareTarget?.ownerId
      ? shareTarget.ownerId === currentUserId
        ? 'OWNER'
        : 'VIEWER'
      : null);
  const canManageShares =
    resolvedShareRole === null ? false : String(resolvedShareRole).toUpperCase() === 'OWNER';

  return (
    <div style={{ display: 'flex', gap: 24, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      {/* Left: Save Current + Cloud Document List */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
        {statusMsg && (
          <div style={{
            padding: '8px 12px', borderRadius: 8, fontSize: 12, flexShrink: 0,
            background: statusMsg.type === 'err' ? '#FEF2F2' : '#F0FDF4',
            border: `1px solid ${statusMsg.type === 'err' ? '#FECACA' : '#BBF7D0'}`,
            color: statusMsg.type === 'err' ? '#B91C1C' : '#166534',
          }}>
            {statusMsg.text}
          </div>
        )}

        {/* Current Document Cloud Save Card */}
        <div style={{
          padding: 16, borderRadius: 12, border: '1px solid #DCE8F8',
          background: 'linear-gradient(135deg, #F8FAFF 0%, #EEF3FB 100%)', flexShrink: 0,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#1E3A5F' }}>☁️ Lưu tài liệu hiện tại lên Cloud</div>
            <button
              onClick={handleLogout}
              style={{ fontSize: 11, color: '#64748B', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
            >
              Đăng xuất Cloud
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Tên tài liệu..."
              style={{ flex: 1, minWidth: 200, padding: '8px 12px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 13, background: '#fff', outline: 'none' }}
            />
            <button
              onClick={() => handleSaveToCloud(false)}
              disabled={saving}
              style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#2B579A', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}
            >
              {saving ? 'Đang lưu...' : cloudDocId ? 'Cập nhật Cloud' : 'Lưu lên Cloud'}
            </button>
            {cloudDocId && (
              <button
                onClick={() => handleSaveToCloud(true)}
                disabled={saving}
                style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', color: '#334155', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
              >
                + Bản mới
              </button>
            )}
          </div>
          <div style={{ fontSize: 11, color: '#64748B', marginTop: 8 }}>
            {cloudDocId
              ? `Đã liên kết Cloud ID: ${cloudDocId} · Cập nhật: ${formatCloudDate(cloudUpdatedAt)}`
              : 'Chưa liên kết với bản lưu Cloud nào.'}
          </div>
        </div>

        {/* Cloud Docs List */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexShrink: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Tài liệu trên Cloud ({filteredDocs.length})
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên..."
              style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12, outline: 'none', width: 180 }}
            />
            <button
              onClick={fetchDocs}
              disabled={loading}
              style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', fontSize: 12, cursor: 'pointer' }}
            >
              {loading ? '...' : '↻ Làm mới'}
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 4 }}>
          {filteredDocs.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', border: '1px dashed #CBD5E1', borderRadius: 10, color: '#94A3B8', fontSize: 12 }}>
              {loading ? 'Đang tải danh sách tài liệu Cloud...' : 'Chưa có tài liệu Cloud nào.'}
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const isCurrent = cloudDocId === doc.id;
              return (
                <div
                  key={doc.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
                    borderRadius: 10, border: `1px solid ${isCurrent ? '#60A5FA' : '#E2E8F0'}`,
                    background: isCurrent ? '#EFF6FF' : '#fff',
                  }}
                >
                  <span style={{ fontSize: 22 }}>📄</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#1E293B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {doc.title}
                      {isCurrent && (
                        <span style={{ marginLeft: 8, fontSize: 10, padding: '1px 6px', borderRadius: 4, background: '#2563EB', color: '#fff', fontWeight: 700 }}>
                          Đang mở
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                      {doc.type || 'WORD'} · Cập nhật: {formatCloudDate(doc.updatedAt)}
                      {typeof doc.version === 'number' ? ` · v${doc.version}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      onClick={() => handleOpenCloudDoc(doc)}
                      style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: '#2B579A', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Mở
                    </button>
                    <button
                      onClick={() => loadCollaborators(doc)}
                      style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', color: '#1E3A5F', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Chia sẻ
                    </button>
                    <button
                      onClick={() => handleDeleteCloudDoc(doc)}
                      style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #FECACA', background: '#FEF2F2', color: '#DC2626', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Collaborators / Share Drawer */}
      <div style={{ width: 320, flexShrink: 0, borderLeft: '1px solid #E2E8F0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#1E3A5F' }}>
          👥 Chia sẻ & Cộng tác viên
        </div>

        {!shareTarget ? (
          <div style={{ padding: 20, borderRadius: 10, border: '1px dashed #CBD5E1', color: '#64748B', fontSize: 12, textAlign: 'center' }}>
            Chọn nút <b>“Chia sẻ”</b> ở một tài liệu Cloud để mời người dùng qua email hoặc quản lý quyền truy cập.
          </div>
        ) : (
          <>
            <div style={{ padding: '10px 12px', borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ fontSize: 11, color: '#64748B' }}>Tài liệu đang chia sẻ</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#1E293B', marginTop: 2 }}>{shareTarget.title}</div>
            </div>

            {canManageShares ? (
              <form onSubmit={handleShare} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input
                  type="email"
                  required
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  placeholder="Email người nhận..."
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12, outline: 'none' }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    value={shareRole}
                    onChange={(e) => setShareRole(e.target.value as 'VIEWER' | 'EDITOR')}
                    style={{ flex: 1, padding: '6px 8px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12, background: '#fff' }}
                  >
                    <option value="VIEWER">VIEWER (Chỉ xem)</option>
                    <option value="EDITOR">EDITOR (Chỉnh sửa)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={shareBusy}
                    style={{ padding: '6px 14px', borderRadius: 6, border: 'none', background: '#107C41', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: shareBusy ? 0.6 : 1 }}
                  >
                    {shareBusy ? '...' : 'Chia sẻ'}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ padding: '8px 10px', borderRadius: 8, background: '#FFFBEB', border: '1px solid #FDE68A', fontSize: 11, color: '#92400E' }}>
                Chỉ chủ sở hữu (OWNER) mới có quyền mời hoặc gỡ cộng tác viên.
              </div>
            )}

            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginTop: 4 }}>
              Danh sách quyền ({collaborators.length})
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {collabLoading ? (
                <div style={{ fontSize: 12, color: '#94A3B8' }}>Đang tải cộng tác viên...</div>
              ) : collaborators.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94A3B8' }}>Chưa có cộng tác viên nào.</div>
              ) : (
                collaborators.map((c) => {
                  const label = c.user?.displayName || c.user?.email || c.userId;
                  return (
                    <div
                      key={c.id || c.userId}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                        padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#1E293B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {label}
                        </div>
                        {c.user?.email && (
                          <div style={{ fontSize: 10, color: '#64748B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {c.user.email}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <span style={{
                          fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
                          background: c.role === 'OWNER' ? '#DBEAFE' : c.role === 'EDITOR' ? '#DCFCE7' : '#F1F5F9',
                          color: c.role === 'OWNER' ? '#1E40AF' : c.role === 'EDITOR' ? '#166534' : '#475569',
                        }}>
                          {c.role}
                        </span>
                        {canManageShares && c.role !== 'OWNER' && (
                          <button
                            onClick={() => handleRemoveCollaborator(c.userId, label)}
                            title="Gỡ quyền"
                            style={{ border: 'none', background: 'none', color: '#DC2626', cursor: 'pointer', fontSize: 13, padding: '0 4px' }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
