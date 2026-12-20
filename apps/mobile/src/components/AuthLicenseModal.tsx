import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DEFAULT_BANK, DEFAULT_PLANS, PlatformBridge } from '../bridge/PlatformBridge';
import type { LicenseStatus, PaymentRequest, PlanInfo } from '../types';

interface AuthLicenseModalProps {
  open: boolean;
  reasonMessage?: string;
  licenseStatus: LicenseStatus | null;
  onClose: () => void;
  onAuthChange: (status: LicenseStatus | null) => void;
  onToast: (msg: string) => void;
}

type AuthTab = 'login' | 'register' | 'forgot';

export default function AuthLicenseModal({
  open,
  reasonMessage,
  licenseStatus,
  onClose,
  onAuthChange,
  onToast,
}: AuthLicenseModalProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [remember, setRemember] = useState(true);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<PlanInfo | null>(null);
  const [paymentReq, setPaymentReq] = useState<PaymentRequest | null>(null);
  const [qrFailed, setQrFailed] = useState(false);

  const reqGenRef = useRef(0);
  const pollActiveRef = useRef(false);
  const emailRef = useRef(email);
  emailRef.current = email;
  const baselineLicenseRef = useRef<{ canAccess: boolean; expiresAt: number }>({
    canAccess: false,
    expiresAt: 0,
  });
  const pollInFlightRef = useRef(false);

  useEffect(() => {
    if (open) {
      setError('');
      setInfo('');
      setQrFailed(false);
      baselineLicenseRef.current = {
        canAccess: Boolean(licenseStatus?.canAccessApps),
        expiresAt: Number(licenseStatus?.user?.expiresAt || 0),
      };
      PlatformBridge.getRememberedEmail().then((saved) => {
        if (saved && !emailRef.current) setEmail(saved);
      });
    } else {
      // Reset transient sensitive fields, busy flag & stale payment UI when modal closes
      reqGenRef.current += 1;
      pollActiveRef.current = false;
      setBusy(false);
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setForgotStep(1);
      setTab('login');
      setPaymentReq(null);
      setSelectedPlan(null);
      setQrFailed(false);
      setError('');
      setInfo('');
    }
  }, [open]);

  // Auto-poll activation status every 8 seconds while awaiting Admin approval
  // Compares against baseline snapshot so already-VIP users renewing don't falsely auto-close!
  useEffect(() => {
    if (!open || !paymentReq || paymentReq.status !== 'awaiting_approval') {
      pollActiveRef.current = false;
      return;
    }
    pollActiveRef.current = true;
    const timer = window.setInterval(async () => {
      if (!pollActiveRef.current || pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const status = await PlatformBridge.license.getStatus();
        if (!pollActiveRef.current) return;
        onAuthChange(status);
        const base = baselineLicenseRef.current;
        const newlyActivated = !base.canAccess && status.canAccessApps;
        const extended = Number(status.user?.expiresAt || 0) > base.expiresAt;
        if (newlyActivated || extended) {
          pollActiveRef.current = false;
          onToast(extended ? 'Đã gia hạn bản quyền thành công!' : 'Bản quyền đã được Admin kích hoạt!');
          setPaymentReq(null);
          onClose();
        }
      } catch {
        // ignore transient polling errors
      } finally {
        pollInFlightRef.current = false;
      }
    }, 8000);
    return () => {
      pollActiveRef.current = false;
      window.clearInterval(timer);
    };
  }, [open, paymentReq?.status, paymentReq?.id]);

  if (!open) return null;

  const isLoggedIn = Boolean(licenseStatus?.isLoggedIn);
  const plans = licenseStatus?.plans?.length ? licenseStatus.plans : DEFAULT_PLANS;
  const bank = licenseStatus?.bank || DEFAULT_BANK;

  const handleGoogleLogin = async () => {
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      const idToken = await PlatformBridge.auth.startNativeGoogleSignIn();
      const status = await PlatformBridge.auth.loginWithGoogleIdToken(idToken);
      if (gen !== reqGenRef.current) return;
      onAuthChange(status);
      onToast(`Đã đăng nhập: ${status.user.email}`);
      if (status.canAccessApps) onClose();
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Đăng nhập Google thất bại.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleEmailLogin = async () => {
    if (!email.trim() || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      const status = await PlatformBridge.auth.loginWithEmail(email, password);
      if (gen !== reqGenRef.current) return;
      await PlatformBridge.setRememberedEmail(remember ? email.trim() : '');
      onAuthChange(status);
      onToast('Đăng nhập thành công!');
      if (status.canAccessApps) onClose();
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Email hoặc mật khẩu không đúng.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || password.length < 6) {
      setError('Nhập họ tên, email và mật khẩu tối thiểu 6 ký tự.');
      return;
    }
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      const res = await PlatformBridge.auth.register(email, password, fullName);
      if (gen !== reqGenRef.current) return;
      setInfo(res.message || 'Đã tạo tài khoản! Chờ Admin duyệt.');
      setTab('login');
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Đăng ký thất bại.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleForgotStep1 = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      const res = await PlatformBridge.auth.forgotPassword(cleanEmail);
      if (gen !== reqGenRef.current) return;
      setInfo(res.message);
      setForgotStep(2);
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Không gửi được mã xác nhận.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleForgotStep2 = async () => {
    if (!/^\d{6}$/.test(resetCode.trim())) {
      setError('Mã xác nhận phải gồm đúng 6 chữ số.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mật khẩu mới phải có tối thiểu 6 ký tự.');
      return;
    }
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      const res = await PlatformBridge.auth.resetPassword(email, resetCode, newPassword);
      if (gen !== reqGenRef.current) return;
      setInfo(res.message);
      setResetCode('');
      setNewPassword('');
      setTab('login');
      setForgotStep(1);
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Mã xác nhận không hợp lệ.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleSelectPlan = async (plan: PlanInfo) => {
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      setQrFailed(false);
      setSelectedPlan(plan);
      baselineLicenseRef.current = {
        canAccess: Boolean(licenseStatus?.canAccessApps),
        expiresAt: Number(licenseStatus?.user?.expiresAt || 0),
      };
      const res = await PlatformBridge.license.createPaymentRequest(plan.id);
      if (gen !== reqGenRef.current) return;
      setPaymentReq(res.request);
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Không tạo được mã QR thanh toán.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleConfirmPaid = async () => {
    if (!paymentReq) return;
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      setError('');
      const res = await PlatformBridge.license.confirmPaymentSent(paymentReq.id);
      if (gen !== reqGenRef.current) return;
      setPaymentReq(res.request);
      setInfo(res.message);
      onToast('Đã gửi yêu cầu duyệt thanh toán tới Admin!');
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Gửi xác nhận thất bại.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleRefreshStatus = async () => {
    const gen = ++reqGenRef.current;
    try {
      setBusy(true);
      const status = await PlatformBridge.license.getStatus();
      if (gen !== reqGenRef.current) return;
      onAuthChange(status);
      const base = baselineLicenseRef.current;
      const newlyActivated = !base.canAccess && status.canAccessApps;
      const extended = Number(status.user?.expiresAt || 0) > base.expiresAt;
      if (newlyActivated || extended || (!paymentReq && status.canAccessApps)) {
        onToast(extended ? 'Đã gia hạn bản quyền thành công!' : 'Bản quyền đã được kích hoạt!');
        onClose();
      } else {
        onToast(`Trạng thái hiện tại: ${status.timeRemaining.formatted}`);
      }
    } catch (err: any) {
      if (gen !== reqGenRef.current) return;
      setError(err?.message || 'Không kiểm tra được trạng thái.');
    } finally {
      if (gen === reqGenRef.current) setBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (busy) return;
    reqGenRef.current += 1;
    setBusy(true);
    try {
      await PlatformBridge.auth.logout();
      setPaymentReq(null);
      setSelectedPlan(null);
      setEmail('');
      setPassword('');
      setFullName('');
      setResetCode('');
      setNewPassword('');
      setForgotStep(1);
      setTab('login');
      setError('');
      setInfo('');
      onAuthChange(null);
    } finally {
      setBusy(false);
    }
  };

  const copyText = (val: string, label: string) => {
    if (!navigator.clipboard?.writeText) {
      onToast(`Không thể tự động sao chép ${label}`);
      return;
    }
    navigator.clipboard
      .writeText(val)
      .then(() => onToast(`Đã sao chép ${label}`))
      .catch(() => onToast(`Không thể sao chép ${label}`));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-lg max-h-[92vh] bg-[#111827] border border-slate-700/80 rounded-3xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-blue-950/80 via-[#111827] to-indigo-950/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="./icons/suite.png" alt="Talos Office" className="w-10 h-10 rounded-xl shadow" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                {isLoggedIn
                  ? licenseStatus?.canAccessApps
                    ? 'Gia Hạn Bản Quyền Talos Office'
                    : 'Mua Bản Quyền Talos Office'
                  : 'Đăng nhập Talos Office'}
              </h2>
              <p className="text-xs text-slate-400">
                {isLoggedIn
                  ? `${licenseStatus?.user.email} • ${licenseStatus?.timeRemaining.formatted}`
                  : 'Đồng bộ tài khoản & bản quyền với bản PC'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full bg-slate-800 text-slate-300">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {reasonMessage && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 px-3.5 py-2.5 text-xs flex items-start gap-2">
              <Crown className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>{reasonMessage}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 px-3.5 py-2.5 text-xs">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 px-3.5 py-2.5 text-xs">
              {info}
            </div>
          )}

          {/* CASE 1: NOT LOGGED IN */}
          {!isLoggedIn && (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold">
                <button
                  onClick={() => {
                    setTab('login');
                    setError('');
                    setInfo('');
                  }}
                  className={`py-2 rounded-lg transition ${
                    tab === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  onClick={() => {
                    setTab('register');
                    setError('');
                    setInfo('');
                  }}
                  className={`py-2 rounded-lg transition ${
                    tab === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Đăng ký mới
                </button>
              </div>

              {tab === 'login' && (
                <div className="space-y-3">
                  <button
                    onClick={handleGoogleLogin}
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-white text-slate-900 font-bold text-sm flex items-center justify-center gap-2.5 shadow hover:bg-slate-100 disabled:opacity-50"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z" />
                    </svg>
                    Tiếp tục với Google
                  </button>

                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <div className="h-px bg-slate-800 flex-1" />
                    <span>HOẶC EMAIL</span>
                    <div className="h-px bg-slate-800 flex-1" />
                  </div>

                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email tài khoản"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mật khẩu"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 text-slate-300">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="rounded accent-blue-600"
                      />
                      Ghi nhớ email
                    </label>
                    <button
                      onClick={() => {
                        setTab('forgot');
                        setForgotStep(1);
                        setResetCode('');
                        setNewPassword('');
                        setError('');
                        setInfo('');
                      }}
                      className="text-blue-400 font-semibold"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
                  <button
                    onClick={handleEmailLogin}
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-50"
                  >
                    {busy ? 'Đang xử lý...' : 'Đăng nhập'}
                  </button>
                </div>
              )}

              {tab === 'register' && (
                <div className="space-y-3">
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Họ và tên"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email tài khoản"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <button
                    onClick={handleRegister}
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-50"
                  >
                    {busy ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}
                  </button>
                </div>
              )}

              {tab === 'forgot' && (
                <div className="space-y-3">
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-blue-400" />
                    Đặt lại mật khẩu qua mã xác nhận 6 số gửi tới Gmail.
                  </div>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email đã đăng ký"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                  />
                  {forgotStep === 2 && (
                    <>
                      <input
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="Mã xác nhận 6 số"
                        maxLength={6}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm tracking-widest text-white outline-none focus:border-blue-500"
                      />
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mật khẩu mới (≥6 ký tự)"
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
                      />
                    </>
                  )}
                  <button
                    onClick={forgotStep === 1 ? handleForgotStep1 : handleForgotStep2}
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm disabled:opacity-50"
                  >
                    {forgotStep === 1 ? 'Gửi mã 6 số qua Email' : 'Xác nhận đặt lại mật khẩu'}
                  </button>
                  <button
                    onClick={() => {
                      setTab('login');
                      setForgotStep(1);
                      setError('');
                    }}
                    className="w-full py-2 text-xs text-slate-400"
                  >
                    ← Quay lại đăng nhập
                  </button>
                </div>
              )}
            </>
          )}

          {/* CASE 2: LOGGED IN — NO LOGIN/REGISTER TABS, PRICING & VIETQR */}
          {isLoggedIn && !paymentReq && (
            <div className="space-y-3">
              <div className="text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Chọn gói để mở khóa đầy đủ Word, Excel, PowerPoint, 36 mẫu & Talos AI:
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {plans.map((plan) => (
                  <button
                    key={plan.id}
                    disabled={busy}
                    onClick={() => handleSelectPlan(plan)}
                    className="text-left rounded-2xl p-3.5 border border-slate-700/80 bg-slate-900/70 hover:border-blue-500 transition flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">{plan.name}</span>
                        {plan.badge && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                            {plan.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">{plan.durationDays} ngày sử dụng (PC + Android)</div>
                    </div>
                    <div className="text-right">
                      <div className="text-base font-extrabold text-blue-400">{plan.priceFormatted}</div>
                      <div className="text-[10px] text-slate-400">Tạo mã QR →</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isLoggedIn && paymentReq && (
            <div className="space-y-3 text-center">
              <div className="rounded-2xl bg-white p-3 inline-block mx-auto shadow-lg">
                {qrFailed ? (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-600 p-4">
                    Không tải được ảnh VietQR. Vui lòng chuyển khoản thủ công theo thông tin bên dưới.
                  </div>
                ) : (
                  <img
                    src={paymentReq.qrUrl}
                    alt="VietQR VPBank"
                    onError={() => setQrFailed(true)}
                    className="w-56 h-56 object-contain mx-auto"
                  />
                )}
              </div>
              <div className="text-left rounded-2xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-2 text-xs">
                <InfoRow label="Ngân hàng" value={paymentReq.bankName || bank.bankName} />
                <InfoRow
                  label="Số tài khoản"
                  value={paymentReq.accountNumber || bank.accountNumber}
                  onCopy={() => copyText(paymentReq.accountNumber || bank.accountNumber, 'STK')}
                />
                <InfoRow label="Chủ tài khoản" value={paymentReq.accountName || bank.accountName} />
                <InfoRow
                  label="Số tiền"
                  value={`${Number(paymentReq.amountVnd).toLocaleString('vi-VN')} VNĐ`}
                />
                <InfoRow
                  label="Nội dung CK"
                  value={paymentReq.transferContent}
                  highlight
                  onCopy={() => copyText(paymentReq.transferContent, 'nội dung CK')}
                />
              </div>

              {paymentReq.status === 'awaiting_approval' ? (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Đã gửi Admin duyệt — ứng dụng đang tự động kiểm tra kích hoạt...
                </div>
              ) : (
                <button
                  onClick={handleConfirmPaid}
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm disabled:opacity-50"
                >
                  Tôi đã thanh toán
                </button>
              )}

              <button
                onClick={() => {
                  setPaymentReq(null);
                  setSelectedPlan(null);
                  setQrFailed(false);
                }}
                className="text-xs text-slate-400"
              >
                ← Chọn gói khác ({selectedPlan?.name || ''})
              </button>
            </div>
          )}

          {isLoggedIn && (
            <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={handleRefreshStatus}
                disabled={busy}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Kiểm tra kích hoạt
              </button>
              <button
                onClick={handleSwitchAccount}
                disabled={busy}
                className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                Đổi tài khoản
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  highlight,
  onCopy,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  onCopy?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-400">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className={`font-bold ${highlight ? 'text-amber-300 tracking-wider' : 'text-white'}`}>
          {value}
        </span>
        {onCopy && (
          <button onClick={onCopy} className="text-blue-400 p-0.5">
            <Copy className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
