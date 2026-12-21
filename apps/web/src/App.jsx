import React, { useEffect, useState } from 'react';
import { WebApi, getTokens } from './api';
import { WordWebEditor, ExcelWebEditor, PptWebEditor } from './editors';
import './styles.css';

export function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('talos_web_theme') || 'dark');
  const [user, setUser] = useState(null);
  const [license, setLicense] = useState(null);
  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('ALL');
  const [activeDoc, setActiveDoc] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  // Auth form
  const [authTab, setAuthTab] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authOk, setAuthOk] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Share modal
  const [shareOpen, setShareOpen] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState('EDITOR');
  const [collabs, setCollabs] = useState([]);

  // License / VietQR modal
  const [licOpen, setLicOpen] = useState(false);
  const [plans, setPlans] = useState([]);
  const [payment, setPayment] = useState(null);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('talos_web_theme', theme);
  }, [theme]);

  const loadSession = async () => {
    const { access } = getTokens();
    if (!access) {
      setLoading(false);
      return;
    }
    try {
      const [me, lic] = await Promise.all([WebApi.me(), WebApi.licenseStatus()]);
      setUser(me);
      setLicense(lic);
      if (lic?.canAccessApps) {
        const list = await WebApi.listDocs();
        setDocs(Array.isArray(list) ? list : []);
      }
    } catch {
      setUser(null);
      setLicense(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadSession(); }, []);

  const refreshDocs = async () => {
    try {
      const list = await WebApi.listDocs();
      setDocs(Array.isArray(list) ? list : []);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthErr(''); setAuthOk(''); setAuthBusy(true);
    try {
      if (authTab === 'login') {
        await WebApi.login(email.trim(), password);
        await loadSession();
      } else {
        const res = await WebApi.register(displayName.trim(), email.trim(), password);
        if (res?.pending && !res?.accessToken) {
          setAuthOk(res?.message || 'Đăng ký thành công! Tài khoản của bạn đang chờ quản trị viên phê duyệt trước khi đăng nhập.');
          setAuthTab('login');
          setPassword('');
        } else {
          setAuthOk('Đăng ký thành công!');
          await loadSession();
        }
      }
    } catch (err) {
      setAuthErr(err.message || 'Không thể xác thực.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateDoc = async (type) => {
    if (!license?.canAccessApps) {
      openLicenseModal();
      return;
    }
    const label = type === 'WORD' ? 'Tài liệu Word' : type === 'EXCEL' ? 'Bảng tính Excel' : 'Bài thuyết trình';
    try {
      const created = await WebApi.createDoc({
        title: `${label} mới`,
        type,
        content: { format: 'talos_web_v1' },
      });
      setActiveDoc(created);
      refreshDocs();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleOpenDoc = async (id) => {
    try {
      const full = await WebApi.getDoc(id);
      setActiveDoc(full);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSaveDoc = async (nextTitle, content) => {
    if (!activeDoc) return;
    setSaving(true);
    try {
      const updated = await WebApi.updateDoc(activeDoc.id, { title: nextTitle, content });
      setActiveDoc({ ...activeDoc, ...updated, content });
      refreshDocs();
      showToast('Đã lưu lên Cloud!');
    } catch (err) {
      showToast(`Lỗi lưu: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDoc = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Xóa tài liệu này trên Cloud?')) return;
    try {
      await WebApi.deleteDoc(id);
      setDocs((p) => p.filter((d) => d.id !== id));
      showToast('Đã xóa tài liệu.');
    } catch (err) {
      showToast(err.message);
    }
  };

  const openShareModal = async () => {
    if (!activeDoc) return;
    setShareOpen(true);
    try {
      const list = await WebApi.collaborators(activeDoc.id);
      setCollabs(Array.isArray(list) ? list : []);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleShareSubmit = async (e) => {
    e.preventDefault();
    if (!activeDoc || !shareEmail.trim()) return;
    try {
      await WebApi.shareDoc(activeDoc.id, shareEmail.trim(), shareRole);
      setShareEmail('');
      const list = await WebApi.collaborators(activeDoc.id);
      setCollabs(Array.isArray(list) ? list : []);
      showToast('Đã chia sẻ tài liệu!');
    } catch (err) {
      showToast(err.message);
    }
  };

  const openLicenseModal = async () => {
    setLicOpen(true);
    setPayment(null);
    try {
      const res = await WebApi.plans();
      setPlans(Array.isArray(res?.plans) ? res.plans : Array.isArray(res) ? res : []);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleBuyPlan = async (planId) => {
    try {
      const res = await WebApi.createPayment(planId);
      setPayment(res?.request || res);
    } catch (err) {
      showToast(err.message);
    }
  };

  const filteredDocs = docs.filter((d) => {
    if (filterType !== 'ALL' && d.type !== filterType) return false;
    if (search.trim() && !String(d.title || '').toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  if (loading) {
    return <div className="auth-wrap"><div className="muted">Đang tải Talos Office Web...</div></div>;
  }

  return (
    <div className="web-shell">
      <header className="web-topbar">
        <div className="brand" style={{ cursor: 'pointer' }} onClick={() => setActiveDoc(null)}>
          <div className="brand-badge">T</div>
          <span>Talos Office Web</span>
        </div>
        <div className="row">
          <button className="btn btn-sm" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
            {theme === 'dark' ? '☀ Sáng' : '🌙 Tối'}
          </button>
          {user && (
            <>
              <button className="btn btn-sm" onClick={openLicenseModal}>
                {license?.canAccessApps ? '✓ Bản quyền hoạt động' : '👑 Mua bản quyền'}
              </button>
              <span className="muted">{user.displayName || user.email}</span>
              <button className="btn btn-sm" onClick={async () => { await WebApi.logout(); setUser(null); setLicense(null); setActiveDoc(null); }}>
                Đăng xuất
              </button>
            </>
          )}
        </div>
      </header>

      {!user ? (
        <div className="auth-wrap">
          <div className="auth-card">
            <h2 style={{ margin: '0 0 6px' }}>Talos Office Web</h2>
            <p className="muted" style={{ margin: '0 0 18px' }}>Soạn thảo Word, Excel, PowerPoint đồng bộ trực tiếp trên trình duyệt.</p>
            <div className="tabs">
              <button className={`tab ${authTab === 'login' ? 'active' : ''}`} onClick={() => setAuthTab('login')}>Đăng nhập</button>
              <button className={`tab ${authTab === 'register' ? 'active' : ''}`} onClick={() => setAuthTab('register')}>Đăng ký</button>
            </div>
            {authErr && <div className="err-box">{authErr}</div>}
            {authOk && <div className="ok-box">{authOk}</div>}
            <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {authTab === 'register' && (
                <input className="input" placeholder="Họ và tên" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
              )}
              <input className="input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <input className="input" type="password" placeholder="Mật khẩu" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button className="btn btn-primary" type="submit" disabled={authBusy}>
                {authBusy ? 'Đang xử lý...' : authTab === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
              </button>
            </form>
          </div>
        </div>
      ) : activeDoc ? (
        activeDoc.type === 'EXCEL' ? (
          <ExcelWebEditor key={activeDoc.id} doc={activeDoc} onSave={handleSaveDoc} onShare={openShareModal} onBack={() => setActiveDoc(null)} saving={saving} />
        ) : activeDoc.type === 'POWERPOINT' ? (
          <PptWebEditor key={activeDoc.id} doc={activeDoc} onSave={handleSaveDoc} onShare={openShareModal} onBack={() => setActiveDoc(null)} saving={saving} />
        ) : (
          <WordWebEditor key={activeDoc.id} doc={activeDoc} onSave={handleSaveDoc} onShare={openShareModal} onBack={() => setActiveDoc(null)} saving={saving} />
        )
      ) : (
        <main className="main-container">
          <section className="hero">
            <div>
              <h1 style={{ margin: '0 0 6px', fontSize: 24 }}>Xin chào, {user.displayName || user.email}</h1>
              <div className="muted">
                {license?.canAccessApps
                  ? `Gói hiện tại: ${license.timeRemaining?.formatted || 'Đang hoạt động'} — Đồng bộ PC & Android.`
                  : 'Tài khoản chưa kích hoạt bản quyền. Vui lòng chọn gói để mở khóa Word, Excel, PowerPoint.'}
              </div>
            </div>
            <div className="row">
              <a className="btn btn-sm" href="https://github.com/taductoi1596-stack/OfficeX/releases/latest" target="_blank" rel="noreferrer">
                Tải Desktop / APK
              </a>
              <button className="btn btn-primary btn-sm" onClick={refreshDocs}>↻ Làm mới Cloud</button>
            </div>
          </section>

          <div className="quick-grid">
            <div className="card card-hover" onClick={() => handleCreateDoc('WORD')}>
              <span className="badge badge-blue">WORD</span>
              <h3 style={{ margin: '10px 0 4px' }}>+ Tài liệu Word mới</h3>
              <div className="muted">Soạn thảo văn bản, in & xuất PDF</div>
            </div>
            <div className="card card-hover" onClick={() => handleCreateDoc('EXCEL')}>
              <span className="badge badge-green">EXCEL</span>
              <h3 style={{ margin: '10px 0 4px' }}>+ Bảng tính Excel mới</h3>
              <div className="muted">Lưới tính kèm công thức SUM/AVG/MIN/MAX</div>
            </div>
            <div className="card card-hover" onClick={() => handleCreateDoc('POWERPOINT')}>
              <span className="badge badge-orange">POWERPOINT</span>
              <h3 style={{ margin: '10px 0 4px' }}>+ Bài thuyết trình mới</h3>
              <div className="muted">Tạo slide gradient & trình chiếu trực tiếp</div>
            </div>
          </div>

          <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
            <input className="input" style={{ maxWidth: 320 }} placeholder="Tìm kiếm tài liệu Cloud..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="select" style={{ maxWidth: 160 }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="ALL">Tất cả loại</option>
              <option value="WORD">Word</option>
              <option value="EXCEL">Excel</option>
              <option value="POWERPOINT">PowerPoint</option>
            </select>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 36 }}>
              Chưa có tài liệu nào. Hãy tạo tài liệu mới ở trên!
            </div>
          ) : (
            <div className="doc-grid">
              {filteredDocs.map((d) => (
                <div key={d.id} className="card card-hover" onClick={() => handleOpenDoc(d.id)}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className={`badge ${d.type === 'WORD' ? 'badge-blue' : d.type === 'EXCEL' ? 'badge-green' : 'badge-orange'}`}>
                      {d.type}
                    </span>
                    <button className="btn btn-danger btn-sm" onClick={(e) => handleDeleteDoc(d.id, e)}>Xóa</button>
                  </div>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{d.title}</div>
                  <div className="muted">Cập nhật: {d.updatedAt ? new Date(d.updatedAt).toLocaleString('vi-VN') : '—'}</div>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {shareOpen && activeDoc && (
        <div className="modal-backdrop" onClick={() => setShareOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Chia sẻ: {activeDoc.title}</h3>
            <form onSubmit={handleShareSubmit} className="row" style={{ marginBottom: 14 }}>
              <input className="input" type="email" placeholder="Email cộng tác viên" value={shareEmail} onChange={(e) => setShareEmail(e.target.value)} required />
              <select className="select" style={{ width: 130 }} value={shareRole} onChange={(e) => setShareRole(e.target.value)}>
                <option value="EDITOR">Sửa</option>
                <option value="VIEWER">Chỉ xem</option>
              </select>
              <button className="btn btn-primary btn-sm" type="submit">Mời</button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {collabs.map((c) => (
                <div key={c.userId || c.id} className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <span>{c.user?.email || c.email || c.userId}</span>
                  <div className="row">
                    <span className="badge badge-blue">{c.role}</span>
                    {c.role !== 'OWNER' && (
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={async () => {
                          try {
                            await WebApi.removeCollaborator(activeDoc.id, c.userId);
                            const list = await WebApi.collaborators(activeDoc.id);
                            setCollabs(Array.isArray(list) ? list : []);
                            showToast('Đã gỡ cộng tác viên.');
                          } catch (err) {
                            showToast(err?.message || 'Không thể gỡ cộng tác viên.');
                          }
                        }}
                      >
                        Gỡ
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ textAlign: 'right', marginTop: 16 }}>
              <button className="btn btn-sm" onClick={() => setShareOpen(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {licOpen && (
        <div className="modal-backdrop" onClick={() => setLicOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Gói bản quyền Talos Office</h3>
            {payment ? (
              <div style={{ textAlign: 'center' }}>
                <img src={payment.qrUrl} alt="VietQR" style={{ maxWidth: 260, borderRadius: 12, marginBottom: 12 }} />
                <div style={{ fontWeight: 700 }}>{payment.bankName} — {payment.accountNumber} ({payment.accountName})</div>
                <div className="muted" style={{ margin: '6px 0 14px' }}>Nội dung CK: <b>{payment.transferContent}</b></div>
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    try {
                      await WebApi.confirmPayment(payment.id);
                      showToast('Đã gửi xác nhận thanh toán! Admin sẽ duyệt sớm.');
                      setLicOpen(false);
                    } catch (err) {
                      showToast(err?.message || 'Không thể gửi xác nhận thanh toán.');
                    }
                  }}
                >
                  Tôi đã thanh toán
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {plans.map((p) => (
                  <div key={p.id} className="row" style={{ justifyContent: 'space-between', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{p.name}</div>
                      <div className="muted">{p.priceFormatted}</div>
                    </div>
                    <button className="btn btn-primary btn-sm" onClick={() => handleBuyPlan(p.id)}>Chọn gói</button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ textAlign: 'right', marginTop: 16 }}>
              <button className="btn btn-sm" onClick={() => setLicOpen(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
export default App;
