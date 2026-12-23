// Cendrevoir: what the year does to the shops (pure). Opening days by the calendar: Sundays as posted, public holidays as
// a Sunday (most shut, the cafes and the bakery's morning open), 1 January, 1 May and Christmas Day all shut; the market
// on Fridays and Saturday mornings; the hire boats laid up from All Saints to the end of March. And what is on sale:
// the stalls and some shops change their lists with the harvest and the feasts (2026 prices). In early October every
// list is plan.mjs's own.
import { dateOf, holiday, deadDay, dayOf, easter, marketUp } from './season.mjs';
import { adventOn } from './advent.mjs';
import { stallOpen, on as feastOn } from './feastplan.mjs';
const pick = (sd, t) => { let v = t[t.length - 1][1]; for (const [from, x] of t) if (sd >= from) v = x; return v; };   // the last entry carries over the new year
// ---------------------------------------------------------------- open when
export function hoursOn(id, sh, day) {                    // [[from, to], ...] for that day
  const { wd, m } = dateOf(day);
  if (sh.feast) return stallOpen(sh, day) ? sh.hours : [];
  if (sh.stall) return marketUp(day, 600) ? (wd === 6 ? sh.sat : sh.hours) : [];
  if (sh.always) return sh.hours;                          // the hotel's desk
  if (deadDay(day)) return [];
  if (id === 'barques' && (m > 10 || m < 4)) return [];
  if (wd === 0 || holiday(day)) return sh.sun ?? [];
  return wd === 6 ? sh.sat ?? sh.hours : sh.hours;
}
export const whyShut = (id, sh, day) => { const f = holiday(day), { m } = dateOf(day); return id === 'barques' && (m > 10 || m < 4) ? 'laid up for the winter' : f && !hoursOn(id, sh, day).length ? f : ''; };
// ---------------------------------------------------------------- the market
const VEG = [
  [1, [['Pommes de terre (1 kg)', '1,80'], ['Poireaux (la botte)', '2,60'], ['Carottes (1 kg)', '2,10'], ['Chou rouge (pièce)', '2,70'], ['Mâche (150 g)', '2,90']]],
  [90, [['Radis (la botte)', '1,80'], ['Laitue', '1,40'], ['Épinards (500 g)', '3,20'], ['Pommes de terre (1 kg)', '1,90'], ['Oignons nouveaux (la botte)', '2,20']]],
  [158, [['Tomates (1 kg)', '3,50'], ['Courgettes (1 kg)', '2,40'], ['Haricots verts (500 g)', '3,90'], ['Laitue', '1,20'], ['Pommes de terre nouvelles (1 kg)', '2,60']]], [262, null],
  [335, [['Pommes de terre (1 kg)', '1,80'], ['Poireaux (la botte)', '2,60'], ['Carottes (1 kg)', '2,10'], ['Chou rouge (pièce)', '2,70'], ['Mâche (150 g)', '2,90']]]];
const FRUIT = [
  [1, [['Pommes (1 kg)', '2,90'], ['Poires (1 kg)', '3,60'], ['Oranges (1 kg)', '2,80'], ['Clémentines (1 kg)', '3,50']]],
  [115, [['Fraises (500 g)', '4,90'], ['Rhubarbe (1 kg)', '3,90'], ['Pommes (1 kg)', '3,20']]],
  [160, [['Cerises (500 g)', '4,50'], ['Fraises (500 g)', '3,90'], ['Abricots (1 kg)', '4,80'], ['Framboises (125 g)', '3,20']]],
  [215, [['Mirabelles (1 kg)', '4,50'], ['Pêches (1 kg)', '3,90'], ['Myrtilles des Vosges (250 g)', '5,50'], ['Quetsches (1 kg)', '3,80']]], [255, null],
  [325, [['Pommes (1 kg)', '2,90'], ['Poires (1 kg)', '3,60'], ['Oranges (1 kg)', '2,80'], ['Clémentines (1 kg)', '3,50']]]];
const ROOTS = [['Panais (1 kg)', '3,20'], ['Topinambours (1 kg)', '3,60'], ['Betterave cuite', '1,80'], ['Navets (1 kg)', '2,40']];
const GOURD = [[1, ['Légumes racines', ROOTS]], [102, ["Asperges d'Alsace", [['Asperges blanches (1 kg)', '12,00'], ['Asperges vertes (500 g)', '6,50'], ['Mayonnaise maison', '3,80']]]],
  [172, ['Melons, tomates', [['Melon (pièce)', '2,80'], ['Tomates anciennes (1 kg)', '4,90'], ['Concombre', '1,20'], ['Basilic (pot)', '2,90']]]], [246, null], [335, ['Légumes racines', ROOTS]]];
const FLOWER = [[1, [['Hellébore (pot)', '9,50'], ['Bruyère (pot)', '3,90'], ['Bouquet sec', '14,00']]], [45, [['Primevère (pot)', '1,80'], ['Pensées (barquette)', '4,50'], ['Jonquilles (la botte)', '3,00'], ['Tulipes (la botte)', '6,00']]],
  [125, [['Géranium (pot)', '3,50'], ['Pivoines (la botte)', '9,00'], ['Plants de tomate', '2,20'], ['Bouquet de saison', '12,00']]], [185, [['Tournesols (la botte)', '6,50'], ['Glaïeuls (la botte)', '7,00'], ['Dahlias (la botte)', '6,00'], ['Bouquet de saison', '12,00']]], [262, null],
  [331, [["Couronne de l'Avent", '24,00'], ['Hellébore (pot)', '9,50'], ['Branche de houx', '4,00'], ['Bruyère (pot)', '3,90']]], [359, [['Hellébore (pot)', '9,50'], ['Bruyère (pot)', '3,90'], ['Bouquet sec', '14,00']]]];
const SHROOM = [[1, [['Champignons de Paris (500 g)', '3,20'], ['Pleurotes (250 g)', '4,20'], ['Cèpes séchés (50 g)', '8,90']]], [100, [['Morilles (100 g)', '9,90'], ['Champignons de Paris (500 g)', '3,20'], ['Pleurotes (250 g)', '4,20']]],
  [165, [['Girolles (250 g)', '7,90'], ['Champignons de Paris (500 g)', '3,20'], ['Cèpes séchés (50 g)', '8,90']]], [248, null], [330, [['Champignons de Paris (500 g)', '3,20'], ['Pleurotes (250 g)', '4,20'], ['Cèpes séchés (50 g)', '8,90']]]];
const MK = { veg: VEG, fruit: FRUIT, flowers: FLOWER, mushroom: SHROOM };
export function stallList(kind, base, day) { const { sd } = dateOf(day); if (kind === 'pumpkin') return pick(sd, GOURD)?.[1] ?? base; if (kind === 'bread') return feastBread(base, day); if (kind === 'honey' && adventOn(day) && dateOf(day).m >= 11) return [...(MK.honey ? pick(sd, MK.honey) ?? base : base), ['Vin chaud', '3,50']]; return MK[kind] ? pick(sd, MK[kind]) ?? base : base; }
export function stallName(kind, base, day) { return kind === 'pumpkin' ? pick(dateOf(day).sd, GOURD)?.[0] ?? base : base; }
function feastBread(base, day) { const { m, d, y } = dateOf(day), E = dayOf(y, ...easter(y)); return m === 12 ? [...base, d <= 7 ? ['Mannele (Saint-Nicolas)', '1,90'] : ['Berawecka', '8,50']] : day >= E - 14 && day <= E + 1 ? [...base, ['Lammele (agneau de Pâques)', '9,00']] : base; }
// ---------------------------------------------------------------- the shops: a line of the season under the usual list, or a list of its own
export function shopList(id, base, day) {
  const { m, d, sd, y } = dateOf(day), E = dayOf(y, ...easter(y)), add = (...r) => [...base, ...r];
  const easterK = day >= E - 28 && day <= E + 1;
  switch (id) {
    case 'boulangerie': case 'patisserie': return m === 1 ? add(['GALETTE DES ROIS', '14,50']) : easterK ? add(['LAMMELE', '9,50']) : m === 12 && d <= 8 ? add(['MANNELE', '1,90']) : m === 12 && id === 'boulangerie' ? add(['BREDELE 200G', '7,50']) : sd > 230 && sd < 262 ? add(['TARTE QUETSCHES', '3,60']) : m === 2 ? add(['BEIGNET CARNAVAL', '1,80']) : base;
    case 'chocolatier': return easterK ? add(['LIEVRE EN CHOCOLAT', '16,00'], ['OEUFS PRALINE', '9,50']) : m === 12 ? add(['SAINT NICOLAS', '12,00']) : base;
    case 'cafe': return m >= 11 || m <= 2 ? add(['VIN CHAUD', '4,00']) : base;
    case 'winstub': return sd >= 105 && sd <= 172 ? add(['ASPERGES 3 SAUCES', '22,00']) : m >= 11 || m <= 3 ? add(['CHOUCROUTE', '18,50']) : base;
    case 'grandval': return sd >= 105 && sd <= 172 ? add(['ASPERGES, JAMBON', '26,00']) : m === 11 || m === 12 ? add(['CHEVREUIL', '34,00']) : base;
    case 'orangerie': case 'salon': return base;
    case 'primeur': return pick(sd, [[1, [['POMMES 1KG', '2,90'], ['POIRES 1KG', '3,60'], ['CLEMENTINES 1KG', '3,50'], ['ORANGES 1KG', '2,80'], ['POIREAUX', '2,60'], ['MACHE', '2,90']]], [100, [['ASPERGES 1KG', '12,00'], ['FRAISES 500G', '4,90'], ['RADIS', '1,80'], ['RHUBARBE 1KG', '3,90'], ['LAITUE', '1,40'], ['EPINARDS', '3,20']]],
      [165, [['TOMATES 1KG', '3,50'], ['CERISES 500G', '4,50'], ['MELON', '2,80'], ['PECHES 1KG', '3,90'], ['COURGETTES 1KG', '2,40'], ['MIRABELLES 1KG', '4,50']]], [255, base], [332, [['POMMES 1KG', '2,90'], ['POIRES 1KG', '3,60'], ['CLEMENTINES 1KG', '3,50'], ['ORANGES 1KG', '2,80'], ['POIREAUX', '2,60'], ['MACHE', '2,90']]]]);
    case 'graineterie': return pick(sd, [[1, [['GRAINES', '2,20'], ['POMMES DE TERRE PLANT', '6,90'], ['GRAINES OISEAUX', '5,50'], ['BOULE DE GRAISSE', '1,20'], ['GANTS DE JARDIN', '9,00'], ['FICELLE', '2,80']]], [75, [['GRAINES', '2,20'], ['PLANTS TOMATE', '2,20'], ['TERREAU 20L', '7,90'], ['PENSEES', '1,50'], ['GANTS DE JARDIN', '9,00'], ['FICELLE', '2,80']]],
      [160, [['GRAINES', '2,20'], ['GERANIUM', '3,50'], ['TERREAU 20L', '7,90'], ['ARROSOIR', '14,00'], ['GANTS DE JARDIN', '9,00'], ['FICELLE', '2,80']]], [245, base], [326, [['GRAINES OISEAUX', '5,50'], ['BOULE DE GRAISSE', '1,20'], ['BULBES TULIPES', '4,50'], ['SAPIN EN POT', '24,00'], ['GANTS DE JARDIN', '9,00'], ['FICELLE', '2,80']]], [361, [['GRAINES OISEAUX', '5,50'], ['BOULE DE GRAISSE', '1,20'], ['GRAINES', '2,20'], ['GANTS DE JARDIN', '9,00'], ['FICELLE', '2,80']]]]);
    case 'fleuriste': return m === 10 && d >= 18 || m === 11 && d <= 11 ? add(['CHRYSANTHEME', '9,50']) : m === 12 ? add(['COURONNE AVENT', '28,00']) : m === 5 && d === 1 ? add(['MUGUET', '2,50']) : m === 2 || m === 3 ? add(['MIMOSA', '8,00']) : base;
    case 'tabac': return m > 10 || m < 4 ? add(['PECHE 1 JOUR', '12,00']) : base;                                    // the day's fishing permit while the boat hire is laid up
    case 'mode': return m >= 5 && m <= 8 ? [['CHAPEAU PAILLE', '24,00'], ['CHEMISE LIN', '65,00'], ['ROBE ETE', '79,00'], ['FOULARD', '29,00'], ['ESPADRILLES', '35,00']] : base;
    case 'jouets': return m >= 5 && m <= 8 ? add(['SEAU ET PELLE', '6,00']) : base;
    case 'quincaillerie': return m === 12 ? add(['GUIRLANDE', '9,90']) : base;
  }
  return base;
}
