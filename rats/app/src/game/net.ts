/**
 * Files over a poor connection. Everything the game loads goes through `fetch` (three's loaders too), so patience is built in there once:
 * a request that fails, breaks off half way or meets a busy server is tried again, and while the device is offline it waits for the net.
 */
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
  return new Response(new Blob(parts), { status: r.status, statusText: r.statusText, headers: r.headers });
}

/** `heard` is told of every piece that arrives over the net, in bytes. */
export function patientFetch(heard: (bytes: number) => void): void {
  const real = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (/^(blob|data):/.test(url)) return real(input, init);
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
}
