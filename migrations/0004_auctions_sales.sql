-- Enchères en direct : la carte est bloquée pendant l'enchère, la mise du meilleur enchérisseur est réservée
CREATE TABLE auctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  start_price INTEGER NOT NULL CHECK (start_price > 0),
  current_price INTEGER NOT NULL,          -- = prix de départ tant que personne n'a misé
  current_bidder TEXT,                     -- NULL tant que personne n'a misé
  bids INTEGER NOT NULL DEFAULT 0,
  ends_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',     -- open | settled
  created_at INTEGER NOT NULL
);
CREATE INDEX auctions_open ON auctions(status, ends_at);

CREATE TABLE bids (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  auction_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX bids_auction ON bids(auction_id, id);

-- Historique des ventes (marché + enchères) : sert au graphique de la valeur des cartes
CREATE TABLE sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id INTEGER NOT NULL,
  price INTEGER NOT NULL,
  kind TEXT NOT NULL,                      -- market | auction
  at INTEGER NOT NULL
);
CREATE INDEX sales_card ON sales(card_id, at);
