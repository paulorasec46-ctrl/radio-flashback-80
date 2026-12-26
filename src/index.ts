import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSession,
  deleteSessionByHash,
  getSessionUser,
  hashPassword,
  isAdminEmail,
  pruneExpiredSessions,
  verifyPassword,
  type AuthenticatedUser,
} from "./auth";
import { CURATED_STATIONS, type RadioStation } from "./stations";
import { getAppBranding, getStudioStationCard, handleStudioRoute } from "./studio";
export { RadioStudioDO } from "./studio-do";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

async function parseJsonBody<T>(request: Request): Promise<T | null> {
  try {
    const text = await request.text();
    if (text.length > 16_384) {
      return null;
    }
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function isValidStreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host.endsWith(".local")) {
      return false;
    }
    return rawUrl.length <= 500;
  } catch {
    return false;
  }
}

async function requireAdmin(
  request: Request,
  env: Env,
): Promise<{ user: AuthenticatedUser } | Response> {
  const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
  if (!session) {
    return jsonResponse({ error: "Faça login com a conta de administrador." }, 401);
  }
  if (!session.user.isAdmin) {
    return jsonResponse({ error: "Acesso restrito ao administrador da rádio." }, 403);
  }
  return { user: session.user };
}

async function handleApiRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  console.log(JSON.stringify({ message: "api_request", method, path }));

  if (path === "/api/health" && method === "GET") {
    return jsonResponse({
      ok: true,
      service: "radio-flashback-80",
      stationsCount: CURATED_STATIONS.length,
    });
  }

  if (path.startsWith("/api/studio/") || path.startsWith("/api/admin/studio/")) {
    const studioRes = await handleStudioRoute(request, env, requireAdmin);
    if (studioRes) return studioRes;
  }

  // --- AUTH ---
  if (path === "/api/auth/me" && method === "GET") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    return jsonResponse({ user: session ? session.user : null });
  }

  if (path === "/api/auth/register" && method === "POST") {
    const body = await parseJsonBody<{ name?: string; email?: string; password?: string }>(request);
    if (!body) {
      return jsonResponse({ error: "Dados inválidos na requisição." }, 400);
    }

    const name = (body.name ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";

    if (name.length < 2 || name.length > 40) {
      return jsonResponse({ error: "Informe seu nome (entre 2 e 40 caracteres)." }, 400);
    }
    if (!EMAIL_PATTERN.test(email) || email.length > 120) {
      return jsonResponse({ error: "Informe um e-mail válido." }, 400);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonResponse({ error: "A senha precisa ter pelo menos 6 caracteres." }, 400);
    }

    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?1 LIMIT 1")
      .bind(email)
      .first<{ id: string }>();

    if (existing) {
      return jsonResponse({ error: "Já existe uma conta cadastrada com este e-mail." }, 409);
    }

    const userId = crypto.randomUUID();
    const { hashHex, saltHex } = await hashPassword(password);

    await env.DB.prepare(
      "INSERT INTO users (id, name, email, password_hash, password_salt) VALUES (?1, ?2, ?3, ?4, ?5)",
    )
      .bind(userId, name, email, hashHex, saltHex)
      .run();

    const { token } = await createSession(env.DB, userId);
    ctx.waitUntil(pruneExpiredSessions(env.DB));

    return jsonResponse(
      {
        user: {
          id: userId,
          name,
          email,
          lastStationId: null,
          createdAt: new Date().toISOString(),
          isAdmin: isAdminEmail(email, env.ADMIN_EMAIL),
        },
      },
      201,
      { "Set-Cookie": buildSessionCookie(token, request.url) },
    );
  }

  if (path === "/api/auth/login" && method === "POST") {
    const body = await parseJsonBody<{ email?: string; password?: string }>(request);
    if (!body) {
      return jsonResponse({ error: "Dados inválidos na requisição." }, 400);
    }

    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";

    if (!email || !password) {
      return jsonResponse({ error: "Preencha e-mail e senha para entrar." }, 400);
    }

    const userRow = await env.DB.prepare(
      "SELECT id, name, email, password_hash, password_salt, last_station_id, created_at FROM users WHERE email = ?1 LIMIT 1",
    )
      .bind(email)
      .first<{
        id: string;
        name: string;
        email: string;
        password_hash: string;
        password_salt: string;
        last_station_id: string | null;
        created_at: string;
      }>();

    if (!userRow) {
      return jsonResponse({ error: "E-mail ou senha incorretos." }, 401);
    }

    const valid = await verifyPassword(password, userRow.password_hash, userRow.password_salt);
    if (!valid) {
      return jsonResponse({ error: "E-mail ou senha incorretos." }, 401);
    }

    const { token } = await createSession(env.DB, userRow.id);
    ctx.waitUntil(pruneExpiredSessions(env.DB));

    return jsonResponse(
      {
        user: {
          id: userRow.id,
          name: userRow.name,
          email: userRow.email,
          lastStationId: userRow.last_station_id,
          createdAt: userRow.created_at,
          isAdmin: isAdminEmail(userRow.email, env.ADMIN_EMAIL),
        },
      },
      200,
      { "Set-Cookie": buildSessionCookie(token, request.url) },
    );
  }

  if (path === "/api/auth/logout" && method === "POST") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (session) {
      await deleteSessionByHash(env.DB, session.tokenHash);
    }
    return jsonResponse(
      { ok: true },
      200,
      { "Set-Cookie": buildClearSessionCookie(request.url) },
    );
  }

  // --- STATIONS & FAVORITES ---
  if (path === "/api/stations" && method === "GET") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    let favoriteIds: string[] = [];
    let customStations: RadioStation[] = [];

    const [studioStation, branding, globalRes, hiddenRes] = await Promise.all([
      getStudioStationCard(env.DB),
      getAppBranding(env.DB),
      env.DB.prepare(
        "SELECT id, name, frequency, genre, tagline, origin, stream_url FROM global_stations ORDER BY created_at DESC",
      ).all<{
        id: string;
        name: string;
        frequency: string;
        genre: string;
        tagline: string;
        origin: string;
        stream_url: string;
      }>(),
      env.DB.prepare("SELECT station_id FROM hidden_stations").all<{ station_id: string }>(),
    ]);

    const hiddenSet = new Set((hiddenRes.results ?? []).map((r) => r.station_id));
    const visibleCurated = CURATED_STATIONS.filter((s) => !hiddenSet.has(s.id));

    const globalStations: RadioStation[] = (globalRes.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      frequency: r.frequency,
      genre: r.genre,
      tagline: r.tagline,
      origin: r.origin,
      streamUrl: r.stream_url,
    }));

    if (session) {
      const [favRes, customRes] = await Promise.all([
        env.DB.prepare("SELECT station_id FROM favorites WHERE user_id = ?1")
          .bind(session.user.id)
          .all<{ station_id: string }>(),
        env.DB.prepare(
          "SELECT id, name, tagline, frequency, stream_url FROM custom_stations WHERE user_id = ?1 ORDER BY created_at DESC",
        )
          .bind(session.user.id)
          .all<{
            id: string;
            name: string;
            tagline: string;
            frequency: string;
            stream_url: string;
          }>(),
      ]);

      favoriteIds = (favRes.results ?? []).map((r) => r.station_id);
      customStations = (customRes.results ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        tagline: r.tagline,
        frequency: r.frequency,
        genre: "Minha Estação",
        streamUrl: r.stream_url,
        origin: "Personalizada",
        isCustom: true,
      }));
    }

    const combinedStations = studioStation
      ? [studioStation, ...globalStations, ...visibleCurated, ...customStations]
      : [...globalStations, ...visibleCurated, ...customStations];

    return jsonResponse({
      stations: combinedStations,
      favorites: favoriteIds,
      lastStationId: session?.user.lastStationId ?? null,
      branding,
    });
  }

  if (path === "/api/me/last-station" && method === "PUT") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (!session) {
      return jsonResponse({ error: "Faça login para salvar sua estação." }, 401);
    }
    const body = await parseJsonBody<{ stationId?: string }>(request);
    const stationId = (body?.stationId ?? "").trim();
    if (!stationId || stationId.length > 80) {
      return jsonResponse({ error: "Estação inválida." }, 400);
    }

    await env.DB.prepare("UPDATE users SET last_station_id = ?1 WHERE id = ?2")
      .bind(stationId, session.user.id)
      .run();

    return jsonResponse({ ok: true, lastStationId: stationId });
  }

  if (path === "/api/favorites/toggle" && method === "POST") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (!session) {
      return jsonResponse({ error: "Entre na sua conta para salvar favoritas." }, 401);
    }
    const body = await parseJsonBody<{ stationId?: string }>(request);
    const stationId = (body?.stationId ?? "").trim();
    if (!stationId || stationId.length > 80) {
      return jsonResponse({ error: "Estação inválida." }, 400);
    }

    const exists = await env.DB.prepare(
      "SELECT 1 as ok FROM favorites WHERE user_id = ?1 AND station_id = ?2 LIMIT 1",
    )
      .bind(session.user.id, stationId)
      .first<{ ok: number }>();

    if (exists) {
      await env.DB.prepare("DELETE FROM favorites WHERE user_id = ?1 AND station_id = ?2")
        .bind(session.user.id, stationId)
        .run();
    } else {
      await env.DB.prepare("INSERT INTO favorites (user_id, station_id) VALUES (?1, ?2)")
        .bind(session.user.id, stationId)
        .run();
    }

    const favRes = await env.DB.prepare("SELECT station_id FROM favorites WHERE user_id = ?1")
      .bind(session.user.id)
      .all<{ station_id: string }>();

    return jsonResponse({
      favorited: !exists,
      favorites: (favRes.results ?? []).map((r) => r.station_id),
    });
  }

  if (path === "/api/stations/custom" && method === "POST") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (!session) {
      return jsonResponse({ error: "Entre na sua conta para adicionar uma estação." }, 401);
    }
    const body = await parseJsonBody<{
      name?: string;
      tagline?: string;
      frequency?: string;
      streamUrl?: string;
    }>(request);

    if (!body) {
      return jsonResponse({ error: "Dados inválidos." }, 400);
    }

    const name = (body.name ?? "").trim();
    const tagline = (body.tagline ?? "Estação adicionada pelo ouvinte").trim().slice(0, 90);
    const frequency = (body.frequency ?? "WEB FM").trim().slice(0, 12) || "WEB FM";
    const streamUrl = (body.streamUrl ?? "").trim();

    if (name.length < 2 || name.length > 48) {
      return jsonResponse({ error: "O nome da rádio precisa ter entre 2 e 48 caracteres." }, 400);
    }
    if (!isValidStreamUrl(streamUrl)) {
      return jsonResponse(
        { error: "Informe um link de streaming válido começando com https:// ou http://." },
        400,
      );
    }

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) as total FROM custom_stations WHERE user_id = ?1",
    )
      .bind(session.user.id)
      .first<{ total: number }>();

    if ((countRow?.total ?? 0) >= 12) {
      return jsonResponse({ error: "Limite de 12 estações personalizadas atingido." }, 400);
    }

    const stationId = `custom-${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO custom_stations (id, user_id, name, tagline, frequency, stream_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
      .bind(stationId, session.user.id, name, tagline, frequency, streamUrl)
      .run();

    const station: RadioStation = {
      id: stationId,
      name,
      tagline,
      frequency,
      genre: "Minha Estação",
      streamUrl,
      origin: "Personalizada",
      isCustom: true,
    };

    return jsonResponse({ station }, 201);
  }

  if (path.startsWith("/api/stations/custom/") && method === "DELETE") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (!session) {
      return jsonResponse({ error: "Não autenticado." }, 401);
    }
    const stationId = decodeURIComponent(path.slice("/api/stations/custom/".length));
    await env.DB.prepare("DELETE FROM custom_stations WHERE id = ?1 AND user_id = ?2")
      .bind(stationId, session.user.id)
      .run();
    await env.DB.prepare("DELETE FROM favorites WHERE station_id = ?1 AND user_id = ?2")
      .bind(stationId, session.user.id)
      .run();
    return jsonResponse({ ok: true });
  }

  // --- LISTENER MESSAGES (MURAL DOS OUVINTES) ---
  if (path === "/api/messages" && method === "GET") {
    const [msgRes, countRow] = await Promise.all([
      env.DB.prepare(
        "SELECT id, user_id, user_name, station_name, content, created_at FROM messages ORDER BY created_at DESC LIMIT 25",
      ).all<{
        id: string;
        user_id: string;
        user_name: string;
        station_name: string;
        content: string;
        created_at: string;
      }>(),
      env.DB.prepare("SELECT COUNT(*) as total FROM users").first<{ total: number }>(),
    ]);

    return jsonResponse({
      messages: (msgRes.results ?? []).map((m) => ({
        id: m.id,
        userId: m.user_id,
        userName: m.user_name,
        stationName: m.station_name,
        content: m.content,
        createdAt: m.created_at,
      })),
      listenersCount: countRow?.total ?? 0,
    });
  }

  if (path === "/api/messages" && method === "POST") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (!session) {
      return jsonResponse({ error: "Entre na sua conta para deixar um recado no mural." }, 401);
    }
    const body = await parseJsonBody<{ content?: string; stationName?: string }>(request);
    const content = (body?.content ?? "").trim();
    const stationName = (body?.stationName ?? "").trim().slice(0, 48);

    if (content.length < 2 || content.length > 220) {
      return jsonResponse({ error: "O recado precisa ter entre 2 e 220 caracteres." }, 400);
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await env.DB.prepare(
      "INSERT INTO messages (id, user_id, user_name, station_name, content, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
      .bind(id, session.user.id, session.user.name, stationName, content, createdAt)
      .run();

    return jsonResponse(
      {
        message: {
          id,
          userId: session.user.id,
          userName: session.user.name,
          stationName,
          content,
          createdAt,
        },
      },
      201,
    );
  }

  if (path.startsWith("/api/messages/") && method === "DELETE") {
    const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
    if (!session) {
      return jsonResponse({ error: "Não autenticado." }, 401);
    }
    const messageId = decodeURIComponent(path.slice("/api/messages/".length));
    if (session.user.isAdmin) {
      await env.DB.prepare("DELETE FROM messages WHERE id = ?1").bind(messageId).run();
    } else {
      await env.DB.prepare("DELETE FROM messages WHERE id = ?1 AND user_id = ?2")
        .bind(messageId, session.user.id)
        .run();
    }
    return jsonResponse({ ok: true });
  }

  // --- ADMIN ROUTES ---
  if (path === "/api/admin/overview" && method === "GET") {
    const auth = await requireAdmin(request, env);
    if (auth instanceof Response) return auth;

    const [usersRes, globalRes, hiddenRes, msgRes] = await Promise.all([
      env.DB.prepare(
        "SELECT id, name, email, last_station_id, created_at FROM users ORDER BY created_at DESC LIMIT 200",
      ).all<{
        id: string;
        name: string;
        email: string;
        last_station_id: string | null;
        created_at: string;
      }>(),
      env.DB.prepare(
        "SELECT id, name, frequency, genre, tagline, origin, stream_url, created_at FROM global_stations ORDER BY created_at DESC",
      ).all<{
        id: string;
        name: string;
        frequency: string;
        genre: string;
        tagline: string;
        origin: string;
        stream_url: string;
        created_at: string;
      }>(),
      env.DB.prepare("SELECT station_id FROM hidden_stations").all<{ station_id: string }>(),
      env.DB.prepare(
        "SELECT id, user_id, user_name, station_name, content, created_at FROM messages ORDER BY created_at DESC LIMIT 50",
      ).all<{
        id: string;
        user_id: string;
        user_name: string;
        station_name: string;
        content: string;
        created_at: string;
      }>(),
    ]);

    const hiddenSet = new Set((hiddenRes.results ?? []).map((r) => r.station_id));
    const users = (usersRes.results ?? []).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      lastStationId: u.last_station_id,
      createdAt: u.created_at,
      isAdmin: isAdminEmail(u.email, env.ADMIN_EMAIL),
    }));

    const globalStations = (globalRes.results ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      frequency: s.frequency,
      genre: s.genre,
      tagline: s.tagline,
      origin: s.origin,
      streamUrl: s.stream_url,
      createdAt: s.created_at,
    }));

    const curatedStations = CURATED_STATIONS.map((s) => ({
      ...s,
      hidden: hiddenSet.has(s.id),
    }));

    const messages = (msgRes.results ?? []).map((m) => ({
      id: m.id,
      userId: m.user_id,
      userName: m.user_name,
      stationName: m.station_name,
      content: m.content,
      createdAt: m.created_at,
    }));

    return jsonResponse({
      stats: {
        totalUsers: users.length,
        totalMessages: messages.length,
        totalActiveStations:
          globalStations.length + curatedStations.filter((s) => !s.hidden).length,
      },
      users,
      globalStations,
      curatedStations,
      messages,
    });
  }

  if (path === "/api/admin/stations" && method === "POST") {
    const auth = await requireAdmin(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      name?: string;
      frequency?: string;
      genre?: string;
      tagline?: string;
      origin?: string;
      streamUrl?: string;
    }>(request);

    if (!body) {
      return jsonResponse({ error: "Dados inválidos." }, 400);
    }

    const name = (body.name ?? "").trim();
    const frequency = (body.frequency ?? "WEB FM").trim().slice(0, 12) || "WEB FM";
    const genre = (body.genre ?? "Anos 80").trim().slice(0, 32) || "Anos 80";
    const tagline =
      (body.tagline ?? "Estação oficial escolhida pelo administrador").trim().slice(0, 90) ||
      "Estação oficial";
    const origin = (body.origin ?? "Brasil").trim().slice(0, 24) || "Brasil";
    const streamUrl = (body.streamUrl ?? "").trim();

    if (name.length < 2 || name.length > 48) {
      return jsonResponse({ error: "O nome da estação precisa ter entre 2 e 48 caracteres." }, 400);
    }
    if (!isValidStreamUrl(streamUrl)) {
      return jsonResponse(
        { error: "Informe um link de streaming válido começando com https:// ou http://." },
        400,
      );
    }

    const id = `global-${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO global_stations (id, name, frequency, genre, tagline, origin, stream_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
      .bind(id, name, frequency, genre, tagline, origin, streamUrl)
      .run();

    return jsonResponse(
      {
        station: {
          id,
          name,
          frequency,
          genre,
          tagline,
          origin,
          streamUrl,
        },
      },
      201,
    );
  }

  if (path.startsWith("/api/admin/stations/") && method === "DELETE") {
    const auth = await requireAdmin(request, env);
    if (auth instanceof Response) return auth;

    const stationId = decodeURIComponent(path.slice("/api/admin/stations/".length));
    await env.DB.prepare("DELETE FROM global_stations WHERE id = ?1").bind(stationId).run();
    await env.DB.prepare("DELETE FROM favorites WHERE station_id = ?1").bind(stationId).run();
    return jsonResponse({ ok: true });
  }

  if (path === "/api/admin/stations/toggle-curated" && method === "POST") {
    const auth = await requireAdmin(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{ stationId?: string }>(request);
    const stationId = (body?.stationId ?? "").trim();
    if (!CURATED_STATIONS.some((s) => s.id === stationId)) {
      return jsonResponse({ error: "Estação padrão não encontrada." }, 404);
    }

    const exists = await env.DB.prepare(
      "SELECT 1 as ok FROM hidden_stations WHERE station_id = ?1 LIMIT 1",
    )
      .bind(stationId)
      .first<{ ok: number }>();

    if (exists) {
      await env.DB.prepare("DELETE FROM hidden_stations WHERE station_id = ?1")
        .bind(stationId)
        .run();
      return jsonResponse({ ok: true, hidden: false });
    }

    await env.DB.prepare("INSERT INTO hidden_stations (station_id) VALUES (?1)")
      .bind(stationId)
      .run();
    return jsonResponse({ ok: true, hidden: true });
  }

  if (path.startsWith("/api/admin/users/") && method === "DELETE") {
    const auth = await requireAdmin(request, env);
    if (auth instanceof Response) return auth;

    const targetUserId = decodeURIComponent(path.slice("/api/admin/users/".length));
    if (targetUserId === auth.user.id) {
      return jsonResponse({ error: "Você não pode remover a própria conta de administrador." }, 400);
    }

    await env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(targetUserId).run();
    return jsonResponse({ ok: true });
  }

  if (path.startsWith("/api/admin/messages/") && method === "DELETE") {
    const auth = await requireAdmin(request, env);
    if (auth instanceof Response) return auth;

    const messageId = decodeURIComponent(path.slice("/api/admin/messages/".length));
    await env.DB.prepare("DELETE FROM messages WHERE id = ?1").bind(messageId).run();
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: "Rota não encontrada." }, 404);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api")) {
      try {
        return await handleApiRequest(request, env, ctx);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(
          JSON.stringify({
            message: "api_unhandled_error",
            path: url.pathname,
            method: request.method,
            error: message,
          }),
        );
        return jsonResponse(
          { error: "Ocorreu um erro interno no servidor. Tente novamente em instantes." },
          500,
        );
      }
    }

    if (url.pathname === "/ao-vivo" || url.pathname === "/ao-vivo/") {
      const targetUrl = new URL("/ao-vivo.html", url.origin);
      const assetRes = await env.ASSETS.fetch(new Request(targetUrl.toString(), request));
      if (!assetRes.ok) return assetRes;
      const headers = new Headers(assetRes.headers);
      headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      return new Response(assetRes.body, { status: assetRes.status, headers });
    }

    if (url.pathname === "/radio-flashback-80.apk" || url.pathname === "/radio-ao-vivo.apk") {
      const assetRes = await env.ASSETS.fetch(request);
      if (!assetRes.ok) return assetRes;
      const filename = url.pathname.slice(1);
      const headers = new Headers(assetRes.headers);
      headers.set("Content-Type", "application/vnd.android.package-archive");
      headers.set("Content-Disposition", `attachment; filename="${filename}"`);
      return new Response(assetRes.body, { status: assetRes.status, headers });
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
