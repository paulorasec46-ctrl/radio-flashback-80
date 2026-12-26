-- Audio chunk storage table for dedicated Cloudflare D1 media shards
CREATE TABLE IF NOT EXISTS studio_track_chunks (
  track_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (track_id, chunk_index)
);
