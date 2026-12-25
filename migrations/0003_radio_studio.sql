-- Rádio Flashback 80 — Estúdio próprio (banco de músicas + programação sincronizada)

CREATE TABLE IF NOT EXISTS studio_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  station_name TEXT NOT NULL DEFAULT 'Rádio Paulo 80 (Ao Vivo)',
  frequency TEXT NOT NULL DEFAULT '89.9 FM',
  tagline TEXT NOT NULL DEFAULT 'Programação própria e locução ao vivo direto do estúdio',
  host_name TEXT NOT NULL DEFAULT 'Paulo',
  is_enabled INTEGER NOT NULL DEFAULT 1,
  current_track_id TEXT,
  track_started_at INTEGER,
  is_playing INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO studio_config (id) VALUES (1);

CREATE TABLE IF NOT EXISTS studio_tracks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT 'Anos 80',
  duration_sec REAL NOT NULL DEFAULT 180,
  mime_type TEXT NOT NULL DEFAULT 'audio/mpeg',
  file_size INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  is_ready INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_studio_tracks_order ON studio_tracks(is_ready, sort_order, created_at);

CREATE TABLE IF NOT EXISTS studio_track_chunks (
  track_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (track_id, chunk_index),
  FOREIGN KEY (track_id) REFERENCES studio_tracks(id) ON DELETE CASCADE
);
