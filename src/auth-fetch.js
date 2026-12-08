const RECOVERY_EVENT = 'bwm:auth-refresh-state';
const DEFAULT_RECOVERY_NOTICE_TIMEOUT_MS = 20000;

function notify(state) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(RECOVERY_EVENT, { detail: { state } }));
  } catch {
    // Auth must remain functional if a browser does not support CustomEvent.
  }
}

function isRefreshRequest(input) {
  try {
    const rawUrl = typeof input === 'string' ? input : input?.url || String(input);
    const url = new URL(rawUrl, typeof location !== 'undefined' ? location.href : 'http://localhost');
    return url.pathname.endsWith('/auth/v1/token') && url.searchParams.get('grant_type') === 'refresh_token';
  } catch {
    return false;
  }
}

async function isConcurrentRefreshConflict(response) {
  if (response.status !== 409) return false;
  try {
    const body = await response.clone().json();
    const code = String(body?.code || body?.error_code || '').toLowerCase();
    const message = String(body?.message || body?.msg || body?.error_description || '');
    return code === 'conflict' || /too many concurrent token refresh requests/i.test(message);
  } catch {
    return false;
  }
}

/**
 * Supabase Auth can reject a refresh request with a 429 before evaluating the
 * refresh token. Convert only transient refresh-grant failures into a retryable
 * 503 so the SDK can back off without deleting the saved session.
 *
 * Recovery notices are cleared after a quiet period when the SDK does not
 * make another refresh attempt, and immediately after a successful refresh.
 */
export function createAuthFetch(fetchImpl = globalThis.fetch, options = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required.');
  const configuredTimeout = Number(options.recoveryTimeoutMs);
  const recoveryTimeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout >= 0
    ? configuredTimeout
    : DEFAULT_RECOVERY_NOTICE_TIMEOUT_MS;
  const onRecoveryState = typeof options.onRecoveryState === 'function' ? options.onRecoveryState : null;
  let recovering = false;
  let recoveryTimer = null;

  const emitRecoveryState = state => {
    notify(state);
    try {
      onRecoveryState?.(state);
    } catch {
      // Observability callbacks must never interrupt authentication.
    }
  };

  const clearRecoveryTimer = () => {
    if (recoveryTimer !== null) {
      clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
  };

  return async function authSafeFetch(input, init) {
    const refreshRequest = isRefreshRequest(input);
    const response = await fetchImpl(input, init);
    if (!refreshRequest) return response;

    const retryable = response.status === 408 ||
      response.status === 429 ||
      await isConcurrentRefreshConflict(response);

    if (retryable) {
      if (!recovering) {
        recovering = true;
        emitRecoveryState('recovering');
      }
      clearRecoveryTimer();
      recoveryTimer = setTimeout(() => {
        recovering = false;
        recoveryTimer = null;
        emitRecoveryState('idle');
      }, recoveryTimeoutMs);
      // Node-based tests should not wait for this browser-facing UI timeout.
      recoveryTimer?.unref?.();

      const headers = new Headers(response.headers);
      headers.set('content-type', 'application/json');
      return new Response(
        JSON.stringify({ message: 'Temporary authentication refresh failure. The saved session is being retained while refresh retries.' }),
        { status: 503, statusText: 'Service Unavailable', headers }
      );
    }

    if (recovering && response.ok) {
      clearRecoveryTimer();
      recovering = false;
      emitRecoveryState('recovered');
    }
    return response;
  };
}

export { RECOVERY_EVENT };
