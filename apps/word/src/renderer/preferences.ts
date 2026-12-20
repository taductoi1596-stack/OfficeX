/**
 * preferences.ts
 *
 * Loads and subscribes to shared OfficeX desktop preferences via electronAPI.preferences
 * and applies theme, accent, fontSize, autoSave, autoSaveInterval, spellCheck live in Word.
 */

export interface SharedPreferences {
  theme?: 'light' | 'dark' | 'system';
  accent?: string;
  fontSize?: number;
  autoSave?: boolean;
  autoSaveInterval?: number; // seconds or ms
  spellCheck?: boolean;
  language?: string;
}

export function applySharedPreferences(
  prefs: SharedPreferences,
  handlers: {
    onTheme?: (isDark: boolean) => void;
    onAccent?: (color: string) => void;
    onFontSize?: (size: number) => void;
    onAutoSave?: (enabled: boolean, intervalMs?: number) => void;
    onSpellCheck?: (enabled: boolean) => void;
  }
) {
  if (!prefs || typeof prefs !== 'object') return;

  if (prefs.theme && handlers.onTheme) {
    const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const isDark = prefs.theme === 'dark' || (prefs.theme === 'system' && prefersDark);
    handlers.onTheme(isDark);
  }

  if (prefs.accent && handlers.onAccent) {
    handlers.onAccent(prefs.accent);
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--officex-accent', prefs.accent);
    }
  }

  if (typeof prefs.fontSize === 'number' && prefs.fontSize > 0 && handlers.onFontSize) {
    handlers.onFontSize(prefs.fontSize);
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--officex-font-size', `${prefs.fontSize}px`);
    }
  }

  if (typeof prefs.autoSave === 'boolean' && handlers.onAutoSave) {
    const rawInterval = prefs.autoSaveInterval;
    const intervalMs = typeof rawInterval === 'number' && rawInterval > 0
      ? (rawInterval < 1000 ? rawInterval * 1000 : rawInterval)
      : undefined;
    handlers.onAutoSave(prefs.autoSave, intervalMs);
  }

  if (typeof prefs.spellCheck === 'boolean' && handlers.onSpellCheck) {
    handlers.onSpellCheck(prefs.spellCheck);
  }
}

export async function loadAndSubscribePreferences(
  onUpdate: (prefs: SharedPreferences) => void,
  options?: { isDisposed?: () => boolean }
): Promise<() => void> {
  const prefApi = (window as any)?.electronAPI?.preferences;
  if (!prefApi) return () => {};

  let localDisposed = false;
  const checkDisposed = () => localDisposed || Boolean(options?.isDisposed?.());

  try {
    const initial = await prefApi.get?.();
    if (!checkDisposed() && initial && typeof initial === 'object') {
      onUpdate(initial);
    }
  } catch {}

  if (checkDisposed()) return () => {};

  const handler = (next: SharedPreferences) => {
    if (!checkDisposed()) onUpdate(next);
  };
  const unsub =
    prefApi.onChange?.(handler) ||
    prefApi.onChanged?.(handler);

  if (checkDisposed()) {
    if (typeof unsub === 'function') unsub();
    return () => {};
  }

  return () => {
    localDisposed = true;
    if (typeof unsub === 'function') unsub();
  };
}
