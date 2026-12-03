// Règles chiffrées du jeu. Partagées avec le client via GET /api/config.
// Raretés : 0 Commune, 1 Peu commune, 2 Rare, 3 Épique, 4 Légendaire, 5 Historique, 6 GOAT

export const RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'historic', 'goat'];

export const START_COINS = 200;            // budget de départ (M€ fictifs)
export const STOCK_MAX = 15;               // boosters gratuits en réserve (et au départ)
export const STOCK_EVERY_MS = 10 * 60 * 1000; // +1 booster gratuit toutes les 10 minutes
export const PITY = 1000;                  // Historique garantie au 1000e booster sans Historique ni GOAT
export const REF_REWARD = { referrer: 3, referee: 1 }; // boosters offerts au parrain / au filleul
export const CLASSIC_PRICE = 100;          // prix d'un booster classique quand la réserve gratuite ne suffit pas

// Valeur de recyclage d'un doublon
export const RECYCLE = [1, 2, 5, 15, 60, 250, 2000];

// Prix autorisés au marché (vente et enchères), par rareté : [minimum, maximum] (null = pas de maximum).
// Empêche de faire passer de l'argent d'un compte à l'autre avec une carte sans valeur vendue très cher.
export const MARKET_RANGE = [[1, 20], [10, 50], [30, 100], [50, 200], [100, 1000], [500, null], [150000, null]];
// Le GOAT n'existe qu'en 100 exemplaires dans tout le jeu (ensuite, il ne sort plus des boosters)
export const GOAT_COPIES = 100;
export const PRICE_CAP = 1_000_000;
// Durées possibles d'une annonce et d'une enchère (en heures)
export const SALE_HOURS = [1, 12, 24];

// Probabilités (en %) de chaque rareté, par emplacement. La valeur null = « le reste ».
// Les cartes de remplissage ne vont jamais au-delà de Rare (Épique pour les boosters haut de gamme) :
// toute la chance d'avoir une grosse carte est dans le dernier emplacement, réglé pack par pack.
const FILL = [null, 20, 5, 0, 0, 0, 0];        // Commune, parfois mieux
const FILL_UNC = [0, null, 15, 0, 0, 0, 0];    // Peu commune ou mieux
const FILL_RARE = [0, 0, 100, 0, 0, 0, 0];     // Rare
const FILL_EPIC = [0, 0, 0, 100, 0, 0, 0];     // Épique
const FILL_LEG = [0, 0, 0, 0, 100, 0, 0];      // Légendaire

// Dernier emplacement : Rare au minimum, puis chances (en % par booster) d'avoir Épique ou mieux,
// Légendaire ou mieux, Historique ou mieux, GOAT
function hit(epic, legendary, historic, goat) {
  return [0, 0, null, epic - legendary, legendary - historic, historic - goat, goat];
}
// Dernier emplacement des boosters haut de gamme : Épique au minimum, chances exactes de chaque rareté
function top(legendary, historic, goat) {
  return [0, 0, 0, null, legendary, historic, goat];
}
// Dernier emplacement du Prestige : Légendaire au minimum
function topLeg(historic, goat) {
  return [0, 0, 0, 0, null, historic, goat];
}

// Nations proposées à tour de rôle par le booster « Nation du jour »
export const NATIONS = ['fr', 'br', 'ar', 'es', 'de', 'it', 'gb-eng', 'pt', 'nl', 'be', 'uy', 'hr', 'ma', 'sn',
  'ci', 'jp', 'us', 'mx', 'co', 'dz', 'cm', 'ng', 'pl', 'dk', 'se', 'ch', 'tr', 'rs', 'gh', 'kr'];

export function nationOfDay(date = new Date()) {
  const day = Math.floor(date.getTime() / 86400000);
  return NATIONS[day % NATIONS.length];
}

// kind : « free » (réserve gratuite), « daily » (1 par jour) ou « shop » (payé en €)
export const PACKS = {
  daily: { kind: 'daily', cost: 0, slots: [FILL, FILL, FILL, FILL_UNC, hit(45, 6, 0.2, 0.0005)] },
  free: { kind: 'free', cost: 0, slots: [FILL, FILL, FILL, FILL_UNC, hit(20, 2.5, 0.08, 0.0002)] },
  mini: { kind: 'shop', cost: 60, slots: [FILL, FILL_UNC, hit(12, 1.5, 0.05, 0.0001)] },
  nation: { kind: 'shop', cost: 200, nation: true, slots: [FILL_UNC, FILL_UNC, FILL_UNC, FILL_RARE, hit(45, 6, 0.3, 0)] },
  premium: { kind: 'shop', cost: 250, slots: [FILL, FILL, FILL, FILL_RARE, hit(55, 7, 0.5, 0.001)] },
  coffret: { kind: 'shop', cost: 900, slots: [...Array(15).fill(FILL), ...Array(4).fill(FILL_RARE), hit(80, 10, 1, 0.003)] },
  // Haut de gamme : aucune carte en dessous d'Épique (Légendes) ou de Légendaire (Prestige)
  legend: { kind: 'shop', cost: 1500, slots: [FILL_EPIC, FILL_EPIC, FILL_EPIC, FILL_EPIC, top(8, 1.5, 0.004)] },
  prestige: { kind: 'shop', cost: 7000, slots: [FILL_LEG, FILL_LEG, FILL_LEG, FILL_LEG, topLeg(2.99, 0.01)] },
};

// Remplace les null par le complément à 100
export function slotWeights(slot) {
  const known = slot.reduce((s, p) => s + (p ?? 0), 0);
  return slot.map(p => (p === null ? 100 - known : p));
}

// ---------- missions ----------
// Paliers : [objectif, récompense en €, boosters classiques offerts]
export const MISSIONS = {
  col: [[10, 50, 0], [50, 100, 0], [100, 200, 1], [250, 400, 2], [500, 800, 3], [1000, 1500, 5], [2000, 3000, 5], [4000, 6000, 8], [8000, 15000, 10]],
  packs: [[1, 50, 0], [3, 100, 0], [10, 100, 1], [50, 300, 2], [100, 600, 3], [250, 1200, 5], [500, 2500, 8], [1000, 5000, 10]],
  top: [[1, 500, 2], [5, 1500, 4], [10, 3000, 6], [21, 10000, 10]],
  albums: [[1, 200, 1], [5, 800, 3], [10, 1500, 5], [25, 4000, 8], [50, 10000, 10]],
  wins: [[1, 100, 0], [10, 300, 1], [50, 1000, 2], [100, 2500, 3], [250, 6000, 5]],
};
// Missions du jour : [clé, compteur du jour, objectif, €, boosters]
export const DAILY_MISSIONS = [['open1', 'opened', 1, 50, 0], ['open3', 'opened', 3, 100, 1], ['list1', 'listed', 1, 75, 0], ['win1', 'won', 1, 75, 0]];

export const ALBUM_MIN = 5;                          // un club n'a un album qu'à partir de 5 cartes
const ALBUM_POINTS = [1, 2, 5, 15, 60, 250, 0];      // difficulté d'un album = somme des points de ses cartes

// Plus l'album est dur à compléter, plus la récompense est grosse
export function albumReward(cards) {
  const score = cards.reduce((s, r) => s + ALBUM_POINTS[r], 0);
  return {
    coins: Math.max(150, Math.round((score * 2.5) / 50) * 50),
    packs: 1 + Math.min(9, Math.floor(score / 150)),
    stars: score < 60 ? 1 : score < 200 ? 2 : score < 600 ? 3 : score < 2000 ? 4 : 5,
  };
}

// ---------- récompense de connexion (cycle de 7 jours, le 7e jour vaut beaucoup plus) ----------
// [€, boosters classiques offerts]
export const LOGIN_REWARDS = [[100, 0], [0, 1], [150, 0], [0, 2], [250, 0], [100, 2], [1000, 5]];

// ---------- parrainage : paliers selon le nombre de filleuls validés (connectés avec Discord) ----------
// [filleuls, €, boosters]
export const REF_MILESTONES = [[1, 300, 2], [3, 800, 4], [5, 1500, 6], [10, 4000, 10], [25, 10000, 20]];

// ---------- titres (affichés sur le profil) ----------
// [clé, statistique, seuil]
export const TITLES = [
  ['rookie', null, 0], ['amateur', 'uniq', 100], ['collector', 'uniq', 1000], ['encyclo', 'uniq', 4000],
  ['sticker', 'albums', 1], ['albummaster', 'albums', 10], ['opener', 'opened', 100], ['addict', 'opened', 500],
  ['hunter', 'top', 1], ['pantheon', 'top', 10], ['trader', 'sold', 10], ['goat', 'goat', 1],
  ['champion', 'wins', 100],
];

// ---------- personnalisation du profil ----------
// Bannières : certaines se débloquent avec un titre
export const BANNERS = { pitch: null, night: null, ocean: null, crimson: null, violet: null, sunset: 'opener', carbon: 'collector', gold: 'hunter', royal: 'goat' };
export const ACCENTS = ['lime', 'gold', 'cyan', 'pink', 'orange', 'white'];

// ---------- matchs classés ----------
export const RANKED_PER_DAY = 5;        // matchs classés par jour
export const RANKED_SAME_OPP = 2;       // contre le même adversaire, par jour
export const RANKED_REWARD = { win: 60, draw: 25, loss: 10 }; // € à chaque match classé
// Contre l'IA (quand aucun vrai joueur n'est disponible) : 5 matchs par tranche de 2 heures, moitié moins d'€
export const BOT_MATCHES = 5;
export const BOT_WINDOW_MS = 2 * 60 * 60 * 1000;
export const BOT_REWARD = { win: 30, draw: 12, loss: 5 };
// Niveau de l'IA selon ton rang : écart de note avec ton équipe, place par place
// (simulé : en Bronze tu gagnes ~81 % des matchs, en Or ~59 %, en Légende ~29 %)
export const BOT_LEVEL = { bronze: -12, silver: -9, gold: -6, platinum: -4, diamond: -2, elite: 0, legend: 2 };
// Non classé (contre l'IA ou l'équipe d'un ami, sans limite de matchs) : petits gains, 200 € au plus sur 24 heures
export const UNRANKED_REWARD = { win: 10, draw: 5, loss: 5 };
export const UNRANKED_CAP = 200;
export const UNRANKED_WINDOW_MS = 24 * 60 * 60 * 1000;
// Fin de saison (chaque semaine), selon le rang atteint : [€, boosters classiques, Prestige offerts].
// Volontairement modestes tant qu'il y a peu de joueurs (à relever plus tard).
export const SEASON_REWARDS = {
  bronze: [0, 0, 0], silver: [100, 0, 0], gold: [200, 0, 0], platinum: [300, 1, 0],
  diamond: [500, 1, 0], elite: [800, 2, 0], legend: [1200, 3, 0],
};

export function publicConfig() {
  return {
    rarities: RARITY_KEYS, startCoins: START_COINS, stockMax: STOCK_MAX, classicPrice: CLASSIC_PRICE,
    titles: TITLES.map(([k, stat, n]) => ({ key: k, stat, n })), banners: BANNERS, accents: ACCENTS,
    loginRewards: LOGIN_REWARDS, refMilestones: REF_MILESTONES, marketRange: MARKET_RANGE, goatCopies: GOAT_COPIES,
    saleHours: SALE_HOURS,
    unranked: { reward: UNRANKED_REWARD, cap: UNRANKED_CAP },
    ranked: { perDay: RANKED_PER_DAY, reward: RANKED_REWARD, seasonRewards: SEASON_REWARDS, botReward: BOT_REWARD, botMatches: BOT_MATCHES },
    stockEveryMs: STOCK_EVERY_MS, pity: PITY, recycle: RECYCLE, refReward: REF_REWARD,
    nationOfDay: nationOfDay(),
    packs: Object.fromEntries(Object.entries(PACKS).map(([k, p]) =>
      [k, { kind: p.kind, cost: p.cost, nation: !!p.nation, slots: p.slots.map(slotWeights) }])),
  };
}
