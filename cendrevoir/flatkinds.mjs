// Cendrevoir: what only the entrance halls and the smaller flats have (interior.mjs kinds: (K, it, T, w2, z0, z1)): the row of
// letter boxes, an umbrella stand; the hotel's shower cabin and the hall stands are borrowed as they are.
import { HKINDS } from './hotelplan.mjs';
import { UPEXTRA } from './upextra.mjs';
const P = 'i_plain', ALL = 'tbzZxX';
export const FLATKINDS = {
  sdb: HKINDS.sdb, mat: HKINDS.mat, hallstand: HKINDS.hallstand, screen: UPEXTRA.screen,
  // ---- letter boxes for the house: two rows of steel or oak doors, a slot with a flap, a name card, a lock; mail sticks out of one or two
  letterboxes(K, it, T, w2, z0, z1) {
    const n = it.n, cols = Math.ceil(n / 2), cw = (2 * w2 - 0.06) / cols, y0 = 1.06, hh = 0.25, c = K.C(it.col), top = y0 + 2 * hh + 0.03;
    K.box(T, P, -w2, w2, y0 - 0.03, top, z0 + 0.02, z1, K.mulc(c, 0.7), ALL); K.box(T, P, -w2 - 0.015, w2 + 0.015, top, top + 0.018, z0, z1, K.mulc(c, 0.9), ALL);
    for (let i = 0; i < 2 * cols; i++) { const x = -w2 + 0.03 + (i % cols + 0.5) * cw, y = y0 + (i < cols ? hh : 0), a = cw / 2 - 0.007, q = K.mulc(c, 0.94 + K.rnd() * 0.14), f = z0 + 0.008;
      K.box(T, P, x - a, x + a, y + 0.006, y + hh - 0.006, f, z0 + 0.021, q, 'tbzxX'); K.box(T, P, x - a + 0.018, x + a - 0.018, y + hh - 0.062, y + hh - 0.036, f - 0.003, f, K.mulc(q, 0.35), 'z'); K.box(T, P, x - a + 0.012, x + a - 0.012, y + hh - 0.038, y + hh - 0.03, f - 0.011, f, K.mulc(q, 1.25), 'tbzxX');
      if (i < n) { K.box(T, P, x - 0.045, x + 0.045, y + 0.1, y + 0.128, f - 0.003, f, K.BRASS, 'tbzxX'); K.box(T, P, x - 0.039, x + 0.039, y + 0.105, y + 0.123, f - 0.0036, f - 0.003, K.C('#efe8d6'), 'z'); K.box(T, P, x - 0.026, x + 0.02, y + 0.112, y + 0.1145, f - 0.004, f - 0.0036, K.C('#3a3632'), 'z'); }
      K.cyl(T, P, x + a - 0.022, f - 0.002, 0.007, 0.007, y + 0.045, y + 0.059, 6, K.BRASS, 't');
      if (i < n && K.rnd() < 0.34) K.box(T, P, x - 0.05, x + 0.045, y + hh - 0.054, y + hh - 0.046, f - 0.045, f, K.C(K.rnd() < 0.5 ? '#ece6d8' : '#b8c4cc'), ALL); }
    K.colT(T, -w2, w2, y0 - 0.03, top, z0, z1, 'letter boxes');
  },
  // ---- an umbrella stand: a tall pot with three or four umbrellas and a stick
  umbrellas(K, it, T, w2, z0, z1) {
    const c = K.C(it.col), r = Math.min(w2, (z1 - z0) / 2) - 0.01; K.cyl(T, P, 0, 0, r * 0.86, r, 0, 0.52, 10, c, ''); K.cyl(T, P, 0, 0, r + 0.008, r + 0.008, 0.5, 0.53, 10, K.mulc(c, 1.2), ''); K.cyl(T, P, 0, 0, r * 0.85, r * 0.85, 0.06, 0.07, 10, K.mulc(c, 0.4), 't');
    const Q = ['#1e2226', '#5a2a2a', '#2a3a4a', '#3e4a3a', '#6a5a3a'], n = 3 + Math.floor(K.rnd() * 2);
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + K.rnd(), x = Math.cos(a) * r * 0.55, z = Math.sin(a) * r * 0.55, q = K.C(Q[Math.floor(K.rnd() * Q.length)]), h = 0.74 + K.rnd() * 0.08; K.bar(T, [x * 0.4, 0.07, z * 0.4], [x, h, z], 0.02, q); K.bar(T, [x, h, z], [x * 1.12, h + 0.12, z * 1.12], 0.009, K.mulc(K.OAK, 0.8)); }
    K.colT(T, -r, r, 0, 0.55, -r, r, 'umbrella stand');
  },
};
