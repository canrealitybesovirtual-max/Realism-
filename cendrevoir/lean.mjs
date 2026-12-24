// Cendrevoir: what the GPU has need not be kept twice. A phone's page is thrown out at a few hundred megabytes, and every painted
// atlas and every mesh stood in main memory as well. sent(texture): a canvas painted once is let go when it has been uploaded;
// shed(geometry, names): the same for a mesh's arrays that nothing reads again. (Never for a canvas that is painted again later,
// or arrays something asks for: rays and surfaces read positions, the town seen from the hill its own normals and colours.)
// With no copy left a lost picture (a phone puts the browser to sleep) cannot be sent again: guard() saves and loads the page anew.
export const sent = t => { t.onUpdate = () => { t.onUpdate = null; const c = t.image; if (c?.getContext) c.width = c.height = 1; }; return t; };
export const shed = (g, names) => { for (const k of names) g.attributes[k]?.onUpload(function () { this.array = null; }); return g; };
export function guard(canvas, save) { canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); save(); }); canvas.addEventListener('webglcontextrestored', () => location.reload()); }
