-- 5 nouvelles cartes Historique : ajoutées au catalogue par scripts/add_cards.py
-- (Neymar et Mbappé jeunes ; Kaká, George Weah, Bobby Moore, qui n'avaient pas de carte Historique)
INSERT OR IGNORE INTO cards (id, qid, name, rarity, club_id, club, season, flag) VALUES
(8162, 'Q142794', 'Neymar', 5, 'Q80955', 'Santos FC', '2010-11', 'br'),
(8166, 'Q21621995', 'Kylian Mbappé', 5, 'Q180305', 'AS Monaco FC', '2016-17', 'fr'),
(8167, 'Q531814', 'Kaká', 5, 'Q1543', 'AC Milan', '2007-08', 'br'),
(8168, 'Q173139', 'George Weah', 5, 'Q483020', 'Paris Saint-Germain FC', '1992-93', 'lr'),
(8169, 'Q191492', 'Bobby Moore', 5, 'Q18747', 'West Ham United FC', '1963-64', 'gb-eng');
