-- Boosters offerts par type (ex. {"prestige": 1}) : utilisés avant de payer en €
ALTER TABLE users ADD COLUMN gifts TEXT NOT NULL DEFAULT '{}';
-- Mise à jour du Prestige (que des Légendaires) : un Prestige offert à tous les joueurs
UPDATE users SET gifts = '{"prestige":1}';
