-- Missions : une récompense ne peut être réclamée qu'une fois (clé primaire)
CREATE TABLE claims (
  user_id TEXT NOT NULL,
  mission TEXT NOT NULL,          -- ex. « album:Q7156 », « col:1000 », « packs:100 »
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, mission)
);

-- Profil : titre affiché et personnalisation (JSON : bannière, couleur, devise)
ALTER TABLE users ADD COLUMN title TEXT;
ALTER TABLE users ADD COLUMN style TEXT;
