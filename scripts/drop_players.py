"""Retire des joueurs du catalogue déjà en ligne, sans tout reconstruire (les raretés des autres cartes ne bougent pas).

Joueurs retirés : les joueuses repérées par scripts/check_players.py (data-raw/check_players.json, clé « women »).
Écrit :
  public/data/cards.json       sans ces cartes
  data-raw/cards_built.json    idem (le prochain déploiement les considère comme retirées)
  data-raw/seed-diff.sql       suppression des cartes et de tout ce qui y fait référence (collections, ventes…)
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-raw"


def main():
    chk = json.load(open(RAW / "check_players.json", encoding="utf-8"))
    # joueuses (pour l'instant) et sportifs d'autres disciplines (football américain, rugby, hockey…)
    women = {q for q, _ in chk["women"]} | {q for q, _ in chk.get("other_sport", [])}
    built = json.load(open(RAW / "cards_built.json", encoding="utf-8"))  # id -> [id, qid, nom, rareté, ...]
    gone = sorted(int(k) for k, r in built.items() if r[1] in women)
    if not gone:
        print("rien à retirer")
        return
    keep = {k: r for k, r in built.items() if int(k) not in set(gone)}
    json.dump(keep, open(RAW / "cards_built.json", "w", encoding="utf-8"), ensure_ascii=False)

    pub_path = ROOT / "public/data/cards.json"
    pub = json.load(open(pub_path, encoding="utf-8"))
    pub["cards"] = [c for c in pub["cards"] if c[0] not in set(gone)]
    used = {c[5] for c in pub["cards"] if c[5]}
    pub["clubs"] = {k: v for k, v in pub["clubs"].items() if k in used}  # clubs sans aucune carte : plus d'album
    json.dump(pub, open(pub_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    ids = ",".join(map(str, gone))
    with open(RAW / "seed-diff.sql", "w", encoding="utf-8") as f:
        for table in ("owned", "pulls", "favorites", "notifications", "sales", "bids"):
            if table == "bids":
                f.write(f"DELETE FROM bids WHERE auction_id IN (SELECT id FROM auctions WHERE card_id IN ({ids}));\n")
            else:
                f.write(f"DELETE FROM {table} WHERE card_id IN ({ids});\n")
        f.write(f"DELETE FROM listings WHERE card_id IN ({ids});\n")
        f.write(f"DELETE FROM auctions WHERE card_id IN ({ids});\n")
        f.write(f"DELETE FROM cards WHERE id IN ({ids});\n")
        f.write("SELECT 1;\n")
    print(len(gone), "cartes retirées ;", len(pub["cards"]), "restantes")


if __name__ == "__main__":
    main()
