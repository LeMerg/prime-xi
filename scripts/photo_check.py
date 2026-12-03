"""Vérifie que chaque carte montre bien le visage du joueur.

1. télécharge la vignette de chaque carte (la taille affichée sur le site) dans un dossier cache
2. la recadre comme la carte (zone photo presque carrée, object-position = focus ou 50% 20%)
3. cherche les visages (OpenCV) : pas de visage, ou un visage minuscule (photo de loin) = suspect

Usage : python scripts/photo_check.py <dossier cache> [download|scan]
Sortie (scan) : data-raw/photo_check.json  { id: {"face": taille relative du plus grand visage (0 = aucun), ...} }
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-raw"
UA = "PrimeXI-catalog/0.2 (https://prime-xi.pages.dev; fan project, non-commercial; photo check) python-urllib"
WIDTH = 330
PHOTO_RATIO = 1.08  # largeur / hauteur de la zone photo d'une carte (5:7, photo sur les 66 % du haut)


def thumb_url(file, h):
    name = urllib.parse.quote(file.replace(" ", "_"))
    return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h}/{name}/{WIDTH}px-{name}"


def fetch(job):
    cid, file, h, dest = job
    if dest.exists() and dest.stat().st_size > 1000:
        return cid, "cache"
    url = thumb_url(file, h) if h else f"https://commons.wikimedia.org/wiki/Special:FilePath/{urllib.parse.quote(file)}?width={WIDTH}"
    for attempt in range(8):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            time.sleep(0.5)  # une vignette toutes les ~0,5 s : Wikimedia limite les téléchargements
            if data[:4] in (b"\xff\xd8\xff\xe0", b"\xff\xd8\xff\xe1", b"\xff\xd8\xff\xdb") or data[:4] == b"\x89PNG" or data[:3] == b"\xff\xd8\xff":
                dest.write_bytes(data)
                return cid, "ok"
            return cid, "not-image"
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):  # trop vite : on ralentit franchement
                time.sleep(max(float(e.headers.get("Retry-After") or 0), 4 * (attempt + 1)))
                continue
            if e.code == 404 and h:  # vignette absente : on passe par Special:FilePath
                url = f"https://commons.wikimedia.org/wiki/Special:FilePath/{urllib.parse.quote(file)}?width={WIDTH}"
                continue
            return cid, f"http{e.code}"
        except Exception:  # coupure réseau : on réessaie
            time.sleep(3 * (attempt + 1))
    return cid, "failed"


def download(cache):
    cards = json.load(open(ROOT / "public/data/cards.json", encoding="utf-8"))["cards"]
    # Les cartes les plus rares d'abord : ce sont les plus vues
    jobs = [(c[0], c[8], c[13], cache / f"{c[0]}.jpg") for c in sorted(cards, key=lambda c: -c[2]) if c[1] and c[8]]
    done, stats = 0, {}
    with ThreadPoolExecutor(max_workers=1) as pool:
        for cid, st in pool.map(fetch, jobs):
            stats[st] = stats.get(st, 0) + 1
            done += 1
            if done % 250 == 0:
                print(done, "/", len(jobs), stats, flush=True)
    print("fini", stats, flush=True)


def crop_like_card(img, focus):
    import cv2  # noqa: F401
    h, w = img.shape[:2]
    fx, fy = 0.5, 0.2
    if focus:
        parts = [float(x.strip().rstrip("%")) / 100 for x in focus.split()[:2]]
        fx, fy = parts[0], parts[1] if len(parts) > 1 else 0.5
    if w / h > PHOTO_RATIO:  # trop large : on coupe à gauche/droite
        nw = int(h * PHOTO_RATIO)
        x0 = int((w - nw) * fx)
        return img[:, x0:x0 + nw]
    nh = int(w / PHOTO_RATIO)  # trop haute : on coupe en haut/bas
    y0 = int((h - nh) * fy)
    return img[y0:y0 + nh, :]


def scan(cache):
    import cv2
    cards = json.load(open(ROOT / "public/data/cards.json", encoding="utf-8"))["cards"]
    front = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    alt = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_alt2.xml")
    side = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")
    out = {}
    for n, c in enumerate(cards):
        if not c[1] or not c[8]:
            continue
        path = cache / f"{c[0]}.jpg"
        img = cv2.imread(str(path)) if path.exists() else None
        if img is None:
            out[c[0]] = {"face": None, "missing": True}
            continue
        crop = crop_like_card(img, c[12])
        gray = cv2.equalizeHist(cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY))
        W = gray.shape[1]
        best = 0
        for det in (front, alt):
            for (x, y, fw, fh) in det.detectMultiScale(gray, 1.1, 5, minSize=(14, 14)):
                best = max(best, fw / W)
        for g in (gray, cv2.flip(gray, 1)):  # profils tournés à gauche et à droite
            for (x, y, fw, fh) in side.detectMultiScale(g, 1.1, 5, minSize=(14, 14)):
                best = max(best, fw / W)
        sat = float(cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)[:, :, 1].mean())  # saturation : dessins/scans sépia
        out[c[0]] = {"face": round(best, 3), "sat": round(sat, 1)}
        if n % 1000 == 0:
            print(n, flush=True)
    json.dump(out, open(RAW / "photo_check.json", "w", encoding="utf-8"))
    faces = [v["face"] for v in out.values() if v.get("face") is not None]
    print("aucun visage :", sum(1 for f in faces if f == 0), "| visage minuscule (<12 %) :", sum(1 for f in faces if 0 < f < 0.12),
          "| manquantes :", sum(1 for v in out.values() if v.get("missing")))


if __name__ == "__main__":
    cache = Path(sys.argv[1])
    cache.mkdir(parents=True, exist_ok=True)
    (download if (sys.argv[2] if len(sys.argv) > 2 else "download") == "download" else scan)(cache)
