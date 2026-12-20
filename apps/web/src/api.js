const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) ||
  'https://office-api.downloadtainguyen.com/api/v1';

const KEY_ACCESS = 'talos_web_access';
const KEY_REFRESH = 'talos_web_refresh';

export function getTokens() {
  return {
    access: localStorage.getItem(KEY_ACCESS) || '',
    refresh: localStorage.getItem(KEY_REFRESH) || '',
  };
}

export function setTokens(access, refresh) {
  if (access) localStorage.setItem(KEY_ACCESS, access);
  if (refresh) localStorage.setItem(KEY_REFRESH, refresh);
}

export function clearTokens() {
  localStorage.removeItem(KEY_ACCESS);
  localStorage.removeItem(KEY_REFRESH);
}

function unwrap(json) {
  if (json && typeof json === 'object' && json.success === true && 'data' in json) {
    return json.data;
  }
  return json;
}

function errMsg(json, status) {
  const raw = json?.message ?? (typeof json?.error === 'object' ? json.error?.message : json?.error);
  if (Array.isArray(raw)) return raw.join(', ');
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return `Yêu cầu thất bại (HTTP ${status})`;
}

async function rawRequest(path, opts = {}, retry = true) {
  const { access, refresh } = getTokens();
  const headers = {
    'Content-Type': 'application/json',
    ...(opts.headers || {}),
    ...(access ? { Authorization: `Bearer ${access}` } : {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method || 'GET',
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });

  if (res.status === 401 && retry && refresh) {
    try {
      const r = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refresh }),
      });
      if (r.ok) {
        const d = unwrap(await r.json());
        if (d?.accessToken && d?.refreshToken) {
          setTokens(d.accessToken, d.refreshToken);
          return rawRequest(path, opts, false);
        }
      }
    } catch {
      // fall through
    }
    clearTokens();
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    // ignore empty
  }
  if (!res.ok) {
    const err = new Error(errMsg(json, res.status));
    err.status = res.status;
    throw err;
  }
  return unwrap(json);
}

export const WebApi = {
  baseUrl: API_BASE,
  health: () => rawRequest('/health'),
  login: async (email, password) => {
    const d = await rawRequest('/auth/login', { method: 'POST', body: { email, password } }, false);
    if (d?.accessToken) setTokens(d.accessToken, d.refreshToken);
    return d;
  },
  register: async (displayName, email, password) => {
    const d = await rawRequest('/auth/register', { method: 'POST', body: { displayName, email, password } }, false);
    if (d?.accessToken) setTokens(d.accessToken, d.refreshToken);
    return d;
  },
  forgotPassword: (email) =>
    rawRequest('/auth/forgot-password', { method: 'POST', body: { email } }, false),
  resetPassword: (email, code, newPassword) =>
    rawRequest('/auth/reset-password', { method: 'POST', body: { email, code, newPassword } }, false),
  logout: async () => {
    const { refresh } = getTokens();
    if (refresh) {
      await rawRequest('/auth/logout', { method: 'POST', body: { refreshToken: refresh } }, false).catch(() => {});
    }
    clearTokens();
  },
  me: () => rawRequest('/users/me'),
  licenseStatus: () => rawRequest('/license/status'),
  plans: () => rawRequest('/license/plans'),
  createPayment: (planId) => rawRequest('/payments', { method: 'POST', body: { planId } }),
  confirmPayment: (id) => rawRequest(`/payments/${encodeURIComponent(id)}/confirm-sent`, { method: 'POST' }),
  listDocs: () => rawRequest('/documents'),
  getDoc: (id) => rawRequest(`/documents/${encodeURIComponent(id)}`),
  createDoc: (payload) => rawRequest('/documents', { method: 'POST', body: payload }),
  updateDoc: (id, payload) => rawRequest(`/documents/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
  deleteDoc: (id) => rawRequest(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  collaborators: (id) => rawRequest(`/documents/${encodeURIComponent(id)}/collaborators`),
  shareDoc: (id, email, role) => rawRequest(`/documents/${encodeURIComponent(id)}/share`, { method: 'POST', body: { email, role } }),
  removeCollaborator: (id, targetUserId) =>
    rawRequest(`/documents/${encodeURIComponent(id)}/collaborators/${encodeURIComponent(targetUserId)}`, { method: 'DELETE' }),
  aiChat: (appId, messages) => rawRequest('/ai/chat', { method: 'POST', body: { appId, messages } }),
};
