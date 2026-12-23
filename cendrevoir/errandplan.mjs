// Cendrevoir: small things to do, the plan (pure data and rules, no three.js; test.mjs runs it over whole years).
// - dayErrands(day, D): the 2 to 4 notes left in the town that day, seeded by the date: a neighbour's note pinned to a
//   front door ("Pain pour demain, une baguette, Mme Weber"), the slate in your flat, a slip on the mairie's notice
//   board, a library book or a stamped letter waiting on a doorstep. Only what can be done that day: the shop is open and
//   sells it, the place it goes to can be walked into. A note says who it is for, where the money is and nothing more.
// - Nothing runs out: a note you have taken stays in the notebook until it is done.
// - CARDS: the twelve old postcards and where each lies. LEAVES: the herbarium. PLACES, STAMPS, PIECES, WRITE: the rest
//   of the notebook (notebook.mjs draws it, errands.mjs plays it).
import { holiday, dateOf } from './season.mjs';
import { hoursOn, shopList } from './seasonshop.mjs';

const H = (a, b = 0) => { let h = 2166136261 ^ (a * 374761393) ^ (b * 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- addresses: the house numbers beside the doors (clutter.mjs
// draws the enamel plates from the same list): odd on one side of a way, even on the other, counted along it
export function houseNumbers(P, T) {
  const byWay = new Map(), out = [], mid = d => [d.o[0] + d.r[0] * (d.s0 + d.s1) / 2, d.o[1] + d.r[1] * (d.s0 + d.s1) / 2];
  for (const d of T.houseDoors ?? []) { const [mx, mz] = mid(d), q = [mx + d.n[0] * 2.5, mz + d.n[1] * 2.5];   // the way in front of it
    let best = null, bd = 1e9; for (const w of P.WAYS) { if (!w.name) continue; const dd = P.wayDist(w, q[0], q[1]); if (dd < bd) { bd = dd; best = w; } }
    if (!best || bd > 8) continue; if (!byWay.has(best)) byWay.set(best, []); byWay.get(best).push({ d, mx, mz }); }
  for (const [w, list] of byWay) { const a = w.pts[0], b = w.pts[w.pts.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const side = e => Math.sign((e.mx - a[0]) * uz - (e.mz - a[1]) * ux) || 1;
    for (const sd of [1, -1]) list.filter(e => side(e) === sd).sort((p1, p2) => ((p1.mx - a[0]) * ux + (p1.mz - a[1]) * uz) - ((p2.mx - a[0]) * ux + (p2.mz - a[1]) * uz))
      .forEach((e, i) => { const num = sd > 0 ? 2 * i + 1 : 2 * i + 2; if (num <= 63) out.push({ ...e, num, way: w.name }); }); }
  return out;
}
const ACC = { Montee: 'Montée' }, street = n => n.replace(/^Montee/, ACC.Montee).replace("l'Ecluse", "l'Écluse");
// the homes a note can hang on: a flat with a name and a door you can open, a number and a street
export function homesOf(P, T) {
  const D = new Map(P.DOORS.filter(d => d.gen && /^apt-/.test(d.id)).map(d => [d.id.slice(4), d])), out = [];
  for (const e of houseNumbers(P, T)) { const d = D.get(e.d.id); if (!d) continue; const n = e.d.n;
    out.push({ door: d.id, fam: d.name.replace('Chez les ', ''), num: e.num, way: street(e.way), at: [e.mx, e.mz], n, r: e.d.r, y: e.d.y ?? 0, w: e.d.s1 - e.d.s0 }); }
  return out;
}

// ---------------------------------------------------------------- what is asked for: [thing, shop, French, English]
const DOOR = [                                                          // (and from month to month, where the words only fit part of the year)
  ['BAGUETTE', 'boulangerie', 'Pain pour demain : une baguette, pas trop cuite. Je rentre tard.', 'Bread for tomorrow: one baguette, not too dark. I am home late.'],
  ['PAIN COMPLET', 'boulangerie', 'Un pain complet, s’il vous plaît. Mon genou ne veut plus de l’escalier.', 'A wholemeal loaf, please. My knee has given up on the stairs.'],
  ['CROISSANT', 'boulangerie', 'Un croissant pour la petite, c’est son anniversaire. Chut !', 'A croissant for the little one, it is her birthday. Not a word!'],
  ['TARTE', 'boulangerie', 'Une part de tarte pour mon père. Il dira qu’il n’en voulait pas.', 'A slice of tart for my father. He will say he did not want it.'],
  ['MUNSTER', 'fromagerie', 'Un munster de chez Kuntz. Laissez-le dehors, surtout.', 'A munster from Kuntz. Do leave it outside.'],
  ['TOMME', 'fromagerie', 'Un morceau de tomme pour ce soir. Les enfants viennent dîner.', 'A piece of tomme for tonight. The children are coming to dinner.'],
  ['BEURRE', 'fromagerie', 'Une plaquette de beurre : la pâte attend déjà sur la table.', 'A pack of butter: the dough is already waiting on the table.'],
  ['MIEL', 'epicerie', 'Un pot de miel, j’ai la gorge prise et plus de voix pour sonner.', 'A jar of honey, my throat is sore and I have no voice left.'],
  ['CONFITURE', 'epicerie', 'Un pot de confiture. Le mien a disparu, je soupçonne mon mari.', 'A jar of jam. Mine has vanished, I suspect my husband.'],
  ['CHOUCROUTE', 'epicerie', 'De la choucroute de chez Schmitt pour demain midi.', 'Sauerkraut from Schmitt for tomorrow lunch.'],
  ['POMMES 1KG', 'primeur', 'Un kilo de pommes pour la tarte de dimanche.', 'A kilo of apples for the Sunday tart.'],
  ['CAMOMILLE', 'herboriste', 'De la camomille. Les cloches me réveillent à chaque heure.', 'Camomile. The bells wake me every hour.'],
  ['SAVON', 'herboriste', 'Un savon de chez Ritter, celui qui sent la lavande.', 'A bar of soap from Ritter, the lavender one.'],
  ['PASTILLES', 'pharmacie', 'Des pastilles pour la toux. Je ne sors pas avec ce brouillard.', 'Cough pastilles. I am not going out in this fog.', [10, 2]],
  ['CREME MAINS', 'pharmacie', 'Une crème pour les mains, le jardin me les abîme.', 'Hand cream, the garden is ruining mine.'],
  ['JOURNAL', 'tabac', 'Le journal du jour, pour les mots croisés.', 'Today’s newspaper, for the crossword.'],
  ['LAINE', 'mercerie', 'Une pelote de laine. Il me manque la deuxième manche.', 'A ball of wool. I am one sleeve short.'],
  ['FIL', 'mercerie', 'Une bobine de fil : le rideau du salon a lâché.', 'A reel of thread: the drawing-room curtain has come down.'],
  ['AMPOULE', 'quincaillerie', 'Une ampoule. Je lis à la bougie depuis lundi.', 'A light bulb. I have been reading by candle since Monday.'],
  ['FICELLE', 'quincaillerie', 'De la ficelle pour les tomates, ou ce qu’il en reste.', 'String for the tomatoes, or what is left of them.', [6, 10]],
  ['LACETS', 'cordonnier', 'Une paire de lacets. Je suis bloqué en pantoufles.', 'A pair of laces. I am stuck in slippers.'],
  ['ECLAIR', 'patisserie', 'Un éclair. C’est pour le chat. (Non.)', 'An éclair. It is for the cat. (It is not.)'],
  ['LESSIVE', 'laverie', 'Une dose de lessive de chez Mme Zimmer, la corde est vide.', 'A measure of washing powder from Mme Zimmer, the line is empty.'],
  ['PILE MONTRE', 'horloger', 'Une pile : la pendule de la cuisine s’est arrêtée à midi, jeudi.', 'A battery: the kitchen clock stopped at noon, on Thursday.'],
  ['BOULE DE GRAISSE', 'graineterie', 'Une boule de graisse pour les mésanges, elles tapent au carreau.', 'A fat ball for the tits, they are knocking at the window.'],
  ['ROSE', 'fleuriste', 'Une rose, posée devant la porte. Elle comprendra.', 'One rose, left at the door. She will understand.'],
  ['ROMAN POCHE', 'librairie', 'Un roman de poche. N’importe lequel, mais pas triste.', 'A paperback novel. Any will do, but not a sad one.'],
  ['TRUFFES 100G', 'chocolatier', 'Cent grammes de truffes. On fête la fin des travaux.', 'A hundred grams of truffles. The building work is over at last.'],
  ['BILLES', 'jouets', 'Des billes pour Léo : les siennes sont dans la grille d’égout.', 'Marbles for Léo: his are down the drain.'],
  ['CERVELAS', 'boucherie', 'Un cervelas pour la salade de ce soir.', 'A cervelas for tonight’s salad.'],
];
const SLATE = [
  ['BAGUETTE', 'boulangerie', 'Pain pour demain : 1 baguette', 'Bread for tomorrow: 1 baguette'], ['BOULE', 'boulangerie', 'Pain : 1 boule. Le notaire vient goûter', 'Bread: 1 round loaf. The notary comes to tea'],
  ['BEURRE', 'fromagerie', 'Plus de beurre !', 'Out of butter!'], ['COMTE 200G', 'fromagerie', 'Comté, 200 g', 'Comté cheese, 200 g'], ['JAMBON 4 TR.', 'boucherie', 'Jambon, 4 tranches', 'Ham, 4 slices'],
  ['POMMES 1KG', 'primeur', 'Pommes, 1 kg', 'Apples, 1 kg'], ['CONFITURE', 'epicerie', 'Confiture (la bonne)', 'Jam (the good one)'], ['TILLEUL 50G', 'herboriste', 'Tilleul pour le soir', 'Lime-blossom tea for the evening'],
  ['AMPOULE', 'quincaillerie', '1 ampoule pour le couloir', '1 light bulb for the hallway'], ['LESSIVE', 'laverie', 'Lessive', 'Washing powder'],
];
const FLOWER = ['CHRYSANTHEME', 'DAHLIA', 'ROSE', 'TULIPE', 'PIVOINE'];
// the mairie's slips: what, where from, where to, what for
const BOARD = [
  { items: FLOWER, shop: 'fleuriste', to: { near: [26, -80], r: 3.4, name: 'the war memorial, Place du Pétrin' }, fr: 'Fleurir le monument aux morts : une fleur au pied de la stèle.', en: 'Flowers for the war memorial: one bloom at the foot of the stone.' },
  { items: ['JOURNAL'], shop: 'tabac', to: { room: 'eclusier', name: 'the lock keeper’s table' }, fr: 'Porter le journal à la maison de l’éclusier. Il est de service sans interruption.', en: 'Take the newspaper to the lock keeper’s house. He is on duty without a break.' },
  { items: ['PINCEAU'], shop: 'quincaillerie', to: { room: 'atelier', name: 'the municipal workshop, Place du Marché' }, fr: 'Un pinceau pour l’atelier municipal : les lanternes sont à repeindre.', en: 'A paintbrush for the municipal workshop: the lanterns need repainting.' },
  { items: ['LIVRE ENFANT'], shop: 'librairie', to: { room: 'ecole', name: 'a desk at the primary school' }, fr: 'Un livre pour la bibliothèque de la classe, à déposer à l’école.', en: 'A book for the class library, to be left at the school.' },
  { items: ['ROMAN POCHE'], shop: 'librairie', to: { near: [11.2, -49], r: 1.9, name: 'the book exchange (the old phone box, Place du Pétrin)' }, fr: 'La boîte à livres se vide : un roman de poche à y déposer.', en: 'The book exchange is running low: leave a paperback there.' },
  { items: ['ENVELOPPE'], shop: 'poste', to: { room: 'mairie', name: 'the mairie, on the counter or the long table' }, fr: 'Une enveloppe pour le secrétariat. Le conseil a tout utilisé.', en: 'An envelope for the secretary. The council has used them all.' },
];
const CARRY = [
  { kind: 'book', fr: 'Ce livre est à rendre à la bibliothèque. Il est sur la marche.', en: 'This book is due back at the library. It is on the step.' },
  { kind: 'book', fr: 'Livre fini, livre à rendre. Je n’ai pas le courage d’affronter Mlle Roth.', en: 'Book finished, book to return. I dare not face Mlle Roth.' },
  { kind: 'letter', fr: 'Cette lettre est à poster, elle est déjà timbrée. Merci !', en: 'This letter is for the post, it has its stamp. Thank you!' },
  { kind: 'letter', fr: 'À glisser dans la boîte jaune avant que je change d’avis.', en: 'Into the yellow box, before I change my mind.' },
];
export const LETTER = { n: 'LETTRE À POSTER', k: '~letter', from: 'A doorstep', p: 0 }, BOOKBACK = { n: 'EMPRUNT LIVRE', from: 'Bibliotheque', p: 0 };
const GIFTS = [['CONFITURE', 'Epicerie Schmitt', 'a jar of their own jam'], ['BREDELE 200G', 'Patisserie Hansi', 'a bag of bredele biscuits'], ['MIEL', 'Epicerie Schmitt', 'a jar of honey'], ['TRUFFES 100G', 'Chocolatier', 'a few truffles']];

const priceOf = (P, id, day) => { const sh = P.SHOPS[id], L = Array.isArray(sh.list) ? sh.list : P.SIGNS[sh.list].list; return shopList(id, L, day); };
export const sells = (P, id, n, day) => { const r = priceOf(P, id, day).find(q => q[0] === n); return r && /^\d+,\d\d$/.test(r[1]) ? parseFloat(r[1].replace(',', '.')) : 0; };
export const openOn = (P, id, day) => hoursOn(id, P.SHOPS[id], day).length > 0;
const can = (P, shop, items, day) => { if (!openOn(P, shop, day)) return null; for (const n of items) { const p = sells(P, shop, n, day); if (p) return { n, p }; } return null; };
// one day's notes. homes: homesOf(P, T). Each: { id, day, kind: door | slate | board | book | letter, who, addr, door, n (thing), shop, to, fr, en, pay, gift, look }
export function dayErrands(day, P, homes) {
  const out = [], r = k => H(day + 11, k), used = new Set(), home = k => { let i = Math.floor(r(k) * homes.length); while (used.has(i)) i = (i + 1) % homes.length; used.add(i); return homes[i]; };
  const pick = (L, k, ok) => { for (let i = 0, j = Math.floor(r(k) * L.length); i < L.length; i++) { const e = L[(j + i) % L.length], c = ok(e); if (c) return [e, c]; } return null; };
  const who = (h, k) => (r(k) < 0.52 ? 'Mme ' : r(k) < 0.86 ? 'M. ' : 'Famille ') + h.fam, taken = new Set();
  const door = k => { const mo = dateOf(day).m, q = pick(DOOR, k, e => !taken.has(e[0]) && (!e[4] || (e[4][0] <= e[4][1] ? mo >= e[4][0] && mo <= e[4][1] : mo >= e[4][0] || mo <= e[4][1])) && can(P, e[1], [e[0]], day)); if (!q) return; const [e, c] = q, h = home(k + 1), gift = r(k + 3) < 0.3 ? GIFTS[Math.floor(r(k + 4) * GIFTS.length)] : null; taken.add(e[0]);
    out.push({ kind: 'door', who: who(h, k + 2), h, n: c.n, shop: e[1], fr: e[2], en: e[3], pay: Math.ceil(c.p) + (gift ? 0 : 1 + Math.floor(r(k + 5) * 3)), gift, to: { step: h.at, n: h.n, y: h.y, name: 'their doorstep' } }); };
  door(10); const slate = r(1) < 0.62, board = r(2) < 0.42, carry = r(3) < 0.5; if (r(4) < 0.35 || !slate && !board && !carry) door(20);
  if (slate) { const q = pick(SLATE, 30, e => !taken.has(e[0]) && can(P, e[1], [e[0]], day)); if (q) { const [e, c] = q; taken.add(e[0]); out.push({ kind: 'slate', who: 'Mme Kieffer', n: c.n, shop: e[1], fr: e[2], en: e[3], pay: Math.ceil(c.p) + 1, gift: null, to: { room: 'home', name: 'your own table or worktop' } }); } }
  if (board) { const q = pick(BOARD, 40, e => can(P, e.shop, e.items, day)); if (q) { const [e, c] = q; out.push({ kind: 'board', who: 'La Mairie', n: c.n, any: e.items === FLOWER ? FLOWER : null, shop: e.shop, fr: e.fr, en: e.en, pay: Math.ceil(c.p) + 3, gift: null, to: e.to }); } }
  if (carry && out.length < 4) { const L = CARRY.filter(c => c.kind === 'letter' || openOn(P, 'bibliotheque', day)), c = L[Math.floor(r(50) * L.length)], h = home(51), gift = GIFTS[Math.floor(r(53) * GIFTS.length)];
    out.push({ kind: c.kind, who: who(h, 52), h, n: c.kind === 'book' ? BOOKBACK.n : LETTER.n, shop: null, fr: c.fr, en: c.en, pay: 0, gift, to: c.kind === 'book' ? { room: 'bibliotheque', name: 'the library, on the desk or a table' } : { post: 1, name: 'a yellow letter box' } }); }
  while (out.length < 2) { const h = home(70 + out.length * 3), c = CARRY[2 + out.length % 2]; out.push({ kind: 'letter', who: who(h, 71 + out.length), h, n: LETTER.n, shop: null, fr: c.fr, en: c.en, pay: 0, gift: GIFTS[Math.floor(r(72 + out.length) * GIFTS.length)], to: { post: 1, name: 'a yellow letter box' } }); }   // a holiday: the shops are shut, the letter box is not
  return out.map((e, i) => ({ id: day + ':' + i, day, look: Math.floor(r(60 + i) * 997), addr: e.h ? `${e.h.num}, ${e.h.way}` : e.kind === 'slate' ? 'your flat' : 'the mairie', ...e }));
}
export const TEMPLATES = { DOOR, SLATE, BOARD, GIFTS };
// is a thing at (x, y, z), in room `room` (an interior's id or null), where this errand wants it?
export function atTarget(e, x, y, z, room) {
  const t = e.to; if (t.room) return room === t.room; if (t.post) return false;
  if (t.near) return Math.hypot(x - t.near[0], z - t.near[1]) < t.r;
  const dx = x - t.step[0], dz = z - t.step[1], out = dx * t.n[0] + dz * t.n[1], al = Math.abs(dx * -t.n[1] + dz * t.n[0]); return out > -0.4 && out < 1.5 && al < 1.25 && Math.abs(y - t.y) < 0.9;
}
export const wants = (e, it) => (e.kind === 'book' || e.kind === 'letter' ? it.er === e.id : !it.er && (it.n === e.n || !!e.any?.includes(it.n)));

// ---------------------------------------------------------------- the twelve old postcards (about 1910): p = where the card lies
// [x, y, z], yaw, lean (radians it stands up from flat), hint, caption
export const CARDS = [];
// ---------------------------------------------------------------- the herbarium: a leaf a kind, taken where it grows
export const LEAVES = [
  ['platane', 'Platane', 'Platanus × hispanica', 'plane tree', 'The quays are lined with them; they lose their bark like old paint.'],
  ['tilleul', 'Tilleul', 'Tilia cordata', 'lime tree', 'Pollarded every winter, two rows of them up the avenue.'],
  ['marronnier', 'Marronnier', 'Aesculus hippocastanum', 'horse chestnut', 'It shades the dead behind the church and drops conkers on them.'],
  ['chene', 'Chêne', 'Quercus robur', 'oak', 'Two on the grassy bank below the Belvedere. The woodpecker’s.'],
  ['sapin', 'Sapin', 'Abies alba', 'silver fir', 'A strip of them along the Belvedere’s north wall.'],
  ['buis', 'Buis', 'Buxus sempervirens', 'box', 'Clipped into low hedges round the terrace beds.'],
  ['lierre', 'Lierre', 'Hedera helix', 'ivy', 'It hangs from the quay wall over the wharves.'],
  ['roseau', 'Roseau', 'Phragmites australis', 'common reed', 'Where the canal silts up, at the west end of the wharves.'],
  ['peuplier', 'Peuplier d’Italie', 'Populus nigra', 'Lombardy poplar', 'Outside the walls, in rows beside the canal.'],
  ['vigne', 'Vigne, riesling', 'Vitis vinifera', 'grape vine', 'Outside the walls, on the slope along the wine road.'],
];
// ---------------------------------------------------------------- places worth the walk: [id, name, x, z, r, y (feet) or null, room]
export const PLACES = [];
export const STAMPS = [];
// ---------------------------------------------------------------- old things for your flat (the antiques shop), each once so many errands are done
export const PIECES = [
  { n: 'BAROMETRE', t: 'Barometer', p: 38, need: 1 }, { n: 'GLOBE TERRESTRE', t: 'Globe on a stand', p: 64, need: 3 }, { n: 'GRAMOPHONE', t: 'Gramophone', p: 85, need: 5 },
  { n: 'PENICHE EN BOIS', t: 'Model barge', p: 48, need: 8 }, { n: 'HORLOGE COMTOISE', t: 'Longcase clock', p: 140, need: 12 },
];
// ---------------------------------------------------------------- writing home: who to, what about; the answer comes with the next post
export const PEOPLE = [
  { id: 'mamie', name: 'Mamie Odette', town: '68000 Colmar', fr: 'Mamie Odette', hi: ['Mon petit,', 'My dear,'], bye: ['Couvre-toi bien. Mamie', 'Wrap up warm. Mamie'],
    news: [['Le voisin a enfin taillé sa haie, on revoit la collégiale.', 'The neighbour has cut his hedge at last, one can see the church again.'], ['J’ai refait des bredele, il en reste une boîte à ton nom.', 'I have baked bredele again, there is a tin with your name on it.'], ['Je glisse un billet, ne dis rien à ta mère.', 'I am slipping in a banknote, not a word to your mother.']] },
  { id: 'paul', name: 'Paul', town: '69005 Lyon', fr: 'Paul', hi: ['Salut !', 'Hello!'], bye: ['À bientôt, Paul', 'See you soon, Paul'],
    news: [['Ici, travaux partout. Garde-moi une chambre au calme.', 'Roadworks everywhere here. Keep me a quiet room.'], ['J’ai montré ta carte au bureau, trois personnes veulent venir.', 'I showed your card at the office, three people want to come.'], ['Mon train est réservé, il ne me manque que les vacances.', 'My train is booked, all I lack is the holiday.']] },
  { id: 'lise', name: 'Tante Lise', town: '67000 Strasbourg', fr: 'Tante Lise', hi: ['Mon cher filleul,', 'My dear godchild,'], bye: ['Je t’embrasse, Lise', 'With love, Lise'],
    news: [['La chorale reprend jeudi, il manque toujours des basses.', 'The choir starts again on Thursday, we are still short of basses.'], ['J’ai retrouvé une photo de toi sur ce même quai, à cinq ans.', 'I found a photograph of you on that very quay, aged five.'], ['Le chat a mangé le timbre de ta dernière lettre.', 'The cat ate the stamp off your last letter.']] },
  { id: 'clara', name: 'Clara', town: '44000 Nantes', fr: 'Clara', hi: ['Coucou,', 'Hi there,'], bye: ['Bises de l’océan, Clara', 'Love from the ocean, Clara'],
    news: [['Il pleut à l’horizontale, tout va bien.', 'It is raining sideways, all is well.'], ['J’ai repeint la cuisine en bleu canal, à cause de toi.', 'I have painted the kitchen canal blue, because of you.'], ['Je t’envoie une algue séchée pour ton herbier. Elle sent.', 'I enclose a dried seaweed for your herbarium. It smells.']] },
];
export const TOPICS = [
  { id: 'canal', fr: 'Les bateaux passent sous ma fenêtre, et l’écluse fait le bruit de la mer.', en: 'Boats pass under my window, and the lock sounds like the sea.', re: ['Dors-tu la fenêtre ouverte ? Moi, j’écouterais l’écluse toute la nuit.', 'Do you sleep with the window open? I would listen to the lock all night.'] },
  { id: 'table', fr: 'J’ai pris deux kilos et je sais maintenant prononcer kougelhopf.', en: 'I have put on two kilos and can now pronounce kougelhopf.', re: ['Deux kilos, ce n’est rien. Goûte aussi le munster, mais loin des rideaux.', 'Two kilos is nothing. Try the munster too, but away from the curtains.'] },
  { id: 'brume', fr: 'Il y a des matins où l’on entend les cloches sans voir l’église.', en: 'Some mornings one hears the bells and cannot see the church.', re: ['J’aime cette brume. Tu me la décris si bien que mes lunettes sont mouillées.', 'I love that mist. You describe it so well that my glasses are wet.'] },
  { id: 'clocher', fr: 'Deux cent trois marches jusqu’à la galerie du clocher. J’ai compté.', en: 'Two hundred and three steps to the tower gallery. I counted.', re: ['Deux cent trois ! Et tu les as redescendues sans te plaindre ? J’ai des doutes.', 'Two hundred and three! And down again without a word? I have my doubts.'] },
  { id: 'chateau', fr: 'Du château, toute la ville tient dans la main.', en: 'From the castle the whole town fits in one hand.', re: ['Garde-la bien dans ta main, alors. On ne sait jamais, le vent là-haut.', 'Hold it tight, then. One never knows, with the wind up there.'] },
  { id: 'services', fr: 'Je rends de petits services. On me paie en confiture.', en: 'I run small errands. They pay me in jam.', re: ['Payer en confiture, voilà une économie qui marche. Ne change rien.', 'Paid in jam: now there is an economy that works. Change nothing.'] },
];
// the next round of the postman after a card is posted: half past ten, never on a Sunday or a holiday
export function replyDay(day) { let d = day + 1; while (dateOf(d).wd === 0 || holiday(d)) d++; return d; }
export const MAILMIN = 630;
export function replyOf(w) { const p = PEOPLE.find(q => q.id === w.to), t = TOPICS.find(q => q.id === w.l), n = p.news[Math.floor(H(w.d, 7) * p.news.length)]; return { who: p.name, fr: [p.hi[0], t.re[0], n[0], p.bye[0]], en: [p.hi[1], t.re[1], n[1], p.bye[1]], note: p.id === 'mamie' && n === p.news[2] ? 10 : 0 }; }
CARDS.push(
  { cap: 'La galerie du clocher', hint: 'Where the bells are under your feet and the whole town below.', en: 'The church of Saint-Val from the square, the summer they finished the spire repairs.', p: [36.85, 40.006, -91.6], yaw: 0.5, view: 1 },
  { cap: 'Le Pont-Neuf', hint: 'Under an arch, dry in any rain, where the towpath used to run.', en: 'The Pont-Neuf seen from the wharf. The arches are for the towpath horses.', p: [1.3, -3.194, -8.05], yaw: 0.2 },
  { cap: 'La cave à vins', hint: 'Down on the south wharf, among the bottles.', en: 'The wine cellar under the Quai Sud, four hundred casks before the war.', p: [30.52, -2.24, 12.4], yaw: 0.4 },
  { cap: 'Rue du Moulin', hint: 'Upstairs at the Kieffers’, with somebody’s letters.', en: 'Rue du Moulin and the Kieffer house, whose timbers were red that year.', p: [-82.42, 4.354, 37.62], yaw: 2.7 },
  { cap: 'Le chemin de ronde', hint: 'On the ramparts, in the corner that sees the sun last.', en: 'The wall-walk toward the north-west tower. The lantern is still the same one.', p: [-118.2, 6.02, -119.6], yaw: 1.1 },
  { cap: 'Le lavoir', hint: 'Where the sheets were beaten, by the water.', en: 'The wash house on a Monday. The washerwomen asked not to be in the picture.', p: [-36.2, -3.194, 5.2], yaw: -0.3 },
  { cap: 'L’écluse', hint: 'On the desk of the man who works the gates.', en: 'Lock number 12, two metres twenty of fall, and its oak gates.', p: [103.3, 1.066, -26.6], yaw: 0.2 },
  { cap: 'Haut-Val, la rue des Vignerons', hint: 'By a fountain, among the vines, a long walk uphill.', en: 'Haut-Val, the winegrowers’ street, on the day before the harvest.', p: [-560.5, 49.146, -411.95], yaw: 0.9 },
  { cap: 'Le château', hint: 'Where the lords of Haut-Val counted the smoke of the chimneys.', en: 'The castle of Haut-Val, a ruin since 1633 and very proud of it.', p: [51.3, 203.408, -636.6], yaw: 0.6 },
  { cap: 'Le belvédère', hint: 'By a brass plate that knows the name of every hill.', en: 'The Belvedere terrace, its box hedges newly planted.', p: [-10.72, 10.133, -110.36], yaw: 0, tip: 0.2 },
  { cap: 'L’école', hint: 'Where one is asked to stand up straight and recite.', en: 'The village school. The stove was lit by whoever came last.', p: [-39.5, 1.243, 67.92], yaw: 1.2 },
  { cap: 'Le calvaire', hint: 'Outside the walls, where the lane to the castle leaves the wine road.', en: 'The wayside cross on the wine road, where the harvesters ate at noon.', p: [111.35, 0.766, -282.82], yaw: 0.1 },
);
PLACES.push(
  ['eglise', 'La nef de Saint-Val', { room: 'eglise' }], ['clocher', 'La galerie du clocher', { at: [38, -89], r: 9, y: 40 }], ['belvedere', 'Le Belvédère', { at: [0, -113], r: 9, y: 9 }], ['pont', 'Sous le Pont-Neuf', { at: [0, -6.5], r: 4, y: -3.1 }], ['lavoir', 'Le lavoir', { at: [-38, 6], r: 5, y: -3.1 }],
  ['ecluse', 'La passerelle de l’écluse', { at: [97, 0], r: 6, y: 0 }], ['eclusier', 'La maison de l’éclusier', { room: 'eclusier' }], ['cave', 'La cave à vins', { room: 'cave' }], ['marche', 'Place du Marché', { at: [70, -54], r: 14, y: 0 }], ['fontaine', 'La cour de la Fontaine', { at: [-37, -45], r: 8, y: 0 }], ['puits', 'La cour du Puits', { at: [-97, -58], r: 7, y: 0 }], ['kiosque', 'Le kiosque à musique', { at: [-8, -74], r: 3, y: 1 }],
  ['musee', 'Le musée de la Villa Jaune', { room: 'musee' }], ['biblio', 'La bibliothèque', { room: 'bibliotheque' }], ['mairie', 'La salle du conseil', { room: 'mairie' }], ['ecole', 'L’école primaire', { room: 'ecole' }], ['tour', 'La tour du nord-ouest', { at: [-118.2, -119], r: 6, y: 6.1 }], ['herse', 'La chambre de la herse', { at: [-117, 0], r: 4, y: 6.1 }],
  ['calvaire', 'Le calvaire du chemin des vins', { at: [111.2, -283], r: 7, y: null }], ['chateau', 'Le château du Haut-Val', { at: [60, -630], r: 40, y: 174 }], ['donjon', 'Le sommet du donjon', { at: [54.5, -632], r: 9, y: 203.4 }], ['hautval', 'La fontaine de Haut-Val', { at: [-560.5, -409.5], r: 12, y: 49 }],
);
STAMPS.push(
  { id: 'premier', top: 'POUR SERVICE RENDU', mid: 'PREMIER|COUP DE MAIN', col: '#8a2f28', how: 'one favour done' }, { id: 'dix', top: 'COMMUNE DE CENDREVOIR', mid: 'DIX|SERVICES', col: '#2a4a7a', how: 'ten favours done' },
  { id: 'cartes', top: 'VUES DE CENDREVOIR', mid: 'ALBUM|COMPLET', col: '#6a4a24', how: 'all twelve old cards' }, { id: 'herbier', top: 'HERBORISTERIE RITTER', mid: 'HERBIER|COMPLET', col: '#3f6a3a', how: 'ten pressed leaves' },
  { id: 'courrier', top: 'LA POSTE CENDREVOIR', mid: 'PREMIÈRE|RÉPONSE', col: '#2f3f8a', how: 'an answer by post' }, { id: 'flaneur', top: 'OFFICE DE TOURISME', mid: 'FLÂNEUR', col: '#8a5a2a', how: 'twelve places' },
  { id: 'arpenteur', top: 'OFFICE DE TOURISME', mid: 'ARPENTEUR|DU VAL', col: '#7a2f5a', how: 'every place in the list' }, { id: 'chezmoi', top: 'ANTIQUITÉS BAUER', mid: 'CHEZ MOI', col: '#5a4a3a', how: 'the flat furnished' },
);
