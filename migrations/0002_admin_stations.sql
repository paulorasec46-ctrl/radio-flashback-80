-- Rádio Flashback 80 — Estações oficiais gerenciadas pelo administrador

CREATE TABLE IF NOT EXISTS global_stations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL DEFAULT 'WEB FM',
  genre TEXT NOT NULL DEFAULT 'Anos 80',
  tagline TEXT NOT NULL DEFAULT 'Estação oficial da rádio',
  origin TEXT NOT NULL DEFAULT 'Brasil',
  stream_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hidden_stations (
  station_id TEXT PRIMARY KEY,
  hidden_at TEXT NOT NULL DEFAULT (datetime('now'))
);
