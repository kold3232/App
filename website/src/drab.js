import {
  CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  Plane, PlaneGeometry, SRGBColorSpace, Vector3,
} from 'three';
import { calm, clamp, ease, lerp, makeStage, seeded, small, smooth } from './stage.js';
import { add, box, C, cyl, matte, metal, paint, roller } from './tools.js';
import * as sound from './sound.js';

export const COLOURS = [
  ['Coral', '#ff6f5e'], ['Sun', '#ffbf2e'], ['Mint', '#4fcfa0'], ['Sky', '#4da9ff'], ['Rose', '#ff9ec0'],
];

/** The front at Catalan Bay, gone grey. Bring a roller. */
export function makeDrab(canvas, { onChange, onColour }) {
  const stage = makeStage(canvas, { fov: 22, env: 0.35 });
  const { scene, camera } = stage;
  const H = 10;
  let W = 16;
  const sun = new DirectionalLight('#fff0d2', 2.7);
  sun.position.set(-7, 10, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 9, bottom: -9, near: 1, far: 45 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new HemisphereLight('#dfefff', '#c9b79a', 0.8));

  // Three layers of paint: what the weather left, what the finish fills in,
  // and what you put on with your own hand, which always wins.
  const CW = small ? 1024 : 2048;
  const CH = CW / 2;
  const layer = () => Object.assign(document.createElement('canvas'), { width: CW, height: CH });
  const old = layer();
  const fill = layer();
  const mine = layer();
  const all = layer();
  const [xo, xf, xm, xa] = [old, fill, mine, all].map((c) => c.getContext('2d'));
  const tex = new CanvasTexture(all);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  const front = new MeshPhysicalMaterial({ map: tex, roughness: 0.75, clearcoat: 0.12, clearcoatRoughness: 0.5 });
  const toPx = (x, y) => [((x + W / 2) / W) * CW, ((H / 2 - y) / H) * CH];
  const unit = () => CH / H;

  const row = new Group();
  scene.add(row);
  let houses = [];
  const shutters = [];
  function build() {
    scene.remove(row);
    row.clear();
    shutters.length = 0;
    const rnd = seeded(17);
    houses = [];
    let x = -W / 2 - 0.3;
    let i = 0;
    while (x < W / 2 + 0.3) {
      const w = rnd(2.1, 3);
      houses.push({ x: x + w / 2, w, top: [2.7, 3.6, 2.1, 3.2, 2.5, 3.9][i % 6], z: [0, 0.35, 0.12, 0.45][i % 4], c: COLOURS[(i * 2) % 5][1] });
      x += w;
      i++;
    }
    const base = -H / 2 + 1.2;
    const trim = matte('#f3eee2', 0.7);
    const tile = matte('#b9583c', 0.9);
    const glass = new MeshPhysicalMaterial({ color: '#28405c', roughness: 0.08, clearcoat: 1 });
    const rail = matte('#252c3a', 0.5);
    for (const [k, h] of houses.entries()) {
      const tall = h.top - base;
      const g = new Group();
      const side = add(g, box(h.w - 0.02, tall, 1.4, 0.02), matte('#b9b4aa', 0.9), h.x, base + tall / 2, h.z - 0.72);
      side.castShadow = true;
      const face = new PlaneGeometry(h.w - 0.03, tall);
      const uv = face.getAttribute('uv');
      const p = face.getAttribute('position');
      for (let n = 0; n < p.count; n++) uv.setXY(n, (p.getX(n) + h.x + W / 2) / W, (p.getY(n) + base + tall / 2 + H / 2) / H);
      const wall = add(g, face, front, h.x, base + tall / 2, h.z);
      wall.castShadow = false;
      if (k % 3 === 1) add(g, box(h.w + 0.1, 0.18, 1.7, 0.03), trim, h.x, h.top + 0.06, h.z - 0.65);
      else add(g, box(h.w + 0.16, 0.14, 1.8, 0.03), tile, h.x, h.top + 0.1, h.z - 0.62, 0.16);
      const cols = h.w > 2.6 ? 2 : k % 2 ? 1 : 2;
      const sh = matte('#7d827f', 0.7);
      shutters.push(sh);
      const rows = Math.floor((tall - 2.1) / 1.6);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const wx = h.x + (cols === 1 ? 0 : (c - 0.5) * h.w * 0.48);
        const wy = h.top - 0.95 - r * 1.62;
        const door = cols === 1 && r === 0;
        const wh = door ? 1.12 : 0.88;
        add(g, box(0.62, wh + 0.12, 0.08, 0.02), trim, wx, wy, h.z + 0.02);
        add(g, box(0.48, wh, 0.1, 0.01), glass, wx, wy, h.z + 0.025);
        add(g, box(0.04, wh, 0.12, 0.01), trim, wx, wy, h.z + 0.03);
        for (const s of [-1, 1]) {
          add(g, box(0.27, wh + 0.08, 0.06, 0.015), sh, wx + s * 0.46, wy, h.z + 0.07, 0, s * 0.22);
          for (let q = 0; q < 5; q++) add(g, box(0.21, 0.035, 0.03, 0.01), sh, wx + s * 0.46, wy - wh / 2 + 0.12 + q * ((wh - 0.2) / 4), h.z + 0.11, 0.5, s * 0.22);
        }
        add(g, box(0.78, 0.07, 0.2, 0.02), trim, wx, wy - wh / 2 - 0.08, h.z + 0.08);
        if (door) {
          add(g, box(1.5, 0.09, 0.55, 0.02), trim, wx, wy - 0.66, h.z + 0.27);
          for (let q = 0; q <= 10; q++) add(g, cyl(0.014, 0.014, 0.45, 6), rail, wx - 0.7 + q * 0.14, wy - 0.42, h.z + 0.52);
          add(g, box(1.46, 0.035, 0.04, 0.01), rail, wx, wy - 0.19, h.z + 0.52);
        }
      }
      const dx = h.x + (k % 2 ? 0.45 : -0.4);
      add(g, box(0.72, 1.36, 0.08, 0.02), trim, dx, base + 0.62, h.z + 0.02);
      add(g, box(0.56, 1.26, 0.1, 0.02), sh, dx, base + 0.6, h.z + 0.03);
      add(g, cyl(0.03, 0.03, 0.1, 10), metal(C.brass), dx + 0.18, base + 0.58, h.z + 0.1, Math.PI / 2);
      row.add(g);
    }
    add(row, box(W + 6, 0.5, 5, 0.05), matte('#e8dcc0', 0.95), 0, -H / 2 + 0.95, 1.2);
    add(row, box(W + 6, 2, 7, 0.05), matte('#f0d9a0', 1), 0, -H / 2 - 0.45, 3.6);
    scene.add(row);
    weather();
    recount();
  }

  function weather() {
    const rnd = seeded(5);
    const u = unit();
    houses.forEach((h) => {
      const [x0] = toPx(h.x - h.w / 2, 0);
      const [x1] = toPx(h.x + h.w / 2, 0);
      const g = Math.round(rnd(168, 196));
      xo.fillStyle = `rgb(${g + 3},${g},${g - 7})`;
      xo.fillRect(x0, 0, x1 - x0 + 1, CH);
      // A ghost of the colour it used to be.
      xo.globalAlpha = 0.1;
      xo.fillStyle = h.c;
      xo.fillRect(x0, 0, x1 - x0 + 1, CH);
      xo.globalAlpha = 1;
    });
    for (let i = 0; i < 260; i++) {
      const x = rnd(0, CW);
      const y = rnd(0, CH);
      const l = rnd(0.3, 2.4) * u;
      const g = xo.createLinearGradient(0, y, 0, y + l);
      g.addColorStop(0, `rgba(66,60,52,${rnd(0.05, 0.2)})`);
      g.addColorStop(1, 'rgba(66,60,52,0)');
      xo.fillStyle = g;
      xo.fillRect(x, y, rnd(0.03, 0.28) * u, l);
    }
    for (let i = 0; i < 90; i++) {
      const x = rnd(0, CW);
      const y = rnd(CH * 0.15, CH);
      const r = rnd(0.08, 0.42) * u;
      xo.beginPath();
      for (let a = 0; a < 9; a++) {
        const k = r * rnd(0.55, 1.15);
        xo[a ? 'lineTo' : 'moveTo'](x + Math.cos((a / 9) * 6.283) * k, y + Math.sin((a / 9) * 6.283) * k * 0.8);
      }
      xo.closePath();
      xo.fillStyle = rnd() < 0.5 ? 'rgba(222,214,200,.75)' : 'rgba(132,124,112,.55)';
      xo.fill();
    }
    xo.strokeStyle = 'rgba(58,52,46,.55)';
    xo.lineWidth = Math.max(1, u * 0.018);
    for (let i = 0; i < 16; i++) {
      let x = rnd(0, CW);
      let y = rnd(0, CH * 0.8);
      xo.beginPath();
      xo.moveTo(x, y);
      for (let k = 0; k < 7; k++) xo.lineTo((x += rnd(-0.25, 0.3) * u), (y += rnd(0.05, 0.32) * u));
      xo.stroke();
    }
    xf.clearRect(0, 0, CW, CH);
    xm.clearRect(0, 0, CW, CH);
    dirty = true;
  }

  /* How much of the wall is done */
  const GX = 56;
  const GY = 28;
  const cells = new Uint8Array(GX * GY);
  let need = 1;
  let have = 0;
  function recount() {
    cells.fill(0);
    need = have = 0;
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const x = ((i + 0.5) / GX - 0.5) * W;
      const y = (0.5 - (j + 0.5) / GY) * H;
      const h = houses.find((o) => Math.abs(x - o.x) <= o.w / 2);
      if (h && y < h.top && y > -H / 2 + 1.2) need++;
      else cells[j * GX + i] = 2;
    }
  }

  let colour = COLOURS[0][1];
  let dirty = true;
  let fixed = false;
  let auto = 0;
  let sweep = 0;
  const last = { x: 0, y: 0, on: false };

  function stamp(x, y, angle, c) {
    const [px, py] = toPx(x, y);
    const u = unit();
    const len = 1.5 * R * u;
    const wide = 0.34 * u;
    xm.save();
    xm.translate(px, py);
    // The texture is stretched to the wall, so the brush is squashed to suit.
    xm.scale((CW / W) / u, 1);
    xm.rotate(-angle);
    xm.fillStyle = c;
    xm.fillRect(-len / 2, -wide / 2, len, wide);
    xm.globalAlpha = 0.4;
    for (let i = 0; i < 7; i++) xm.fillRect(-len / 2 - Math.random() * 0.07 * u, -wide * 0.7 + Math.random() * wide * 1.2, len * 1.04, u * 0.03);
    xm.restore();
    const reach = 0.72 * R;
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      if (cells[j * GX + i]) continue;
      const dx = ((i + 0.5) / GX - 0.5) * W - x;
      const dy = (0.5 - (j + 0.5) / GY) * H - y;
      const a = dx * Math.cos(angle) + dy * Math.sin(angle);
      const b = -dx * Math.sin(angle) + dy * Math.cos(angle);
      if (Math.abs(a) < reach && Math.abs(b) < 0.24) {
        cells[j * GX + i] = 1;
        have++;
      }
    }
    dirty = true;
  }

  /* Roller */
  let R = 1;
  const kit = roller('#ffffff');
  const sleeve = kit.g.children[0];
  sleeve.material = matte(colour, 0.6);
  const hold = new Group();
  kit.g.position.y = -0.85;
  hold.add(kit.g);
  scene.add(hold);
  const at = new Vector3(2, 0, 0.9);
  let angle = 0;
  let spin = 0;

  stage.onResize = (w, h) => {
    W = (H * w) / h;
    R = W < 9 ? 1.05 : 1.3;
    kit.g.scale.setScalar(R);
    kit.g.position.y = -0.85 * R;
    camera.position.set(0, 0.4, H / 2 / Math.tan((camera.fov * Math.PI) / 360) + 0.4);
    camera.lookAt(0, 0, 0);
    build();
  };

  const plane = new Plane(new Vector3(0, 0, 1), -0.3);
  const hit = new Vector3();
  const point = () => stage.ray.ray.intersectPlane(plane, hit);
  function brush(x, y, press) {
    if (press && last.on) {
      const dx = x - last.x;
      const dy = y - last.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.02) {
        // The sleeve turns to face the way it is going.
        let want = Math.atan2(dy, dx) - Math.PI / 2;
        while (want - angle > Math.PI / 2) want -= Math.PI;
        while (want - angle < -Math.PI / 2) want += Math.PI;
        angle += (want - angle) * Math.min(1, d * 0.9);
        const steps = Math.ceil(d / 0.12);
        for (let i = 1; i <= steps; i++) stamp(lerp(last.x, x, i / steps), lerp(last.y, y, i / steps), angle, colour);
        spin += d / 0.3;
        if (Math.random() < 0.3) sound.roll(Math.min(1, d * 2));
      }
    } else if (press) stamp(x, y, angle, colour);
    last.x = x;
    last.y = y;
    last.on = press;
    at.set(x, y, press ? 0.78 : 1.35);
  }
  // A mouse paints as it passes. A finger paints when it is down.
  stage.onDown = () => { if (point()) brush(hit.x, hit.y, true); };
  stage.onMove = (e) => {
    canvas.style.cursor = 'none';
    if (!auto && point()) brush(hit.x, hit.y, e.pointerType === 'mouse' || stage.pointer.down);
  };
  stage.onUp = (e) => { if (e.pointerType !== 'mouse') last.on = false; };
  canvas.addEventListener('pointerleave', () => { last.on = false; });

  const grey = new Color('#7d827f');
  const green = new Color('#1f7a5a');
  stage.update = (dt, t) => {
    if (auto) {
      // Somebody else is doing it: long even strokes, one house at a time,
      // and never over the line.
      auto += dt * 1.15;
      const lanes = houses.flatMap((h) => {
        const n = Math.max(1, Math.ceil(h.w / (1.35 * R)));
        return Array.from({ length: n }, (_, i) => [h, h.x - h.w / 2 + ((i + 0.5) * h.w) / n]);
      });
      const lane = Math.floor(auto);
      if (lane >= lanes.length) auto = 0;
      else {
        const f = auto - lane;
        const [h, x] = lanes[lane];
        if (colour !== h.c) stage.setColour(h.c);
        const ends = [h.top, -H / 2 + 1.3];
        if (lane % 2) ends.reverse();
        if (f < dt * 2.4) last.on = false;
        angle *= 0.8;
        xm.save();
        xm.beginPath();
        xm.rect(toPx(h.x - h.w / 2, 0)[0], 0, (h.w / W) * CW, CH);
        xm.clip();
        brush(x, lerp(ends[0], ends[1], smooth(0.02, 0.98, f)), true);
        xm.restore();
      }
    }
    if (!fixed && have / need > 0.6) {
      fixed = true;
      sweep = 0.001;
      sound.done();
      onChange(true);
    }
    if (sweep && sweep < 1.4) {
      // Whatever is left gets finished off, a house at a time, under your work.
      sweep += dt * 0.75;
      houses.forEach((h, i) => {
        const f = smooth(0, 1, clamp(sweep * 1.8 - i / houses.length, 0, 1));
        const [x0, y0] = toPx(h.x - h.w / 2, h.top);
        const [x1, y1] = toPx(h.x + h.w / 2, -H / 2 + 1.2);
        xf.fillStyle = h.c;
        xf.fillRect(x0, y0 - 4, x1 - x0 + 1, (y1 - y0) * f + 4);
      });
      dirty = true;
    }
    const k = fixed ? smooth(0.2, 1.1, sweep) : 0;
    shutters.forEach((m) => m.color.copy(grey).lerp(green, k));
    sun.intensity = lerp(1.7, 2.6, k);
    if (dirty) {
      xa.drawImage(old, 0, 0);
      xa.drawImage(fill, 0, 0);
      xa.drawImage(mine, 0, 0);
      tex.needsUpdate = true;
      dirty = false;
    }
    if (!stage.pointer.over && !auto) {
      at.set(W * (W < 9 ? 0.18 : 0.3) + (calm ? 0 : Math.sin(t * 0.8) * 0.15), (calm ? 0 : Math.sin(t * 1.3) * 0.12) - 0.2, 1.3);
      angle = ease(angle, -0.3, 4, dt);
    }
    hold.position.lerp(at, 1 - Math.exp(-(last.on ? 40 : 14) * dt));
    hold.rotation.z = ease(hold.rotation.z, angle, 18, dt);
    hold.rotation.x = -0.42;
    sleeve.rotation.x = spin;
  };
  stage.setColour = (c) => {
    colour = c;
    sleeve.material.color.set(c);
    onColour?.(c);
  };
  stage.finish = () => { auto = 0.001; last.on = false; };
  stage.reset = () => {
    fixed = false;
    sweep = auto = 0;
    last.on = false;
    weather();
    recount();
    onChange(false);
  };
  return stage;
}
