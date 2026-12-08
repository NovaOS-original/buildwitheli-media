const RECOVERY_EVENT = 'bwm:auth-refresh-state';
const DEFAULT_RECOVERY_NOTICE_TIMEOUT_MS = 20000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60000;
const DEFAULT_COOLDOWN_STORAGE_KEY = 'bwm-media-auth-refresh-cooldown-until-v1';
const memoryCooldowns = new Map();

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

function readSharedCooldown(key) {
  let until = memoryCooldowns.get(key) || 0;
  try {
    const stored = Number(globalThis.localStorage?.getItem(key) || 0);
    if (Number.isFinite(stored)) until = Math.max(until, stored);
  } catch {
    // Storage may be unavailable in private browsing or restricted contexts.
  }

  if (until <= Date.now()) {
    memoryCooldowns.delete(key);
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // The in-memory fallback is still sufficient for this client instance.
    }
    return 0;
  }

  memoryCooldowns.set(key, until);
  return until;
}

function writeSharedCooldown(key, until) {
  const current = readSharedCooldown(key);
  const next = Math.max(current, until);
  memoryCooldowns.set(key, next);
  try {
    globalThis.localStorage?.setItem(key, String(next));
  } catch {
    // Fall back to a per-page cooldown if storage cannot be written.
  }
  return next;
}

function retryAfterMs(response, fallbackMs) {
  const header = response.headers.get('retry-after');
  if (!header) return fallbackMs;

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.max(fallbackMs, seconds * 1000);
  }

  const retryAt = Date.parse(header);
  if (Number.isFinite(retryAt)) {
    return Math.max(fallbackMs, retryAt - Date.now());
  }
  return fallbackMs;
}

function makeRetryableResponse(headersSource, delayMs) {
  const headers = new Headers(headersSource || undefined);
  headers.set('content-type', 'application/json');
  headers.set('retry-after', String(Math.max(1, Math.ceil(delayMs / 1000))));
  return new Response(
    JSON.stringify({ message: 'Temporary authentication refresh failure. The saved session is being retained while refresh retries.' }),
    { status: 503, statusText: 'Service Unavailable', headers }
  );
}

/**
 * Preserve sessions when Supabase Auth temporarily rate-limits refresh grants.
 *
 * A 429 starts a shared per-origin cooldown. Other tabs running this app read
 * the same localStorage deadline and avoid sending more refresh requests while
 * the token bucket refills. When localStorage is unavailable, the cooldown is
 * still enforced in this page. The original session is never cleared here.
 */
export function createAuthFetch(fetchImpl = globalThis.fetch, options = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required.');

  const configuredTimeout = Number(options.recoveryTimeoutMs);
  const recoveryTimeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout >= 0
    ? configuredTimeout
    : DEFAULT_RECOVERY_NOTICE_TIMEOUT_MS;
  const configuredCooldown = Number(options.rateLimitCooldownMs);
  const rateLimitCooldownMs = Number.isFinite(configuredCooldown) && configuredCooldown >= 0
    ? configuredCooldown
    : DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  const cooldownStorageKey = typeof options.cooldownStorageKey === 'string' && options.cooldownStorageKey
    ? options.cooldownStorageKey
    : DEFAULT_COOLDOWN_STORAGE_KEY;
  const onRecoveryState = typeof options.onRecoveryState === 'function' ? options.onRecoveryState : null;

  let recovering = false;
  let recoveryTimer = null;
  let recoveryDeadline = 0;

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

  const beginRecovery = delayMs => {
    const deadline = Date.now() + Math.max(0, delayMs);
    if (!recovering) {
      recovering = true;
      emitRecoveryState('recovering');
    }

    // Do not keep extending the notice for locally suppressed retry attempts.
    if (recoveryTimer !== null && recoveryDeadline >= deadline) return;

    clearRecoveryTimer();
    recoveryDeadline = deadline;
    recoveryTimer = setTimeout(() => {
      recovering = false;
      recoveryTimer = null;
      recoveryDeadline = 0;
      emitRecoveryState('idle');
    }, Math.max(0, delayMs));
    // Node-based tests should not wait for this browser-facing UI timeout.
    recoveryTimer?.unref?.();
  };

  return async function authSafeFetch(input, init) {
    const refreshRequest = isRefreshRequest(input);

    if (refreshRequest) {
      const cooldownUntil = readSharedCooldown(cooldownStorageKey);
      const remainingMs = cooldownUntil - Date.now();
      if (remainingMs > 0) {
        beginRecovery(remainingMs);
        return makeRetryableResponse(null, remainingMs);
      }
    }

    const response = await fetchImpl(input, init);
    if (!refreshRequest) return response;

    if (response.status === 429) {
      const delayMs = retryAfterMs(response, rateLimitCooldownMs);
      const cooldownUntil = writeSharedCooldown(cooldownStorageKey, Date.now() + delayMs);
      beginRecovery(cooldownUntil - Date.now());
      return makeRetryableResponse(response.headers, cooldownUntil - Date.now());
    }

    const retryable = response.status === 408 || await isConcurrentRefreshConflict(response);
    if (retryable) {
      beginRecovery(recoveryTimeoutMs);
      return makeRetryableResponse(response.headers, recoveryTimeoutMs);
    }

    if (recovering && response.ok) {
      clearRecoveryTimer();
      recovering = false;
      recoveryDeadline = 0;
      emitRecoveryState('recovered');
    }
    return response;
  };
}

export { RECOVERY_EVENT };
