"""Planches de choix : pour chaque joueur, sa photo actuelle puis les meilleures photos proposées (numérotées).

Usage : python scripts/options_sheet.py <dossier vignettes actuelles> <ids.json> <sortie-préfixe> [joueurs par planche=5]
Lit data-raw/photo_proposals.json (options trouvées par scripts/photo_candidates.py).
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import contact_sheet  # noqa: E402


def main():
    thumbs, ids_path, prefix = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    per = int(sys.argv[4]) if len(sys.argv) > 4 else 5
    ids = json.load(open(ids_path, encoding="utf-8"))
    props = json.load(open(ROOT / "data-raw/photo_proposals.json", encoding="utf-8"))
    items = []
    for cid in ids:
        opts = (props.get(str(cid)) or {}).get("options") or []
        row = [[cid, str(thumbs / f"{cid}.jpg"), "ACTUELLE"]]
        for k, o in enumerate(opts[:5]):
            row.append([cid, o["thumb"], f"#{k} {o['year'] or '?'}{'' if o['career'] else ' après'} f{o['face']}"])
        while len(row) < 6:
            row.append([cid, "", "—"])
        items.extend(row)
    tmp = Path(prefix + "items.json")
    json.dump(items, open(tmp, "w", encoding="utf-8"))
    sys.argv = ["", str(thumbs), str(tmp), prefix, str(per * 6)]
    contact_sheet.main()


if __name__ == "__main__":
    main()
