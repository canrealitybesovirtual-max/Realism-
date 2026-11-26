/* ============================================================================
 *  XBOX MODE (cqc/xbox/xbox-mode.js) — the console's own rendering and performance configuration.
 *
 *  A classic script (no modules, no top-level await, ES2019 syntax: the console's Edge rejected newer syntax),
 *  loaded before the title script and the game module. It only DEFINES things; nothing here touches the page,
 *  the renderer or the game unless Xbox mode is active. Everything Xbox-specific in the game asks one question:
 *  window.CQCXbox.active (UniversalPlatformManager.isXbox()).
 *
 *  Parts:
 *    XboxModeDetector        which device this is, and why (confirmed / probable / manual / forced off)
 *    XboxQualityManager      the three Xbox profiles: performance, balanced (default), quality
 *    XboxRendererConfig      snapshot the renderer's own settings, apply the Xbox ones, restore the snapshot
 *    XboxPerformanceManager  60 fps target: render scale up / down with hysteresis and cooldowns, 1 s windows
 *    XboxDiagnostics         an overlay (off unless asked for): mode, detection, profile, fps, frame time,
 *                            draw calls, triangles, geometries, textures, pixel ratio, renderer
 *    UniversalPlatformManager the one entry point: platform name, isXbox(), the game's hooks
 *
 *  Activation (stored choice beats detection; the address beats both):
 *    ?xbox=on | ?xbox=off | ?xbox=auto     this visit (on = manual, off = never, auto = detection)
 *    localStorage cqc.xbox.v1 = on|off|auto the saved choice (the title screen's Xbox mode button writes it)
 *    ?xboxprofile=performance|balanced|quality, localStorage cqc.xbox.profile.v1
 *    ?xboxdiag (or Ctrl+Shift+D, or both stick clicks held 1 s on the pad) shows the diagnostics overlay
 *  A mode or profile change applies on the next load: the profiles choose which shader programs are built, and
 *  three.js programs cannot be swapped under a running game without recompiling everything (the console's slowest
 *  operation). The renderer-level part (render scale) is applied and restored live.
 * ========================================================================== */
(function () {
  'use strict';
  var KEY_MODE = 'cqc.xbox.v1', KEY_PROFILE = 'cqc.xbox.profile.v1';
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function qp(name) { var m = new RegExp('[?&]' + name + '(?:=([a-z]+))?\\b', 'i').exec(location.search); return m ? (m[1] || 'on').toLowerCase() : null; }

  /* ---------------------------------------------------------------- detector
   * Signals:
   *   ua        the user agent names the console ("Xbox; Xbox One", "Xbox Series"). Edge on Xbox sends it by
   *             default: CONFIRMED.
   *   emu       navigator.gamepadInputEmulation exists (Edge's console feature that turns the pad into a mouse).
   *             Without the ua signal it is PROBABLE only when nothing says it is a PC: no fine pointer that can
   *             hover (a real mouse), and a Windows platform string (Edge on Xbox reports Windows).
   *   A Windows PC with a mouse never becomes Xbox by itself; it can only be switched on by hand (MANUAL).
   */
  var XboxModeDetector = {
    detect: function () {
      var ua = navigator.userAgent || '';
      var s = {
        ua: /\bXbox\b/i.test(ua),
        emu: 'gamepadInputEmulation' in navigator,
        windows: /Windows/i.test(ua),
        mouse: !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches),
        webgl2: typeof window.WebGL2RenderingContext === 'function',
        gamepadApi: typeof navigator.getGamepads === 'function'
      };
      var q = qp('xbox'), saved = lsGet(KEY_MODE), choice = q === 'on' || q === 'off' || q === 'auto' ? q : (saved === 'on' || saved === 'off' ? saved : 'auto');
      // older builds kept a sticky "xbox" device key that any detection wrote; it is not a user choice, so it is dropped
      if (lsGet('cqc.device.v1') === 'xbox') lsSet('cqc.device.v1', null);
      var detected = s.ua ? 'confirmed' : (s.emu && s.windows && !s.mouse ? 'probable' : 'none');
      var active, source;
      if (choice === 'off') { active = false; source = 'forced off'; }
      else if (choice === 'on') { active = true; source = detected === 'none' ? 'manual' : 'manual (also ' + detected + ')'; }
      else { active = detected !== 'none'; source = detected === 'none' ? 'not an Xbox' : 'detected (' + detected + ')'; }
      return { active: active, source: source, detected: detected, choice: choice, signals: s };
    },
    setChoice: function (v) { lsSet(KEY_MODE, v === 'on' || v === 'off' ? v : null); }
  };

  /* ---------------------------------------------------------------- profiles
   * scale: render scale of the window's size (start, lower bound, upper bound): the performance manager moves
   *        between the bounds. post: the post chain (bloom, film grade, SMAA) or straight to the screen.
   * texCap: largest texture side uploaded (px). off: game features built without (fewer, cheaper shader programs).
   * enemyLod: distances (m) where the men switch to 30 % / 10 % of their triangles. minPx: small parts stop
   * drawing under this many pixels. poseHz: rate men outside the view are posed. gore: blood detail.
   */
  // lockerfit (the locker outfits parsed the 5.7 MB soldier model a second time at the title), soldierbody (your clothes
  // from his model: a copy / re-weight pass and 3 programs in the first frames), gritholes (4 hole textures made per pixel at
  // load): visual only, the plain shirts, the procedural clothes and the soft hole rings instead.
  var BASE_OFF = ['bounce', 'tfill', 'pdmg', 'handshadow', 'dazzle', 'beam', 'shelflight', 'buildview', 'mv', 'stills', 'vmh', 'glove104', 'vmsleeves', 'lockerlight', 'vm', 'lockerfit', 'soldierbody', 'gritholes'];   // 3.02: no computer arms rigs on the Xbox (loading + fitting them at Start crashed Edge); the simple hands hold the guns   // 3.00: the locker light too (a spot light in every program)   // the computer arms (vm) stay on: they are loaded while the game prepares, not at the first pickup
  var PROFILES = {
    performance: {
      label: 'Xbox Performance', scale: [0.75, 0.6, 0.85], post: false, texCap: 256, minPx: 2.5, poseHz: 8, enemyLod: [3.5, 9], gore: 'mild',
      off: BASE_OFF.concat(['trickle', 'mblast', 'wisp', 'laserbeam', 'splash', 'wetstep', 'glass', 'fixtures', 'canheat', 'amb', 'ambbed', 'surf', 'wear', 'wallwear', 'propwear', 'bodywear', 'torchhaze', 'benchlamp'])
    },
    balanced: {
      label: 'Xbox Balanced', scale: [0.85, 0.7, 1.0], post: false, texCap: 256, minPx: 2, poseHz: 10, enemyLod: [4.5, 12], gore: 'mild',
      off: BASE_OFF.concat(['trickle', 'mblast', 'wisp', 'laserbeam', 'splash', 'wetstep', 'glass', 'fixtures', 'canheat', 'amb', 'ambbed', 'surf', 'wear', 'wallwear', 'propwear', 'bodywear', 'torchhaze', 'benchlamp'])
    },
    quality: {
      label: 'Xbox Quality', scale: [1.0, 0.8, 1.0], post: false,   // 3.00: half-float post targets drew nothing on the console
      texCap: 512, minPx: 1.5, poseHz: 15, enemyLod: [5.5, 14], gore: null,
      off: BASE_OFF.concat(['canheat', 'amb', 'ambbed', 'surf', 'propwear', 'bodywear'])
    }
  };
  /* ---------------------------------------------------------------- 2.99 safety ladder
   * A visit picked as Xbox that ended without a clean exit (the tab crashed: no pagehide / page hidden, see the
   * game's crash log cqc.crumbs.v1) makes the next load one step lighter, up to 3; a clean visit of 10 min or more
   * steps it back down. ?xboxsafe=0..3 forces a level. Each level lowers the render scale and texture size and drops
   * memory-heavy extras (visuals only: the game's rules are the same on every level).
   * CLASSIC FALLBACK: a crash with the ladder already at its top, or 2 crashed Xbox visits in a row (no clean Xbox visit
   * between), sends the next Xbox pick to the Nov 11 page (index-xbox.html, single player only): cqc.xbox.classic.v1
   * { at, ver: the update it happened on, why }. Cleared by a clean visit of 10 min or more, a new update (the title
   * compares ver, classic()), or the classic page's "Try the new version" link. The crash run (cqc.xbox.crashrun.v1)
   * is kept by that link (one more crash on the new version goes back) and cleared by any clean Xbox visit.
   */
  var KEY_SAFE = 'cqc.xbox.safe.v1', KEY_CLASSIC = 'cqc.xbox.classic.v1', KEY_RUN = 'cqc.xbox.crashrun.v1';
  function safeCrash(lv, why, ver) {                // a crashed Xbox visit: the next level, and the classic page when it was the top
    var run = (parseInt(lsGet(KEY_RUN) || '0', 10) || 0) + 1;
    lsSet(KEY_RUN, String(run));
    if (lv >= 3 || run >= 2) lsSet(KEY_CLASSIC, JSON.stringify({ at: Date.now(), ver: ver || '', why: why || '', run: run }));
    return Math.min(3, lv + 1);
  }
  var SAFE = (function () {
    var lv = parseInt(lsGet(KEY_SAFE) || '0', 10); if (!(lv >= 0 && lv <= 3)) lv = 0;
    var why = '';
    try {
      var c = JSON.parse(lsGet('cqc.crumbs.v1') || 'null');
      if (c && c.dev === 'xbox' && !c.safeSeen) {
        if (!c.ok) { why = 'last visit stopped while: ' + (c.stage || '?'); lv = safeCrash(lv, why, c.ver); }
        else {
          lsSet(KEY_RUN, null);
          if ((c.at || 0) - (c.t0 || 0) > 600000) { lsSet(KEY_CLASSIC, null); if (lv > 0) lv--; }
        }
        c.safeSeen = true; lsSet('cqc.crumbs.v1', JSON.stringify(c)); lsSet(KEY_SAFE, String(lv));
      }
    } catch (e) { /* no log */ }
    var q = /[?&]xboxsafe=([0-3])\b/.exec(location.search); if (q) lv = +q[1];
    return { level: lv, why: why };
  })();
  var SAFE_LV = [
    null,
    { scale: [0.65, 0.5, 0.75], texCap: 256, minPx: 3, poseHz: 6, enemyLod: [3, 7], gore: 'mild', off: ['glassshards', 'exthit', 'stairblood', 'bloodfit'] },
    { scale: [0.6, 0.5, 0.65], texCap: 128, minPx: 3.5, poseHz: 5, enemyLod: [2.5, 6], gore: 'mild', off: ['glassshards', 'exthit', 'stairblood', 'bloodfit', 'vm', 'tracer'] },
    { scale: [0.5, 0.45, 0.55], texCap: 128, minPx: 4, poseHz: 4, enemyLod: [2, 5], gore: 'off', off: ['glassshards', 'exthit', 'stairblood', 'bloodfit', 'vm', 'tracer', 'rwsee', 'mpsfx', 'drumfeed', 'realdrops', 'poolvar'] }
  ];
  function safeProfile(p) {
    var L = SAFE_LV[SAFE.level]; if (!L) return p;
    var o = {}; for (var k in p) o[k] = p[k];
    o.scale = [Math.min(p.scale[0], L.scale[0]), Math.min(p.scale[1], L.scale[1]), Math.min(p.scale[2], L.scale[2])];
    o.texCap = Math.min(p.texCap, L.texCap); o.minPx = Math.max(p.minPx, L.minPx); o.poseHz = Math.min(p.poseHz, L.poseHz);
    o.enemyLod = [Math.min(p.enemyLod[0], L.enemyLod[0]), Math.min(p.enemyLod[1], L.enemyLod[1])];
    o.gore = L.gore; o.post = false; o.off = p.off.concat(L.off); o.label = p.label + ' (safe ' + SAFE.level + ')';
    return o;
  }
  var XboxQualityManager = {
    PROFILES: PROFILES, SAFE: SAFE,
    name: function () {
      var q = qp('xboxprofile'), s = lsGet(KEY_PROFILE), n = PROFILES[q] ? q : PROFILES[s] ? s : 'performance';   // default: the lightest (the console's frame time goes to the people and shots)
      return n;
    },
    profile: function () { return this._p || (this._p = safeProfile(PROFILES[this.name()])); },
    set: function (n) { if (PROFILES[n]) { lsSet(KEY_PROFILE, n); this._p = null; } },
    safeReset: function () { lsSet(KEY_SAFE, '0'); },
    next: function () { var k = Object.keys(PROFILES), i = (k.indexOf(this.name()) + 1) % k.length; this.set(k[i]); return k[i]; },
    // the game's load-time feature switches for this profile ("&flag=off" each; an OPTIONS switch set on wins)
    flags: function (opt) {
      var p = this.profile(), out = '';
      for (var i = 0; i < p.off.length; i++) if (!opt || opt[p.off[i]] !== 'on') out += '&' + p.off[i] + '=off';
      if (p.gore && !(opt && opt.gore)) out += '&gore=' + p.gore;
      return out;
    }
  };

  /* ---------------------------------------------------------------- renderer config
   * Only the settings the Xbox profile changes are snapshotted and restored, so leaving Xbox mode puts back exactly
   * what the game had set (pixel ratio, size): nothing else on the renderer is ever touched here.
   */
  var XboxRendererConfig = {
    snap: null,
    // context options: the console's GPU, no MSAA on the default framebuffer (the post chain or FXAA-free direct path)
    contextOptions: function () {
      return [{ antialias: false, powerPreference: 'high-performance' }, { antialias: false }, { antialias: false, stencil: false, failIfMajorPerformanceCaveat: false }, { antialias: false, powerPreference: 'low-power' }];
    },
    snapshot: function (renderer) { this.snap = { pr: renderer.getPixelRatio() }; return this.snap; },
    apply: function (renderer, pr, onResize) {
      if (!this.snap) this.snapshot(renderer);
      if (Math.abs(renderer.getPixelRatio() - pr) > 1e-3) { renderer.setPixelRatio(pr); if (onResize) onResize(pr); }
    },
    restore: function (renderer, onResize) {
      if (!this.snap) return;
      var pr = this.snap.pr; this.snap = null;
      if (Math.abs(renderer.getPixelRatio() - pr) > 1e-3) { renderer.setPixelRatio(pr); if (onResize) onResize(pr); }
    },
    // what this browser's WebGL can do (read from the game's own context: no probe context, the console allows few)
    caps: function (renderer) {
      var gl = renderer.getContext(), c = { webgl2: !!(window.WebGL2RenderingContext && gl instanceof WebGL2RenderingContext) };
      try {
        c.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        c.maxRenderbuffer = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
        var x = gl.getExtension('WEBGL_debug_renderer_info');
        c.renderer = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        c.floatTargets = !!gl.getExtension('EXT_color_buffer_float');
        c.halfFloatLinear = !!gl.getExtension('OES_texture_float_linear');
        c.s3tc = !!gl.getExtension('WEBGL_compressed_texture_s3tc');
        c.astc = !!gl.getExtension('WEBGL_compressed_texture_astc');
        c.etc = !!gl.getExtension('WEBGL_compressed_texture_etc');
        c.parallelCompile = !!gl.getExtension('KHR_parallel_shader_compile');
        c.highp = (function () { var f = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT); return !!(f && f.precision > 0); })();
      } catch (e) { /* partial */ }
      if (performance && performance.memory) c.heapLimitMB = Math.round(performance.memory.jsHeapSizeLimit / 1048576);
      c.deviceMemoryGB = navigator.deviceMemory || null;
      return c;
    }
  };

  /* ---------------------------------------------------------------- performance manager
   * Cheap per frame (one add); judged once a second. A window under 54 fps (or a slow 95th-ish frame) is "bad",
   * over 58.5 fps with no frame over 22 ms is "good". Two bad windows in a row drop the scale one step (0.05 when
   * close, 0.1 when far off); eight good windows in a row raise it one step. After any change: 6 s cooldown. A step
   * that was dropped from is only retried after twice the wait (it doubles each time it fails, to 120 s), so the
   * scale never ping-pongs. Windows with a single stall over 250 ms (a room switching on, a compile) are ignored.
   */
  function XboxPerformanceManager(profile, apply) {
    this.min = profile.scale[1]; this.max = profile.scale[2]; this.scale = profile.scale[0];
    this.apply = apply; this.n = 0; this.t = 0; this.worst = 0; this.slow = 0;
    this.bad = 0; this.good = 0; this.cool = 0; this.retry = {}; this.fps = 0; this.ms = 0; this.changes = 0; this.paused = false;
  }
  XboxPerformanceManager.prototype.tick = function (dt, now) {
    if (this.paused || !(dt > 0)) return;
    this.n++; this.t += dt; if (dt > this.worst) this.worst = dt; if (dt > 1 / 45) this.slow++;
    if (this.t < 1) return;
    var fps = this.n / this.t, stall = this.worst > 0.25, slowShare = this.slow / this.n;
    this.fps = fps; this.ms = 1000 * this.t / this.n;
    this.n = 0; this.t = 0; this.worst = 0; this.slow = 0;
    if (stall || now < this.cool) return;
    if (fps < 54 || slowShare > 0.12) { this.good = 0; if (++this.bad >= 2) this.step(fps < 45 ? -0.1 : -0.05, now); }
    else if (fps > 58.5 && slowShare < 0.02) { this.bad = 0; if (++this.good >= 8) this.step(0.05, now); }
    else { this.bad = 0; this.good = 0; }
  };
  XboxPerformanceManager.prototype.step = function (d, now) {
    var s = Math.round(Math.min(this.max, Math.max(this.min, this.scale + d)) * 100) / 100;
    this.bad = 0; this.good = 0;
    if (s === this.scale) return;
    var key = s.toFixed(2);
    if (d > 0) { var r = this.retry[key]; if (r && now < r.at) return; }
    else { var k0 = this.scale.toFixed(2), r0 = this.retry[k0] || { wait: 15 }; r0.wait = Math.min(120, r0.wait * 2); r0.at = now + r0.wait; this.retry[k0] = r0; }
    this.scale = s; this.changes++; this.cool = now + 6;
    this.apply(s);
  };

  /* ---------------------------------------------------------------- diagnostics overlay (off by default) */
  var XboxDiagnostics = {
    el: null, on: false, last: 0,
    toggle: function (v) {
      this.on = typeof v === 'boolean' ? v : !this.on;
      if (this.on && !this.el) {
        this.el = document.createElement('pre');
        this.el.style.cssText = 'position:fixed;left:12px;top:12px;z-index:1000;margin:0;padding:10px 12px;background:rgba(0,0,0,.72);color:#bff5a8;font:13px/1.35 ui-monospace,Consolas,monospace;pointer-events:none;white-space:pre';
        document.body.appendChild(this.el);
      }
      if (this.el) this.el.style.display = this.on ? 'block' : 'none';
    },
    // twice a second; the game resets renderer.info at the start of each frame and counts the whole frame (post passes
    // included), so the numbers read between frames are the last frame's
    update: function (now, renderer, P) {
      if (!this.on || now - this.last < 0.5) return;
      this.last = now;
      var I = renderer.info, calls = I.render.calls, tris = I.render.triangles;
      var D = P.state, pm = P.perf, c = P.caps || {};
      this.el.textContent =
        'platform   ' + P.platform() + (D.active ? '  (Xbox mode ON)' : '') + '\n' +
        'detection  ' + D.source + '  [ua ' + (D.signals.ua ? 'yes' : 'no') + ', input emulation ' + (D.signals.emu ? 'yes' : 'no') + ', mouse ' + (D.signals.mouse ? 'yes' : 'no') + ']\n' +
        'profile    ' + (D.active ? XboxQualityManager.profile().label : '(not Xbox)') + '\n' +
        'fps        ' + (pm ? pm.fps.toFixed(1) : '-') + '   frame ' + (pm ? pm.ms.toFixed(1) : '-') + ' ms\n' +
        'scale      ' + (pm ? pm.scale.toFixed(2) + ' (' + pm.min + '-' + pm.max + ', ' + pm.changes + ' changes)' : '-') + '   pixel ratio ' + renderer.getPixelRatio().toFixed(2) + '\n' +
        'draw calls ' + Math.round(calls) + '   triangles ' + Math.round(tris) + '\n' +
        'geometries ' + I.memory.geometries + '   textures ' + I.memory.textures + '   programs ' + (I.programs ? I.programs.length : '-') + '\n' +
        'gpu        ' + (c.renderer || '?') + '\n' +
        'webgl2 ' + (c.webgl2 ? 'yes' : 'NO') + '  max texture ' + (c.maxTexture || '?') + '  float targets ' + (c.floatTargets ? 'yes' : 'no') + '  parallel compile ' + (c.parallelCompile ? 'yes' : 'no') + (c.heapLimitMB ? '  heap limit ' + c.heapLimitMB + ' MB' : '');
    }
  };

  /* ---------------------------------------------------------------- platform manager (the one entry point) */
  var state = XboxModeDetector.detect();
  var UniversalPlatformManager = {
    state: state,
    active: state.active,
    perf: null, caps: null, renderer: null, onResize: null,
    isXbox: function () { return this.active; },
    platform: function () {
      if (this.active) return 'xbox';
      var ua = navigator.userAgent || '';
      if (/OculusBrowser|Quest|Pico|Wolvic/i.test(ua)) return 'vr';
      if (window.matchMedia && matchMedia('(pointer: coarse)').matches) return 'mobile';
      return 'pc';
    },
    profileName: function () { return this.active ? XboxQualityManager.name() : null; },
    profile: function () { return this.active ? XboxQualityManager.profile() : null; },
    flags: function (opt) { return this.active ? XboxQualityManager.flags(opt) : ''; },
    contextOptions: function () { return this.active ? XboxRendererConfig.contextOptions() : null; },
    // after the game's renderer exists (Xbox mode only): snapshot it, set the profile's start scale, start the controller
    attach: function (renderer, onResize) {
      this.renderer = renderer;                       // kept on every platform for the optional overlay only
      if (!this.active) return;
      this.onResize = onResize;
      try { this.caps = XboxRendererConfig.caps(renderer); } catch (e) { this.caps = {}; }
      var self = this, base = Math.max(1, Math.min(window.devicePixelRatio || 1, 1));   // TV output: the window's own pixels
      this.base = base;
      XboxRendererConfig.snapshot(renderer);
      this.perf = new XboxPerformanceManager(XboxQualityManager.profile(), function (s) { XboxRendererConfig.apply(self.renderer, self.base * s, self.onResize); });
      XboxRendererConfig.apply(renderer, base * this.perf.scale, onResize);
    },
    // per frame (Xbox mode only): one add in the controller, the overlay twice a second
    frame: function (dt, now, presenting) {
      if (XboxDiagnostics.on && this.renderer) XboxDiagnostics.update(now, this.renderer, this);   // only when asked for
      if (!this.active || presenting) return;
      if (this.perf) this.perf.tick(dt, now);
    },
    // leave Xbox mode live (renderer part; the load-time profile switches go on the next load)
    deactivate: function () {
      if (!this.active) return;
      if (this.perf) this.perf.paused = true;
      if (this.renderer) XboxRendererConfig.restore(this.renderer, this.onResize);
      this.perf = null; this.active = false;
    },
    // 2.88 device-first loading: the title's device card decides this load's mode before the game script runs
    // (?xbox=on|off in the address still wins). Only before the game module has started.
    choose: function (on) {
      var q = qp('xbox'); if (q === 'on' || q === 'off') return this.active;
      on = !!on; this.active = on; state.active = on;
      state.source = on ? (state.detected === 'none' ? 'picked on the title' : 'picked (also ' + state.detected + ')') : (state.detected === 'none' ? 'not an Xbox' : 'picked another device (' + state.detected + ')');
      return on;
    },
    // classic fallback (see SAFE): the record when the Xbox pick goes to index-xbox.html, else null. ver = this page's
    // update tag: a record from another update is cleared (the new version gets another try). ?xboxnew / ?xboxclassic force.
    classic: function (ver) {
      if (qp('xboxnew')) return null;
      if (qp('xboxclassic')) return { forced: true };
      var r = null; try { r = JSON.parse(lsGet(KEY_CLASSIC) || 'null'); } catch (e) { r = null; }
      if (!r || typeof r !== 'object') return null;
      if (!r.ver && ver) { r.ver = ver; lsSet(KEY_CLASSIC, JSON.stringify(r)); }
      else if (r.ver && ver && r.ver !== ver) { lsSet(KEY_CLASSIC, null); lsSet(KEY_RUN, null); return null; }
      return r;
    },
    // a crash the game saw itself (graphics reset, then a reload): one ladder step and the crash run, as a crashed visit
    crashed: function (why) {
      try {
        var t = document.getElementById('verTag'), lv = parseInt(lsGet(KEY_SAFE) || '0', 10) || 0;
        lsSet(KEY_SAFE, String(safeCrash(lv, why, t ? String(t.textContent || '').trim() : '')));
      } catch (e) { /* storage off */ }
    },
    setMode: function (v) { XboxModeDetector.setChoice(v); },
    nextProfile: function () { return XboxQualityManager.next(); },
    diagnostics: XboxDiagnostics,
    XboxModeDetector: XboxModeDetector, XboxQualityManager: XboxQualityManager, XboxRendererConfig: XboxRendererConfig,
    XboxPerformanceManager: XboxPerformanceManager, XboxDiagnostics: XboxDiagnostics
  };
  // the overlay can be asked for on any platform (it reads the renderer only); Xbox controls stay Xbox-only
  if (qp('xboxdiag')) setTimeout(function () { XboxDiagnostics.toggle(true); }, 0);
  window.addEventListener('keydown', function (e) { if (e.ctrlKey && e.shiftKey && e.code === 'KeyD') { XboxDiagnostics.toggle(); e.preventDefault(); } });
  window.CQCXbox = UniversalPlatformManager;
})();
