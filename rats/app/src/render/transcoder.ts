import type { WebGLRenderer } from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

let loader: KTX2Loader | null = null,
  users = 0;

/** Turns packed textures into what this graphics chip reads. Room and rats share one, so that its workers are started only once. */
export function transcoder(renderer: WebGLRenderer): KTX2Loader {
  if (!loader) {
    loader = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}assets/room/basis/`).detectSupport(renderer);
    void loader.init(); // its own files are on their way before the first texture is
  }
  return loader;
}

/**
 * Keeps the workers until the function that is given back is called. When the last who needs them has done so they go. (Stopped any earlier,
 * they would never answer whoever still waits for a texture.)
 */
export function holdTranscoder(): () => void {
  users++;
  return () => {
    if (--users) return;
    loader?.dispose();
    loader = null;
  };
}
