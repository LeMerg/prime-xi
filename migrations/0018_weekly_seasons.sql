-- Saisons classées : une par semaine (« 2026-W45 ») au lieu d'une par mois (« 2026-11 »).
-- Les joueurs déjà dans la saison de novembre passent dans la semaine en cours avec leurs points, sans fin de saison.
UPDATE users SET season = '2026-W45' WHERE season = '2026-11';
