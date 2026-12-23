// Cendrevoir: petanque, the arithmetic of it (petanque.mjs plays it; test.mjs checks it).
// L: the boules lying in play, { team 0 | 1, d: metres from the jack }. count: who holds the point, how many, the best distance
export function count(L) { if (!L.length) return { team: 0, points: 0, d: 0 }; const s = [...L].sort((a, b) => a.d - b.d), team = s[0].team, o = s.find(q => q.team !== team)?.d ?? Infinity; if (o === s[0].d) return { team, points: 0, d: s[0].d }; return { team, points: s.filter(q => q.team === team && q.d < o).length, d: s[0].d }; }
// the side that does not hold the point plays, while it has boules left; an equal point: the other than played last
export function whoPlays(L, left, last) { const c = count(L), other = c.team ? 0 : 1; let t = !L.length ? last : L.every(q => q.team === L[0].team) || c.points ? other : last ? 0 : 1; if (!left[t]) t = t ? 0 : 1; return t; }
// tally marks in chalk: strokes in fives, the fifth across
export function MARKS(n) { const L = []; for (let i = 0; i < n; i++) { const g = Math.floor(i / 5), k = i % 5, x = g * 26; L.push(k < 4 ? [x + k * 4.5, -10, x + k * 4.5 + 0.8, 1] : [x - 3, 0, x + 17, -9]); } return L; }
