-- Salon de discussion en direct (un seul salon pour tout le jeu)
CREATE TABLE chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX chat_user ON chat(user_id, id DESC);
