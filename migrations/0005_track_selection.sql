-- Add in_rotation flag so the admin can select which uploaded tracks play continuously in AutoDJ
ALTER TABLE studio_tracks ADD COLUMN in_rotation INTEGER NOT NULL DEFAULT 1;
