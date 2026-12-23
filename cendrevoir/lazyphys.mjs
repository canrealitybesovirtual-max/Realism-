// Cendrevoir: the town's thousands of colliders stand still, but world.step() went through all of them every frame (7 of a
// frame's 10 ms on a computer). Now it runs only when something in the solid world has changed since the last one: a collider
// added, taken away, moved or switched, a door leaf turning. When only you have moved, only your own capsule is moved.
// S.busy(): loose things on the move (bodies.mjs) need the full step too.
// (Every ray and shape test in the game leaves the player's capsule out, so where the scene query last saw it does not matter.)
export function lazyPhysics(RAPIER, world, body) {
  const real = world.step.bind(world), S = { dirty: true, real: 0, light: 0, on: true, busy: null }, at = new Map();
  const wrap = (o, k, same) => { const f = o[k]; if (typeof f !== 'function') return; o[k] = function (a, b) { if (this !== body && this.parent?.() !== body && !same?.call(this, a)) S.dirty = true; return f.call(this, a, b); }; };
  for (const k of ['createCollider', 'removeCollider', 'createRigidBody', 'removeRigidBody']) wrap(world, k);
  const C = RAPIER.Collider.prototype, B = RAPIER.RigidBody.prototype;
  wrap(C, 'setEnabled', function (on) { return this.isEnabled() === on; });
  for (const k of ['setTranslation', 'setRotation', 'setTranslationWrtParent', 'setRotationWrtParent', 'setShape', 'setHalfExtents', 'setCollisionGroups', 'setSensor']) wrap(C, k);
  for (const k of ['setTranslation', 'setRotation', 'setEnabled', 'setNextKinematicTranslation']) wrap(B, k);
  // the door leaves are told their angle every frame, turning or not
  wrap(B, 'setNextKinematicRotation', function (q) { const w = at.get(this.handle); if (w && Math.abs(w[0] - q.x) + Math.abs(w[1] - q.y) + Math.abs(w[2] - q.z) + Math.abs(w[3] - q.w) < 1e-7) return true; at.set(this.handle, [q.x, q.y, q.z, q.w]); return false; });
  let next = null; const nk = body.setNextKinematicTranslation; body.setNextKinematicTranslation = function (p, w) { next ??= { x: 0, y: 0, z: 0 }; next.x = p.x; next.y = p.y; next.z = p.z; return nk.call(this, p, w); };
  world.step = q => { if (S.dirty || !S.on || !next || S.busy?.()) { S.dirty = false; S.real++; return real(q); } S.light++; body.setTranslation(next, false); world.propagateModifiedBodyPositionsToColliders(); };
  return S;
}
