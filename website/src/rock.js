import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NormalBlending, Plane, PlaneGeometry, Quaternion, ShaderMaterial, Sprite,
  SpriteMaterial, Vector3, Vector4,
} from 'three';
import { calm, clamp, ease, lerp, makeStage, rand, seeded, small, smooth } from './stage.js';
import { Body, World } from './physics.js';
import { TOOLBOX } from './tools.js';
import * as sound from './sound.js';

/* ---------- The shape of Gibraltar, seen from the bay, north to the left ---------- */

// Ridge height from the isthmus down to Europa Point. The cliff at the left is
// the North Face; the high point past the middle is O'Hara's Battery.
const RIDGE = [
  [-9.2, 0.0], [-8.3, 0.12], [-7.95, 3.9], [-7.4, 5.75], [-6.6, 5.9], [-5.6, 5.0], [-4.4, 5.05], [-3.0, 5.65],
  [-1.6, 5.2], [-0.4, 5.4], [0.9, 6.2], [2.0, 6.35], [3.0, 5.5], [3.9, 4.0], [4.7, 2.7], [5.5, 1.75], [6.4, 1.25],
  [7.4, 0.85], [8.3, 0.6], [8.9, 0.35], [9.3, 0],
];
function ridge(x) {
  if (x <= RIDGE[0][0] || x >= RIDGE[RIDGE.length - 1][0]) return 0;
  let i = 1;
  while (RIDGE[i][0] < x) i++;
  const [x0, y0] = RIDGE[i - 1];
  const [x1, y1] = RIDGE[i];
  const t = (x - x0) / (x1 - x0);
  return lerp(y0, y1, i < 3 ? t : t * t * (3 - 2 * t));
}
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(0, 1, x - xi);
  const v = smooth(0, 1, y - yi);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 3) * 0.17;

function shape(x, z) {
  const top = ridge(x);
  const crest = -0.9 + Math.sin(x * 0.7) * 0.18;
  const west = 3.5 + Math.sin(x * 1.1 + 1) * 0.25 - smooth(5, 9, x) * 1.1 - smooth(-6.8, -8.4, x) * 0.8;
  const d = z - crest;
  let k;
  if (d > 0) {
    const t = clamp(d / west, 0, 1.4);
    k = t < 1 ? 1 - smooth(0, 1, t ** 0.82) : 0;
  } else {
    k = 1 - smooth(0, 1, clamp(-d / 1.75, 0, 1) ** 1.25);
  }
  const rough = (fbm(x * 1.15, z * 1.15) - 0.5) * 1.5 + (fbm(x * 3.4 + 9, z * 2.2) - 0.5) * 0.55;
  let h = top * k + rough * k * smooth(0, 2.2, top) * 0.95;
  // The strip of flat ground along the bay where the town is.
  const shelf = smooth(-8.4, -7.6, x) * (1 - smooth(4.2, 5.4, x)) * (1 - smooth(west + 0.35, west + 0.75, d)) * (d > 0 ? 1 : 0);
  h = Math.max(h, shelf * 0.2);
  const coast = smooth(0, 0.35, top) * (d > 0 ? 1 - smooth(west - 0.1, west + 0.9, d) : 1 - smooth(1.6, 2.2, -d));
  return h - (1 - Math.max(coast, shelf)) * 1.4;
}

const X0 = -11, X1 = 11, Z0 = -5, Z1 = 6, NX = small ? 190 : 270, NZ = small ? 95 : 135;
const grid = new Float32Array((NX + 1) * (NZ + 1));
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) grid[j * (NX + 1) + i] = shape(lerp(X0, X1, i / NX), lerp(Z0, Z1, j / NZ));

export function ground(x, z) {
  const fx = ((x - X0) / (X1 - X0)) * NX;
  const fz = ((z - Z0) / (Z1 - Z0)) * NZ;
  if (fx < 0 || fz < 0 || fx >= NX || fz >= NZ) return -4;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const v = fz - j;
  const k = j * (NX + 1) + i;
  const h = lerp(lerp(grid[k], grid[k + 1], u), lerp(grid[k + NX + 1], grid[k + NX + 2], u), v);
  return h < -1 ? -4 : h;
}
function normal(x, z, out) {
  const e = 0.14;
  return out.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
}

function rockMesh() {
  const pos = [];
  const col = [];
  const lime = new Color('#e9ddc4');
  const shade = new Color('#a99a80');
  const green = new Color('#5d9136');
  const dark = new Color('#2f6b35');
  const sand = new Color('#d9c9a4');
  const c = new Color();
  const at = (i, j) => [lerp(X0, X1, i / NX), grid[j * (NX + 1) + i], lerp(Z0, Z1, j / NZ)];
  const a = new Vector3();
  const b = new Vector3();
  const tri = (p, q, r) => {
    if (p[1] < -0.7 && q[1] < -0.7 && r[1] < -0.7) return;
    a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    const up = a.cross(b).normalize().y;
    const x = (p[0] + q[0] + r[0]) / 3;
    const y = (p[1] + q[1] + r[1]) / 3;
    const z = (p[2] + q[2] + r[2]) / 3;
    const n = fbm(x * 2.2 + 20, z * 2.2 + y);
    c.copy(lime).lerp(shade, clamp(n * 1.3 - 0.3, 0, 1));
    const scrub = smooth(0.2, 0.46, up + (n - 0.5) * 0.75) * smooth(0.2, 0.6, y) * (1 - smooth(-7.2, -8, x));
    c.lerp(n > 0.5 ? dark : green, scrub * 0.94);
    if (y < 0.24) c.lerp(sand, 0.8);
    for (const v of [p, q, r]) {
      pos.push(...v);
      col.push(c.r, c.g, c.b);
    }
  };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const p = at(i, j), q = at(i, j + 1), r = at(i + 1, j + 1), s = at(i + 1, j);
    tri(p, q, r);
    tri(p, r, s);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  const m = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/* ---------- Town, lighthouse, cable car ---------- */

function town(scene) {
  const rnd = seeded(41);
  const walls = ['#fff8ea', '#ffe2b0', '#ffc9a3', '#f7f3ec', '#ffd98c', '#f3b79a', '#e8eef5'].map((x) => new Color(x));
  const roofs = new Color('#c4583a');
  const spots = [];
  for (let k = 0; k < 9000 && spots.length < (small ? 230 : 380); k++) {
    const x = rnd(-7.6, 5.2);
    const z = rnd(-0.4, 3.6);
    const h = ground(x, z);
    if (h < 0.12 || h > 1.75 || rnd() < smooth(0.5, 1.8, h) * 0.85 || rnd() < smooth(2.5, 5.2, x) * 0.7) continue;
    if (spots.some((s) => Math.abs(s.x - x) < 0.2 && Math.abs(s.z - z) < 0.2)) continue;
    const tall = h < 0.26 && rnd() < 0.3;
    spots.push({ x, z, h, w: rnd(0.13, 0.23), t: tall ? rnd(0.5, 0.95) : rnd(0.15, 0.36), d: rnd(0.13, 0.2) });
  }
  const box = new BoxGeometry(1, 1, 1);
  const body = new InstancedMesh(box, new MeshStandardMaterial({ roughness: 0.85 }), spots.length);
  const lid = new InstancedMesh(box, new MeshStandardMaterial({ color: roofs, roughness: 0.9 }), spots.length);
  const panes = [];
  const m = new Matrix4();
  spots.forEach((s, i) => {
    m.makeScale(s.w, s.t + 0.5, s.d).setPosition(s.x, s.h + (s.t - 0.5) / 2, s.z);
    body.setMatrixAt(i, m);
    body.setColorAt(i, walls[Math.floor(rnd(0, walls.length))]);
    m.makeScale(s.w * 1.08, 0.03, s.d * 1.08).setPosition(s.x, s.h + s.t, s.z);
    lid.setMatrixAt(i, m);
    for (let y = 0.07; y < s.t - 0.05; y += 0.1) for (const dx of [-0.26, 0.26]) panes.push([s.x + dx * s.w, s.h + y, s.z + s.d / 2 + 0.004]);
  });
  body.castShadow = body.receiveShadow = lid.castShadow = true;
  scene.add(body, lid);

  // Windows. Dark by day; at night each has its own moment to come on.
  const order = panes.map((_, i) => i).sort(() => rnd(-1, 1));
  const glass = new InstancedMesh(new PlaneGeometry(0.045, 0.055), new MeshBasicMaterial({ toneMapped: false }), panes.length);
  panes.forEach((p, i) => {
    glass.setMatrixAt(i, m.identity().setPosition(...p));
    glass.setColorAt(i, new Color('#3d5877'));
  });
  scene.add(glass);
  const rank = new Float32Array(panes.length);
  order.forEach((i, k) => { rank[i] = k / panes.length; });
  return { glass, rank };
}

function landmarks(scene) {
  const white = new MeshStandardMaterial({ color: '#fffdf6', roughness: 0.6 });
  const red = new MeshStandardMaterial({ color: '#e0242b', roughness: 0.6 });
  const put = (geo, mat, x, y, z, parent = scene) => {
    const o = new Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  // Trinity Lighthouse at Europa Point.
  const lx = 8.2;
  const lz = -0.3;
  const ly = ground(lx, lz);
  put(new CylinderGeometry(0.1, 0.14, 1.1, 20), white, lx, ly + 0.5, lz);
  put(new CylinderGeometry(0.122, 0.13, 0.3, 20), red, lx, ly + 0.52, lz);
  put(new CylinderGeometry(0.14, 0.14, 0.04, 20), white, lx, ly + 1.06, lz);
  const lamp = put(new CylinderGeometry(0.075, 0.075, 0.16, 16), new MeshBasicMaterial({ color: '#fff3c0' }), lx, ly + 1.15, lz);
  put(new ConeGeometry(0.11, 0.12, 20), red, lx, ly + 1.29, lz);
  const beam = new Group();
  const bm = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { a: { value: 0 } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 u;uniform float a;void main(){float e=1.-abs(u.x-.5)*2.;gl_FragColor=vec4(1.,.9,.62,e*e*pow(u.y,1.6)*a);}',
  });
  for (const s of [1, -1]) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, -0.03, 0, 0, 0.03, 0, s * 11, 0.95, 0, s * 11, -0.95, 0]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    beam.add(new Mesh(g, bm));
  }
  beam.position.copy(lamp.position);
  scene.add(beam);

  // The Moorish Castle's tower of homage, above the town at the north end.
  const cx = -5.6;
  const cz = 1.35;
  const stone = new MeshStandardMaterial({ color: '#cfa877', roughness: 0.95 });
  put(new BoxGeometry(0.4, 1.3, 0.4), stone, cx, ground(cx, cz) - 0.3, cz);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) put(new BoxGeometry(0.1, 0.1, 0.1), stone, cx + a * 0.15, ground(cx, cz) + 0.39, cz + b * 0.15);

  // Cable car, from the town to the top station.
  const from = new Vector3(0.6, ground(0.6, 2.5) + 0.35, 2.5);
  const to = new Vector3(-0.2, ground(-0.2, -0.75) + 0.25, -0.75);
  put(new BoxGeometry(0.26, 0.3, 0.24), new MeshStandardMaterial({ color: '#c9bfae', roughness: 0.9 }), to.x, to.y - 0.2, to.z);
  put(new BoxGeometry(0.34, 0.34, 0.3), white, from.x, from.y - 0.18, from.z);
  const wire = put(new CylinderGeometry(0.008, 0.008, from.distanceTo(to), 5), new MeshBasicMaterial({ color: '#2a3550' }), 0, 0, 0);
  wire.position.copy(from).lerp(to, 0.5);
  wire.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
  const car = put(new BoxGeometry(0.2, 0.2, 0.15), red, 0, 0, 0);
  return { beam, bm, car, from, to };
}

/* ---------- Sea ---------- */

const MAX = 12;
function seaMesh() {
  const h = document.createElement('canvas');
  const W = 256;
  h.width = W;
  h.height = 128;
  const ctx = h.getContext('2d');
  const img = ctx.createImageData(W, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < W; i++) {
    const y = shape(lerp(X0, X1, i / (W - 1)), lerp(Z0, Z1, j / 127));
    const k = (j * W + i) * 4;
    img.data[k] = clamp((y + 1.4) / 1.6, 0, 1) * 255;
    img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const land = new CanvasTexture(h);
  land.flipY = false;
  const u = {
    t: { value: 0 }, land: { value: land }, night: { value: 0 }, wind: { value: 0 },
    near: { value: new Color('#0a4fc0') }, far: { value: new Color('#3f97ee') },
    things: { value: Array.from({ length: MAX }, () => new Vector4(0, 0, 0, 0)) },
    ring: { value: Array.from({ length: 6 }, () => new Vector4(0, 0, -9, 0)) },
    eye: { value: new Vector3() },
  };
  const mat = new ShaderMaterial({
    uniforms: u,
    vertexShader: `
      varying vec3 p; uniform float t; uniform float wind;
      void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;
        float f=smoothstep(40.,8.,abs(p.x))*smoothstep(-16.,0.,p.z);
        p.y+=f*(.05+.05*wind)*(sin(p.x*1.3+t*1.1)+sin(p.z*1.9-t*(1.4+wind)+p.x*.5));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p; uniform float t,night,wind; uniform sampler2D land; uniform vec3 near,far,eye;
      uniform vec4 things[${MAX}]; uniform vec4 ring[6];
      float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float d=distance(p,eye);
        float w=n(p.xz*vec2(1.5,3.4)+vec2(t*.25,-t*(.5+wind)))*.6+n(p.xz*vec2(3.6,8.)-vec2(t*.4,t*(.35+wind)))*.4;
        vec3 deep=mix(near,vec3(.012,.035,.12),night), pale=mix(far,vec3(.05,.10,.26),night);
        vec3 c=mix(deep,pale,smoothstep(9.,42.,d)*.85+w*.2);
        c+=smoothstep(.63,.70,w)*mix(vec3(.16,.26,.34),vec3(.05,.08,.15),night)*smoothstep(46.,14.,d);
        vec2 uv=vec2((p.x+11.)/22.,(p.z+5.)/11.);
        float l=0.; if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) l=texture2D(land,uv).r;
        vec3 foam=mix(vec3(.93,.98,1.),vec3(.28,.36,.55),night);
        c=mix(c,mix(vec3(.16,.62,.86),vec3(.03,.10,.25),night),smoothstep(.12,.72,l)*.65);
        float edge=l+sin(t*.9+p.x*2.)*.035+w*.18;
        c=mix(c,foam,smoothstep(.76,.86,edge)*.9);
        for(int i=0;i<${MAX};i++){
          float q=distance(p.xz,things[i].xy), a=things[i].w;
          c*=1.-.42*a*smoothstep(things[i].z*1.25,things[i].z*.3,q);
          float r=things[i].z*(1.02+.06*sin(t*2.+float(i)*3.+atan(p.z-things[i].y,p.x-things[i].x)*5.));
          c=mix(c,foam,a*.42*smoothstep(.13,.0,abs(q-r)));
        }
        for(int i=0;i<6;i++){
          float age=t-ring[i].z; if(age<0.||age>2.2) continue;
          float q=distance(p.xz,ring[i].xy);
          c=mix(c,foam,ring[i].w*(1.-age/2.2)*smoothstep(.2,.0,abs(q-age*2.6)));
        }
        gl_FragColor=vec4(c,smoothstep(130.,70.,d));
      }`,
    transparent: true,
  });
  const g = new PlaneGeometry(260, 170, 200, 200);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -25);
  const mesh = new Mesh(g, mat);
  mesh.renderOrder = -1;
  return { mesh, u };
}

/* ---------- The Levanter: the cloud that sits on the Rock in an east wind ---------- */

function cloud(scene) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 58, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(250,252,255,.72)');
  g.addColorStop(1, 'rgba(235,242,252,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const map = new CanvasTexture(c);
  const puffs = [];
  for (let i = 0; i < (small ? 34 : 60); i++) {
    const m = new SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, blending: NormalBlending });
    const s = new Sprite(m);
    s.userData = { x: rand(-7.4, 3.8), life: Math.random(), size: rand(1.6, 3.4), speed: rand(0.05, 0.1) };
    scene.add(s);
    puffs.push(s);
  }
  return (amount, night, dt) => {
    for (const s of puffs) {
      const d = s.userData;
      d.life = (d.life + d.speed * dt) % 1;
      const a = Math.sin(d.life * Math.PI);
      s.visible = amount > 0.01;
      s.position.set(d.x + d.life * 1.1, ridge(d.x) + 0.35 + Math.sin(d.life * 3) * 0.55, -1.6 + d.life * 4.2);
      s.scale.set(d.size * (1.2 + d.life), d.size * 0.62 * (0.8 + d.life * 0.6), 1);
      s.material.opacity = a * amount * 0.8;
      s.material.color.setScalar(lerp(1, 0.22, night));
    }
  };
}

/* ---------- The scene ---------- */

export function makeRock(canvas) {
  const stage = makeStage(canvas, { fov: 30, env: 0.35 });
  const { scene, camera } = stage;
  scene.add(rockMesh());
  const { glass, rank } = town(scene);
  const marks = landmarks(scene);
  const sea = seaMesh();
  scene.add(sea.mesh);
  const levanter = cloud(scene);

  const sun = new DirectionalLight('#fff1d6', 3.1);
  sun.position.set(-11, 13, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -9, near: 1, far: 50 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const sky = new HemisphereLight('#cfe8ff', '#6d86ad', 1.1);
  scene.add(sun, sky);

  let half = 11;
  let reach = 0.4;
  stage.onResize = (w, h) => {
    const a = w / h;
    // Keep the whole Rock in shot when there is room, crop its ends when not.
    const want = a > 1.15 ? 21.5 : lerp(9.8, 21.5, clamp((a - 0.45) / 0.7, 0, 1));
    const dist = Math.max(23, want / (2 * Math.tan((camera.fov * Math.PI) / 360) * a));
    reach = Math.tan((camera.fov * Math.PI) / 360) * a;
    half = Math.min(11, dist * Math.tan((camera.fov * Math.PI) / 360) * a);
    camera.position.set(0.2, 4.7, dist);
    camera.lookAt(0.2, a > 1 ? 2.85 : lerp(3.6, 2.9, clamp((a - 0.45) / 0.55, 0, 1)), 0);
    sea.u.eye.value.copy(camera.position);
  };

  /* Tools */
  const world = new World(ground, normal);
  const seaAt = (x, z) => sea.u.t.value && 0.05 * (Math.sin(x * 1.3 + sea.u.t.value * 1.1) + Math.sin(z * 1.9 - sea.u.t.value * 1.4 + x * 0.5));
  world.sea = seaAt;
  const kit = TOOLBOX.slice(0, small ? 6 : TOOLBOX.length);
  const things = kit.map((make, i) => {
    const { g, balls, mass } = make();
    const k = (small ? 0.86 : 1.16) * (i === 0 ? 1.12 : 1);
    const body = new Body(balls, mass, k);
    const holder = new Group();
    g.scale.setScalar(k);
    g.position.copy(body.com).negate();
    holder.add(g);
    scene.add(holder);
    body.holder = holder;
    world.bodies.push(body);
    // The van floats the right way up. The rest can please themselves.
    body.upright = i === 0;
    return body;
  });
  function drop(b, i) {
    const spread = Math.min(half - 1.4, 8.2);
    b.p.set(lerp(-spread, spread, ((i * 5) % kit.length) / (kit.length - 1)) + rand(-0.4, 0.4), 11 + i * 1.5, rand(0.6, 2.2));
    b.q.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    b.v.set(rand(-1, 1), -3, rand(0, 1.2));
    b.w.set(rand(-3, 3), rand(-3, 3), rand(-3, 3));
    b.place();
  }
  things.forEach(drop);
  world.limit = (b, dt) => {
    // Invisible hands that keep everything in the bay, in front of the Rock.
    const x = Math.min(10.4, reach * (camera.position.z - Math.max(0, b.p.z))) - b.radius * 0.75;
    if (b.p.x > x) b.v.x -= (b.p.x - x) * 26 * dt;
    if (b.p.x < -x) b.v.x += (-x - b.p.x) * 26 * dt;
    if (b.p.z > 6) b.v.z -= (b.p.z - 6) * 26 * dt;
    if (b.wet && b.p.z < 5) b.v.z += 1.3 * dt;
    if (b.p.z < -1) b.v.z += 9 * dt;
    if (b.upright && b.wet && !b.held) {
      up.set(0, 1, 0).applyQuaternion(b.q);
      const over = up.y < -0.9 ? 1 : 0;
      b.w.addScaledVector(up.cross(UP), 9 * dt);
      b.w.x += over * 6 * dt;
    }
    if (b.p.y < -3 || b.p.y > 30 || !(b.p.lengthSq() < 5000)) drop(b, 0);
  };
  const up = new Vector3();
  const UP = new Vector3(0, 1, 0);
  let ringAt = 0;
  const ripple = (x, z, a) => {
    sea.u.ring.value[ringAt].set(x, z, sea.u.t.value, a);
    ringAt = (ringAt + 1) % 6;
  };
  let quiet = 0;
  world.onHit = (b, speed, wet) => {
    if (wet) ripple(b.p.x, b.p.z, clamp(speed / 8, 0.3, 1));
    if (stage.now < quiet) return;
    quiet = stage.now + 0.07;
    (wet ? sound.splash : sound.thud)(clamp(speed / 12, 0.15, 1));
  };
  if (calm) for (let i = 0; i < 1400; i++) world.step(1 / 120);

  const state = { wind: 0, windTo: 0, night: 0, nightTo: 0, lit: 0, litTo: 0 };
  const plane = new Plane();
  const at = new Vector3();
  const facing = new Vector3();
  const pick = () => {
    if (state.night) return null;
    let best = null;
    let near = Infinity;
    for (const b of things) for (const s of b.balls) {
      const c = at.copy(b.p).add(s.o);
      const d = stage.ray.ray.distanceToPoint(c);
      const far = c.distanceTo(camera.position);
      if (d < s.r * 1.25 && far < near) {
        near = far;
        best = b;
      }
    }
    return best;
  };
  stage.hit = pick;
  let held = null;
  stage.onDown = () => {
    held = pick();
    if (held) {
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(facing), held.p);
      stage.ray.ray.intersectPlane(plane, at);
      const o = at.clone().sub(held.p).applyQuaternion(held.q.clone().invert());
      held.held = { o, to: at.clone() };
      canvas.style.cursor = 'grabbing';
      return;
    }
    // A slap on the water.
    plane.set(new Vector3(0, 1, 0), 0);
    if (!stage.ray.ray.intersectPlane(plane, at) || at.z < 2.5) return;
    ripple(at.x, at.z, 1);
    sound.splash(0.6);
    for (const b of things) {
      const d = Math.hypot(b.p.x - at.x, b.p.z - at.z);
      if (d < 4) b.v.add(new Vector3((b.p.x - at.x) * 1.4, 5.5, (b.p.z - at.z) * 0.8).multiplyScalar((1 - d / 4) * (b.wet ? 1 : 0.2)));
    }
  };
  stage.onMove = () => {
    if (held) stage.ray.ray.intersectPlane(plane, held.held.to);
    else canvas.style.cursor = pick() ? 'grab' : '';
  };
  stage.onUp = () => {
    if (!held) return;
    held.v.z = clamp(held.v.z, -6, 3);
    held.held = null;
    held = null;
    canvas.style.cursor = '';
  };

  /* Weather and night */
  const pane = new Color();
  const off = new Color('#3d5877');
  const black = new Color('#0c1730');
  const on = new Color('#ffcf6b');
  let shown = -1;
  let acc = 0;
  stage.update = (dt, t) => {
    stage.now = t;
    state.wind = ease(state.wind, state.windTo, 1.4, dt);
    state.night = state.nightTo;
    state.lit = ease(state.lit, state.litTo, 1.1, dt);
    const { wind, night } = state;
    sea.u.t.value = calm ? 1 : t;
    sea.u.wind.value = wind;
    sea.u.night.value = night;
    sea.u.near.value.set('#0a4fc0').lerp(pane.set('#245a8c'), wind * 0.7);
    sea.u.far.value.set('#3f97ee').lerp(pane.set('#8fb2cc'), wind * 0.7);
    sun.intensity = lerp(lerp(2.9, 1.1, wind), 0.42, night);
    sun.color.set(night ? '#6f8cff' : '#fff1d6');
    sky.intensity = lerp(lerp(0.55, 1.35, wind), 0.22, night);
    sky.color.set(night ? '#4d6dff' : '#cfe8ff');
    sky.groundColor.set(night ? '#0a1240' : '#6d86ad');
    scene.environmentIntensity = lerp(0.35, 0.02, night);
    levanter(wind, night, calm ? 0 : dt * (1 + wind));
    marks.bm.uniforms.a.value = night * 0.75;
    marks.beam.rotation.y = calm ? 0.4 : t * 0.55;
    const c = calm ? 0.4 : (1 - Math.cos(t * 0.22)) / 2;
    marks.car.position.copy(marks.from).lerp(marks.to, c);
    marks.car.position.y -= 0.12;
    const key = night ? Math.round(state.lit * 300) : -2;
    if (key !== shown) {
      shown = key;
      for (let i = 0; i < rank.length; i++) glass.setColorAt(i, night ? (rank[i] < state.lit ? on : black) : off);
      glass.instanceColor.needsUpdate = true;
    }
    // The Levanter comes over the top from the east, so towards us, in gusts.
    world.wind.set(Math.sin(t * 0.7) * 2.6, Math.max(0, Math.sin(t * 2.3)) * 3, 3 + Math.sin(t * 1.3) * 2.5).multiplyScalar(wind * 1.7);
    acc = Math.min(acc + dt, 0.05);
    while (acc > 1 / 120) {
      world.step(1 / 120);
      acc -= 1 / 120;
    }
    things.forEach((b, i) => {
      b.holder.position.copy(b.p);
      b.holder.quaternion.copy(b.q);
      b.holder.visible = !night;
      sea.u.things.value[i]?.set(b.p.x, b.p.z, b.radius * 0.72, night ? 0 : clamp(1 - (b.p.y - 0.2) / 2.2, 0, 1) * (b.p.z > 3 ? 1 : 0));
    });
  };
  stage.setWind = (v) => { state.windTo = v; };
  stage.setNight = (v) => { state.nightTo = v; state.lit = v ? state.lit * 0.3 : 0; };
  stage.setLit = (v) => { state.litTo = v; };
  stage.shake = () => things.forEach(drop);
  return stage;
}
