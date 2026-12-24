// A lost WebGL context (GPU process gone, driver reset) that comes back: no decoded copy of a picture is kept, so every file has to
// be read again (src/render/assets.js: files, resend). Checks on the real page: every texture put on the GPU that way is there again
// with the same bytes, no copy stays behind, the drive goes on, no page errors. Heavy (SwiftShader): 3-5 minutes, most of it shaders.
//   node tools/tests/context.cjs ["<query>"]      env: BASE (http://localhost:8080), QUALITY (quest | pc)
const { chromium } = require('playwright'); const E = process.env, sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${m}`); if (!ok) fails++; };

// in the page: a hash of the first level of each texture as the GPU has it (null: not there, or all zero)
async function hashes() {
  const { files } = await import('./src/render/assets.js'), R = __rally().renderer, g = R.getContext(), fb = g.createFramebuffer(), was = g.getParameter(g.READ_FRAMEBUFFER_BINDING), out = [], N = 1024, px = new Uint8Array(N * N * 4), u = new Uint32Array(px.buffer);
  g.bindFramebuffer(g.READ_FRAMEBUFFER, fb);
  for (const t of files.flatMap(f => f[0])) {
    const tex = R.properties.get(t).__webglTexture; let h = 7, some = 0;
    if (tex) for (let l = 0; l < (t.isDataArrayTexture ? t.image.depth : 1); l++) {
      if (t.isDataArrayTexture) g.framebufferTextureLayer(g.READ_FRAMEBUFFER, g.COLOR_ATTACHMENT0, tex, 0, l); else g.framebufferTexture2D(g.READ_FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
      px.fill(0); g.readPixels(0, 0, N, N, g.RGBA, g.UNSIGNED_BYTE, px); for (let i = 0; i < u.length; i++) { h = Math.imul(h ^ u[i], 16777619); some |= u[i]; }
    }
    out.push(some ? h : null);
  }
  g.bindFramebuffer(g.READ_FRAMEBUFFER, was); g.deleteFramebuffer(fb);
  return { out, kept: files.flatMap(f => f[0]).filter(t => (t.image.close ? t.image.width : t.image.data)).length };
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 400 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const until = async (fn, s) => { for (const t = Date.now(); Date.now() - t < s * 1000; await sleep(500)) if (await p.evaluate(fn).catch(() => false)) return true; return false; };
  await p.goto(`${E.BASE || 'http://localhost:8080'}/index.html?auto&nocount&autopilot&at=300&quality=${E.QUALITY || 'quest'}&${process.argv[2] || 'biome=forest&weather=clear'}`);
  check(await until(() => __rally().st.phase === 'run', 300), 'the stage runs'); await sleep(2000);
  const A = await p.evaluate(hashes); check(A.out.length > 50 && !A.out.includes(null) && !A.kept, `${A.out.length} textures on the GPU, ${A.out.filter(h => h === null).length} empty, ${A.kept} decoded copies kept`);
  await p.evaluate(() => { const c = __rally().renderer.domElement, x = __rally().renderer.getContext().getExtension('WEBGL_lose_context'); c.addEventListener('webglcontextrestored', () => { window.__back = true; }); x.loseContext(); setTimeout(() => x.restoreContext(), 1200); });
  check(await until(() => window.__back, 60) && await until(async () => (await import('./src/render/assets.js')).files.every(f => f[0].every(t => t.version > 0)), 300), 'the context is back, every file read again');
  const B = await p.evaluate(hashes), other = A.out.filter((h, i) => h !== B.out[i]).length; check(!other && !B.kept, `${other} textures with other bytes than before, ${B.kept} decoded copies kept`);
  const t = await p.evaluate(() => __rally().st.t); await sleep(1000); check(await until(`__rally().st.t > ${t}`, 60), 'the drive goes on');
  check(!errs.length, `page errors: ${[...new Set(errs)].join(' | ') || 'none'}`); await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
