"""Cherche de meilleures photos sur Wikimedia Commons pour les cartes dont la photo ne montre pas le joueur.

Pour chaque carte de la liste : photos de la catégorie Commons du joueur (et de ses sous-catégories) + recherche
par nom. On garde les photos libres, prises pendant sa carrière, qui le nomment, puis on cherche le visage :
la meilleure est celle où le visage est net et assez grand. Le recadrage (focus) est calculé pour centrer le visage.

Usage : python scripts/photo_candidates.py <dossier cache> <fichier ids.json>
Sortie : data-raw/photo_proposals.json  { id: {"file", "credit", "focus", "h", "face", "year"} }  (reprise possible)
"""
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_catalog import BAD_PHOTO, FREE, GROUP, YEAR, PhotoPicker, norm_txt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-raw"
API = "https://commons.wikimedia.org/w/api.php"
UA = "PrimeXI-catalog/0.2 (https://prime-xi.pages.dev; fan project, non-commercial; photo check) python-urllib"
PHOTO_RATIO = 1.08
NOT_PLAYER = re.compile(r"ballon|troph|award|stadium|stade|estadio|stadion|statue|mural|drawing|dessin|painting|"
                        r"caricatur|panini|card\b|sticker|wax|museum|jersey|shirt|maillot|camiseta|signature|"
                        r"coach|manager|entrenador|allenatore|trainer|press conference|conferencia|interview|"
                        r"\bart\b|graffiti|poster|stamp|cup final trophy|celebrat|tussaud|wax", re.I)


def api(params):
    params = {**params, "format": "json", "formatversion": "2"}
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                d = json.load(r)
            if d.get("error", {}).get("code") == "maxlag":
                time.sleep(5)
                continue
            time.sleep(0.6)  # poli avec les serveurs de Wikimedia
            return d
        except urllib.error.HTTPError as e:
            time.sleep(float(e.headers.get("Retry-After") or 5 * (attempt + 1)))
        except Exception:
            time.sleep(3 * (attempt + 1))
    return {}


def files_info(gen):
    """Infos (licence, date, taille, vignette) pour un générateur de fichiers."""
    d = api({"action": "query", **gen, "prop": "imageinfo", "iiprop": "extmetadata|size|mime|url", "iiurlwidth": 330,
             "iiextmetadatafilter": "DateTimeOriginal|DateTime|LicenseShortName|Artist"})
    out = {}
    for p in (d.get("query") or {}).get("pages", []):
        ii = (p.get("imageinfo") or [None])[0]
        if not ii:
            continue
        md = ii.get("extmetadata") or {}
        val = lambda k: re.sub(r"<[^>]+>", "", (md.get(k) or {}).get("value", "")).strip()  # noqa: E731
        out[p["title"][5:]] = {"w": ii.get("width"), "h": ii.get("height"), "mime": ii.get("mime"), "thumb": ii.get("thumburl"),
                               "lic": val("LicenseShortName"), "artist": val("Artist")[:80],
                               "date": val("DateTimeOriginal") or val("DateTime")}
    return out


def candidates(cat, name):
    found = {}
    if cat:
        found.update(files_info({"generator": "categorymembers", "gcmtitle": f"Category:{cat}", "gcmtype": "file", "gcmlimit": 200}))
        subs = api({"action": "query", "list": "categorymembers", "cmtitle": f"Category:{cat}", "cmtype": "subcat", "cmlimit": 30})
        for s in ((subs.get("query") or {}).get("categorymembers") or [])[:12]:
            if NOT_PLAYER.search(s["title"]):
                continue
            found.update(files_info({"generator": "categorymembers", "gcmtitle": s["title"], "gcmtype": "file", "gcmlimit": 100}))
    found.update(files_info({"generator": "search", "gsrsearch": f'"{name}"', "gsrnamespace": 6, "gsrlimit": 40}))
    return found


def face_size(path):
    """Plus grand visage (taille relative à la largeur) et position de son centre dans l'image entière."""
    import cv2
    img = cv2.imread(str(path))
    if img is None:
        return 0, None
    gray = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
    H, W = gray.shape
    best = (0, None)
    for name in ("haarcascade_frontalface_default.xml", "haarcascade_frontalface_alt2.xml"):
        det = cv2.CascadeClassifier(cv2.data.haarcascades + name)
        for (x, y, fw, fh) in det.detectMultiScale(gray, 1.1, 6, minSize=(18, 18)):
            if fw > best[0] * W:
                best = (fw / W, ((x + fw / 2) / W, (y + fh / 2) / H, fw / W, fh / H))
    return best


def focus_for(center, w, h):
    """object-position qui met le visage au centre horizontalement et dans le tiers haut de la zone photo."""
    if not center:
        return None
    cx, cy = center[0], center[1]
    if w / h > PHOTO_RATIO:  # image large : on choisit la coupe gauche/droite
        vis = h * PHOTO_RATIO / w
        x = (cx - vis / 2) / (1 - vis) if vis < 1 else 0.5
        return f"{round(min(1, max(0, x)) * 100)}% 20%"
    vis = (w / PHOTO_RATIO) / h
    y = (cy - vis * 0.38) / (1 - vis) if vis < 1 else 0.2
    return f"50% {round(min(1, max(0, y)) * 100)}%"


def main():
    cache = Path(sys.argv[1])
    cache.mkdir(parents=True, exist_ok=True)
    ids = json.load(open(sys.argv[2], encoding="utf-8"))
    cards = {c[0]: c for c in json.load(open(ROOT / "public/data/cards.json", encoding="utf-8"))["cards"]}
    players = json.load(open(RAW / "players.json", encoding="utf-8"))
    cats = json.load(open(RAW / "commons_cat.json", encoding="utf-8"))
    out_path = RAW / "photo_proposals.json"
    out = json.load(open(out_path, encoding="utf-8")) if out_path.exists() else {}
    for n, cid in enumerate(ids):
        if str(cid) in out:
            continue
        c = cards.get(cid)
        if not c:
            continue
        name, qid, current = c[1], c[10], c[8]
        p = players.get(qid) or {}
        start, end = PhotoPicker.career(p) if p.get("clubs") else (None, None)
        words = {w for w in re.split(r"[\s\-]+", norm_txt(name)) if len(w) >= 3}
        last = norm_txt(name.split()[-1])
        sy = int(c[6][:4]) if c[6] and c[6][:4].isdigit() else None  # saison de la carte (ex. 2007-08)
        options = []
        for f, m in candidates(cats.get(qid), name).items():
            if f == current or not FREE.search(m["lic"] or "") or m["mime"] not in ("image/jpeg", "image/png"):
                continue
            if (m["w"] or 0) < 300 or (m["h"] or 0) < 300 or BAD_PHOTO.search(f) or NOT_PLAYER.search(f):
                continue
            nf = norm_txt(f)
            if not any(w in nf for w in words):
                continue
            if GROUP.search(f.rsplit(".", 1)[0]) and not re.search(r"\bvs\.?\s", f, re.I):
                continue
            ym = YEAR.search(m["date"] or "") or YEAR.search(f)
            y = int(ym.group(1)) if ym else None
            in_career = not (start and y and (y < start - 1 or y > end))
            dest = cache / (hashlib.md5(f.encode()).hexdigest() + ".jpg")
            if not dest.exists():
                try:
                    req = urllib.request.Request(m["thumb"], headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=40) as r:
                        dest.write_bytes(r.read())
                    time.sleep(0.2)
                except Exception:
                    continue
            face, center = face_size(dest)
            if face < 0.12:
                continue  # pas de visage net : on n'en veut pas
            # Pendant la carrière d'abord ; sinon (rien d'autre), une photo plus tardive où il est reconnaissable
            score = min(face, 0.45) * 100 + (20 if start and y and in_career else 8 if y is None else -25 if not in_career else 12)
            score += 8 if last in nf else 0
            score += 6 if (m["h"] or 0) >= (m["w"] or 1) else 0
            if sy and y and in_career:
                score -= min(abs(y - sy), 8) * 2  # au plus près de la saison de la carte
            options.append({"file": f, "score": round(score, 1), "face": round(face, 3), "year": y, "career": in_career,
                            "credit": " · ".join(x for x in (m["artist"], m["lic"]) if x),
                            "focus": focus_for(center, m["w"], m["h"]),
                            "h": hashlib.md5(f.replace(" ", "_").encode()).hexdigest()[:2], "thumb": str(dest)})
        options.sort(key=lambda o: -o["score"])
        best = options[0] if options else None
        out[str(cid)] = {**(best or {"file": None}), "options": options[:8]}
        json.dump(out, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"{n + 1}/{len(ids)} {name}: {best['file'] if best else '—'} ({len(options)} options)", flush=True)


if __name__ == "__main__":
    main()
