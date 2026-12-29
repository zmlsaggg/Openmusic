CREATE TABLE IF NOT EXISTS fan_chart_tracks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  artwork_url TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS fan_chart_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_key TEXT NOT NULL,
  track_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'like')),
  created_at INTEGER NOT NULL,
  FOREIGN KEY (track_id) REFERENCES fan_chart_tracks(id) ON DELETE CASCADE,
  UNIQUE (month_key, track_id, viewer_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_fan_chart_month_track
  ON fan_chart_events (month_key, track_id);
CREATE INDEX IF NOT EXISTS idx_fan_chart_month_event
  ON fan_chart_events (month_key, event_type);
