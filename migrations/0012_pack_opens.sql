-- Journal des boosters ouverts : quel booster, combien, pour combien d'€, et les raretés obtenues
CREATE TABLE pack_opens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  pack TEXT NOT NULL,
  count INTEGER NOT NULL,
  cost INTEGER NOT NULL,
  rarities TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX pack_opens_user ON pack_opens(user_id, at);
CREATE INDEX pack_opens_pack ON pack_opens(pack, at);
