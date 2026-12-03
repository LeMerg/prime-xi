"""Vérifie le catalogue sur Wikidata : uniquement des footballeurs, et pas de joueuses (pour l'instant).

Entrée : data-raw/cards_built.json (QID de chaque carte)
Sortie : data-raw/check_players.json  { "women": [...], "not_football": [...] }  (QID + nom)
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_wikidata import sparql, qid  # noqa: E402

RAW = Path(__file__).resolve().parent.parent / "data-raw"
FOOTBALLER = "Q937857"                       # footballeur (football association)
FEMALE = {"Q6581072", "Q1052281"}            # femme, femme trans

Q = """SELECT ?p ?sex ?occ WHERE {
  VALUES ?p { %s }
  OPTIONAL { ?p wdt:P21 ?sex }
  OPTIONAL { ?p wdt:P106 ?occ }
}"""


def main():
    cards = json.load(open(RAW / "cards_built.json", encoding="utf-8"))  # id -> [id, qid, nom, rareté, ...]
    names = {r[1]: r[2] for r in cards.values() if r[1]}
    ids = list(names)
    sexes, occs = {}, {}
    for k in range(0, len(ids), 200):
        part = ids[k:k + 200]
        for b in sparql(Q % " ".join(f"wd:{i}" for i in part)):
            p = qid(b["p"]["value"])
            if "sex" in b:
                sexes.setdefault(p, set()).add(qid(b["sex"]["value"]))
            if "occ" in b:
                occs.setdefault(p, set()).add(qid(b["occ"]["value"]))
        print(f"{min(k + 200, len(ids))}/{len(ids)}", flush=True)
    women = [[i, names[i]] for i in ids if sexes.get(i, set()) & FEMALE]
    not_football = [[i, names[i], sorted(occs.get(i, []))] for i in ids if FOOTBALLER not in occs.get(i, set())]
    json.dump({"women": women, "not_football": not_football}, open(RAW / "check_players.json", "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print("women:", len(women), "not football:", len(not_football))


if __name__ == "__main__":
    main()
