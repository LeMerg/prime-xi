-- Amis : une ligne par sens. Demande X → Y = (X, Y, 'pending') ; une fois acceptée, (X, Y) et (Y, X) sont 'accepted'
CREATE TABLE friends (
  user_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX friends_incoming ON friends(friend_id, status);

-- Récompense de connexion journalière : jour du cycle de 7 (1 à 7) et date (AAAA-MM-JJ) de la dernière récupération
ALTER TABLE users ADD COLUMN streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN streak_at TEXT;

CREATE INDEX users_referred ON users(referred_by);
