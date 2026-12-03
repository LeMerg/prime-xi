"""Planche contact : les photos des cartes, recadrées comme sur le site, avec numéro et nom, pour les vérifier à l'œil.

Usage : python scripts/contact_sheet.py <dossier vignettes> <ids.json> <sortie-préfixe> [par planche=30]
Les vignettes sont <dossier>/<id>.jpg ; un id peut être remplacé par [id, chemin, légende] (ex. photo proposée).
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
TW, TH, LABEL = 180, 167, 30   # vignette au format de la zone photo d'une carte (≈ 1,08)
COLS = 6


def crop(img, focus):
    w, h = img.size
    fx, fy = 0.5, 0.2
    if focus:
        parts = [float(x.strip().rstrip("%")) / 100 for x in focus.split()[:2]]
        fx, fy = parts[0], parts[1] if len(parts) > 1 else 0.5
    ratio = TW / TH
    if w / h > ratio:
        nw = int(h * ratio)
        x0 = int((w - nw) * fx)
        img = img.crop((x0, 0, x0 + nw, h))
    else:
        nh = int(w / ratio)
        y0 = int((h - nh) * fy)
        img = img.crop((0, y0, w, y0 + nh))
    return img.resize((TW, TH))


def main():
    folder, ids_path, prefix = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    per = int(sys.argv[4]) if len(sys.argv) > 4 else 30
    items = json.load(open(ids_path, encoding="utf-8"))
    cards = {c[0]: c for c in json.load(open(ROOT / "public/data/cards.json", encoding="utf-8"))["cards"]}
    try:
        font = ImageFont.truetype("arial.ttf", 12)
    except OSError:
        font = ImageFont.load_default()
    for s in range(0, len(items), per):
        part = items[s:s + per]
        rows = (len(part) + COLS - 1) // COLS
        sheet = Image.new("RGB", (COLS * TW, rows * (TH + LABEL)), (20, 20, 20))
        d = ImageDraw.Draw(sheet)
        for i, it in enumerate(part):
            cid, path, label = (it, folder / f"{it}.jpg", None) if isinstance(it, int) else (it[0], Path(it[1]), it[2])
            c = cards.get(cid)
            x, y = (i % COLS) * TW, (i // COLS) * (TH + LABEL)
            try:
                img = crop(Image.open(path).convert("RGB"), None if label else (c[12] if c else None))
                sheet.paste(img, (x, y))
            except Exception:
                d.rectangle((x, y, x + TW - 1, y + TH - 1), outline=(200, 0, 0))
            name = (c[1] if c else "?") or "?"
            d.text((x + 3, y + TH + 2), f"{cid} · r{c[2] if c else '?'}", fill=(215, 255, 62), font=font)
            d.text((x + 3, y + TH + 15), (label or name)[:28], fill=(240, 240, 240), font=font)
        out = f"{prefix}{s // per + 1:02d}.jpg"
        sheet.save(out, quality=82)
        print(out)


if __name__ == "__main__":
    main()
