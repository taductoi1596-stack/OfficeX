import * as fs from 'fs';
import * as path from 'path';
import * as net from 'net';
import * as tls from 'tls';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface SmtpMailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

function parseSimpleEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    if (!fs.existsSync(filePath)) return out;
    const raw = fs.readFileSync(filePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      out[key] = val;
    }
  } catch {}
  return out;
}

export function readSmtpConfigFromEnv(): SmtpConfig | null {
  const merged: Record<string, string> = {};
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), 'apps', 'backend', '.env'),
    path.join(__dirname, '..', '..', '..', '..', 'apps', 'backend', '.env'),
  ];
  for (const fp of candidates) {
    Object.assign(merged, parseSimpleEnvFile(fp));
  }
  for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) {
    if (process.env[key]) merged[key] = process.env[key] as string;
  }

  const host = (merged.SMTP_HOST || '').trim();
  const user = (merged.SMTP_USER || '').trim();
  const pass = (merged.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;

  const port = Number(merged.SMTP_PORT) || 465;
  const secureRaw = (merged.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureRaw ? secureRaw === 'true' || secureRaw === '1' : port === 465;
  const from = (merged.SMTP_FROM || `Talos Office <${user}>`).trim();

  return { host, port, secure, user, pass, from };
}

function extractEmailAddress(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  return (match ? match[1] : fromHeader).trim();
}

function encodeMimeWordUtf8(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, 'utf-8').toString('base64')}?=`;
}

function encodeFromHeader(fromHeader: string): string {
  const match = fromHeader.match(/^(.*)<([^>]+)>$/);
  if (!match) return fromHeader.trim();
  const display = match[1].trim().replace(/^"|"$/g, '');
  const addr = match[2].trim();
  if (!display) return addr;
  return `${encodeMimeWordUtf8(display)} <${addr}>`;
}

function wrapBase64(str: string): string {
  const b64 = Buffer.from(str, 'utf-8').toString('base64');
  return b64.match(/.{1,76}/g)?.join('\r\n') || '';
}

function dotStuff(body: string): string {
  return body.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
}

function buildMimeMessage(from: string, opts: SmtpMailOptions): string {
  const boundary = `----=_Talos_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const dateHeader = new Date().toUTCString();
  const headers = [
    `From: ${encodeFromHeader(from)}`,
    `To: <${opts.to}>`,
    `Subject: ${encodeMimeWordUtf8(opts.subject)}`,
    `Date: ${dateHeader}`,
    `MIME-Version: 1.0`,
  ];

  if (opts.html) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    return [
      ...headers,
      '',
      `--${boundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      '',
      wrapBase64(opts.text),
      '',
      `--${boundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      '',
      wrapBase64(opts.html),
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');
  }

  headers.push(`Content-Type: text/plain; charset=UTF-8`);
  headers.push(`Content-Transfer-Encoding: base64`);
  return [...headers, '', wrapBase64(opts.text), ''].join('\r\n');
}

function escHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SMTP_EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

class SmtpLineReader {
  private buffer = '';
  private waiters: Array<{ resolve: (res: { code: number; text: string }) => void; reject: (err: Error) => void }> = [];
  private lines: string[] = [];
  private closedErr: Error | null = null;
  private onDataFn = (chunk: Buffer | string) => this.onData(chunk);
  private onErrorFn = (err: Error) => this.failAll(err);
  private onCloseFn = () => this.failAll(new Error('SMTP connection closed unexpectedly'));

  constructor(private socket: net.Socket | tls.TLSSocket) {
    this.attach(socket);
  }

  private attach(sock: net.Socket | tls.TLSSocket) {
    sock.on('data', this.onDataFn);
    sock.on('error', this.onErrorFn);
    sock.on('close', this.onCloseFn);
  }

  private detach(sock: net.Socket | tls.TLSSocket) {
    sock.removeListener('data', this.onDataFn);
    sock.removeListener('error', this.onErrorFn);
    sock.removeListener('close', this.onCloseFn);
  }

  public switchSocket(nextSocket: tls.TLSSocket) {
    this.detach(this.socket);
    this.socket = nextSocket;
    this.buffer = '';
    this.lines = [];
    this.closedErr = null;
    this.attach(nextSocket);
  }

  private onData(chunk: Buffer | string) {
    this.buffer += chunk.toString('utf-8');
    let idx: number;
    while ((idx = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      this.lines.push(line);
      // Final line of SMTP reply has a space after the 3-digit status code (e.g. "250 OK")
      if (/^\d{3} /.test(line)) {
        const code = parseInt(line.slice(0, 3), 10);
        const text = this.lines.join('\n');
        this.lines = [];
        const waiter = this.waiters.shift();
        if (waiter) waiter.resolve({ code, text });
      }
    }
  }

  private failAll(err: Error) {
    this.closedErr = err;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      waiter?.reject(err);
    }
  }

  public readResponse(): Promise<{ code: number; text: string }> {
    if (this.closedErr) return Promise.reject(this.closedErr);
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  public async command(cmd: string, expectedCodes: number[]): Promise<{ code: number; text: string }> {
    this.socket.write(`${cmd}\r\n`);
    const res = await this.readResponse();
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}): ${res.text}`);
    }
    return res;
  }
}

export async function sendSmtpMail(config: SmtpConfig, opts: SmtpMailOptions): Promise<void> {
  const timeoutMs = 15000;
  let socket: net.Socket | tls.TLSSocket = config.secure
    ? tls.connect({ host: config.host, port: config.port, servername: config.host, rejectUnauthorized: true })
    : net.connect({ host: config.host, port: config.port });

  socket.setTimeout(timeoutMs, () => {
    socket.destroy(new Error(`SMTP connection timed out after ${timeoutMs}ms`));
  });

  await new Promise<void>((resolve, reject) => {
    const onConnect = () => {
      socket.removeListener('error', onErr);
      resolve();
    };
    const onErr = (err: Error) => reject(err);
    socket.once(config.secure ? 'secureConnect' : 'connect', onConnect);
    socket.once('error', onErr);
  });

  const reader = new SmtpLineReader(socket);
  const cleanTo = String(opts.to || '').trim();
  if (!SMTP_EMAIL_RE.test(cleanTo) || /[\r\n]/.test(cleanTo)) {
    socket.destroy();
    throw new Error('Địa chỉ email người nhận không hợp lệ.');
  }
  let succeeded = false;
  try {
    const greeting = await reader.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting error (${greeting.code}): ${greeting.text}`);
    }

    const ehlo = await reader.command('EHLO talos-office.local', [250]);

    if (!config.secure) {
      const hasStartTls = /STARTTLS/i.test(ehlo.text);
      if (!hasStartTls && config.port !== 587) {
        throw new Error('SMTP server không hỗ trợ STARTTLS; từ chối gửi mật khẩu dạng plaintext.');
      }
      await reader.command('STARTTLS', [220]);
      const tlsSocket = tls.connect({ socket, servername: config.host, rejectUnauthorized: true });
      tlsSocket.setTimeout(timeoutMs, () => {
        tlsSocket.destroy(new Error(`SMTP TLS timed out after ${timeoutMs}ms`));
      });
      await new Promise<void>((resolve, reject) => {
        tlsSocket.once('secureConnect', () => resolve());
        tlsSocket.once('error', reject);
      });
      socket = tlsSocket;
      reader.switchSocket(tlsSocket);
      await reader.command('EHLO talos-office.local', [250]);
    }

    await reader.command('AUTH LOGIN', [334]);
    await reader.command(Buffer.from(config.user, 'utf-8').toString('base64'), [334]);
    await reader.command(Buffer.from(config.pass, 'utf-8').toString('base64'), [235]);

    const envelopeFrom = extractEmailAddress(config.from || config.user);
    if (!SMTP_EMAIL_RE.test(envelopeFrom) || /[\r\n]/.test(envelopeFrom)) {
      throw new Error('Địa chỉ SMTP_FROM không hợp lệ.');
    }
    await reader.command(`MAIL FROM:<${envelopeFrom}>`, [250]);
    await reader.command(`RCPT TO:<${cleanTo}>`, [250, 251]);
    await reader.command('DATA', [354]);

    const mime = dotStuff(buildMimeMessage(config.from || config.user, { ...opts, to: cleanTo }));
    socket.write(`${mime}\r\n.\r\n`);
    const dataRes = await reader.readResponse();
    if (dataRes.code !== 250) {
      throw new Error(`SMTP DATA error (${dataRes.code}): ${dataRes.text}`);
    }

    try { await reader.command('QUIT', [221]); } catch {}
    succeeded = true;
  } finally {
    try {
      if (succeeded) socket.end();
      else socket.destroy();
    } catch {}
  }
}

export async function sendPasswordResetEmail(config: SmtpConfig, to: string, code: string): Promise<void> {
  const subject = `[Talos Office] Mã xác nhận đặt lại mật khẩu: ${code}`;
  const text = [
    'Xin chào,',
    '',
    'Bạn vừa yêu cầu đặt lại mật khẩu tài khoản Talos Office.',
    `Mã xác nhận gồm 6 chữ số của bạn là: ${code}`,
    '',
    'Mã này có hiệu lực trong vòng 15 phút. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.',
    '',
    'Trân trọng,',
    'Đội ngũ Talos Office',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
    <div style="background:linear-gradient(135deg,#2563eb,#4f46e5);padding:20px 24px;color:#ffffff;">
      <h1 style="margin:0;font-size:18px;font-weight:700;">Talos Office</h1>
      <p style="margin:4px 0 0;font-size:12px;opacity:0.9;">Yêu cầu đặt lại mật khẩu</p>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 12px;font-size:14px;">Xin chào,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#334155;">
        Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản <strong>${escHtml(to)}</strong>. Nhập mã xác nhận 6 chữ số bên dưới vào ứng dụng:
      </p>
      <div style="text-align:center;margin:20px 0;padding:16px;background:#eff6ff;border:1px dashed #60a5fa;border-radius:10px;">
        <span style="font-size:30px;font-weight:800;letter-spacing:10px;color:#1d4ed8;font-family:'Courier New',monospace;">${escHtml(code)}</span>
      </div>
      <p style="margin:0 0 8px;font-size:12px;color:#64748b;">
        • Mã xác nhận có hiệu lực trong <strong>15 phút</strong>.
      </p>
      <p style="margin:0;font-size:12px;color:#64748b;">
        • Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.
      </p>
    </div>
    <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center;">
      © 2026 Talos Office — T&amp;L Ecosystem
    </div>
  </div>
</body>
</html>`.trim();

  await sendSmtpMail(config, { to, subject, text, html });
}

export async function sendPaymentRequestAdminEmail(
  config: SmtpConfig,
  adminEmail: string,
  req: {
    id: string;
    email: string;
    fullName: string;
    planName: string;
    amountVnd: number;
    transferContent: string;
  },
): Promise<void> {
  const amountFmt = `${req.amountVnd.toLocaleString('vi-VN')} VNĐ`;
  const subject = `[Talos Office] Yêu cầu duyệt thanh toán ${req.transferContent} (${amountFmt})`;
  const text = [
    'Có yêu cầu xác nhận thanh toán mới trên Talos Office:',
    `- Mã đơn: ${req.id}`,
    `- Tài khoản: ${req.fullName} (${req.email})`,
    `- Gói mua: ${req.planName}`,
    `- Số tiền: ${amountFmt}`,
    `- Nội dung CK: ${req.transferContent}`,
    '',
    'Vui lòng mở Talos Office → Quản trị & Duyệt → Đơn thanh toán để kiểm tra sao kê VPBank (0869041596) và duyệt kích hoạt.',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
    <div style="background:linear-gradient(135deg,#059669,#2563eb);padding:18px 24px;color:#ffffff;">
      <h1 style="margin:0;font-size:17px;">Talos Office — Yêu cầu duyệt thanh toán</h1>
      <p style="margin:4px 0 0;font-size:12px;opacity:0.9;">VPBank • 0869041596 • TA DUC TOI</p>
    </div>
    <div style="padding:22px 24px;font-size:13px;line-height:1.6;">
      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="padding:6px 0;color:#64748b;">Mã đơn</td><td style="padding:6px 0;font-weight:700;text-align:right;">${escHtml(req.id)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;">Tài khoản</td><td style="padding:6px 0;text-align:right;"><strong>${escHtml(req.fullName)}</strong> (${escHtml(req.email)})</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;">Gói bản quyền</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#2563eb;">${escHtml(req.planName)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;">Số tiền</td><td style="padding:6px 0;font-weight:800;text-align:right;color:#059669;font-size:15px;">${escHtml(amountFmt)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;">Nội dung CK</td><td style="padding:6px 0;font-family:'Courier New',monospace;font-weight:700;text-align:right;">${escHtml(req.transferContent)}</td></tr>
      </table>
      <p style="margin:18px 0 0;font-size:12px;color:#475569;">
        Vui lòng đối chiếu sao kê ngân hàng rồi mở <strong>Talos Office → Quản trị &amp; Duyệt → Đơn thanh toán</strong> để kích hoạt gói cho khách hàng.
      </p>
    </div>
  </div>
</body>
</html>`.trim();

  await sendSmtpMail(config, { to: adminEmail, subject, text, html });
}
