/* CQC QA recorder: runs with the learning bot (Auto run) and writes down what goes wrong while it plays, so a fix can
 * start from a report instead of a search.
 *
 * Each problem gets a signature (kind | what), counted, with when it first and last happened, where (room type, slot,
 * what the bot was doing) and the values that matter (frame ms, depth, speed...). The report is short markdown (Copy)
 * or JSON (Download), kept in localStorage across runs until Clear.
 *
 *   hitch    a frame over 50 ms, with the game's own cause (HITCH: shader compile, GPU upload, garbage collection...)
 *   error    a frame that threw (FRAME_ERR), an uncaught error or rejection, console.error, a shader that failed
 *   nan      a position that is not a number (you, a man, a prop)
 *   fall     nothing under you, a body or a prop within 60 m: through the floor
 *   clip     your eyes inside a wall or a piece of furniture
 *   physics  a prop flung over 25 m/s, a ragdoll over 30 m/s, a body still moving 10 s after death
 *   stuck    the bot made no progress for 4 s on a path, or spent over 60 s in one state (a door that never opened...)
 *   perf     per room type: frame time average, 95th percentile, worst; draw calls and triangles at most
 *   balance  per life: rooms, kills, shots, hits taken by body part, deaths by room type and direction
 */
const D = window.__cqcDev, T = D.THREE;
const KEY = 'cqc.qa.v1';
const LIMIT = { hitchMs: 50, propV: 25, ragV: 30, ragSettle: 10, ragMove: 0.6, state: 60, fall: 60 };
const v1 = new T.Vector3(), down = { x: 0, y: -1, z: 0 };

function fresh() { return { v: 1, since: new Date().toISOString(), secs: 0, frames: 0, issues: {}, perf: {}, lives: [], cover: null }; }
function load() { try { const q = JSON.parse(localStorage.getItem(KEY)); if (q && q.v === 1 && q.issues) return q; } catch (e) { /* none */ } return fresh(); }
let Q = load(), saveT = 0, t = 0;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(Q)); } catch (e) { /* full: the report still has it this visit */ } };

// --------------------------------------------------------------------------------------------- recording an issue
let ctx = () => ({});   // the bot's view of where it is (set by the bot)
function note(kind, what, vars = {}) {
  const sig = kind + ' | ' + String(what).slice(0, 140);
  const where = ctx(), I = Q.issues[sig];
  const v = {}; for (const k of Object.keys(vars)) v[k] = typeof vars[k] === 'number' ? +vars[k].toFixed(3) : vars[k];
  if (!I) { Q.issues[sig] = { kind, what: String(what).slice(0, 140), n: 1, first: +t.toFixed(1), last: +t.toFixed(1), where, vars: v, worst: v }; return; }
  I.n++; I.last = +t.toFixed(1);
  const key = Object.keys(v).find((k) => typeof v[k] === 'number');   // keep the worst case by its first number (ms, depth, speed)
  if (key && !(I.worst[key] >= v[key])) { I.worst = v; I.where = where; }
}

// --------------------------------------------------------------------------------------------- errors
let errN = 0, hitchT = -1;
addEventListener('error', (e) => note('error', 'uncaught: ' + (e.message || e.error || '?') + (e.filename ? ' @ ' + String(e.filename).split('/').pop() + ':' + e.lineno : '')));
addEventListener('unhandledrejection', (e) => note('error', 'unhandled rejection: ' + String(e.reason && (e.reason.message || e.reason)).slice(0, 120)));
{ const ce = console.error.bind(console);
  console.error = (...a) => { try { note('error', 'console: ' + a.map((x) => (x && x.message) || String(x)).join(' ').slice(0, 120)); } catch (e) { /* never break logging */ } ce(...a); }; }
{ const dbg = D.renderer.debug; const prev = dbg.onShaderError;
  dbg.onShaderError = (gl, program, vs, fs) => {
    const log = (gl.getProgramInfoLog(program) || '') + (gl.getShaderInfoLog(vs) || '') + (gl.getShaderInfoLog(fs) || '');
    note('error', 'shader did not link: ' + log.trim().split('\n')[0].slice(0, 110));
    if (prev) prev(gl, program, vs, fs); else console.warn('[qa] shader error', log);
  }; }

// --------------------------------------------------------------------------------------------- the checks
const finite = (p) => isFinite(p.x) && isFinite(p.y) && isFinite(p.z);
function groundUnder(p) {   // true when a floor (static or prop) is under p within LIMIT.fall
  const W = D.getWorld(), r = D.rapierRay(p, down);
  return !!W.castRay(r, LIMIT.fall, true, undefined, D.groundGroups);
}
function insideBox(col, p) {
  if (p.y < col.bot + 0.05 || p.y > col.top - 0.02) return 0;
  const dx = p.x - col.x, dz = p.z - col.z, lx = dx * col.c - dz * col.s, lz = dx * col.s + dz * col.c;
  const ex = col.hx - Math.abs(lx), ez = col.hz - Math.abs(lz);
  return ex > 0 && ez > 0 ? Math.min(ex, ez) : 0;   // depth inside
}
let slow1 = 0, ragAt = 0;
function checks(dt) {
  const head = D.headWorld(v1), R = D.stream.current;
  if (!finite(head)) note('nan', 'your position is NaN');
  else if (t - slow1 > 0.5 && !D.playerState.dead) {
    slow1 = t;
    if (!groundUnder(head)) note('fall', 'nothing under you: through the floor', { y: head.y, roomY: R ? R.origin.y : 0 });
    if (R) for (const col of D.colliders) { if (col.room !== R) continue; const d = insideBox(col, head); if (d > 0.04) note('clip', 'your eyes inside a wall or furniture', { depth: d, h: col.top - col.bot }); }
  }
  if (t - ragAt < 1) return;   // the rest once a second
  ragAt = t;
  for (const e of D.ENEMY.list) {
    if (e.mine3p || e.net || !e.room || !e.room.active) continue;
    const p = e.root.getWorldPosition(v1);
    if (!finite(p)) { note('nan', `a man's position is NaN (${e.dead ? 'dead' : e.state})`); continue; }
    if (!e.rag) continue;
    e._qaDeadT = e._qaDeadT || t;
    let vmax = 0, low = null;
    for (const r of e.rag) {
      const lv = r.body.linvel(); vmax = Math.max(vmax, Math.hypot(lv.x, lv.y, lv.z));
      if (r.seg === 'pelvis') low = r.body.translation();
    }
    if (vmax > LIMIT.ragV) note('physics', 'ragdoll part over 30 m/s', { v: vmax });
    else if (t - e._qaDeadT > LIMIT.ragSettle && vmax > LIMIT.ragMove) note('physics', 'ragdoll still moving 10 s after death', { v: vmax });
    if (low && !groundUnder(low)) note('fall', 'a dead body fell through the floor', { y: low.y });
  }
  for (const p of D.props) {
    const b = p.body; if (!b || !p.root || (p.holders && p.holders.length)) continue;
    const q = b.translation(); if (!finite(q)) { note('nan', `prop ${p.item ? p.item.type : p.type || '?'} position is NaN`); continue; }
    const lv = b.linvel(), v = Math.hypot(lv.x, lv.y, lv.z);
    if (v > LIMIT.propV) note('physics', `prop flung: ${p.item ? p.item.type : p.type || '?'}`, { v });
    if (b.isDynamic && b.isDynamic() && !b.isSleeping() && !groundUnder(q)) note('fall', `prop through the floor: ${p.item ? p.item.type : p.type || '?'}`, { y: q.y });
  }
}

// --------------------------------------------------------------------------------------------- frame time per room type
function perf(dt) {
  const R = D.stream.current, k = (R && ((R.plan && R.plan.type) || R.kind)) || '?', ms = dt * 1000;
  const P = Q.perf[k] || (Q.perf[k] = { frames: 0, sum: 0, worst: 0, over33: 0, over50: 0, hist: new Array(20).fill(0), calls: 0, tris: 0 });
  P.frames++; P.sum += ms; P.worst = Math.max(P.worst, ms); if (ms > 33.4) P.over33++; if (ms > LIMIT.hitchMs) P.over50++;
  P.hist[Math.min(19, Math.floor(ms / 5))]++;   // 5 ms bins for the 95th percentile
  const I = D.renderer.info.render; P.calls = Math.max(P.calls, I.calls); P.tris = Math.max(P.tris, I.triangles);
}
function hitches() {   // the game's own hitch list, with its cause and what that frame did
  const L = D.HITCH && D.HITCH.list; if (!L || !L.length) return;
  if (L[L.length - 1].t < hitchT) hitchT = -1;   // the game restarted its list (hitchStart)
  for (let i = L.length - 1; i >= 0 && L[i].t > hitchT; i--) {
    const h = L[i]; if (h.ms < LIMIT.hitchMs) continue;
    note('hitch', h.cause, { ms: h.ms, why: h.why });
  }
  hitchT = L[L.length - 1].t;
}
function frameErrors() { const L = D.frameErr().list; for (; errN < L.length; errN++) note('error', 'frame threw: ' + L[errN]); }

// --------------------------------------------------------------------------------------------- the report
const p95 = (P) => { let n = 0; const want = P.frames * 0.95; for (let i = 0; i < 20; i++) { n += P.hist[i]; if (n >= want) return (i + 1) * 5; } return 100; };
function report() {
  const iss = Object.values(Q.issues).sort((a, b) => (a.kind === 'balance') - (b.kind === 'balance') || b.n - a.n);
  const L = Q.lives, rooms = L.reduce((s, l) => s + l.rooms, 0), kills = L.reduce((s, l) => s + l.kills, 0), shots = L.reduce((s, l) => s + (l.shots || 0), 0);
  const parts = {}, dRoom = {}, dDir = {};
  for (const l of L) { for (const [k, n] of Object.entries(l.hitParts || {})) parts[k] = (parts[k] || 0) + n; if (l.room) dRoom[l.room] = (dRoom[l.room] || 0) + 1; if (l.dir) dDir[l.dir] = (dDir[l.dir] || 0) + 1; }
  const list = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') || '-';
  const out = [];
  out.push(`# CQC QA report (learning bot)`, `${Q.since.slice(0, 16)} to ${new Date().toISOString().slice(0, 16)} UTC, ${Math.round(Q.secs / 60)} min played, ${Q.frames} frames, ${navigator.userAgent.match(/(Chrome|Firefox|OculusBrowser|Safari)\/[\d.]+/)?.[0] || '?'}`, '');
  out.push(`## Issues (${iss.length} kinds)`);
  if (!iss.length) out.push('none');
  for (const I of iss) {
    const w = I.where || {}, vars = Object.entries(I.worst || {}).map(([k, v]) => `${k}=${v}`).join(' ');
    out.push(`- **${I.kind}** ${I.what} ×${I.n} (first ${I.first}s, last ${I.last}s) worst: ${vars || '-'} | ${w.room || '?'} slot ${w.slot ?? '?'}, bot ${w.st || '?'}${w.hp != null ? ', hp ' + w.hp : ''}`);
  }
  out.push('', '## Frame time by room type', '| room | frames | avg ms | p95 ms | worst ms | >33 ms | >50 ms | draw calls | triangles |', '|---|---|---|---|---|---|---|---|---|');
  for (const [k, P] of Object.entries(Q.perf).sort((a, b) => b[1].sum / b[1].frames - a[1].sum / a[1].frames)) {
    out.push(`| ${k} | ${P.frames} | ${(P.sum / P.frames).toFixed(1)} | ${p95(P)} | ${P.worst.toFixed(0)} | ${P.over33} | ${P.over50} | ${P.calls || '- (not drawn)'} | ${P.tris || '-'} |`);
  }
  out.push('', '## Balance', `lives ${L.length}, rooms ${rooms}, kills ${kills}, shots ${shots}${kills ? `, ${(shots / kills).toFixed(1)} shots a kill` : ''}`,
    `average life ${L.length ? (L.reduce((s, l) => s + l.secs, 0) / L.length).toFixed(0) : '-'} s, rooms a life ${L.length ? (rooms / L.length).toFixed(2) : '-'}`,
    `hits taken by part: ${list(parts)}`, `deaths by room type: ${list(dRoom)}`, `killing shots came from: ${list(dDir)}`);
  { const D = window.__cqcDev, T = D && D.elearnText ? D.elearnText() : [];   // what the enemies learned (index.html ELEARN)
    if (T.length) out.push('', '## Enemy doctrine (self-learned, per role)', ...T.map((t) => '- ' + t)); }
  if (Q.cover) out.push('', '## Code that never ran', Q.cover);
  return out.join('\n');
}

// --------------------------------------------------------------------------------------------- the bot's hooks
const QA = {
  get data() { return Q; },
  setWhere(f) { ctx = f; },
  note,
  life(rec) { Q.lives.push(rec); if (Q.lives.length > 500) Q.lives.shift(); save(); },
  tick(dt) {
    if (!(dt > 0)) return;
    t += dt; Q.secs += dt; Q.frames++;
    perf(dt); frameErrors(); hitches();
    try { checks(dt); } catch (e) { note('error', 'qa check failed: ' + e.message); }
    if (t - saveT > 10) { saveT = t; save(); }
  },
  report,
  json: () => JSON.stringify(Q),
  clear() { Q = fresh(); errN = D.frameErr().list.length; save(); },
  save,
};
window.__cqcQA = QA;
export default QA;
