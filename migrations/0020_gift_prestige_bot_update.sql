-- Mise à jour « IA selon le rang, Marcelo, photos » : un Prestige offert à tous les joueurs (en plus de ceux qu'ils ont déjà)
UPDATE users SET gifts = json_set(COALESCE(gifts, '{}'), '$.prestige', COALESCE(json_extract(gifts, '$.prestige'), 0) + 1);
