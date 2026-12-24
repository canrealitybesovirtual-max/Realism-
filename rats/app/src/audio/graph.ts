/** Buses every sound runs through: dry + small-room reverb -> gentle compressor -> volume -> safety limiter -> speakers. */
export interface Graph {
  ctx: BaseAudioContext;
  /** Positioned, already panned sound. */ dry: AudioNode;
  /** Un-panned copy of positioned sound for the room's answer. */ wet: AudioNode;
  /** Interface sounds. */ flat: AudioNode;
  /** Ambience, straight in. */ bed: AudioNode;
  volume: GainNode;
  hrtf: boolean;
}

/** Sources are at full level at this distance and fall off as 1/d beyond it (leaning in to the cage brings them up about 10 dB). */
export const REF = 0.3;

/**
 * A furnished 4.6 x 3.5 x 3.4 m bedroom with a rug, bed and heavy curtains: reverberation time about 0.38 s in the low mids and half that up high,
 * a few distinct first reflections. Unit energy, so the send level alone sets how much room is heard.
 */
export function roomImpulse(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate,
    n = Math.floor(0.42 * sr),
    buf = ctx.createBuffer(2, n, sr);
  let seed = 7;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  let energy = 0;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0,
      hp = 0,
      last = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr,
        cut = 6500 * Math.exp(-t / 0.13) + 700,
        k = 1 - Math.exp((-2 * Math.PI * cut) / sr);
      const x = t < 0.006 ? 0 : rnd() * Math.exp((-6.9 * t) / 0.38) * Math.min(1, (t - 0.006) / 0.012);
      lp += k * (x - lp);
      hp = 0.985 * (hp + lp - last);
      last = lp;
      d[i] = hp;
    }
    for (const [ms, g] of [
      [5.1, 0.5],
      [8.3, -0.42],
      [10.4, 0.36],
      [13.9, -0.3],
      [19.7, 0.22],
    ] as const)
      d[Math.floor(((ms + c * 0.37 * (ms / 5)) * sr) / 1000)]! += g * 0.35;
    for (let i = 0; i < n; i++) energy += d[i]! * d[i]!;
  }
  const k = 1 / Math.sqrt(energy / 2);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i]! *= k;
  }
  return buf;
}

/** Measured small-signal gain of the two settings used below. */
const MAKEUP_GENTLE = 1.797,
  MAKEUP_LIMIT = 1.2254;

/** Compressors add make-up gain on their own (Web Audio 1.19.4); this takes it back out so levels stay what they were. */
function levelled(
  ctx: BaseAudioContext,
  threshold: number,
  knee: number,
  ratio: number,
  attack: number,
  release: number,
  makeup: number,
): [DynamicsCompressorNode, GainNode] {
  const c = new DynamicsCompressorNode(ctx, { threshold, knee, ratio, attack, release }),
    g = new GainNode(ctx, { gain: 1 / makeup });
  c.connect(g);
  return [c, g];
}

/**
 * Real rats in a real room are so quiet that a laptop's speakers would lose them: everything together is brought up by 10 dB, on a phone by 14.
 * Leaning in to a lively cage then sits near -28 and -24 LUFS: under the usual -24 and -18 for games, because this one is meant to be quiet.
 */
const LIFT = 3.2,
  LIFT_PHONE = 5;

export function buildGraph(ctx: BaseAudioContext, phone: boolean): Graph {
  const mix = new GainNode(ctx),
    wet = new GainNode(ctx, { gain: REF * 0.62 }),
    flat = new GainNode(ctx, { gain: 1 }),
    bed = new GainNode(ctx);
  const verb = new ConvolverNode(ctx, { disableNormalization: true, buffer: roomImpulse(ctx) });
  const [comp, compOut] = levelled(ctx, -20, 14, 3, 0.006, 0.22, MAKEUP_GENTLE),
    volume = new GainNode(ctx, { gain: 0 }),
    [lim, limOut] = levelled(ctx, -4, 3, 20, 0.001, 0.08, MAKEUP_LIMIT);
  flat.connect(mix);
  bed.connect(mix);
  wet.connect(verb).connect(mix);
  mix.connect(comp);
  compOut
    .connect(new GainNode(ctx, { gain: phone ? LIFT_PHONE : LIFT }))
    .connect(volume)
    .connect(lim);
  limOut.connect(ctx.destination);
  return { ctx, dry: mix, wet, flat, bed, volume, hrtf: !phone };
}
