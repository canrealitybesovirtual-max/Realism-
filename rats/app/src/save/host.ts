/** A page shown inside another one (a claude.ai artifact) may not start a download itself; it hands its files to the viewer around it. */
interface Saver {
  save(file: { filename: string; data: Blob }): Promise<unknown>;
}
type Host = { use?(name: 'downloads'): Promise<Saver | null> };

const host = (globalThis as { claude?: Host }).claude;
let saver: Saver | null = null;
// Asked for at the start, because the answer can take a while.
void host?.use?.('downloads').then(
  s => (saver = s),
  () => undefined,
);

/** true: the viewer took the file; false: it could not or was told not to; null: no viewer, download as usual. */
export async function handOver(file: File): Promise<boolean | null> {
  if (!host?.use) return null;
  return saver
    ? saver.save({ filename: file.name, data: file }).then(
        () => true,
        () => false,
      )
    : false;
}
