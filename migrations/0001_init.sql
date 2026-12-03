-- Raretés : 0 Commune, 1 Peu commune, 2 Rare, 3 Épique, 4 Légendaire, 5 Historique, 6 GOAT
CREATE TABLE cards (
  id INTEGER PRIMARY KEY,          -- rang dans le catalogue (1 = la plus rare)
  qid TEXT NOT NULL,               -- identifiant Wikidata
  name TEXT NOT NULL,
  rarity INTEGER NOT NULL,
  club_id TEXT,                    -- album
  club TEXT,
  season TEXT                      -- saison du prime (cartes choisies à la main)
);
CREATE INDEX cards_rarity ON cards(rarity);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  stock INTEGER NOT NULL DEFAULT 10,          -- boosters gratuits en réserve
  stock_at INTEGER NOT NULL,                  -- horodatage (ms) du dernier calcul du stock
  daily_at TEXT,                              -- date (AAAA-MM-JJ) du dernier pack du jour
  pity INTEGER NOT NULL DEFAULT 0,            -- boosters ouverts depuis la dernière Historique+
  opened INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE owned (
  user_id TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty >= 0),
  first_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, card_id)
);
CREATE INDEX owned_card ON owned(card_id);

-- Fil des gros tirages (Légendaire et plus)
CREATE TABLE pulls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  status TEXT NOT NULL DEFAULT 'open',   -- open | sold | cancelled
  buyer_id TEXT,
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX listings_open ON listings(status, card_id);

-- Verrous : une annonce ou un échange ne peut être clôturé qu'une seule fois
-- (la clé primaire fait échouer toute la transaction si quelqu'un est passé avant)
CREATE TABLE locks (
  key TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);

CREATE TABLE trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  give TEXT NOT NULL,     -- JSON : ids des cartes données par from_id
  want TEXT NOT NULL,     -- JSON : ids des cartes demandées à to_id
  status TEXT NOT NULL DEFAULT 'pending', -- pending | accepted | declined | cancelled
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX trades_to ON trades(to_id, status);
CREATE INDEX trades_from ON trades(from_id, status);
