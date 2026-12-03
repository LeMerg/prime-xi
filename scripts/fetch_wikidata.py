"""Télécharge les infos des footballeurs depuis Wikidata (données CC0).

Entrée : data-raw/top.csv (liste des QID triés par nombre de langues Wikipedia)
Sortie : data-raw/players.json
"""
import csv
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAW = Path(__file__).resolve().parent.parent / "data-raw"
ENDPOINT = "https://query.wikidata.org/sparql"
UA = "PrimeXI-catalog/0.1 (fan project, non-commercial)"
BATCH = 200


def sparql(query):
    data = urllib.parse.urlencode({"query": query}).encode()
    req = urllib.request.Request(ENDPOINT, data=data, headers={
        "User-Agent": UA,
        "Accept": "application/sparql-results+json",
        "Content-Type": "application/x-www-form-urlencoded",
    })
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)["results"]["bindings"]
        except Exception as e:  # 429 / timeout : on attend et on réessaie
            print("  retry", attempt, e, file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("SPARQL failed")


def qid(uri):
    return uri.rsplit("/", 1)[-1]


def val(b, k):
    return b[k]["value"] if k in b else None


Q_BASE = """SELECT ?p ?fr ?en ?birth ?img ?cc ?ccLabel WHERE {
  VALUES ?p { %s }
  OPTIONAL { ?p rdfs:label ?fr FILTER(LANG(?fr)="fr") }
  OPTIONAL { ?p rdfs:label ?en FILTER(LANG(?en)="en") }
  OPTIONAL { ?p wdt:P569 ?birth }
  OPTIONAL { ?p wdt:P18 ?img }
  OPTIONAL { ?p wdt:P1532 ?cs } OPTIONAL { ?p wdt:P27 ?cz }
  BIND(COALESCE(?cs, ?cz) AS ?cc)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". ?cc rdfs:label ?ccLabel }
}"""

Q_CC = """SELECT ?cc ?iso WHERE { VALUES ?cc { %s } OPTIONAL { ?cc wdt:P297 ?iso } }"""

Q_POS = """SELECT ?p ?pos WHERE { VALUES ?p { %s } ?p wdt:P413 ?pos }"""

Q_OCC = """SELECT ?p ?occ WHERE { VALUES ?p { %s } ?p wdt:P106 ?occ }"""

Q_CLUBS = """SELECT ?p ?club ?clubFr ?clubEn ?start ?end ?nt WHERE {
  VALUES ?p { %s }
  ?p p:P54 ?st . ?st ps:P54 ?club .
  OPTIONAL { ?st pq:P580 ?start } OPTIONAL { ?st pq:P582 ?end }
  OPTIONAL { ?club rdfs:label ?clubFr FILTER(LANG(?clubFr)="fr") }
  OPTIONAL { ?club rdfs:label ?clubEn FILTER(LANG(?clubEn)="en") }
  BIND(EXISTS { ?club wdt:P31/wdt:P279* wd:Q6979593 } AS ?nt)
}"""


def main():
    rows = list(csv.DictReader(open(RAW / "top.csv", encoding="utf-8")))
    sitelinks = {qid(r["p"]): int(r["s"]) for r in rows}
    ids = list(sitelinks)
    out_path = RAW / "players.json"
    players = json.load(open(out_path, encoding="utf-8")) if out_path.exists() else {}

    todo = [i for i in ids if i not in players]
    print(len(ids), "players,", len(todo), "to fetch")
    for n in range(0, len(todo), BATCH):
        chunk = todo[n:n + BATCH]
        values = " ".join("wd:" + i for i in chunk)
        batch = {i: {"id": i, "sitelinks": sitelinks[i], "pos": [], "occ": [], "clubs": []} for i in chunk}

        for b in sparql(Q_BASE % values):
            p = batch[qid(b["p"]["value"])]
            p.setdefault("fr", val(b, "fr"))
            p.setdefault("en", val(b, "en"))
            if val(b, "birth") and not p.get("birth"):
                p["birth"] = val(b, "birth")[:10]
            if val(b, "img") and not p.get("img"):
                p["img"] = urllib.parse.unquote(val(b, "img").rsplit("/", 1)[-1])
            if val(b, "cc") and not p.get("cc"):
                p["cc"] = qid(val(b, "cc"))
                p["ccLabel"] = val(b, "ccLabel")
        for b in sparql(Q_POS % values):
            batch[qid(b["p"]["value"])]["pos"].append(qid(b["pos"]["value"]))
        for b in sparql(Q_OCC % values):
            batch[qid(b["p"]["value"])]["occ"].append(qid(b["occ"]["value"]))
        for b in sparql(Q_CLUBS % values):
            if val(b, "nt") == "true":
                continue
            batch[qid(b["p"]["value"])]["clubs"].append({
                "id": qid(b["club"]["value"]),
                "fr": val(b, "clubFr"), "en": val(b, "clubEn"),
                "start": (val(b, "start") or "")[:4] or None,
                "end": (val(b, "end") or "")[:4] or None,
            })
        players.update(batch)
        json.dump(players, open(out_path, "w", encoding="utf-8"), ensure_ascii=False)
        print(f"{min(n + BATCH, len(todo))}/{len(todo)}", flush=True)
        time.sleep(1)

    # Codes ISO des pays (pour les drapeaux)
    ccs = sorted({p["cc"] for p in players.values() if p.get("cc")})
    iso = {}
    for n in range(0, len(ccs), 300):
        for b in sparql(Q_CC % " ".join("wd:" + c for c in ccs[n:n + 300])):
            if val(b, "iso"):
                iso[qid(b["cc"]["value"])] = val(b, "iso")
    json.dump(iso, open(RAW / "country_iso.json", "w", encoding="utf-8"))
    print("done")


if __name__ == "__main__":
    main()
