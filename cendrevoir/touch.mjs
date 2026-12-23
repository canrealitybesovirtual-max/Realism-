// Cendrevoir: phone and tablet controls. A thumb stick bottom left walks (push it far to run); drag anywhere on the
// right of the screen to look; buttons on the right: USE (doors, counters, the boat, the lock posts), TIME (speed),
// BAG, MIST (fog level), RAIN (Auto, drizzle, rain, downpour, thunderstorm, dry). While a panel is open only the buttons
// that do something there are shown: up / down, left / right, BUY or DO, CLOSE. Rowing: the stick rows and turns.

export function makeTouch(o) {
  const T = { on: false, x: 0, y: 0, run: false, use: false };
  const css = `.tc{position:fixed;z-index:5;touch-action:none;user-select:none;-webkit-user-select:none}
    #tcStick{left:4vmin;bottom:5vmin;width:30vmin;height:30vmin;max-width:190px;max-height:190px;border-radius:50%;background:rgba(20,24,28,.32);border:2px solid rgba(236,232,223,.35)}
    #tcKnob{position:absolute;left:50%;top:50%;width:42%;height:42%;margin:-21% 0 0 -21%;border-radius:50%;background:rgba(236,232,223,.55)}
    .tcb{right:4vmin;width:17vmin;height:17vmin;max-width:96px;max-height:96px;border-radius:50%;background:rgba(20,24,28,.45);border:2px solid rgba(236,232,223,.45);color:#ece8df;font:700 13px/1 system-ui,sans-serif;display:flex;align-items:center;justify-content:center}
    .tcb:active{background:rgba(217,164,65,.6)}`;
  let built = false, el = {}, ex = null, exKey = ''; const xb = [];
  function build() {
    if (built) return; built = true; document.body.classList.add('touch');
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const mk = (id, cls, html = '') => { const d = document.createElement('div'); d.id = id; d.className = 'tc ' + cls; d.innerHTML = html; document.body.appendChild(d); return d; };
    el.stick = mk('tcStick', '', '<div id="tcKnob"></div>'); el.knob = el.stick.firstChild;
    const btn = (id, label, bottom, right, fn) => { const b = mk(id, 'tcb', label); b.style.bottom = bottom; if (right) b.style.right = right; b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); fn(b); }, { passive: false }); return b; };
    el.use = btn('tcUse', 'USE', '6vmin', '4vmin', () => { T.use = true; o.shopOpen() ? o.buy() : o.use(); }); for (const k of ['touchend', 'touchcancel']) el.use.addEventListener(k, () => { T.use = false; });   // (held: reeling in a fish)
    el.time = btn('tcTime', 'TIME', '26vmin', '4vmin', () => o.shopOpen() ? o.move(-1) : o.time());
    el.bag = btn('tcBag', 'BAG', '6vmin', '24vmin', () => o.shopOpen() ? o.close() : o.bag());
    el.fog = btn('tcFog', 'MIST', '46vmin', '4vmin', () => { if (!o.shopOpen()) o.fog?.(); else o.side?.(1); });
    el.rain = btn('tcRain', 'RAIN', '46vmin', '24vmin', () => { if (!o.shopOpen()) o.rain?.(); else o.side?.(-1); });
    el.map = btn('tcMap', 'MAP', '66vmin', '4vmin', () => { if (!o.shopOpen()) o.map?.(); });
    el.menu = btn('tcMenu', 'MENU', '66vmin', '24vmin', () => { if (!o.shopOpen()) o.menu?.(); });
    el.notes = btn('tcNotes', 'NOTES', '66vmin', '44vmin', () => { if (!o.shopOpen()) o.notes?.(); });
    el.run = btn('tcRun', 'RUN', '26vmin', '24vmin', b => { if (o.shopOpen()) { o.move(1); return; } T.run = !T.run; b.style.background = T.run ? 'rgba(217,164,65,.55)' : ''; });
    for (let k = 0; k < 4; k++) { const b = btn('tcX' + k, '', 6 + k * 20 + 'vmin', '44vmin', () => ex?.[k]?.[1]()); b.style.background = 'rgba(96,74,24,.6)'; b.style.display = 'none'; for (const q of ['touchend', 'touchcancel']) b.addEventListener(q, () => ex?.[k]?.[2]?.()); xb.push(b); }   // what you hold: bite, put, look (useitems.mjs)
    // the stick
    let sid = null, cx = 0, cy = 0;
    el.stick.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0], r = el.stick.getBoundingClientRect(); sid = t.identifier; cx = r.left + r.width / 2; cy = r.top + r.height / 2; moveStick(t); }, { passive: false });
    const moveStick = t => { const r = el.stick.getBoundingClientRect().width / 2, dx = t.clientX - cx, dy = t.clientY - cy, l = Math.hypot(dx, dy), k = Math.min(1, l / r) / (l || 1);
      T.x = dx * k; T.y = dy * k; el.knob.style.transform = `translate(${T.x * r * 0.6}px,${T.y * r * 0.6}px)`; };
    addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (t.identifier === sid) moveStick(t); else if (t.identifier === lid) look(t); } }, { passive: false });
    const end = e => { for (const t of e.changedTouches) { if (t.identifier === sid) { sid = null; T.x = T.y = 0; el.knob.style.transform = ''; } if (t.identifier === lid) lid = null; } };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
    // look: drag on the canvas (anywhere not on a control)
    let lid = null, lx = 0, ly = 0;
    o.canvas.addEventListener('touchstart', e => { e.preventDefault(); if (lid !== null) return; const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY; }, { passive: false });
    const look = t => { o.look(t.clientX - lx, t.clientY - ly); lx = t.clientX; ly = t.clientY; };
    labels();
  }
  function labels() { if (!built) return; const s = o.shopOpen(); const p = s === 1 ? 'dvx' : s ? o.pad?.() ?? 'x' : '';      // d: buy / do, v: up and down, h: left and right, x: close
    el.use.textContent = s === 1 ? 'BUY' : s ? 'DO' : 'USE'; el.time.textContent = s ? '▲' : 'TIME'; el.bag.textContent = s ? 'CLOSE' : 'BAG'; el.run.textContent = s ? '▼' : 'RUN'; el.fog.textContent = s ? '▶' : 'MIST'; el.rain.textContent = s ? '◀' : 'RAIN'; el.run.style.background = !s && T.run ? 'rgba(217,164,65,.55)' : '';
    if (T.on) for (const [k, c] of [['use', 'd'], ['time', 'v'], ['run', 'v'], ['fog', 'h'], ['rain', 'h'], ['bag', 'x'], ['map', '-'], ['menu', '-'], ['notes', '-']]) el[k].style.display = !s || p.includes(c) ? '' : 'none'; }
  function start() { T.on = true; build(); for (const k in el) if (el[k]?.style && k !== 'knob') el[k].style.display = ''; last = null; }
  function hide() { if (!built) return; exKey = ''; for (const b of xb) b.style.display = 'none'; for (const k in el) if (el[k]?.style && k !== 'knob') el[k].style.display = 'none'; }
  let last = null;
  function update() { const s = o.shopOpen(); const s2 = s + (s === 2 ? o.pad?.() ?? '' : ''); if (s2 !== last) { last = s2; labels(); }
    if (!built || !T.on) return; ex = o.extra?.() ?? null; const k = ex ? ex.map(e => e[0]).join('|') : ''; if (k !== exKey) { exKey = k; xb.forEach((b, i) => { b.textContent = ex?.[i]?.[0] ?? ''; b.style.display = ex?.[i]?.[0] ? '' : 'none'; }); el.notes.style.display = ex?.length > 3 || o.shopOpen() ? 'none' : ''; } }
  return { T, start, hide, update };
}
