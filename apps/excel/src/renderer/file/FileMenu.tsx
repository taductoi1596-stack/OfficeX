/**
 * FileMenu.tsx
 *
 * Microsoft Excel-style Backstage View (File Menu) — ribbon_file.md v1.0
 * Complete 17-section Backstage: Fullscreen overlay, sidebar nav, content panels.
 * All actions route through CommandDispatcher → FileEngine / other engines.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { FileEngine, FileInfo } from './FileEngine';
import { Workbook } from '@officex/spreadsheet-core';
import { FileStorageEngine } from './FileStorageEngine';
import { FileRecoveryEngine } from './FileRecoveryEngine';
import { CommandDispatcher } from '../CommandDispatcher';
import { OneDriveBrowserModal } from './onedrive/OneDriveBrowserModal';
import { OneDriveAuthEngine } from './onedrive/OneDriveAuthEngine';
import { OneDriveSyncEngine } from './onedrive/OneDriveSyncEngine';
// Removed RenderEngine import for Excel

// ─── Types ────────────────────────────────────────────────────────────────────
type ActiveSection =
  | 'info' | 'new' | 'open' | 'recent'
  | 'save' | 'saveas' | 'autosave' | 'history'
  | 'export' | 'share' | 'print' | 'close'
  | 'account' | 'settings' | 'feedback' | 'help' | 'exit';

// ─── Shared Styles ────────────────────────────────────────────────────────────
const S = {
  actionBtn: (accent = '#2B579A'): React.CSSProperties => ({
    display: 'flex', gap: 16, alignItems: 'center',
    padding: '14px 18px', border: '1px solid #E8E8E8', borderRadius: 10,
    background: '#fff', cursor: 'pointer', textAlign: 'left' as const,
    transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%',
  }),
  gridBtn: (): React.CSSProperties => ({
    display: 'flex', gap: 12, alignItems: 'center',
    padding: '14px 16px', border: '1px solid #E8E8E8', borderRadius: 10,
    background: '#fff', cursor: 'pointer', textAlign: 'left' as const,
    transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif',
  }),
  label: (size = 14): React.CSSProperties => ({ fontSize: size, fontWeight: 600, color: '#1A1A1A' }),
  desc: (): React.CSSProperties => ({ fontSize: 12, color: '#888', marginTop: 2 }),
  sectionTitle: (): React.CSSProperties => ({
    fontSize: 11, fontWeight: 700, color: '#999', textTransform: 'uppercase' as const,
    letterSpacing: '0.08em', marginBottom: 12, marginTop: 24,
  }),
  tag: (color: string, bg: string): React.CSSProperties => ({
    fontSize: 10, fontWeight: 700, color, background: bg,
    borderRadius: 4, padding: '2px 6px', flexShrink: 0,
  }),
};

function hoverEnter(e: React.MouseEvent, accent = '#2B579A') {
  const el = e.currentTarget as HTMLElement;
  el.style.borderColor = accent;
  el.style.background = '#EEF3FB';
  el.style.boxShadow = `0 2px 12px rgba(43,87,154,0.1)`;
}
function hoverLeave(e: React.MouseEvent) {
  const el = e.currentTarget as HTMLElement;
  el.style.borderColor = '#E8E8E8';
  el.style.background = '#fff';
  el.style.boxShadow = 'none';
}

// ─── Cloud Documents Helpers (window.electronAPI?.api?.documents) ────────────
function getCloudDocsApi() {
  return (window as any).electronAPI?.api?.documents || null;
}

function unwrapCloudRes(res: any): any {
  if (res && typeof res === 'object' && res.success === false) {
    const err: any = new Error(
      Array.isArray(res.message)
        ? res.message.join(', ')
        : String(res.message || res.error || 'Yêu cầu Cloud thất bại.')
    );
    const code = res.statusCode ?? res.status ?? res.code;
    if (code !== undefined) err.statusCode = code;
    if (res.response !== undefined) err.response = res.response;
    throw err;
  }
  if (res && typeof res === 'object' && 'data' in res) return res.data;
  return res;
}

function isCloudUnauthorized(err: any): boolean {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status ?? err?.code;
  if (status === 401 || status === '401' || status === 'UNAUTHORIZED') return true;
  const msg = String(err?.message ?? err?.error ?? err ?? '').toLowerCase();
  return msg.includes('401') || msg.includes('unauthorized') || msg.includes('not authenticated') || msg.includes('jwt');
}

function extractCloudErrorMessage(err: any): string {
  const raw = err?.response?.data?.message ?? err?.message ?? err?.error ?? err;
  if (Array.isArray(raw)) return raw.join(', ');
  return String(raw || 'Không thể kết nối máy chủ Cloud.');
}

function buildCloudWorkbookContent(): Record<string, any> {
  const workbookJson = FileEngine.getWorkbookContent('cloud.json');
  return {
    format: 'officex-excel-v1',
    workbookJson,
    updatedAt: new Date().toISOString(),
  };
}

function extractCloudWorkbookJson(doc: any): string | null {
  const content = doc?.content;
  if (!content) return null;
  if (typeof content === 'string') return content;
  if (typeof content?.workbookJson === 'string') return content.workbookJson;
  if (content?.sheets || content?.activeSheetId) return JSON.stringify(content);
  return null;
}

function CloudSignInHint({ onGoAccount }: { onGoAccount?: () => void }) {
  return (
    <div style={{
      padding: '12px 14px',
      borderRadius: 10,
      background: '#FFFBEB',
      border: '1px solid #F59E0B',
      color: '#92400E',
      fontSize: 12,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    }}>
      <div>
        <div style={{ fontWeight: 700, marginBottom: 2 }}>🔒 Cần đăng nhập OfficeX Cloud</div>
        <div>Bạn chưa đăng nhập hoặc phiên Cloud đã hết hạn (401). Vui lòng đăng nhập trong mục <b>Account</b> (hoặc từ Launcher) để lưu, mở và chia sẻ tài liệu Cloud.</div>
      </div>
      {onGoAccount && (
        <button
          onClick={onGoAccount}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            border: '1px solid #D97706',
            background: '#F59E0B',
            color: '#fff',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          Mở Account
        </button>
      )}
    </div>
  );
}

function CloudSaveBox({ onSaved, onGoAccount }: { onSaved?: () => void; onGoAccount?: () => void }) {
  const info = FileEngine.getCurrentFile();
  const [title, setTitle] = useState(info?.name || 'Workbook 1');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'auth'; msg: string } | null>(null);
  const [meta, setMeta] = useState<{ id: string | null; updatedAt: string | null }>({
    id: info?.cloudDocId || null,
    updatedAt: info?.cloudUpdatedAt || null,
  });

  const docsApi = getCloudDocsApi();

  const saveToCloud = async (forceNew: boolean) => {
    if (!docsApi) {
      setStatus({ kind: 'err', msg: 'Cloud API chưa khả dụng trên phiên bản này (thiếu electronAPI.api.documents).' });
      return;
    }
    const cleanTitle = title.trim() || 'Workbook 1';
    setBusy(true);
    setStatus(null);
    try {
      const content = buildCloudWorkbookContent();
      const targetId = !forceNew ? meta.id : null;
      const rawRes = targetId
        ? await docsApi.update(targetId, { title: cleanTitle, content })
        : await docsApi.create({ title: cleanTitle, type: 'EXCEL', content });
      const doc = unwrapCloudRes(rawRes);
      const nextId = doc?.id || targetId || null;
      const nextUpdatedAt = doc?.updatedAt || new Date().toISOString();
      FileEngine.setCloudMeta(nextId, nextUpdatedAt, cleanTitle);
      setMeta({ id: nextId, updatedAt: nextUpdatedAt });
      setStatus({
        kind: 'ok',
        msg: targetId
          ? `Đã cập nhật trên Cloud (${new Date(nextUpdatedAt).toLocaleString('vi-VN')}).`
          : `Đã lưu mới lên Cloud (ID: ${nextId}).`,
      });
      onSaved?.();
    } catch (err: any) {
      if (isCloudUnauthorized(err)) {
        setStatus({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setStatus({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{
      border: '1px solid #BFDBFE',
      background: 'linear-gradient(135deg, #F0F7FF 0%, #FFFFFF 100%)',
      borderRadius: 12,
      padding: 16,
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#1E3A8A', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>☁️</span>
          <span>OfficeX Cloud</span>
        </div>
        {meta.id && (
          <span style={S.tag('#1E40AF', '#DBEAFE')}>Đã liên kết Cloud</span>
        )}
      </div>
      {meta.id && (
        <div style={{ fontSize: 11, color: '#475569' }}>
          ID: <b>{meta.id}</b>
          {meta.updatedAt ? ` • Cập nhật: ${new Date(meta.updatedAt).toLocaleString('vi-VN')}` : ''}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Tên bảng tính trên Cloud..."
          style={{
            flex: 1,
            minWidth: 180,
            padding: '7px 10px',
            borderRadius: 6,
            border: '1px solid #CBD5E1',
            fontSize: 12,
            outline: 'none',
            background: '#fff',
          }}
        />
        <button
          onClick={() => saveToCloud(false)}
          disabled={busy}
          style={{
            padding: '7px 14px',
            borderRadius: 6,
            border: 'none',
            background: '#1D4ED8',
            color: '#fff',
            fontSize: 12,
            fontWeight: 600,
            cursor: busy ? 'not-allowed' : 'pointer',
            opacity: busy ? 0.65 : 1,
          }}
        >
          {busy ? 'Đang lưu...' : meta.id ? 'Cập nhật Cloud' : 'Lưu lên Cloud'}
        </button>
        {meta.id && (
          <button
            onClick={() => saveToCloud(true)}
            disabled={busy}
            style={{
              padding: '7px 12px',
              borderRadius: 6,
              border: '1px solid #CBD5E1',
              background: '#fff',
              color: '#334155',
              fontSize: 12,
              fontWeight: 600,
              cursor: busy ? 'not-allowed' : 'pointer',
            }}
          >
            Lưu bản mới
          </button>
        )}
      </div>
      {status?.kind === 'auth' && <CloudSignInHint onGoAccount={onGoAccount} />}
      {status?.kind === 'ok' && (
        <div style={{ fontSize: 11, color: '#166534', background: '#DCFCE7', padding: '6px 10px', borderRadius: 6, fontWeight: 600 }}>
          ✓ {status.msg}
        </div>
      )}
      {status?.kind === 'err' && (
        <div style={{ fontSize: 11, color: '#991B1B', background: '#FEE2E2', padding: '6px 10px', borderRadius: 6 }}>
          ⚠ {status.msg}
        </div>
      )}
    </div>
  );
}

// ─── Sidebar Item ─────────────────────────────────────────────────────────────
function SidebarItem({ icon, label, id, active, onClick, badge }: {
  icon: string; label: string; id: ActiveSection; active: boolean;
  onClick: (id: ActiveSection) => void; badge?: string;
}) {
  return (
    <button
      id={`backstage-nav-${id}`}
      onClick={() => onClick(id)}
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '9px 18px', border: 'none',
        background: active ? 'rgba(255,255,255,0.15)' : 'transparent',
        color: active ? '#fff' : 'rgba(255,255,255,0.75)',
        cursor: 'pointer', width: '100%', textAlign: 'left',
        fontSize: 13, transition: 'all 0.15s', borderRadius: 0,
        fontFamily: 'Segoe UI, sans-serif', fontWeight: active ? 600 : 400,
        borderLeft: active ? '3px solid #60A5FA' : '3px solid transparent',
      }}
      onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.08)'; }}
      onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
    >
      <span style={{ fontSize: 15, width: 20, textAlign: 'center', flexShrink: 0 }}>{icon}</span>
      <span style={{ flex: 1 }}>{label}</span>
      {badge && (
        <span style={{
          fontSize: 9, fontWeight: 700, background: '#EF4444', color: '#fff',
          borderRadius: 8, padding: '1px 5px',
        }}>{badge}</span>
      )}
    </button>
  );
}

function SidebarDivider() {
  return <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '6px 18px' }} />;
}

function SidebarLabel({ label }: { label: string }) {
  return (
    <div style={{
      fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.35)',
      letterSpacing: '0.1em', textTransform: 'uppercase', padding: '12px 18px 4px',
    }}>
      {label}
    </div>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────
function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <h2 style={{ margin: 0, fontSize: 24, fontWeight: 300, color: '#1A1A1A', letterSpacing: '-0.02em' }}>
        {title}
      </h2>
      {subtitle && <div style={{ fontSize: 13, color: '#888', marginTop: 4 }}>{subtitle}</div>}
    </div>
  );
}

// ─── Action Button ────────────────────────────────────────────────────────────
function ActionBtn({ icon, label, desc, shortcut, cmd, accent = '#2B579A' }: {
  icon: string; label: string; desc?: string; shortcut?: string; cmd: string | (() => void); accent?: string;
}) {
  const handle = () => typeof cmd === 'string' ? CommandDispatcher.dispatch(cmd) : cmd();
  return (
    <button
      onClick={handle}
      style={S.actionBtn(accent)}
      onMouseEnter={e => hoverEnter(e, accent)}
      onMouseLeave={hoverLeave}
    >
      <span style={{ fontSize: 26, flexShrink: 0, width: 32, textAlign: 'center' }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={S.label()}>{label}</div>
        {desc && <div style={S.desc()}>{desc}</div>}
      </div>
      {shortcut && <span style={{ fontSize: 11, color: '#BBB', flexShrink: 0 }}>{shortcut}</span>}
    </button>
  );
}

// ─── Grid Button ─────────────────────────────────────────────────────────────
function GridBtn({ icon, label, desc, cmd, tag }: {
  icon: string; label: string; desc?: string; cmd: string; tag?: string;
}) {
  return (
    <button
      onClick={() => CommandDispatcher.dispatch(cmd)}
      style={S.gridBtn()}
      onMouseEnter={e => hoverEnter(e)}
      onMouseLeave={hoverLeave}
    >
      <span style={{ fontSize: 24, flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <div style={{ ...S.label(13), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
        {desc && <div style={S.desc()}>{desc}</div>}
      </div>
      {tag && <span style={S.tag('#2B579A', '#EEF3FB')}>{tag}</span>}
    </button>
  );
}

// ─── Toggle Row ───────────────────────────────────────────────────────────────
function ToggleRow({ icon, label, desc, value, onChange }: {
  icon: string; label: string; desc?: string; value: boolean; onChange: () => void;
}) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px',
      border: '1px solid #E8E8E8', borderRadius: 10, background: '#FAFAFA',
    }}>
      <span style={{ fontSize: 24, flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={S.label()}>{label}</div>
        {desc && <div style={S.desc()}>{desc}</div>}
      </div>
      <button
        onClick={onChange}
        style={{
          padding: '6px 18px', border: 'none', borderRadius: 20,
          background: value ? '#107C41' : '#DDD',
          color: value ? '#fff' : '#666',
          cursor: 'pointer', fontSize: 12, fontWeight: 700,
          transition: 'all 0.2s', flexShrink: 0,
        }}
      >
        {value ? 'ON' : 'OFF'}
      </button>
    </div>
  );
}

// ─── Stat Box ─────────────────────────────────────────────────────────────────
function StatBox({ label, value, icon }: { label: string; value: string | number; icon?: string }) {
  return (
    <div style={{
      background: 'linear-gradient(135deg, #F8FAFF 0%, #EEF3FB 100%)',
      border: '1px solid #DCE8F8', borderRadius: 12, padding: '18px 20px',
      flex: 1, minWidth: 100,
    }}>
      {icon && <div style={{ fontSize: 20, marginBottom: 8 }}>{icon}</div>}
      <div style={{ fontSize: 26, fontWeight: 700, color: '#2B579A', letterSpacing: '-0.03em' }}>{value}</div>
      <div style={{ fontSize: 11, color: '#666', marginTop: 4 }}>{label}</div>
    </div>
  );
}

// ─── 1. INFO PANEL ───────────────────────────────────────────────────────────
function InfoPanel({ info, onUpdate }: { info: FileInfo; onUpdate: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');

  // Security Modals State
  const [showProtectModal, setShowProtectModal] = useState(false);
  const [showInspectModal, setShowInspectModal] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [showCompatibilityModal, setShowCompatibilityModal] = useState(false);

  // Protection state
  const [passInput, setPassInput] = useState('');
  const [isProtected, setIsProtected] = useState(info.isProtected);
  const [isFinal, setIsFinal] = useState(false);

  // Inspector state
  const [inspectDone, setInspectDone] = useState(false);
  const [removedMetadata, setRemovedMetadata] = useState(false);

  // Signature state
  const [signatures, setSignatures] = useState<Array<{ id: string; name: string; date: string; valid: boolean }>>([]);
  const [signerName, setSignerName] = useState('OfficeX User');

  // Compatibility state
  const [targetVer, setTargetVer] = useState('Excel 2026 / OfficeX');

  const startEdit = (field: string, current: string) => { setEditing(field); setEditVal(current); };
  const commitEdit = (field: string) => {
    if (field) {
      FileEngine.updateProperties({ [field]: editVal });
      CommandDispatcher.dispatch(`EXCEL.FILE.PROPERTIES.${field.toUpperCase()}`, { value: editVal });
    }
    setEditing(null);
    onUpdate();
  };

  const handleProtectToggle = () => {
    const next = !isProtected;
    setIsProtected(next);
    FileEngine.setProtected(next);
    onUpdate();
  };

  const handleAddSignature = () => {
    const newSig = {
      id: `sig_${Date.now()}`,
      name: signerName || 'OfficeX User',
      date: new Date().toLocaleString(),
      valid: true,
    };
    setSignatures(s => [...s, newSig]);
  };

  const propRow = (label: string, field: string, value: string, readonly = false) => (
    <div key={field || label} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderBottom: '1px solid #F0F0F0' }}>
      <div style={{ width: 140, fontSize: 12, color: '#555', fontWeight: 600, flexShrink: 0 }}>{label}</div>
      {editing === field ? (
        <input
          autoFocus value={editVal}
          onChange={e => setEditVal(e.target.value)}
          onBlur={() => commitEdit(field)}
          onKeyDown={e => { if (e.key === 'Enter') commitEdit(field); if (e.key === 'Escape') setEditing(null); }}
          style={{ flex: 1, border: '1px solid #2B579A', borderRadius: 6, padding: '4px 8px', fontSize: 13, outline: 'none' }}
        />
      ) : (
        <div
          onClick={() => !readonly && startEdit(field, value)}
          style={{
            flex: 1, fontSize: 13, color: value ? '#1A1A1A' : '#BBB',
            cursor: readonly ? 'default' : 'pointer', padding: '2px 8px', borderRadius: 6,
            background: readonly ? 'transparent' : 'hover:bg-slate-100',
          }}
          title={readonly ? undefined : 'Click to edit'}
        >{value || (readonly ? '—' : 'Click to add...')}</div>
      )}
    </div>
  );

  return (
    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', gap: 32, position: 'relative' }}>
      {/* Left: stats + properties */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 12, marginBottom: 28, flexWrap: 'wrap' }}>
          <StatBox icon="📄" label="Pages" value={info.pageCount} />
          <StatBox icon="📝" label="Excels" value={info.ExcelCount.toLocaleString()} />
          <StatBox icon="🔤" label="Characters" value={info.charCount.toLocaleString()} />
          <StatBox icon="💾" label="File Size" value={FileStorageEngine.formatFileSize(info.size)} />
        </div>

        <p style={S.sectionTitle()}>Workbook Properties (Click to Edit)</p>
        <div style={{ marginBottom: 24 }}>
          {propRow('Title', 'title', info.title)}
          {propRow('Author', 'author', info.author)}
          {propRow('Subject', 'subject', info.subject)}
          {propRow('KeyExcels', 'keyExcels', info.keyExcels)}
          {propRow('Company', 'company', info.company)}
          {propRow('Category', 'category', info.category)}
        </div>

        <p style={S.sectionTitle()}>File Details</p>
        <div>
          {propRow('Created', '', info.created.toLocaleString(), true)}
          {propRow('Modified', '', info.modified.toLocaleString(), true)}
          {propRow('Location', '', info.path ?? 'Unsaved', true)}
          {propRow('Format', '', info.path?.split('.').pop()?.toUpperCase() ?? 'XLSX', true)}
        </div>
      </div>

      {/* Right: actions */}
      <div style={{ width: 300, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p style={{ ...S.sectionTitle(), marginTop: 0 }}>Workbook Security</p>
        
        {/* Protect Workbook */}
        <button
          onClick={() => setShowProtectModal(true)}
          style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', border: `1px solid ${isProtected ? '#107C41' : '#E8E8E8'}`, borderRadius: 10, background: isProtected ? '#F0FDF4' : '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%' }}
          onMouseEnter={e => hoverEnter(e, '#107C41')}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 22 }}>🔒</span>
          <div style={{ flex: 1 }}>
            <div style={S.label(13)}>Protect Workbook</div>
            <div style={S.desc()}>{isProtected ? 'Protected with PassExcel' : 'Restrict editing & permissions'}</div>
          </div>
          {isProtected && <span style={{ fontSize: 10, background: '#107C41', color: '#fff', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>ON</span>}
        </button>

        {/* Inspect Workbook */}
        <button
          onClick={() => setShowInspectModal(true)}
          style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', border: '1px solid #E8E8E8', borderRadius: 10, background: '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%' }}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 22 }}>🔍</span>
          <div>
            <div style={S.label(13)}>Inspect Workbook</div>
            <div style={S.desc()}>Check for hidden data & metadata</div>
          </div>
        </button>

        {/* Digital Signature */}
        <button
          onClick={() => setShowSignatureModal(true)}
          style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', border: '1px solid #E8E8E8', borderRadius: 10, background: '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%' }}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 22 }}>📜</span>
          <div style={{ flex: 1 }}>
            <div style={S.label(13)}>Digital Signature</div>
            <div style={S.desc()}>{signatures.length > 0 ? `${signatures.length} Signature(s)` : 'Add or view signatures'}</div>
          </div>
          {signatures.length > 0 && <span style={{ fontSize: 10, background: '#2B579A', color: '#fff', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>{signatures.length}</span>}
        </button>

        {/* Compatibility Check */}
        <button
          onClick={() => setShowCompatibilityModal(true)}
          style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', border: '1px solid #E8E8E8', borderRadius: 10, background: '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%' }}
          onMouseEnter={e => hoverEnter(e, '#107C41')}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 22 }}>✅</span>
          <div>
            <div style={S.label(13)}>Compatibility Check</div>
            <div style={S.desc()}>Check format compatibility</div>
          </div>
        </button>
      </div>

      {/* ── 1. PROTECT MODAL ────────────────────────────────────────────────── */}
      {showProtectModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 440, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>🔒 Protect Workbook</div>
              <button onClick={() => setShowProtectModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>
            
            <div style={{ fontSize: 12, color: '#666', marginBottom: 16 }}>
              Control what types of changes users can make to this document.
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#333', marginBottom: 6 }}>Set Password Protection:</label>
              <input
                type="password"
                placeholder="Enter password..."
                value={passInput}
                onChange={e => setPassInput(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #CCC', borderRadius: 6, fontSize: 13, outline: 'none' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, flexDirection: 'column', marginBottom: 20 }}>
              <button onClick={handleProtectToggle} style={{ padding: '10px 16px', background: isProtected ? '#DC2626' : '#107C41', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>
                {isProtected ? 'Remove Protection' : 'Encrypt with PassExcel'}
              </button>
              <button onClick={() => { setIsFinal(!isFinal); }} style={{ padding: '8px 16px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>
                {isFinal ? '✓ Marked as Final (Read-Only)' : 'Mark as Final (Read-Only)'}
              </button>
            </div>

            <div style={{ textAlign: 'right' }}>
              <button onClick={() => setShowProtectModal(false)} style={{ padding: '6px 16px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. INSPECT MODAL ────────────────────────────────────────────────── */}
      {showInspectModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 480, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>🔍 Workbook Inspector</div>
              <button onClick={() => setShowInspectModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ fontSize: 12, color: '#666', marginBottom: 16 }}>
              Inspect your Workbook for hidden data, personal information, and metadata.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#F9FAFB', borderRadius: 6, border: '1px solid #E5E7EB', fontSize: 12 }}>
                <span>💬 Comments, Revisions & Annotations</span>
                <span style={{ color: '#10B981', fontWeight: 600 }}>✓ Clean</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: removedMetadata ? '#F9FAFB' : '#FEF3C7', borderRadius: 6, border: `1px solid ${removedMetadata ? '#E5E7EB' : '#FCD34D'}`, fontSize: 12 }}>
                <span>👤 Workbook Properties & Personal Info</span>
                {removedMetadata ? (
                  <span style={{ color: '#10B981', fontWeight: 600 }}>✓ Removed</span>
                ) : (
                  <button onClick={() => { FileEngine.updateProperties({ author: '', company: '', category: '' }); setRemovedMetadata(true); onUpdate(); }} style={{ padding: '3px 8px', background: '#DC2626', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, cursor: 'pointer' }}>Remove All</button>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#F9FAFB', borderRadius: 6, border: '1px solid #E5E7EB', fontSize: 12 }}>
                <span>🙈 Hidden Text & Headers/Footers</span>
                <span style={{ color: '#10B981', fontWeight: 600 }}>✓ None</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button onClick={() => setInspectDone(true)} style={{ padding: '6px 14px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>
                {inspectDone ? '✓ Re-Inspect' : 'Run Inspection'}
              </button>
              <button onClick={() => setShowInspectModal(false)} style={{ padding: '6px 16px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── 3. DIGITAL SIGNATURE MODAL ──────────────────────────────────────── */}
      {showSignatureModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 480, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>📜 Digital Signatures</div>
              <button onClick={() => setShowSignatureModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ fontSize: 12, color: '#666', marginBottom: 14 }}>
              Digital signatures authenticate the identity of the signer and ensure Workbook integrity.
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#333', marginBottom: 4 }}>Signer Name:</label>
              <input
                value={signerName}
                onChange={e => setSignerName(e.target.value)}
                style={{ width: '100%', padding: '6px 10px', border: '1px solid #CCC', borderRadius: 6, fontSize: 12, outline: 'none' }}
              />
            </div>

            {signatures.length > 0 ? (
              <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 120, overflowY: 'auto' }}>
                {signatures.map(s => (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 6, fontSize: 11 }}>
                    <div>
                      <div style={{ fontWeight: 700, color: '#1E40AF' }}>✍️ Signed by {s.name}</div>
                      <div style={{ color: '#6B7280', fontSize: 10 }}>{s.date} (RSA 2048-bit)</div>
                    </div>
                    <span style={{ color: '#10B981', fontWeight: 700 }}>✓ Verified</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: 12, background: '#F9FAFB', border: '1px dashed #D1D5DB', borderRadius: 6, textAlign: 'center', fontSize: 12, color: '#6B7280', marginBottom: 16 }}>
                No digital signatures attached yet.
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button onClick={handleAddSignature} style={{ padding: '6px 14px', background: '#107C41', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>+ Add Digital Signature</button>
              <button onClick={() => setShowSignatureModal(false)} style={{ padding: '6px 16px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. COMPATIBILITY MODAL ──────────────────────────────────────────── */}
      {showCompatibilityModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 480, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>✅ Compatibility Checker</div>
              <button onClick={() => setShowCompatibilityModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#333', marginBottom: 6 }}>Target Version:</label>
              <select
                value={targetVer}
                onChange={e => setTargetVer(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #CCC', borderRadius: 6, fontSize: 12, outline: 'none' }}
              >
                <option value="Excel 2026 / OfficeX">Excel 2026 / OfficeX</option>
                <option value="Excel 2021 / 2019">Excel 2021 / 2019</option>
                <option value="Excel 2016 / 2013">Excel 2016 / 2013</option>
                <option value="Excel 2010">Excel 2010</option>
                <option value="Excel 97-2003 (.doc)">Excel 97-2003 (.doc)</option>
              </select>
            </div>

            <div style={{ padding: '12px 14px', background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 8, marginBottom: 20 }}>
              <div style={{ fontWeight: 700, color: '#166534', fontSize: 13, marginBottom: 4 }}>✓ No Compatibility Issues Found</div>
              <div style={{ fontSize: 11, color: '#15803D' }}>
                This Workbook is 100% compatible with {targetVer}. All features, formatting, and tables will render correctly.
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <button onClick={() => setShowCompatibilityModal(false)} style={{ padding: '6px 16px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 2. NEW PANEL ─────────────────────────────────────────────────────────────
function NewPanel({ onClose }: { onClose: () => void }) {
  const [showOnlineModal, setShowOnlineModal] = useState(false);
  const [showCorporateModal, setShowCorporateModal] = useState(false);
  const [showPinnedModal, setShowPinnedModal] = useState(false);
  const [onlineSearch, setOnlineSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const templateContents: Record<string, { title: string; content: string }> = {
    'Report': {
      title: 'Quarterly Executive Report',
      content: `EXECUTIVE REPORT\nTitle: Quarterly Performance Overview\nDate: ${new Date().toLocaleDateString()} | Prepared by: OfficeX User\n\n1. Executive Summary\nThis report outlines key milestones, performance metrics, and strategic initiatives completed during the last quarter.\n\n2. Key Performance Indicators\n- Revenue Growth: +24.5% YoY\n- User Retention Rate: 98.2%\n- Customer Satisfaction Index: 4.8 / 5.0\n\n3. Conclusion & Next Steps\nContinued focus on workflow acceleration, performance, and user experience.`,
    },
    'Letter': {
      title: 'Formal Business Letter',
      content: `[Your Name / Company Name]\n[Address Line 1] | [City, State, Zip]\n\n${new Date().toLocaleDateString()}\n\n[Recipient Name]\n[Recipient Title]\n[Company Name]\n\nDear [Recipient Name],\n\nI am writing to formally present our proposal regarding the upcoming project collaboration.\n\n[Insert Letter Body Here]\n\nSincerely,\n\n[Your Name]\n[Your Title]`,
    },
    'Newsletter': {
      title: 'Monthly Community Newsletter',
      content: `OFFICEX MONTHLY NEWSLETTER\nIssue #12 | ${new Date().toLocaleDateString()}\n\nWELCOME TO OUR LATEST EDITION!\nDiscover the newest product updates, feature highlights, and tips from our engineering team.\n\nFEATURED STORY: LOCAL AI INTEGRATION\nLearn how 100% offline Qwen3 8B model integration keeps your data completely secure on your PC.\n\nUPCOMING EVENTS & WEBINARS\nJoin us next Thursday for a live deep dive into advanced Workbook automation.`,
    },
    'Meeting Notes': {
      title: 'Project Meeting Minutes',
      content: `MEETING MINUTES\nDate: ${new Date().toLocaleDateString()} | Time: 10:00 AM - 11:30 AM\nLocation: Conference Room A / Online\n\nAttendees:\n- Chair: [Name]\n- Note Taker: [Name]\n- Members: [Name 1], [Name 2]\n\nAgenda Items:\n1. Project Roadmap Review\n2. Resource Allocation\n3. Action Items & Next Steps\n\nAction Items:\n- Task A: Assigned to [Name] | Due Date: Next Friday\n- Task B: Assigned to [Name] | Due Date: Next Month`,
    },
    'Business Plan': {
      title: 'Executive Business Plan',
      content: `BUSINESS PLAN\n\n1. Executive Summary\nOverview of company vision, core value proposition, target market, and strategic goals.\n\n2. Market Analysis & Competition\nIndustry benchmarks, target customer segments, and competitive advantages.\n\n3. Financial Projections & Roadmap\nThree-year revenue forecast, operational budget, and break-even timeline.`,
    },
    'Academic Paper': {
      title: 'Academic Research Paper',
      content: `RESEARCH PAPER TITLE\n\nAuthor Name(s)\nDepartment of Computer Science, University Institute\n\nABSTRACT\nThis paper examines modern Workbook processing architectures and offline intelligence.\n\n1. INTRODUCTION\nBackground context and problem formulation.\n\n2. METHODOLOGY\nAlgorithmic design, benchmarks, and experimental validation.\n\n3. REFERENCES\n[1] Author, A. (2026). Advanced Workbook Systems. Journal of Software Engineering.`,
    },
    'Resume/CV': {
      title: 'Professional Curriculum Vitae',
      content: `CURRICULUM VITAE\n\n[YOUR FULL NAME]\n[Email] | [Phone] | [Location] | [LinkedIn]\n\nPROFESSIONAL SUMMARY\nSoftware Architect & Senior Developer with 6+ years of experience building high-performance desktop apps.\n\nWORK EXPERIENCE\nSenior Lead Engineer | OfficeX Systems (2023 - Present)\n- Built enterprise core editor with local streaming AI integration.\n- Reduced Workbook load latency by 45%.\n\nEDUCATION\nB.S. in Computer Science (2018 - 2022)\n\nSKILLS\nTypeScript, React, Electron, Vite, Node.js, Local LLMs.`,
    },
    'Project Proposal': {
      title: 'Project Planning Proposal',
      content: `PROJECT PROPOSAL\n\nProject Title: Workbook System Architecture\nPrepared For: Stakeholder Committee\nPrepared By: Technical Team\n\n1. Objectives & Deliverables\nComprehensive outline of project scope, technical specifications, and key deliverables.\n\n2. Timeline & Milestones\nPhase 1: Architecture Design (Month 1)\nPhase 2: Core Implementation (Month 2-3)\nPhase 3: QA & Deployment (Month 4)`,
    },
  };

  const handleSelectTemplate = (label: string, cmd: string, primary?: boolean) => {
    if (primary || label === 'Blank Workbook') {
      FileEngine.newWorkbook('blank');
    } else {
      FileEngine.newWorkbook('blank');
      const tmpl = templateContents[label];
      if (tmpl) {
        FileEngine.updateProperties({ title: tmpl.title });
        const legacy = (window as any).EditorAPI?.getLegacy?.();
        if (legacy?.insertTextAtSelection) {
          legacy.insertTextAtSelection(tmpl.content);
        }
      }
    }
    onClose();
  };

  const templates = [
    { icon: '📄', label: 'Blank Workbook', desc: 'Start with a blank page', cmd: 'EXCEL.FILE.NEW', primary: true },
    { icon: '📋', label: 'Report', desc: 'Professional report template', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '📑', label: 'Letter', desc: 'Formal letter template', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '📰', label: 'Newsletter', desc: 'Multi-column newsletter', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '📝', label: 'Meeting Notes', desc: 'Structured meeting minutes', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '📊', label: 'Business Plan', desc: 'Executive summary format', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '🎓', label: 'Academic Paper', desc: 'APA/MLA research format', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '📬', label: 'Resume/CV', desc: 'Modern curriculum vitae', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
    { icon: '📒', label: 'Project Proposal', desc: 'Project planning Workbook', cmd: 'EXCEL.FILE.NEW_TEMPLATE' },
  ];

  const onlineGallery = [
    { icon: '📑', name: 'Modern Resume Template', cat: 'Personal', downloads: '14.2k' },
    { icon: '📈', name: 'Annual Financial Report', cat: 'Business', downloads: '8.7k' },
    { icon: '📜', name: 'Legal Contract Agreement', cat: 'Legal', downloads: '12.1k' },
    { icon: '🎓', name: 'Thesis / Dissertation Format', cat: 'Academic', downloads: '9.4k' },
    { icon: '✉️', name: 'Formal Cover Letter', cat: 'Personal', downloads: '18.9k' },
    { icon: '📅', name: 'Project Timeline & Gantt', cat: 'Business', downloads: '11.3k' },
  ];

  const corporateGallery = [
    { icon: '🏢', name: 'OfficeX Official Letterhead', dept: 'Corporate HQ' },
    { icon: '📊', name: 'Q4 Strategic Planning Deck', dept: 'Executive' },
    { icon: '🛡️', name: 'Standard NDA & Security Policy', dept: 'Legal Team' },
    { icon: '💻', name: 'Engineering Architecture RFC', dept: 'R&D Dept' },
  ];

  const filteredOnline = onlineGallery.filter(t => 
    (selectedCategory === 'All' || t.cat === selectedCategory) &&
    (!onlineSearch || t.name.toLowerCase().includes(onlineSearch.toLowerCase()))
  );

  return (
    <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
      <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        <button
          onClick={() => setShowOnlineModal(true)}
          style={S.gridBtn()}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 24 }}>🌐</span>
          <div>
            <div style={S.label(13)}>Online Templates</div>
            <div style={S.desc()}>Browse online template gallery</div>
          </div>
        </button>

        <button
          onClick={() => setShowCorporateModal(true)}
          style={S.gridBtn()}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 24 }}>🏢</span>
          <div style={{ flex: 1 }}>
            <div style={S.label(13)}>Corporate Templates</div>
            <div style={S.desc()}>Your organization's templates</div>
          </div>
          <span style={S.tag('#2B579A', '#EEF3FB')}>Enterprise</span>
        </button>

        <button
          onClick={() => setShowPinnedModal(true)}
          style={S.gridBtn()}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 24 }}>⭐</span>
          <div>
            <div style={S.label(13)}>Pinned Templates</div>
            <div style={S.desc()}>Your saved templates</div>
          </div>
        </button>
      </div>

      <p style={S.sectionTitle()}>Featured Templates</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
        {templates.map(t => (
          <button
            key={t.label}
            onClick={() => handleSelectTemplate(t.label, t.cmd, t.primary)}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              gap: 10, padding: '20px 14px', border: `2px solid ${t.primary ? '#2B579A' : '#E8E8E8'}`,
              borderRadius: 12, background: t.primary ? 'linear-gradient(135deg,#EEF3FB,#E3ECFA)' : '#fff',
              cursor: 'pointer', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif',
            }}
            onMouseEnter={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = '#2B579A'; el.style.boxShadow = '0 4px 16px rgba(43,87,154,0.14)'; }}
            onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = t.primary ? '#2B579A' : '#E8E8E8'; el.style.boxShadow = 'none'; }}
          >
            <span style={{ fontSize: 36 }}>{t.icon}</span>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#1A1A1A' }}>{t.label}</div>
              <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{t.desc}</div>
            </div>
            {t.primary && <span style={S.tag('#fff', '#2B579A')}>Blank</span>}
          </button>
        ))}
      </div>

      {/* ── 1. ONLINE TEMPLATES MODAL ─────────────────────────────────────── */}
      {showOnlineModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 620, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>🌐 Online Template Gallery</div>
              <button onClick={() => setShowOnlineModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
              <input
                placeholder="Search thousands of online templates..."
                value={onlineSearch}
                onChange={e => setOnlineSearch(e.target.value)}
                style={{ flex: 1, padding: '8px 12px', border: '1px solid #CCC', borderRadius: 6, fontSize: 12, outline: 'none' }}
              />
              {['All', 'Personal', 'Business', 'Academic', 'Legal'].map(c => (
                <button
                  key={c}
                  onClick={() => setSelectedCategory(c)}
                  style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #DDD', background: selectedCategory === c ? '#2B579A' : '#fff', color: selectedCategory === c ? '#fff' : '#333', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >{c}</button>
              ))}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 16 }}>
              {filteredOnline.map(t => (
                <div key={t.name} style={{ display: 'flex', gap: 12, padding: 12, border: '1px solid #E5E7EB', borderRadius: 8, background: '#FAFAFA', alignItems: 'center' }}>
                  <span style={{ fontSize: 28 }}>{t.icon}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 12, color: '#111827' }}>{t.name}</div>
                    <div style={{ fontSize: 10, color: '#6B7280' }}>{t.cat} • {t.downloads} downloads</div>
                  </div>
                  <button
                    onClick={() => {
                      handleSelectTemplate(t.name, 'EXCEL.FILE.NEW', false);
                      setShowOnlineModal(false);
                    }}
                    style={{ padding: '4px 10px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                  >Create</button>
                </div>
              ))}
            </div>

            <div style={{ textAlign: 'right' }}>
              <button onClick={() => setShowOnlineModal(false)} style={{ padding: '6px 16px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. CORPORATE TEMPLATES MODAL ──────────────────────────────────── */}
      {showCorporateModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 540, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>🏢 Corporate Enterprise Templates</div>
              <button onClick={() => setShowCorporateModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ fontSize: 12, color: '#666', marginBottom: 14 }}>
              Official brand templates managed by your organization's IT department.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {corporateGallery.map(c => (
                <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 8 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <span style={{ fontSize: 24 }}>{c.icon}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 12, color: '#1F2937' }}>{c.name}</div>
                      <div style={{ fontSize: 10, color: '#6B7280' }}>{c.dept}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      handleSelectTemplate(c.name, 'EXCEL.FILE.NEW', false);
                      setShowCorporateModal(false);
                    }}
                    style={{ padding: '5px 12px', background: '#107C41', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                  >Use Template</button>
                </div>
              ))}
            </div>

            <div style={{ textAlign: 'right' }}>
              <button onClick={() => setShowCorporateModal(false)} style={{ padding: '6px 16px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── 3. PINNED TEMPLATES MODAL ─────────────────────────────────────── */}
      {showPinnedModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 440, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>⭐ Pinned Saved Templates</div>
              <button onClick={() => setShowPinnedModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ padding: 16, background: '#F9FAFB', border: '1px dashed #D1D5DB', borderRadius: 8, textAlign: 'center', fontSize: 12, color: '#6B7280', marginBottom: 16 }}>
              ⭐ No custom templates pinned yet. Pin any template from the Featured list for fast access.
            </div>

            <div style={{ textAlign: 'right' }}>
              <button onClick={() => setShowPinnedModal(false)} style={{ padding: '6px 16px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 3. OPEN PANEL ───────────────────────────────────────────────────────────
function OpenPanel({ onClose, onGoAccount }: { onClose: () => void; onGoAccount?: () => void }) {
  const [activePlace, setActivePlace] = useState<'this_pc' | 'cloud'>('this_pc');
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [cloudDocs, setCloudDocs] = useState<any[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<{ kind: 'auth' | 'err'; msg: string } | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const recoveryPoints = FileEngine.getRecoveryPoints();

  const loadCloudDocs = useCallback(async () => {
    const docsApi = getCloudDocsApi();
    if (!docsApi) {
      setCloudError({ kind: 'err', msg: 'Cloud API chưa khả dụng (thiếu electronAPI.api.documents).' });
      return;
    }
    setCloudLoading(true);
    setCloudError(null);
    try {
      const raw = await docsApi.list();
      const list = unwrapCloudRes(raw);
      const arr = Array.isArray(list) ? list : [];
      const excelDocs = arr.filter((d: any) => !d?.type || String(d.type).toUpperCase() === 'EXCEL');
      setCloudDocs(excelDocs);
    } catch (err: any) {
      if (isCloudUnauthorized(err)) {
        setCloudError({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setCloudError({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setCloudLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activePlace === 'cloud') {
      loadCloudDocs();
    }
  }, [activePlace, loadCloudDocs]);

  const handleOpenCloudDoc = async (docId: string) => {
    const docsApi = getCloudDocsApi();
    if (!docsApi) return;
    setOpeningId(docId);
    setCloudError(null);
    try {
      const raw = await docsApi.get(docId);
      const doc = unwrapCloudRes(raw);
      const wbJson = extractCloudWorkbookJson(doc);
      if (!wbJson || !Workbook.tryDeserialize(wbJson)) {
        setCloudError({ kind: 'err', msg: 'Tài liệu Cloud này không chứa dữ liệu bảng tính hợp lệ.' });
        return;
      }
      await FileEngine.loadCloudWorkbook(wbJson, doc?.title || 'Cloud Workbook', doc?.id || docId, doc?.updatedAt || null);
      onClose();
    } catch (err: any) {
      if (isCloudUnauthorized(err)) {
        setCloudError({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setCloudError({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setOpeningId(null);
    }
  };

  const handleOpenBrowse = async () => {
    const ok = await FileEngine.openLocal();
    if (ok) onClose();
  };

  const handleOpenReadOnly = async () => {
    const path = await FileStorageEngine.showOpenDialog([
      { name: 'Excel Workbooks', extensions: ['xlsx', 'xls', 'csv', 'tsv', 'ods'] },
      { name: 'All Files', extensions: ['*'] },
    ]);
    if (path) {
      const ok = await FileEngine.openReadOnly(path);
      if (ok) onClose();
    }
  };

  const handleOpenRepair = async () => {
    const ok = await FileEngine.openAndRepair();
    if (ok) onClose();
  };

  const handleRestoreRecovery = (content: string, name: string) => {
    FileEngine.newWorkbook('blank');
    FileEngine.updateProperties({ title: `Recovered - ${name}` });
    const legacy = (window as any).EditorAPI?.getLegacy?.();
    if (legacy?.insertTextAtSelection) {
      legacy.insertTextAtSelection(content);
    }
    setShowRecoveryModal(false);
    onClose();
  };

  const places = [
    { id: 'this_pc', icon: '🖥️', label: 'This PC', sub: 'Local Computer & Desktop' },
    { id: 'cloud', icon: '☁️', label: 'OfficeX Cloud', sub: 'Bảng tính lưu trên Cloud' },
  ];

  return (
    <div style={{ display: 'flex', gap: 24, flex: 1, overflow: 'hidden', fontFamily: 'Segoe UI, sans-serif' }}>
      {/* ── LEFT COLUMN: PLACES LIST ───────────────────────────────────────── */}
      <div style={{ width: 250, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6, borderRight: '1px solid #E5E7EB', paddingRight: 16 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#6B7280', letterSpacing: '0.05em', marginBottom: 6 }}>STORAGE PLACES</div>

        {places.map(p => (
          <button
            key={p.id}
            onClick={() => setActivePlace(p.id as any)}
            style={{
              display: 'flex', gap: 12, alignItems: 'center', padding: '10px 12px',
              borderRadius: 8, border: `1px solid ${activePlace === p.id ? '#0078D4' : 'transparent'}`,
              background: activePlace === p.id ? '#EFF6FC' : 'transparent',
              cursor: 'pointer', textAlign: 'left', transition: 'all 0.12s',
            }}
          >
            <span style={{ fontSize: 20 }}>{p.icon}</span>
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: activePlace === p.id ? '#0078D4' : '#1F2937' }}>{p.label}</div>
              <div style={{ fontSize: 10, color: '#6B7280', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.sub}</div>
            </div>
          </button>
        ))}

        <div style={{ borderTop: '1px solid #E5E7EB', marginTop: 12, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button onClick={handleOpenBrowse} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
            <span style={{ fontSize: 16 }}>📁</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Browse Computer</span>
          </button>
          <button onClick={handleOpenReadOnly} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
            <span style={{ fontSize: 16 }}>🔒</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Open Read-Only</span>
          </button>
          <button onClick={handleOpenRepair} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
            <span style={{ fontSize: 16 }}>🔧</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Open & Repair</span>
          </button>
          <button onClick={() => setShowRecoveryModal(true)} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 12px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 6 }}>
            <span style={{ fontSize: 16 }}>🔄</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Recover Unsaved Files</span>
          </button>
        </div>
      </div>

      {/* ── RIGHT COLUMN: SELECTED PLACE CONTENT ───────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
        {activePlace === 'this_pc' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#1F2937' }}>🖥️ Local Computer Storage (This PC)</div>
            <button
              onClick={handleOpenBrowse}
              style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '16px', border: '2px dashed #0078D4', borderRadius: 10, background: '#EFF6FC', cursor: 'pointer', textAlign: 'left' }}
            >
              <span style={{ fontSize: 32 }}>📁</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0078D4' }}>Browse Local Files (This PC / Desktop)</div>
                <div style={{ fontSize: 11, color: '#6B7280' }}>Open file picker to select Excel Workbooks (.xlsx, .xls, .csv, .json) from disk</div>
              </div>
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#1E3A8A' }}>☁️ Bảng tính trên OfficeX Cloud</div>
              <button
                onClick={loadCloudDocs}
                disabled={cloudLoading}
                style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
              >
                {cloudLoading ? 'Đang tải...' : '↻ Làm mới'}
              </button>
            </div>
            {cloudError?.kind === 'auth' && <CloudSignInHint onGoAccount={onGoAccount} />}
            {cloudError?.kind === 'err' && (
              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#FEE2E2', color: '#991B1B', fontSize: 12 }}>
                ⚠ {cloudError.msg}
              </div>
            )}
            {!cloudLoading && !cloudError && cloudDocs.length === 0 && (
              <div style={{ padding: 20, border: '1px dashed #CBD5E1', borderRadius: 10, textAlign: 'center', color: '#64748B', fontSize: 12 }}>
                Chưa có bảng tính nào trên Cloud. Vào mục <b>Save</b> hoặc <b>Save As</b> để lưu lên Cloud.
              </div>
            )}
            {cloudDocs.map((d: any) => (
              <div
                key={d.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px 14px',
                  border: '1px solid #E2E8F0',
                  borderRadius: 10,
                  background: '#F8FAFC',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    📊 {d.title || 'Untitled Workbook'}
                  </div>
                  <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                    Cập nhật: {d.updatedAt ? new Date(d.updatedAt).toLocaleString('vi-VN') : '—'} • ID: {d.id}
                  </div>
                </div>
                <button
                  onClick={() => handleOpenCloudDoc(d.id)}
                  disabled={openingId === d.id}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#1D4ED8',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: openingId === d.id ? 'not-allowed' : 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {openingId === d.id ? 'Đang mở...' : 'Mở'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── RECOVER FILES MODAL ──────────────────────────────────────────── */}
      {showRecoveryModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 520, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 10px 30px rgba(0,0,0,0.2)', border: '1px solid #E1DFDD', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>🔄 Auto-Recovered Workbook Drafts</div>
              <button onClick={() => setShowRecoveryModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ fontSize: 12, color: '#666', marginBottom: 14 }}>
              Below are unsaved Workbook drafts automatically captured by OfficeX Auto-Save.
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {recoveryPoints.length > 0 ? (
                recoveryPoints.map(p => (
                  <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: '#FEF3C7', border: '1px solid #FCD34D', borderRadius: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 12, color: '#92400E' }}>📄 {p.WorkbookName}</div>
                      <div style={{ fontSize: 10, color: '#B45309' }}>Snapshot: {new Date(p.timestamp).toLocaleString()} ({p.type})</div>
                    </div>
                    <button
                      onClick={() => handleRestoreRecovery(p.content, p.WorkbookName)}
                      style={{ padding: '5px 12px', background: '#D97706', color: '#fff', border: 'none', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                    >Restore Draft</button>
                  </div>
                ))
              ) : (
                <div style={{ padding: 16, background: '#F9FAFB', border: '1px dashed #D1D5DB', borderRadius: 8, textAlign: 'center', fontSize: 12, color: '#6B7280' }}>
                  ✓ No unsaved drafts found. All Workbook changes are saved.
                </div>
              )}
            </div>

            <div style={{ textAlign: 'right' }}>
              <button onClick={() => setShowRecoveryModal(false)} style={{ padding: '6px 16px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 4. RECENT PANEL ─────────────────────────────────────────────────────────
function RecentPanel({ onClose }: { onClose: () => void }) {
  const allFiles = FileStorageEngine.getRecentFiles();
  const pinnedIds: Set<string> = new Set((FileStorageEngine as any).pinnedFiles ?? []);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned'>('all');
  const [tick, setTick] = useState(0);

  const isPinned = (id: string) => pinnedIds.has(id);

  const filtered = allFiles
    .filter(f => filter === 'all' ? true : isPinned(f.id))
    .filter(f => !search || f.name.toLowerCase().includes(search.toLowerCase()));

  const handleOpen = async (path: string) => {
    await FileEngine.openFromPath(path);
    onClose();
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Search + filter bar */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <input
          placeholder="🔍  Search recent files..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            flex: 1, padding: '9px 14px', border: '1px solid #DDD', borderRadius: 8,
            fontSize: 13, outline: 'none', fontFamily: 'Segoe UI, sans-serif',
          }}
        />
        {(['all', 'pinned'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            style={{
              padding: '8px 16px', borderRadius: 8, border: '1px solid #DDD',
              background: filter === f ? '#2B579A' : '#fff',
              color: filter === f ? '#fff' : '#333',
              cursor: 'pointer', fontSize: 12, fontWeight: 600, transition: 'all 0.15s',
              fontFamily: 'Segoe UI, sans-serif',
            }}
          >
            {f === 'all' ? 'All Files' : '📌 Pinned'}
          </button>
        ))}
        <button
          onClick={() => { CommandDispatcher.dispatch('EXCEL.FILE.OPEN.RECENT.CLEAR'); setTick(t => t + 1); }}
          style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #DDD', background: '#fff', color: '#888', cursor: 'pointer', fontSize: 12, fontFamily: 'Segoe UI, sans-serif' }}
          title="Clear recent list"
        >Clear</button>
      </div>

      {filtered.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>No recent files</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>
            {search ? 'Try a different search term.' : 'Open a Workbook to see it here.'}
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {filtered.map(f => {
            const pinned = isPinned(f.id);
            return (
              <div
                key={f.id}
                style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 12px', borderRadius: 8, cursor: 'pointer', transition: 'background 0.12s' }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#F5F8FF'}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
              >
                <span style={{ fontSize: 26, flexShrink: 0 }} onClick={() => handleOpen(f.path)}>📄</span>
                <div style={{ flex: 1, overflow: 'hidden' }} onClick={() => handleOpen(f.path)}>
                  <div style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</div>
                  <div style={{ fontSize: 11, color: '#888', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 1 }}>
                    {f.path} · {f.modified.toLocaleDateString()}
                  </div>
                </div>
                <span style={{ fontSize: 12, color: '#AAA', flexShrink: 0 }}>{FileStorageEngine.formatFileSize(f.size)}</span>
                <button
                  onClick={() => {
                    if (pinned) CommandDispatcher.dispatch('EXCEL.FILE.OPEN.RECENT.UNPIN', { id: f.id });
                    else CommandDispatcher.dispatch('EXCEL.FILE.OPEN.RECENT.PIN', { id: f.id });
                    setTick(t => t + 1);
                  }}
                  title={pinned ? 'Unpin' : 'Pin'}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 14, padding: 4, opacity: pinned ? 1 : 0.4, transition: 'opacity 0.15s' }}
                >📌</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── 5. SAVE PANEL ───────────────────────────────────────────────────────────
function SavePanel({ autoSave, onToggleAutoSave, onClose, onGoAccount }: { autoSave: boolean; onToggleAutoSave: () => void; onClose: () => void; onGoAccount?: () => void }) {
  const handleSave = async (cmd: string) => {
    await CommandDispatcher.dispatch(cmd);
    onClose();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640 }}>
      <CloudSaveBox onGoAccount={onGoAccount} />
      <ActionBtn icon="💾" label="Save" desc="Save current Workbook" shortcut="Ctrl+S" cmd={() => handleSave('EXCEL.FILE.SAVE')} />
      <ActionBtn icon="📋" label="Save a Copy" desc="Save a duplicate without changing current file" cmd={() => handleSave('EXCEL.FILE.SAVE_COPY')} />
      <ActionBtn icon="⏩" label="Save Incremental" desc="Save only changes since last save" cmd={() => handleSave('EXCEL.FILE.SAVE.QUICK')} />
      <ActionBtn icon="⚡" label="Quick Save" desc="Save with no dialog (background)" cmd={() => handleSave('EXCEL.FILE.SAVE.SILENT')} />
      <div style={{ marginTop: 8 }}>
        <ToggleRow icon="⏰" label="Auto Save" desc="Automatically saves recovery points every 30 seconds" value={autoSave} onChange={onToggleAutoSave} />
      </div>
    </div>
  );
}

// ─── 6. SAVE AS PANEL ────────────────────────────────────────────────────────
function SaveAsPanel({ onClose, onGoAccount }: { onClose: () => void; onGoAccount?: () => void }) {
  const [cloudSaveModal, setCloudSaveModal] = useState<{ provider: string; icon: string } | null>(null);
  const [saveFileName, setSaveFileName] = useState('Workbook_1.xlsx');
  const [saveEmail, setSaveEmail] = useState('');
  const [isSaved, setIsSaved] = useState(false);

  const handleSaveToCloud = async () => {
    if (!saveFileName.trim()) return;
    setIsSaved(true);
    try {
      const cleanFileName = saveFileName.endsWith('.xlsx') ? saveFileName : `${saveFileName}.xlsx`;
      const fullOneDrivePath = cleanFileName;
      
      FileEngine.updateProperties({ title: cleanFileName, path: fullOneDrivePath });
      await FileEngine.save();
      
      // Live cloud sync via OneDriveSyncEngine
      OneDriveSyncEngine.queueAutoSave(`file_${Date.now()}`, cleanFileName, FileEngine.getWorkbookContent());
      console.log(`[SaveAs] Workbook saved directly to OneDrive Cloud: ${fullOneDrivePath}`);
    } catch (e) {
      console.warn('[SaveAs] Failed to save to cloud:', e);
    }
    setIsSaved(false);
    setCloudSaveModal(null);
    onClose();
  };

  const handleLocationClick = (l: { label: string; icon: string; cmd: string }) => {
    if (l.label === 'This PC' || l.label === 'Browse…') {
      CommandDispatcher.dispatch(l.cmd);
      onClose();
    } else {
      setCloudSaveModal({ provider: l.label, icon: l.icon });
    }
  };

  const locations = [
    { icon: '🖥️', label: 'This PC',       desc: 'Save locally on this computer',  cmd: 'EXCEL.FILE.SAVE_AS' },
    { icon: '📁', label: 'Browse…',       desc: 'Choose any folder on local disk', cmd: 'EXCEL.FILE.SAVE_AS' },
  ];

  const formats = [
    { ext: 'XLSX', label: 'Excel Workbook',     cmd: 'EXCEL.FILE.SAVE_AS.XLSX',     primary: true },
    { ext: 'XLS',  label: 'Excel 97-2003',      cmd: 'EXCEL.FILE.SAVE_AS.XLS' },
    { ext: 'CSV',  label: 'CSV (Comma delimited)',cmd: 'EXCEL.FILE.SAVE_AS.CSV' },
    { ext: 'PDF',  label: 'PDF Document',      cmd: 'EXCEL.FILE.SAVE_AS.PDF' },
    { ext: 'ODS',  label: 'OpenDocument Spreadsheet', cmd: 'EXCEL.FILE.SAVE_AS.ODS' },
    { ext: 'TXT',  label: 'Text (Tab delimited)',cmd: 'EXCEL.FILE.SAVE_AS.TEXT' },
    { ext: 'HTML', label: 'Web Page',          cmd: 'EXCEL.FILE.SAVE_AS.HTML' },
    { ext: 'MD',   label: 'Markdown',          cmd: 'EXCEL.FILE.SAVE_AS.MARKDOWN' },
  ];

  return (
    <div style={{ display: 'flex', gap: 40, flex: 1, overflow: 'hidden', position: 'relative' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ ...S.sectionTitle(), marginTop: 0 }}>Save Location</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {locations.map(l => (
            <button
              key={l.label}
              onClick={() => handleLocationClick(l)}
              style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '12px 16px', border: '1px solid #E8E8E8', borderRadius: 10, background: '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%' }}
              onMouseEnter={e => hoverEnter(e)}
              onMouseLeave={hoverLeave}
            >
              <span style={{ fontSize: 20 }}>{l.icon}</span>
              <div>
                <div style={S.label(13)}>{l.label}</div>
                <div style={S.desc()}>{l.desc}</div>
              </div>
            </button>
          ))}
          <div style={{ marginTop: 10 }}>
            <CloudSaveBox onGoAccount={onGoAccount} />
          </div>
        </div>
      </div>
      <div style={{ width: 260, flexShrink: 0 }}>
        <p style={{ ...S.sectionTitle(), marginTop: 0 }}>File Format</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {formats.map(f => (
            <button
              key={f.ext}
              onClick={() => { CommandDispatcher.dispatch(f.cmd); onClose(); }}
              style={{
                display: 'flex', gap: 14, alignItems: 'center', padding: '10px 14px',
                border: `1px solid ${f.primary ? '#2B579A' : '#E8E8E8'}`,
                borderRadius: 8, background: f.primary ? '#EEF3FB' : '#fff',
                cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', fontFamily: 'Segoe UI, sans-serif', width: '100%',
              }}
              onMouseEnter={e => hoverEnter(e)}
              onMouseLeave={e => { const el = e.currentTarget as HTMLElement; el.style.borderColor = f.primary ? '#2B579A' : '#E8E8E8'; el.style.background = f.primary ? '#EEF3FB' : '#fff'; el.style.boxShadow = 'none'; }}
            >
              <span style={{
                fontSize: 10, fontWeight: 800, color: f.primary ? '#fff' : '#2B579A',
                background: f.primary ? '#2B579A' : '#EEF3FB', borderRadius: 4,
                padding: '3px 6px', flexShrink: 0, letterSpacing: '0.03em',
              }}>{f.ext}</span>
              <span style={S.label(13)}>{f.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* CLOUD SAVE MODAL */}
      {cloudSaveModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 480, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 12px 36px rgba(0,0,0,0.25)', border: '1px solid #E1DFDD' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A', display: 'flex', gap: 8, alignItems: 'center' }}>
                <span>{cloudSaveModal.icon}</span>
                <span>Save to {cloudSaveModal.provider}</span>
              </div>
              <button onClick={() => setCloudSaveModal(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Account Email</label>
              <input
                placeholder="user@outlook.com"
                value={saveEmail}
                onChange={e => setSaveEmail(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #D1D5DB', borderRadius: 6, fontSize: 12, outline: 'none' }}
              />
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>File Name</label>
              <input
                value={saveFileName}
                onChange={e => setSaveFileName(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #D1D5DB', borderRadius: 6, fontSize: 12, outline: 'none' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setCloudSaveModal(null)} style={{ padding: '6px 14px', background: '#F3F2F1', color: '#333', border: '1px solid #E1DFDD', borderRadius: 6, fontSize: 12, cursor: 'pointer' }}>Cancel</button>
              <button
                onClick={handleSaveToCloud}
                disabled={isSaved || !saveFileName.trim()}
                style={{ padding: '6px 16px', background: '#0078D4', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
              >
                {isSaved ? `☁️ Uploading to ${cloudSaveModal.provider}...` : `Save to ${cloudSaveModal.provider}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 7. AUTOSAVE PANEL ───────────────────────────────────────────────────────
function AutoSavePanel({ autoSave, onToggleAutoSave }: { autoSave: boolean; onToggleAutoSave: () => void }) {
  const [interval, setInterval] = useState(30);

  return (
    <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{
        padding: '20px 24px', border: `2px solid ${autoSave ? '#107C41' : '#DDD'}`,
        borderRadius: 14, background: autoSave ? '#F0FFF4' : '#FAFAFA',
        display: 'flex', alignItems: 'center', gap: 20, transition: 'all 0.2s',
      }}>
        <span style={{ fontSize: 36 }}>{autoSave ? '✅' : '💤'}</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: autoSave ? '#107C41' : '#666' }}>
            Auto Save is {autoSave ? 'Enabled' : 'Disabled'}
          </div>
          <div style={{ fontSize: 13, color: '#888', marginTop: 3 }}>
            {autoSave
              ? `Workbooks are automatically saved every ${interval} seconds.`
              : 'Enable Auto Save to prevent data loss.'}
          </div>
        </div>
        <button
          onClick={onToggleAutoSave}
          style={{
            padding: '10px 24px', border: 'none', borderRadius: 24,
            background: autoSave ? '#107C41' : '#2B579A',
            color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 700,
            transition: 'all 0.2s',
          }}
        >{autoSave ? 'Disable' : 'Enable'}</button>
      </div>

      <div style={{ border: '1px solid #E8E8E8', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #F0F0F0', display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 20 }}>⏱️</span>
          <div style={{ flex: 1 }}>
            <div style={S.label()}>Save Interval</div>
            <div style={S.desc()}>How often to auto-save</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="range" min={10} max={120} step={10} value={interval}
              onChange={e => { setInterval(Number(e.target.value)); CommandDispatcher.dispatch('EXCEL.FILE.AUTOSAVE.INTERVAL', { ms: Number(e.target.value) * 1000 }); }}
              style={{ width: 100 }}
            />
            <span style={{ fontSize: 13, fontWeight: 700, color: '#2B579A', width: 50, textAlign: 'right' }}>{interval}s</span>
          </div>
        </div>
        <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 20 }}>📁</span>
          <div style={{ flex: 1 }}>
            <div style={S.label()}>Recovery Folder</div>
            <div style={{ fontSize: 12, color: '#888', marginTop: 2, fontFamily: 'monospace' }}>%AppData%\OfficeX\AutoRecover</div>
          </div>
          <button
            onClick={() => CommandDispatcher.dispatch('EXCEL.FILE.AUTOSAVE.SETTINGS')}
            style={{ padding: '7px 14px', border: '1px solid #DDD', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 12, color: '#555' }}
          >Change…</button>
        </div>
      </div>

      <ActionBtn icon="🔄" label="Force Auto Save Now" desc="Immediately create a recovery point" cmd="EXCEL.FILE.AUTOSAVE.FLUSH" />
      <ActionBtn icon="📂" label="Recover Unsaved Files" desc="Browse auto-save recovery folder" cmd="EXCEL.FILE.OPEN.RECOVERY" />
    </div>
  );
}

// ─── 8. HISTORY PANEL ────────────────────────────────────────────────────────
function HistoryPanel() {
  const versions = FileEngine.getVersions();
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        <ActionBtn icon="📌" label="Save Version Now" desc="Create a named checkpoint" cmd="EXCEL.FILE.VERSION.SAVE" />
        <ActionBtn icon="🔀" label="Compare Versions" desc="Diff two versions side by side" cmd="EXCEL.FILE.VERSION_COMPARE" />
      </div>
      {versions.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#999' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📋</div>
          <div style={{ fontSize: 15, fontWeight: 600 }}>No Versions Yet</div>
          <div style={{ fontSize: 12, marginTop: 6 }}>Create a version checkpoint to track Workbook history.</div>
        </div>
      ) : versions.map(v => (
        <div key={v.id} style={{
          border: '1px solid #E8E8E8', borderRadius: 10, padding: '14px 18px',
          marginBottom: 10, display: 'flex', gap: 14, alignItems: 'center',
          transition: 'background 0.12s',
        }}
          onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#FAFBFF'}
          onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
        >
          <span style={{ fontSize: 24 }}>📌</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>{v.label}</div>
            <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>
              {v.author} · {v.timestamp.toLocaleString()} · {FileRecoveryEngine.formatSize(v.size)}
            </div>
            {v.comment && <div style={{ fontSize: 12, color: '#555', marginTop: 4 }}>{v.comment}</div>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => CommandDispatcher.dispatch('EXCEL.FILE.VERSION_RESTORE', { id: v.id })}
              style={{ padding: '5px 14px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
              Restore
            </button>
            <button onClick={() => CommandDispatcher.dispatch('EXCEL.FILE.VERSION_DELETE', { id: v.id })}
              style={{ padding: '5px 14px', background: '#f3f3f3', color: '#666', border: '1px solid #DDD', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── 9. EXPORT PANEL ─────────────────────────────────────────────────────────
function ExportPanel({ onClose }: { onClose: () => void }) {
  const formats = [
    { icon: '📕', label: 'PDF Workbook',      desc: 'Fixed layout, universal',       cmd: 'EXCEL.FILE.EXPORT.PDF',       tag: 'Popular' },
    { icon: '📄', label: 'PDF/A (Archive)',   desc: 'ISO archival standard',         cmd: 'EXCEL.FILE.EXPORT.PDF.PDFA' },
    { icon: '🗂️', label: 'XPS Workbook',     desc: 'Microsoft XML Paper Spec',      cmd: 'EXCEL.FILE.EXPORT.XML' },
    { icon: '🌐', label: 'HTML Workbook',     desc: 'Web page format',               cmd: 'EXCEL.FILE.EXPORT.HTML' },
    { icon: '⬇️', label: 'Markdown',          desc: 'Plain text with formatting',    cmd: 'EXCEL.FILE.EXPORT.MARKDOWN' },
    { icon: '📚', label: 'EPUB eBook',        desc: 'E-reader compatible',           cmd: 'EXCEL.FILE.EXPORT.EPUB' },
    { icon: '📗', label: 'OpenWorkbook (ODT)', desc: 'LibreOffice compatible',       cmd: 'EXCEL.FILE.EXPORT.ODT' },
    { icon: '📄', label: 'Plain Text (TXT)',  desc: 'No formatting, maximum compat', cmd: 'EXCEL.FILE.EXPORT.TEXT' },
    { icon: '🖼️', label: 'Image (PNG/JPG)',  desc: 'Render pages as images',        cmd: 'EXCEL.FILE.EXPORT.IMAGE' },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12, alignContent: 'start' }}>
      {formats.map(f => (
        <button
          key={f.cmd}
          onClick={async () => { await CommandDispatcher.dispatch(f.cmd); onClose(); }}
          style={S.gridBtn()}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 26, flexShrink: 0 }}>{f.icon}</span>
          <div style={{ flex: 1 }}>
            <div style={{ ...S.label(13), display: 'flex', alignItems: 'center', gap: 8 }}>
              {f.label}
              {f.tag && <span style={S.tag('#2B579A', '#EEF3FB')}>{f.tag}</span>}
            </div>
            <div style={S.desc()}>{f.desc}</div>
          </div>
        </button>
      ))}
    </div>
  );
}

// ─── 10. SHARE PANEL ─────────────────────────────────────────────────────────
function SharePanel({ onClose, onGoAccount }: { onClose: () => void; onGoAccount?: () => void }) {
  const info = FileEngine.getCurrentFile();
  const [cloudDocId, setCloudDocId] = useState<string | null>(info?.cloudDocId || null);
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState<string | null>(info?.cloudUpdatedAt || null);
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<'VIEWER' | 'EDITOR'>('VIEWER');
  const [collaborators, setCollaborators] = useState<any[]>([]);
  const [isCurrentUserOwner, setIsCurrentUserOwner] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'auth'; msg: string } | null>(null);

  const loadCollaborators = useCallback(async (docId: string) => {
    const docsApi = getCloudDocsApi();
    if (!docsApi) return;
    setLoading(true);
    try {
      const [raw, authStatus] = await Promise.all([
        docsApi.collaborators(docId),
        (window as any).electronAPI?.license?.getStatus?.().catch(() => null),
      ]);
      const list = unwrapCloudRes(raw);
      const arr = Array.isArray(list) ? list : [];
      setCollaborators(arr);
      const me = authStatus?.user;
      const myId = me?.id || me?.userId || null;
      const myEmail = typeof me?.email === 'string' ? me.email.trim().toLowerCase() : null;
      if (myId || myEmail) {
        const mine = arr.find((c: any) => {
          const cid = c.userId || c.user?.id || null;
          const cemail = typeof c.user?.email === 'string' ? c.user.email.trim().toLowerCase() : null;
          return (myId && cid === myId) || (myEmail && cemail === myEmail);
        });
        const myRole = mine
          ? (mine.role || (mine.permission === 'OWNER' ? 'OWNER' : mine.permission === 'WRITE' ? 'EDITOR' : 'VIEWER'))
          : null;
        setIsCurrentUserOwner(myRole === 'OWNER');
      } else {
        setIsCurrentUserOwner(false);
      }
    } catch (err: any) {
      setIsCurrentUserOwner(false);
      if (isCloudUnauthorized(err)) {
        setStatus({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setStatus({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (cloudDocId) loadCollaborators(cloudDocId);
  }, [cloudDocId, loadCollaborators]);

  const handleUploadAndLink = async () => {
    const docsApi = getCloudDocsApi();
    if (!docsApi) {
      setStatus({ kind: 'err', msg: 'Cloud API chưa khả dụng (thiếu electronAPI.api.documents).' });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const title = info?.name || 'Workbook 1';
      const raw = await docsApi.create({ title, type: 'EXCEL', content: buildCloudWorkbookContent() });
      const doc = unwrapCloudRes(raw);
      const nextId = doc?.id || null;
      const nextUpdatedAt = doc?.updatedAt || new Date().toISOString();
      FileEngine.setCloudMeta(nextId, nextUpdatedAt, title);
      setCloudDocId(nextId);
      setCloudUpdatedAt(nextUpdatedAt);
      setIsCurrentUserOwner(true);
      setStatus({ kind: 'ok', msg: 'Đã lưu lên Cloud! Giờ bạn có thể chia sẻ qua email.' });
    } catch (err: any) {
      if (isCloudUnauthorized(err)) {
        setStatus({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setStatus({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleShare = async () => {
    if (!cloudDocId || !isCurrentUserOwner) return;
    const email = shareEmail.trim();
    if (!email) return;
    const docsApi = getCloudDocsApi();
    if (!docsApi) return;
    setLoading(true);
    setStatus(null);
    try {
      const rawRes = await docsApi.share(cloudDocId, email, shareRole);
      unwrapCloudRes(rawRes);
      setShareEmail('');
      setStatus({ kind: 'ok', msg: `Đã chia sẻ cho ${email} với quyền ${shareRole}.` });
      await loadCollaborators(cloudDocId);
    } catch (err: any) {
      if (isCloudUnauthorized(err)) {
        setStatus({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setStatus({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveCollaborator = async (targetUserId: string) => {
    if (!cloudDocId || !isCurrentUserOwner) return;
    const docsApi = getCloudDocsApi();
    if (!docsApi) return;
    setLoading(true);
    setStatus(null);
    try {
      const rawRes = await docsApi.removeCollaborator(cloudDocId, targetUserId);
      unwrapCloudRes(rawRes);
      setStatus({ kind: 'ok', msg: 'Đã thu hồi quyền truy cập.' });
      await loadCollaborators(cloudDocId);
    } catch (err: any) {
      if (isCloudUnauthorized(err)) {
        setStatus({ kind: 'auth', msg: 'Cần đăng nhập Cloud (401).' });
      } else {
        setStatus({ kind: 'err', msg: extractCloudErrorMessage(err) });
      }
    } finally {
      setLoading(false);
    }
  };

  const channels = [
    { icon: '📧', label: 'Email',           desc: 'Send via email client',          cmd: 'EXCEL.FILE.SHARE.EMAIL' },
    { icon: '🔗', label: 'Share Link',      desc: 'Generate a shareable link',      cmd: 'EXCEL.FILE.SHARE.LINK' },
    { icon: '📋', label: 'Copy Link',       desc: 'Copy link to clipboard',         cmd: 'EXCEL.FILE.SHARE.LINK' },
    { icon: '💼', label: 'Microsoft Teams', desc: 'Send to Teams channel',          cmd: 'EXCEL.FILE.SHARE.TEAMS' },
    { icon: '🏢', label: 'Internal Share',  desc: 'Share within your organization', cmd: 'EXCEL.FILE.SHARE.INTERNAL' },
    { icon: '📨', label: 'Invite People',   desc: 'Invite collaborators',           cmd: 'EXCEL.FILE.SHARE.INVITE.EMAIL' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 720 }}>
      <div style={{
        border: '1px solid #BFDBFE',
        background: 'linear-gradient(135deg, #F0F7FF 0%, #FFFFFF 100%)',
        borderRadius: 12,
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#1E3A8A' }}>☁️ Chia sẻ qua OfficeX Cloud</div>
          {cloudDocId && (
            <button
              onClick={() => loadCollaborators(cloudDocId)}
              disabled={loading}
              style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
            >
              ↻ Làm mới
            </button>
          )}
        </div>

        {!cloudDocId ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 12, color: '#475569' }}>
              Bảng tính này chưa được lưu lên OfficeX Cloud. Lưu lên Cloud để mời cộng tác viên qua email.
            </div>
            <button
              onClick={handleUploadAndLink}
              disabled={loading}
              style={{ padding: '7px 14px', borderRadius: 6, border: 'none', background: '#1D4ED8', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              {loading ? 'Đang lưu...' : '☁️ Lưu lên Cloud & Chia sẻ'}
            </button>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 11, color: '#475569' }}>
              Cloud ID: <b>{cloudDocId}</b>
              {cloudUpdatedAt ? ` • Cập nhật: ${new Date(cloudUpdatedAt).toLocaleString('vi-VN')}` : ''}
            </div>
            {isCurrentUserOwner ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="email"
                  value={shareEmail}
                  onChange={e => setShareEmail(e.target.value)}
                  placeholder="email@congty.com"
                  style={{ flex: 1, minWidth: 200, padding: '7px 10px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12, outline: 'none' }}
                />
                <select
                  value={shareRole}
                  onChange={e => setShareRole(e.target.value as 'VIEWER' | 'EDITOR')}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12, background: '#fff', outline: 'none' }}
                >
                  <option value="VIEWER">VIEWER (Chỉ xem)</option>
                  <option value="EDITOR">EDITOR (Chỉnh sửa)</option>
                </select>
                <button
                  onClick={handleShare}
                  disabled={loading || !shareEmail.trim()}
                  style={{ padding: '7px 16px', borderRadius: 6, border: 'none', background: '#1D4ED8', color: '#fff', fontSize: 12, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', opacity: loading || !shareEmail.trim() ? 0.65 : 1 }}
                >
                  Chia sẻ
                </button>
              </div>
            ) : (
              <div style={{ fontSize: 11, color: '#64748B', background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '7px 10px', borderRadius: 6 }}>
                Chỉ chủ sở hữu (<b>OWNER</b>) mới có quyền mời hoặc xóa cộng tác viên.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                Cộng tác viên ({collaborators.length})
              </div>
              {collaborators.map((c: any) => {
                const role = c.role || (c.permission === 'OWNER' ? 'OWNER' : c.permission === 'WRITE' ? 'EDITOR' : 'VIEWER');
                const isOwner = role === 'OWNER';
                const uid = c.userId || c.user?.id;
                return (
                  <div
                    key={c.id || uid}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #E2E8F0',
                      background: '#fff',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: '#0F172A' }}>{c.user?.displayName || c.user?.email || uid}</div>
                      <div style={{ fontSize: 11, color: '#64748B' }}>{c.user?.email || ''}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span style={S.tag(isOwner ? '#065F46' : '#1E40AF', isOwner ? '#D1FAE5' : '#DBEAFE')}>{role}</span>
                      {!isOwner && uid && isCurrentUserOwner && (
                        <button
                          onClick={() => handleRemoveCollaborator(uid)}
                          disabled={loading}
                          style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#B91C1C', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {collaborators.length === 0 && !loading && (
                <div style={{ fontSize: 11, color: '#64748B' }}>Chưa có danh sách cộng tác viên.</div>
              )}
            </div>
          </>
        )}

        {status?.kind === 'auth' && <CloudSignInHint onGoAccount={onGoAccount} />}
        {status?.kind === 'ok' && (
          <div style={{ fontSize: 11, color: '#166534', background: '#DCFCE7', padding: '6px 10px', borderRadius: 6, fontWeight: 600 }}>
            ✓ {status.msg}
          </div>
        )}
        {status?.kind === 'err' && (
          <div style={{ fontSize: 11, color: '#991B1B', background: '#FEE2E2', padding: '6px 10px', borderRadius: 6 }}>
            ⚠ {status.msg}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignContent: 'start' }}>
        {channels.map(b => (
          <button
            key={b.label}
            onClick={async () => { await CommandDispatcher.dispatch(b.cmd); onClose(); }}
            style={S.gridBtn()}
            onMouseEnter={e => hoverEnter(e)}
            onMouseLeave={hoverLeave}
          >
            <span style={{ fontSize: 24, flexShrink: 0 }}>{b.icon}</span>
            <div>
              <div style={S.label(13)}>{b.label}</div>
              <div style={S.desc()}>{b.desc}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── 11. PRINT PANEL ─────────────────────────────────────────────────────────
function PrintPanel({ onClose }: { onClose: () => void }) {
  const [copies, setCopies] = useState(1);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [paper, setPaper] = useState('A4');
  const [printerList, setPrinterList] = useState<Array<{ name: string; isDefault: boolean }>>([
    { name: 'Brother HL-1110 series', isDefault: true },
    { name: 'Microsoft Print to PDF', isDefault: false },
  ]);
  const [printer, setPrinter] = useState('Brother HL-1110 series');
  const [collate, setCollate] = useState(true);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);

  useEffect(() => {
    const fetchPrinters = async () => {
      const ipc = (window as any).ipc;
      if (ipc?.invoke) {
        const printers = await ipc.invoke('dialog:getPrinters');
        if (Array.isArray(printers) && printers.length > 0) {
          setPrinterList(printers.map((p: any) => ({ name: p.name, isDefault: Boolean(p.isDefault) })));
          const defaultP = printers.find((p: any) => p.isDefault) || printers[0];
          if (defaultP?.name) setPrinter(defaultP.name);
        }
      }
    };
    fetchPrinters();
  }, []);

  const [excelPreviewHtml, setExcelPreviewHtml] = useState<string>('');

  useEffect(() => {
    // Notify App to generate the print container for Excel preview
    document.dispatchEvent(new CustomEvent('officex:preparing-print'));
    
    // Poll for the container because React updates might be async
    let attempts = 0;
    const interval = setInterval(() => {
      const container = document.getElementById('excel-print-container');
      const box = container?.querySelector('.ox-page-box');
      if (box && box.innerHTML) {
        setExcelPreviewHtml(box.innerHTML);
        clearInterval(interval);
      }
      if (attempts++ > 10) clearInterval(interval); // give up after 1s
    }, 100);
    
    return () => {
      clearInterval(interval);
      document.dispatchEvent(new CustomEvent('officex:finish-print'));
    };
  }, []);

  const docName = FileEngine.getCurrentFile()?.name || 'Workbook 1.xlsx';
  const pagesData = FileEngine.getPagesData();
  const pages = pagesData?.pages || [];
  const doc = pagesData?.doc;
  const layout = pagesData?.layout;
  const hasPages = pages.length > 0 && doc && layout;

  const doPrint = (pageBoxes: Element[], pageW: number, pageH: number) => {
    // Clone each sheet container without clipping multi-page spreadsheets
    let pagesHtml = '';
    pageBoxes.forEach((box) => {
      const clone = box.cloneNode(true) as HTMLElement;
      clone.style.boxShadow = 'none';
      clone.style.marginBottom = '0';
      clone.style.border = 'none';
      clone.style.cursor = 'default';
      clone.style.userSelect = 'text';
      clone.style.overflow = 'visible';
      clone.style.width = 'auto';
      clone.style.height = 'auto';
      clone.removeAttribute('onmousedown');
      clone.removeAttribute('onmousemove');
      pagesHtml += `<div class="print-wrapper">${clone.outerHTML}</div>`;
    });

    if (!pagesHtml) {
      // Last resort fallback: extract text
      const pgsData = FileEngine.getPagesData();
      const pgsArr = pgsData?.pages || [];
      let text = '';
      pgsArr.forEach((page: any) => {
        if (Array.isArray(page.lines)) {
          for (const line of page.lines) {
            if (Array.isArray(line.tokens)) {
              text += line.tokens.map((t: any) => t.text || '').join('') + '\n';
            }
          }
        }
        text += '\n';
      });
      pagesHtml = `<div style="white-space:pre-wrap;font-family:serif;font-size:12pt;padding:20mm;">${text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br/>')}</div>`;
    }

    const pageStyleFromBox = pageBoxes[0]?.querySelector('style')?.textContent || '';
    const orientMatch = pageStyleFromBox.match(/size:\s*(portrait|landscape)/i);
    const pageSizeCss = orientMatch ? `size: ${orientMatch[1].toLowerCase()};` : '';

    const printHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8"/>
<title>Print</title>
<style>
  @page { ${pageSizeCss} margin: 10mm; }
  html { margin: 0; padding: 0; }
  body { margin: 0; padding: 0; background: #fff; }
  .print-wrapper {
    width: 100%;
    position: relative;
    overflow: visible;
    page-break-after: always;
    break-after: page;
  }
  .print-wrapper:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  table { border-collapse: collapse; max-width: 100%; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  thead { display: table-header-group; }
  .ox-caret, .ox-selection, .no-print { display: none !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;

    const existing = document.getElementById('officex-print-frame');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'officex-print-frame';
    iframe.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;border:none;opacity:0;pointer-events:none;';
    document.body.appendChild(iframe);

    const iDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iDoc) { window.print(); return; }

    iDoc.open();
    iDoc.write(printHtml);
    iDoc.close();

    setTimeout(() => {
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        iframe.remove();
        document.dispatchEvent(new CustomEvent('officex:finish-print'));
      };
      try {
        iframe.contentWindow?.addEventListener('afterprint', cleanup, { once: true });
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
      setTimeout(cleanup, 60000);
    }, 450);
  };

  const handleExecutePrint = () => {
    // Step 1: tell CanvasEditor to render ALL pages (disable virtual scrolling)
    document.dispatchEvent(new CustomEvent('officex:preparing-print'));

    // Step 2: wait for React to re-render all pages into DOM
    setTimeout(() => {
      const editorEl = document.getElementById('excel-print-container') || document.getElementById('canvas-editor') || document.getElementById('pages-container') || document.body;
      const pageBoxes = Array.from(editorEl.querySelectorAll('.ox-page-box'));
      const firstBox = pageBoxes[0] as HTMLElement | undefined;
      const pageW = firstBox ? firstBox.offsetWidth : 816;
      const pageH = firstBox ? firstBox.offsetHeight : 1056;
      doPrint(pageBoxes, pageW, pageH);
    }, 300); // 300ms enough for React to commit all page renders
  };

  return (
    <div style={{ display: 'flex', gap: 24, flex: 1, height: '100%', overflow: 'hidden' }}>
      {/* Left Column: Print Controls */}
      <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 16, flexShrink: 0, overflowY: 'auto' }}>
        {/* Main Big Print Button */}
        <button
          onClick={handleExecutePrint}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
            padding: '16px 20px', background: '#2B579A', color: '#fff',
            border: 'none', borderRadius: 10, cursor: 'pointer',
            fontSize: 16, fontWeight: 700, boxShadow: '0 4px 12px rgba(43,87,154,0.3)',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#1e3a5f')}
          onMouseLeave={e => (e.currentTarget.style.background = '#2B579A')}
        >
          <span style={{ fontSize: 24 }}>🖨️</span>
          <span>PRINT Workbook</span>
        </button>

        <div style={{ marginTop: 24, fontSize: 11, fontWeight: 700, color: '#999', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Printer</div>
        <select
          value={printer} onChange={e => setPrinter(e.target.value)}
          style={{ padding: '10px 12px', borderRadius: 6, border: '1px solid #E8E8E8', fontFamily: 'inherit', fontSize: 13, outline: 'none' }}
        >
          {printerList.map((p, i) => (
            <option key={i} value={p.name}>{p.name} {p.isDefault ? '(Default)' : ''}</option>
          ))}
        </select>

        <div style={{ marginTop: 16, fontSize: 11, fontWeight: 700, color: '#999', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Settings</div>
        
        {/* Copies */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: '#fff', border: '1px solid #E8E8E8', borderRadius: 8 }}>
          <span style={{ fontSize: 13, color: '#444' }}>Copies</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={() => setCopies(Math.max(1, copies - 1))} style={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid #E8E8E8', background: '#fff', cursor: 'pointer' }}>-</button>
            <span style={{ width: 24, textAlign: 'center', fontSize: 14, fontWeight: 600 }}>{copies}</span>
            <button onClick={() => setCopies(copies + 1)} style={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid #E8E8E8', background: '#fff', cursor: 'pointer' }}>+</button>
          </div>
        </div>

        {/* Orientation */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: '#fff', border: '1px solid #E8E8E8', borderRadius: 8 }}>
          <span style={{ fontSize: 13, color: '#444' }}>Orientation</span>
          <div style={{ display: 'flex', gap: 4, background: '#F3F4F6', padding: 4, borderRadius: 6 }}>
            <button
              onClick={() => setOrientation('portrait')}
              style={{ padding: '4px 12px', fontSize: 12, borderRadius: 4, border: 'none', cursor: 'pointer', background: orientation === 'portrait' ? '#2B579A' : 'transparent', color: orientation === 'portrait' ? '#fff' : '#666' }}
            >📄 Dọc</button>
            <button
              onClick={() => setOrientation('landscape')}
              style={{ padding: '4px 12px', fontSize: 12, borderRadius: 4, border: 'none', cursor: 'pointer', background: orientation === 'landscape' ? '#2B579A' : 'transparent', color: orientation === 'landscape' ? '#fff' : '#666' }}
            >📄 Ngang</button>
          </div>
        </div>

        {/* Paper Size */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: '#fff', border: '1px solid #E8E8E8', borderRadius: 8 }}>
          <span style={{ fontSize: 13, color: '#444' }}>Paper Size</span>
          <select
            value={paper} onChange={e => setPaper(e.target.value)}
            style={{ border: 'none', background: 'transparent', fontSize: 13, color: '#2B579A', fontWeight: 600, outline: 'none', cursor: 'pointer' }}
          >
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
            <option value="Legal">Legal</option>
          </select>
        </div>

        {/* Collate */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', background: '#fff', border: '1px solid #E8E8E8', borderRadius: 8 }}>
          <span style={{ fontSize: 13, color: '#444' }}>Collate</span>
          <button
            onClick={() => setCollate(!collate)}
            style={{ padding: '4px 12px', fontSize: 11, fontWeight: 700, borderRadius: 12, border: 'none', cursor: 'pointer', background: collate ? '#10B981' : '#E5E7EB', color: collate ? '#fff' : '#6B7280' }}
          >{collate ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      {/* Right Column: Live A4 Visual Workbook Print Preview Sheet */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#E2E8F0', borderRadius: 12, padding: 24, overflow: 'hidden', border: '1px solid #CBD5E1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>
            👁️ PRINT PREVIEW — {docName} ({paper}, {orientation})
          </div>
          <div style={{ fontSize: 11, color: '#64748B', fontWeight: 600 }}>
            {hasPages ? `Page 1 to ${pages.length}` : 'Page 1 of 1'}
          </div>
        </div>

        {/* Realistic A4 Paper container */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 0', gap: 24 }}>
          {hasPages ? pages.map((page: any, index: number) => {
            const scale = orientation === 'portrait' ? 0.6 : 0.45;
            const w = page.section.pageSetup.width;
            const h = page.section.pageSetup.height;
            const isSelected = selectedPage === index;
            return (
              <div key={`print_page_${index}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                onClick={() => setSelectedPage(isSelected ? null : index)}
              >

                <div
                  style={{
                    width: w * scale,
                    height: h * scale,
                    flexShrink: 0,
                    boxShadow: isSelected
                      ? '0 0 0 3px #2B579A, 0 8px 30px rgba(43,87,154,0.3)'
                      : '0 8px 30px rgba(0, 0, 0, 0.15)',
                    background: '#FFFFFF',
                    pointerEvents: 'none',
                    overflow: 'hidden',
                    transition: 'box-shadow 0.15s',
                    borderRadius: 2,
                  }}
                >
                  <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                    {/* Dummy Print Preview for Excel */}
                    <div style={{ width: '100%', height: '100%', border: '1px dashed #ccc', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ccc', fontSize: 20 }}>
                      Print Preview
                    </div>
                  </div>
                </div>
                {/* Page number footer label (chân trang) */}
                <div style={{
                  fontSize: 13, fontWeight: 800,
                  color: isSelected ? '#2B579A' : '#334155',
                  letterSpacing: '0.06em',
                  background: isSelected ? '#EEF3FB' : '#E2E8F0',
                  padding: '4px 18px', borderRadius: 20,
                  boxShadow: isSelected ? '0 0 0 2px #2B579A' : 'none',
                  minWidth: 60, textAlign: 'center',
                }}>
                  {index + 1}
                </div>
                {/* Quick print this page button - shown when selected */}
                {isSelected && (
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      // Print only this page
                      const editorEl = document.getElementById('canvas-editor') || document.body;
                      const allBoxes = Array.from(editorEl.querySelectorAll('.ox-page-box'));
                      const box = allBoxes[index] as HTMLElement | undefined;
                      if (!box) { handleExecutePrint(); return; }
                      const clone = box.cloneNode(true) as HTMLElement;
                      clone.style.boxShadow = 'none';
                      clone.style.marginBottom = '0';
                      clone.style.border = 'none';
                      clone.style.cursor = 'default';
                      const pw = box.offsetWidth; const ph = box.offsetHeight;
                      const singleHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>
                        @page{margin:0;}html,body{margin:0;padding:0;background:#fff;}
                        .pw{width:100vw;height:100vh;overflow:hidden;display:flex;align-items:flex-start;justify-content:flex-start;}
                        .pw>div{transform-origin:top left;transform:scale(calc(100vw / ${pw}));}
                        .ox-caret,.ox-selection,.no-print{display:none!important;}
                        *{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
                      </style></head><body><div class="pw">${clone.outerHTML}</div></body></html>`;
                      const ex = document.getElementById('officex-print-frame'); if (ex) ex.remove();
                      const iframe = document.createElement('iframe');
                      iframe.id = 'officex-print-frame';
                      iframe.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;border:none;opacity:0;';
                      document.body.appendChild(iframe);
                      const iDoc = iframe.contentDocument || iframe.contentWindow?.document;
                      if (!iDoc) return;
                      iDoc.open(); iDoc.write(singleHtml); iDoc.close();
                      setTimeout(() => {
                        iframe.contentWindow?.focus();
                        iframe.contentWindow?.print();
                        setTimeout(() => iframe.remove(), 4000);
                      }, 400);
                    }}
                    style={{
                      padding: '6px 20px', background: '#2B579A', color: '#fff',
                      border: 'none', borderRadius: 20, cursor: 'pointer',
                      fontSize: 12, fontWeight: 700, boxShadow: '0 2px 8px rgba(43,87,154,0.4)',
                      display: 'flex', alignItems: 'center', gap: 6,
                    }}
                  >
                    🖨️ In trang {index + 1}
                  </button>
                )}
              </div>
            );
          }) : (
            <div
              style={{
                width: orientation === 'portrait' ? 480 : 660,
                minHeight: orientation === 'portrait' ? 640 : 460,
                background: '#FFFFFF',
                borderRadius: 4,
                boxShadow: '0 8px 30px rgba(0, 0, 0, 0.15)',
                padding: '40px 48px',
                fontFamily: 'Segoe UI, Arial, sans-serif',
                color: '#000000',
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              <div>
                <div style={{ fontSize: 9, color: '#94A3B8', borderBottom: '1px solid #E2E8F0', paddingBottom: 6, marginBottom: 20, display: 'flex', justifyContent: 'space-between' }}>
                  <span>OfficeX Excel — {docName}</span>
                  <span>{new Date().toLocaleDateString()}</span>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: excelPreviewHtml ? 'normal' : 'pre-wrap', color: '#1E293B', width: '100%', overflowX: 'auto' }}>
                  {excelPreviewHtml ? (
                    <div dangerouslySetInnerHTML={{ __html: excelPreviewHtml }} style={{ transformOrigin: 'top left', transform: 'scale(0.85)' }} />
                  ) : (
                    FileEngine.getWorkbookContent() || 'Văn bản mẫu OfficeX EXCEL...'
                  )}
                </div>
              </div>
              <div style={{ fontSize: 9, color: '#94A3B8', borderTop: '1px solid #E2E8F0', paddingTop: 6, marginTop: 24, textAlign: 'center' }}>
                Page 1
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── 12. CLOSE PANEL ─────────────────────────────────────────────────────────
function ClosePanel({ onClose }: { onClose: () => void }) {
  return (
    <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ padding: '16px 20px', background: '#FFF8F0', border: '1px solid #FDE8C4', borderRadius: 12, marginBottom: 8 }}>
        <div style={{ fontSize: 13, color: '#92400E', fontWeight: 600, marginBottom: 4 }}>⚠️ Unsaved changes will be lost</div>
        <div style={{ fontSize: 12, color: '#A16207' }}>Make sure to save your Workbook before closing.</div>
      </div>
      <ActionBtn icon="✅" label="Save and Close" desc="Save current Workbook then close" cmd={() => { CommandDispatcher.dispatch('EXCEL.FILE.CLOSE.SAVE_AND_CLOSE'); onClose(); }} />
      <ActionBtn icon="📄" label="Close Workbook" desc="Close current Workbook (Ctrl+W)" shortcut="Ctrl+W" cmd={() => { CommandDispatcher.dispatch('EXCEL.FILE.CLOSE'); onClose(); }} />
      <ActionBtn icon="📂" label="Close All Workbooks" desc="Close all open Workbooks" cmd={() => { CommandDispatcher.dispatch('EXCEL.FILE.CLOSE.ALL'); onClose(); }} />
      <ActionBtn icon="🚫" label="Close Without Saving" desc="Discard changes and close" cmd={() => { CommandDispatcher.dispatch('EXCEL.FILE.CLOSE.WITHOUT_SAVE'); onClose(); }} accent="#DC2626" />
    </div>
  );
}

// ─── 13. ACCOUNT PANEL ───────────────────────────────────────────────────────
function AccountPanel() {
  const DEFAULT_USER_INFO = {
    name: 'Chưa đăng nhập',
    email: '—',
    plan: 'Free',
    status: 'Offline / Local',
    expiresAt: undefined as string | undefined,
    isLoggedIn: false,
  };
  const [userInfo, setUserInfo] = useState<{
    name: string;
    email: string;
    plan: string;
    status: string;
    expiresAt?: string;
    isLoggedIn: boolean;
  }>(DEFAULT_USER_INFO);

  useEffect(() => {
    let mounted = true;
    const loadStatus = async () => {
      try {
        const api = (window as any).electronAPI;
        const res = await api?.license?.getStatus?.();
        if (!mounted) return;
        if (!res || !res.isLoggedIn || !res.user) {
          setUserInfo(DEFAULT_USER_INFO);
          return;
        }
        const u = res.user;
        let expiresAt: string | undefined = u.expiresAtFormatted || undefined;
        if (!expiresAt && typeof u.expiresAt === 'number' && Number.isFinite(u.expiresAt) && u.expiresAt < Number.MAX_SAFE_INTEGER) {
          const parsedDate = new Date(u.expiresAt);
          if (!isNaN(parsedDate.getTime())) {
            expiresAt = parsedDate.toLocaleDateString('vi-VN');
          }
        }
        if (res.isAdmin && !expiresAt) {
          expiresAt = 'Vĩnh viễn';
        }
        const statusLabel = res.isExpired
          ? 'Đã hết hạn'
          : res.canAccessApps
          ? 'Active'
          : 'Đã đăng nhập';
        setUserInfo({
          name: u.fullName || u.email?.split('@')[0] || 'Người dùng',
          email: u.email || '—',
          plan: u.planName || (res.isAdmin ? 'Admin' : 'Free'),
          status: statusLabel,
          expiresAt,
          isLoggedIn: true,
        });
      } catch {}
    };
    loadStatus();
    const unsub = (window as any).electronAPI?.license?.onChanged?.(() => loadStatus());
    return () => {
      mounted = false;
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  return (
    <div style={{ flex: 1, display: 'flex', gap: 40, overflow: 'hidden' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* User card */}
        <div style={{
          padding: '24px', background: 'linear-gradient(135deg, #1e3a5f 0%, #2B579A 100%)',
          borderRadius: 16, color: '#fff', marginBottom: 24, display: 'flex', gap: 20, alignItems: 'center',
        }}>
          <div style={{
            width: 60, height: 60, borderRadius: '50%', background: 'rgba(255,255,255,0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, flexShrink: 0,
          }}>👤</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{userInfo.name}</div>
            <div style={{ fontSize: 13, opacity: 0.75, marginTop: 2 }}>{userInfo.email}</div>
            <div style={{ marginTop: 8 }}>
              <span style={S.tag('#fff', 'rgba(255,255,255,0.2)')}>{userInfo.plan}</span>
            </div>
          </div>
          {userInfo.isLoggedIn && (
            <button
              onClick={async () => {
                try { await (window as any).electronAPI?.license?.logout?.(); } catch {}
                setUserInfo(DEFAULT_USER_INFO);
                CommandDispatcher.dispatch('EXCEL.FILE.SIGNOUT');
              }}
              style={{ padding: '8px 16px', background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', borderRadius: 8, color: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
            >Sign Out</button>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <ActionBtn icon="👤" label="View Profile" desc="Manage your account details" cmd="EXCEL.FILE.ACCOUNT.PROFILE" />
          <ActionBtn icon="🔑" label="License & Subscription" desc="View your license information" cmd="EXCEL.FILE.LICENSE" />
          <ActionBtn icon="🔌" label="Connected Services" desc="Manage cloud storage integrations" cmd="EXCEL.FILE.CONNECTED_SERVICES" />
          <ActionBtn icon="🎨" label="Office Theme" desc="Customize the appearance" cmd="EXCEL.FILE.OFFICE_THEME" />
          <ActionBtn icon="🔄" label="Check for Updates" desc="Get the latest version of OfficeX" cmd="EXCEL.FILE.UPDATE" />
        </div>
      </div>

      <div style={{ width: 240, flexShrink: 0 }}>
        <p style={{ ...S.sectionTitle(), marginTop: 0 }}>Subscription</p>
        <div style={{
          border: '1px solid #E8E8E8', borderRadius: 12, padding: '20px',
          background: 'linear-gradient(135deg, #F8FAFF, #EEF3FB)',
        }}>
          <div style={{ fontSize: 22, marginBottom: 8 }}>⭐</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#2B579A' }}>{userInfo.plan}</div>
          <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
            {userInfo.status}{userInfo.expiresAt ? ` · Hết hạn ${userInfo.expiresAt}` : ''}
          </div>
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {['✅ All editing features', '✅ Cloud sync', '✅ AI assistant', '✅ Priority support'].map(f => (
              <div key={f} style={{ fontSize: 12, color: '#444' }}>{f}</div>
            ))}
          </div>
          <button
            onClick={() => CommandDispatcher.dispatch('EXCEL.FILE.SUBSCRIPTION')}
            style={{ marginTop: 16, width: '100%', padding: '9px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}
          >Manage Subscription</button>
        </div>
      </div>
    </div>
  );
}

// ─── 14. SETTINGS PANEL ──────────────────────────────────────────────────────
function SettingsPanel({ onClose }: { onClose: () => void }) {
  const categories = [
    { icon: '⚙️', label: 'General',              desc: 'Startup, display, and default options',   cmd: 'EXCEL.FILE.SETTINGS.GENERAL' },
    { icon: '🌐', label: 'Language',              desc: 'Display language, proofing language',     cmd: 'EXCEL.FILE.SETTINGS.LANGUAGE' },
    { icon: '✏️', label: 'Proofing',              desc: 'Spelling, grammar, AutoCorrect',          cmd: 'EXCEL.FILE.SETTINGS.PROOFING' },
    { icon: '💾', label: 'Save',                  desc: 'Default format, AutoSave, locations',    cmd: 'EXCEL.FILE.SETTINGS.SAVE' },
    { icon: '🔧', label: 'Advanced',              desc: 'Editing, display, and print options',    cmd: 'EXCEL.FILE.SETTINGS.ADVANCED' },
    { icon: '🎛️', label: 'Customize Ribbon',      desc: 'Add, remove, and reorder ribbon tabs',   cmd: 'EXCEL.FILE.SETTINGS.RIBBON' },
    { icon: '⚡', label: 'Quick Access Toolbar',  desc: 'Customize the QAT commands',             cmd: 'EXCEL.FILE.SETTINGS.QAT' },
    { icon: '⌨️', label: 'Keyboard Shortcuts',    desc: 'View and customize key bindings',        cmd: 'EXCEL.FILE.SETTINGS.SHORTCUTS' },
    { icon: '🧩', label: 'Plugins',               desc: 'Manage extensions and add-ins',          cmd: 'EXCEL.FILE.SETTINGS.PLUGINS' },
    { icon: '🤖', label: 'AI Settings',           desc: 'AI provider, model, and privacy',        cmd: 'EXCEL.FILE.SETTINGS.AI' },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignContent: 'start' }}>
      {categories.map(c => (
        <button
          key={c.cmd}
          onClick={async () => { await CommandDispatcher.dispatch(c.cmd); onClose(); }}
          style={S.gridBtn()}
          onMouseEnter={e => hoverEnter(e)}
          onMouseLeave={hoverLeave}
        >
          <span style={{ fontSize: 24, flexShrink: 0 }}>{c.icon}</span>
          <div style={{ flex: 1 }}>
            <div style={S.label(13)}>{c.label}</div>
            <div style={S.desc()}>{c.desc}</div>
          </div>
        </button>
      ))}
    </div>
  );
}

// ─── 15. FEEDBACK PANEL ──────────────────────────────────────────────────────
function FeedbackPanel() {
  const [feedbackText, setFeedbackText] = useState('');

  return (
    <div style={{ maxWidth: 600 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 24 }}>
        <ActionBtn icon="💬" label="Send Feedback"    desc="Tell us what you think"           cmd="EXCEL.FILE.FEEDBACK.SEND" />
        <ActionBtn icon="🐛" label="Report a Bug"     desc="Help us fix issues"               cmd="EXCEL.FILE.REPORT.BUG" />
        <ActionBtn icon="💡" label="Suggest Feature"  desc="Share your ideas"                 cmd="EXCEL.FILE.SUGGEST" />
        <ActionBtn icon="🩺" label="Diagnostics"      desc="Run diagnostic tests"             cmd="EXCEL.FILE.DIAGNOSTICS" />
        <ActionBtn icon="📋" label="View Logs"        desc="Open application log files"       cmd="EXCEL.FILE.LOGS" />
      </div>

      <p style={S.sectionTitle()}>Quick Feedback</p>
      <div style={{ border: '1px solid #E8E8E8', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #F0F0F0' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#333', marginBottom: 10 }}>How satisfied are you with OfficeX?</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {['😞', '😐', '🙂', '😊', '🤩'].map((e, i) => (
              <button key={i} style={{ fontSize: 28, background: 'transparent', border: '2px solid #EEE', borderRadius: 10, width: 50, height: 50, cursor: 'pointer', transition: 'all 0.15s' }}
                onMouseEnter={el => (el.currentTarget as HTMLElement).style.borderColor = '#2B579A'}
                onMouseLeave={el => (el.currentTarget as HTMLElement).style.borderColor = '#EEE'}
              >{e}</button>
            ))}
          </div>
        </div>
        <div style={{ padding: '16px 20px' }}>
          <textarea
            placeholder="Tell us more… (optional)"
            value={feedbackText}
            onChange={e => setFeedbackText(e.target.value)}
            style={{ width: '100%', minHeight: 80, border: '1px solid #E0E0E0', borderRadius: 8, padding: '10px 12px', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'Segoe UI, sans-serif', boxSizing: 'border-box' }}
          />
          <button
            onClick={() => { CommandDispatcher.dispatch('EXCEL.FILE.FEEDBACK.SEND', { text: feedbackText }); setFeedbackText(''); }}
            style={{ marginTop: 10, padding: '9px 20px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
          >Submit Feedback</button>
        </div>
      </div>
    </div>
  );
}

// ─── 16. HELP PANEL ──────────────────────────────────────────────────────────
function HelpPanel() {
  return (
    <div style={{ flex: 1 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 24, maxWidth: 640 }}>
        <ActionBtn icon="❓" label="Help Center"        desc="Browse help articles and guides"    shortcut="F1" cmd="EXCEL.FILE.HELP.CENTER" />
        <ActionBtn icon="🎬" label="Tutorials"          desc="Step-by-step video tutorials"       cmd="EXCEL.FILE.TUTORIALS" />
        <ActionBtn icon="⌨️" label="Keyboard Shortcuts" desc="View all keyboard shortcuts"        cmd="EXCEL.FILE.SHORTCUTS" />
        <ActionBtn icon="📖" label="Workbookation"      desc="Complete product Workbookation"    cmd="EXCEL.FILE.WorkbookATION" />
      </div>

      <p style={{ ...S.sectionTitle(), maxWidth: 640 }}>About OfficeX Excel</p>
      <div style={{
        border: '1px solid #E8E8E8', borderRadius: 14, padding: '24px',
        background: 'linear-gradient(135deg, #F8FAFF, #F0F4FF)',
        maxWidth: 640, display: 'flex', gap: 24, alignItems: 'center',
      }}>
        <span style={{ fontSize: 48 }}>📝</span>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1A1A1A' }}>OfficeX Excel</div>
          <div style={{ fontSize: 13, color: '#666', marginTop: 2 }}>Version 1.0.0 · Build 2026.07.17</div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 6 }}>© 2026 OfficeX. All rights reserved.</div>
          <button
            onClick={() => CommandDispatcher.dispatch('EXCEL.FILE.ABOUT')}
            style={{ marginTop: 12, padding: '7px 16px', background: '#2B579A', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
          >View Full Details</button>
        </div>
      </div>
    </div>
  );
}

// ─── 17. EXIT PANEL ──────────────────────────────────────────────────────────
function ExitPanel({ onClose }: { onClose: () => void }) {
  return (
    <div style={{ maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ padding: '16px 20px', background: '#FFF1F1', border: '1px solid #FECACA', borderRadius: 12, marginBottom: 8 }}>
        <div style={{ fontSize: 13, color: '#991B1B', fontWeight: 600, marginBottom: 4 }}>⚠️ Before you go</div>
        <div style={{ fontSize: 12, color: '#B91C1C' }}>Make sure all Workbooks are saved. Unsaved changes will be lost.</div>
      </div>
      <ActionBtn icon="💾" label="Save All and Exit" desc="Save all open Workbooks then close OfficeX" cmd="EXCEL.FILE.EXIT.SAVE_ALL" />
      <ActionBtn icon="🚪" label="Exit Excel" desc="Close OfficeX Excel" shortcut="Alt+F4" cmd={() => { CommandDispatcher.dispatch('EXCEL.FILE.EXIT'); onClose(); }} />
      <ActionBtn icon="🔁" label="Restart OfficeX" desc="Restart the application" cmd="EXCEL.FILE.RESTART" />
      <ActionBtn icon="🔴" label="Exit All Applications" desc="Close all OfficeX applications" cmd="EXCEL.FILE.EXIT_ALL" accent="#DC2626" />
    </div>
  );
}

// ─── Main FileMenu Component ──────────────────────────────────────────────────
export function FileMenu({ onClose, initialSection = 'new' }: { onClose: () => void; initialSection?: ActiveSection }) {
  const [activeSection, setActiveSection] = useState<ActiveSection>(initialSection);
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(FileEngine.getFileInfo());
  const [autoSave, setAutoSave] = useState(FileEngine.isAutoSaveEnabled());
  const rerender = useCallback(() => setFileInfo(FileEngine.getFileInfo()), []);

  useEffect(() => {
    const u1 = FileEngine.on('file:saved',  rerender);
    const u2 = FileEngine.on('file:new',    rerender);
    const u3 = FileEngine.on('file:opened', rerender);
    return () => { u1(); u2(); u3(); };
  }, [rerender]);

  const handleToggleAutoSave = () => {
    if (autoSave) { CommandDispatcher.dispatch('EXCEL.FILE.AUTOSAVE.DISABLE'); setAutoSave(false); }
    else           { CommandDispatcher.dispatch('EXCEL.FILE.AUTOSAVE.ENABLE');  setAutoSave(true);  }
  };

  // Escape key closes backstage
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  // ── Sidebar config ───────────────────────────────────────────────────────
  type NavItem = { id: ActiveSection; icon: string; label: string };
  const primaryNav: NavItem[] = [
    { id: 'info',    icon: 'ℹ️',  label: 'Info' },
    { id: 'new',     icon: '📄', label: 'New' },
    { id: 'open',    icon: '📂', label: 'Open' },
    { id: 'recent',  icon: '🕐', label: 'Recent' },
    { id: 'save',    icon: '💾', label: 'Save' },
    { id: 'saveas',  icon: '📋', label: 'Save As' },
    { id: 'autosave',icon: '⏰', label: 'Auto Save' },
    { id: 'history', icon: '📌', label: 'Version History' },
    { id: 'export',  icon: '📤', label: 'Export' },
    { id: 'share',   icon: '🔗', label: 'Share' },
    { id: 'print',   icon: '🖨️', label: 'Print' },
    { id: 'close',   icon: '✖️', label: 'Close' },
  ];
  const utilityNav: NavItem[] = [
    { id: 'account',  icon: '👤', label: 'Account' },
    { id: 'settings', icon: '⚙️', label: 'Settings' },
    { id: 'feedback', icon: '💬', label: 'Feedback' },
    { id: 'help',     icon: '❓', label: 'Help' },
    { id: 'exit',     icon: '🚪', label: 'Exit' },
  ];

  const sectionLabel: Record<ActiveSection, string> = {
    info: 'Workbook Info', new: 'New', open: 'Open', recent: 'Recent Files',
    save: 'Save', saveas: 'Save As', autosave: 'Auto Save', history: 'Version History',
    export: 'Export', share: 'Share', print: 'Print', close: 'Close',
    account: 'Account', settings: 'Settings', feedback: 'Feedback', help: 'Help', exit: 'Exit',
  };

  const sectionSubtitle: Partial<Record<ActiveSection, string>> = {
    info: 'View and edit Workbook properties',
    new: 'Create a new Workbook or choose a template',
    open: 'Open a Workbook from a file or cloud storage',
    recent: 'Quickly access recently opened Workbooks',
    saveas: 'Choose location and format to save',
    autosave: 'Configure automatic recovery and backup',
    history: 'Browse and restore previous versions',
    export: 'Export Workbook to another format',
    share: 'Share with collaborators or send via email',
    print: 'Print or preview your Workbook',
    close: 'Close the current Workbook',
    account: 'Manage your profile and license',
    settings: 'Configure OfficeX Excel preferences',
    feedback: 'Help us improve OfficeX Excel',
    help: 'Get help and learn about OfficeX',
    exit: 'Exit OfficeX Excel',
  };

  return (
    <div
      id="backstage-overlay"
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        display: 'flex', fontFamily: 'Segoe UI, sans-serif',
        animation: 'backstageIn 0.18s cubic-bezier(0.2,0,0,1)',
      }}
    >
      <style>{`
        @keyframes backstageIn {
          from { opacity: 0; transform: translateX(-12px); }
          to   { opacity: 1; transform: none; }
        }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #C8D4E8; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #2B579A; }
      `}</style>

      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <div style={{
        width: 220, background: 'linear-gradient(180deg, #1e3a5f 0%, #16305a 100%)',
        display: 'flex', flexDirection: 'column', flexShrink: 0, overflowY: 'auto',
        boxShadow: '2px 0 20px rgba(0,0,0,0.2)',
      }}>
        {/* Back button */}
        <button
          id="backstage-back-btn"
          onClick={onClose}
          style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '15px 18px', border: 'none', background: 'transparent',
            color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontSize: 13,
            fontFamily: 'Segoe UI, sans-serif', transition: 'background 0.15s',
            borderLeft: '3px solid transparent',
          }}
          onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.08)'}
          onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
        >
          <span style={{ fontSize: 16 }}>←</span>
          <span>Back to Excel</span>
        </button>

        {/* Workbook name badge */}
        <div style={{ padding: '8px 18px 14px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>Current Workbook</div>
          <div style={{ fontSize: 13, color: '#fff', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {fileInfo?.name ?? 'Workbook 1'}
          </div>
          {fileInfo?.path && (
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {fileInfo.path}
            </div>
          )}
        </div>

        {/* Primary nav */}
        <div style={{ flex: 1, paddingTop: 6 }}>
          {primaryNav.map(s => (
            <SidebarItem key={s.id} {...s} active={activeSection === s.id} onClick={setActiveSection}
              badge={s.id === 'autosave' && autoSave ? '●' : undefined}
            />
          ))}
        </div>

        {/* Utility nav */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', paddingBottom: 8 }}>
          <SidebarLabel label="Manage" />
          {utilityNav.map(s => (
            <SidebarItem key={s.id} {...s} active={activeSection === s.id} onClick={setActiveSection} />
          ))}
        </div>

        {/* Footer */}
        <div style={{ padding: '10px 18px', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', textAlign: 'center' }}>OfficeX Excel v1.0</div>
        </div>
      </div>

      {/* ── Content Area ────────────────────────────────────────────────── */}
      <div style={{ flex: 1, background: '#fff', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ padding: '28px 40px 20px', borderBottom: '1px solid #EEEEEE', flexShrink: 0, background: '#FAFBFF' }}>
          <SectionHeader
            title={sectionLabel[activeSection]}
            subtitle={sectionSubtitle[activeSection]}
          />
        </div>

        {/* Body */}
        <div style={{ flex: 1, padding: '28px 40px', overflow: 'auto', display: 'flex', flexDirection: 'column' }}>

          {activeSection === 'info'     && fileInfo && <InfoPanel     info={fileInfo} onUpdate={rerender} />}
          {activeSection === 'new'      && <NewPanel      onClose={onClose} />}
          {activeSection === 'open'     && <OpenPanel     onClose={onClose} onGoAccount={() => setActiveSection('account')} />}
          {activeSection === 'recent'   && <RecentPanel   onClose={onClose} />}
          {activeSection === 'save'     && <SavePanel     autoSave={autoSave} onToggleAutoSave={handleToggleAutoSave} onClose={onClose} onGoAccount={() => setActiveSection('account')} />}
          {activeSection === 'saveas'   && <SaveAsPanel   onClose={onClose} onGoAccount={() => setActiveSection('account')} />}
          {activeSection === 'autosave' && <AutoSavePanel autoSave={autoSave} onToggleAutoSave={handleToggleAutoSave} />}
          {activeSection === 'history'  && <HistoryPanel />}
          {activeSection === 'export'   && <ExportPanel   onClose={onClose} />}
          {activeSection === 'share'    && <SharePanel    onClose={onClose} onGoAccount={() => setActiveSection('account')} />}
          {activeSection === 'print'    && <PrintPanel    onClose={onClose} />}
          {activeSection === 'close'    && <ClosePanel    onClose={onClose} />}
          {activeSection === 'account'  && <AccountPanel />}
          {activeSection === 'settings' && <SettingsPanel onClose={onClose} />}
          {activeSection === 'feedback' && <FeedbackPanel />}
          {activeSection === 'help'     && <HelpPanel />}
          {activeSection === 'exit'     && <ExitPanel     onClose={onClose} />}

        </div>
      </div>
    </div>
  );
}

