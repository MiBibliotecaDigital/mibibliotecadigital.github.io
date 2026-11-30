import { withSupabase } from "npm:@supabase/server@1";

const origin = Deno.env.get("APP_ORIGIN") ?? "https://mibibliotecadigital.github.io";
const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Vary": "Origin"
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

function readPublishableKey(): string {
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.default === "string" && parsed.default) return parsed.default;
      const first = Object.values(parsed ?? {}).find((value) => typeof value === "string" && value);
      if (typeof first === "string") return first;
    } catch { return raw; }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("");
}

const defaultAccessMessage = (status: string) =>
  status === "paused"
    ? "Tu cuenta está pausada temporalmente. Comunicate con la administración de la biblioteca para obtener más información."
    : "Tu cuenta se encuentra suspendida. Comunicate con la administración de la biblioteca para obtener más información.";

export default {
  fetch: withSupabase({ auth: "none" }, async (request, ctx) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

    try {
      const body = await request.json();
      const identifier = String(body?.identifier ?? body?.username ?? "").trim().toLowerCase();
      const password = String(body?.password ?? "");
      const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier);
      const validUsername = /^[a-z0-9._-]{3,32}$/.test(identifier);
      if ((!validEmail && !validUsername) || password.length < 8 || password.length > 128) {
        return json({ error: "Usuario o contraseña incorrectos." }, 400);
      }

      const url = Deno.env.get("SUPABASE_URL");
      const publishableKey = readPublishableKey();
      if (!url || !publishableKey) return json({ error: "Servicio de autenticación no configurado." }, 503);

      // Privileged client is server-side only and never returned to the browser.
      const admin = ctx.supabaseAdmin;
      if (!admin) return json({ error: "Servicio de autenticación no configurado." }, 503);

      const ip = request.headers.get("CF-Connecting-IP") ||
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const attemptKey = await sha256(identifier + "|" + ip);
      const { data: allowed, error: rateError } = await admin.rpc("consume_username_login_attempt", {
        p_key_hash: attemptKey
      });
      if (rateError) {
        console.error("username-login rate limit failed", rateError);
        return json({ error: "No se pudo validar el usuario." }, 503);
      }
      if (allowed !== true) return json({ error: "Demasiados intentos. Probá nuevamente en 15 minutos." }, 429);

      const { data: identities, error: identityError } = await admin.rpc("resolve_login_identity", {
        p_identifier: identifier
      });
      if (identityError) {
        console.error("username-login identity lookup failed", identityError);
        return json({ error: "No se pudo validar el usuario." }, 503);
      }
      const identity = Array.isArray(identities) ? identities[0] : null;
      if (!identity?.user_id || !identity?.email) {
        return json({ error: "Usuario o contraseña incorrectos." }, 400);
      }

      // Verify the password before disclosing the account's paused/suspended state.
      const authResponse = await fetch(url.replace(/\/+$/, "") + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: identity.email, password })
      });
      if (!authResponse.ok) return json({ error: "Usuario o contraseña incorrectos." }, 400);

      const authSession = await authResponse.json();
      if (!authSession?.access_token || !authSession?.refresh_token || !authSession?.user?.id) {
        console.error("username-login received an incomplete Auth session");
        return json({ error: "No se pudo iniciar sesión." }, 502);
      }
      if (authSession.user.id !== identity.user_id) {
        await admin.rpc("revoke_user_sessions", { p_user_id: identity.user_id });
        return json({ error: "Usuario o contraseña incorrectos." }, 400);
      }

      await admin.rpc("clear_username_login_attempt", { p_key_hash: attemptKey });

      // Re-check after password verification to close a race with an admin changing access.
      const { data: currentRows, error: currentError } = await admin.rpc("resolve_login_identity", {
        p_identifier: identifier
      });
      if (currentError) {
        console.error("username-login post-auth identity check failed", currentError);
        await admin.rpc("revoke_user_sessions", { p_user_id: identity.user_id });
        return json({ error: "No se pudo completar la validación de la cuenta." }, 503);
      }

      const current = Array.isArray(currentRows) ? currentRows[0] : null;
      if (!current || current.user_id !== identity.user_id) {
        await admin.rpc("revoke_user_sessions", { p_user_id: identity.user_id });
        return json({ error: "Usuario o contraseña incorrectos." }, 400);
      }

      if (current.status !== "active") {
        const { error: revokeError } = await admin.rpc("revoke_user_sessions", {
          p_user_id: current.user_id
        });
        if (revokeError) {
          console.error("username-login blocked-session revocation failed", revokeError);
          return json({ error: "No se pudo completar el bloqueo de la cuenta. Intentá nuevamente." }, 503);
        }
        return json({
          blocked: true,
          status: current.status,
          message: String(current.access_message || "").trim().slice(0, 1000) || defaultAccessMessage(current.status)
        });
      }

      return json(authSession);
    } catch (error) {
      console.error("username-login failure", error);
      return json({ error: "No se pudo iniciar sesión." }, 500);
    }
  })
};
