-- Profil public : vitrine des cartes préférées (JSON : liste d'ids de cartes, 8 au maximum)
ALTER TABLE users ADD COLUMN showcase TEXT;

-- Classement : compteurs tenus à jour par la base elle-même (le classement lit 50 lignes au lieu de toutes les collections)
ALTER TABLE users ADD COLUMN uniq INTEGER NOT NULL DEFAULT 0;   -- joueurs différents possédés
ALTER TABLE users ADD COLUMN top INTEGER NOT NULL DEFAULT 0;    -- dont Historique ou GOAT
CREATE INDEX users_rank ON users(uniq DESC, top DESC);

UPDATE users SET
  uniq = (SELECT COUNT(*) FROM owned o WHERE o.user_id = users.id AND o.qty > 0),
  top = (SELECT COUNT(*) FROM owned o JOIN cards c ON c.id = o.card_id WHERE o.user_id = users.id AND o.qty > 0 AND c.rarity >= 5);

CREATE TRIGGER owned_insert AFTER INSERT ON owned WHEN NEW.qty > 0
BEGIN
  UPDATE users SET uniq = uniq + 1,
    top = top + (SELECT CASE WHEN rarity >= 5 THEN 1 ELSE 0 END FROM cards WHERE id = NEW.card_id)
  WHERE id = NEW.user_id;
END;

CREATE TRIGGER owned_gain AFTER UPDATE OF qty ON owned WHEN OLD.qty = 0 AND NEW.qty > 0
BEGIN
  UPDATE users SET uniq = uniq + 1,
    top = top + (SELECT CASE WHEN rarity >= 5 THEN 1 ELSE 0 END FROM cards WHERE id = NEW.card_id)
  WHERE id = NEW.user_id;
END;

CREATE TRIGGER owned_loss AFTER UPDATE OF qty ON owned WHEN OLD.qty > 0 AND NEW.qty = 0
BEGIN
  UPDATE users SET uniq = uniq - 1,
    top = top - (SELECT CASE WHEN rarity >= 5 THEN 1 ELSE 0 END FROM cards WHERE id = NEW.card_id)
  WHERE id = NEW.user_id;
END;

CREATE TRIGGER owned_delete AFTER DELETE ON owned WHEN OLD.qty > 0
BEGIN
  UPDATE users SET uniq = uniq - 1,
    top = top - (SELECT CASE WHEN rarity >= 5 THEN 1 ELSE 0 END FROM cards WHERE id = OLD.card_id)
  WHERE id = OLD.user_id;
END;
