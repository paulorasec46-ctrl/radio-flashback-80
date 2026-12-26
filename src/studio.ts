import { getSessionUser, type AuthenticatedUser } from "./auth";
import type { RadioStation } from "./stations";

export const STUDIO_STATION_ID = "studio-live";
export const STUDIO_CHUNK_SIZE = 256 * 1024; // 256 KB per D1 BLOB chunk
const SHARD_SAFE_LIMIT_BYTES = 370 * 1024 * 1024; // 370 MB safe cap per 500 MB free D1 shard (leaves SQLite overhead headroom)
const MEDIA_SHARD_COUNT = 8; // MEDIA_DB_1 .. MEDIA_DB_8
const CHUNK_FETCH_BATCH = 4; // Read 4 chunks (1 MB) per SQL query to stay well under Workers Free 50-query cap
const MAX_TRACK_BYTES = 35 * 1024 * 1024; // 35 MB max per track (supports 12" Extended / Suite mixes)
const MAX_JINGLE_BYTES = 6 * 1024 * 1024; // 6 MB max per jingle
const ALLOWED_MIME_PREFIXES = [
  "audio/",
  "video/mp4",
  "video/webm",
  "application/ogg",
  "application/octet-stream",
];

function getMediaShardDb(env: Env, shard: number): D1Database {
  switch (shard) {
    case 1: return env.MEDIA_DB_1;
    case 2: return env.MEDIA_DB_2;
    case 3: return env.MEDIA_DB_3;
    case 4: return env.MEDIA_DB_4;
    case 5: return env.MEDIA_DB_5;
    case 6: return env.MEDIA_DB_6;
    case 7: return env.MEDIA_DB_7;
    case 8: return env.MEDIA_DB_8;
    default: return env.DB;
  }
}

export interface StudioConfigRow {
  app_name: string;
  app_subtitle: string;
  station_name: string;
  frequency: string;
  tagline: string;
  host_name: string;
  is_enabled: number;
  current_track_id: string | null;
  track_started_at: number | null;
  is_playing: number;
  jingle_every_n: number;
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
  in_rotation: number;
  storage_shard: number;
  created_at: string;
}

export interface StudioJingleRow {
  id: string;
  name: string;
  duration_sec: number;
  mime_type: string;
  file_size: number;
  chunk_count: number;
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
  inRotation: boolean;
  createdAt: string;
}

export interface StudioJingleDto {
  id: string;
  name: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  audioUrl: string;
  createdAt: string;
}

export interface StudioStateResponse {
  config: {
    appName: string;
    appSubtitle: string;
    stationName: string;
    frequency: string;
    tagline: string;
    hostName: string;
    isEnabled: boolean;
    isPlaying: boolean;
    jingleEveryN: number;
  };
  tracks: StudioTrackDto[];
  jingles: StudioJingleDto[];
  totalStorageBytes: number;
  maxStorageBytes: number;
  nowPlaying: {
    track: StudioTrackDto;
    startedAt: number;
    offsetSec: number;
  } | null;
  nextTrack: StudioTrackDto | null;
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
    inRotation: row.in_rotation !== 0,
    createdAt: row.created_at,
  };
}

function toJingleDto(row: StudioJingleRow): StudioJingleDto {
  return {
    id: row.id,
    name: row.name,
    durationSec: row.duration_sec,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    audioUrl: `/api/studio/jingles/${encodeURIComponent(row.id)}/audio`,
    createdAt: row.created_at,
  };
}

async function getConfigRow(db: D1Database): Promise<StudioConfigRow> {
  const row = await db
    .prepare(
      `SELECT app_name, app_subtitle, station_name, frequency, tagline, host_name,
              is_enabled, current_track_id, track_started_at, is_playing, jingle_every_n
       FROM studio_config WHERE id = 1 LIMIT 1`,
    )
    .first<StudioConfigRow>();

  if (row) return row;

  await db.prepare("INSERT OR IGNORE INTO studio_config (id) VALUES (1)").run();
  return {
    app_name: "Rádio Flashback 80",
    app_subtitle: "Sintonizador Web FM • Clássicos de 1980–1989",
    station_name: "Rádio Paulo 80 (Ao Vivo)",
    frequency: "89.9 FM",
    tagline: "Programação própria e locução ao vivo direto do estúdio",
    host_name: "Paulo",
    is_enabled: 1,
    current_track_id: null,
    track_started_at: null,
    is_playing: 1,
    jingle_every_n: 0,
  };
}

async function getReadyTracks(db: D1Database): Promise<StudioTrackRow[]> {
  const res = await db
    .prepare(
      "SELECT id, title, artist, duration_sec, mime_type, file_size, chunk_count, sort_order, in_rotation, storage_shard, created_at FROM studio_tracks WHERE is_ready = 1 ORDER BY sort_order ASC, created_at ASC",
    )
    .all<StudioTrackRow>();
  return res.results ?? [];
}

async function getReadyJingles(db: D1Database): Promise<StudioJingleRow[]> {
  const res = await db
    .prepare(
      "SELECT id, name, duration_sec, mime_type, file_size, chunk_count, created_at FROM studio_jingles WHERE is_ready = 1 ORDER BY created_at DESC",
    )
    .all<StudioJingleRow>();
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
    origin: `Muriaé - MG • Locução: ${config.host_name}`,
    isStudio: true,
  };
}

export async function getAppBranding(db: D1Database): Promise<{ appName: string; appSubtitle: string }> {
  const config = await getConfigRow(db);
  return {
    appName: config.app_name || "Rádio Flashback 80",
    appSubtitle: config.app_subtitle || "Sintonizador Web FM • Clássicos de 1980–1989",
  };
}

export async function resolveStudioState(env: Env): Promise<StudioStateResponse> {
  const [config, tracks, jingles] = await Promise.all([
    getConfigRow(env.DB),
    getReadyTracks(env.DB),
    getReadyJingles(env.DB),
  ]);
  const stub = env.RADIO_STUDIO.getByName("main-studio");
  const live = await stub.getLiveState();

  const totalStorageBytes =
    tracks.reduce((sum, t) => sum + (t.file_size || 0), 0) +
    jingles.reduce((sum, j) => sum + (j.file_size || 0), 0);
  const trackDtos = tracks.map(toTrackDto);
  const jingleDtos = jingles.map(toJingleDto);
  const activeTracks = tracks.filter((t) => t.in_rotation !== 0);

  let nowPlaying: StudioStateResponse["nowPlaying"] = null;
  let nextTrack: StudioTrackDto | null = null;

  if (activeTracks.length > 0) {
    const now = Date.now();
    let idx = activeTracks.findIndex((t) => t.id === config.current_track_id);
    let startedAt = config.track_started_at ?? now;
    let needsUpdate = false;

    if (idx === -1) {
      idx = 0;
      startedAt = now;
      needsUpdate = true;
    }

    if (config.is_playing) {
      let elapsedSec = Math.max(0, (now - startedAt) / 1000);
      const totalPlaylistSec = activeTracks.reduce((acc, t) => acc + Math.max(5, t.duration_sec || 180), 0);

      if (totalPlaylistSec > 0 && elapsedSec >= totalPlaylistSec) {
        const loops = Math.floor(elapsedSec / totalPlaylistSec);
        startedAt += Math.round(loops * totalPlaylistSec * 1000);
        elapsedSec = Math.max(0, (now - startedAt) / 1000);
        needsUpdate = true;
      }

      let guard = 0;
      while (guard < activeTracks.length + 2) {
        const dur = Math.max(5, activeTracks[idx].duration_sec || 180);
        if (elapsedSec < dur) break;
        elapsedSec -= dur;
        startedAt += Math.round(dur * 1000);
        idx = (idx + 1) % activeTracks.length;
        needsUpdate = true;
        guard++;
      }

      if (needsUpdate) {
        await env.DB.prepare(
          "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, updated_at = datetime('now') WHERE id = 1",
        )
          .bind(activeTracks[idx].id, startedAt)
          .run();
      }

      nowPlaying = {
        track: toTrackDto(activeTracks[idx]),
        startedAt,
        offsetSec: Number(elapsedSec.toFixed(2)),
      };
      nextTrack =
        activeTracks.length > 1
          ? toTrackDto(activeTracks[(idx + 1) % activeTracks.length])
          : toTrackDto(activeTracks[idx]);
    } else {
      nowPlaying = {
        track: toTrackDto(activeTracks[idx]),
        startedAt,
        offsetSec: 0,
      };
      nextTrack =
        activeTracks.length > 1
          ? toTrackDto(activeTracks[(idx + 1) % activeTracks.length])
          : toTrackDto(activeTracks[idx]);
    }
  }

  const shard0UsedBytes =
    tracks.filter((t) => (t.storage_shard || 0) === 0).reduce((sum, t) => sum + (t.file_size || 0), 0) +
    jingles.reduce((sum, j) => sum + (j.file_size || 0), 0);
  const maxStorageBytes = Math.max(shard0UsedBytes, 300 * 1024 * 1024) + MEDIA_SHARD_COUNT * SHARD_SAFE_LIMIT_BYTES;

  return {
    config: {
      appName: config.app_name || "Rádio Flashback 80",
      appSubtitle: config.app_subtitle || "Sintonizador Web FM • Clássicos de 1980–1989",
      stationName: config.station_name,
      frequency: config.frequency,
      tagline: config.tagline,
      hostName: config.host_name,
      isEnabled: Boolean(config.is_enabled),
      isPlaying: Boolean(config.is_playing),
      jingleEveryN: config.jingle_every_n || 0,
    },
    tracks: trackDtos,
    jingles: jingleDtos,
    totalStorageBytes,
    maxStorageBytes,
    nowPlaying,
    nextTrack,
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

async function streamChunkedAudio(
  request: Request,
  chunkDb: D1Database,
  item: { id: string; mime_type: string; file_size: number },
  chunkTable: "studio_track_chunks" | "studio_jingle_chunks",
  idColumn: "track_id" | "jingle_id",
): Promise<Response> {
  const totalSize = item.file_size;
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
    "Content-Type": item.mime_type || "audio/mpeg",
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
  const batchQuerySql = `SELECT chunk_index, data FROM ${chunkTable} WHERE ${idColumn} = ?1 AND chunk_index >= ?2 AND chunk_index <= ?3 ORDER BY chunk_index ASC`;

  let currentChunk = startChunk;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (currentChunk > endChunk) {
        controller.close();
        return;
      }
      const batchStart = currentChunk;
      const batchEnd = Math.min(endChunk, batchStart + CHUNK_FETCH_BATCH - 1);
      currentChunk = batchEnd + 1;

      const res = await chunkDb
        .prepare(batchQuerySql)
        .bind(item.id, batchStart, batchEnd)
        .all<{ chunk_index: number; data: unknown }>();

      const rows = res.results ?? [];
      if (rows.length === 0) {
        controller.close();
        return;
      }

      for (const row of rows) {
        const bytes = toUint8Array(row.data);
        const chunkByteStart = row.chunk_index * STUDIO_CHUNK_SIZE;
        const sliceStart = Math.max(0, start - chunkByteStart);
        const sliceEnd = Math.min(bytes.byteLength, end - chunkByteStart + 1);
        if (sliceEnd > sliceStart) {
          controller.enqueue(bytes.subarray(sliceStart, sliceEnd));
        }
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

  // Public track-ended hook: auto-heals duration_sec and advances AutoDJ cleanly so songs never repeat
  if (path === "/api/studio/track-ended" && method === "POST") {
    const body = await parseJsonBody<{ trackId?: string; actualDurationSec?: number }>(request);
    const trackId = typeof body?.trackId === "string" ? body.trackId.trim() : "";

    if (trackId) {
      const [config, readyTracks] = await Promise.all([getConfigRow(env.DB), getReadyTracks(env.DB)]);
      const activeTracks = readyTracks.filter((t) => t.in_rotation !== 0);
      const idx = activeTracks.findIndex((t) => t.id === trackId);

      if (idx !== -1) {
        const track = activeTracks[idx];
        const validActual =
          typeof body?.actualDurationSec === "number" &&
          Number.isFinite(body.actualDurationSec) &&
          body.actualDurationSec >= 5 &&
          body.actualDurationSec <= 7200
            ? Math.round(body.actualDurationSec)
            : null;

        if (validActual && Math.abs(validActual - (track.duration_sec || 0)) >= 1) {
          await env.DB.prepare("UPDATE studio_tracks SET duration_sec = ?1 WHERE id = ?2")
            .bind(validActual, track.id)
            .run();
        }

        if (config.is_playing && config.current_track_id === track.id) {
          const effDur = validActual ?? Math.max(5, track.duration_sec || 180);
          const now = Date.now();
          const elapsedSec = config.track_started_at ? (now - config.track_started_at) / 1000 : effDur;

          if (elapsedSec >= Math.max(4, effDur - 15)) {
            const nextTrack = activeTracks[(idx + 1) % activeTracks.length];
            await env.DB.prepare(
              "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, updated_at = datetime('now') WHERE id = 1",
            )
              .bind(nextTrack.id, now)
              .run();
            const stub = env.RADIO_STUDIO.getByName("main-studio");
            await stub.notifyTrackUpdate(nextTrack.id, now, true);
          }
        }
      }
    }

    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  // Public streaming track audio (reads from the track's assigned D1 shard)
  const audioMatch = /^\/api\/studio\/tracks\/([^/]+)\/audio$/.exec(path);
  if (audioMatch && (method === "GET" || method === "HEAD")) {
    const trackId = decodeURIComponent(audioMatch[1]);
    const track = await env.DB.prepare(
      "SELECT id, mime_type, file_size, storage_shard FROM studio_tracks WHERE id = ?1 AND is_ready = 1 LIMIT 1",
    )
      .bind(trackId)
      .first<{ id: string; mime_type: string; file_size: number; storage_shard: number }>();
    if (!track || track.file_size <= 0) {
      return jsonResponse({ error: "Música não encontrada." }, 404);
    }
    const chunkDb = getMediaShardDb(env, track.storage_shard || 0);
    return streamChunkedAudio(request, chunkDb, track, "studio_track_chunks", "track_id");
  }

  // Public streaming jingle audio
  const jingleAudioMatch = /^\/api\/studio\/jingles\/([^/]+)\/audio$/.exec(path);
  if (jingleAudioMatch && (method === "GET" || method === "HEAD")) {
    const jingleId = decodeURIComponent(jingleAudioMatch[1]);
    const jingle = await env.DB.prepare(
      "SELECT id, mime_type, file_size FROM studio_jingles WHERE id = ?1 AND is_ready = 1 LIMIT 1",
    )
      .bind(jingleId)
      .first<{ id: string; mime_type: string; file_size: number }>();
    if (!jingle || jingle.file_size <= 0) {
      return jsonResponse({ error: "Vinheta não encontrada." }, 404);
    }
    return streamChunkedAudio(request, env.DB, jingle, "studio_jingle_chunks", "jingle_id");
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

  // --- ADMIN STUDIO CONFIG & BRANDING ---
  if (path === "/api/admin/studio/config" && method === "PUT") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      appName?: string;
      appSubtitle?: string;
      stationName?: string;
      frequency?: string;
      tagline?: string;
      hostName?: string;
      isEnabled?: boolean;
      jingleEveryN?: number;
    }>(request);

    if (!body) return jsonResponse({ error: "Dados inválidos." }, 400);

    const current = await getConfigRow(env.DB);
    const appName = (body.appName ?? current.app_name).trim().slice(0, 48) || "Rádio Flashback 80";
    const appSubtitle =
      (body.appSubtitle ?? current.app_subtitle).trim().slice(0, 80) ||
      "Sintonizador Web FM • Clássicos de 1980–1989";
    const stationName = (body.stationName ?? current.station_name).trim().slice(0, 48);
    const frequency = (body.frequency ?? current.frequency).trim().slice(0, 12) || "89.9 FM";
    const tagline = (body.tagline ?? current.tagline).trim().slice(0, 90);
    const hostName = (body.hostName ?? current.host_name).trim().slice(0, 32) || "Paulo";
    const isEnabled =
      typeof body.isEnabled === "boolean" ? (body.isEnabled ? 1 : 0) : current.is_enabled;
    const jingleEveryN =
      typeof body.jingleEveryN === "number" && body.jingleEveryN >= 0 && body.jingleEveryN <= 10
        ? Math.floor(body.jingleEveryN)
        : current.jingle_every_n;

    if (stationName.length < 2 || appName.length < 2) {
      return jsonResponse({ error: "O nome da rádio precisa ter pelo menos 2 caracteres." }, 400);
    }

    await env.DB.prepare(
      `UPDATE studio_config
       SET app_name = ?1, app_subtitle = ?2, station_name = ?3, frequency = ?4, tagline = ?5,
           host_name = ?6, is_enabled = ?7, jingle_every_n = ?8, updated_at = datetime('now')
       WHERE id = 1`,
    )
      .bind(appName, appSubtitle, stationName, frequency, tagline, hostName, isEnabled, jingleEveryN)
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

  // --- ADMIN TRACKS ---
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
    const rawMime = (body.mimeType ?? "audio/mpeg").trim().toLowerCase();
    const mimeType =
      rawMime === "application/octet-stream" || !rawMime
        ? "audio/mpeg"
        : rawMime === "video/mp4"
          ? "audio/mp4"
          : rawMime === "video/webm"
            ? "audio/webm"
            : rawMime;
    const fileSize = Math.floor(Number(body.fileSize ?? 0));
    const chunkCount = Math.floor(Number(body.chunkCount ?? 0));

    if (title.length < 1) {
      return jsonResponse({ error: "Informe o nome da música." }, 400);
    }
    if (!ALLOWED_MIME_PREFIXES.some((p) => rawMime === "" || rawMime.startsWith(p))) {
      return jsonResponse(
        { error: "Formato não suportado. Envie arquivos MP3, M4A, AAC, OGG, FLAC ou WAV." },
        400,
      );
    }
    if (fileSize <= 0 || fileSize > MAX_TRACK_BYTES) {
      return jsonResponse({ error: "Tamanho máximo por música: 35 MB." }, 400);
    }
    const expectedChunks = Math.ceil(fileSize / STUDIO_CHUNK_SIZE);
    if (chunkCount !== expectedChunks || chunkCount > 150) {
      return jsonResponse({ error: "Contagem de partes inválida para este arquivo." }, 400);
    }

    const staleRows = await env.DB.prepare(
      "SELECT id, storage_shard FROM studio_tracks WHERE is_ready = 0 AND created_at < datetime('now', '-15 minutes')",
    ).all<{ id: string; storage_shard: number }>();
    for (const stale of staleRows.results ?? []) {
      const shardDb = getMediaShardDb(env, stale.storage_shard || 0);
      await shardDb.prepare("DELETE FROM studio_track_chunks WHERE track_id = ?1").bind(stale.id).run();
    }
    await env.DB.prepare(
      "DELETE FROM studio_tracks WHERE is_ready = 0 AND created_at < datetime('now', '-15 minutes')",
    ).run();

    const normalizeTrackTitle = (raw: string): string =>
      raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/(\s*[-–—_]\s*copia|\s*\(\d+\)|\s+copy)+$/gi, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

    const allTrackRows = await env.DB.prepare(
      "SELECT id, title, file_size, storage_shard, is_ready FROM studio_tracks",
    ).all<{ id: string; title: string; file_size: number; storage_shard: number; is_ready: number }>();

    const readyRows = (allTrackRows.results ?? []).filter((r) => r.is_ready === 1);
    const normalizedNew = normalizeTrackTitle(title);
    const duplicate = readyRows.find((row) => {
      if (fileSize >= 100_000 && row.file_size === fileSize) return true;
      return normalizedNew.length >= 2 && normalizeTrackTitle(row.title) === normalizedNew;
    });

    if (duplicate) {
      return jsonResponse(
        {
          error: `Música duplicada recusada: "${duplicate.title}" já está no banco da rádio.`,
          duplicate: true,
          existingTrackId: duplicate.id,
        },
        409,
      );
    }

    // Pick the first dedicated media shard (1..8) with room under 370 MB (accounting for both ready and in-flight tracks)
    const shardUsage = new Map<number, number>();
    for (const row of allTrackRows.results ?? []) {
      const s = row.storage_shard || 0;
      shardUsage.set(s, (shardUsage.get(s) ?? 0) + (row.file_size || 0));
    }
    let targetShard = -1;
    for (let s = 1; s <= MEDIA_SHARD_COUNT; s++) {
      if ((shardUsage.get(s) ?? 0) + fileSize <= SHARD_SAFE_LIMIT_BYTES) {
        targetShard = s;
        break;
      }
    }
    if (targetShard === -1) {
      return jsonResponse(
        {
          error:
            "Espaço gratuito de 3,2 GB cheio! Para passar de 500–2.000 músicas, ative o Cloudflare R2 (10 GB grátis).",
        },
        507,
      );
    }

    const maxOrderRow = await env.DB.prepare(
      "SELECT COALESCE(MAX(sort_order), 0) as max_order FROM studio_tracks WHERE is_ready = 1",
    ).first<{ max_order: number }>();

    const trackId = crypto.randomUUID();
    const nextOrder = (maxOrderRow?.max_order ?? 0) + 1;

    await env.DB.prepare(
      `INSERT INTO studio_tracks (id, title, artist, duration_sec, mime_type, file_size, chunk_count, is_ready, sort_order, storage_shard)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?9)`,
    )
      .bind(trackId, title, artist, durationSec, mimeType, fileSize, chunkCount, nextOrder, targetShard)
      .run();

    return jsonResponse({ trackId, chunkSize: STUDIO_CHUNK_SIZE, storageShard: targetShard }, 201);
  }

  const chunkMatch = /^\/api\/admin\/studio\/tracks\/([^/]+)\/chunk\/(\d+)$/.exec(path);
  if (chunkMatch && method === "PUT") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(chunkMatch[1]);
    const chunkIndex = parseInt(chunkMatch[2], 10);

    const track = await env.DB.prepare(
      "SELECT id, chunk_count, is_ready, storage_shard FROM studio_tracks WHERE id = ?1 LIMIT 1",
    )
      .bind(trackId)
      .first<{ id: string; chunk_count: number; is_ready: number; storage_shard: number }>();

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

    const chunkDb = getMediaShardDb(env, track.storage_shard || 0);
    try {
      await chunkDb
        .prepare("INSERT OR REPLACE INTO studio_track_chunks (track_id, chunk_index, data) VALUES (?1, ?2, ?3)")
        .bind(trackId, chunkIndex, new Uint8Array(buf))
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/full|quota|exceeded|storage/i.test(msg)) {
        return jsonResponse({ error: "Banco de armazenamento cheio temporariamente. Tente novamente." }, 507);
      }
      return jsonResponse({ error: "Falha momentânea ao gravar parte da música. Tentando novamente..." }, 503);
    }

    return jsonResponse({ ok: true, chunkIndex });
  }

  const finalizeMatch = /^\/api\/admin\/studio\/tracks\/([^/]+)\/finalize$/.exec(path);
  if (finalizeMatch && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(finalizeMatch[1]);
    const track = await env.DB.prepare(
      "SELECT id, title, artist, duration_sec, mime_type, file_size, chunk_count, sort_order, in_rotation, storage_shard, created_at FROM studio_tracks WHERE id = ?1 LIMIT 1",
    )
      .bind(trackId)
      .first<StudioTrackRow>();

    if (!track) return jsonResponse({ error: "Música não encontrada." }, 404);

    const chunkDb = getMediaShardDb(env, track.storage_shard || 0);
    const countRow = await chunkDb
      .prepare("SELECT COUNT(*) as total FROM studio_track_chunks WHERE track_id = ?1")
      .bind(trackId)
      .first<{ total: number }>();

    if ((countRow?.total ?? 0) !== track.chunk_count) {
      return jsonResponse({ error: "Upload incompleto. Tente enviar a música novamente." }, 400);
    }

    await env.DB.prepare("UPDATE studio_tracks SET is_ready = 1 WHERE id = ?1").bind(trackId).run();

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

  const trackItemMatch = /^\/api\/admin\/studio\/tracks\/([^/]+)$/.exec(path);
  if (trackItemMatch && method === "PATCH") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(trackItemMatch[1]);
    const body = await parseJsonBody<{ title?: string; artist?: string; inRotation?: boolean }>(request);
    if (!body) return jsonResponse({ error: "Dados inválidos." }, 400);

    const existing = await env.DB.prepare(
      "SELECT id, title, artist, in_rotation FROM studio_tracks WHERE id = ?1 AND is_ready = 1 LIMIT 1",
    )
      .bind(trackId)
      .first<{ id: string; title: string; artist: string; in_rotation: number }>();
    if (!existing) return jsonResponse({ error: "Música não encontrada." }, 404);

    const title = body.title !== undefined ? body.title.trim().slice(0, 80) : existing.title;
    const artist =
      body.artist !== undefined ? body.artist.trim().slice(0, 60) || "Acervo da Rádio" : existing.artist;
    const inRotation =
      typeof body.inRotation === "boolean" ? (body.inRotation ? 1 : 0) : existing.in_rotation;

    if (title.length < 1) {
      return jsonResponse({ error: "Informe o nome da música." }, 400);
    }

    await env.DB.prepare("UPDATE studio_tracks SET title = ?1, artist = ?2, in_rotation = ?3 WHERE id = ?4")
      .bind(title, artist, inRotation, trackId)
      .run();

    if (typeof body.inRotation === "boolean") {
      const [config, readyTracks] = await Promise.all([getConfigRow(env.DB), getReadyTracks(env.DB)]);
      const activeTracks = readyTracks.filter((t) => t.in_rotation !== 0);
      const currentStillActive = activeTracks.some((t) => t.id === config.current_track_id);
      if (!currentStillActive) {
        const nextId = activeTracks[0]?.id ?? null;
        const now = nextId ? Date.now() : null;
        await env.DB.prepare(
          "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, updated_at = datetime('now') WHERE id = 1",
        )
          .bind(nextId, now)
          .run();
        const stub = env.RADIO_STUDIO.getByName("main-studio");
        await stub.notifyTrackUpdate(nextId, now, Boolean(config.is_playing) && Boolean(nextId));
      }
    }

    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  if (trackItemMatch && method === "DELETE") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const trackId = decodeURIComponent(trackItemMatch[1]);
    const trackRow = await env.DB.prepare("SELECT storage_shard FROM studio_tracks WHERE id = ?1 LIMIT 1")
      .bind(trackId)
      .first<{ storage_shard: number }>();
    const chunkDb = getMediaShardDb(env, trackRow?.storage_shard || 0);
    await chunkDb.prepare("DELETE FROM studio_track_chunks WHERE track_id = ?1").bind(trackId).run();
    await env.DB.prepare("DELETE FROM studio_tracks WHERE id = ?1").bind(trackId).run();

    const config = await getConfigRow(env.DB);
    if (config.current_track_id === trackId) {
      const remaining = (await getReadyTracks(env.DB)).filter((t) => t.in_rotation !== 0);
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

  // --- ADMIN JINGLES (CARTUCHEIRA DE VINHETAS) ---
  if (path === "/api/admin/studio/jingles/init" && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      name?: string;
      durationSec?: number;
      mimeType?: string;
      fileSize?: number;
      chunkCount?: number;
    }>(request);

    if (!body) return jsonResponse({ error: "Dados inválidos." }, 400);

    const name = (body.name ?? "").trim().slice(0, 60);
    const rawDuration =
      typeof body.durationSec === "number" && Number.isFinite(body.durationSec) && body.durationSec >= 0.5
        ? body.durationSec
        : 6;
    const mimeType = (body.mimeType ?? "audio/wav").trim().toLowerCase();
    const fileSize = Math.floor(Number(body.fileSize ?? 0));
    const chunkCount = Math.floor(Number(body.chunkCount ?? 0));

    if (name.length < 1) {
      return jsonResponse({ error: "Dê um nome para a vinheta." }, 400);
    }
    if (!ALLOWED_MIME_PREFIXES.some((p) => mimeType.startsWith(p))) {
      return jsonResponse({ error: "Formato não suportado. Use WAV, MP3, M4A ou OGG." }, 400);
    }
    if (rawDuration > 45 || fileSize > 2_500_000) {
      return jsonResponse(
        {
          error:
            "Esse áudio parece uma música inteira (vinhetas têm limite de 45s / 2,5 MB). Use o botão “+ Enviar músicas” no Banco de Músicas acima!",
        },
        400,
      );
    }
    const durationSec = Math.min(rawDuration, 45);
    if (fileSize <= 0 || fileSize > MAX_JINGLE_BYTES) {
      return jsonResponse({ error: "Tamanho inválido para a vinheta." }, 400);
    }
    const expectedChunks = Math.ceil(fileSize / STUDIO_CHUNK_SIZE);
    if (chunkCount !== expectedChunks || chunkCount > 12) {
      return jsonResponse({ error: "Contagem de partes inválida para a vinheta." }, 400);
    }

    await env.DB.prepare(
      "DELETE FROM studio_jingles WHERE is_ready = 0 AND created_at < datetime('now', '-1 hour')",
    ).run();

    const dupJingle = await env.DB.prepare(
      "SELECT id FROM studio_jingles WHERE is_ready = 1 AND lower(trim(name)) = lower(trim(?1)) LIMIT 1",
    )
      .bind(name)
      .first<{ id: string }>();
    if (dupJingle) {
      return jsonResponse({ error: `Já existe uma vinheta chamada "${name}".` }, 409);
    }

    const jingleId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO studio_jingles (id, name, duration_sec, mime_type, file_size, chunk_count, is_ready)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)`,
    )
      .bind(jingleId, name, durationSec, mimeType, fileSize, chunkCount)
      .run();

    return jsonResponse({ jingleId, chunkSize: STUDIO_CHUNK_SIZE }, 201);
  }

  const jingleChunkMatch = /^\/api\/admin\/studio\/jingles\/([^/]+)\/chunk\/(\d+)$/.exec(path);
  if (jingleChunkMatch && method === "PUT") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const jingleId = decodeURIComponent(jingleChunkMatch[1]);
    const chunkIndex = parseInt(jingleChunkMatch[2], 10);

    const jingle = await env.DB.prepare(
      "SELECT id, chunk_count, is_ready FROM studio_jingles WHERE id = ?1 LIMIT 1",
    )
      .bind(jingleId)
      .first<{ id: string; chunk_count: number; is_ready: number }>();

    if (!jingle || jingle.is_ready === 1) {
      return jsonResponse({ error: "Upload de vinheta inválido ou já finalizado." }, 404);
    }
    if (chunkIndex < 0 || chunkIndex >= jingle.chunk_count) {
      return jsonResponse({ error: "Índice de parte inválido." }, 400);
    }

    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > STUDIO_CHUNK_SIZE + 4096) {
      return jsonResponse({ error: "Tamanho da parte inválido." }, 400);
    }

    await env.DB.prepare(
      "INSERT OR REPLACE INTO studio_jingle_chunks (jingle_id, chunk_index, data) VALUES (?1, ?2, ?3)",
    )
      .bind(jingleId, chunkIndex, new Uint8Array(buf))
      .run();

    return jsonResponse({ ok: true, chunkIndex });
  }

  const jingleFinalizeMatch = /^\/api\/admin\/studio\/jingles\/([^/]+)\/finalize$/.exec(path);
  if (jingleFinalizeMatch && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const jingleId = decodeURIComponent(jingleFinalizeMatch[1]);
    const jingle = await env.DB.prepare(
      "SELECT id, name, duration_sec, mime_type, file_size, chunk_count, created_at FROM studio_jingles WHERE id = ?1 LIMIT 1",
    )
      .bind(jingleId)
      .first<StudioJingleRow>();

    if (!jingle) return jsonResponse({ error: "Vinheta não encontrada." }, 404);

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) as total FROM studio_jingle_chunks WHERE jingle_id = ?1",
    )
      .bind(jingleId)
      .first<{ total: number }>();

    if ((countRow?.total ?? 0) !== jingle.chunk_count) {
      return jsonResponse({ error: "Upload da vinheta incompleto." }, 400);
    }

    await env.DB.prepare("UPDATE studio_jingles SET is_ready = 1 WHERE id = ?1").bind(jingleId).run();
    return jsonResponse({ ok: true, jingle: toJingleDto(jingle) }, 200);
  }

  const jingleTriggerMatch = /^\/api\/admin\/studio\/jingles\/([^/]+)\/trigger$/.exec(path);
  if (jingleTriggerMatch && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const jingleId = decodeURIComponent(jingleTriggerMatch[1]);
    const body = await parseJsonBody<{ duckLevel?: number }>(request);

    const jingle = await env.DB.prepare(
      "SELECT id, name, duration_sec, mime_type, file_size, chunk_count, created_at FROM studio_jingles WHERE id = ?1 AND is_ready = 1 LIMIT 1",
    )
      .bind(jingleId)
      .first<StudioJingleRow>();

    if (!jingle) return jsonResponse({ error: "Vinheta não encontrada." }, 404);

    const dto = toJingleDto(jingle);
    const stub = env.RADIO_STUDIO.getByName("main-studio");
    const result = await stub.triggerJingle(
      dto.id,
      dto.name,
      dto.audioUrl,
      dto.durationSec,
      body?.duckLevel,
    );

    return jsonResponse({ ok: true, jingle: dto, listenersCount: result.listenersCount });
  }

  const deleteJingleMatch = /^\/api\/admin\/studio\/jingles\/([^/]+)$/.exec(path);
  if (deleteJingleMatch && method === "DELETE") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const jingleId = decodeURIComponent(deleteJingleMatch[1]);
    await env.DB.prepare("DELETE FROM studio_jingle_chunks WHERE jingle_id = ?1").bind(jingleId).run();
    await env.DB.prepare("DELETE FROM studio_jingles WHERE id = ?1").bind(jingleId).run();

    const state = await resolveStudioState(env);
    return jsonResponse(state);
  }

  // --- PLAYLIST SELECTION & ORDERING ---
  if (path === "/api/admin/studio/playlist" && method === "POST") {
    const auth = await requireAdminFn(request, env);
    if (auth instanceof Response) return auth;

    const body = await parseJsonBody<{
      action?: "move" | "shuffle" | "select_all" | "select_none" | "play_selected";
      trackId?: string;
      direction?: "up" | "down";
    }>(request);

    const action = body?.action;
    const [config, tracks] = await Promise.all([getConfigRow(env.DB), getReadyTracks(env.DB)]);

    if (tracks.length === 0) {
      return jsonResponse({ error: "Envie músicas para montar sua programação." }, 400);
    }

    if (action === "move" && body?.trackId && (body.direction === "up" || body.direction === "down")) {
      const idx = tracks.findIndex((t) => t.id === body.trackId);
      if (idx === -1) return jsonResponse({ error: "Música não encontrada." }, 404);
      const targetIdx = body.direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx >= 0 && targetIdx < tracks.length) {
        const reordered = [...tracks];
        const [moved] = reordered.splice(idx, 1);
        reordered.splice(targetIdx, 0, moved);
        await env.DB.batch(
          reordered.map((t, i) =>
            env.DB.prepare("UPDATE studio_tracks SET sort_order = ?1 WHERE id = ?2").bind(i + 1, t.id),
          ),
        );
      }
      const state = await resolveStudioState(env);
      return jsonResponse(state);
    }

    if (action === "shuffle") {
      const shuffled = [...tracks];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      await env.DB.batch(
        shuffled.map((t, i) =>
          env.DB.prepare("UPDATE studio_tracks SET sort_order = ?1 WHERE id = ?2").bind(i + 1, t.id),
        ),
      );
      const firstActive = shuffled.find((t) => t.in_rotation !== 0);
      if (firstActive && config.is_playing) {
        const now = Date.now();
        await env.DB.prepare(
          "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, is_playing = 1, updated_at = datetime('now') WHERE id = 1",
        )
          .bind(firstActive.id, now)
          .run();
        const stub = env.RADIO_STUDIO.getByName("main-studio");
        await stub.notifyTrackUpdate(firstActive.id, now, true);
      }
      const state = await resolveStudioState(env);
      return jsonResponse(state);
    }

    if (action === "select_all") {
      await env.DB.prepare("UPDATE studio_tracks SET in_rotation = 1 WHERE is_ready = 1").run();
      if (!config.current_track_id) {
        const now = Date.now();
        await env.DB.prepare(
          "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, is_playing = 1, updated_at = datetime('now') WHERE id = 1",
        )
          .bind(tracks[0].id, now)
          .run();
        const stub = env.RADIO_STUDIO.getByName("main-studio");
        await stub.notifyTrackUpdate(tracks[0].id, now, true);
      }
      const state = await resolveStudioState(env);
      return jsonResponse(state);
    }

    if (action === "select_none") {
      await env.DB.prepare("UPDATE studio_tracks SET in_rotation = 0 WHERE is_ready = 1").run();
      await env.DB.prepare(
        "UPDATE studio_config SET current_track_id = NULL, track_started_at = NULL, updated_at = datetime('now') WHERE id = 1",
      ).run();
      const stub = env.RADIO_STUDIO.getByName("main-studio");
      await stub.notifyTrackUpdate(null, null, false);
      const state = await resolveStudioState(env);
      return jsonResponse(state);
    }

    if (action === "play_selected") {
      const activeTracks = tracks.filter((t) => t.in_rotation !== 0);
      if (activeTracks.length === 0) {
        return jsonResponse({ error: "Marque pelo menos 1 música na lista para tocar direto." }, 400);
      }
      const firstId = activeTracks[0].id;
      const now = Date.now();
      await env.DB.prepare(
        "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, is_playing = 1, updated_at = datetime('now') WHERE id = 1",
      )
        .bind(firstId, now)
        .run();
      const stub = env.RADIO_STUDIO.getByName("main-studio");
      await stub.notifyTrackUpdate(firstId, now, true);
      const state = await resolveStudioState(env);
      return jsonResponse(state);
    }

    return jsonResponse({ error: "Ação de programação inválida." }, 400);
  }

  // --- AUTODJ PLAYBACK CONTROLS ---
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

    if (action === "play_track" && body?.trackId) {
      const found = tracks.find((t) => t.id === body.trackId);
      if (!found) return jsonResponse({ error: "Música não encontrada." }, 404);
      if (found.in_rotation === 0) {
        await env.DB.prepare("UPDATE studio_tracks SET in_rotation = 1 WHERE id = ?1").bind(found.id).run();
      }
      const startedAt = Date.now();
      await env.DB.prepare(
        "UPDATE studio_config SET current_track_id = ?1, track_started_at = ?2, is_playing = 1, updated_at = datetime('now') WHERE id = 1",
      )
        .bind(found.id, startedAt)
        .run();
      const stub = env.RADIO_STUDIO.getByName("main-studio");
      await stub.notifyTrackUpdate(found.id, startedAt, true);
      const state = await resolveStudioState(env);
      return jsonResponse(state);
    }

    const activeTracks = tracks.filter((t) => t.in_rotation !== 0);
    if (activeTracks.length === 0) {
      return jsonResponse({ error: "Marque pelo menos uma música na seleção para tocar direto." }, 400);
    }

    const currentIdx = Math.max(
      0,
      activeTracks.findIndex((t) => t.id === config.current_track_id),
    );
    let targetId = activeTracks[currentIdx].id;
    let startedAt = Date.now();
    let isPlaying = Boolean(config.is_playing);

    if (action === "play") {
      isPlaying = true;
    } else if (action === "pause") {
      isPlaying = false;
      startedAt = config.track_started_at ?? Date.now();
    } else if (action === "next") {
      targetId = activeTracks[(currentIdx + 1) % activeTracks.length].id;
      isPlaying = true;
    } else if (action === "prev") {
      targetId = activeTracks[(currentIdx - 1 + activeTracks.length) % activeTracks.length].id;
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
