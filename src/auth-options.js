import { navigatorLock } from '@supabase/auth-js';

function supportsNavigatorLocks() {
  return typeof globalThis.navigator !== 'undefined'
    && typeof globalThis.navigator.locks?.request === 'function';
}

/**
 * Browser auth defaults for BUILDWITHELI MEDIA.
 *
 * Supabase JS 2.119.0 defaults to lockless cross-tab coordination. The site
 * has multiple long-lived creator/admin tabs, and its Auth rate-limit is
 * being hit by simultaneous refresh bursts. Where the Web Locks API exists,
 * serialize auth operations using the SDK's supported v2 legacy lock path.
 * This option is deprecated for a future v3 migration, but remains supported
 * in the pinned v2 SDK. Use an unbounded wait for ordinary auth operations;
 * the auto-refresh tick uses its own immediate lock attempt and skips if busy.
 */
export function createBrowserAuthOptions({ useNavigatorLock = supportsNavigatorLocks() } = {}) {
  return {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    // GitHub Pages shares one origin and localStorage across repository paths.
    storageKey: 'bwm-media-auth-v1',
    ...(useNavigatorLock ? { lock: navigatorLock, lockAcquireTimeout: -1 } : {})
  };
}
