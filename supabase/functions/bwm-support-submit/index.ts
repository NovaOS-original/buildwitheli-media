import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const SITE_ORIGIN = "https://novaos-original.github.io";
const MAX_BODY_BYTES = 8192;
const CATEGORIES = new Set([
  "ACCOUNT", "CREATOR", "CONTENT", "COPYRIGHT",
  "PRIVACY", "TECHNICAL", "OTHER",
]);

function responseHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Vary": "Origin",
  });
  if (origin === SITE_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", SITE_ORIGIN);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, x-client-info, content-type");
    headers.set("Access-Control-Max-Age", "600");
  }
  return headers;
}

function reply(origin: string | null, status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders(origin) });
}

async function readJsonLimited(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.body) return null;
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
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .trim()
    .slice(0, max);
}

async function hmacFingerprint(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    if (origin !== SITE_ORIGIN) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: responseHeaders(origin) });
  }
  if (request.method !== "POST") {
    return reply(origin, 405, { error: "Method not allowed." });
  }
  if (origin !== SITE_ORIGIN) {
    return reply(null, 403, { error: "Request origin is not allowed." });
  }
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return reply(origin, 415, { error: "Content-Type must be application/json." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    console.error("bwm-support-submit missing server-side configuration");
    return reply(origin, 503, { error: "Support is temporarily unavailable. Please try again later." });
  }

  const body = await readJsonLimited(request);
  if (!body) return reply(origin, 400, { error: "The request is invalid or too large." });

  // A filled honeypot receives a generic success response and is never stored.
  if (clean(body.website, 200)) return reply(origin, 202, { ok: true });

  const name = clean(body.name, 80);
  const email = clean(body.email, 254).toLowerCase();
  const category = clean(body.category, 20);
  const message = clean(body.message, 5000);

  if (
    name.length < 2 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ||
    !CATEGORIES.has(category) ||
    message.length < 10
  ) {
    return reply(origin, 400, { error: "Please check your name, email, category and message." });
  }

  const address =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  const fingerprint = await hmacFingerprint(serviceKey, address);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: allowed, error: limitError } = await admin.rpc(
      "bwm_allow_support_request",
      { p_fingerprint: fingerprint },
    );

    if (limitError) {
      console.error("bwm-support-submit rate limiter unavailable", limitError.code || "database_error");
      return reply(origin, 503, { error: "Support is temporarily unavailable. Please try again later." });
    }
    if (allowed !== true) {
      return reply(origin, 429, { error: "Too many support requests. Please try again later." });
    }

    const { error: insertError } = await admin.from("bwm_support_requests").insert({
      name,
      email,
      category,
      message,
      status: "OPEN",
    });

    if (insertError) {
      console.error("bwm-support-submit could not save request", insertError.code || "database_error");
      return reply(origin, 503, { error: "Your request could not be saved. Please try again later." });
    }

    return reply(origin, 201, { ok: true });
  } catch {
    console.error("bwm-support-submit failed unexpectedly");
    return reply(origin, 503, { error: "Support is temporarily unavailable. Please try again later." });
  }
});
