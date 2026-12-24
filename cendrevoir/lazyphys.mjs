// Cendrevoir: the town's thousands of colliders stand still, but world.step() went through all of them every frame (7 of a
// frame's 10 ms on a computer). Now it runs only when something in the solid world has changed since the last one: a collider
// added, taken away, moved or switched, a door leaf turning. When only you have moved, only your own capsule is moved.
// S.busy(): loose things on the move (bodies.mjs) need the engine's step, but not the scene query built again (6 of its 7 ms): no
// query sees a moving body. S.quiet(fn): colliders put in or taken out that nobody can touch yet; they count with the next change
// (a house's four hundred come in over many frames: the engine takes them in as they come, the scene query is built once). A turning door leaf is
// told to the query every third frame.
// (Every ray and shape test in the game leaves the player's capsule out, so where the scene query last saw it does not matter.)
export function lazyPhysics(RAPIER, world, body) {
  const real = world.step.bind(world), QP = world.queryPipeline, look = QP.update.bind(QP); let ask = true; QP.update = c => { if (ask) look(c); };
  const S = { dirty: true, real: 0, light: 0, on: true, busy: null, soft: 0, news: false, quiet(fn) { const d = S.dirty; try { return fn(); } finally { S.dirty = d; S.news = true; } } }, at = new Map();
  const wrap = (o, k, same) => { const f = o[k]; if (typeof f !== 'function') return; o[k] = function (a, b) { if (this !== body && this.parent?.() !== body && !same?.call(this, a)) S.dirty = true; return f.call(this, a, b); }; };
  for (const k of ['createCollider', 'removeCollider', 'createRigidBody', 'removeRigidBody']) wrap(world, k);
  const C = RAPIER.Collider.prototype, B = RAPIER.RigidBody.prototype;
  wrap(C, 'setEnabled', function (on) { return this.isEnabled() === on; });
  for (const k of ['setTranslation', 'setRotation', 'setTranslationWrtParent', 'setRotationWrtParent', 'setShape', 'setHalfExtents', 'setCollisionGroups', 'setSensor']) wrap(C, k);
  for (const k of ['setTranslation', 'setRotation', 'setEnabled', 'setNextKinematicTranslation']) wrap(B, k);
  // the door leaves are told their angle every frame, turning or not
  const turn = B.setNextKinematicRotation; B.setNextKinematicRotation = function (q, w) { const o = at.get(this.handle); if (!o || Math.abs(o[0] - q.x) + Math.abs(o[1] - q.y) + Math.abs(o[2] - q.z) + Math.abs(o[3] - q.w) >= 1e-7) { if (o) { o[0] = q.x; o[1] = q.y; o[2] = q.z; o[3] = q.w; S.soft ||= 1; } else { at.set(this.handle, [q.x, q.y, q.z, q.w]); S.dirty = true; } } return turn.call(this, q, w); };
  let next = null; const nk = body.setNextKinematicTranslation; body.setNextKinematicTranslation = function (p, w) { next ??= { x: 0, y: 0, z: 0 }; next.x = p.x; next.y = p.y; next.z = p.z; return nk.call(this, p, w); };
  world.step = q => {
    if (S.dirty || !S.on || !next || (S.soft && ++S.soft > 3)) { S.dirty = false; S.soft = 0; S.news = false; S.real++; return real(q); }
    if (S.news || S.busy?.()) { S.news = false; ask = false; try { return real(q); } finally { ask = true; } }
    S.light++; body.setTranslation(next, false); world.propagateModifiedBodyPositionsToColliders(); };
  return S;
}
