"""Repère les photos de cartes suspectes : dessins, trophées, stades, maillots, statues…

Entrée : public/data/cards.json
Sortie : data-raw/photo_audit.json  { "flagged": [[id, nom, rareté, fichier, crédit, raison], ...] }
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-raw"

# Mots qui trahissent autre chose qu'une photo du joueur (dans le nom du fichier ou le crédit)
SUSPECT = re.compile(
    r"ballon|trophy|troph[eé]e|trofeo|award|pokal|cup\b|statue|estatua|bust\b|mural|graffiti|drawing|dessin|desenho|"
    r"dibujo|painting|peinture|pintura|caricatur|cartoon|sketch|illustration|portrait of|signature|autograph|"
    r"stadium|stade|estadio|stadion|est[aá]dio|pitch|terrain|field|campo|tribune|grandstand|"
    r"wax|tussaud|monument|plaque|grave|tomb|memorial|jersey|maillot|camiseta|shirt|trikot|boots|shoe|logo|"
    r"badge|crest|emblem|poster|stamp|briefmarke|coin\b|banknote|sticker|panini|card\b|figurine|toy\b|lego|"
    r"mosaic|fresco|artwork|\bart\b|street art|banner|tifo|flag\b|bandera|museum|museo|exhibition|expo",
    re.I)
ARTISTS = re.compile(r"kirchmair|painter|peintre|artist", re.I)


def main():
    cards = json.load(open(ROOT / "public/data/cards.json", encoding="utf-8"))["cards"]
    flagged = []
    for c in cards:
        cid, name, rarity, img, credit = c[0], c[1], c[2], c[8] or "", c[9] or ""
        if not name or not img:
            continue
        stem = img.rsplit(".", 1)[0]
        why = []
        m = SUSPECT.search(stem)
        if m:
            why.append(f"nom:{m.group(0)}")
        if ARTISTS.search(credit):
            why.append("auteur:artiste")
        if img.lower().endswith((".png", ".svg", ".gif")):
            why.append("format:" + img.rsplit(".", 1)[1].lower())
        if why:
            flagged.append([cid, name, rarity, img, credit, ", ".join(why)])
    flagged.sort(key=lambda r: (-r[2], r[0]))
    json.dump({"flagged": flagged}, open(RAW / "photo_audit.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(flagged), "photos suspectes sur", len(cards))
    by = {}
    for r in flagged:
        by[r[2]] = by.get(r[2], 0) + 1
    print("par rareté :", dict(sorted(by.items())))


if __name__ == "__main__":
    main()
