/**
 * Files over a poor connection. Everything the game loads goes through `fetch` (three's loaders too), so patience is built in there once:
 * a request that fails, breaks off half way or meets a busy server is tried again, and while the device is offline it waits for the net.
 * The same place unpacks what the build has packed, and hands out what was asked for ahead of time.
 */
import { gunzipSync } from 'three/addons/libs/fflate.module.js';

const PAUSES = [500, 1500, 4000, 8000];

const pause = (ms: number): Promise<void> =>
  new Promise(done => {
    const go = (): void => {
      clearTimeout(timer);
      removeEventListener('online', go);
      done();
    };
    const timer = setTimeout(go, ms);
    addEventListener('online', go);
  });

/** Reads an answer to its end: a line that drops in the middle of a file is a failure like any other. */
async function whole(r: Response, heard: (bytes: number) => void): Promise<Response> {
  const reader = r.body!.getReader(),
    parts: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    heard(value.byteLength);
  }
  return new Response(await unpacked(new Blob(parts)), { status: r.status, statusText: r.statusText, headers: r.headers });
}

/** Hosts send shapes and sounds just as they are, so the build packs them (vite.config.ts). A packed file is known by the mark of gzip. */
async function unpacked(file: Blob): Promise<BodyInit> {
  const mark = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (mark[0] !== 0x1f || mark[1] !== 0x8b) return file;
  // Safari before 16.4 and Firefox before 113 have no unpacker of their own.
  if (typeof DecompressionStream === 'undefined') return gunzipSync(new Uint8Array(await file.arrayBuffer())) as Uint8Array<ArrayBuffer>;
  return file.stream().pipeThrough(new DecompressionStream('gzip'));
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
/** Fetches with patience. Not on the lab pages, which take the browser's own `fetch` as it is. */
let patiently: Fetch | null = null;
/** What was asked for before anybody needs it, by address. */
const early = new Map<string, () => Promise<Response>>();
const address = (url: string): string => {
  try {
    return new URL(url, document.baseURI).href;
  } catch {
    return url; // a page that has no address of its own
  }
};
/** So many files share the line: enough that it never stands still, few enough that they come about in the order they are wanted. */
const LANES = 6;

/**
 * Fetches files that are sure to be wanted, in this order, so that the net is at work while the processor builds something else. The first
 * is the one nothing can begin without: the others wait until it is in. Each goes to the first who asks for it; one that is asked for
 * before its turn is fetched at once.
 */
export function ahead(urls: readonly string[]): void {
  const get = patiently;
  if (!get) return;
  const queue = urls.map(url => {
    let file: Promise<Response> | null = null;
    // One that failed is asked for anew by whoever comes for it: the net may be back by then.
    const start = (): Promise<Response> => (file ??= get(url).catch(e => ((file = null), Promise.reject(e))));
    early.set(address(url), start);
    return start;
  });
  const next = async (): Promise<void> => {
    const start = queue.shift();
    // Whoever comes for the file hears of what went wrong.
    if (start) await start().catch(() => undefined);
  };
  const lane = async (): Promise<void> => {
    while (queue.length) await next();
  };
  void next().then(() => {
    for (let i = 0; i < LANES; i++) void lane();
  });
}

/** `heard` is told of every piece that arrives over the net, in bytes. */
export function patientFetch(heard: (bytes: number) => void): void {
  const real = globalThis.fetch.bind(globalThis);
  const patient: Fetch = async (input, init) => {
    for (let n = 0; ; n++) {
      try {
        const r = await real(input, init);
        if (r.status >= 500 && n < PAUSES.length) throw new Error(`${r.status}`);
        if (!r.ok || !r.body) return r;
        return await whole(r, heard);
      } catch (e) {
        if (n >= PAUSES.length || (e as Error).name === 'AbortError') throw e;
        await pause(PAUSES[n]!);
      }
    }
  };
  patiently = patient;
  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (/^(blob|data):/.test(url)) return real(input, init);
    const start = early.get(address(url));
    if (!start) return patient(input, init);
    early.delete(address(url));
    return start();
  };
}
