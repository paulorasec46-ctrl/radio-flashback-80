-- Rádio Flashback 80 — Cartucheira de vinhetas e personalização do nome da rádio

ALTER TABLE studio_config ADD COLUMN app_name TEXT NOT NULL DEFAULT 'Rádio Flashback 80';
ALTER TABLE studio_config ADD COLUMN app_subtitle TEXT NOT NULL DEFAULT 'Sintonizador Web FM • Clássicos de 1980–1989';
ALTER TABLE studio_config ADD COLUMN jingle_every_n INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS studio_jingles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  duration_sec REAL NOT NULL DEFAULT 6,
  mime_type TEXT NOT NULL DEFAULT 'audio/wav',
  file_size INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  is_ready INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_studio_jingles_ready ON studio_jingles(is_ready, created_at DESC);

CREATE TABLE IF NOT EXISTS studio_jingle_chunks (
  jingle_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (jingle_id, chunk_index),
  FOREIGN KEY (jingle_id) REFERENCES studio_jingles(id) ON DELETE CASCADE
);
