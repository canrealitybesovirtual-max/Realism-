import { bake, T, primBounds, tris } from './_bake.mjs';
const [file, x, y, z, s] = process.argv.slice(2);
const { items } = await bake(file, T(+x, +y, +z, +s));
const f = v => v.map(a => a.toFixed(3)).join(',');
for (const it of items) for (const p of it.m.listPrimitives()) { const b = primBounds(p); console.log(`${(it.n.getName()+'/'+it.m.getName()).padEnd(45)} ${String(p.getMaterial()?.getName()).padEnd(14)} t=${tris(p)} uv=${!!p.getAttribute('TEXCOORD_0')} uv1=${!!p.getAttribute('TEXCOORD_1')} col=${!!p.getAttribute('COLOR_0')} min=${f(b.mn)} max=${f(b.mx)}`); }
