-- Track which D1 media shard holds a track's audio chunks (0 = primary DB, 1..8 = MEDIA_DB_1..MEDIA_DB_8)
ALTER TABLE studio_tracks ADD COLUMN storage_shard INTEGER NOT NULL DEFAULT 0;
