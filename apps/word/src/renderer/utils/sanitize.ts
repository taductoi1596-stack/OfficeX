/**
 * sanitize.ts
 *
 * Security helpers for URL, CSS color, CSS background, and HTML escaping.
 */

const RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const UNSAFE_URL_CHARS_RE = /[\s"'<>\\]/;
const SAFE_GRADIENT_RE = /^(?:repeating-)?(?:linear|radial)-gradient\([^;{}<>\\]+\)(?:\s*[^;{}<>\\]*)?$/i;

export function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates an image URL.
 * Allows only:
 *  - http: / https: URLs parsed via `new URL(trimmed)`
 *  - strict raster `data:image/(png|jpeg|gif|webp);base64,...`
 * Blocks `data:image/svg+xml`, quotes, `<`, `>`, backslashes, and whitespace.
 */
export function sanitizeImageUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (UNSAFE_URL_CHARS_RE.test(trimmed)) return null;

  if (trimmed.toLowerCase().startsWith('data:')) {
    return RASTER_DATA_URL_RE.test(trimmed) ? trimmed : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const normalized = parsed.href;
      if (UNSAFE_URL_CHARS_RE.test(normalized)) return null;
      return normalized;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeHexColor(raw?: string | null, fallback = '#000000'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (HEX_COLOR_RE.test(trimmed)) return trimmed;
  return fallback;
}

export function sanitizeCssColor(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === 'transparent' || trimmed === 'none') return trimmed;
  if (HEX_COLOR_RE.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizeFontFamily(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[;{}<>\\]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Returns a safe CSS `background` value for React inline styles.
 * Accepts safe hex colors, safe CSS gradients, or `url("...") ...` where the URL
 * passes `sanitizeImageUrl`.
 */
export function sanitizeCssBackground(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (HEX_COLOR_RE.test(trimmed)) return trimmed;

  const urlMatch = trimmed.match(/^url\(\s*(['"]?)([^'")]+)\1\s*\)(.*)$/i);
  if (urlMatch) {
    const safeUrl = sanitizeImageUrl(urlMatch[2]);
    if (!safeUrl) return undefined;
    const tail = (urlMatch[3] || '').trim();
    const safeTail = /^[a-zA-Z0-9\s/%.,-]*$/.test(tail) ? tail : 'center/cover no-repeat';
    return `url("${safeUrl}") ${safeTail}`.trim();
  }

  if (
    SAFE_GRADIENT_RE.test(trimmed) &&
    !/url\s*\(|expression\s*\(|javascript:/i.test(trimmed)
  ) {
    return trimmed;
  }

  return undefined;
}
