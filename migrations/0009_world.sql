-- Événements uniques du jeu (ex. « goat » : le premier joueur qui a tiré la carte GOAT, et quand)
CREATE TABLE world (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  at INTEGER NOT NULL
);
