"""Courte description Wikidata (CC0) de chaque joueur, en français et en anglais, pour la biographie.

Sortie (cache relançable) : data-raw/descriptions.json  {qid: [fr, en]}
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_wikidata import sparql, qid, val  # noqa: E402

RAW = Path(__file__).resolve().parent.parent / "data-raw"

Q = """SELECT ?p ?fr ?en WHERE { VALUES ?p { %s }
  OPTIONAL { ?p schema:description ?fr FILTER(LANG(?fr) = "fr") }
  OPTIONAL { ?p schema:description ?en FILTER(LANG(?en) = "en") } }"""


def main():
    players = json.load(open(RAW / "players.json", encoding="utf-8"))
    path = RAW / "descriptions.json"
    out = json.load(open(path, encoding="utf-8")) if path.exists() else {}
    todo = [i for i in players if i not in out]
    for n in range(0, len(todo), 300):
        chunk = todo[n:n + 300]
        for b in sparql(Q % " ".join("wd:" + i for i in chunk)):
            out[qid(b["p"]["value"])] = [val(b, "fr"), val(b, "en")]
        for i in chunk:
            out.setdefault(i, [None, None])
        json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False)
        print(f"{min(n + 300, len(todo))}/{len(todo)}", flush=True)
        time.sleep(0.5)
    print("done")


if __name__ == "__main__":
    main()
