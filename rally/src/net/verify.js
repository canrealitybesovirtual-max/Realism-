// Host-side check of a finish claim against the stage positions the host received from that
// driver (20 Hz poses). It cannot prove a client honest, but it refuses finishes that the
// received track makes impossible: starting down the road, jumping along the stage faster than
// a rally car can drive, finishing far from the last known position, a finish stamped earlier
// than the host could have seen it, missing reset penalties. Pure module, unit-tested in Node.
export const VMAX = 160;            // m/s (576 km/h): above a fully upgraded car's drag-limited top speed (about 480-500 km/h); stock does 105 m/s
export const RESET_PEN = 5;         // s per reset to the road
const SLACK = 25;                   // m of tolerance on position checks

// track: [{ t: shared ms (sender stamp), s: stage metres, rs: reset count, la: host arrival - t }]
// claim: { at: shared ms of the finish crossing, pen: claimed penalty seconds, rx: host arrival ms }
// race:  { at: start (shared ms), startS, finish (stage metres), now: host shared ms }
export function checkFinish(track, claim, race) {
  const fail = reason => ({ ok: false, reason, time: (claim.at - race.at) / 1000 + (claim.pen || 0) });
  if (!Number.isFinite(claim.at)) return fail('no finish time');
  if (claim.at < race.at) return fail('finished before the start');
  if (claim.at > race.now + 2500) return fail('finish time is in the future');
  const run = track.filter(x => x.t >= race.at - 1000).sort((a, b) => a.t - b.t);   // the pose channel is unordered
  if (!run.length) return fail('no position reports from the stage');
  const T = (claim.at - race.at) / 1000;
  const minT = Math.max(0, race.finish - race.startS) / VMAX;
  if (T < minT) return fail(`faster than possible (${T.toFixed(1)} s, minimum ${minT.toFixed(1)} s)`);
  // reports stamped long before the host received them: the client's clock or stamps are off
  const lates = run.map(x => x.la).filter(Number.isFinite).sort((a, b) => a - b);
  const lateMed = lates.length ? lates[lates.length >> 1] : 0;
  if (lateMed > 3000) return fail(`position stamps ${(lateMed / 1000).toFixed(1)} s behind the host clock`);
  if (Number.isFinite(claim.rx) && claim.at < claim.rx - Math.max(0, lateMed) - 4000) return fail('finish stamped earlier than it reached the host');
  // jumped the start: moving away from the line before the start time
  for (const x of run) if (x.t < race.at - 200 && x.s > race.startS + 15) return fail('jumped the start');
  // started near the line
  const first = run.find(x => x.t >= race.at) || run[run.length - 1];
  if (first.s > race.startS + VMAX * Math.max(0, first.t - race.at) / 1000 + SLACK) return fail(`first report ${Math.round(first.s - race.startS)} m down the stage`);
  // no teleports along the stage; no long gaps
  let maxGap = 0;
  for (let i = 1; i < run.length; i++) {
    const a = run[i - 1], b = run[i]; if (b.t > claim.at + 500) break;
    const dt = Math.max(0, b.t - a.t) / 1000; maxGap = Math.max(maxGap, dt);
    if (b.s - a.s > VMAX * dt + SLACK) return fail(`jumped ${Math.round(b.s - a.s)} m in ${dt.toFixed(1)} s`);
  }
  if (maxGap > 20) return fail(`no position reports for ${maxGap.toFixed(0)} s`);
  const inRace = run.filter(x => x.t >= race.at && x.t <= claim.at + 500);
  if (inRace.length < Math.max(3, T * 1.5)) return fail('too few position reports');
  // the finish must be reachable from the last report before it
  let last = null; for (const x of run) if (x.t <= claim.at + 50) last = x;
  if (!last) return fail('no report before the finish');
  if (last.s + VMAX * Math.max(0, claim.at - last.t) / 1000 + SLACK < race.finish) return fail(`finish claimed ${Math.round(race.finish - last.s)} m from the last known position`);
  // the crossing seen in the reports (interpolated between the last one short of the line and the
  // first one past it) may not come after the claimed one: refuses a crossing claimed early. A
  // reset after the claim is ignored; with no report past the line yet nothing can be compared.
  const rsAt = last.rs || 0; let pa = null;
  for (const x of run) {
    if (x.t < race.at || (x.rs || 0) > rsAt) continue;
    if (x.s < race.finish) { pa = x; continue; }
    const tx = pa && x.s > pa.s ? pa.t + (race.finish - pa.s) / (x.s - pa.s) * (x.t - pa.t) : x.t;
    if (claim.at < tx - 150) return fail(`finish claimed ${((tx - claim.at) / 1000).toFixed(2)} s before the reports reach the line`);
    break;
  }
  // penalties: every reset seen in the reports costs RESET_PEN
  let rs0 = Infinity, rs1 = -Infinity; for (const x of inRace) if (x.t <= claim.at) { rs0 = Math.min(rs0, x.rs || 0); rs1 = Math.max(rs1, x.rs || 0); }   // a reset after the line costs nothing
  const resets = Number.isFinite(rs0) ? rs1 - rs0 : 0;
  const pen = Math.max(claim.pen || 0, resets * RESET_PEN);
  return { ok: true, time: T + pen, pen, resets };
}
