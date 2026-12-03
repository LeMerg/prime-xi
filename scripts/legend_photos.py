"""Photos d'époque pour les cartes choisies à la main qui n'en ont pas encore.

Sur Commons, les photos des grands joueurs sont souvent rangées dans des sous-catégories par année
(« Andrés Iniesta in 2010 »). On parcourt ces sous-catégories, en priorité les années de carrière
et celle du prime, et on ajoute leurs photos au cache data-raw/cat_files.json.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_catalog import PhotoPicker  # noqa: E402
from career_photos import commons, meta_of, META, RAW, save  # noqa: E402
from curated import GOAT, HISTORIQUE, LEGENDAIRE  # noqa: E402

YEAR = re.compile(r"(19[0-9]{2}|20[0-2][0-9])")


def main():
    players = json.load(open(RAW / "players.json", encoding="utf-8"))
    cats = json.load(open(RAW / "commons_cat.json", encoding="utf-8"))
    picker = PhotoPicker()
    idx = {}
    for p in sorted(players.values(), key=lambda p: -p["sitelinks"]):
        for k in (p.get("en"), p.get("fr")):
            if k:
                idx.setdefault(k.lower(), p)

    for entry in GOAT + HISTORIQUE + LEGENDAIRE:
        name, season = entry[0], entry[1]
        opts = entry[3] if len(entry) > 3 else {}
        p = idx.get(name.lower())
        if not p or not cats.get(p["id"]) or picker.pick(p, season=season, override=opts.get("img")):
            continue
        start, end = picker.career(p)
        if not start:
            continue
        sy = int(season[:4]) if season and season[:4].isdigit() else (start + end) // 2
        d = commons({"action": "query", "list": "categorymembers", "cmtitle": "Category:" + cats[p["id"]],
                     "cmtype": "subcat", "cmlimit": "200"})
        subs = [m["title"] for m in (d or {}).get("query", {}).get("categorymembers", [])]
        # Les années sont souvent un niveau plus bas : « X by year » > « X in 2005 »
        for s in [s for s in subs if "by year" in s.lower()]:
            d2 = commons({"action": "query", "list": "categorymembers", "cmtitle": s, "cmtype": "subcat", "cmlimit": "200"})
            subs += [m["title"] for m in (d2 or {}).get("query", {}).get("categorymembers", [])]
        # Sous-catégories d'une année de carrière, la plus proche du prime en premier
        dated = []
        for s in subs:
            m = YEAR.search(s)
            if m and start - 1 <= int(m.group(1)) <= end + 1:
                dated.append((abs(int(m.group(1)) - sy), s))
        dated.sort()
        files = dict(picker.cat_files.get(p["id"]) or {})
        found = False
        for _, sub in dated[:4]:
            r = commons({"action": "query", "generator": "categorymembers", "gcmtitle": sub, "gcmtype": "file",
                         "gcmlimit": "40", "prop": "imageinfo", "iiprop": "extmetadata|size|mime", "iiextmetadatafilter": META})
            for pg in (r or {}).get("query", {}).get("pages", []):
                meta = meta_of(pg)
                # L'année de la sous-catégorie sert de date si la photo n'en a pas
                if not YEAR.search(meta.get("date") or ""):
                    meta["date"] = YEAR.search(sub).group(1)
                files[pg["title"][5:]] = meta
            picker.cat_files[p["id"]] = files
            if picker.pick(p, season=season):
                found = True
                break
        print(("OK   " if found else "rien ") + name, f"({len(dated)} sous-catégories d'époque)", flush=True)
        save(picker.cat_files, "cat_files.json")
    print("done")


if __name__ == "__main__":
    main()
