-- Matchs : équipe enregistrée de chaque joueur ({ f: formation, s: 11 numéros de carte ou null }) et sa note
ALTER TABLE users ADD COLUMN team TEXT;
ALTER TABLE users ADD COLUMN team_ovr INTEGER;
-- Matchs joués (amicaux pour l'instant) : les deux équipes au moment du match, le score et le déroulé
CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  home_id TEXT NOT NULL,
  away_id TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  hs INTEGER NOT NULL,
  aws INTEGER NOT NULL,
  events TEXT NOT NULL,
  seed INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX matches_home ON matches(home_id, at);
CREATE INDEX matches_away ON matches(away_id, at);
