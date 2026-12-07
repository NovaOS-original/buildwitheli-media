/**
 * Browser auth defaults for BUILDWITHELI MEDIA.
 *
 * Do not provide a custom `lock` option here. Supabase JS 2.107+
 * uses single-flight coordination inside a tab and server-assisted
 * cross-tab refresh coordination by default. A custom lock opts into
 * the deprecated legacy auth-operation lock path.
 */
export function createBrowserAuthOptions() {
  return {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    // GitHub Pages shares one origin and localStorage across repository paths.
    storageKey: 'bwm-media-auth-v1'
  };
}
