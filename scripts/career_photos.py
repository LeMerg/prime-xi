"""Cherche, pour chaque joueur, une photo libre prise PENDANT sa carrière de joueur.

Méthode économe (Wikimedia limite fortement les requêtes) :
1. date et licence de la photo principale Wikidata (P18), 50 photos par requête ;
2. si elle date de la carrière, on la garde ;
3. sinon seulement, on parcourt la catégorie Commons du joueur (P373), une requête à la fois,
   jusqu'à avoir assez de joueurs avec photo.

Caches relançables : data-raw/p18_meta.json, data-raw/commons_cat.json, data-raw/cat_files.json
Le choix de la photo est fait par PhotoPicker (build_catalog.py).
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_catalog import PhotoPicker  # noqa: E402

RAW = Path(__file__).resolve().parent.parent / "data-raw"
UA = "PrimeXI-catalog/0.3 (fan project, non-commercial; one request at a time)"
API = "https://commons.wikimedia.org/w/api.php"
META = "DateTimeOriginal|LicenseShortName|Artist"
TARGET = 10600   # joueurs avec photo à atteindre (marge pour les filtres du catalogue)
PAUSE = 2.5      # secondes entre deux requêtes (Wikimedia limite les requêtes anonymes)
SCAN_TOP = 2000  # catégories parcourues seulement pour les joueurs les plus connus


def commons(params):
    data = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"}).encode()
    req = urllib.request.Request(API, data=data, headers={"User-Agent": UA})
    for attempt in range(10):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                time.sleep(PAUSE)
                return json.load(r)
        except urllib.error.HTTPError as e:
            # On respecte le délai demandé par Wikimedia (en-tête Retry-After)
            retry = int(e.headers.get("Retry-After") or 0) if e.headers else 0
            wait = max(retry, 20 * (attempt + 1)) if e.code == 429 else 5 * (attempt + 1)
            print(f"  {e.code}, pause {wait}s", flush=True)
            time.sleep(wait)
        except Exception as e:  # réseau
            print("  réseau:", e, flush=True)
            time.sleep(5 * (attempt + 1))
    return None


def meta_of(page):
    ii = (page.get("imageinfo") or [{}])[0]
    m = ii.get("extmetadata", {})
    return {
        "date": (m.get("DateTimeOriginal", {}).get("value") or "")[:60],
        "lic": m.get("LicenseShortName", {}).get("value"),
        "artist": (m.get("Artist", {}).get("value") or "")[:300],
        "w": ii.get("width"), "h": ii.get("height"), "mime": ii.get("mime"),
    }


def save(obj, name):
    json.dump(obj, open(RAW / name, "w", encoding="utf-8"), ensure_ascii=False)


def main():
    players = json.load(open(RAW / "players.json", encoding="utf-8"))
    order = [p for p in sorted(players.values(), key=lambda p: -p["sitelinks"]) if p["clubs"]]
    picker = PhotoPicker()
    cats = json.load(open(RAW / "commons_cat.json", encoding="utf-8"))

    # 1. Photos principales : 50 par requête
    want = [p["img"] for p in order if p.get("img") and p["img"] not in picker.p18]
    print(len(want), "photos principales à dater", flush=True)
    for n in range(0, len(want), 50):
        chunk = want[n:n + 50]
        d = commons({"action": "query", "titles": "|".join("File:" + f for f in chunk), "prop": "imageinfo",
                     "iiprop": "extmetadata|size|mime", "iiextmetadatafilter": META})
        if d:
            norm = {x["to"]: x["from"] for x in d["query"].get("normalized", [])}
            for page in d["query"].get("pages", []):
                picker.p18[norm.get(page["title"], page["title"])[5:]] = meta_of(page)
            for f in chunk:
                picker.p18.setdefault(f, None)
        if n % 1000 == 0:
            save(picker.p18, "p18_meta.json")
            print(f"  {n}/{len(want)}", flush=True)
    save(picker.p18, "p18_meta.json")

    # 2. Catégories, seulement pour les joueurs sans photo de carrière, jusqu'à en avoir assez
    accepted = scanned = 0
    for rank, p in enumerate(order):
        if accepted >= TARGET:
            break
        if picker.pick(p):
            accepted += 1
            continue
        cat = cats.get(p["id"])
        if rank >= SCAN_TOP:
            continue  # moins connu : remplacé par le joueur suivant qui a une photo valable
        if not cat or p["id"] in picker.cat_files:
            continue
        d = commons({"action": "query", "generator": "categorymembers", "gcmtitle": "Category:" + cat,
                     "gcmtype": "file", "gcmlimit": "60", "prop": "imageinfo",
                     "iiprop": "extmetadata|size|mime", "iiextmetadatafilter": META})
        if d is None:
            continue
        picker.cat_files[p["id"]] = {pg["title"][5:]: meta_of(pg) for pg in d.get("query", {}).get("pages", [])}
        scanned += 1
        if picker.pick(p):
            accepted += 1
        if scanned % 100 == 0:
            save(picker.cat_files, "cat_files.json")
            print(f"  catégories parcourues {scanned} · joueurs avec photo {accepted}", flush=True)
    save(picker.cat_files, "cat_files.json")
    print(f"done: {accepted} joueurs avec photo de carrière, {scanned} catégories parcourues")


if __name__ == "__main__":
    main()
