// Notes de mise à jour : une entrée par mise à jour, la plus récente en premier.
// Chaque joueur voit une fois l'écran des nouveautés qu'il n'a pas encore vues ; l'historique est sur #/nouveautes.
// new : nouveautés · change : changements · fix : bugs corrigés. cards : cartes à montrer. cta : bouton d'action.
// recap : récapitulatif de plusieurs mises à jour, montré seul (pas empilé avec celles qu'il résume).
export const RELEASES = [
  {
    id: '2026-11-coffret-fix', date: '2026-11-15',
    cta: { href: '#/', fr: 'Ouvrir des packs', en: 'Open packs' },
    fr: {
      title: 'Ouvrir 10 Coffrets d’un coup : corrigé',
      fix: [
        'Ouvrir 10 Coffrets d’un coup provoquait une erreur du serveur : l’argent était retiré mais les cartes n’arrivaient pas. C’est corrigé, et les joueurs touchés ont été remboursés.',
        'Désormais, le paiement et les cartes vont toujours ensemble : si une ouverture échoue, tu ne paies rien.',
      ],
    },
    en: {
      title: 'Opening 10 Boxes at once: fixed',
      fix: [
        'Opening 10 Boxes at once caused a server error: the money was taken but the cards never arrived. It’s fixed, and affected players have been refunded.',
        'From now on, payment and cards always go together: if an opening fails, you pay nothing.',
      ],
    },
  },
  {
    id: '2026-11-collection-order', date: '2026-11-15',
    cta: { href: '#/collection', fr: 'Voir ma collection', en: 'See my collection' },
    cards: [8162, 8166, 8167, 8168, 8169, 8170],
    fr: {
      title: 'Les nouvelles Historiques dans la collection',
      fix: ['Les cartes Historique ajoutées récemment (Neymar, Mbappé, Kaká, George Weah, Bobby Moore, Marcelo) n’apparaissaient pas dans la collection ni dans le wiki : elles sont maintenant rangées avec les autres Historiques.'],
    },
    en: {
      title: 'The new Historic cards in the collection',
      fix: ['The recently added Historic cards (Neymar, Mbappé, Kaká, George Weah, Bobby Moore, Marcelo) didn’t show in the collection or the wiki: they’re now listed with the other Historic cards.'],
    },
  },
  {
    id: '2026-11-pitch', date: '2026-11-07',
    cta: { href: '#/matchs', fr: 'Regarder un match', en: 'Watch a match' },
    fr: {
      title: 'Les matchs sur le terrain, et en direct',
      new: [
        '📡 Défis en direct : défie un ami ou n’importe quel joueur depuis son profil. Il reçoit une notification et une fenêtre pour accepter ; dès qu’il accepte, vous regardez le même match en même temps, avec un compte à rebours avant le coup d’envoi.',
        'Un défi en direct rapporte comme un match non classé (10 € la victoire, 5 € sinon, jusqu’à 200 € sur 24 h), à chacun des deux joueurs.',
        'Les matchs se regardent maintenant sur un terrain vu du dessus, comme dans FIFA : les 22 joueurs bougent en pions, le ballon circule de passe en passe et chaque action se construit jusqu’au tir.',
        'Buts, arrêts du gardien et tirs à côté se voient sur le terrain, avec un grand « BUT ! » et le filet qui tremble.',
        'Les compositions des deux équipes s’affichent sur les côtés, avec une note pour chaque joueur qui évolue pendant le match.',
      ],
      change: ['Un match dure maintenant environ une minute (tu peux toujours passer directement au résultat).'],
    },
    en: {
      title: 'Matches on the pitch, and live',
      new: [
        '📡 Live challenges: challenge a friend or any player from their profile. They get a notification and a window to accept; as soon as they do, you both watch the same match at the same time, with a countdown before kick-off.',
        'A live challenge pays like an unranked match (€10 for a win, €5 otherwise, up to €200 per 24 h), to both players.',
        'Matches are now shown on a top-down pitch, like in FIFA: all 22 players move as tokens, the ball travels pass by pass and each move builds up to the shot.',
        'Goals, keeper saves and missed shots play out on the pitch, with a big “GOAL!” and the net shaking.',
        'Both line-ups are shown on the sides, with a rating for every player that changes during the match.',
      ],
      change: ['A match now lasts about a minute (you can still skip straight to the result).'],
    },
  },
  {
    id: '2026-11-bot-levels', date: '2026-11-07',
    cta: { href: '#/ouvrir/prestige', fr: 'Ouvrir mon Prestige', en: 'Open my Prestige' },
    cards: [8170, 166],
    fr: {
      title: 'Un Prestige offert, l’IA s’adapte à ton rang',
      new: [
        '🎁 Un Prestige offert à tous les joueurs pour cette mise à jour : il t’attend dans la boutique.',
        'Marcelo a maintenant sa carte Historique : Real Madrid 2017-18, sa 3e Ligue des champions d’affilée.',
      ],
      change: [
        'La carte de base de Marcelo passe Légendaire (avant : Épique). Si tu l’as déjà, elle est améliorée automatiquement.',
        'L’IA (en classé comme en non classé) est maintenant plus facile dans les petits rangs et plus forte en montant : très facile en Bronze, puis un peu plus forte à chaque rang jusqu’à Légende.',
        'Pendant le match, le bandeau indique le niveau de l’IA que tu affrontes (par exemple « niveau Or »).',
      ],
      fix: [
        'L’IA était un peu plus forte que ton équipe : elle gagnait trop souvent. C’est corrigé.',
        'Marcelo était affiché avec le drapeau espagnol : il est bien brésilien.',
        'Karim Benzema n’avait plus de photo (elle a été supprimée de Wikimedia) : il en a une nouvelle.',
        'Quand une photo de joueur ne se charge pas du premier coup, le jeu réessaie tout seul, puis affiche les initiales du joueur au lieu d’un cadre vide.',
      ],
    },
    en: {
      title: 'A free Prestige, and the AI matches your rank',
      new: [
        '🎁 A free Prestige for every player for this update: it’s waiting in the shop.',
        'Marcelo now has a Historic card: Real Madrid 2017-18, his 3rd Champions League in a row.',
      ],
      change: [
        'Marcelo’s base card becomes Legendary (was Epic). If you already own it, it’s upgraded automatically.',
        'The AI (ranked and unranked) is now easier in low ranks and stronger as you climb: very easy in Bronze, then a bit stronger at each rank up to Legend.',
        'During the match, the banner shows the AI level you’re facing (e.g. “Gold level”).',
      ],
      fix: [
        'The AI was slightly stronger than your team and won too often. Fixed.',
        'Marcelo was shown with the Spanish flag: he is Brazilian.',
        'Karim Benzema had lost his photo (it was deleted from Wikimedia): he has a new one.',
        'When a player photo doesn’t load the first time, the game now retries on its own, then shows the player’s initials instead of an empty frame.',
      ],
    },
  },
  {
    id: '2026-11-unranked', date: '2026-11-03',
    cta: { href: '#/matchs', fr: 'Jouer en non classé', en: 'Play unranked' },
    fr: {
      title: 'Matchs non classés',
      new: [
        'Nouveau mode « Non classé » dans Matchs, avec son propre bouton sous « Match classé » : joue autant de matchs que tu veux, contre l’IA ou contre l’équipe d’un ami, même s’il n’est pas connecté.',
        'Chaque match rapporte 10 € en cas de victoire et 5 € sinon, jusqu’à 200 € sur 24 heures. Au-delà, tu peux continuer à jouer pour le plaisir.',
      ],
      change: ['Les matchs amicaux deviennent des matchs non classés : plus de limite de 30 par jour.'],
    },
    en: {
      title: 'Unranked matches',
      new: [
        'New “Unranked” mode in Matches, with its own button under “Ranked match”: play as many matches as you like, against the AI or a friend’s team, even if they’re offline.',
        'Each match pays €10 for a win and €5 otherwise, up to €200 per 24 hours. After that you can keep playing for fun.',
      ],
      change: ['Friendly matches become unranked matches: no more 30-a-day limit.'],
    },
  },
  {
    id: '2026-11-trades-phone', date: '2026-11-02',
    cta: { href: '#/echanges/nouveau', fr: 'Faire un échange', en: 'Make a trade' },
    fr: {
      title: 'Échanges sur téléphone',
      fix: ['Sur iPhone, les cartes des échanges s’affichaient écrasées en fines tranches empilées : elles s’affichent maintenant en entier.'],
    },
    en: {
      title: 'Trades on phones',
      fix: ['On iPhone, trade cards showed up squashed into thin stacked slices: they now display in full.'],
    },
  },
  {
    id: '2026-11-recap', date: '2026-11-02', recap: true,
    cta: { href: '#/matchs', fr: 'Jouer un match', en: 'Play a match' },
    cards: [8162, 8166, 8167, 8168, 8169],
    fr: {
      title: 'Tout ce qui a changé aujourd’hui',
      new: [
        '5 nouvelles cartes Historique : Neymar (Santos), Mbappé (Monaco), Kaká, George Weah et Bobby Moore.',
        'Un Prestige offert à tous les joueurs.',
        'Mode Match : compose ton équipe de 11 avec tes cartes (6 formations, une note par joueur, bonus de collectif, équipe auto).',
        'Matchs classés : 5 par jour contre de vrais joueurs, et contre l’IA de ton niveau quand personne n’est dispo (5 toutes les 2 h).',
        '7 rangs de Bronze à Légende avec 3 divisions : touche ton rang pour voir tous les rangs et leurs récompenses.',
        'Saisons d’une semaine avec un classement et des récompenses le lundi.',
        'Matchs amicaux, bouton « Défier » sur les profils, missions de victoires et titre « Champion ».',
        'Nouveau marché : durée de vente au choix (1 h, 12 h ou 24 h), nouveau panneau de vente, grandes cartes, et tu peux retirer une annonce.',
        'Podium pour les 3 premiers du classement.',
        'Un écran comme celui-ci à chaque mise à jour, et l’historique dans « ✨ Nouveautés » en bas de page.',
      ],
      change: [
        'Le Prestige ne donne plus que des Légendaires ou mieux (2,99 % d’Historique, 0,01 % de GOAT) et coûte 7 000 €.',
        'Les enchères durent 1 h, 12 h ou 24 h.',
      ],
      fix: [
        'Les cartes ne disparaissent plus un instant pendant qu’elles se retournent à l’ouverture d’un booster.',
        'On peut spammer pour passer les cartes plus vite : la suivante arrive directement de face (ça s’arrête sur une Épique ou mieux).',
        'Les notes d’équipe et les scores des matchs s’affichent dans la bonne police.',
      ],
    },
    en: {
      title: 'Everything that changed today',
      new: [
        '5 new Historic cards: Neymar (Santos), Mbappé (Monaco), Kaká, George Weah and Bobby Moore.',
        'A free Prestige for every player.',
        'Match mode: build your 11 from your cards (6 formations, a rating per player, chemistry bonus, auto team).',
        'Ranked matches: 5 a day against real players, and against an AI at your level when nobody is around (5 every 2 h).',
        '7 ranks from Bronze to Legend with 3 divisions: tap your rank to see every rank and its rewards.',
        'One-week seasons with a leaderboard and rewards every Monday.',
        'Friendly matches, a “Challenge” button on profiles, win missions and the “Champion” title.',
        'New market: choose how long to sell (1 h, 12 h or 24 h), a new sell panel, big cards, and you can remove a listing.',
        'A podium for the top 3 of the leaderboard.',
        'A screen like this one on every update, and the history under “✨ What’s new” at the bottom of the page.',
      ],
      change: [
        'Prestige now gives Legendaries or better only (2.99% Historic, 0.01% GOAT) and costs €7,000.',
        'Auctions last 1 h, 12 h or 24 h.',
      ],
      fix: [
        'Cards no longer vanish for a moment while flipping when you open a pack.',
        'You can tap fast to go through cards quicker: the next one arrives face up (it stops on Epic or better).',
        'Team ratings and match scores now use the right font.',
      ],
    },
  },
  {
    id: '2026-11-market', date: '2026-11-02',
    cta: { href: '#/marche', fr: 'Voir le marché', en: 'Open the market' },
    fr: {
      title: 'Nouveau marché et saisons d’une semaine',
      new: [
        'Tu choisis combien de temps ta carte reste en vente : 1 h, 12 h ou 24 h.',
        'Nouvelle façon de vendre : prix fixe ou enchère, prix au curseur avec le prix conseillé, le minimum et le maximum, et un résumé de ce que tu vas toucher.',
        'Le marché est plus beau : grandes cartes, pastilles de rareté, vendeur et temps restant sur chaque annonce.',
        'Tu peux retirer une annonce : la carte revient tout de suite dans ta collection.',
        'Podium pour les 3 premiers du classement (et du classement des matchs).',
      ],
      change: [
        'Les enchères durent maintenant 1 h, 12 h ou 24 h (avant : 1 h, 6 h ou 24 h).',
        'Les annonces déjà en ligne restent encore 24 h, puis la carte revient à son vendeur si elle n’est pas vendue.',
        'Matchs classés : la saison dure maintenant une semaine (du lundi au dimanche) au lieu d’un mois. Tes points de cette semaine sont gardés.',
        'Récompenses de fin de semaine pour l’instant : Argent 100 €, Or 200 €, Platine 300 € + 1 booster, Diamant 500 € + 1 booster, Élite 800 € + 2 boosters, Légende 1 200 € + 3 boosters.',
      ],
      fix: ['Les notes d’équipe et les scores des matchs s’affichent dans la bonne police.'],
    },
    en: {
      title: 'New market and weekly seasons',
      new: [
        'Choose how long your card stays on sale: 1 h, 12 h or 24 h.',
        'A new way to sell: fixed price or auction, a price slider with the suggested price, minimum and maximum, and a summary of what you’ll get.',
        'A better-looking market: big cards, rarity chips, seller and time left on every listing.',
        'You can remove a listing: the card comes straight back to your collection.',
        'A podium for the top 3 of the leaderboard (and of the match leaderboard).',
      ],
      change: [
        'Auctions now last 1 h, 12 h or 24 h (was 1 h, 6 h or 24 h).',
        'Listings already online stay for 24 more hours, then the card goes back to its seller if unsold.',
        'Ranked matches: a season now lasts one week (Monday to Sunday) instead of a month. Your points from this week are kept.',
        'End-of-week rewards for now: Silver €100, Gold €200, Platinum €300 + 1 pack, Diamond €500 + 1 pack, Elite €800 + 2 packs, Legend €1,200 + 3 packs.',
      ],
      fix: ['Team ratings and match scores now use the right font.'],
    },
  },
  {
    id: '2026-11-match', date: '2026-11-02',
    cta: { href: '#/equipe', fr: 'Créer mon équipe', en: 'Build my team' },
    fr: {
      title: 'Mode Match',
      new: [
        'Compose ton équipe de 11 avec tes cartes : 6 formations, une note par joueur, un bonus de collectif (même club, même nation) et un bouton « Équipe auto ».',
        'Matchs classés : 5 par jour contre de vrais joueurs, des points à gagner (et à perdre), 7 rangs de Bronze à Légende avec 3 divisions chacun.',
        'Personne de dispo ? Joue contre l’IA, une équipe de ton niveau (5 matchs toutes les 2 heures).',
        'Saisons d’un mois avec un classement : récompenses de fin de saison jusqu’à 8 000 €, 8 boosters et 2 Prestige.',
        'Matchs amicaux contre n’importe qui, et un bouton « Défier » sur les profils.',
        'Nouvelles missions : gagner un match classé chaque jour, paliers de victoires et titre « Champion ».',
      ],
      fix: [
        'Les cartes ne disparaissent plus un instant pendant qu’elles se retournent à l’ouverture d’un booster.',
        'On peut maintenant spammer pour passer les cartes plus vite : la suivante arrive directement de face (ça s’arrête sur une Épique ou mieux).',
      ],
    },
    en: {
      title: 'Match mode',
      new: [
        'Build your 11 from your cards: 6 formations, a rating per player, a chemistry bonus (same club, same nation) and an “Auto team” button.',
        'Ranked matches: 5 a day against real players, points to win (and lose), 7 ranks from Bronze to Legend with 3 divisions each.',
        'Nobody around? Play the AI, a team at your level (5 matches every 2 hours).',
        'Monthly seasons with a leaderboard: end-of-season rewards up to €8,000, 8 packs and 2 Prestige.',
        'Friendly matches against anyone, and a “Challenge” button on profiles.',
        'New missions: win a ranked match each day, win milestones and the “Champion” title.',
      ],
      fix: [
        'Cards no longer vanish for a moment while flipping when you open a pack.',
        'You can now tap fast to go through cards quicker: the next one arrives face up (it stops on Epic or better).',
      ],
    },
  },
  {
    id: '2026-11-prestige', date: '2026-11-02',
    cards: [8162, 8166, 8167, 8168, 8169],
    fr: {
      title: 'Le Prestige change',
      new: ['Un Prestige offert à tous les joueurs.', '5 nouvelles cartes Historique : Neymar (Santos), Mbappé (Monaco), Kaká, George Weah et Bobby Moore.'],
      change: ['Le Prestige ne donne plus que des Légendaires ou mieux : 5 Légendaires garanties, 2,99 % d’Historique, 0,01 % de GOAT.', 'Nouveau prix du Prestige : 7 000 € (avant 6 000 €).'],
      fix: [],
    },
    en: {
      title: 'Prestige is changing',
      new: ['A free Prestige for every player.', '5 new Historic cards: Neymar (Santos), Mbappé (Monaco), Kaká, George Weah and Bobby Moore.'],
      change: ['Prestige now gives Legendaries or better only: 5 Legendaries guaranteed, 2.99% Historic, 0.01% GOAT.', 'New Prestige price: €7,000 (was €6,000).'],
      fix: [],
    },
  },
];
