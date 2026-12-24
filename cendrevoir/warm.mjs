// Cendrevoir: shaders are compiled before they are needed (window.__cdv.WARM). The first picture used to compile its 190 programs one
// after the other, waiting for each; and every later first sight of something (a shop, the farm, rain, snow) stopped the game while
// its own was made. With KHR_parallel_shader_compile (Chrome, Quest, Safari) the driver works on many at once on other threads:
// first() hands it all that is visible in one go; update() then works through whatever is hidden or far, one kind at a time, the
// next only when the last is ready, quickly behind the start card and rarely while you walk. Where VR can be entered the headset's
// variants (no film pass: colours and tone mapping in the material) follow, so that putting it on is no wait of its own.
// (Without that extension it only works behind the start card, where a stopped frame hurts nobody.)
export function makeWarm(THREE, renderer, scene, camera, POST) {
  const ext = renderer.extensions.has('KHR_parallel_shader_compile'), S = { on: true, ext, first: 0, made: 0, ms: 0, pass: 0, done: false, vr: false, left: 0 }, list = [], one = { traverse(f) { for (const o of list) f(o); }, traverseVisible() { } };
  let Q = null, seen = null, wait = 0, last = null; navigator.xr?.isSessionSupported?.('immersive-vr').then(v => { S.vr = v; }).catch(() => { });
  const kind = o => { const a = o.geometry?.attributes ?? {}, ms = Array.isArray(o.material) ? o.material : [o.material]; let k = (o.isInstancedMesh ? 'I' : '') + (o.instanceColor ? 'c' : '') + (o.isSkinnedMesh ? 'S' : '') + (o.receiveShadow ? 'r' : '') + (a.color ? 'v' + a.color.itemSize : '') + (a.uv1 ? 'u' : '') + (a.normal ? 'n' : '') + (a.tangent ? 't' : '') + (o.isPoints ? 'p' : ''); for (const m of ms) k += m?.id; return k; };
  function compile(pass) { const rt = renderer.getRenderTarget(); renderer.setRenderTarget(pass || !POST.on ? null : POST.rt); try { renderer.compile(one, camera, scene); } catch (e) { S.on = false; console.warn('warm', e); } renderer.setRenderTarget(rt); }
  const drawn = o => (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material;
  function first() { if (!ext) return; const t = performance.now(), k = new Set(); list.length = 0; scene.updateMatrixWorld(); scene.traverseVisible(o => { if (!drawn(o)) return; const q = kind(o); if (!k.has(q)) { k.add(q); list.push(o); } }); compile(0); seen = k; S.first = performance.now() - t; }
  // idle: nobody is walking yet
  function update(idle) {
    if (!S.on || S.done || (!ext && !idle) || renderer.xr.isPresenting || (wait -= 1) > 0) return;
    if (last && !last.isReady()) { wait = 1; return; } if (last) { last.getUniforms(); last = null; }
    if (!Q) { Q = []; const k = S.pass ? new Set() : seen ?? new Set(); scene.traverse(o => { if (!drawn(o)) return; const q = kind(o); if (!k.has(q)) { k.add(q); Q.push(o); } }); }
    const t = performance.now(), n = renderer.info.programs.length; list.length = 0;
    // most kinds share a program already made: they only cost a look
    while (Q.length && performance.now() - t < (idle ? 6 : 1.5)) { list.length = 0; list.push(Q.pop()); compile(S.pass); if (renderer.info.programs.length > n) { last = renderer.info.programs[renderer.info.programs.length - 1]; S.made += renderer.info.programs.length - n; break; } }
    S.left = Q.length; S.ms += performance.now() - t; wait = idle ? 1 : 10; if (!Q.length) { Q = null; if (S.pass === 0 && S.vr && POST.on) S.pass = 1; else S.done = true; }
  }
  return { S, first, update };
}
