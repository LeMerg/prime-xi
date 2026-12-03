"""Applique les photos choisies à la main (data-raw/photo_overrides.json) au catalogue déjà en ligne.

Seul public/data/cards.json change (photo, crédit, recadrage) : la base de données ne stocke pas les photos,
donc aucune écriture D1. Le GOAT (carte secrète) est mis à jour dans functions/_lib/secret.js.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-raw"


def main():
    overrides = json.load(open(RAW / "photo_overrides.json", encoding="utf-8"))
    path = ROOT / "public/data/cards.json"
    data = json.load(open(path, encoding="utf-8"))
    n = 0
    for row in data["cards"]:
        o = overrides.get(str(row[0]))
        if not o or not row[1]:
            continue
        row[8], row[9], row[12], row[13] = o["file"], o["credit"], o.get("focus"), o["h"]
        n += 1
    json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # GOAT : sa ligne complète n'est que dans secret.js
    sp = ROOT / "functions/_lib/secret.js"
    s = sp.read_text(encoding="utf-8")
    m = re.search(r"export const SECRET_CARDS = (\{.*?\});", s)
    secret = json.loads(m.group(1))
    for k, row in secret.items():
        o = overrides.get(k)
        if o:
            row[8], row[9], row[12], row[13] = o["file"], o["credit"], o.get("focus"), o["h"]
            n += 1
    sp.write_text(s.replace(m.group(1), json.dumps(secret, ensure_ascii=False)), encoding="utf-8")
    print(n, "photos remplacées")


if __name__ == "__main__":
    main()
