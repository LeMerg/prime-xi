"""Construit le catalogue de cartes à partir de data-raw/players.json.

Sorties :
  public/data/cards.json  -> catalogue lu par le site (noms, raretés, clubs, photos, crédits)
  data-raw/seed.sql       -> table `cards` pour la base D1 (le serveur tire les cartes dedans)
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
from curated import EXCLUS, GOAT, HISTORIQUE, LEGENDAIRE  # noqa: E402
from fetch_wikidata import sparql, qid, val  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-raw"
UA = "PrimeXI-catalog/0.1 (fan project, non-commercial)"

TOTAL_CARDS = 10_000
TIERS = [(3, 600), (2, 1500), (1, 2700)]  # Épique, Rare, Peu commune ; le reste = Commune

# Métiers qui trahissent quelqu'un de célèbre pour autre chose que le foot
# (Camus, Niels Bohr, Sean Connery, Viktor Orbán… ont joué au foot étant jeunes)
OTHER_JOBS = re.compile(r"politician|physicist|actor|actress|writer|novelist|philosopher|singer|poet|"
                        r"mathematician|chemist|physician|priest|rapper|musician|painter|composer|"
                        r"economist|lawyer|monarch|military|film director|screenwriter", re.I)
# Équipes réserves / jeunes, et clubs d'autres sports (Yachine a aussi joué au hockey)
RESERVE = re.compile(r"(\s(B|C|II|III)$)|\b(U-?\d\d|Youth|Juniors?|Reserves?|Castilla|Atl[eè]tic|Primavera|"
                     r"Juvenil|Jong|Academy|Under-\d\d|amateurs?|Schools|HC|hockey|bandy|basketball)\b", re.I)
# Pays sans code ISO dans Wikidata (nations britanniques, anciens États)
HOME_NATIONS = {"Q21": "gb-eng", "Q22": "gb-sct", "Q25": "gb-wls", "Q26": "gb-nir", "Q55": "nl",
                "Q713750": "de", "Q756617": "dk", "Q174193": "gb", "Q42000": "pf"}


def labels(ids):
    path = RAW / "labels.json"
    cache = json.load(open(path, encoding="utf-8")) if path.exists() else {}
    todo = sorted(set(ids) - set(cache))
    for n in range(0, len(todo), 300):
        q = 'SELECT ?x ?l WHERE { VALUES ?x { %s } ?x rdfs:label ?l FILTER(LANG(?l)="en") }'
        for b in sparql(q % " ".join("wd:" + i for i in todo[n:n + 300])):
            cache[qid(b["x"]["value"])] = val(b, "l")
        for i in todo[n:n + 300]:
            cache.setdefault(i, "")
    json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    return cache


def position(pos_ids, lab):
    text = " ".join(lab.get(p, "") for p in pos_ids).lower()
    if "goalkeeper" in text:
        return "GK"
    if "forward" in text or "striker" in text or "winger" in text:
        return "FW"
    if "midfield" in text:
        return "MF"
    if "back" in text or "defender" in text or "sweeper" in text or "libero" in text:
        return "DF"
    return "MF" if text else None


def club_name(c):
    return c.get("en") or c.get("fr") or c["id"]


def senior(clubs):
    real = [c for c in clubs if not RESERVE.search(club_name(c)) and not RESERVE.search(c.get("fr") or "")]
    return real or clubs


def year(v):
    # Wikidata renvoie parfois une « valeur inconnue » (une URL) au lieu d'une date
    return int(v) if v and v.isdigit() else None


def main_club(clubs):
    clubs = senior(clubs)
    if not clubs:
        return None
    current = [c for c in clubs if year(c["start"]) and c["end"] is None and year(c["start"]) >= 2018]
    if current:
        return max(current, key=lambda c: year(c["start"]))

    def length(c):
        s = year(c["start"])
        e = year(c["end"]) or (s + 1 if s else None)
        return (e - s) if s and e else 0, s or 0
    return max(clubs, key=length)


def find_club(clubs, key):
    k = key.lower()
    cands = [c for c in senior(clubs) if k in (club_name(c) + " " + (c.get("fr") or "")).lower()]
    if k == "milan":
        cands = [c for c in cands if "inter" not in club_name(c).lower()]
    return min(cands, key=lambda c: len(club_name(c))) if cands else None


def commons_credits(files):
    path = RAW / "images.json"
    cache = json.load(open(path, encoding="utf-8")) if path.exists() else {}
    todo = sorted(set(files) - set(cache))
    print(len(todo), "images à vérifier sur Commons")
    for n in range(0, len(todo), 50):
        chunk = todo[n:n + 50]
        params = urllib.parse.urlencode({
            "action": "query", "prop": "imageinfo", "iiprop": "extmetadata", "format": "json",
            "iiextmetadatafilter": "LicenseShortName|Artist", "titles": "|".join("File:" + f for f in chunk),
        }).encode()
        req = urllib.request.Request("https://commons.wikimedia.org/w/api.php", data=params, headers={"User-Agent": UA})
        data = None
        for attempt in range(5):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = json.load(r)
                break
            except Exception as e:
                print("  retry", e)
                time.sleep(5 * (attempt + 1))
        if data is None:
            continue  # on réessaiera au prochain lancement
        norm = {x["to"]: x["from"] for x in data["query"].get("normalized", [])}
        for page in data["query"]["pages"].values():
            title = norm.get(page["title"], page["title"])[5:]
            meta = (page.get("imageinfo") or [{}])[0].get("extmetadata", {})
            lic = meta.get("LicenseShortName", {}).get("value")
            artist = re.sub(r"<[^>]+>", "", meta.get("Artist", {}).get("value", "")).strip()
            cache[title] = [lic, re.sub(r"\s+", " ", artist)[:80]] if lic else None
        for f in chunk:
            cache.setdefault(f, None)
        if n % 1000 == 0:
            json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False)
            print(f"  {n}/{len(todo)}")
        time.sleep(0.3)
    json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    return cache


FREE = re.compile(r"^(public domain|pd|cc0|cc[ -]by(-sa)?( \d\.\d)?|cc by|attribution|gfdl|fal|copyrighted free use)", re.I)


# ---------- choix de la photo : prise pendant la carrière de joueur ----------
NOW_YEAR = int(time.strftime("%Y"))
# Photos à écarter : après-carrière (entraîneur, président…), objets, dessins, cérémonies
BAD_PHOTO = re.compile(r"coach|manager|trainer|entrena|allenat|président|president|politic|minister|senator|"
                       r"ceremony|award|gala|statue|grave|tomb|mural|wax|museum|signature|autograph|stamp|"
                       r"sticker|logo|jersey|shirt|boots|cartoon|drawing|caricature|painting|monument|plaque|"
                       r"banner|wedding|funeral|memorial|bust|figurine|book|poster|ticket|coin|map|"
                       r"troph|trofeo|pallone|ballon d|golden ball|\bfans?\b|supporter|tifos|military|army|soldier|"
                       r"children|kids|family|selfie|maillot|camiseta|camisa|trikot|maglia|kit", re.I)
# « X and Y », « X e Y »… : photo de groupe
GROUP = re.compile(r"\s(and|e|et|y|&|und|with|con|avec|mit|og|en)\s", re.I)
YEAR = re.compile(r"(19[0-9]{2}|20[0-2][0-9])")


def norm_txt(s):
    import unicodedata
    return "".join(ch for ch in unicodedata.normalize("NFD", s or "").lower() if unicodedata.category(ch) != "Mn")


class PhotoPicker:
    def __init__(self):
        def load(name):
            path = RAW / name
            return json.load(open(path, encoding="utf-8")) if path.exists() else {}
        self.cat_files = load("cat_files.json")
        self.p18 = load("p18_meta.json")
        self.extra = load("images.json")  # ancien cache [licence, auteur] (photos imposées à la main)

    @staticmethod
    def career(p):
        # L'âge sert de garde-fou : personne ne joue en pro après ~42 ans (les données de clubs ont des trous)
        born = int(p["birth"][:4]) if p.get("birth") and p["birth"][:4].isdigit() else None
        last_possible = born + 42 if born else NOW_YEAR
        starts, ends, open_club = [], [], False
        for c in senior(p["clubs"]):
            s, e = year(c["start"]), year(c["end"])
            if s and s <= last_possible:
                starts.append(s)
            if e and e <= last_possible:
                ends.append(e)
            if s and c["end"] is None:
                open_club = True  # club actuel (sans date de fin)
        if not starts and not ends:
            return None, None
        start = min(starts or ends)
        active = open_club and (born is None or NOW_YEAR - born <= 41)
        end = NOW_YEAR if active else max(ends or starts)
        return start, min(end, last_possible)

    def pick(self, p, season=None, override=None):
        if override:
            meta = (self.cat_files.get(p["id"]) or {}).get(override) or self.p18.get(override)
            if not meta and self.extra.get(override):
                lic, artist = self.extra[override]
                meta = {"lic": lic, "artist": artist}
            return (override, meta or {"lic": "", "artist": ""})
        start, end = self.career(p)
        sy = int(season[:4]) if season and season[:4].isdigit() else None
        last = norm_txt((p.get("en") or p.get("fr") or "").split()[-1]) if (p.get("en") or p.get("fr")) else ""
        # Mots du nom (au moins 3 lettres) : une photo trouvée dans une catégorie doit citer le joueur
        name_words = {w for k in (p.get("en"), p.get("fr")) if k for w in re.split(r"[\s\-]+", norm_txt(k)) if len(w) >= 3}
        cands = dict(self.cat_files.get(p["id"]) or {})
        if p.get("img") and self.p18.get(p["img"]):
            cands[p["img"]] = self.p18[p["img"]]
        best, best_score = None, -1
        for f, m in cands.items():
            if not m or not FREE.search(m.get("lic") or ""):
                continue
            if (m.get("mime") or "") not in ("image/jpeg", "image/png"):
                continue
            w, h = m.get("w") or 0, m.get("h") or 0
            if w < 250 or h < 250 or BAD_PHOTO.search(f):
                continue
            ym = YEAR.search(m.get("date") or "") or YEAR.search(f)
            y = int(ym.group(1)) if ym else None
            is_p18 = f == p.get("img")
            nf = norm_txt(f)
            if not is_p18 and not any(w in nf for w in name_words):
                continue  # photo de la catégorie qui ne cite pas le joueur (supporters, objets, autres joueurs…)
            if not is_p18 and GROUP.search(f.rsplit(".", 1)[0]) and not re.search(r"\bvs\.?\s", f, re.I):
                continue  # photo de groupe (« X et Y »)
            if start and y:
                if y < start - 1 or y > end:
                    continue  # avant ses débuts ou après sa carrière
                score = 100
            elif y is None:
                score = 55 if is_p18 else 35  # date inconnue : acceptée, mais moins sûre
            else:
                score = 70  # carrière inconnue, date connue
            ratio = h / w
            score += 15 if ratio >= 1.1 else 8 if ratio >= 0.9 else 0
            if last and last in norm_txt(f):
                score += 12
            if is_p18:
                score += 10
            if sy and y:
                score -= min(abs(y - sy), 10) * 2
            score += min(w * h / 1e6, 4)
            if score > best_score:
                best, best_score = (f, m), score
        return best


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    src = Path(args[0]) if args else RAW / "players.json"
    players = json.load(open(src, encoding="utf-8"))
    iso_path = RAW / "country_iso.json"
    iso = json.load(open(iso_path, encoding="utf-8")) if iso_path.exists() else {}
    lab = labels({x for p in players.values() for x in p["pos"] + p["occ"]})

    # 1. Filtrer les intrus
    exclus = {n.lower() for n in EXCLUS}
    # Joueuses écartées pour l'instant (liste faite par scripts/check_players.py)
    chk = RAW / "check_players.json"
    chk_data = json.load(open(chk, encoding="utf-8")) if chk.exists() else {}
    # (et les sportifs d'autres disciplines repérés à la main : football américain, rugby, hockey…)
    women = {q for q, _ in chk_data.get("women", []) + chk_data.get("other_sport", [])}
    pool = []
    for p in players.values():
        name = p.get("fr") or p.get("en")
        if not name or not p["clubs"] or (p.get("en") or "").lower() in exclus or p["id"] in women:
            continue
        other = any(OTHER_JOBS.search(lab.get(o, "")) for o in p["occ"])
        if other and len({c["id"] for c in p["clubs"]}) < 3:
            continue
        pool.append(p)
    pool.sort(key=lambda p: -p["sitelinks"])
    print(len(players), "joueurs ->", len(pool), "après filtrage")

    # 2. Photos : une photo libre prise pendant la carrière, sinon le joueur n'est pas retenu
    photos = PhotoPicker()

    # 3. Cartes choisies à la main
    # (recherche dans tous les joueurs : un choix manuel passe outre les filtres, ex. Gianni Rivera, député)
    by_en = {}
    for p in sorted(players.values(), key=lambda p: -p["sitelinks"]):
        for k in (p.get("en"), p.get("fr")):
            if k:
                by_en.setdefault(k.lower(), p)
    cards, used = [], set()
    for rarity, entries in ((6, GOAT), (5, HISTORIQUE), (4, LEGENDAIRE)):
        for entry in entries:
            name, season, key = entry[:3]
            opts = entry[3] if len(entry) > 3 else {}
            p = by_en.get(name.lower())
            ckey = p and (p["id"] + ("#career" if opts.get("career") else ""))
            if not p or ckey in used:
                print("  INTROUVABLE:", name)
                continue
            photo = photos.pick(p, season=None if opts.get("career") else season, override=opts.get("img"))
            if not photo:
                print("  sans photo d'époque, retiré :", name)
                continue
            club = find_club(p["clubs"], key)
            if not club:
                print("  club introuvable:", name, key)
                club = main_club(p["clubs"])
            used.add(ckey)
            cards.append({"rarity": rarity, "p": p, "club": club, "key": ckey,
                          "season": "*" if opts.get("career") else season,  # « * » = carte Carrière
                          "photo": photo, "focus": opts.get("focus")})

    # 4. Le reste, par notoriété : seulement les joueurs pour qui une photo d'époque existe
    # (les cartes Carrière s'ajoutent en plus des 10 000)
    n_primes = sum(1 for c in cards if c["season"] != "*")
    rest, skipped = [], 0
    for p in pool:
        if len(rest) >= TOTAL_CARDS - n_primes:
            break
        if p["id"] in used:
            continue
        photo = photos.pick(p)
        if photo:
            rest.append((p, photo))
        else:
            skipped += 1
    print(f"  {skipped} joueurs écartés faute de photo prise pendant leur carrière")
    for i, (p, photo) in enumerate(rest):
        rarity, start = 0, 0
        for r, size in TIERS:
            if start <= i < start + size:
                rarity = r
            start += size
        cards.append({"rarity": rarity, "p": p, "club": main_club(p["clubs"]), "key": p["id"],
                      "season": None, "photo": photo, "focus": None})

    # 5. Numéros de carte stables : une carte garde toujours son numéro (les collections en ligne en dépendent).
    #    --reset-ids : renumérotation complète, seulement quand toutes les collections sont remises à zéro.
    ids_path = ROOT / "scripts" / "card_ids.json"
    reset_ids = "--reset-ids" in sys.argv
    ids = {} if reset_ids or not ids_path.exists() else json.load(open(ids_path, encoding="utf-8"))
    if reset_ids:
        cards.sort(key=lambda c: (-c["rarity"], 0 if c["season"] != "*" else 1))
    next_id = max(ids.values(), default=0) + 1
    for c in cards:
        if c["key"] not in ids:
            ids[c["key"]] = next_id
            if not reset_ids:
                print("  nouvelle carte", next_id, c["p"].get("en"), c["key"])
            next_id += 1
        c["id"] = ids[c["key"]]
    missing = set(ids) - {c["key"] for c in cards}
    if missing:
        raise SystemExit(f"{len(missing)} carte(s) déjà en ligne disparaîtraient du catalogue : {sorted(missing)[:10]}"
                         " (relancer avec --reset-ids si toutes les collections sont remises à zéro)")
    json.dump(ids, open(ids_path, "w", encoding="utf-8"), indent=0, sort_keys=True)
    cards.sort(key=lambda c: c["id"])

    # Photos choisies à la main (joueur bien reconnaissable), par numéro de carte : scripts/photo_candidates.py
    ov_path = RAW / "photo_overrides.json"
    overrides = json.load(open(ov_path, encoding="utf-8")) if ov_path.exists() else {}

    clubs, out, sql_rows, secret = {}, [], [], {}
    for c in cards:
        n, rarity, p, club, season = c["id"], c["rarity"], c["p"], c["club"], c["season"]
        img, meta = c["photo"]
        lic = meta.get("lic") or ""
        artist = re.sub(r"<[^>]+>", "", meta.get("artist") or "")
        artist = re.sub(r"\s+", " ", artist).strip()[:80]
        artist = re.sub(r"(?P<x>.{4,}?)(?P=x)", lambda m: m.group("x"), artist)  # « Unknown authorUnknown author »
        credit = " · ".join(x for x in (artist, lic) if x)
        if str(n) in overrides:
            o = overrides[str(n)]
            img, credit, c["focus"] = o["file"], o["credit"], o.get("focus")
        cc = p.get("cc")
        flag = HOME_NATIONS.get(cc) or (iso.get(cc) or "").lower() or None
        cid = None
        if club:
            cid = club["id"]
            en = club_name(club)
            fr = club.get("fr") or en
            # « Società Sportiva Calcio Napoli » -> « SSC Napoli » : on garde le nom court
            clubs[cid] = [fr if len(fr) <= len(en) + 6 else en, en if len(en) <= len(fr) + 6 else fr]
        name = p.get("fr") or p.get("en")
        birth = int(p["birth"][:4]) if p.get("birth") and p["birth"][:4].isdigit() else None
        # Chemin direct de la miniature sur upload.wikimedia.org (évite une redirection par photo)
        img_key = img.replace(" ", "_") if img else None
        img_hash = hashlib.md5(img_key.encode("utf-8")).hexdigest()[:2] if img_key else None
        row = [n, name, rarity, position(p["pos"], lab), flag, cid, season, birth, img, credit, p["id"],
               p.get("ccLabel"), c["focus"], img_hash]
        sql_rows.append((n, p["id"], name, rarity, cid, clubs[cid][0] if cid else None, season, flag))
        if rarity == 6:
            # Le GOAT reste secret : seul le serveur connaît son identité, révélée à ceux qui le possèdent
            secret[n] = row
            row = [n, None, rarity] + [None] * (len(row) - 3)
        out.append(row)

    # Biographies (fiche joueur) : description Wikidata + carrière club par club, par paquets de 500 cartes
    desc_path = RAW / "descriptions.json"
    descs = json.load(open(desc_path, encoding="utf-8")) if desc_path.exists() else {}
    rank_of = {p["id"]: i + 1 for i, p in enumerate(pool)}
    bios = {}
    for c in cards:
        if c["rarity"] == 6:
            continue  # le GOAT reste secret
        p = c["p"]
        career = []
        for cl in sorted(senior(p["clubs"]), key=lambda x: (year(x["start"]) or 9999, year(x["end"]) or 9999)):
            en = club_name(cl)
            fr = cl.get("fr") or en
            item = [fr if len(fr) <= len(en) + 6 else en, en if len(en) <= len(fr) + 6 else fr, year(cl["start"]), year(cl["end"])]
            if career and career[-1][1] == item[1]:  # même club enchaîné : on fusionne les périodes
                career[-1][3] = item[3] if item[3] else None
                continue
            career.append(item)
        d = descs.get(p["id"]) or [None, None]
        entry = {"c": career[:14]}
        if d[0] or d[1]:
            entry["d"] = [d[0] or d[1], d[1] or d[0]]
        if rank_of.get(p["id"]):
            entry["r"] = rank_of[p["id"]]
        bios.setdefault(c["id"] // 500, {})[c["id"]] = entry
    bios_dir = ROOT / "public" / "data" / "bios"
    bios_dir.mkdir(parents=True, exist_ok=True)
    for old in bios_dir.glob("*.json"):
        old.unlink()
    for chunk, entries in bios.items():
        json.dump(entries, open(bios_dir / f"{chunk}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    data = {"version": time.strftime("%Y-%m-%d"), "clubs": clubs, "cards": out}
    (ROOT / "public" / "data").mkdir(parents=True, exist_ok=True)
    json.dump(data, open(ROOT / "public/data/cards.json", "w", encoding="utf-8"), ensure_ascii=False,
              separators=(",", ":"))
    with open(ROOT / "functions/_lib/secret.js", "w", encoding="utf-8") as f:
        f.write("// Généré par scripts/build_catalog.py : cartes dont l'identité n'est pas publique (GOAT).\n")
        f.write("export const SECRET_CARDS = " + json.dumps(secret, ensure_ascii=False) + ";\n")
        f.write("export const CLUBS = " + json.dumps({r[5]: clubs[r[5]] for r in secret.values() if r[5]},
                                                    ensure_ascii=False) + ";\n")

    def q(v):
        return "NULL" if v is None else (str(v) if isinstance(v, int) else "'" + str(v).replace("'", "''") + "'")
    cols = "INSERT INTO cards (id, qid, name, rarity, club_id, club, season, flag) VALUES"
    with open(RAW / "seed.sql", "w", encoding="utf-8") as f:  # catalogue complet (base vide ou remise à zéro)
        f.write("DELETE FROM cards;\n")
        for n in range(0, len(sql_rows), 400):
            vals = ",\n".join("(" + ",".join(q(v) for v in r) + ")" for r in sql_rows[n:n + 400])
            f.write(f"{cols}\n{vals};\n")
    # Seulement les cartes modifiées depuis le dernier déploiement : Cloudflare D1 (gratuit) limite
    # le nombre de lignes écrites par jour, réécrire tout le catalogue à chaque mise à jour l'épuise.
    snap_path = RAW / "cards_deployed.json"
    deployed = {int(k): v for k, v in json.load(open(snap_path, encoding="utf-8")).items()} if snap_path.exists() else None
    current = {r[0]: list(r) for r in sql_rows}
    with open(RAW / "seed-diff.sql", "w", encoding="utf-8") as f:
        if deployed is None:
            f.write(open(RAW / "seed.sql", encoding="utf-8").read())
        else:
            changed = [r for i, r in current.items() if deployed.get(i) != r]
            gone = [i for i in deployed if i not in current]
            if gone:
                f.write(f"DELETE FROM cards WHERE id IN ({','.join(map(str, gone))});\n")
            for n in range(0, len(changed), 400):
                vals = ",\n".join("(" + ",".join(q(v) for v in r) + ")" for r in changed[n:n + 400])
                f.write(f"INSERT OR REPLACE INTO cards (id, qid, name, rarity, club_id, club, season, flag) VALUES\n{vals};\n")
            f.write("SELECT 1;\n")
            print(f"  diff : {len(changed)} carte(s) à écrire, {len(gone)} à retirer")
    json.dump(current, open(RAW / "cards_built.json", "w", encoding="utf-8"), ensure_ascii=False)

    counts = [sum(1 for c in out if c[2] == r) for r in range(7)]
    print("cartes:", len(out), "par rareté:", counts, "avec photo:", sum(1 for c in out if c[8]),
          "clubs:", len(clubs))


if __name__ == "__main__":
    main()
