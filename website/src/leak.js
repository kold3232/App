import {
  BufferAttribute, CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Euler, Group,
  HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Plane, PlaneGeometry,
  Quaternion, ShadowMaterial, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { calm, clamp, ease, lerp, makeStage, rand, small, smooth } from './stage.js';
import { add, C, cyl, lathe, metal, paint } from './tools.js';
import * as sound from './sound.js';

const TURNS = Math.PI * 2 * 2.25;
const N = 180;

/** A burst pipe. Shut the valve and the room drains. */
export function makeLeak(canvas, { onChange }) {
  const stage = makeStage(canvas, { fov: 24, env: 0.55 });
  const { scene, camera } = stage;
  const H = 10;
  let W = 16;

  const sun = new DirectionalLight('#fff4e4', 2.4);
  sun.position.set(-5, 9, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 9, bottom: -9, near: 1, far: 40 });
  sun.shadow.radius = 5;
  scene.add(sun, new HemisphereLight('#ffffff', '#ffb9ad', 0.6));

  // The bathroom wall is the page itself; this only catches the shadows.
  const wall = new Mesh(new PlaneGeometry(60, 30), new ShadowMaterial({ opacity: 0.2, color: '#5a1020' }));
  wall.position.z = -0.75;
  wall.receiveShadow = true;
  scene.add(wall);

  const copper = metal(C.copper, 0.2);
  const brass = metal(C.brass, 0.26);
  const rig = new Group();
  scene.add(rig);
  const wheel = new Group();
  const needle = new Group();
  const crack = new Vector3();
  const wheelAt = new Vector3();

  function plumb() {
    for (const o of [...rig.children]) if (o !== wheel) rig.remove(o);
    const narrow = W < 9;
    const y = narrow ? 0.9 : 1.15;
    const xv = narrow ? -W * 0.2 : -W * 0.23;
    const xj = narrow ? W * 0.27 : W * 0.2;
    const pipe = (pts) => add(rig, new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), false, 'catmullrom', 0.08), 90, 0.3, 24), copper);
    pipe([[-W / 2 - 1, y, 0], [xv, y, 0], [xj, y, 0]]);
    pipe([[xj, y, 0], [xj + 1.1, y, 0], [xj + 1.55, y - 0.12, 0], [xj + 1.7, y - 0.6, 0], [xj + 1.7, -7, 0]]);
    for (const x of [xj - 0.06, xv - 0.85, xv + 0.85]) {
      add(rig, cyl(0.42, 0.42, 0.42, 6), brass, x, y, 0, 0, 0, Math.PI / 2);
      for (const s of [-0.26, 0.26]) add(rig, cyl(0.36, 0.36, 0.12, 30), brass, x + s, y, 0, 0, 0, Math.PI / 2);
    }
    for (const x of [-W / 2 + 0.9, (xv + xj) / 2 + 0.4]) {
      add(rig, new TorusGeometry(0.33, 0.07, 10, 30), metal(C.steel), x, y, 0, 0, Math.PI / 2);
      add(rig, cyl(0.08, 0.08, 0.7), metal(C.steel), x, y, -0.45, Math.PI / 2);
    }
    add(rig, new SphereGeometry(0.62, 32, 24), brass, xv, y, 0).scale.set(1.1, 0.9, 0.9);
    add(rig, cyl(0.2, 0.26, 0.9), brass, xv, y, 0.6, Math.PI / 2);
    wheelAt.set(xv, y, 1.15);
    wheel.position.copy(wheelAt);
    wheel.scale.setScalar(narrow ? 0.92 : 1);
    crack.set(xj + 0.05, y + 0.3, 0.2);
    // Pressure gauge, so there is something to watch fall.
    const gx = (xv + xj) / 2 - (narrow ? 0.05 : 0.4);
    add(rig, cyl(0.09, 0.09, 0.8), brass, gx, y + 0.6, 0);
    add(rig, cyl(0.68, 0.68, 0.24, 48), metal('#e6eaef', 0.25), gx, y + 1.5, 0.05, Math.PI / 2);
    const face = add(rig, cyl(0.59, 0.59, 0.02, 48), new MeshStandardMaterial({ map: dial(), roughness: 0.5 }), gx, y + 1.5, 0.18, Math.PI / 2);
    face.rotation.y = Math.PI / 2;
    needle.position.set(gx, y + 1.5, 0.23);
    rig.add(needle);
  }
  const hand = add(needle, new ConeGeometry(0.045, 0.5, 8), new MeshStandardMaterial({ color: C.red }), 0, 0.2, 0);
  hand.castShadow = false;
  add(needle, cyl(0.06, 0.06, 0.05), new MeshStandardMaterial({ color: '#111' }), 0, 0, 0, Math.PI / 2);

  const red = paint(C.red);
  const rim = add(wheel, new TorusGeometry(1.12, 0.17, 18, 64), red);
  rim.castShadow = true;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(wheel, cyl(0.1, 0.13, 1), red, Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0, 0, 0, a + Math.PI / 2);
    add(wheel, new SphereGeometry(0.17, 18, 12), red, Math.cos(a + 0.63) * 1.18, Math.sin(a + 0.63) * 1.18, 0.02);
  }
  add(wheel, cyl(0.27, 0.3, 0.32), red, 0, 0, 0, Math.PI / 2);
  add(wheel, cyl(0.15, 0.15, 0.4, 6), brass, 0, 0, 0.05, Math.PI / 2);
  rig.add(wheel);

  /* Spray */
  const COUNT = small ? 300 : 620;
  const drops = Array.from({ length: COUNT }, () => ({ p: new Vector3(0, -99, 0), v: new Vector3(), on: false, r: 0.1 }));
  const wet = new MeshPhysicalMaterial({ color: '#7cc6ff', roughness: 0.05, clearcoat: 1, emissive: new Color('#0a56cf'), emissiveIntensity: 0.22 });
  const spray = new InstancedMesh(new SphereGeometry(1, 10, 8), wet, COUNT);
  spray.frustumCulled = false;
  scene.add(spray);

  /* Water across the front of the room */
  const wave = new Float32Array(N + 1);
  const speed = new Float32Array(N + 1);
  const body = new PlaneGeometry(1, 1, N, 1);
  const water = new Mesh(body, new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 q;varying float d;attribute float depth;void main(){q=position.xy;d=depth;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `
      varying vec2 q; varying float d; uniform float t;
      float c(vec2 p){float s=0.;for(int i=0;i<3;i++){p+=vec2(sin(p.y*1.7+t*.6),cos(p.x*1.5-t*.5))*.55;s+=abs(sin(p.x*1.1)+cos(p.y*1.3));}return pow(1.-s/6.,3.5);}
      void main(){
        vec3 k=mix(vec3(.16,.58,.98),vec3(.015,.17,.62),smoothstep(0.,6.5,d));
        k+=c(q*.95)*.45*(1.-smoothstep(0.,5.,d));
        float line=1.-smoothstep(.02,.13,d);
        gl_FragColor=vec4(mix(k,vec3(.88,.97,1.),line*.9),mix(.76,.93,smoothstep(0.,6.,d))+line*.2);
      }`,
  }));
  const depth = new Float32Array((N + 1) * 2);
  body.setAttribute('depth', new BufferAttribute(depth, 1));
  water.position.z = 2.4;
  water.renderOrder = 5;
  water.frustumCulled = false;
  scene.add(water);
  const col = (x) => clamp(Math.round(((x + W / 2 + 1) / (W + 2)) * N), 0, N);
  const surface = (x) => level + wave[col(x)];

  /* The duck */
  const duck = new Group();
  const yellow = paint('#ffcc1f', { roughness: 0.3 });
  add(duck, lathe([[0, -0.52], [0.5, -0.48], [0.78, -0.18], [0.74, 0.14], [0.4, 0.34], [0, 0.38]]), yellow).scale.set(1.22, 1, 0.95);
  add(duck, new ConeGeometry(0.3, 0.6, 20), yellow, -0.86, 0.3, 0, 0, 0, 0.9);
  add(duck, new SphereGeometry(0.48, 32, 24), yellow, 0.5, 0.68, 0);
  add(duck, new SphereGeometry(0.2, 20, 14), paint(C.orange), 0.98, 0.6, 0).scale.set(1.25, 0.42, 1);
  for (const z of [-0.33, 0.33]) add(duck, new SphereGeometry(0.075, 14, 10), new MeshStandardMaterial({ color: '#10131c', roughness: 0.1 }), 0.78, 0.82, z * 0.98);
  for (const z of [-0.68, 0.68]) add(duck, new SphereGeometry(0.4, 20, 14), yellow, -0.18, 0.05, z).scale.set(1.15, 0.6, 0.35);
  duck.rotation.y = -0.45;
  scene.add(duck);
  const d = { x: 0, y: 5, vx: 0.2, vy: 0, a: 0, va: 0, held: false };

  let turned = 0;
  let turnTo = 0;
  let level = -1.4;
  let fixed = false;
  let auto = false;

  stage.onResize = (w, h) => {
    const a = w / h;
    const dist = H / 2 / Math.tan((camera.fov * Math.PI) / 360);
    W = H * a;
    camera.position.set(0, 0, dist + 1);
    camera.lookAt(0, 0, 0);
    plumb();
    d.x = clamp(d.x, -W / 2 + 1.2, W / 2 - 1.2);
  };

  const plane = new Plane(new Vector3(0, 0, 1), -1.15);
  const hit = new Vector3();
  const point = (z) => {
    plane.constant = -z;
    return stage.ray.ray.intersectPlane(plane, hit);
  };
  const onWheel = () => point(1.15) && hit.distanceTo(wheelAt) < 1.75;
  const onDuck = () => point(1) && Math.hypot(hit.x - d.x, hit.y - d.y - 0.2) < 1.15;
  stage.hit = () => onWheel() || onDuck();
  let grip = null;
  let moved = 0;
  stage.onDown = () => {
    moved = 0;
    if (onWheel()) {
      grip = Math.atan2(hit.y - wheelAt.y, hit.x - wheelAt.x);
      canvas.style.cursor = 'grabbing';
    } else if (onDuck()) d.held = true;
  };
  stage.onMove = () => {
    if (grip !== null) {
      point(1.15);
      const a = Math.atan2(hit.y - wheelAt.y, hit.x - wheelAt.x);
      let by = grip - a;
      if (by > Math.PI) by -= Math.PI * 2;
      if (by < -Math.PI) by += Math.PI * 2;
      grip = a;
      moved += Math.abs(by);
      turnTo = clamp(turnTo + by, 0, TURNS);
    } else {
      canvas.style.cursor = d.held ? 'grabbing' : stage.hit() ? 'grab' : '';
      if (d.held) return;
      if (point(2.4) && Math.abs(hit.y - surface(hit.x)) < 0.8) speed[col(hit.x)] += 0.5;
    }
  };
  stage.onUp = () => {
    // A tap is worth a good half turn, for anybody not in the mood to drag.
    if (grip !== null && moved < 0.05) turnTo = clamp(turnTo + Math.PI * 1.15, 0, TURNS);
    grip = null;
    d.held = false;
    canvas.style.cursor = '';
  };

  const m = new Matrix4();
  const q = new Quaternion();
  const X = new Vector3(1, 0, 0);
  const s = new Vector3();
  const e = new Euler();
  const dir = new Vector3();
  let next = 0;
  let spill = 0;
  let notch = 0;
  if (calm) level = -1.2;

  stage.update = (dt, t) => {
    dt = Math.min(dt, 0.033);
    if (auto) turnTo = Math.min(TURNS, turnTo + dt * 7.5);
    turned = ease(turned, turnTo, 14, dt);
    wheel.rotation.z = -turned;
    if (Math.floor(turned / 0.5) !== notch) {
      notch = Math.floor(turned / 0.5);
      sound.ratchet();
    }
    const flow = 1 - smooth(0, 1, turned / TURNS);
    needle.rotation.z = lerp(2.1, -2.1, flow) + (calm ? 0 : Math.sin(t * 31) * 0.05 * flow);
    sound.water(stage.live ? flow : 0);

    const floor = -H / 2 - 1.1;
    const full = -0.75;
    level = flow > 0.02 ? ease(level, lerp(floor, full, Math.sqrt(flow)), flow > 0.6 ? 0.35 : 0.8, dt) : Math.max(floor, level - dt * 2.3);
    if (!fixed && flow < 0.02 && level < -3.4) {
      fixed = true;
      auto = false;
      sound.done();
      onChange(true);
    }

    // Spray
    spill += flow * dt * (small ? 210 : 460);
    while (spill > 1) {
      spill--;
      const o = drops[next = (next + 1) % COUNT];
      o.on = true;
      const jet = Math.random();
      const a = jet < 0.55 ? rand(1.0, 1.35) : jet < 0.85 ? rand(1.75, 2.15) : rand(-0.6, 3.6);
      const f = (jet < 0.85 ? rand(8.5, 11) : rand(2, 5)) * (0.35 + 0.65 * flow);
      o.p.copy(crack);
      o.v.set(Math.cos(a) * f, Math.sin(a) * f, rand(0, 3));
      o.r = rand(0.035, 0.1);
    }
    for (let i = 0; i < COUNT; i++) {
      const o = drops[i];
      if (o.on) {
        o.v.y -= 15 * dt;
        o.p.addScaledVector(o.v, dt);
        if (o.p.y < surface(o.p.x)) {
          speed[col(o.p.x)] -= o.r * Math.min(6, -o.v.y) * 0.9;
          o.on = false;
        }
        if (o.p.y < -7) o.on = false;
      }
      if (!o.on) {
        m.makeScale(0, 0, 0);
      } else {
        const v = o.v.length();
        q.setFromUnitVectors(X, dir.copy(o.v).multiplyScalar(1 / v));
        m.compose(o.p, q, s.set(o.r * (1 + v * 0.3), o.r, o.r));
      }
      spray.setMatrixAt(i, m);
    }
    spray.instanceMatrix.needsUpdate = true;

    // A row of springs is all the sea a bathroom needs.
    const swell = calm ? 0 : 0.25;
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i <= N; i++) {
        const l = wave[Math.max(0, i - 1)];
        const r = wave[Math.min(N, i + 1)];
        speed[i] += ((l + r - 2 * wave[i]) * 900 - wave[i] * 14) * dt * 0.5;
        speed[i] *= 1 - 1.5 * dt * 0.5;
      }
      for (let i = 0; i <= N; i++) wave[i] = clamp(wave[i] + speed[i] * dt * 0.5, -1.2, 1.2);
    }
    const pos = body.getAttribute('position');
    const bottom = -H / 2 - 1.5;
    for (let i = 0; i <= N; i++) {
      const x = -W / 2 - 1 + (i / N) * (W + 2);
      const y = level + wave[i] + Math.sin(x * 1.1 + t * 1.6) * 0.08 * swell * 4;
      pos.setXY(i, x, Math.max(y, bottom));
      pos.setXY(i + N + 1, x, bottom);
      depth[i + N + 1] = Math.max(0, y - bottom);
    }
    pos.needsUpdate = true;
    body.getAttribute('depth').needsUpdate = true;
    water.material.uniforms.t.value = calm ? 2 : t;
    water.visible = level > floor + 0.15;

    // Duck: floats, bobs, and sits down on the edge of the page when it is dry.
    const rest = -H / 2 + 1.35;
    const up = surface(d.x) + 0.24;
    const target = Math.max(up, rest);
    if (d.held && point(1)) {
      d.vx = (hit.x - d.x) * 12;
      d.vy = (hit.y - 0.2 - d.y) * 12;
    } else if (d.y <= target) {
      d.vy += ((target - d.y) * 60 - d.vy * (up > rest ? 5 : 14)) * dt;
      d.vx += (up > rest ? -(surface(d.x + 0.6) - surface(d.x - 0.6)) * 9 : -d.vx * 6) * dt;
      d.vx *= 1 - 0.35 * dt;
      if (!calm && up > rest) d.vx += Math.sin(t * 0.35) * 0.35 * dt;
    } else d.vy -= 16 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    const edge = W / 2 - 1.9;
    if (Math.abs(d.x) > edge) {
      d.x = Math.sign(d.x) * edge;
      d.vx *= -0.5;
    }
    const tilt = up > rest ? Math.atan((surface(d.x + 0.7) - surface(d.x - 0.7)) / 1.4) : 0;
    d.va += ((tilt - d.a) * 30 - d.va * 5) * dt;
    d.a += d.va * dt;
    duck.position.set(d.x, d.y, 1);
    e.set(0, -0.45, d.a);
    duck.rotation.copy(e);
  };

  stage.finish = () => { auto = true; };
  stage.reset = () => {
    auto = fixed = false;
    turnTo = 0;
    onChange(false);
  };
  return stage;

  function dial() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#fbfaf6';
    x.fillRect(0, 0, 256, 256);
    x.translate(128, 128);
    x.lineCap = 'round';
    x.lineWidth = 20;
    const at = (v) => -Math.PI / 2 + v;
    x.strokeStyle = '#1d9a50';
    x.beginPath(); x.arc(0, 0, 92, at(-2.1), at(-0.7)); x.stroke();
    x.strokeStyle = '#e5262b';
    x.beginPath(); x.arc(0, 0, 92, at(0.8), at(2.1)); x.stroke();
    x.fillStyle = '#0b1f52';
    for (let i = 0; i <= 12; i++) {
      x.save();
      x.rotate(-2.1 + (i / 12) * 4.2);
      x.fillRect(-2.5, -74, 5, i % 3 ? 9 : 17);
      x.restore();
    }
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }
}
