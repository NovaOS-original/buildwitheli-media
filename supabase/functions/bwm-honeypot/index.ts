import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const DECOY_KEY = "bwm_live_8e2c7f4a91d3b6e0c5a8f21d74b9c603";
const SITE_ORIGIN = "https://novaos-original.github.io";
const MAX_BODY_BYTES = 8192;

function headers(origin: string | null): HeadersInit {
  const result: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
  };
  if (origin === SITE_ORIGIN) {
    result["Access-Control-Allow-Origin"] = SITE_ORIGIN;
    result["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    result["Access-Control-Allow-Headers"] = "content-type, apikey, authorization";
  }
  return result;
}

function reply(origin: string | null, status = 404): Response {
  return new Response(JSON.stringify({ error: "Not found" }), {
    status,
    headers: headers(origin),
  });
}

function cleanText(value: string | null, maxLength: number): string | null {
  if (!value) return null;
  return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, maxLength) || null;
}

function safePath(pathname: string): string {
  const base = "/functions/v1/bwm-honeypot";
  const suffix = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  const safe = suffix.replace(/[^A-Za-z0-9/_\-.]/g, "_").slice(0, 180);
  return safe || "/";
}

function getReferrerHost(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase().replace(/[^a-z0-9.\-]/g, "").slice(0, 120) || null;
  } catch {
    return null;
  }
}

async function readBodyProbe(request: Request): Promise<{ size: number; matched: boolean }> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) {
    try { await request.body?.cancel(); } catch { /* Ignore cancellation errors. */ }
    return { size: MAX_BODY_BYTES, matched: false };
  }
  if (!request.body) return { size: 0, matched: false };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return { size: MAX_BODY_BYTES, matched: false };
      }
      chunks.push(value);
    }
  } catch {
    return { size: Math.min(size, MAX_BODY_BYTES), matched: false };
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // The body is inspected in memory only. Its contents are never persisted or logged.
  return { size, matched: new TextDecoder().decode(body).includes(DECOY_KEY) };
}

async function fingerprint(secret: string, address: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(address));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: headers(origin) });
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return reply(origin, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    console.error("bwm-honeypot is missing its server-side Supabase configuration");
    return reply(origin, 404);
  }

  try {
    const url = new URL(request.url);
    const hasAuthorization = request.headers.has("authorization");
    const apikey = request.headers.get("apikey");
    const authorization = request.headers.get("authorization") || "";
    let bodySize = 0;
    let bodyMatched = false;

    if (request.method === "POST") {
      const body = await readBodyProbe(request);
      bodySize = body.size;
      bodyMatched = body.matched;
    }

    const queryMatched = Array.from(url.searchParams.values()).some((value) => value === DECOY_KEY);
    const decoyMatched =
      apikey === DECOY_KEY ||
      authorization === "Bearer " + DECOY_KEY ||
      bodyMatched ||
      queryMatched;

    const address =
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const sourceFingerprint = await fingerprint(serviceKey, address);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await admin.rpc("bwm_record_security_event", {
      p_event_type: decoyMatched ? "decoy_key_used" : "decoy_endpoint_hit",
      p_request_path: safePath(url.pathname),
      p_request_method: request.method,
      p_source_fingerprint: sourceFingerprint,
      p_user_agent: cleanText(request.headers.get("user-agent"), 200),
      p_referrer_host: getReferrerHost(request.headers.get("referer")),
      p_has_authorization_header: hasAuthorization,
      p_has_apikey_header: request.headers.has("apikey"),
      p_decoy_key_matched: decoyMatched,
      p_body_size: bodySize,
    });

    if (error) {
      // Never log request headers, bodies, IP addresses, or credential values.
      console.error("bwm-honeypot event write failed", error.code || "database_error");
    }
  } catch {
    console.error("bwm-honeypot request processing failed");
  }

  // Keep the endpoint indistinguishable from a nonexistent internal route.
  return reply(origin, 404);
});
