-- Joueurs mis en favoris (pour être prévenu quand ils arrivent sur le marché)
CREATE TABLE favorites (
  user_id TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, card_id)
);
CREATE INDEX favorites_card ON favorites(card_id);

-- Notifications : favori mis en vente / aux enchères, carte vendue
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,              -- fav_listing, fav_auction, sold, auction_sold
  card_id INTEGER NOT NULL,
  price INTEGER,
  ref INTEGER,                     -- annonce ou enchère concernée
  actor TEXT,                      -- pseudo du vendeur ou de l'acheteur
  created_at INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX notifications_user ON notifications(user_id, id DESC);

-- Missions du jour : compteurs remis à zéro chaque jour (day_at = AAAA-MM-JJ)
ALTER TABLE users ADD COLUMN day_at TEXT;
ALTER TABLE users ADD COLUMN day_opened INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN day_listed INTEGER NOT NULL DEFAULT 0;

-- Anti auto-parrainage : empreintes (hachées) de l'appareil et du réseau
ALTER TABLE users ADD COLUMN device TEXT;
ALTER TABLE users ADD COLUMN ip_hash TEXT;
CREATE INDEX users_device ON users(device);
CREATE INDEX users_ip ON users(ip_hash);
