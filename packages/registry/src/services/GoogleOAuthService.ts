import * as fs from 'fs';
import * as path from 'path';
import * as http from 'http';
import * as https from 'https';
import * as crypto from 'crypto';
import { URL } from 'url';

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret?: string;
}

export interface GoogleUserProfile {
  googleId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  emailVerified: boolean;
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

export function readGoogleOAuthConfigFromEnv(): GoogleOAuthConfig | null {
  const merged: Record<string, string> = {};
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), 'apps', 'backend', '.env'),
    path.join(__dirname, '..', '..', '..', '..', 'apps', 'backend', '.env'),
  ];
  for (const fp of candidates) {
    Object.assign(merged, parseSimpleEnvFile(fp));
  }
  for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
    if (process.env[key]) merged[key] = process.env[key] as string;
  }

  const clientId = (merged.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (merged.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId) return null;
  return { clientId, ...(clientSecret ? { clientSecret } : {}) };
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function buildGoogleAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', params.clientId);
  u.searchParams.set('redirect_uri', params.redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid email profile');
  u.searchParams.set('code_challenge', params.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', params.state);
  u.searchParams.set('prompt', 'select_account');
  u.searchParams.set('access_type', 'online');
  return u.toString();
}

function httpsRequestJson(
  urlStr: string,
  options: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string },
): Promise<any> {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: `${u.pathname}${u.search}`,
        method: options.method,
        headers: options.headers || {},
        timeout: 15000,
      },
      (res) => {
        let data = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data || '{}');
            if ((res.statusCode || 500) >= 400) {
              const msg = parsed?.error_description || parsed?.error || `HTTP ${res.statusCode}`;
              reject(new Error(`Google OAuth error: ${msg}`));
            } else {
              resolve(parsed);
            }
          } catch {
            reject(new Error(`Google OAuth invalid response (HTTP ${res.statusCode})`));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('Google OAuth request timed out')));
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildResultHtml(ok: boolean, message: string): string {
  const color = ok ? '#10b981' : '#ef4444';
  const title = ok ? 'Đăng nhập Google thành công' : 'Đăng nhập Google thất bại';
  const safeTitle = escHtml(title);
  const safeMsg = escHtml(message);
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle} — Talos Office</title>
  <style>
    body { margin:0; font-family:'Segoe UI',Arial,sans-serif; background:#0f172a; color:#f8fafc; display:flex; align-items:center; justify-content:center; height:100vh; }
    .card { background:#1e293b; border:1px solid #334155; border-radius:16px; padding:32px 36px; max-width:420px; text-align:center; box-shadow:0 16px 40px rgba(0,0,0,0.4); }
    .badge { width:56px; height:56px; border-radius:50%; background:${color}22; color:${color}; display:flex; align-items:center; justify-content:center; margin:0 auto 16px; font-size:28px; font-weight:700; border:2px solid ${color}; }
    h1 { font-size:20px; margin:0 0 10px; }
    p { font-size:14px; color:#cbd5e1; line-height:1.5; margin:0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${ok ? '✓' : '✕'}</div>
    <h1>${safeTitle}</h1>
    <p>${safeMsg}</p>
  </div>
  ${ok ? '<script>setTimeout(function(){try{window.close();}catch(e){}},1800);</script>' : ''}
</body>
</html>`;
}

export async function captureGoogleAuthCodeLoopback(
  clientId: string,
  openExternalUrl: (url: string) => Promise<void> | void,
  timeoutMs = 120000,
): Promise<{ code: string; redirectUri: string; codeVerifier: string }> {
  if (!clientId) {
    throw new Error('Chưa cấu hình Google OAuth Client ID.');
  }

  const { codeVerifier, codeChallenge } = generatePkcePair();
  const state = crypto.randomBytes(16).toString('base64url');

  let server: http.Server | null = null;
  let timer: NodeJS.Timeout | null = null;

  const cleanup = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (server) {
      try { server.close(); } catch {}
      server = null;
    }
  };

  try {
    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>((resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        fn();
      };

      server = http.createServer((req, res) => {
        try {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
          if (reqUrl.pathname !== '/oauth/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }

          const errParam = reqUrl.searchParams.get('error');
          const errDesc = reqUrl.searchParams.get('error_description');
          if (errParam) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildResultHtml(false, `Google trả về lỗi: ${errDesc || errParam}. Bạn có thể đóng tab này.`));
            done(() => reject(new Error(errDesc || errParam)));
            return;
          }

          const gotState = reqUrl.searchParams.get('state');
          const gotCode = reqUrl.searchParams.get('code');
          if (!gotCode || gotState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildResultHtml(false, 'Phiên đăng nhập không hợp lệ (state mismatch). Vui lòng thử lại trong Talos Office.'));
            done(() => reject(new Error('OAuth state mismatch hoặc thiếu mã xác thực.')));
            return;
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(buildResultHtml(true, 'Bạn có thể đóng tab trình duyệt này và quay lại ứng dụng Talos Office.'));
          const addr = server?.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          done(() => resolve({ code: gotCode, redirectUri: `http://127.0.0.1:${port}/oauth/callback` }));
        } catch (err: any) {
          done(() => reject(err));
        }
      });

      server.on('error', (err) => done(() => reject(err)));

      server.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        if (!port) {
          done(() => reject(new Error('Không thể mở cổng callback cục bộ cho Google OAuth.')));
          return;
        }
        const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;
        const authUrl = buildGoogleAuthUrl({
          clientId,
          redirectUri,
          state,
          codeChallenge,
        });
        Promise.resolve(openExternalUrl(authUrl)).catch((err) => {
          done(() => reject(new Error(`Không thể mở trình duyệt để đăng nhập Google: ${err?.message || err}`)));
        });
      });

      timer = setTimeout(() => {
        done(() => reject(new Error('Hết thời gian chờ đăng nhập Google (2 phút). Vui lòng thử lại.')));
      }, timeoutMs);
    });

    return { code, redirectUri, codeVerifier };
  } finally {
    cleanup();
  }
}

export async function signInWithGoogleLoopback(
  config: GoogleOAuthConfig,
  openExternalUrl: (url: string) => Promise<void> | void,
  timeoutMs = 120000,
): Promise<GoogleUserProfile> {
  if (!config?.clientId) {
    throw new Error('Chưa cấu hình Google OAuth Client ID.');
  }

  const { codeVerifier, codeChallenge } = generatePkcePair();
  const state = crypto.randomBytes(16).toString('base64url');

  let server: http.Server | null = null;
  let timer: NodeJS.Timeout | null = null;

  const cleanup = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (server) {
      try { server.close(); } catch {}
      server = null;
    }
  };

  try {
    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>((resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        fn();
      };

      server = http.createServer((req, res) => {
        try {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
          if (reqUrl.pathname !== '/oauth/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }

          const errParam = reqUrl.searchParams.get('error');
          const errDesc = reqUrl.searchParams.get('error_description');
          if (errParam) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildResultHtml(false, `Google trả về lỗi: ${errDesc || errParam}. Bạn có thể đóng tab này.`));
            done(() => reject(new Error(errDesc || errParam)));
            return;
          }

          const gotState = reqUrl.searchParams.get('state');
          const gotCode = reqUrl.searchParams.get('code');
          if (!gotCode || gotState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(buildResultHtml(false, 'Phiên đăng nhập không hợp lệ (state mismatch). Vui lòng thử lại trong Talos Office.'));
            done(() => reject(new Error('OAuth state mismatch hoặc thiếu mã xác thực.')));
            return;
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(buildResultHtml(true, 'Bạn có thể đóng tab trình duyệt này và quay lại ứng dụng Talos Office.'));
          const addr = server?.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          done(() => resolve({ code: gotCode, redirectUri: `http://127.0.0.1:${port}/oauth/callback` }));
        } catch (err: any) {
          done(() => reject(err));
        }
      });

      server.on('error', (err) => done(() => reject(err)));

      server.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        if (!port) {
          done(() => reject(new Error('Không thể mở cổng callback cục bộ cho Google OAuth.')));
          return;
        }
        const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;
        const authUrl = buildGoogleAuthUrl({
          clientId: config.clientId,
          redirectUri,
          state,
          codeChallenge,
        });
        Promise.resolve(openExternalUrl(authUrl)).catch((err) => {
          done(() => reject(new Error(`Không thể mở trình duyệt để đăng nhập Google: ${err?.message || err}`)));
        });
      });

      timer = setTimeout(() => {
        done(() => reject(new Error('Hết thời gian chờ đăng nhập Google (2 phút). Vui lòng thử lại.')));
      }, timeoutMs);
    });

    const tokenParams = new URLSearchParams({
      code,
      client_id: config.clientId,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });
    if (config.clientSecret) {
      tokenParams.set('client_secret', config.clientSecret);
    }

    const tokenRes = await httpsRequestJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });

    const accessToken = tokenRes?.access_token;
    if (!accessToken || typeof accessToken !== 'string') {
      throw new Error('Không nhận được access_token từ Google.');
    }

    const userInfo = await httpsRequestJson('https://openidconnect.googleapis.com/v1/userinfo', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const email = String(userInfo?.email || '').trim().toLowerCase();
    const googleId = String(userInfo?.sub || '').trim();
    if (!email || !googleId) {
      throw new Error('Google không trả về thông tin email hợp lệ.');
    }

    return {
      googleId,
      email,
      fullName: String(userInfo?.name || email.split('@')[0]).trim(),
      avatarUrl: typeof userInfo?.picture === 'string' ? userInfo.picture : undefined,
      emailVerified: Boolean(userInfo?.email_verified),
    };
  } finally {
    cleanup();
  }
}
