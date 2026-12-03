-- Parrainage : chaque joueur a un code ; récompense versée quand le filleul se connecte avec Discord
ALTER TABLE users ADD COLUMN ref_code TEXT;
CREATE UNIQUE INDEX users_ref ON users(ref_code) WHERE ref_code IS NOT NULL;
ALTER TABLE users ADD COLUMN referred_by TEXT;
ALTER TABLE users ADD COLUMN ref_credited INTEGER NOT NULL DEFAULT 0;
-- Boosters gratuits offerts (parrainage) : s'ajoutent à la réserve et ne sont pas plafonnés
ALTER TABLE users ADD COLUMN bonus INTEGER NOT NULL DEFAULT 0 CHECK (bonus >= 0);

-- Nationalité de la carte (code drapeau), pour le booster « Nation du jour »
ALTER TABLE cards ADD COLUMN flag TEXT;
CREATE INDEX cards_flag ON cards(flag, rarity);
