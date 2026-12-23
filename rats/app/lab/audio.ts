/** Every sound on a button, and offline renders for measuring (window.renderScene, used by tools/soundcheck.mjs). */
import * as THREE from 'three';
import { Ambience } from '../src/audio/ambience';
import { createAudio } from '../src/audio/audio';
import { buildGraph } from '../src/audio/graph';
import { volumeGain, type BedName } from '../src/audio/mix';
import { leadIn, Voices } from '../src/audio/voices';
import { makeBus } from '../src/core/bus';
import { HOUR, type GameState, type SoundEvent, type SurfaceKind } from '../src/core/types';

const CAGE: [number, number, number] = [-2.54, 0.9, 0.45];
const state = { seed: 1, time: { bio: 20 * HOUR, speed: 1, savedAt: 0 }, room: { lamps: {}, curtains: 1 }, settings: { volume: 0.8, muted: false } } as unknown as GameState;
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
  ...(['chew', 'brux', 'lap', 'scratch', 'dig', 'sniff'] as const).map((s): [string, Cue, number] => [s, [s, 1], 200]),
  ['drink', ['bottle', 1], 155], ['wheel slow', ['wheel', 0.5], 120], ['wheel fast', ['wheel', 1.6], 120],
  ['land hard', ['land', 1, 'plastic']], ['land soft', ['land', 1, 'fabric']], ['rustle', ['rustle', 1]], ['cloth', ['rustle', 1, 'fabric']], ['treat', ['treat', 1]],
  ['lever', ['lever', 1]], ['door', ['door', 1]], ['clicker', ['clicker', 1]], ['pour', ['pour', 1]], ['footfall', ['footfall', 1, 'floor']], ['footfall rug', ['footfall', 1, 'rug']],
  ['switch', ['switch', 1]], ['curtain', ['curtain', 1]], ['key', ['key', 1]], ['chime', ['chime', 1]], ['coin', ['coin', 1]], ['birth', ['birth', 1]],
];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
for (const [text, [id, pitch, surface], every] of cues) {
  const b = document.createElement('button'); b.textContent = text; $('board').append(b);
  b.onclick = () => { const go = () => bus.emit('sound', { id, pos: ['key', 'chime', 'coin'].includes(id) ? null : CAGE, gain: 1, pitch, surface }); go(); if (every) { const t = setInterval(go, every); setTimeout(() => clearInterval(t), 3000); } };
}
const dials = () => { state.time.bio = Number($<HTMLInputElement>('hour').value) * HOUR; $('hourText').textContent = $<HTMLInputElement>('hour').value; stand(Number($<HTMLInputElement>('dist').value)); state.room.curtains = Number($<HTMLInputElement>('curtains').value); };
for (const id of ['hour', 'dist', 'curtains']) $(id).oninput = dials;
dials();

interface Scene { seconds: number; hour: number | null; distance: number; events: { t: number; every?: number; until?: number; id: SoundEvent['id']; pitch?: number; gain?: number; surface?: SurfaceKind; flat?: boolean }[]; phone?: boolean; curtains?: number; test?: 'tone' }
/** Render a scene through the real mixer and return it as base64 16-bit stereo. */
async function renderScene(s: Scene): Promise<string> {
  const sr = 44100, ctx = new OfflineAudioContext(2, s.seconds * sr, sr), g = buildGraph(ctx, !!s.phone);
  g.volume.gain.value = volumeGain(0.8, false);
  const get = async (n: string) => ctx.decodeAudioData(await (await fetch(`/assets/sfx/${n}.mp3`)).arrayBuffer());
  if (s.test) { const o = new OscillatorNode(ctx, { frequency: 1000 }), v = new GainNode(ctx, { gain: 0.01 }); o.connect(v).connect(g.flat); o.start(); }
  const buffer = await get('sfx'), v = new Voices(g, buffer, leadIn(buffer), 18, 8);
  const w = new THREE.Vector3(CAGE[0] + s.distance, CAGE[1], CAGE[2]), l = ctx.listener;
  l.positionX.value = w.x; l.positionY.value = w.y; l.positionZ.value = w.z; l.forwardX.value = -1; l.forwardZ.value = 0; v.lx = w.x; v.ly = w.y; v.lz = w.z;
  const st = { ...state, time: { ...state.time, bio: (s.hour ?? 0) * HOUR }, room: { ...state.room, curtains: s.curtains ?? 1 } };
  const amb = s.hour === null ? null : new Ambience(g, async (n: BedName) => beds[n]);
  const beds = s.hour === null ? {} as Record<BedName, AudioBuffer> : { day: await get('day'), evening: await get('evening'), street: await get('street'), rain: await get('rain') };
  let peak = 0;
  const due = s.events.map((e) => e.t);
  for (let t = 128 * 6; t < s.seconds * sr; t += 128 * 6) void ctx.suspend(t / sr).then(() => {
    s.events.forEach((e, i) => { if (t / sr >= due[i]! && t / sr <= (e.until ?? 1e9)) { due[i] = e.every ? due[i]! + e.every : 1e9; v.play({ id: e.id, pos: e.flat ? null : CAGE, gain: e.gain ?? 1, pitch: e.pitch ?? 1, surface: e.surface }); } });
    v.update(); amb?.update(st); peak = Math.max(peak, v.active);
    // Let promises of the beds settle before time goes on.
    setTimeout(() => void ctx.resume(), t < 128 * 60 ? 5 : 0);
  });
  const out = await ctx.startRendering(), a = out.getChannelData(0), b = out.getChannelData(1), pcm = new Int16Array(a.length * 2);
  for (let i = 0; i < a.length; i++) { pcm[2 * i] = Math.max(-1, Math.min(1, a[i]!)) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, b[i]!)) * 32767; }
  const u = new Uint8Array(pcm.buffer); let str = '';
  for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768));
  console.log('voices', peak);
  return btoa(str);
}
Object.assign(window, { renderScene, ready: true });
