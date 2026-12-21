/**
 * mediaSecurity.ts
 *
 * Shared URL validation and HTML/CSS escaping helpers for PowerPoint media
 * insertion and 2-window audience projection rendering.
 */

export function sanitizeMediaUrl(
  rawUrl: string | undefined | null,
  kind: 'video' | 'audio' | 'image' | 'any' = 'any'
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject dangerous schemes explicitly
  if (/^\s*(javascript|vbscript|file|data\s*:\s*text\/html|data\s*:\s*application\/xhtml)/i.test(trimmed)) {
    return null;
  }

  // Allow blob: URLs (created locally via URL.createObjectURL)
  if (/^blob:/i.test(trimmed)) {
    return trimmed;
  }

  // Allow validated data: URLs per media kind
  if (/^data:/i.test(trimmed)) {
    if (kind === 'video') {
      return /^data:video\/[a-z0-9.+-]+;base64,/i.test(trimmed) ? trimmed : null;
    }
    if (kind === 'audio') {
      return /^data:audio\/[a-z0-9.+-]+;base64,/i.test(trimmed) ? trimmed : null;
    }
    if (kind === 'image') {
      return /^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,/i.test(trimmed) ? trimmed : null;
    }
    return /^data:(image\/(png|jpeg|jpg|gif|webp|bmp)|video\/[a-z0-9.+-]+|audio\/[a-z0-9.+-]+);base64,/i.test(trimmed)
      ? trimmed
      : null;
  }

  // Allow only http:// or https:// URLs
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function getSafeYouTubeEmbedUrl(rawUrl: string | undefined | null): string | null {
  const safe = sanitizeMediaUrl(rawUrl, 'video');
  if (!safe || /^blob:|^data:/i.test(safe)) return null;
  try {
    const u = new URL(safe);
    const host = u.hostname.toLowerCase();
    let videoId = '';
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      videoId = u.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host === 'www.youtube-nocookie.com'
    ) {
      if (u.pathname.startsWith('/embed/')) {
        videoId = u.pathname.slice('/embed/'.length).split('/')[0] || '';
      } else if (u.pathname.startsWith('/shorts/')) {
        videoId = u.pathname.slice('/shorts/'.length).split('/')[0] || '';
      } else {
        videoId = u.searchParams.get('v') || '';
      }
    } else {
      return null;
    }
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
    return `https://www.youtube.com/embed/${videoId}`;
  } catch {
    return null;
  }
}

export function escHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeCssValue(value: unknown, fallback: string): string {
  const raw = String(value ?? '');
  if (/&/.test(raw)) {
    return fallback;
  }
  const clean = raw.replace(/[;"'<>\\]/g, '').trim();
  if (!clean || /url\s*\(|expression\s*\(|javascript:|vbscript:/i.test(clean)) {
    return fallback;
  }
  return clean;
}
