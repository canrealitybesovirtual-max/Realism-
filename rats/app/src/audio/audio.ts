import type * as THREE from 'three';
import type { Audio, Bus, GameState, SoundEvent } from '../core/types';
import { Ambience } from './ambience';
import { Cues } from './cues';
import { buildGraph, REF, type Graph } from './graph';
import { SCREEN } from '../core/tv';
import { volumeGain, type BedName } from './mix';
import { leadIn, Voices } from './voices';

const url = (name: string) => `${import.meta.env.BASE_URL}assets/sfx/${name}.mp3`;
async function bytes(name: string): Promise<ArrayBuffer> {
  const r = await fetch(url(name));
  if (!r.ok) throw new Error(`${name}.mp3: ${r.status}`);
  return r.arrayBuffer();
}

/** Loud enough to follow from the bed, and the rats are still heard over it. */
const TV_LEVEL = 0.6;

/** The world outside has nothing above 9 kHz: kept at 24 kHz it takes half the memory (about 9 MB a recording). */
function decodeSmall(ctx: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  let small: BaseAudioContext = ctx;
  try {
    small = new OfflineAudioContext(2, 1, 24000);
  } catch {
    /* old Safari only knows the common rates */
  }
  return small.decodeAudioData(data);
}

/** All sound in the game: listens to `sound` events, keeps the ears on the camera and the outside on the clock. */
export function createAudio(bus: Bus): Audio {
  const phone = matchMedia('(pointer: coarse)').matches;
  let ctx: AudioContext | null = null,
    graph: Graph | null = null,
    voices: Voices | null = null,
    ambience: Ambience | null = null;
  // Fetch early, decode after the first touch: the file is ready by the time a context may exist.
  let sprite: Promise<ArrayBuffer | null> = bytes('sfx').catch(() => null);
  let volume = -1;
  const cues = new Cues(bus);

  const load = async (c: AudioContext, g: Graph) => {
    const data = (await sprite) ?? (await bytes('sfx').catch(() => null));
    if (!data) {
      sprite = Promise.resolve(null);
      setTimeout(() => void load(c, g), 20000);
      return;
    }
    const buffer = await c.decodeAudioData(data);
    voices = new Voices(g, buffer, leadIn(buffer), phone ? 10 : 18, phone ? 5 : 8);
  };

  let stood = -1,
    lastWake = 0;
  const wake = () => {
    if (!ctx || ctx.state === 'closed' || document.hidden) return;
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => undefined);
      return;
    }
    // iPhones can come back "running" with a clock that stands still (WebKit 263627): stopping it and starting it again is the cure.
    const now = performance.now();
    if (now - lastWake < 500) return;
    lastWake = now;
    if (ctx.currentTime === stood) {
      const c = ctx;
      void c
        .suspend()
        .then(() => c.resume())
        .catch(() => undefined);
    }
    stood = ctx.currentTime;
  };
  const sleep = () => {
    stood = -1;
    void ctx?.suspend().catch(() => undefined);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sleep();
    else wake();
  });
  addEventListener('pageshow', wake);
  // Phones take the sound away for calls, headphones and other apps; the next touch brings it back. A finger counts when it is lifted, a mouse when it is pressed.
  for (const k of ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const) addEventListener(k, wake, { passive: true, capture: true });

  bus.on('sound', (e: SoundEvent) => {
    if (voices && ctx!.state === 'running' && volume > 0) voices.play(e);
  });

  return {
    unlock() {
      if (ctx) {
        wake();
        return;
      }
      // Some embedded browsers have no sound at all: the room is silent there, and everything else goes on.
      if (typeof AudioContext === 'undefined') return;
      ctx = new AudioContext({ latencyHint: 'interactive' });
      graph = buildGraph(ctx, phone);
      ambience = new Ambience(graph, async (n: BedName) => decodeSmall(ctx!, await bytes(n)));
      void load(ctx, graph);
      wake();
    },
    hearTv(v) {
      if (!ctx || !graph) return;
      // Small speakers behind a flat panel: no bass, no air, and a room that answers.
      const from = ctx.createMediaElementSource(v),
        low = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 170 }),
        high = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 6500 }),
        level = new GainNode(ctx, { gain: TV_LEVEL }),
        at = new PannerNode(ctx, {
          panningModel: graph.hrtf ? 'HRTF' : 'equalpower',
          distanceModel: 'inverse',
          refDistance: REF,
          maxDistance: 50,
          positionX: SCREEN.x,
          positionY: SCREEN.y - SCREEN.h / 2,
          positionZ: SCREEN.z,
        });
      from.connect(low).connect(high).connect(level);
      level.connect(at).connect(graph.dry);
      level.connect(graph.wet);
    },
    update(dt: number, camera: THREE.Camera, state: GameState) {
      cues.update(dt, state);
      if (!ctx || !graph || ctx.state !== 'running') return;
      const v = volumeGain(state.settings.volume, state.settings.muted);
      if (v !== volume) {
        graph.volume.gain.setTargetAtTime(v, ctx.currentTime, volume < 0 ? 0.4 : 0.03);
        volume = v;
      }
      if (voices) voices.items = state.items;
      hear(ctx.listener, camera, voices);
      ambience!.update(state);
      voices?.update();
    },
  };
}

/** Ears where the camera is. Older browsers only have the setter methods. */
function hear(l: AudioListener, camera: THREE.Camera, voices: Voices | null): void {
  const m = camera.matrixWorld.elements,
    x = m[12]!,
    y = m[13]!,
    z = m[14]!,
    fx = -m[8]!,
    fy = -m[9]!,
    fz = -m[10]!,
    ux = m[4]!,
    uy = m[5]!,
    uz = m[6]!;
  if (voices) {
    voices.lx = x;
    voices.ly = y;
    voices.lz = z;
  }
  if (l.positionX) {
    put(l.positionX, x);
    put(l.positionY, y);
    put(l.positionZ, z);
    put(l.forwardX, fx);
    put(l.forwardY, fy);
    put(l.forwardZ, fz);
    put(l.upX, ux);
    put(l.upY, uy);
    put(l.upZ, uz);
  } else {
    l.setPosition(x, y, z);
    l.setOrientation(fx, fy, fz, ux, uy, uz);
  }
}
function put(p: AudioParam, v: number): void {
  if (Math.abs(p.value - v) > 1e-4) p.value = v;
}
