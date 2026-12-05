// Garage: tuning, tyres, upgrade shop and service (repairs), built on src/car/setup.js (all rules,
// prices and physics live there; this file only shows them). Opened from the main menu, the pre-stage
// (G or the on-screen button) and the pause menu before the start. With a car on the stage (veh), every
// change is applied to it at once (applySetup without re-seating) and the summary shows the result.
import { Modal, el, icon } from './panel.js';
import { TUNABLES, COMPOUNDS, UPGRADES, getGarage, setSetup, rangeOf, nextTier, buy, repair, repairCost, applySetup, autoCompound, defaultSetup, forecast, gripTable } from '../car/setup.js';
import { surfaceOf } from '../gen/world.js';

// What moving each tunable does, below / above the stock value (rally engineers' rules of thumb).
const FX = {
  rideH: ['Lower: less roll and pitch, sharper on smooth tarmac; bottoms out over crests and ruts.', 'Higher: more travel for jumps, ruts and rocks; more roll, a lazier turn-in.'],
  springF: ['Softer front: more front grip on bumpy loose roads, more dive under braking.', 'Stiffer front: quicker response on smooth roads, more understeer on rough ground.'],
  springR: ['Softer rear: more traction out of corners, the rear squats.', 'Stiffer rear: the car rotates more, less traction on bumps.'],
  bumpF: ['Softer bump front: the wheel follows bumps, more pitch on landings.', 'Firmer bump front: holds the nose on jumps; harsher, skips over ripples.'],
  bumpR: ['Softer bump rear: better traction on rough exits.', 'Firmer bump rear: lands flatter; the rear skips on bumps.'],
  reboundF: ['Less rebound front: the wheel drops back fast into holes.', 'More rebound front: calmer body after crests; the wheel can hang in a dip.'],
  reboundR: ['Less rebound rear: the rear stays planted over bumps.', 'More rebound rear: steadier after jumps; can lift a wheel on rough exits.'],
  arbF: ['Softer front bar: more front grip, more roll; turns in better on loose surfaces.', 'Stiffer front bar: less roll, more understeer.'],
  arbR: ['Softer rear bar: more rear traction, a more stable rear.', 'Stiffer rear bar: the car rotates (oversteer), sharper direction changes.'],
  camberF: ['More negative front camber: more grip mid-corner on tarmac; less braking grip, more wear.', 'Less front camber: better braking and traction on loose roads.'],
  camberR: ['More negative rear camber: a more stable rear in fast corners.', 'Less rear camber: more traction out of slow corners.'],
  toeF: ['Toe-out front: quicker turn-in, nervous in a straight line.', 'Toe-in front: stable at speed, slower turn-in.'],
  toeR: ['Toe-out rear: the rear steps out readily; twitchy.', 'Toe-in rear: a planted, stable rear; less rotation.'],
  brakeBias: ['Bias to the rear: the car rotates on the brakes (handbrake-like); can spin.', 'Bias to the front: stable braking, the fronts lock first and the car pushes wide.'],
  brakeForce: ['Less pressure: easier to modulate on ice and gravel, longer stops.', 'Full pressure: shortest stops, locks easily on loose surfaces.'],
  diffFPre: ['Less front preload: easier turn-in, inside wheel spins out of hairpins.', 'More front preload: pulls out of corners, heavier steering, more understeer.'],
  diffFLock: ['Less front lock: freer front, the inside wheel spins.', 'More front lock: drags the nose out of corners; understeer on power.'],
  diffRPre: ['Less rear preload: the rear follows the front, gentle on throttle.', 'More rear preload: the rear pushes straight; stable, less rotation off throttle.'],
  diffRLock: ['Less rear lock: smooth power-on, less oversteer.', 'More rear lock: power oversteer, the car rotates on throttle.'],
  centreSplit: ['More torque to the rear: the car rotates on power (RWD-like).', 'More torque to the front: pulls straight, understeer on power.'],
  centreLock: ['Looser centre: rotates more freely; the axles slip apart.', 'Tighter centre: both axles bite together; stable, harder to rotate.'],
  finalDrive: ['Longer final drive: higher top speed, slower acceleration.', 'Shorter final drive: punchier acceleration, hits the limiter earlier.'],
  gear1: ['Taller 1st: less wheelspin at the start, slower launch.', 'Shorter 1st: sharper launch and hairpin exits.'],
  gear2: ['Taller 2nd: carries speed through slow corners.', 'Shorter 2nd: punchier out of slow corners.'],
  gear3: ['Taller 3rd: fewer shifts on fast sections.', 'Shorter 3rd: more pull in the mid range.'],
  gear4: ['Taller 4th: more speed on long straights.', 'Shorter 4th: stronger in fast, twisty sections.'],
  gear5: ['Taller 5th: highest top speed.', 'Shorter 5th: reaches the limiter sooner, more pull at the top.'],
  pressure: ['Lower pressure: a bigger footprint, more grip on loose and wet ground; squirms on tarmac.', 'Higher pressure: precise on tarmac, less grip on gravel and snow, more puncture-prone over rocks.'],
};
const SURF_LABEL = { gravel: 'Gravel', asphalt: 'Tarmac', mud: 'Mud', snow: 'Snow', ice: 'Ice', sand: 'Sand' };
const money = v => '$' + Math.round(v).toLocaleString('en-US');
const fmtV = (t, v) => (t.step < 0.1 ? v.toFixed(2) : t.step < 1 ? v.toFixed(1) : Math.round(v)) + ' ' + t.unit;
const TABS = ['Setup', 'Tyres', 'Upgrades', 'Service'];
const CSS = `
.ui-gar-top{display:flex;flex-wrap:wrap;gap:10px;align-items:stretch;margin-bottom:12px}
.ui-gar-stat{flex:1;min-width:110px;padding:8px 12px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}
.ui-gar-stat b{display:block;font:italic 800 20px/1.1 var(--font,system-ui);color:var(--ink,#eef1f4)}
.ui-gar-stat span{font:700 10.5px var(--font,system-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--mute,#7c8996)}
.ui-gar-stat.money b{color:var(--ok,#3ecf6e)}
.ui-gar-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
.ui-gar-t{padding:10px 12px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px);transition:border-color .14s}
.ui-gar-t:focus-within{border-color:var(--accent,#ffc21a)}
.ui-gar-t .hd{display:flex;justify-content:space-between;gap:8px;font-weight:700;color:var(--ink,#eef1f4)}
.ui-gar-t .hd output{color:var(--accent,#ffc21a);font:600 12.5px var(--mono,monospace)}
.ui-gar-t input[type=range]{width:100%;margin:8px 0 4px}
.ui-gar-t .fx{font-size:12px;color:var(--ink-2,#b8c2cc);min-height:32px}
.ui-gar-t.locked{opacity:.55}.ui-gar-t.locked .fx{color:var(--mute,#7c8996)}
.ui-gar-t.changed{border-color:#ffc21a66}
.ui-gar-comp{text-align:left;display:block!important;padding:10px 12px!important;background:#0a0e12!important}
.ui-gar-comp.on{border-color:var(--accent,#ffc21a)!important;box-shadow:inset 3px 0 0 var(--accent,#ffc21a)}
.ui-gar-comp .info{font:400 12px var(--font,system-ui);color:var(--ink-2,#b8c2cc);margin:4px 0 8px}
.ui-gar-bars{display:grid;grid-template-columns:52px 1fr 38px;gap:3px 8px;align-items:center;font:600 11px var(--font,system-ui);color:var(--mute,#7c8996)}
.ui-gar-bars i{display:block;height:6px;border-radius:3px;background:#1d2630;overflow:hidden}.ui-gar-bars i u{display:block;height:100%;background:var(--info,#58a6ff);transform-origin:left;transition:transform .3s var(--ease,ease)}
.ui-gar-bars em{font-style:normal;text-align:right;color:var(--ink-2,#b8c2cc)}
.ui-gar-up{display:flex;flex-direction:column;gap:6px}
.ui-gar-up .pips{display:flex;gap:4px}.ui-gar-up .pips i{flex:1;height:5px;border-radius:3px;background:#1d2630}.ui-gar-up .pips i.on{background:var(--accent,#ffc21a)}
.ui-gar-up .cur{font-size:12px;color:var(--ink-2,#b8c2cc)}.ui-gar-up .nx{font-size:12px;color:var(--ink,#eef1f4)}
.ui-gar-up button{align-self:flex-start}
.ui-gar-dmg{display:grid;grid-template-columns:90px 1fr 46px;gap:6px 10px;align-items:center;max-width:460px}
.ui-gar-dmg i{display:block;height:8px;border-radius:4px;background:#1d2630;overflow:hidden}.ui-gar-dmg i u{display:block;height:100%;background:var(--bad,#ff5a4f)}
.ui-gar-msg{min-height:18px;margin-top:8px;font-size:12.5px;color:var(--accent,#ffc21a)}
`;

let modal = null;
export const garageOpen = () => !!modal?.isOpen;
// opts: { veh (car on the stage: changes apply live), world (surface mix for 'auto' tyres), onClose, tab }
export function openGarage(opts = {}) {
  if (!modal) build();
  modal.ctx = opts; modal.onClose = opts.onClose;
  modal.render(opts.tab || modal.tab || 'Setup');
  modal.open();
  return modal;
}

function build() {
  modal = new Modal('uiGarage', 'Garage', null, { iconName: 'wrench', wide: true });
  document.head.append(el('style', { textContent: CSS }));
  const top = el('div', { className: 'ui-gar-top' }), tabs = el('div', { className: 'ui-tabs', role: 'tablist' }), page = el('div', { role: 'tabpanel' }), msg = el('div', { className: 'ui-gar-msg', role: 'status' });
  for (const t of TABS) tabs.append(el('button', { textContent: t, role: 'tab', onclick: () => modal.render(t) }));
  modal.body.append(top, tabs, page, msg);
  const say = t => { msg.textContent = t; };
  // the car on the stage takes every change at once (no re-seat: the player is standing next to it)
  const apply = () => { const v = modal.ctx.veh; return v ? applySetup(v, undefined, undefined, { place: false }) : null; };
  const stat = (label, value, cls = '') => el('div', { className: 'ui-gar-stat ' + cls }, el('span', { textContent: label }), el('b', { textContent: value }));
  const header = sum => {
    const g = getGarage(), d = repairCost(g.damage);
    top.replaceChildren(...[stat('Wallet', money(g.money), 'money'),
      sum ? stat('Power', sum.kw + ' kW') : null, sum ? stat('Torque', sum.nm + ' N m') : null, sum ? stat('Weight', Math.round(sum.mass) + ' kg') : null,
      stat('Tyres', COMPOUNDS[sum?.compound]?.label || (g.setup.tyre === 'auto' ? 'Auto (service crew)' : COMPOUNDS[g.setup.tyre]?.label || '-')),
      d > 0 ? stat('Repairs due', money(d)) : null].filter(Boolean));
  };
  modal.render = t => {
    modal.tab = t; for (const b of tabs.children) { const on = b.textContent === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    const sum = apply(); header(sum);
    page.replaceChildren(...(t === 'Setup' ? setupPage(header) : t === 'Tyres' ? tyrePage(header) : t === 'Upgrades' ? shopPage(say) : servicePage(say)));
  };
  // ---- tuning sliders, grouped
  function slider(id, onChange) {
    const t = TUNABLES[id], r = rangeOf(id), g = getGarage(), v = g.setup[id];
    const inp = el('input', { type: 'range', id: 'gar_' + id, min: r.min, max: r.max, step: r.step, value: v, disabled: !!r.locked, 'aria-label': t.label });
    const out = el('output', { textContent: fmtV(t, v) }), fx = el('div', { className: 'fx' }), box = el('div', { className: 'ui-gar-t' + (r.locked ? ' locked' : '') }, el('div', { className: 'hd' }, el('span', { textContent: t.label }), out), inp, fx);
    const show = val => { out.textContent = fmtV(t, val); const d = val - t.def; fx.textContent = r.locked ? 'Locked: ' + r.locked + '.' : Math.abs(d) < t.step / 2 ? 'Stock setting.' : FX[id]?.[d < 0 ? 0 : 1] || ''; box.classList.toggle('changed', Math.abs(d) >= t.step / 2); };
    inp.oninput = () => { const s = setSetup({ [id]: +inp.value }); if (+inp.value !== s[id]) inp.value = s[id]; show(s[id]); onChange?.(); };
    show(v); return box;
  }
  function setupPage(hdr) {
    const groups = {}; for (const [id, t] of Object.entries(TUNABLES)) if (t.group !== 'Tyres') (groups[t.group] ||= []).push(id);
    const refresh = () => hdr(apply());
    const out = [];
    for (const [gname, ids] of Object.entries(groups)) out.push(el('h3', { textContent: gname }), el('div', { className: 'ui-gar-grid' }, ids.map(id => slider(id, refresh))));
    out.push(el('div', { className: 'row' }, el('button', { textContent: 'Reset setup to stock', onclick: () => { const d = defaultSetup(); d.tyre = getGarage().setup.tyre; setSetup(d); modal.render('Setup'); } })));
    return out;
  }
  // ---- tyre compounds with their grip per surface
  // Bars: peak friction per surface with that compound and the pressure in the stage's forecast weather (the
  // model the stage car runs per wheel: src/car/setup.js gripTable, src/car/grip.js), as % of the right tyre dry.
  function tyrePage(hdr) {
    const g = getGarage(), w = modal.ctx.world, main = w ? mainSurface(w) : 'gravel', fc = forecast(w);
    const aid = autoCompound(main, fc.water, fc.snow);
    const card = (id, label, info) => {
      const t = gripTable({ ...g.setup, tyre: id }, w, main);
      const b = el('button', { className: 'ui-gar-comp' + (g.setup.tyre === id ? ' on' : ''), id: 'gar_tyre_' + id, onclick: () => { setSetup({ tyre: id }); modal.render('Tyres'); } },
        el('div', { className: 'hd' }, el('b', { textContent: label })), el('div', { className: 'info', textContent: info }));
      b.append(el('div', { className: 'ui-gar-bars' }, Object.keys(SURF_LABEL).flatMap(k => { const r = t.surf[k]; return [el('span', { textContent: SURF_LABEL[k] }), el('i', {}, el('u', { style: { transform: `scaleX(${Math.min(1, r.mu / 1.25)})` } })), el('em', { textContent: r.mu.toFixed(2), title: Math.round(r.k * 100) + '% of the right tyre on a dry day' })]; })));
      return b;
    };
    return [el('div', { className: 'muted', textContent: `Peak grip (μ) on each surface with each compound${fc.text ? ' in this stage\'s weather: ' + fc.text : ''}. Softer compounds wear and heat faster; slicks are hopeless off tarmac; studs are for snow and ice only.` }),
      el('div', { className: 'ui-gar-grid', style: { marginTop: '10px' } },
        card('auto', 'Auto (service crew)', `The crew fits the right compound for the stage and weather: ${COMPOUNDS[aid].label}.`),
        Object.entries(COMPOUNDS).map(([id, c]) => card(id, c.label, c.info))),
      el('h3', { textContent: 'Pressure' }), el('div', { className: 'ui-gar-grid' }, Object.entries(TUNABLES).filter(([, t]) => t.group === 'Tyres').map(([id]) => {
        const box = slider(id, () => hdr(apply()));   // the grip bars follow once the slider is let go
        box.querySelector('input').addEventListener('change', () => { modal.render('Tyres'); modal.body.querySelector('#gar_' + id)?.focus(); });
        return box;
      }))];
  }
  // ---- upgrade shop
  function shopPage(say) {
    const groups = {}; for (const [id, u] of Object.entries(UPGRADES)) (groups[u.group] ||= []).push(id);
    const out = [el('div', { className: 'muted', textContent: 'Every part changes the car\'s physics. Earn money by finishing stages: under par, clean and without resets pays most.' })];
    for (const [gname, ids] of Object.entries(groups)) out.push(el('h3', { textContent: gname }), el('div', { className: 'ui-gar-grid' }, ids.map(id => {
      const u = UPGRADES[id], n = getGarage().owned[id] || 0, nx = nextTier(id), afford = nx && getGarage().money >= nx.price;
      const b = nx ? el('button', { id: 'gar_buy_' + id, className: afford ? 'go' : '', disabled: !afford, onclick: () => { const r = buy(id); say(r.ok ? `Fitted: ${nx.name} (${money(r.price)}).` : 'Cannot buy: ' + r.reason + '.'); modal.render('Upgrades'); modal.body.querySelector('#gar_buy_' + id)?.focus(); } }, icon('coin'), `Buy ${money(nx.price)}`) : el('div', { className: 'muted', textContent: 'Fully upgraded.' });
      return el('div', { className: 'ui-gar-t ui-gar-up' }, el('div', { className: 'hd' }, el('span', { textContent: u.label }), el('output', { textContent: `${n} / ${u.tiers.length}` })),
        el('div', { className: 'pips' }, u.tiers.map((_, i) => el('i', { className: i < n ? 'on' : '' }))),
        el('div', { className: 'cur', textContent: n ? 'Fitted: ' + u.tiers[n - 1].name : 'Stock' }),
        nx ? el('div', { className: 'nx', textContent: `Next: ${nx.name}: ${nx.info}` }) : null, b);
    })));
    return out;
  }
  // ---- service: carried damage and repairs
  function servicePage(say) {
    const g = getGarage(), cost = repairCost(g.damage), rows = [];
    for (const [k, label] of [['front', 'Front'], ['rear', 'Rear'], ['left', 'Left side'], ['right', 'Right side'], ['engine', 'Engine']]) rows.push(el('span', { textContent: label }), el('i', {}, el('u', { style: { width: Math.round((g.damage[k] || 0) * 100) + '%' } })), el('em', { textContent: Math.round((g.damage[k] || 0) * 100) + '%', style: { fontStyle: 'normal', textAlign: 'right' } }));
    const b = el('button', { id: 'gar_repair', className: cost > 0 && cost <= g.money ? 'go' : '', disabled: !(cost > 0 && cost <= g.money), onclick: () => { const r = repair(); say(r.ok ? `Repaired for ${money(r.cost)}.` : `Repairs cost ${money(r.cost)}: not enough money.`); if (r.ok && modal.ctx.onRepair) modal.ctx.onRepair(); modal.render('Service'); } }, icon('wrench'), cost > 0 ? `Repair everything ${money(cost)}` : 'Nothing to repair');
    return [el('div', { className: 'muted', textContent: 'Damage you finish a stage with stays on the car until it is repaired: a bent car pulls, a hurt engine loses power.' }),
      el('h3', { textContent: 'Damage' }), el('div', { className: 'ui-gar-dmg' }, rows), el('div', { className: 'row' }, b),
      el('h3', { textContent: 'Career' }), el('div', { className: 'muted', textContent: `Stages ${g.stats.stages} · earned ${money(g.stats.earned)} · spent ${money(g.stats.spent)}` })];
  }
}
// main surface of a world when the caller only has the world (biome default)
const mainSurface = w => { const s = surfaceOf(w); return s === 'mixed' ? 'gravel' : s; };   // the road modifier wins over the biome default
