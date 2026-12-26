import { DurableObject } from "cloudflare:workers";

interface WsAttachment {
  role: "host" | "listener";
  name: string;
}

export interface StudioBroadcastState {
  micLive: boolean;
  hostName: string;
  duckLevel: number;
  listenersCount: number;
  currentTrackId: string | null;
  trackStartedAt: number | null;
  isPlaying: boolean;
}

export class RadioStudioDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS studio_live_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          mic_live INTEGER NOT NULL DEFAULT 0,
          host_name TEXT NOT NULL DEFAULT 'Paulo',
          duck_level REAL NOT NULL DEFAULT 0.18,
          current_track_id TEXT,
          track_started_at INTEGER,
          is_playing INTEGER NOT NULL DEFAULT 1
        )
      `);
      this.ctx.storage.sql.exec(`INSERT OR IGNORE INTO studio_live_state (id) VALUES (1)`);
    });
  }

  private readState(): StudioBroadcastState {
    const row = this.ctx.storage.sql
      .exec<{
        mic_live: number;
        host_name: string;
        duck_level: number;
        current_track_id: string | null;
        track_started_at: number | null;
        is_playing: number;
      }>("SELECT mic_live, host_name, duck_level, current_track_id, track_started_at, is_playing FROM studio_live_state WHERE id = 1")
      .one();

    const sockets = this.ctx.getWebSockets();
    const hostConnected = sockets.some((ws) => {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      return att?.role === "host";
    });
    const listenersCount = sockets.filter((ws) => {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      return att?.role === "listener";
    }).length;

    const micLive = Boolean(row.mic_live) && hostConnected;
    if (Boolean(row.mic_live) && !hostConnected) {
      this.ctx.storage.sql.exec("UPDATE studio_live_state SET mic_live = 0 WHERE id = 1");
    }

    return {
      micLive,
      hostName: row.host_name,
      duckLevel: row.duck_level,
      listenersCount,
      currentTrackId: row.current_track_id,
      trackStartedAt: row.track_started_at,
      isPlaying: Boolean(row.is_playing),
    };
  }

  private broadcastJson(payload: unknown, exclude?: WebSocket): void {
    const text = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      try {
        ws.send(text);
      } catch {
        try {
          ws.close(1011, "send_failed");
        } catch {
          // ignore close errors
        }
      }
    }
  }

  private broadcastBinaryToListeners(chunk: ArrayBuffer, sender: WebSocket): number {
    let delivered = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === sender) continue;
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (att?.role === "host") continue;
      try {
        ws.send(chunk);
        delivered++;
      } catch {
        try {
          ws.close(1011, "send_failed");
        } catch {
          // ignore close errors
        }
      }
    }
    return delivered;
  }

  async getLiveState(): Promise<StudioBroadcastState> {
    return this.readState();
  }

  async notifyTrackUpdate(
    currentTrackId: string | null,
    trackStartedAt: number | null,
    isPlaying: boolean,
    hostName?: string,
  ): Promise<StudioBroadcastState> {
    if (hostName) {
      this.ctx.storage.sql.exec(
        "UPDATE studio_live_state SET current_track_id = ?, track_started_at = ?, is_playing = ?, host_name = ? WHERE id = 1",
        currentTrackId,
        trackStartedAt,
        isPlaying ? 1 : 0,
        hostName,
      );
    } else {
      this.ctx.storage.sql.exec(
        "UPDATE studio_live_state SET current_track_id = ?, track_started_at = ?, is_playing = ? WHERE id = 1",
        currentTrackId,
        trackStartedAt,
        isPlaying ? 1 : 0,
      );
    }

    const state = this.readState();
    this.broadcastJson({ type: "studio_state", state });
    return state;
  }

  async triggerJingle(
    jingleId: string,
    name: string,
    audioUrl: string,
    durationSec: number,
    duckLevel?: number,
  ): Promise<{ listenersCount: number }> {
    const state = this.readState();
    const resolvedDuck =
      typeof duckLevel === "number" && duckLevel >= 0 && duckLevel <= 0.8
        ? duckLevel
        : state.duckLevel;
    this.broadcastJson({
      type: "jingle_play",
      jingleId,
      name,
      audioUrl,
      durationSec,
      duckLevel: resolvedDuck,
      triggeredAt: Date.now(),
    });
    return { listenersCount: state.listenersCount };
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const url = new URL(request.url);
    const role: "host" | "listener" = url.searchParams.get("role") === "host" ? "host" : "listener";
    const name = (url.searchParams.get("name") || "Ouvinte").slice(0, 40);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, name } satisfies WsAttachment);

    const state = this.readState();
    try {
      server.send(JSON.stringify({ type: "studio_state", state }));
    } catch {
      // ignore initial send failure
    }
    this.broadcastJson({ type: "listeners_count", listenersCount: state.listenersCount }, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att) return;

    // Live PCM voice frame from Admin host -> relay to all listeners
    if (typeof message !== "string") {
      if (att.role !== "host") return;
      let bytes: ArrayBuffer;
      if (message instanceof ArrayBuffer) {
        bytes = message;
      } else {
        const view = message as ArrayBufferView;
        const copy = new Uint8Array(view.byteLength);
        copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
        bytes = copy.buffer;
      }
      if (bytes.byteLength === 0 || bytes.byteLength > 65_536) return;
      const delivered = this.broadcastBinaryToListeners(bytes, ws);
      try {
        ws.send(JSON.stringify({ type: "voice_ack", delivered, bytes: bytes.byteLength }));
      } catch {
        // ignore ack send failure
      }
      return;
    }

    // Control messages (JSON)
    let parsed: { type?: string; hostName?: string; duckLevel?: number; pcm?: string } | null = null;
    try {
      parsed = JSON.parse(message) as { type?: string; hostName?: string; duckLevel?: number; pcm?: string };
    } catch {
      return;
    }

    if (!parsed || !parsed.type) return;

    if (parsed.type === "mic_start" && att.role === "host") {
      const hostName = (parsed.hostName || att.name || "Locutor").trim().slice(0, 40);
      const duckLevel =
        typeof parsed.duckLevel === "number" && parsed.duckLevel >= 0 && parsed.duckLevel <= 0.8
          ? parsed.duckLevel
          : 0.18;
      this.ctx.storage.sql.exec(
        "UPDATE studio_live_state SET mic_live = 1, host_name = ?, duck_level = ? WHERE id = 1",
        hostName,
        duckLevel,
      );
      const state = this.readState();
      this.broadcastJson({ type: "mic_start", hostName: state.hostName, duckLevel: state.duckLevel, state });
      return;
    }

    if (parsed.type === "mic_stop" && att.role === "host") {
      this.ctx.storage.sql.exec("UPDATE studio_live_state SET mic_live = 0 WHERE id = 1");
      const state = this.readState();
      this.broadcastJson({ type: "mic_stop", state });
      return;
    }

    if (parsed.type === "duck_level" && att.role === "host") {
      if (typeof parsed.duckLevel === "number" && parsed.duckLevel >= 0 && parsed.duckLevel <= 0.8) {
        this.ctx.storage.sql.exec(
          "UPDATE studio_live_state SET duck_level = ? WHERE id = 1",
          parsed.duckLevel,
        );
        const state = this.readState();
        this.broadcastJson({ type: "duck_level", duckLevel: state.duckLevel });
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    const wasHost = att?.role === "host";
    if (wasHost) {
      this.ctx.storage.sql.exec("UPDATE studio_live_state SET mic_live = 0 WHERE id = 1");
    }
    const state = this.readState();
    if (wasHost) {
      this.broadcastJson({ type: "mic_stop", state }, ws);
    }
    this.broadcastJson({ type: "listeners_count", listenersCount: state.listenersCount }, ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
