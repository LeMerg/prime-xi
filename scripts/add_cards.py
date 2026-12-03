"""Ajoute des cartes au catalogue en ligne SANS reconstruire tout le catalogue
(build_catalog.py ne reproduit plus exactement le catalogue déployé : photos changées à la main, joueurs retirés).

Une carte ajoutée ici peut être une 2e carte « saison » d'un joueur qui en a déjà une (ex. Neymar jeune à Santos) :
sa clé dans card_ids.json est « QID#saison ». Les champs du joueur (poste, nation, naissance, bio) sont repris
de sa carte existante.

Sorties : public/data/cards.json, public/data/bios/*.json, scripts/card_ids.json,
          data-raw/add-cards.sql (à exécuter sur la base D1)
Usage : python scripts/add_cards.py
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# (QID du joueur, rareté, saison, club QID, photo Commons, crédit, cadrage)
NEW_CARDS = [
    ("Q142794", 5, "2010-11", "Q80955", "Neymar Junior the Future of Brazil.jpg",
     "Christopher Johnson from Tokyo, Japan · CC BY-SA 2.0", "55% 30%"),
    ("Q21621995", 5, "2016-17", "Q180305", "Kylian Mbappe 2017.jpg", "Biser Todorov · CC BY 4.0", "40% 5%"),
    # Légendes sans carte Historique : une 2e carte, d'une autre saison que leur Légendaire
    ("Q531814", 5, "2007-08", "Q1543", "Kaka of AC Milan, April 19, 2009.jpg", "gowestphoto · CC BY 2.0", "50% 12%"),
    ("Q173139", 5, "1992-93", "Q483020", "Coppa UEFA 1992-93 - Napoli vs PSG - George Weah.jpg",
     "Unknown author · Public domain", "50% 15%"),
    ("Q191492", 5, "1963-64", "Q18747", "Bobby Moore vs Josef Masopust 1963.jpg",
     "Bilsen, Joop van / Anefo · CC BY-SA 3.0 nl", "55% 8%"),
    # Marcelo : 3e Ligue des champions d'affilée avec le Real Madrid
    ("Q38136", 5, "2017-18", "Q8682", "Al Jazira Club v Real Madrid CF, 13 December 2017 - 05.jpg",
     "Hadi Abyar · CC BY 4.0", "52% 15%"),
]
NEW_CLUBS = {}
VERSION = "2026-11-07"


def main():
    cat_path = ROOT / "public/data/cards.json"
    cat = json.load(open(cat_path, encoding="utf-8"))
    ids_path = ROOT / "scripts/card_ids.json"
    ids = json.load(open(ids_path, encoding="utf-8"))
    by_qid = {}
    for row in cat["cards"]:
        if row[10] and row[1]:
            by_qid.setdefault(row[10], row)  # (la première carte du joueur : la plus rare)
    for cid, names in NEW_CLUBS.items():
        cat["clubs"].setdefault(cid, names)

    next_id = max(ids.values()) + 1
    added, sql = [], []
    bios = {}
    for qid, rarity, season, club, img, credit, focus in NEW_CARDS:
        key = f"{qid}#{season}"
        if key in ids:
            print("  déjà présente :", key)
            continue
        base = by_qid[qid]
        assert club in cat["clubs"], club
        new_id = next_id
        next_id += 1
        ids[key] = new_id
        h = hashlib.md5(img.replace(" ", "_").encode()).hexdigest()[:2]
        # [id, name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h]
        row = [new_id, base[1], rarity, base[3], base[4], club, season, base[7], img, credit, qid, base[11], focus, h]
        cat["cards"].append(row)
        added.append(row)
        # La bio du joueur est celle de sa carte existante
        src_chunk = base[0] // 500
        if src_chunk not in bios:
            bios[src_chunk] = json.load(open(ROOT / f"public/data/bios/{src_chunk}.json", encoding="utf-8"))
        bio = bios[src_chunk].get(str(base[0]))
        if bio is not None:
            dst_chunk = new_id // 500
            if dst_chunk not in bios:
                p = ROOT / f"public/data/bios/{dst_chunk}.json"
                bios[dst_chunk] = json.load(open(p, encoding="utf-8")) if p.exists() else {}
            bios[dst_chunk][str(new_id)] = bio
        esc = lambda s: "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"
        sql.append(f"({new_id}, {esc(qid)}, {esc(base[1])}, {rarity}, {esc(club)}, {esc(cat['clubs'][club][0])}, {esc(season)}, {esc(base[4])})")
        print(f"  #{new_id} {base[1]} {season} ({cat['clubs'][club][0]})")

    if not added:
        return
    cat["version"] = VERSION
    json.dump(cat, open(cat_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for chunk, entries in bios.items():
        json.dump(entries, open(ROOT / f"public/data/bios/{chunk}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(ids, open(ids_path, "w", encoding="utf-8"), indent=0, sort_keys=True)
    # Instantanés du catalogue (seed-diff de build_catalog.py) : sans ça, les nouvelles cartes passeraient pour supprimées
    for snap in ("cards_built.json", "cards_deployed.json"):
        sp = ROOT / "data-raw" / snap
        d = json.load(open(sp, encoding="utf-8"))
        for r in added:
            d[str(r[0])] = [r[0], r[10], r[1], r[2], r[5], cat["clubs"][r[5]][0], r[6], r[4]]
        json.dump(d, open(sp, "w", encoding="utf-8"), ensure_ascii=False)
    with open(ROOT / "data-raw/add-cards.sql", "w", encoding="utf-8") as f:
        f.write("INSERT OR IGNORE INTO cards (id, qid, name, rarity, club_id, club, season, flag) VALUES\n" + ",\n".join(sql) + ";\n")
    print(len(added), "carte(s) ajoutée(s)")


if __name__ == "__main__":
    main()
