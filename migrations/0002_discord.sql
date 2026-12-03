-- Connexion avec Discord : un compte peut être lié à un compte Discord (pseudo et photo repris de Discord)
ALTER TABLE users ADD COLUMN discord_id TEXT;
ALTER TABLE users ADD COLUMN avatar TEXT;
CREATE UNIQUE INDEX users_discord ON users(discord_id) WHERE discord_id IS NOT NULL;

-- Sessions supplémentaires (un même compte connecté sur plusieurs appareils via Discord)
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Jeton anti-falsification de la redirection Discord (valable 10 minutes)
CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  user_id TEXT,
  created_at INTEGER NOT NULL
);

-- Code à usage unique échangé par le navigateur contre une session (valable 2 minutes)
CREATE TABLE login_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
