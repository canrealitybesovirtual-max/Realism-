// Cendrevoir: settings and the pause menu. Opens when the mouse is let go (Esc) on a computer and from the MENU button
// on a phone: the day, the time and where you are, then look sensitivity, field of view, volume, invert look, pixel view,
// film look, stats, lightning flashes (off: a storm with no light flashes at all), the headset's snap turn; and Resume, Town map, Save now and Start a new day (asks twice). Settings
// are kept in localStorage (cdv.settings.v1) and applied at load; the game's own keys (P, O, H) change them too.
export function makeSettings(a) {
  const K = 'cdv.settings.v1', DEF = { sens: 1, fov: 70, vol: 0.8, invert: false, pixel: true, film: true, stats: false, snap: 30, water: 'auto', flashes: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches };
  let S = { ...DEF }; try { S = { ...DEF, ...JSON.parse(localStorage.getItem(K) || '{}') }; } catch { }
  const save = () => { try { localStorage.setItem(K, JSON.stringify(S)); } catch { } };
  const css = document.createElement('style');
  css.textContent = `#pause{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(14,16,18,.62);z-index:30;font:14px system-ui,sans-serif;color:#e6e1d6}
  #pause .card{width:min(440px,92vw);max-height:92vh;overflow:auto;padding:20px 22px;background:#1b1f23;border:1px solid #3a4148;border-radius:10px}
  #pause h1{margin:0 0 2px;font-size:19px}#pause .sub{color:#9fb0bc;font-size:12.5px;margin-bottom:12px}
  #pause .r{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:9px 0}#pause .r span{color:#c4c0b6}
  #pause .r>span:first-child{flex:0 0 150px}#pause input[type=range]{flex:1;min-width:0;accent-color:#d9a441}#pause .v{width:46px;text-align:right;color:#e8c45a;font-variant-numeric:tabular-nums}
  #pause .tg{min-width:64px;padding:5px 10px;border:1px solid #4a525a;border-radius:6px;background:#2b3036;color:#e6e1d6;cursor:pointer}#pause .tg.on{background:#d9a441;color:#141414;border-color:#d9a441;font-weight:700}
  #pause .row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}#pause button.b{padding:10px;border:0;border-radius:6px;background:#2f353b;color:#e6e1d6;font-weight:600;cursor:pointer}
  #pause button.b.main{background:#d9a441;color:#141414}#pause hr{border:0;border-top:1px solid #333a40;margin:12px 0}`;
  document.head.appendChild(css);
  const el = document.createElement('div'); el.id = 'pause'; document.body.appendChild(el);
  const card = document.createElement('div'); card.className = 'card'; el.appendChild(card);
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const title = h('h1', null, 'Paused'), sub = h('div', 'sub'); card.append(title, sub);
  const slider = (label, key, min, max, step, fmt) => {
    const r = h('div', 'r'), l = h('span', null, label), i = h('input'), v = h('span', 'v'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = S[key];
    const show = () => { v.textContent = fmt(+i.value); }; show();
    i.oninput = () => { S[key] = +i.value; show(); save(); a.apply(S, key); }; r.append(l, i, v); card.appendChild(r); return i;
  };
  const toggle = (label, key) => {
    const r = h('div', 'r'), l = h('span', null, label), b = h('button', 'tg'); const show = () => { b.textContent = S[key] ? 'On' : 'Off'; b.classList.toggle('on', !!S[key]); }; show();
    b.onclick = () => { S[key] = !S[key]; show(); save(); a.apply(S, key); }; r.append(l, b); card.appendChild(r); return show;
  };
  const choice = (label, key, opts) => {
    const r = h('div', 'r'), l = h('span', null, label), b = h('button', 'tg'); const show = () => { b.textContent = opts.find(o => o[0] === S[key])?.[1] ?? S[key]; }; show();
    b.onclick = () => { const k = opts.findIndex(o => o[0] === S[key]); S[key] = opts[(k + 1) % opts.length][0]; show(); save(); a.apply(S, key); }; r.append(l, b); card.appendChild(r);
  };
  const sliders = { sens: slider('Look sensitivity', 'sens', 0.3, 2.5, 0.05, x => x.toFixed(2) + 'x'), fov: slider('Field of view', 'fov', 55, 95, 1, x => x + '°'), vol: slider('Volume', 'vol', 0, 1, 0.05, x => Math.round(x * 100) + '%') };
  const shows = { invert: toggle('Invert look up / down', 'invert'), pixel: toggle('Pixel view', 'pixel'), film: toggle('Film look', 'film'), stats: toggle('Stats (draws, frames)', 'stats'), flashes: toggle('Lightning flashes', 'flashes') };
  choice('Headset snap turn', 'snap', [[30, '30°'], [45, '45°'], [60, '60°']]);
  choice('Live water', 'water', [['auto', 'Automatic'], ['full', 'Full'], ['lite', 'Light'], ['off', 'Off']]);
  card.appendChild(h('hr'));
  const row = h('div', 'row'); card.appendChild(row);
  const btn = (txt, fn, main) => { const b = h('button', 'b' + (main ? ' main' : ''), txt); b.onclick = fn; row.appendChild(b); return b; };
  const M = { S, on: false };
  btn('Resume', () => { M.close(); a.resume(); }, true);
  btn('Town map', () => { M.close(); a.map(); });
  if (a.book) btn('Notebook', () => { M.close(); a.book(); });
  btn('Calendar', () => { M.close(); a.calendar?.(); });
  const sv = btn('Save now', () => { a.save(); sv.textContent = 'Saved'; setTimeout(() => { sv.textContent = 'Save now'; }, 1400); });
  let armed = 0; const nd = btn('Start a new day', () => { if (performance.now() - armed < 3000) a.newDay(); else { armed = performance.now(); nd.textContent = 'Sure? Press again'; setTimeout(() => { nd.textContent = 'Start a new day'; }, 3000); } });
  M.open = () => { if (M.on) return; M.on = true; sub.textContent = a.status(); for (const k in sliders) sliders[k].value = S[k]; for (const k in shows) shows[k](); el.style.display = 'flex'; };
  M.close = () => { M.on = false; el.style.display = 'none'; };
  M.set = (key, v) => { S[key] = v; save(); shows[key]?.(); };   // the game's own keys (P, O, H) keep the menu in step
  return M;
}
