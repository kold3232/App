import {
  CanvasTexture, Color, DirectionalLight, Euler, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, Plane,
  PlaneGeometry, Quaternion, SRGBColorSpace, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { calm, clamp, lerp, makeStage, rand, small, smooth } from './stage.js';
import { matte } from './tools.js';
import * as sound from './sound.js';

/** A floor that has come up. Press the tiles down and the pattern appears. */
export function makeLoose(canvas, { onChange }) {
  const stage = makeStage(canvas, { fov: 28, env: 0.3 });
  const { scene, camera } = stage;
  const sun = new DirectionalLight('#fff3dc', 2.6);
  sun.position.set(-9, 13, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 45 });
  sun.shadow.bias = -0.0008;
  scene.add(sun, new HemisphereLight('#ffffff', '#6a7fc0', 0.7));
  const bed = new Mesh(new PlaneGeometry(80, 60), matte('#8f8b86', 1));
  bed.rotation.x = -Math.PI / 2;
  bed.position.y = -0.13;
  bed.receiveShadow = true;
  scene.add(bed);

  const geo = new RoundedBoxGeometry(0.965, 0.2, 0.965, 3, 0.035);
  // Only the glazed face carries the pattern; the sides sample plain white.
  const nrm = geo.getAttribute('normal');
  const p = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    if (nrm.getY(i) > 0.5) uv.setXY(i, p.getX(i) / 0.98 + 0.5, p.getZ(i) / 0.98 + 0.5);
    else uv.setXY(i, 0.5, 0.012);
  }
  const mat = new MeshPhysicalMaterial({ map: glaze(), roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.3 });

  let mesh = null;
  let tiles = [];
  let cols = 0;
  let rows = 0;
  let fixed = false;
  let left = 0;
  let wave = null;
  const upset = (o, first) => {
    o.down = false;
    o.y = first ? rand(0.12, 0.55) : o.y;
    o.ty = rand(0.12, 0.6);
    o.rx = rand(-0.42, 0.42);
    o.rz = rand(-0.42, 0.42);
    o.ry = rand(-0.75, 0.75);
    o.dx = rand(-0.1, 0.1);
    o.dz = rand(-0.1, 0.1);
    o.k = first ? 1 : o.k;
  };
  function lay() {
    if (mesh) {
      scene.remove(mesh);
      mesh.dispose();
    }
    tiles = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const o = { i, j, x: i - (cols - 1) / 2, z: j - (rows - 1) / 2, y: 0, vy: 0, k: 0, vk: 0, down: true, ty: 0, rx: 0, ry: 0, rz: 0, dx: 0, dz: 0, turn: ((i % 2 ? (j % 2 ? 2 : 3) : (j % 2 ? 1 : 0)) * Math.PI) / 2 };
      if (!fixed && Math.random() < 0.8) upset(o, true);
      tiles.push(o);
    }
    left = tiles.filter((o) => !o.down).length;
    look();
    mesh = new InstancedMesh(geo, mat, tiles.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  // The floor runs past the edges of the screen. Only the tiles somebody can
  // actually reach count towards the job.
  let inView = [];
  const eye = new Vector3();
  function look() {
    camera.updateMatrixWorld();
    inView = tiles.filter((o) => {
      eye.set(o.x, 0, o.z).project(camera);
      return Math.abs(eye.x) < 0.98 && Math.abs(eye.y) < 0.98;
    });
  }
  stage.onResize = (w, h) => {
    const a = w / h;
    // Fewer, larger tiles on a phone, so a thumb can lay a floor.
    const across = a > 1.2 ? 15 : lerp(6.4, 13, clamp((a - 0.45) / 0.75, 0, 1));
    const dist = across / (2 * Math.tan((camera.fov * Math.PI) / 360) * a);
    camera.position.set(0, dist * 0.9, dist * 0.46);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    const c = Math.ceil(across * 0.68) * 2 + 2;
    const r = Math.ceil((across / a) * 0.72) * 2 + 2;
    if (c !== cols || r !== rows) {
      cols = c;
      rows = r;
      lay();
    } else look();
  };

  const plane = new Plane(new Vector3(0, 1, 0), -0.2);
  const hit = new Vector3();
  let lastClick = 0;
  function press(o) {
    if (o.down) return;
    o.down = true;
    o.vy = -5;
    left--;
    if (stage.now - lastClick > 0.035) {
      lastClick = stage.now;
      sound.click(0.8);
    }
  }
  const from = new Vector3();
  let had = false;
  function sweep(on) {
    if (!stage.ray.ray.intersectPlane(plane, hit)) return;
    if (!had) from.copy(hit);
    had = on;
    if (!on) return;
    const len = from.distanceTo(hit);
    const n = Math.max(1, Math.ceil(len / 0.5));
    for (let s = 1; s <= n; s++) {
      const x = lerp(from.x, hit.x, s / n);
      const z = lerp(from.z, hit.z, s / n);
      for (const o of tiles) if (Math.hypot(o.x - x, o.z - z) < 1.02) press(o);
    }
    from.copy(hit);
  }
  stage.onDown = () => sweep(true);
  stage.onMove = (e) => {
    canvas.style.cursor = 'pointer';
    sweep(e.pointerType === 'mouse' || stage.pointer.down);
  };
  stage.onUp = () => { had = false; };
  canvas.addEventListener('pointerleave', () => { had = false; });

  const m = new Matrix4();
  const q = new Quaternion();
  const base = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  const e = new Euler();
  const pos = new Vector3();
  const one = new Vector3(1, 1, 1);
  const tint = new Color();
  stage.update = (dt, t) => {
    stage.now = t;
    dt = Math.min(dt, 0.033);
    if (wave) {
      wave.r += dt * 11;
      for (const o of tiles) if (!o.down && Math.hypot(o.x - wave.x, o.z - wave.z) < wave.r) press(o);
      if (left <= 0) wave = null;
    }
    if (!fixed && inView.length && inView.filter((o) => !o.down).length <= inView.length * 0.12) {
      fixed = true;
      wave = wave || { x: hit.x, z: hit.z, r: 0 };
      sound.done();
      onChange(true);
      stage.glad = 0.001;
    }
    if (stage.glad) stage.glad += dt;
    tiles.forEach((o, i) => {
      const ty = o.down ? 0 : o.ty;
      const tk = o.down ? 0 : 1;
      o.vy += ((ty - o.y) * 210 - o.vy * (o.down ? 17 : 13)) * dt;
      o.y += o.vy * dt;
      o.vk += ((tk - o.k) * 190 - o.vk * 17) * dt;
      o.k += o.vk * dt;
      let y = o.y;
      if (stage.glad && stage.glad < 3 && !calm) {
        // One proud ripple through the finished floor.
        const d = Math.hypot(o.x, o.z) - stage.glad * 9 + 4;
        y += Math.exp(-d * d * 0.5) * 0.3;
      }
      base.setFromAxisAngle(Y, o.turn);
      q.setFromEuler(e.set(o.rx * o.k, o.ry * o.k, o.rz * o.k)).multiply(base);
      m.compose(pos.set(o.x + o.dx * o.k, y + Math.abs(o.rx * o.k) * 0.4, o.z + o.dz * o.k), q, one);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setScalar(lerp(1, 0.8, clamp(o.k, 0, 1))));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  stage.finish = () => { wave = { x: -cols / 2, z: rows / 3, r: 0 }; };
  stage.reset = () => {
    fixed = false;
    wave = null;
    stage.glad = 0;
    for (const o of tiles) if (Math.random() < 0.8) upset(o, false);
    left = tiles.filter((o) => !o.down).length;
    onChange(false);
    sound.thud(1);
  };
  return stage;

  /* One tile. Four of them, turned to face each other, make the full figure. */
  function glaze() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#fdfbf3';
    x.fillRect(0, 0, 512, 512);
    const blue = '#0a4fc0';
    const navy = '#0b1f52';
    const ring = (cx, cy, r, w, s) => {
      x.beginPath();
      x.arc(cx, cy, r, 0, 7);
      x.lineWidth = w;
      x.strokeStyle = s;
      x.stroke();
    };
    ring(512, 512, 400, 74, blue);
    ring(512, 512, 330, 12, navy);
    x.fillStyle = '#ffc21a';
    x.beginPath(); x.moveTo(512, 512); x.arc(512, 512, 112, Math.PI, Math.PI * 1.5); x.fill();
    ring(512, 512, 128, 14, navy);
    x.save();
    x.translate(512, 512);
    x.fillStyle = blue;
    for (const a of [0, Math.PI / 4, Math.PI / 2]) {
      x.save();
      x.rotate(Math.PI + a);
      x.beginPath();
      x.moveTo(138, 0);
      x.quadraticCurveTo(220, -52, 312, 0);
      x.quadraticCurveTo(220, 52, 138, 0);
      x.fill();
      x.restore();
    }
    x.restore();
    x.fillStyle = navy;
    x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 118, 0, Math.PI / 2); x.fill();
    x.fillStyle = '#fdfbf3';
    x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 66, 0, Math.PI / 2); x.fill();
    x.fillStyle = '#e5262b';
    x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 38, 0, Math.PI / 2); x.fill();
    x.strokeStyle = '#ece7d8';
    x.lineWidth = 8;
    x.strokeRect(0, 0, 512, 512);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    t.flipY = false;
    return t;
  }
}
