/** Every sound on a button, and offline renders for measuring (window.renderScene and window.renderTrace, used by tools/soundcheck.mjs). */
import * as THREE from 'three';
import { Ambience } from '../src/audio/ambience';
import { createAudio } from '../src/audio/audio';
import { buildGraph } from '../src/audio/graph';
import { volumeGain, type BedName } from '../src/audio/mix';
import { leadIn, Voices } from '../src/audio/voices';
import { makeBus } from '../src/core/bus';
import { HOUR, type GameState, type SoundEvent, type SurfaceKind } from '../src/core/types';

const CAGE: [number, number, number] = [-2.54, 0.9, 0];
const state = { seed: 1, time: { bio: 20 * HOUR, speed: 1, savedAt: 0 }, room: { lamps: {}, curtains: 1 }, settings: { volume: 0.8, muted: false }, economy: { money: 0 }, items: [] } as unknown as GameState;
const camera = new THREE.PerspectiveCamera();
const stand = (d: number) => { camera.position.set(CAGE[0] + d, CAGE[1], CAGE[2]); camera.lookAt(...CAGE); camera.updateMatrixWorld(); };
stand(1);

const bus = makeBus(), audio = createAudio(bus);
addEventListener('pointerdown', () => audio.unlock());
const loop = () => { audio.update(1 / 60, camera, state); requestAnimationFrame(loop); };
loop();

type Cue = [SoundEvent['id'], number, SurfaceKind?];
const cues: [string, Cue, number?][] = [
  ...(['wire', 'metal', 'plastic', 'wood', 'floor', 'card', 'bedding', 'fabric'] as const).map((s): [string, Cue, number] => [`walk on ${s}`, ['step', 1, s], 90]),
  ['squeak', ['squeak', 1]], ['chirp', ['chirp', 1]], ['pup', ['squeak', 1.5]], ['squeal', ['squeal', 1]], ['sneeze', ['sneeze', 1]],
  ['chew', ['chew', 1.1], 200], ...(['brux', 'lap', 'scratch', 'dig', 'sniff', 'groom'] as const).map((s): [string, Cue, number] => [s, [s, 1], 200]),
  ['gnaw wood', ['gnaw', 1], 200], ['bottle', ['bottle', 1], 700], ['wheel slow', ['wheel', 0.5], 120], ['wheel fast', ['wheel', 1.6], 120],
  ['land hard', ['land', 1, 'plastic']], ['land soft', ['land', 1, 'fabric']], ['rustle', ['rustle', 1]], ['cloth', ['rustle', 1, 'fabric']], ['nest', ['rustle', 1, 'bedding']], ['treat', ['treat', 1]],
  ['lever', ['lever', 1]], ['door', ['door', 1]], ['door shut', ['doorShut', 1]], ['lid open', ['lidOpen', 1]], ['lid shut', ['lidShut', 1]], ['tap on the lid', ['tap', 1]], ['water', ['water', 1]], ['type', ['type', 1]],
  ...(['bedding', 'fabric', 'wood', 'wire', 'metal'] as const).flatMap((s): [string, Cue][] => [[`put on ${s}`, ['place', 1, s]], [`take off ${s}`, ['lift', 1, s]]]), ['clicker', ['clicker', 1]], ['pour', ['pour', 1]], ['footfall', ['footfall', 1, 'floor']], ['footfall rug', ['footfall', 1, 'rug']],
  ['switch', ['switch', 1]], ['curtain', ['curtain', 1]], ['key', ['key', 1]], ['chime', ['chime', 1]], ['coin', ['coin', 1]], ['birth', ['birth', 1]],
];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
for (const [text, [id, pitch, surface], every] of cues) {
  const b = document.createElement('button'); b.textContent = text; $('board').append(b);
  b.onclick = () => { const go = () => bus.emit('sound', { id, pos: ['key', 'type', 'chime', 'coin'].includes(id) ? null : CAGE, gain: 1, pitch, surface }); go(); if (every) { const t = setInterval(go, every); setTimeout(() => clearInterval(t), 3000); } };
}
const dials = () => { state.time.bio = Number($<HTMLInputElement>('hour').value) * HOUR; $('hourText').textContent = $<HTMLInputElement>('hour').value; stand(Number($<HTMLInputElement>('dist').value)); state.room.curtains = Number($<HTMLInputElement>('curtains').value); };
for (const id of ['hour', 'dist', 'curtains']) $(id).oninput = dials;
dials();

type Heard = [t: number, id: SoundEvent['id'], pos: [number, number, number] | null, gain: number, pitch: number, surface: SurfaceKind | null];
/** What the running game really emitted, and where the ears were: [t, position, forward, up] whenever they moved. */
interface Trace { items?: GameState['items']; seconds: number; seed: number; bio0: number; speed: number; curtains: number; ev: Heard[]; cam: number[][]; phone?: boolean; dry?: boolean; }
interface Cued { t: number; every?: number; until?: number; id: SoundEvent['id']; pitch?: number; gain?: number; surface?: SurfaceKind; flat?: boolean; }
interface Scene { seconds: number; hour: number | null; distance: number; events: Cued[]; phone?: boolean; curtains?: number; }

const TICK = 128 * 6;
/** Plays a trace through the real mixer and returns base64 16-bit stereo. `dry` leaves the ambience out. */
async function renderTrace(s: Trace, SR = 44100): Promise<string> {
  const ctx = new OfflineAudioContext(2, Math.ceil(s.seconds * SR), SR), g = buildGraph(ctx, !!s.phone);
  g.volume.gain.value = volumeGain(0.8, false);
  const get = async (n: string) => ctx.decodeAudioData(await (await fetch(`/assets/sfx/${n}.mp3`)).arrayBuffer());
  const buffer = await get('sfx'), v = new Voices(g, buffer, leadIn(buffer), s.phone ? 10 : 18, s.phone ? 5 : 8), l = ctx.listener;
  v.items = s.items ?? [];
  const beds = s.dry ? null : { day: await get('day'), evening: await get('evening'), street: await get('street'), rain: await get('rain') };
  const amb = beds && new Ambience(g, async (n: BedName) => beds[n]);
  const st = { ...state, seed: s.seed, time: { ...state.time, speed: s.speed }, room: { ...state.room, curtains: s.curtains } };
  const ears = (c: number[]) => {
    l.positionX.value = v.lx = c[1]!; l.positionY.value = v.ly = c[2]!; l.positionZ.value = v.lz = c[3]!;
    l.forwardX.value = c[4]!; l.forwardY.value = c[5]!; l.forwardZ.value = c[6]!;
    l.upX.value = c[7]!; l.upY.value = c[8]!; l.upZ.value = c[9]!;
  };
  ears(s.cam[0]!);
  let peak = 0, next = 0, look = 1;
  for (let n = TICK; n < s.seconds * SR; n += TICK) void ctx.suspend(n / SR).then(() => {
    const t = n / SR;
    while (look < s.cam.length && s.cam[look]![0]! <= t) ears(s.cam[look++]!);
    for (; next < s.ev.length && s.ev[next]![0] <= t; next++) {
      const [, id, pos, gain, pitch, surface] = s.ev[next]!;
      v.play({ id, pos, gain, pitch, surface: surface ?? undefined });
    }
    v.update();
    st.time.bio = s.bio0 + t * s.speed;
    amb?.update(st);
    peak = Math.max(peak, v.active);
    // Let the promises of the beds settle before time goes on.
    if (n < TICK * 10) setTimeout(() => void ctx.resume(), 5); else void ctx.resume();
  });
  const out = await ctx.startRendering(), a = out.getChannelData(0), b = out.getChannelData(1), pcm = new Int16Array(a.length * 2);
  for (let i = 0; i < a.length; i++) {
    pcm[2 * i] = Math.max(-1, Math.min(1, a[i]!)) * 32767;
    pcm[2 * i + 1] = Math.max(-1, Math.min(1, b[i]!)) * 32767;
  }
  const u = new Uint8Array(pcm.buffer);
  let str = '';
  for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768));
  console.log('voices', peak);
  return btoa(str);
}
/** A made-up scene, everything at the middle of the cage, heard from `distance` metres in front of it. */
function renderScene(s: Scene): Promise<string> {
  const ev: Heard[] = [];
  for (const e of s.events) {
    for (let t = e.t; t <= Math.min(e.until ?? s.seconds, s.seconds); t += e.every ?? 1e9) ev.push([t, e.id, e.flat ? null : CAGE, e.gain ?? 1, e.pitch ?? 1, e.surface ?? null]);
  }
  ev.sort((a, b) => a[0] - b[0]);
  return renderTrace({
    seconds: s.seconds, seed: 1, bio0: (s.hour ?? 0) * HOUR, speed: 1, curtains: s.curtains ?? 1, ev, phone: s.phone, dry: s.hour === null,
    cam: [[0, CAGE[0] + s.distance, CAGE[1], CAGE[2], -1, 0, 0, 0, 1, 0]],
  });
}
Object.assign(window, { renderScene, renderTrace, state, bus, ready: true });
