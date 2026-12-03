-- Marcelo : brésilien (et non espagnol), carte de base Légendaire, et une carte Historique Real Madrid 2017-18
UPDATE cards SET rarity = 4, flag = 'br' WHERE id = 166 AND qid = 'Q38136';
INSERT OR IGNORE INTO cards (id, qid, name, rarity, club_id, club, season, flag) VALUES
(8170, 'Q38136', 'Marcelo', 5, 'Q8682', 'Real Madrid CF', '2017-18', 'br');
