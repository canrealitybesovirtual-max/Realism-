/**
 * The interface. `createUi` mounts it over the room and returns the `Ui` contract plus what only the page needs:
 * the laptop's place on screen and the look of the walking thumb.
 *
 * Rendering is event driven: `update` compares a handful of numbers each frame and asks for a new pass only when
 * something visible moved (the minute, the tool, an alert...). It allocates nothing while nothing changes.
 */
import { h, render } from 'preact';
import { stageOf } from '../sim/lifecycle';
import type { AlertKind, GameState, LifeStage, Prompt, RatId, ToolId, Ui } from '../core/types';
import './style/tokens.css';
import './style/hud.css';
import './style/panel.css';
import './style/laptop.css';
import './style/apps.css';
import './style/dialogs.css';
import { App, type Actions, type View } from './app';
import type { AppCtx, UiOptions } from './ctx';
import type { Moment } from './dialogs';
import { createGuide } from './guide';
import { TOOLS, type Notice } from './hud';
import { createIdleScreen } from './idle';
import type { Place } from './nav';

export type { UiOptions } from './ctx';

/** Looks only: the player module reads the touches and tells this where to draw. Page pixels. */
export interface StickVisual {
  /** Thumb landed: the ring moves under it. */
  show(x: number, y: number): void;
  /** Knob offset from the ring's middle, already limited by the caller. `radius` is the drawn ring's. */
  knob(dx: number, dy: number): void;
  hide(): void;
  readonly radius: number;
}
export interface GameUi extends Ui {
  /** Opens the laptop, straight at a page when one is given. */
  openLaptop(at?: Place): void;
  /** Projected rectangle of the laptop's screen in page pixels; cheap to call every frame while the camera moves. Small rectangles (phones) are ignored and the laptop fills the page. */
  setScreenRect(x: number, y: number, w: number, h: number): void;
  readonly stick: StickVisual;
  /** Show the controls over the room. Call once the start screen is gone. */
  begin(): void;
  /** Something was changed outside the bus (a loaded save): show everything again. */
  refresh(): void;
  dispose(): void;
}

const FADE_AFTER = 4.5, NOTICE_FOR = 7, MAX_NOTICES = 3, PHOTO_EVERY = 3;

export function createUi(o: UiOptions): GameUi {
  const el = document.createElement('div');
  el.className = 'sh';
  o.root.appendChild(el);
  const stickEl = document.createElement('div');
  stickEl.className = 'stick'; stickEl.hidden = true; stickEl.innerHTML = '<i></i>';
  const app = document.createElement('div');
  app.className = 'mount';
  el.append(stickEl, app);

  const idle = createIdleScreen(), guide = createGuide();
  const v: View = {
    touch: matchMedia('(pointer: coarse)').matches, narrow: false, started: false, laptop: false, place: null, rat: null,
    tool: 'hand', dot: false, prompts: [], notices: [], hint: null, ask: null, moment: null,
  };
  const moments: Moment[] = [];
  let dirty = true, docked = 0, noticeId = 0, calm = 0, idleOn = false, laptopEl: HTMLElement | null = null;
  const rect = { x: 0, y: 0, w: 0, h: 0 };
  const touchUi = () => { dirty = true; };

  const wake = () => { calm = 0; if (idleOn) { idleOn = false; el.classList.remove('idle'); } };

  // ─────────────────────────────── notices, questions, moments
  const notice = (text: string, kind: AlertKind, ratId: RatId | null) => {
    const same = v.notices.find((n) => n.text === text);
    if (same) { ages.set(same.id, 0); return; }
    const n: Notice = { id: ++noticeId, text, kind, ratId };
    ages.set(n.id, 0);
    v.notices = [...v.notices, n].slice(-MAX_NOTICES);
    wake(); touchUi();
  };
  const ages = new Map<number, number>();
  const dropNotice = (id: number) => { ages.delete(id); v.notices = v.notices.filter((n) => n.id !== id); touchUi(); };
  const nextMoment = () => {
    if (v.moment || v.ask || !moments.length || !v.started) return;
    v.moment = moments.shift()!;
    document.exitPointerLock?.();
    touchUi();
  };

  // ─────────────────────────────── keepsakes: a recent photo of everyone, so a goodbye is never without one
  const photos = new Map<RatId, { stage: LifeStage; src: string | null }>();
  const takePhoto = (s: GameState) => {
    for (const id in s.rats) {
      const stage = stageOf(s.rats[id]!, s.time.bio), have = photos.get(id);
      if (have?.stage === stage) continue;
      const shot = { stage, src: have?.src ?? null };
      photos.set(id, shot);
      // A portrait that fails is asked for again at the next stage of life; the last good one is kept meanwhile.
      o.portrait(id, 320).then((src) => { shot.src = src; }, () => {});
      return;
    }
  };
  const keepsake = (id: RatId) => {
    const m = o.getState().memorials.find((x) => x.rat.id === id), src = photos.get(id)?.src;
    if (m && src) m.photo ??= src;
    photos.delete(id);
  };

  // ─────────────────────────────── the laptop
  const place = () => {
    if (!laptopEl) return;
    const W = innerWidth, H = innerHeight, st = laptopEl.style;
    const real = rect.w >= 680 && rect.h >= 420;
    const x = real ? rect.x : 0, y = real ? rect.y : 0, w = real ? rect.w : W, hh = real ? rect.h : H;
    // Bigger screens get bigger type rather than ever longer lines.
    const zoom = Math.min(1.9, Math.max(1, Math.min(w / 1180, hh / 720)));
    laptopEl.classList.toggle('full', !real);
    st.left = `${x / zoom}px`; st.top = `${y / zoom}px`; st.width = `${w / zoom}px`; st.height = `${hh / zoom}px`;
    st.setProperty('zoom', String(zoom));
  };
  const openLaptop = (at?: Place) => {
    if (at) { v.place = at; touchUi(); }
    if (v.laptop) return;
    v.laptop = true; document.exitPointerLock?.(); wake(); touchUi();
  };
  const closeLaptop = () => {
    if (!v.laptop) return;
    v.laptop = false; v.place = null; idleMinute = -1; wake(); touchUi();
  };
  const go = (p: Place | null) => { v.place = p; openLaptop(); touchUi(); };
  const leaveLaptop = () => { closeLaptop(); if (o.player().mode === 'laptop') o.player().enter('walk'); };

  const showRat = (id: RatId | null) => {
    if (v.rat === id) return;
    v.rat = id; lastSelected = id;
    if (o.player().selected !== id) o.player().select(id);
    wake(); touchUi();
  };
  const ctx: AppCtx = {
    ...o, live: { bump: touchUi },
    run(result, done) {
      if (result) notice(result, 'info', null); else if (done) notice(done, 'info', null);
      touchUi();
      return result === null;
    },
    toast: (text, kind = 'info') => notice(text, kind, null),
    ask(d) { v.ask = d; touchUi(); },
    openRat(id) { if (v.laptop) go({ app: 'rats', id }); else showRat(id); },
    closeLaptop: leaveLaptop,
  };
  const actions: Actions = {
    go, closeRat: () => showRat(null), setTool, dropNotice,
    vet(id) { v.place = { app: 'supplies', page: 'vet', id }; openLaptop(); if (o.player().mode !== 'laptop') o.player().enter('laptop'); },
    closeHint: () => guide.close(),
    closeAsk() { v.ask = null; nextMoment(); touchUi(); },
    closeMoment() { v.moment = null; nextMoment(); touchUi(); },
    dock(px, full) { el.classList.toggle('sheetfull', full); if (px !== docked) { docked = px; el.style.setProperty('--dock', `${px}px`); restStick(); } },
    laptopEl(e) { laptopEl = e; place(); },
  };
  function setTool(t: ToolId) { o.player().setTool(t); wake(); touchUi(); }

  // ─────────────────────────────── what the browser tells us
  const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
  let before: 1 | 60 | 1440 | 10080 = 1;
  const onKey = (e: KeyboardEvent) => {
    if (!v.started || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || v.ask || v.moment) return;
    if (e.key === 'Escape') {
      if (v.laptop) { if (v.place) go(null); else leaveLaptop(); } else if (v.rat) showRat(null); else return;
      e.preventDefault(); return;
    }
    const s = o.getState();
    if (e.code === 'KeyP' && !e.repeat) {
      if (s.time.speed) { before = s.time.speed; o.commands.setSpeed(0); } else o.commands.setSpeed(before);
      wake(); touchUi(); return;
    }
    if (v.laptop) return;
    const t = TOOLS[Number(e.key) - 1];
    if (t && !e.repeat) setTool(t.id);
  };
  const onPointer = (e: PointerEvent) => {
    if (e.type === 'pointerdown') {
      const touch = e.pointerType === 'touch';
      if (touch !== v.touch) { v.touch = touch; stickEl.hidden = !touch || !v.started; restStick(); touchUi(); }
    }
    if (e.type === 'pointerdown' || !document.pointerLockElement) wake();
  };
  const onSize = () => {
    const narrow = innerWidth < 620;
    if (narrow !== v.narrow) { v.narrow = narrow; touchUi(); }
    place(); restStick();
  };
  function restStick() {
    const left = v.touch && o.getState().settings.leftHanded;
    stickEl.style.left = left ? `${innerWidth - 96}px` : '96px'; stickEl.style.top = `${innerHeight - 104 - docked}px`;
    el.classList.toggle('lefty', left);
  }
  const fontReady = () => { idleMinute = -1; };
  addEventListener('keydown', onKey); addEventListener('pointermove', onPointer, { passive: true }); addEventListener('pointerdown', onPointer, { passive: true }); addEventListener('resize', onSize);
  void document.fonts.load("600 40px Vollkorn").then(() => document.fonts.load("400 20px Commissioner")).then(fontReady, () => {});

  const settings = () => { const s = o.getState().settings; el.classList.toggle('still', s.reducedMotion); restStick(); };
  const offs = [
    o.bus.on('alert', (e) => { if (e.kind !== 'birth' && e.kind !== 'death') notice(e.text, e.kind, e.ratId); touchUi(); }),
    o.bus.on('changed', (e) => { if (e.what === 'settings') settings(); touchUi(); }),
    o.bus.on('born', (e) => { moments.push({ kind: 'birth', motherId: e.motherId, ids: [...e.ids] }); nextMoment(); }),
    o.bus.on('died', (e) => { if (v.rat === e.id) showRat(null); keepsake(e.id); moments.push({ kind: 'death', id: e.id }); nextMoment(); }),
    o.bus.on('rehomed', (e) => { photos.delete(e.id); if (v.rat === e.id) showRat(null); }),
    o.bus.on('mazeDone', touchUi), o.bus.on('skill', touchUi), o.bus.on('adopted', touchUi),
  ];

  // ─────────────────────────────── per frame: compare, seldom draw
  let minute = -1, speed = -1, alerts = -1, sinceDraw = 1, sincePanel = 0, idleMinute = -1, sinceIdle = 9, sincePhoto = 0, lastSelected: RatId | null = null, mode = '';
  const draw = () => { dirty = false; sinceDraw = 0; render(h(App, { v, a: actions, ctx }), app); };
  onSize(); settings();

  return {
    idleScreen: idle.canvas,
    get laptopOpen() { return v.laptop; },
    get modal() { return v.laptop || v.ask !== null || v.moment !== null; },
    openLaptop, closeLaptop, showRat,
    prompts(list) {
      let same = list.length === v.prompts.length;
      for (let i = 0; same && i < list.length; i++) same = list[i]!.key === v.prompts[i]!.key && list[i]!.text === v.prompts[i]!.text;
      if (same) return;
      v.prompts = [...list] as Prompt[]; wake(); touchUi();
    },
    toast(text, kind = 'info') { notice(text, kind, null); },
    setScreenRect(x, y, w, hh) {
      if (Math.abs(x - rect.x) + Math.abs(y - rect.y) + Math.abs(w - rect.w) + Math.abs(hh - rect.h) < 0.5) return;
      rect.x = x; rect.y = y; rect.w = w; rect.h = hh; place();
    },
    stick: {
      radius: 62,
      show(x, y) { stickEl.style.left = `${x}px`; stickEl.style.top = `${y}px`; stickEl.classList.add('on'); wake(); },
      knob(dx, dy) { (stickEl.firstElementChild as HTMLElement).style.transform = `translate(${dx}px,${dy}px)`; },
      hide() { stickEl.classList.remove('on'); (stickEl.firstElementChild as HTMLElement).style.transform = ''; restStick(); },
    },
    begin() { v.started = true; stickEl.hidden = !v.touch; wake(); touchUi(); nextMoment(); },
    refresh() { photos.clear(); v.rat = null; v.place = null; v.notices = []; ages.clear(); moments.length = 0; v.moment = null; idleMinute = -1; settings(); touchUi(); },
    update(dt, s: GameState) {
      const p = o.player();
      sinceDraw += dt; sincePanel += dt; sinceIdle += dt; sincePhoto += dt;
      const m = Math.floor(s.time.bio / 60);
      if (m !== minute && sinceDraw > (v.laptop ? 0.5 : 0.12)) { minute = m; dirty = true; }
      if (s.time.speed !== speed) { speed = s.time.speed; dirty = true; wake(); }
      const last = s.alerts.length ? s.alerts[s.alerts.length - 1]!.id : 0;
      if (last !== alerts) { alerts = last; dirty = true; }
      if (p.tool !== v.tool) { v.tool = p.tool; dirty = true; wake(); }
      if (p.mode !== mode) { mode = p.mode; wake(); }
      const dot = p.mode === 'walk' && !v.touch;
      if (dot !== v.dot) { v.dot = dot; dirty = true; }
      if (p.selected !== lastSelected) { lastSelected = p.selected; if (!v.laptop) { v.rat = p.selected; dirty = true; wake(); } }
      if (v.rat && !s.rats[v.rat]) { v.rat = null; dirty = true; }
      if (v.rat && !v.laptop && sincePanel > 0.6) { sincePanel = 0; dirty = true; }
      if (v.notices.length) for (const n of v.notices) { const a = ages.get(n.id)! + dt; if (a > NOTICE_FOR + n.text.length * 0.02) dropNotice(n.id); else ages.set(n.id, a); }
      if (v.started && guide.update(dt, s, p, v.touch, v.laptop || v.moment !== null || v.ask !== null)) { v.hint = guide.text; dirty = true; wake(); }
      if (v.started && sincePhoto > PHOTO_EVERY) { sincePhoto = 0; takePhoto(s); }
      calm += dt;
      if (!idleOn && calm > FADE_AFTER && !v.laptop) { idleOn = true; el.classList.add('idle'); }
      if (!v.laptop && sinceIdle > 1 && (m !== idleMinute || dirty)) { sinceIdle = 0; idleMinute = m; idle.draw(s); }
      if (dirty) draw();
    },
    dispose() {
      for (const f of offs) f();
      removeEventListener('keydown', onKey); removeEventListener('pointermove', onPointer); removeEventListener('pointerdown', onPointer); removeEventListener('resize', onSize);
      render(null, app); el.remove();
    },
  };
}
