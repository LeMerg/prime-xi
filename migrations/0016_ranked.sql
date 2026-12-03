-- Matchs classés : points de la saison, saison en cours, matchs classés joués cette saison, victoires (tout temps)
ALTER TABLE users ADD COLUMN rank_pts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN season TEXT;
ALTER TABLE users ADD COLUMN season_played INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN wins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN day_won INTEGER NOT NULL DEFAULT 0;
-- Type de match (friendly | ranked), points gagnés ou perdus et € gagnés par celui qui a lancé le match
ALTER TABLE matches ADD COLUMN kind TEXT NOT NULL DEFAULT 'friendly';
ALTER TABLE matches ADD COLUMN pts INTEGER;
ALTER TABLE matches ADD COLUMN reward INTEGER;
CREATE INDEX matches_ranked ON matches(home_id, kind, at);
CREATE INDEX users_season_rank ON users(season, rank_pts);
-- Fin de saison : rang atteint et récompenses reçues
CREATE TABLE season_results (
  user_id TEXT NOT NULL,
  season TEXT NOT NULL,
  pts INTEGER NOT NULL,
  tier TEXT NOT NULL,
  coins INTEGER NOT NULL,
  packs INTEGER NOT NULL,
  prestige INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, season)
);
