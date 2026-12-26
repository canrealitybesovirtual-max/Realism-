/**
 * The interface. `createUi` mounts it over the room and returns the `Ui` contract plus what only the page needs:
 * the laptop's place on screen and the look of the walking thumb.
 *
 * Rendering is event driven: `update` compares a handful of numbers each frame and asks for a new pass only when
 * something visible moved (the minute, the tool, an alert...). It allocates nothing while nothing changes.
 */
import { h, render } from 'preact';
import { stageOf } from '../sim/lifecycle';
import { LIVE_SPEED, type AlertKind, type GameState, type LifeStage, type Prompt, type Rat, type RatId, type ToolId, type Ui } from '../core/types';
import './style/tokens.css';
import './style/hud.css';
import './style/panel.css';
import './style/laptop.css';
import './style/apps.css';
import './style/dialogs.css';
import { App, type Actions, type View } from './app';
import { createBack } from './back';
import { keepCard } from './copy';
import type { AppCtx, UiOptions } from './ctx';
import type { Moment } from './dialogs';
import { createGuide } from './guide';
import { newChoices, TOOLS, type Notice } from './hud';
import { createIdleScreen } from './idle';
import { MazeTale } from './mazeTale';
import type { Place } from './nav';
import { pictureOf } from './parts';
import { Tries } from './tries';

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
  /**
   * Projected rectangle of the laptop's screen in page pixels; cheap to call every frame while the camera moves. Small rectangles (phones)
   * are ignored and the laptop fills the page.
   */
  setScreenRect(x: number, y: number, w: number, h: number): void;
  readonly stick: StickVisual;
  /** Counts the pictures drawn on `idleScreen`. */
  readonly idleDrawn: number;
  /** The open laptop fills the page: nothing of the room shows. */
  readonly covers: boolean;
  /** Show the controls over the room. Call once the start screen is gone. */
  begin(): void;
  /** Something was changed outside the bus (a loaded save): show everything again. */
  refresh(): void;
  dispose(): void;
}

const LARGE = 1.18,
  /** Pixels of height that the buttons round a rat need: on a phone held sideways letters grow only as far as those still fit. */ ROOMY = 330,
  FADE_AFTER = 4.5,
  /** Seconds a line stays: the answer to a press goes sooner than news. */ SAID_FOR = 4,
  NOTICE_FOR = 7,
  MAX_NOTICES = 3,
  PHOTO_EVERY = 3,
  /** So long a birth can be watched before the page about it comes. */ WATCHED_FOR = 20;

/** The way up one level that a page of the laptop itself shows. */
const UP = '.win > header > .iconbtn[aria-label="Back"]';

export function createUi(o: UiOptions): GameUi {
  const el = document.createElement('div');
  el.className = 'sh';
  o.root.appendChild(el);
  const stickEl = document.createElement('div');
  stickEl.className = 'stick';
  stickEl.hidden = true;
  stickEl.innerHTML = '<i></i>';
  const app = document.createElement('div');
  app.className = 'mount';
  el.append(stickEl, app);

  const idle = createIdleScreen(),
    guide = createGuide();
  const v: View = {
    touch: matchMedia('(pointer: coarse)').matches,
    small: false,
    narrow: false,
    low: false,
    mode: 'intro',
    pop: '',
    maze: { running: null, since: 0, at: null, tale: new MazeTale() },
    started: false,
    laptop: false,
    place: null,
    rat: null,
    card: false,
    tool: 'hand',
    dot: false,
    prompts: [],
    notices: [],
    hint: null,
    ask: null,
    moment: null,
  };
  const moments: Moment[] = [];
  let dirty = true,
    docked = 0,
    noticeId = 0,
    calm = 0,
    idleOn = false,
    whole = false,
    /** Larger text: everything is laid out for a smaller page and drawn that much bigger. */
    scale = 1,
    laptopEl: HTMLElement | null = null;
  const rect = { x: 0, y: 0, w: 0, h: 0 };
  const touchUi = () => {
    dirty = true;
  };

  const wake = () => {
    calm = 0;
    if (idleOn) {
      idleOn = false;
      el.classList.remove('idle');
    }
  };

  // ─────────────────────────────── notices, questions, moments
  const notice = (text: string, kind: AlertKind, ratId: RatId | null) => {
    const same = v.notices.find(n => n.text === text);
    if (same) {
      same.age = 0;
      return;
    }
    const n: Notice = { id: ++noticeId, text, kind, ratId, age: 0 };
    // The answer to a press takes the place of the last answer; news waits its turn.
    const kept = kind === 'info' ? v.notices.filter(x => x.kind !== 'info') : v.notices;
    v.notices = [...kept, n].slice(-MAX_NOTICES);
    wake();
    touchUi();
  };
  const dropNotice = (id: number) => {
    v.notices = v.notices.filter(n => n.id !== id);
    touchUi();
  };
  /** Who leans in over the cage sees the pups come: nothing is put in front of that for a while (s left). */
  let watched = 0;
  const nextMoment = () => {
    if (watched > 0 || v.moment || v.ask || !moments.length || !v.started) return;
    v.moment = moments.shift()!;
    document.exitPointerLock?.();
    touchUi();
  };

  // ─────────────────────────────── keepsakes: a recent photo of everyone, so a goodbye is never without one
  const photos = new Map<RatId, { stage: LifeStage; src: string | null }>();
  /** One at a time, the oldest first: theirs is the one that may be needed soonest. */
  const takePhoto = (s: GameState) => {
    let next: Rat | null = null;
    for (const id in s.rats) {
      const r = s.rats[id]!;
      if (photos.get(id)?.stage !== stageOf(r, s.time.bio) && (!next || r.born < next.born)) next = r;
    }
    if (!next) return;
    const id = next.id,
      shot = { stage: stageOf(next, s.time.bio), src: photos.get(id)?.src ?? null };
    photos.set(id, shot);
    // A portrait that fails is asked for again at the next stage of life; the last good one is kept meanwhile.
    o.portrait(id, 320).then(
      src => {
        shot.src = src;
        // It may have been taken just before a goodbye.
        remember(id, src);
      },
      () => {},
    );
  };
  const remember = (id: RatId, src: string) => {
    const m = o.getState().memorials.find(x => x.rat.id === id);
    if (!m || m.photo) return;
    m.photo = src;
    touchUi();
  };
  const keepsake = (id: RatId) => {
    const src = photos.get(id)?.src ?? pictureOf(id);
    if (src) remember(id, src);
    photos.delete(id);
  };

  // ─────────────────────────────── the laptop
  const place = () => {
    if (!laptopEl) return;
    const W = innerWidth,
      H = innerHeight,
      st = laptopEl.style;
    // On a page held upright the screen in the room is a letter box: there a finger gets the whole page to read and press on.
    const real = rect.w >= 680 && rect.h >= 420 && !(v.touch && H > W);
    const x = real ? rect.x : 0,
      y = real ? rect.y : 0,
      w = real ? rect.w : W,
      hh = real ? rect.h : H;
    // Bigger screens get bigger type rather than ever longer lines.
    const zoom = Math.min(1.9, Math.max(1, Math.min(w / 1180, hh / 720)));
    laptopEl.classList.toggle('full', !real);
    whole = !real;
    st.left = `${x / zoom / scale}px`;
    st.top = `${y / zoom / scale}px`;
    st.width = `${w / zoom / scale}px`;
    st.height = `${hh / zoom / scale}px`;
    st.setProperty('zoom', String(zoom));
  };
  const openLaptop = (at?: Place) => {
    if (at) {
      v.place = at;
      touchUi();
    }
    if (v.laptop) return;
    v.laptop = true;
    v.card = false;
    document.exitPointerLock?.();
    wake();
    touchUi();
  };
  const closeLaptop = () => {
    if (!v.laptop) return;
    v.laptop = false;
    v.place = null;
    idleMinute = -1;
    wake();
    touchUi();
  };
  const go = (p: Place | null) => {
    v.place = p;
    // Another page: what the last press answered is read and done with.
    v.notices = v.notices.filter(n => n.kind !== 'info');
    openLaptop();
    touchUi();
  };
  const leaveLaptop = () => {
    closeLaptop();
    if (o.player().mode === 'laptop') o.player().enter('walk');
  };

  const showRat = (id: RatId | null) => {
    if (v.rat === id) return;
    v.rat = id;
    v.card = false;
    lastSelected = id;
    if (o.player().selected !== id) o.player().select(id);
    wake();
    touchUi();
  };
  const ctx: AppCtx = {
    ...o,
    tries: new Tries(),
    get touch() {
      return v.touch;
    },
    live: { bump: touchUi },
    run(result, done) {
      if (result) notice(result, 'info', null);
      // When the deed itself made news this very moment, that says more than our answer.
      else if (done && !v.notices.some(n => n.kind !== 'info' && n.age === 0)) notice(done, 'info', null);
      touchUi();
      return result === null;
    },
    toast: (text, kind = 'info') => notice(text, kind, null),
    ask(d) {
      v.ask = d;
      touchUi();
    },
    openRat(id) {
      if (v.laptop) go({ app: 'rats', id });
      else showRat(id);
    },
    closeLaptop: leaveLaptop,
  };
  const actions: Actions = {
    go,
    closeRat: () => showRat(null),
    openCard(open) {
      v.card = open;
      touchUi();
    },
    setTool,
    setPop(p) {
      v.pop = p;
      touchUi();
    },
    pickRun(k) {
      v.maze.at = k;
      touchUi();
    },
    dropNotice,
    visit(p) {
      // With a rat in both hands one stays where one is.
      if (o.player().enter('laptop')) v.place = p;
      touchUi();
    },
    closeHint: () => guide.close(),
    closeAsk() {
      v.ask = null;
      nextMoment();
      touchUi();
    },
    closeMoment() {
      if (v.moment?.kind === 'death') o.bus.emit('goodbye', { id: v.moment.id });
      v.moment = null;
      nextMoment();
      touchUi();
    },
    dock(px, state) {
      el.dataset.card = state;
      if (px === docked) return;
      docked = px;
      el.style.setProperty('--dock', `${px}px`);
      restStick();
    },
    laptopEl(e) {
      laptopEl = e;
      place();
    },
  };
  function setTool(t: ToolId) {
    o.player().setTool(t);
    wake();
    touchUi();
  }

  // ─────────────────────────────── what the browser tells us
  const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
  let before: Exclude<GameState['time']['speed'], 0> = 10;
  const onKey = (e: KeyboardEvent) => {
    wake();
    if (!v.started || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || v.ask || v.moment) return;
    if (e.key === 'Escape') {
      if (v.laptop) {
        // First the way back the page itself shows, then the desktop, then out.
        const up = laptopEl?.querySelector<HTMLElement>(UP);
        if (up) up.click();
        else if (v.place) go(null);
        else leaveLaptop();
      } else if (v.rat && v.card && v.small) actions.openCard(false);
      else if (v.rat) showRat(null);
      else if (v.mode === 'walk' && !document.pointerLockElement) actions.setPop('menu');
      else return;
      e.preventDefault();
      return;
    }
    const s = o.getState();
    if (e.code === 'KeyP' && !e.repeat) {
      if (s.time.speed) {
        before = s.time.speed;
        o.commands.setSpeed(0);
      } else o.commands.setSpeed(before);
      wake();
      touchUi();
      return;
    }
    if (v.laptop) return;
    const t = TOOLS[Number(e.key) - 1];
    if (t && !e.repeat) setTool(t.id);
  };
  const onPointer = (e: PointerEvent) => {
    if (e.type === 'pointerdown') {
      const touch = e.pointerType === 'touch';
      if (touch !== v.touch) {
        v.touch = touch;
        place();
        restStick();
        touchUi();
      }
    }
    if (e.type === 'pointerdown' || !document.pointerLockElement) wake();
  };
  const onSize = () => {
    scale = o.getState().settings.largeText ? Math.max(1, Math.min(LARGE, innerHeight / ROOMY)) : 1;
    el.style.setProperty('--scale', String(scale));
    const low = innerHeight < 480 * scale && innerWidth > innerHeight,
      narrow = !low && innerWidth < 620 * scale,
      small = narrow || low;
    if (narrow !== v.narrow || low !== v.low) {
      v.narrow = narrow;
      v.low = low;
      v.small = small;
      touchUi();
    }
    place();
    restStick();
  };
  /** The ring waits in its corner, and only while there is somewhere to walk. */
  function restStick() {
    const left = v.touch && o.getState().settings.leftHanded;
    stickEl.hidden = !v.touch || !v.started || v.mode !== 'walk';
    stickEl.style.left = left ? `${innerWidth - 96}px` : '96px';
    stickEl.style.top = `${innerHeight - 104 - docked * scale}px`;
    el.classList.toggle('lefty', left);
  }
  const fontReady = () => {
    idleMinute = -1;
  };
  addEventListener('keydown', onKey);
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });
  addEventListener('resize', onSize);
  void document.fonts
    .load('600 40px Vollkorn')
    .then(() => document.fonts.load('400 20px Commissioner'))
    .then(fontReady, () => {});

  const settings = () => {
    const s = o.getState().settings;
    el.classList.toggle('still', s.reducedMotion);
    onSize();
  };
  const offs = [
    o.bus.on('alert', e => {
      if ((e.kind !== 'birth' || watched > 0) && e.kind !== 'death') notice(e.text, e.kind, e.ratId);
      touchUi();
    }),
    o.bus.on('changed', e => {
      if (e.what === 'settings') settings();
      touchUi();
    }),
    o.bus.on('born', e => {
      moments.push({ kind: 'birth', motherId: e.motherId, ids: [...e.ids] });
      if (v.mode === 'lean' && !v.laptop && o.getState().time.speed <= LIVE_SPEED) watched = WATCHED_FOR;
      nextMoment();
    }),
    o.bus.on('died', e => {
      if (v.rat === e.id) showRat(null);
      keepsake(e.id);
      moments.push({ kind: 'death', id: e.id });
      nextMoment();
    }),
    o.bus.on('rehomed', e => {
      photos.delete(e.id);
      if (v.rat === e.id) showRat(null);
    }),
    o.bus.on('mazeDone', () => {
      v.maze.at = null;
      touchUi();
    }),
    o.bus.on('skill', e => {
      const last = o.minds().lesson?.(e.id)?.last;
      if (last?.trick === e.trick) ctx.tries.note(e.id, last);
      touchUi();
    }),
    o.bus.on('adopted', touchUi),
  ];

  // ─────────────────────────────── the Back button of a phone
  /** What lies over the bare room, counted as Escape would close it. */
  const layers = (): number => {
    if (!v.started) return 0;
    const over = v.laptop ? 1 + +(v.place !== null) + +!!laptopEl?.querySelector(UP) : +(v.mode !== 'walk' && v.mode !== 'intro');
    return over + +(v.rat !== null) + +(v.rat !== null && v.card && v.small) + +(v.pop !== '') + +(v.moment !== null) + +(v.ask !== null);
  };
  const back = createBack(() => {
    if (v.ask) actions.closeAsk();
    else if (v.moment) actions.closeMoment();
    // It means what Escape means, and whoever listens for that knows what lies on top.
    else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  });

  // ─────────────────────────────── per frame: compare, seldom draw
  let minute = -1,
    speed = -1,
    alerts = -1,
    played = 0,
    sinceDraw = 1,
    sincePanel = 0,
    idleMinute = -1,
    idleAlerts = -1,
    sinceIdle = 9,
    /** Only sky on the idle screen: the interface is in front of it. */
    bare = false,
    sincePhoto = 0,
    ran = 0,
    lastSelected: RatId | null = null,
    mode = '';
  const draw = () => {
    dirty = false;
    sinceDraw = 0;
    render(h(App, { v, a: actions, ctx }), app);
  };
  onSize();
  settings();

  return {
    idleScreen: idle.canvas,
    get idleDrawn() {
      return idle.drawn;
    },
    get laptopOpen() {
      return v.laptop;
    },
    get covers() {
      return v.laptop && whole;
    },
    get modal() {
      return v.laptop || v.ask !== null || v.moment !== null;
    },
    openLaptop,
    closeLaptop,
    showRat,
    prompts(list) {
      let same = list.length === v.prompts.length;
      for (let i = 0; same && i < list.length; i++) same = list[i]!.key === v.prompts[i]!.key && list[i]!.text === v.prompts[i]!.text;
      if (same) return;
      // On foot they change with every glance; anywhere else quite other choices mean that something has just ended.
      if (v.mode !== 'walk' && newChoices(v.prompts, list)) wake();
      v.prompts = [...list] as Prompt[];
      touchUi();
    },
    toast(text, kind = 'info') {
      notice(text, kind, null);
    },
    hush(text) {
      for (const n of v.notices) if (n.text === text) dropNotice(n.id);
    },
    away(lines, ratId = null) {
      if (!lines.length) return;
      moments.unshift({ kind: 'away', lines, ratId });
      nextMoment();
    },
    setScreenRect(x, y, w, hh) {
      if (Math.abs(x - rect.x) + Math.abs(y - rect.y) + Math.abs(w - rect.w) + Math.abs(hh - rect.h) < 0.5) return;
      rect.x = x;
      rect.y = y;
      rect.w = w;
      rect.h = hh;
      place();
    },
    stick: {
      radius: 62,
      show(x, y) {
        stickEl.style.left = `${x}px`;
        stickEl.style.top = `${y}px`;
        stickEl.classList.add('on');
        wake();
      },
      knob(dx, dy) {
        calm = 0;
        (stickEl.firstElementChild as HTMLElement).style.transform = `translate(${dx}px,${dy}px)`;
      },
      hide() {
        stickEl.classList.remove('on');
        (stickEl.firstElementChild as HTMLElement).style.transform = '';
        restStick();
      },
    },
    begin() {
      v.started = true;
      restStick();
      wake();
      touchUi();
      nextMoment();
    },
    refresh() {
      photos.clear();
      ctx.tries.clear();
      v.rat = null;
      v.place = null;
      v.notices = [];
      moments.length = watched = 0;
      v.moment = null;
      idleMinute = -1;
      settings();
      touchUi();
    },
    update(dt, s: GameState) {
      const p = o.player();
      played += dt;
      sinceDraw += dt;
      sincePanel += dt;
      sinceIdle += dt;
      sincePhoto += dt;
      if (watched > 0 && (watched -= dt) <= 0) nextMoment();
      const m = Math.floor(s.time.bio / 60);
      if (m !== minute && sinceDraw > (v.laptop ? 0.5 : 0.12)) {
        minute = m;
        dirty = true;
      }
      if (s.time.speed !== speed) {
        speed = s.time.speed;
        dirty = true;
        wake();
      }
      const last = s.alerts.length ? s.alerts[s.alerts.length - 1]!.id : 0;
      if (last !== alerts) {
        alerts = last;
        dirty = true;
      }
      if (p.tool !== v.tool) {
        v.tool = p.tool;
        dirty = true;
        wake();
      }
      if (p.mode !== mode) {
        mode = p.mode;
        v.mode = p.mode;
        v.pop = '';
        el.dataset.mode = mode;
        restStick();
        dirty = true;
        // A page asked for from the room is forgotten when the walk to the laptop is broken off.
        if (mode !== 'laptop' && !v.laptop) v.place = null;
        wake();
      }
      const dot = p.mode === 'walk' && !v.touch && document.pointerLockElement !== null,
        running = p.mode === 'maze' ? o.minds().mazeRat : null;
      if (running !== v.maze.running) {
        v.maze.running = running;
        v.maze.since = ran = 0;
        dirty = true;
        if (running) v.maze.tale.begin(s);
      }
      if (running && s.time.speed) {
        const rt = o.minds().runtimes.get(running);
        if (rt && v.maze.tale.follow(dt, rt.body.pos, rt.act.id)) dirty = true;
        if (Math.floor((ran += dt)) !== v.maze.since) {
          v.maze.since = Math.floor(ran);
          dirty = true;
        }
      }
      if (dot !== v.dot) {
        v.dot = dot;
        dirty = true;
      }
      if (p.selected !== lastSelected) {
        lastSelected = p.selected;
        if (!v.laptop) {
          v.rat = p.selected;
          v.card = false;
          dirty = true;
          wake();
        }
      }
      if (v.rat && !s.rats[v.rat]) {
        v.rat = null;
        dirty = true;
      }
      if (v.rat && !v.laptop && sincePanel > 0.6) {
        sincePanel = 0;
        dirty = true;
      }
      if (v.notices.length)
        for (const n of v.notices) {
          n.age += dt;
          if (n.age > (n.kind === 'info' ? SAID_FOR : NOTICE_FOR) + n.text.length * 0.02) dropNotice(n.id);
        }
      if (v.started && guide.update(dt, s, p, o.minds(), v.touch, v.laptop || v.moment !== null || v.ask !== null || (v.low && v.rat !== null))) {
        v.hint = guide.text;
        dirty = true;
        wake();
      }
      if (v.started && sincePhoto > PHOTO_EVERY) {
        sincePhoto = 0;
        takePhoto(s);
        // On one's feet, between two things to do.
        if (mode === 'walk' && !v.ask && !v.moment && (v.ask = keepCard(ctx, played))) {
          document.exitPointerLock?.();
          dirty = true;
        }
      }
      calm += dt;
      if (guide.pointing || v.pop) calm = 0;
      if (!idleOn && calm > FADE_AFTER && !v.laptop) {
        idleOn = true;
        el.classList.add('idle');
      }
      // The clock on the idle screen goes with the real one; above an hour a minute a new picture now and then is enough.
      if (v.laptop !== bare || (!v.laptop && (m !== idleMinute || alerts !== idleAlerts) && sinceIdle > (s.time.speed > 60 ? 2 : 0.2))) {
        sinceIdle = 0;
        idleMinute = m;
        idleAlerts = alerts;
        bare = v.laptop;
        idle.draw(s, bare);
      }
      if (dirty) draw();
      back.sync(layers());
    },
    dispose() {
      back.dispose();
      for (const f of offs) f();
      removeEventListener('keydown', onKey);
      removeEventListener('pointermove', onPointer);
      removeEventListener('pointerdown', onPointer);
      removeEventListener('resize', onSize);
      render(null, app);
      el.remove();
    },
  };
}
