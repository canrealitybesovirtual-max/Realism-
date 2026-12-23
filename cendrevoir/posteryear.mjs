// Cendrevoir: what is pasted up through the year, on the walls (clutter.mjs) and on the Morris column (furniture.mjs):
// each month's concerts, fairs and feasts of a small Alsatian town. October keeps the posters the town was drawn with.
// [title, line, date, paper, ink]; the lost cat, the film club and the market notice stay up all year.
import { dateOf } from './season.mjs';
import { vinDays, schieweDay, frDate, FEAST } from './feastplan.mjs';
const C = { blue: ['#2c3e6a', '#f2e8d0'], wine: ['#7a1f2a', '#f4d98a'], black: ['#1d1d1d', '#e8c04a'], orange: ['#c25a1f', '#fff4e0'], green: ['#2f5a3c', '#f2ecd2'], pale: ['#efe8d6', '#3a2c22'], plum: ['#5c2a52', '#f2e6d0'], sky: ['#3f7a9a', '#f6f2e4'], ochre: ['#d8a838', '#2a2018'] };
const YEAR = {
  // (@: worked out for the year, feastplan.mjs)
  1: [['VŒUX', 'du maire', '10 janvier', 'blue'], ['GALETTE', 'des aînés', '11 janvier', 'ochre'], ['LOTO', 'du foot', 'samedi 20h', 'green'], ['THÉÂTRE', 'alsacien', "S'Theater", 'wine']],
  2: [['CARNAVAL', 'cavalcade', '@carnaval', 'orange'], ['SCHIEWE', 'schlawe', '@schiewe', 'black'], ['THÉÂTRE', 'alsacien', "S'Theater", 'wine'], ['DON', 'du sang', '18 février', 'pale']],
  3: [['OSTERPUTZ', 'grand nettoyage', '28 mars', 'green'], ['CONCERT', 'Harmonie', '21 mars 20h', 'blue'], ['BOURSE', 'aux vélos', 'samedi 9h', 'sky'], ['PÊCHE', 'ouverture', '14 mars', 'pale']],
  4: [['PÂQUES', 'marché', 'chasse aux œufs', 'ochre'], ['CIGOGNES', 'comptage', 'LPO · 18 avril', 'sky'], ['FLEURS', 'foire', '25-26 avril', 'orange'], ['CONCERT', 'Orgue', 'Saint-Val 17h', 'blue']],
  5: [['ASPERGES', 'fête', 'Haut-Val · mai', 'green'], ['PÉTANQUE', 'concours', '16 mai', 'sky'], ['BROCANTE', 'les quais', 'dimanche 6h', 'ochre'], ['FÊTE', 'des voisins', '29 mai', 'orange']],
  6: [['MUSIQUE', 'la fête', '21 juin', 'plum'], ['KERMESSE', "de l'école", '27 juin', 'orange'], ['SAINT-JEAN', 'feux', '24 juin 22h', 'black'], ['JOUTES', 'nautiques', '28 juin', 'sky']],
  7: [['14 JUILLET', 'bal des pompiers', '13 juillet 21h', 'blue'], ['ARTIFICE', 'sur le canal', '14 juillet 22h45', 'black'], ['CINÉMA', 'plein air', 'vendredi 22h', 'plum'], ['JOUTES', 'nautiques', 'dimanche 15h', 'sky']],
  8: [['FOIRE', 'aux vins', 'Colmar · août', 'wine'], ['MESSTI', 'manèges', '15-16 août', 'orange'], ['CINÉMA', 'plein air', 'vendredi 21h30', 'plum'], ['CONCERT', 'au kiosque', 'dimanche 17h', 'blue']],
  9: [['PATRIMOINE', 'journées', '19-20 sept.', 'green'], ['RENTRÉE', 'associations', 'samedi 10h', 'sky'], ['VENDANGES', 'fête', 'Haut-Val · sept.', 'wine'], ['CONCERT', 'Orgue', 'Saint-Val 17h', 'blue']],
  10: [['CONCERT', 'Orgue', 'Saint-Val · oct.', 'blue'], ['POTIRONS', 'fête', '24-25 oct.', 'orange'], ['VIN NOUVEAU', 'et noix', '@vin', 'wine'], ['BOURSE', 'aux skis', '31 oct.', 'sky']],
  11: [['11 NOVEMBRE', 'monument', '11 h', 'blue'], ['BOUDIN', 'soirée', 'samedi 19h', 'wine'], ['LANTERNES', 'Saint-Martin', '11 nov. 17h30', 'black'], ['COLLECTE', 'banque alim.', '27-28 nov.', 'pale']],
  12: [['NOËL', 'marché', "jusqu'au 24", 'wine'], ['ST NICOLAS', 'cortège', '6 déc. 17h', 'green'], ['CONCERT', "de l'Avent", 'Saint-Val 17h', 'blue'], ['BREDELE', 'concours', 'samedi 14h', 'ochre']],
};
// the dates that move from year to year
const when = (k, y) => k === '@vin' ? `${dateOf(vinDays(y)[0]).d}-${dateOf(vinDays(y)[1]).d} octobre` : k === '@carnaval' ? frDate(FEAST.carnaval(y)[1] - 2) + ' 14h' : k === '@schiewe' ? frDate(schieweDay(y)) + ' 19h' : k;
export const POSTMONTHS = Object.keys(YEAR).length;
export function wallPosters(base, S) {                             // six designs, the drawn ones until the feasts of October 2026 are over
  if (S.day <= 17) return base; const L = YEAR[S.date.m].map(([a, b, c, k]) => [a, b, when(c, S.date.y), ...C[k]]);
  return [L[0], L[1], base[2], base[3], L[2], L[3]];
}
export function morrisPosters(base, S) {
  if (S.day <= 3) return base; const L = YEAR[S.date.m].map(([a, b, c, k]) => [...C[k], a, b.toUpperCase(), when(c, S.date.y).toUpperCase()]);
  return [L[0], L[1], [...base[2].slice(0, 3), ['JOUR DE FÊTE', 'LE CORNIAUD', 'PLAYTIME', "L'ATALANTE", 'LES VACANCES', 'MON ONCLE'][S.date.m % 6], 'VEN 21H'], L[2], base[4], L[3]];
}
