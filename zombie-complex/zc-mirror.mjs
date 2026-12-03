// PC only: a planar reflection of the floor you stand on (the room drawn again, mirrored about the floor, half
// resolution, oblique near plane so nothing under the floor shows). The level shader uses it on smooth / wet floor
// (puddles, polished vinyl) where it is sharper than the room probe; rough concrete keeps the probe.
import * as THREE from 'three';

export const MIRROR = { uRefl: { value: null }, uReflVP: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uReflY: { value: -1e4 } };

export function createMirror({ renderer, scale = 0.5 }) {
  const sz = new THREE.Vector2(); renderer.getDrawingBufferSize(sz);
  const rt = new THREE.WebGLRenderTarget(Math.max(4, Math.floor(sz.x * scale)), Math.max(4, Math.floor(sz.y * scale)), { type: THREE.HalfFloatType, samples: 0 });
  MIRROR.uRefl.value = rt.texture;
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;   // bound in the mirror's own pass (no feedback loop)
  const cam = new THREE.PerspectiveCamera(), n = new THREE.Vector3(0, 1, 0), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), rq = new THREE.Quaternion();
  function resize() { renderer.getDrawingBufferSize(sz); rt.setSize(Math.max(4, Math.floor(sz.x * scale)), Math.max(4, Math.floor(sz.y * scale))); }
  // render(scene, camera, floorY, hide): hide(true / false) hides what must not be in the mirror (the mirror's own users read MIRROR.uReflOn)
  function render(scene, camera, y, hide) {
    camera.getWorldPosition(pos); if (pos.y < y + 0.05) { MIRROR.uReflOn.value = 0; return; }
    camera.getWorldDirection(dir); camera.getWorldQuaternion(rq); up.set(0, 1, 0).applyQuaternion(rq);
    // reflect the eye, the look target and up about the plane y
    cam.position.set(pos.x, 2 * y - pos.y, pos.z);
    tgt.copy(pos).add(dir); tgt.y = 2 * y - tgt.y; up.y = -up.y;
    cam.up.copy(up); cam.lookAt(tgt);
    cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // oblique near plane = the floor (Lengyel)
    plane.setFromNormalAndCoplanarPoint(n, tgt.set(0, y, 0)); plane.applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = cam.projectionMatrix, e = P.elements;
    q.x = (Math.sign(clip.x) + e[8]) / e[0]; q.y = (Math.sign(clip.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
    clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    MIRROR.uReflVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); MIRROR.uReflY.value = y;
    const prev = renderer.getRenderTarget(), xr = renderer.xr.enabled;
    MIRROR.uReflOn.value = 0; MIRROR.uRefl.value = blank; if (hide) hide(true);
    renderer.xr.enabled = false; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(prev); renderer.xr.enabled = xr; if (hide) hide(false); MIRROR.uRefl.value = rt.texture;
    MIRROR.uReflOn.value = 1;
  }
  return { render, resize, rt };
}
