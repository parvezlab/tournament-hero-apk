export const APP_NAME = 'Tournament Hero';
export const APP_VERSION = '1.0.0';
export const DEFAULT_LIVE_APP_URL =
  'https://ais-pre-sgjahlwpubzyelkxyhubpe-160309078995.asia-southeast1.run.app';
export const LIVE_APP_URL_STORAGE_KEY = 'app_live_url';
export const AUTO_SYNC_STORAGE_KEY = 'auto_sync_enabled';
export const LAST_UPDATE_CHECK_KEY = 'app_last_update_check';
export const ALLOW_APP_RELOAD_KEY = 'allow_app_reload';

export function normalizeLiveUrl(input: string): string | null {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname);
  } catch {
    return null;
  }
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (!cap) return false;
  try {
    return typeof cap.isNativePlatform === 'function' ? Boolean(cap.isNativePlatform()) : false;
  } catch {
    return false;
  }
}
