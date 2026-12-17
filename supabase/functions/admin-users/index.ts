import { withSupabase } from "npm:@supabase/server@1";

const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store" }
  });

const normalizeUsername = (value: unknown) => {
  const username = String(value ?? "").trim().toLowerCase();
  return username || null;
};
const validUsername = (value: string | null) =>
  value === null || /^[a-z0-9._-]{3,32}$/.test(value);

const allowedRoles = ["student", "teacher", "editor", "admin", "institutional_librarian"];
const normalizeRoles = (value: unknown, legacy = "student"): string[] | null => {
  const raw = Array.isArray(value) ? value : [value ?? legacy];
  const roles = [...new Set(raw.map((item) => String(item ?? "").trim().toLowerCase()))];
  if (!roles.length || roles.some((item) => !allowedRoles.includes(item))) return null;
  return roles;
};
const primaryRole = (roles: string[]) =>
  ["admin", "editor", "teacher", "institutional_librarian", "student"].find((role) => roles.includes(role)) || "student";

export default {
  fetch: withSupabase({ auth: "user" }, async (request, ctx) => {
    try {
      const caller = ctx.supabase;
      const admin = ctx.supabaseAdmin;
      const actorId = ctx.userClaims?.id;
      if (!caller || !admin || !actorId) {
        return json({ error: "No se pudo validar la sesión." }, 401);
      }

      const { data: validSession, error: sessionError } = await caller.rpc("is_current_session_active");
      if (sessionError || validSession !== true) {
        return json({ error: "La sesión ya no está activa. Volvé a iniciar sesión." }, 401);
      }

      const { data: actor, error: actorError } = await caller
        .from("profiles")
        .select("id,status")
        .eq("id", actorId)
        .maybeSingle();

      if (actorError) {
        console.error("admin-users actor profile read failed", actorError);
        return json({ error: "No se pudo verificar el perfil administrador." }, 502);
      }

      const { data: isAdmin, error: roleError } = await caller.rpc("has_app_role", {
        p_role: "admin"
      });
      if (roleError || isAdmin !== true || actor?.status !== "active") {
        return json({ error: "Se requiere una cuenta administradora activa." }, 403);
      }

      const body = await request.json();
      const action = String(body?.action ?? "");

      if (action === "list") {
        const { data: profiles, error } = await caller.rpc("admin_list_profiles");
        if (error) {
          console.error("admin-users secure profile list failed", error);
          return json({ error: error.message || "No se pudo cargar la lista de usuarios." }, 502);
        }

        const profileRows = profiles ?? [];
        const ids = profileRows.map((profile) => profile.id);
        const { data: roleRows, error: rolesError } = ids.length
          ? await caller.from("profile_roles").select("user_id,role").in("user_id", ids)
          : { data: [], error: null };

        if (rolesError) {
          console.error("admin-users role list failed", rolesError);
          return json({ error: "No se pudieron cargar los roles asignados." }, 502);
        }

        const byUser = new Map<string, string[]>();
        for (const row of roleRows ?? []) {
          const current = byUser.get(row.user_id) ?? [];
          current.push(row.role);
          byUser.set(row.user_id, current);
        }

        return json({
          users: profileRows.map((profile) => {
            const roles = byUser.get(profile.id) ?? [profile.role === "reader" ? "student" : profile.role];
            return {
              id: profile.id,
              name: profile.full_name || "",
              username: profile.username || "",
              email: profile.email || "",
              role: primaryRole(roles),
              roles,
              status: profile.status,
              access_message: profile.access_message || ""
            };
          })
        });
      }

      if (action === "create") {
        const fullName = String(body?.fullName ?? "").trim().slice(0, 120);
        const email = String(body?.email ?? "").trim().toLowerCase();
        const password = String(body?.password ?? "");
        const username = normalizeUsername(body?.username);
        const roles = normalizeRoles(body?.roles, String(body?.role ?? "student"));
        const status = String(body?.status ?? "active");
        const accessMessage = String(body?.accessMessage ?? "").trim().slice(0, 1000);

        if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            password.length < 8 || password.length > 128 ||
            !validUsername(username) || !roles ||
            !["active", "paused", "suspended"].includes(status)) {
          return json({ error: "Revisá nombre, email, username, contraseña, roles y estado." }, 400);
        }

        const { data: created, error: createError } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName }
        });
        if (createError || !created.user) {
          return json({ error: createError?.message || "No se pudo crear el usuario." }, 400);
        }

        const { error: profileError } = await caller.rpc("admin_manage_profile_roles", {
          p_user_id: created.user.id,
          p_full_name: fullName,
          p_username: username,
          p_roles: roles,
          p_status: status,
          p_update_username: true,
          p_access_message: accessMessage
        });

        if (profileError) {
          await admin.auth.admin.deleteUser(created.user.id);
          return json({ error: profileError.message }, 400);
        }

        return json({
          ok: true,
          user: { id: created.user.id, email, username, role: primaryRole(roles), roles }
        }, 201);
      }

      if (action === "update") {
        const userId = String(body?.userId ?? "");
        if (!/^[0-9a-f-]{36}$/i.test(userId)) {
          return json({ error: "Usuario inválido." }, 400);
        }

        let roles: string[] | null = null;
        if (body.roles !== undefined || body.role !== undefined) {
          roles = normalizeRoles(body.roles, String(body.role ?? ""));
        } else {
          const { data: currentRows, error: currentError } = await caller
            .from("profile_roles")
            .select("role")
            .eq("user_id", userId);
          if (currentError) return json({ error: "No se pudieron recuperar los roles actuales." }, 502);
          roles = (currentRows ?? []).map((row) => row.role);
        }
        if (!roles?.length || roles.some((role) => !allowedRoles.includes(role))) {
          return json({ error: "Seleccioná al menos un rol válido." }, 400);
        }

        const { data: updated, error } = await caller.rpc("admin_manage_profile_roles", {
          p_user_id: userId,
          p_full_name: body.fullName === undefined ? null : String(body.fullName).trim().slice(0, 120),
          p_username: body.username === undefined ? null : normalizeUsername(body.username),
          p_roles: roles,
          p_status: body.status === undefined ? null : String(body.status),
          p_update_username: body.username !== undefined,
          p_access_message: body.accessMessage === undefined ? null : String(body.accessMessage).trim().slice(0, 1000)
        });
        if (error) {
          console.error("admin-users profile update failed", error);
          return json({ error: error.message }, 400);
        }
        return json({ ok: true, profile: updated, role: primaryRole(roles), roles });
      }

      if (action === "delete") {
        const userId = String(body?.userId ?? "");
        if (!/^[0-9a-f-]{36}$/i.test(userId)) {
          return json({ error: "Usuario inválido." }, 400);
        }
        const { error: guardError } = await caller.rpc("admin_assert_user_deletable", {
          p_user_id: userId
        });
        if (guardError) return json({ error: guardError.message }, 400);

        const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
        if (deleteError) return json({ error: deleteError.message }, 400);
        return json({ ok: true });
      }

      return json({ error: "Acción desconocida." }, 400);
    } catch (error) {
      console.error("admin-users failure", error);
      return json({
        error: error instanceof Error ? error.message : "Error interno del servidor."
      }, 500);
    }
  })
};
