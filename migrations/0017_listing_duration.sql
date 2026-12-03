-- Annonces à durée choisie (1 h, 12 h ou 24 h) : date de fin de l'annonce.
-- Les annonces déjà en ligne (avant : 7 jours) restent encore 24 h à partir de maintenant.
ALTER TABLE listings ADD COLUMN expires_at INTEGER;
UPDATE listings SET expires_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 + 86400000 WHERE status = 'open';
CREATE INDEX listings_expiry ON listings(status, expires_at);
