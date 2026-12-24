// Stand-in for the mirrors' geometry until the modelled bodies are merged: rounded rectangles where the glasses are.
// mirrorParts(model, spec) -> [{ name, c, u, v, n, w, h, geo, body }]: centre of the glass (model frame), its axes
// (u: along the width, toward the car's left; v: up; n: toward the rear), its size, its face (position, normal,
// uv = metres from c along u and v) and what stands round it (null: the model has the housing).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mirrorParts(model, spec) {
  return spec.map(m => {
    const c = new THREE.Vector3(...m.c), u = new THREE.Vector3(1, 0, 0), v = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(0, 0, -1), w = m.w, h = m.h, r = m.r;
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    const geo = new THREE.ShapeGeometry(s, 6).rotateY(Math.PI), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
    geo.translate(c.x, c.y, c.z);
    const box = m.housing && new THREE.BoxGeometry(w + 0.014, h + 0.014, 0.024).translate(c.x, c.y, c.z + 0.0125), stem = m.housing && new THREE.BoxGeometry(0.018, 0.06, 0.018).translate(c.x, c.y + h / 2 + 0.03, c.z + 0.03);
    return { name: m.name, c, u, v, n, w, h, geo, body: m.housing ? mergeGeometries([box, stem]) : null };
  });
}

// what stands round the glasses, as one mesh
export function mirrorBody(parts) {
  const mesh = new THREE.Mesh(mergeGeometries(parts.map(p => p.body)), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 }));
  mesh.name = 'mirror-bodies'; mesh.receiveShadow = true; return mesh;
}
