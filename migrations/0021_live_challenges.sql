-- Défis en direct : un joueur en défie un autre, qui accepte ; les deux regardent le même match au même moment
CREATE TABLE challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | accepted | declined | cancelled (expiré : calculé à la lecture)
  created_at INTEGER NOT NULL,
  match_id INTEGER
);
CREATE INDEX challenges_to ON challenges(to_id, status, created_at);
CREATE INDEX challenges_from ON challenges(from_id, created_at);
-- Match en direct : heure du coup d'envoi commune aux deux joueurs, et les € gagnés par celui qui a été défié
ALTER TABLE matches ADD COLUMN start_at INTEGER;
ALTER TABLE matches ADD COLUMN away_reward INTEGER;
