import { getSessionUser, type AuthenticatedUser } from "./auth";
import type { RadioStation } from "./stations";

export const STUDIO_STATION_ID = "studio-live";
export const STUDIO_CHUNK_SIZE = 256 * 1024; // 256 KB per D1 BLOB chunk
const MAX_TRACK_BYTES = 25 * 1024 * 1024; // 25 MB max per track
const ALLOWED_MIME_PREFIXES = ["audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/wav", "audio/webm"];

export interface StudioConfigRow {
  station_name: string;
  frequency: string;
  tagline: string;
  host_name: string;
  is_enabled: number;
  current_track_id: string | null;
  track_started_at: number | null;
  is_playing: number;
}

export interface StudioTrackRow {
  id: string;
  title: string;
  artist: string;
  duration_sec: number;
  mime_type: string;
  file_size: number;
  chunk_count: number;
  sort_order: number;
  created_at: string;
}

export interface StudioTrackDto {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  audioUrl: string;
  sortOrder: number;
  createdAt: string;
}

export interface StudioStateResponse {
  config: {
    stationName: string;
    frequency: string;
    tagline: string;
    hostName: string;
    isEnabled: boolean;
    isPlaying: boolean;
  };
  tracks: StudioTrackDto[];
  totalStorageBytes: number;
  nowPlaying: {
    track: StudioTrackDto;
    startedAt: number;
    offsetSec: number;
  } | null;
  live: {
    micLive: boolean;
    hostName: string;
    duckLevel: number;
    listenersCount: number;
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function parseJsonBody<T>(request: Request): Promise<T | null> {
  try {
    const text = await request.text();
    if (text.length > 16_384) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function toTrackDto(row: StudioTrackRow): StudioTrackDto {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    durationSec: row.duration_sec,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    audioUrl: `/api/studio/tracks/${encodeURIComponent(row.id)}/audio`,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

async function getConfigRow(db: D1Database): Promise<StudioConfigRow> {
  const row = await db
    .prepare(
      "SELECT station_name, frequency, tagline, host_name, is_enabled, current_track_id, track_started_at, is_playing FROM studio_config WHERE id = 1 LIMIT 1",
    )
    .first<StudioConfigRow>();

  if (row) return row;

  await db.prepare("INSERT OR IGNORE INTO studio_config (id) VALUES (1)").run();
  return {
    station_name: "Rádio Paulo 80 (Ao Vivo)",
    frequency: "89.9 FM",
    tagline: "Programação própria e locução ao vivo direto do estúdio",
    host_name: "Paulo",
    is_enabled: 1,
    current_track_id: null,
    track_started_at: null,
    is_playing: 1,
  };
}

async function getReadyTracks(db: D1Database): Promise<StudioTrackRow[]> {
  const res = await db
    .prepare(
      "SELECT id, title, artist, duration_sec, mime_type, file_size, chunk_count, sort_order, created_at FROM studio_tracks WHERE is_ready = 1 ORDER BY sort_order ASC, created_at ASC",
    )
    .all<StudioTrackRow>();
  return res.results ?? [];
}

export async function getStudioStationCard(db: D1Database): Promise<RadioStation | null> {
  const config = await getConfigRow(db);
  if (!config.is_enabled) return null;

  return {
    id: STUDIO_STATION_ID,
    name: config.station_name,
    frequency: config.frequency,
    genre: "Estúdio ao Vivo",
    tagline: config.tagline,
    streamUrl: "",
    origin: `Locução: ${config.host_name}`,
    isStudio: true,
  };
}

export async function resolveStudioState(env: Env): Promise<StudioStateResponse> {
  const [config, tracks] = await Promise.all([getConfigRow(env.DB), getReadyTracks(env.DB)]);
  const stub = env.RADIO_STUDIO.getByName("main-studio");
  const live = await stub.getLiveState();

  const totalStorageBytes = tracks.reduce((sum, t) => sum + (t.file_size || 0), 0);
  const trackDtos = tracks.map(toTrackDto);

  let nowPlaying: StudioStateResponse["nowPlaying"] = null;

  if (tracks.length > 0) {
    const now = Date.now();
    let idx = tracks.findIndex((t) => t.id === config.current_track_id);
    let startedAt = config.track_started_at ?? now;
    let needsUpdate = false;

    if (idx === -1) {
      idx = 0;
      startedAt = now;
      needsUpdate = true;
    }

    if (config.is_playing) {
      let elapsedSec = Math.max(0, (now - startedAt) / 1000);
      const totalPlaylistSec = tracks.reduce((acc, t) => acc + Math.max(5, t.duration_sec || 180), 0);

      if (totalPlaylistSec > 0 && elapsedSec >= totalPlaylistSec) {
        const loops = Math.floor(elapsedSec / totalPlaylistSec);
        startedAt += Math.round(loops * totalPlaylistSec * 1000);
        elapsedSec = Math.max(0, (now - startedAt) / 1000);
        needsUpdate = true;
      }

      let guard = 0;
      while (guard < tracks.length + 2) {
        const dur = Math.max(5, tracks[idx].duration_sec || 180);
        if (elapsedSec < dur) break;
        elapsedSec -= dur;
        startedAt += Math.round(dur * 1000);
        idx = (idx + 1) % tracks.length;
        needsUpdate = true;
        guard++;
      }

      if (needsUpdate) {
        await env.DB.prepare(
          "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, updated_at = datetime('now') WHERE id = 1",
        )
          .bind(tracks[idx].id, startedAt)
          .run();
      }

      nowPlaying = {
        track: trackDtos[idx],
        startedAt,
        offsetSec: Number(elapsedSec.toFixed(2)),
      };
    } else {
      nowPlaying = {
        track: trackDtos[idx],
        startedAt,
        offsetSec: 0,
      };
    }
  }

  return {
    config: {
      stationName: config.station_name,
      frequency: config.frequency,
      tagline: config.tagline,
      hostName: config.host_name,
      isEnabled: Boolean(config.is_enabled),
      isPlaying: Boolean(config.is_playing),
    },
    tracks: trackDtos,
    totalStorageBytes,
    nowPlaying,
    live: {
      micLive: live.micLive,
      hostName: live.hostName || config.host_name,
      duckLevel: live.duckLevel,
      listenersCount: live.listenersCount,
    },
  };
}

function toUint8Array(raw: unknown): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (Array.isArray(raw)) return new Uint8Array(raw as number[]);
  return new Uint8Array(0);
}

async function handleStreamTrackAudio(request: Request, env: Env, trackId: string): Promise<Response> {
  const track = await env.DB.prepare(
    "SELECT id, mime_type, file_size, chunk_count FROM studio_tracks WHERE id = ?1 AND is_ready = 1 LIMIT 1",
  )
    .bind(trackId)
    .first<{ id: string; mime_type: string; file_size: number; chunk_count: number }>();

  if (!track || track.file_size <= 0) {
    return jsonResponse({ error: "Música não encontrada." }, 404);
  }

  const totalSize = track.file_size;
  let start = 0;
  let end = totalSize - 1;
  let status = 200;

  const rangeHeader = request.headers.get("Range");
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (match) {
      const reqStart = match[1] ? parseInt(match[1], 10) : NaN;
      const reqEnd = match[2] ? parseInt(match[2], 10) : NaN;
      if (!Number.isNaN(reqStart)) {
        start = reqStart;
        end = !Number.isNaN(reqEnd) ? Math.min(reqEnd, totalSize - 1) : totalSize - 1;
      } else if (!Number.isNaN(reqEnd)) {
        start = Math.max(0, totalSize - reqEnd);
        end = totalSize - 1;
      }
      if (start >= totalSize || start > end) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalSize}` },
        });
      }
      status = 206;
    }
  }

  const contentLength = end - start + 1;
  const headers = new Headers({
    "Content-Type": track.mime_type || "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Content-Length": String(contentLength),
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  if (status === 206) {
    headers.set("Content-Range", `bytes ${start}-${end}/${totalSize}`);
  }

  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, { status, headers });
  }

  const startChunk = Math.floor(start / STUDIO_CHUNK_SIZE);
  const endChunk = Math.floor(end / STUDIO_CHUNK_SIZE);

  // Stream chunks sequentially from D1 without buffering the entire MP3 in Worker memory
  let currentChunk = startChunk;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (currentChunk > endChunk) {
        controller.close();
        return;
      }
      const chunkIdx = currentChunk++;
      const row = await env.DB.prepare(
        "SELECT data FROM studio_track_chunks WHERE track_id = ?1 AND chunk_index = ?2 LIMIT 1",
      )
        .bind(track.id, chunkIdx)
        .first<{ data: unknown }>();

      if (!row) {
        controller.close();
        return;
      }

      const bytes = toUint8Array(row.data);
      const chunkByteStart = chunkIdx * STUDIO_CHUNK_SIZE;
      const sliceStart = Math.max(0, start - chunkByteStart);
      const sliceEnd = Math.min(bytes.byteLength, end - chunkByteStart + 1);

      if (sliceEnd > sliceStart) {
        controller.enqueue(bytes.subarray(sliceStart, sliceEnd));
      }
    },
  });

  return new Response(stream, { status, headers });
}

export async function handleStudioRoute(
  request: Request,
  env: Env,
  requireAdminFn: (req: Request, env: Env) => Promise<{ user: AuthenticatedUser } | Response>,
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Public studio state
  if (path === "/api/studio/state" && method === "GET") {
    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  // Public streaming audio endpoint (supports Range requests)
  const audioMatch = /^\/api\/studio\/tracks\/([^/]+)\/audio$/.exec(path);
  if (audioMatch && (method === "GET" || method === "HEAD")) {
    return handleStreamTrackAudio(request, env, decodeURIComponent(audioMatch[1]));
  }

  // Real-time WebSocket for studio listeners + admin live microphone
  if (path === "/api/studio/ws" && method === "GET") {
    const requestedRole = url.searchParams.get("role") === "host" ? "host" : "listener";
    let displayName = "Ouvinte";

    if (requestedRole === "host") {
      const auth = await requireAdminFn(request, env);
      if (auth instanceof Response) return auth;
      displayName = auth.user.name;
    } else {
      const session = await getSessionUser(request, env.DB, env.ADMIN_EMAIL);
      if (session) displayName = session.user.name;
    }

    const doUrl = new URL(request.url);
    doUrl.searchParams.set("role", requestedRole);
    doUrl.searchParams.set("name", displayName);

    const stub = env.RADIO_STUDIO.getByName("main-studio");
    return stub.fetch(new Request(doUrl.toString(), request));
  }

  // --- ADMIN STUDIO ROUTES ---
  if (path === "/api/admin/studio/config" && method === "PUT") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      stationName?: string;
      frequency?: string;
      tagline?: string;
      hostName?: string;
      isEnabled?: boolean;
    }>(request);

    if (!body) return jsonResponse({ error: "Dados inválidos." }, 400);

    const current = await getConfigRow(env.DB);
    const stationName = (body.stationName ?? current.station_name).trim().slice(0, 48);
    const frequency = (body.frequency ?? current.frequency).trim().slice(0, 12) || "89.9 FM";
    const tagline = (body.tagline ?? current.tagline).trim().slice(0, 90);
    const hostName = (body.hostName ?? current.host_name).trim().slice(0, 32) || "Paulo";
    const isEnabled = typeof body.isEnabled === "boolean" ? (body.isEnabled ? 1 : 0) : current.is_enabled;

    if (stationName.length < 2) {
      return jsonResponse({ error: "O nome da rádio precisa ter pelo menos 2 caracteres." }, 400);
    }

    await env.DB.prepare(
      `UPDATE studio_config
       SET station_name = ?1, frequency = ?2, tagline = ?3, host_name = ?4, is_enabled = ?5, updated_at = datetime('now')
       WHERE id = 1`,
    )
      .bind(stationName, frequency, tagline, hostName, isEnabled)
      .run();

    const stub = env.RADIO_STUDIO.getByName("main-studio");
    await stub.notifyTrackUpdate(
      current.current_track_id,
      current.track_started_at,
      Boolean(current.is_playing),
      hostName,
    );

    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  if (path === "/api/admin/studio/tracks/init" && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      title?: string;
      artist?: string;
      durationSec?: number;
      mimeType?: string;
      fileSize?: number;
      chunkCount?: number;
    }>(request);

    if (!body) return jsonResponse({ error: "Dados inválidos." }, 400);

    const title = (body.title ?? "").trim().slice(0, 80);
    const artist = (body.artist ?? "Anos 80").trim().slice(0, 60) || "Anos 80";
    const durationSec =
      typeof body.durationSec === "number" && Number.isFinite(body.durationSec) && body.durationSec >= 2
        ? Math.min(body.durationSec, 7200)
        : 180;
    const mimeType = (body.mimeType ?? "audio/mpeg").trim().toLowerCase();
    const fileSize = Math.floor(Number(body.fileSize ?? 0));
    const chunkCount = Math.floor(Number(body.chunkCount ?? 0));

    if (title.length < 1) {
      return jsonResponse({ error: "Informe o nome da música." }, 400);
    }
    if (!ALLOWED_MIME_PREFIXES.some((p) => mimeType.startsWith(p))) {
      return jsonResponse({ error: "Formato não suportado. Envie arquivos MP3, M4A, AAC, OGG ou WAV." }, 400);
    }
    if (fileSize <= 0 || fileSize > MAX_TRACK_BYTES) {
      return jsonResponse({ error: "Tamanho máximo por música: 25 MB." }, 400);
    }
    const expectedChunks = Math.ceil(fileSize / STUDIO_CHUNK_SIZE);
    if (chunkCount !== expectedChunks || chunkCount > 110) {
      return jsonResponse({ error: "Contagem de partes inválida para este arquivo." }, 400);
    }

    // Clean stale incomplete uploads older than 1 hour
    await env.DB.prepare(
      "DELETE FROM studio_tracks WHERE is_ready = 0 AND created_at < datetime('now', '-1 hour')",
    ).run();

    const maxOrderRow = await env.DB.prepare(
      "SELECT COALESCE(MAX(sort_order), 0) as max_order FROM studio_tracks WHERE is_ready = 1",
    ).first<{ max_order: number }>();

    const trackId = crypto.randomUUID();
    const nextOrder = (maxOrderRow?.max_order ?? 0) + 1;

    await env.DB.prepare(
      `INSERT INTO studio_tracks (id, title, artist, duration_sec, mime_type, file_size, chunk_count, is_ready, sort_order)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8)`,
    )
      .bind(trackId, title, artist, durationSec, mimeType, fileSize, chunkCount, nextOrder)
      .run();

    return jsonResponse({ trackId, chunkSize: STUDIO_CHUNK_SIZE }, 201);
  }

  const chunkMatch = /^\/api\/admin\/studio\/tracks\/([^/]+)\/chunk\/(\d+)$/.exec(path);
  if (chunkMatch && method === "PUT") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(chunkMatch[1]);
    const chunkIndex = parseInt(chunkMatch[2], 10);

    const track = await env.DB.prepare(
      "SELECT id, chunk_count, is_ready FROM studio_tracks WHERE id = ?1 LIMIT 1",
    )
      .bind(trackId)
      .first<{ id: string; chunk_count: number; is_ready: number }>();

    if (!track || track.is_ready === 1) {
      return jsonResponse({ error: "Upload inválido ou já finalizado." }, 404);
    }
    if (chunkIndex < 0 || chunkIndex >= track.chunk_count) {
      return jsonResponse({ error: "Índice de parte inválido." }, 400);
    }

    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > STUDIO_CHUNK_SIZE + 4096) {
      return jsonResponse({ error: "Tamanho da parte inválido." }, 400);
    }

    await env.DB.prepare(
      "INSERT OR REPLACE INTO studio_track_chunks (track_id, chunk_index, data) VALUES (?1, ?2, ?3)",
    )
      .bind(trackId, chunkIndex, new Uint8Array(buf))
      .run();

    return jsonResponse({ ok: true, chunkIndex });
  }

  const finalizeMatch = /^\/api\/admin\/studio\/tracks\/([^/]+)\/finalize$/.exec(path);
  if (finalizeMatch && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(finalizeMatch[1]);
    const track = await env.DB.prepare(
      "SELECT id, title, artist, duration_sec, mime_type, file_size, chunk_count, sort_order, created_at FROM studio_tracks WHERE id = ?1 LIMIT 1",
    )
      .bind(trackId)
      .first<StudioTrackRow>();

    if (!track) {
      return jsonResponse({ error: "Música não encontrada." }, 404);
    }

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) as total FROM studio_track_chunks WHERE track_id = ?1",
    )
      .bind(trackId)
      .first<{ total: number }>();

    if ((countRow?.total ?? 0) !== track.chunk_count) {
      return jsonResponse({ error: "Upload incompleto. Tente enviar a música novamente." }, 400);
    }

    await env.DB.prepare("UPDATE studio_tracks SET is_ready = 1 WHERE id = ?1").bind(trackId).run();

    // If no track is currently playing yet, start playing this first track automatically!
    const config = await getConfigRow(env.DB);
    if (!config.current_track_id) {
      const now = Date.now();
      await env.DB.prepare(
        "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, is_playing = 1, updated_at = datetime('now') WHERE id = 1",
      )
        .bind(trackId, now)
        .run();
      const stub = env.RADIO_STUDIO.getByName("main-studio");
      await stub.notifyTrackUpdate(trackId, now, true);
    }

    return jsonResponse({ ok: true, track: toTrackDto(track) }, 200);
  }

  const deleteTrackMatch = /^\/api\/admin\/studio\/tracks\/([^/]+)$/.exec(path);
  if (deleteTrackMatch && method === "DELETE") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(deleteTrackMatch[1]);
    await env.DB.prepare("DELETE FROM studio_track_chunks WHERE track_id = ?1").bind(trackId).run();
    await env.DB.prepare("DELETE FROM studio_tracks WHERE id = ?1").bind(trackId).run();

    const config = await getConfigRow(env.DB);
    if (config.current_track_id === trackId) {
      const remaining = await getReadyTracks(env.DB);
      const nextId = remaining[0]?.id ?? null;
      const now = nextId ? Date.now() : null;
      await env.DB.prepare(
        "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, updated_at = datetime('now') WHERE id = 1",
      )
        .bind(nextId, now)
        .run();
      const stub = env.RADIO_STUDIO.getByName("main-studio");
      await stub.notifyTrackUpdate(nextId, now, Boolean(config.is_playing));
    }

    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  if (path === "/api/admin/studio/control" && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      action?: "play" | "pause" | "next" | "prev" | "play_track";
      trackId?: string;
    }>(request);

    const action = body?.action;
    const [config, tracks] = await Promise.all([getConfigRow(env.DB), getReadyTracks(env.DB)]);

    if (tracks.length === 0) {
      return jsonResponse({ error: "Envie pelo menos uma música antes de iniciar o AutoDJ." }, 400);
    }

    const currentIdx = Math.max(
      0,
      tracks.findIndex((t) => t.id === config.current_track_id),
    );
    let targetId = tracks[currentIdx].id;
    let startedAt = Date.now();
    let isPlaying = Boolean(config.is_playing);

    if (action === "play") {
      isPlaying = true;
    } else if (action === "pause") {
      isPlaying = false;
      startedAt = config.track_started_at ?? Date.now();
    } else if (action === "next") {
      targetId = tracks[(currentIdx + 1) % tracks.length].id;
      isPlaying = true;
    } else if (action === "prev") {
      targetId = tracks[(currentIdx - 1 + tracks.length) % tracks.length].id;
      isPlaying = true;
    } else if (action === "play_track" && body?.trackId) {
      const found = tracks.find((t) => t.id === body.trackId);
      if (!found) return jsonResponse({ error: "Música não encontrada." }, 404);
      targetId = found.id;
      isPlaying = true;
    } else {
      return jsonResponse({ error: "Ação inválida." }, 400);
    }

    await env.DB.prepare(
      "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, is_playing = ?3, updated_at = datetime('now') WHERE id = 1",
    )
      .bind(targetId, startedAt, isPlaying ? 1 : 0)
      .run();

    const stub = env.RADIO_STUDIO.getByName("main-studio");
    await stub.notifyTrackUpdate(targetId, startedAt, isPlaying);

    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  return null;
}
