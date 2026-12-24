import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry,
  CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NormalBlending, Plane, PlaneGeometry, Quaternion, RepeatWrapping, RGBAFormat,
  ShaderMaterial, Sprite,
  SpriteMaterial, UnsignedByteType, Vector3, Vector4,
} from 'three';
import { calm, clamp, ease, lerp, makeStage, rand, seeded, small, smooth } from './stage.js';
import { Body, World } from './physics.js';
import { TOOLBOX } from './tools.js';
import * as sound from './sound.js';

/* ---------- The Rock, the way everybody pictures it ---------- */

// Three lines drawn across it from left to right. The sky line; the lip of the
// great cliff, where scrub gives way to bare stone; and the top of the green
// apron of scree at its foot.
const SKY = [
  [-9.4, 0], [-9.1, 0.3], [-8.7, 1.15], [-8.2, 2.35], [-7.7, 3.55], [-7.2, 4.85], [-6.7, 5.95], [-6.2, 6.95], [-5.8, 7.6],
  [-5.45, 7.8], [-5.0, 7.5], [-4.3, 6.8], [-3.4, 6.0], [-2.4, 5.35], [-1.2, 4.8], [0, 4.4], [1.2, 4.05], [2.4, 3.65],
  [3.6, 3.15], [4.8, 2.5], [6, 1.8], [7, 1.2], [7.8, 0.75], [8.6, 0.42], [9.3, 0],
];
const LIP = [
  [-9.4, 0], [-8.7, 1.1], [-7.7, 3.45], [-6.7, 5.8], [-5.8, 7.4], [-5.45, 7.45], [-5.0, 6.3], [-4.5, 5.45], [-3.8, 4.85],
  [-3.0, 4.45], [-2.2, 3.75], [-1.4, 3.15], [-0.4, 2.95], [0.8, 2.85], [1.9, 2.9], [2.7, 2.3], [3.6, 1.2], [9.3, 0],
];
const SCREE = [
  [-9.4, 0], [-7.6, 0.25], [-5.8, 0.4], [-4.9, 1.0], [-3.9, 1.75], [-3.0, 2.05], [-2.2, 1.45], [-1.4, 0.7], [-0.4, 0.45],
  [0.9, 0.55], [2.0, 1.1], [3.0, 1.5], [3.6, 1.15], [9.3, 0],
];
// Just short of the headline, so the letters stay readable.
const TALL = 0.915;
function along(line, x) {
  if (x <= line[0][0] || x >= line[line.length - 1][0]) return 0;
  let i = 1;
  while (line[i][0] < x) i++;
  const [x0, y0] = line[i - 1];
  const [x1, y1] = line[i];
  return lerp(y0, y1, (x - x0) / (x1 - x0)) * TALL;
}
const ridge = (x) => (along(SKY, x - 0.12) + along(SKY, x) + along(SKY, x + 0.12)) / 3;
const TABLE = (() => {
  const r = seeded(97);
  return Float32Array.from({ length: 65536 }, () => r());
})();
const hash = (x, y) => TABLE[((x & 255) << 8) | (y & 255)];
function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(0, 1, x - xi);
  const v = smooth(0, 1, y - yi);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 3) * 0.17;

const crease = (x, y) => 1 - Math.abs(noise(x, y) * 2 - 1);

const crestAt = (x) => -2.5 + (noise(x * 1.1, 4) - 0.5) * 0.3;
const SHORE = 3.1;

function shape(x, z) {
  const big = smooth(0.8, 3, ridge(x));
  const top = ridge(x) + big * ((crease(x * 1.9, 11) - 0.5) * 0.2 + (noise(x * 5.6, 3) - 0.5) * 0.16);
  const lip = Math.min(top - 0.02, along(LIP, x) + big * ((noise(x * 2.3, 21) - 0.5) * 0.45 + (noise(x * 6.7, 23) - 0.5) * 0.18));
  const foot = Math.min(lip, along(SCREE, x) + (noise(x * 2.1, 41) - 0.5) * 0.3 * big);
  const d = z - crestAt(x);
  let h;
  if (d < 0) {
    h = top * (1 - smooth(0, 1, clamp(-d / 1.6, 0, 1) ** 1.3));
  } else {
    // Buttresses and flutes: the whole face steps in and out along its length,
    // leaning a little as it climbs.
    const lean = x + (z + 1) * 0.12;
    const rib = (crease(lean * 0.85 + 0.4, 51) - 0.5) * 0.75 + (crease(lean * 2.3, 53) - 0.5) * 0.4
      + (crease(lean * 5.6 + (fbm(x * 2, z * 2) - 0.5), 57) - 0.5) * 0.17;
    const a = 0.12 + (top - lip) * 1.12 + rib * big * smooth(0.3, 2, lip - foot);
    const b = a + (lip - foot) * 0.24 + 0.05;
    const c = b + foot * 1.55 + 0.1;
    if (d < a) {
      // The shoulder above the cliff.
      const t = clamp(d / Math.max(a, 0.05), 0, 1);
      h = lerp(top, lip, t ** 1.12);
      h += (fbm(x * 1.7 + 5, z * 1.7) - 0.5) * 0.7 * big * Math.sin(t * Math.PI) - (crease(x * 1.5 + z * 0.5, z * 0.4) - 0.5) * 0.3 * big * t * (1 - t) * 2;
    } else if (d < b) {
      // The cliff, broken by a couple of ledges.
      const t = (d - a) / (b - a);
      const step = t + Math.sin(t * 6.283 * 2 + noise(x * 1.3, 61) * 6) * 0.045 * (1 - Math.abs(t * 2 - 1));
      h = lerp(lip, foot, clamp(step, 0, 1));
    } else {
      const t = clamp((d - b) / (c - b), 0, 1);
      h = foot * (1 - t) ** 1.25 + (fbm(x * 2.3, z * 2.3 + 8) - 0.5) * 0.4 * Math.min(1, foot) * (1 - t);
    }
  }
  // A strip of flat ground along the water for the town.
  const shore = SHORE + Math.sin(x * 1.1 + 1) * 0.16 - smooth(6, 9, x) * 1.3 - smooth(-7.4, -9.2, x) * 1.7;
  const land = smooth(-9.35, -8.9, x) * (1 - smooth(8.8, 9.4, x)) * (1 - smooth(shore - 0.1, shore + 0.3, z)) * smooth(-4.4, -3.8, z);
  return Math.max(h, land * 0.2) - (1 - Math.max(land, d < 0 ? smooth(0.05, 0.4, h) : 0)) * 1.4;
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

/** How much scrub grows here. Shared by the ground colour and the trees. */
function scrub(x, z, h, up) {
  const patch = fbm(x * 1.25 + 20, z * 1.25 + 4) - 0.5;
  return smooth(0.42, 0.6, up + patch * 0.55) * smooth(0.2, 0.42, h);
}

/**
 * A square of stone that repeats without a seam. Red and green hold the slope
 * of the surface, blue its height, alpha a softer noise for stains.
 */
function stone() {
  const S = 512;
  const wrap = (x, y, p) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(0, 1, x - xi);
    const v = smooth(0, 1, y - yi);
    const at = (i, j) => hash((((i % p) + p) % p) + p * 3, (((j % p) + p) % p) + p);
    return lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
  };
  // Broken blocks: the distance to the nearest joint between them.
  const joints = (x, y, p) => {
    let a = 9;
    let b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(x) + i;
      const cy = Math.floor(y) + j;
      const wx = ((cx % p) + p) % p;
      const wy = ((cy % p) + p) % p;
      const q = Math.hypot(cx + hash(wx + 90, wy + p) - x, cy + hash(wx + p, wy + 170) - y);
      if (q < a) { b = a; a = q; } else if (q < b) b = q;
    }
    return b - a;
  };
  const H = new Float32Array(S * S);
  const A = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S;
    const v = j / S;
    const wob = wrap(u * 6, v * 6, 6) * 0.9;
    let f = 0;
    let amp = 0.5;
    for (let o = 0, p = 6; o < 7; o++, p *= 2) {
      const n = wrap(u * p + wob, v * p, p);
      f += amp * (o < 3 ? 1 - Math.abs(n * 2 - 1) : n);
      amp *= 0.6;
    }
    // Joints come and go, and bend. Drawn evenly they look like giraffe skin.
    const kink = (wrap(u * 14, v * 14, 14) - 0.5) * 0.9 + (wrap(u * 40, v * 40, 40) - 0.5) * 0.4;
    const here = smooth(0.46, 0.7, wrap(u * 5 + 0.3, v * 5, 5));
    const also = smooth(0.5, 0.72, wrap(u * 8, v * 8 + 0.6, 8));
    const cut = (1 - smooth(0, 0.2, joints(u * 4 + kink * 0.5 + wob * 0.4, v * 11 + kink + wob, 44))) * here * 0.26
      + (1 - smooth(0, 0.16, joints(u * 11 + kink, v * 22 + kink, 22))) * also * 0.16;
    H[j * S + i] = f * 0.8 + 0.12 - cut;
    A[j * S + i] = wrap(u * 4, v * 4, 4) * 0.5 + wrap(u * 9, v * 9, 9) * 0.3 + wrap(u * 23, v * 23, 23) * 0.2;
  }
  const px = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const k = j * S + i;
    const gx = H[j * S + ((i + 1) % S)] - H[j * S + ((i + S - 1) % S)];
    const gy = H[((j + 1) % S) * S + i] - H[((j + S - 1) % S) * S + i];
    px[k * 4] = clamp(128 + gx * 620, 0, 255);
    px[k * 4 + 1] = clamp(128 + gy * 620, 0, 255);
    px[k * 4 + 2] = clamp(H[k] * 255, 0, 255);
    px[k * 4 + 3] = clamp(A[k] * 255, 0, 255);
  }
  const t = new DataTexture(px, S, S, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function rockMesh() {
  const COLS = small ? 300 : 560;
  const ROWS = small ? 170 : 300;
  // Rows are spaced along the ground rather than along the map, so a cliff
  // gets as much detail as a field. Columns crowd together at the North Face.
  const xs = [];
  {
    const weigh = (x) => 1 + 0.7 * smooth(-9.4, -8.8, x) * (1 - smooth(2.4, 3.6, x));
    const M = 2000;
    let sum = 0;
    const run = [0];
    for (let i = 1; i <= M; i++) run.push((sum += weigh(lerp(X0, X1, i / M))));
    for (let i = 0, k = 0; i <= COLS; i++) {
      const want = (i / COLS) * sum;
      while (k < M - 1 && run[k + 1] < want) k++;
      xs.push(lerp(X0, X1, (k + (want - run[k]) / (run[k + 1] - run[k] || 1)) / M));
    }
  }
  const FINE = small ? 260 : 420;
  const n = (COLS + 1) * (ROWS + 1);
  const pos = new Float32Array(n * 3);
  const line = new Float32Array(FINE + 1);
  const run = new Float32Array(FINE + 1);
  for (let i = 0; i <= COLS; i++) {
    const x = xs[i];
    const back = crestAt(x) - 0.5;
    for (let k = 0; k <= FINE; k++) line[k] = shape(x, lerp(Z0, Z1, k / FINE));
    for (let k = 1; k <= FINE; k++) {
      const z = lerp(Z0, Z1, k / FINE);
      const step = Math.hypot((Z1 - Z0) / FINE, line[k] - line[k - 1]);
      run[k] = run[k - 1] + step * (z < back ? 0.2 : line[k] < -0.5 ? 0.1 : 1);
    }
    for (let j = 0, k = 0; j <= ROWS; j++) {
      const want = (j / ROWS) * run[FINE];
      while (k < FINE - 1 && run[k + 1] < want) k++;
      const f = clamp((want - run[k]) / (run[k + 1] - run[k] || 1), 0, 1);
      const o = (i * (ROWS + 1) + j) * 3;
      pos[o] = x;
      pos[o + 1] = lerp(line[k], line[k + 1], f);
      pos[o + 2] = lerp(Z0, Z1, (k + f) / FINE);
    }
  }
  const index = new Uint32Array(COLS * ROWS * 6);
  let q = 0;
  for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
    const a = i * (ROWS + 1) + j;
    const b = a + ROWS + 1;
    index.set([a, a + 1, b, b, a + 1, b + 1], q);
    q += 6;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeVertexNormals();

  // Push the steep parts in and out along the bedding, so cliffs have ledges.
  const nrm = g.getAttribute('normal').array;
  for (let k = 0; k < n; k++) {
    const o = k * 3;
    const steep = smooth(0.78, 0.4, nrm[o + 1]) * smooth(0.3, 0.9, pos[o + 1]);
    if (!steep) continue;
    const x = pos[o];
    const y = pos[o + 1];
    const bed = y * 0.55 + x * 0.1 + noise(x * 1.4, y) * 0.35;
    const out = ((crease(x * 3.4 + noise(x, y) * 0.8, bed * 1.5) - 0.5) * 0.13 + (noise(x * 9, bed * 7) - 0.5) * 0.085) * steep;
    for (let c = 0; c < 3; c++) pos[o + c] += nrm[o + c] * out;
  }
  g.computeVertexNormals();

  // How shut-in each spot is, and how green.
  const feel = new Float32Array(n * 2);
  const up = g.getAttribute('normal').array;
  for (let k = 0; k < n; k++) {
    const x = pos[k * 3];
    const y = pos[k * 3 + 1];
    const z = pos[k * 3 + 2];
    let shut = 0;
    for (let a = 0; a < 8; a++) {
      const cx = Math.cos(a * 0.785);
      const cz = Math.sin(a * 0.785);
      let high = 0;
      for (const r of [0.14, 0.34, 0.75]) high = Math.max(high, (ground(x + cx * r, z + cz * r) - y) / r);
      shut += high / Math.sqrt(1 + high * high);
    }
    feel[k * 2] = clamp(1.12 - shut / 8, 0.25, 1);
    feel[k * 2 + 1] = scrub(x, z, y, up[k * 3 + 1]);
  }
  g.setAttribute('feel', new BufferAttribute(feel, 2));

  const mat = new MeshStandardMaterial({ roughness: 0.96 });
  const tex = stone();
  const lin = (hex) => {
    const c = new Color(hex);
    return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;
  };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.stone = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 feel; varying vec2 vFeel; varying vec3 vP; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFeel=feel; vP=position; vN=normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D stone; varying vec2 vFeel; varying vec3 vP; varying vec3 vN;
        vec3 wgt; float leafy, shut;
        // The same stone laid on from three sides and blended, so no face is stretched.
        vec4 tri(float s){
          return texture2D(stone,vP.zy*s)*wgt.x+texture2D(stone,vP.xz*s+.37)*wgt.y+texture2D(stone,vP.xy*s+.71)*wgt.z;
        }
        vec3 bump(float s){
          vec2 a=texture2D(stone,vP.zy*s).xy*2.-1., b=texture2D(stone,vP.xz*s+.37).xy*2.-1., c=texture2D(stone,vP.xy*s+.71).xy*2.-1.;
          return vec3(0.,a.y,a.x)*wgt.x+vec3(b.x,0.,b.y)*wgt.y+vec3(c.x,c.y,0.)*wgt.z;
        }`)
      .replace('#include <color_fragment>', `
        vec3 gn=normalize(vN);
        wgt=pow(abs(gn),vec3(5.)); wgt/=wgt.x+wgt.y+wgt.z;
        shut=vFeel.x;
        vec4 big=tri(.13), mid=tri(.42), fine=tri(1.35);
        float body=mid.b*.6+fine.b*.4;
        // Limestone: pale, greyer in the hollows, rusty where water has run.
        vec3 rock=mix(${lin('#8b8780')},${lin('#efe7d8')},smoothstep(.28,.72,body+(big.a-.5)*.5));
        rock=mix(rock,${lin('#c98f55')},smoothstep(.52,.72,big.a+(mid.a-.5)*.5)*.42);
        float bed=vP.y+vP.x*.16+(big.a-.5)*.9;
        rock*=1.-.1*smoothstep(.55,.95,sin(bed*15.+mid.a*6.))*(1.-gn.y);
        // Water marks, long and upright, dark and pale by turns.
        float face=smoothstep(.62,.3,gn.y);
        vec2 fall=vec2(vP.x*.8+vP.z*.35+(mid.a-.5)*.05,vP.y*.055);
        float run=texture2D(stone,fall).a*.6+texture2D(stone,fall*vec2(2.7,1.6)+.3).a*.4;
        rock=mix(rock,${lin('#5b5955')},smoothstep(.5,.68,run)*face*.62);
        rock=mix(rock,${lin('#fff6e6')},smoothstep(.47,.34,run)*face*.4);
        rock*=mix(.42,1.,smoothstep(.2,.5,fine.b*.5+mid.b*.5));
        // Scrub: olive, pine and dry grass, thinning out over the stone.
        leafy=smoothstep(.34,.74,vFeel.y+(mid.b-.5)*.9+(fine.a-.5)*.9+(fine.b-.5)*.5);
        vec3 leaf=mix(${lin('#263a1d')},${lin('#55682f')},smoothstep(.3,.7,mid.a*.6+fine.b*.4));
        leaf=mix(leaf,${lin('#9a8c52')},smoothstep(.56,.78,big.a+(fine.a-.5)*.6)*.42);
        leaf*=.62+.62*fine.b;
        vec3 skin=mix(rock,leaf,leafy);
        float low=1.-smoothstep(.2,.42,vP.y+(mid.a-.5)*.16);
        skin=mix(skin,mix(${lin('#d8c69c')},${lin('#c9bda6')},mid.b),low*.9);
        diffuseColor.rgb=skin*mix(.5,1.,shut);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 rough=bump(.42)*.95+bump(1.35)*.75+bump(4.1)*.32;
        vec3 on=normalize(gn-rough*mix(1.,.5,leafy)*(1.-low*.8));
        normal=normalize((viewMatrix*vec4(on,0.)).xyz);`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=shut*shut;');
  };
  const m = new Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Pines and olives on the slopes. Real ones, so the green has an edge to it. */
function trees(scene) {
  const rnd = seeded(23);
  const at = new Vector3();
  const spots = [];
  const want = small ? 1700 : 5600;
  for (let k = 0; k < want * 14 && spots.length < want; k++) {
    const x = rnd(-8.6, 8.4);
    const z = rnd(-3, 2.6);
    const h = ground(x, z);
    if (h < 0.3) continue;
    normal(x, z, at);
    if (rnd() > scrub(x, z, h, at.y) * 1.1 - 0.12 || at.y < 0.42) continue;
    spots.push([x, h, z, rnd(0.026, 0.06) * (rnd() < 0.12 ? 1.55 : 1)]);
  }
  const g = new IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = 0.8 + hash(Math.round(p.getX(i) * 40) + 99, Math.round(p.getY(i) * 40 + p.getZ(i) * 90) + 99) * 0.42;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  // Rounded shading, darker underneath, so each reads as foliage.
  g.setAttribute('normal', p.clone());
  g.normalizeNormals();
  const shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) shade.fill(lerp(0.5, 1.15, clamp(p.getY(i) * 0.6 + 0.5, 0, 1)), i * 3, i * 3 + 3);
  g.setAttribute('color', new BufferAttribute(shade, 3));
  const mesh = new InstancedMesh(g, new MeshStandardMaterial({ roughness: 1, vertexColors: true }), spots.length);
  const greens = ['#2c4722', '#3a5628', '#4b6530', '#243d20', '#5f7238'].map((c) => new Color(c));
  const m = new Matrix4();
  const q = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  spots.forEach(([x, y, z, r], i) => {
    m.compose(at.set(x, y + r * 0.45, z), q.setFromAxisAngle(Y, rnd(0, 6.28)), new Vector3(r * rnd(0.9, 1.35), r * rnd(0.8, 1.25), r * rnd(0.9, 1.35)));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, greens[Math.floor(rnd(0, 5))]);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

/* ---------- Town, lighthouse, cable car ---------- */

const shoreAt = (x) => SHORE - 0.35 - smooth(6, 9, x) * 1.3 - smooth(-7.4, -9.2, x) * 1.7;

function town(scene) {
  const rnd = seeded(41);
  const walls = ['#fff8ea', '#ffe2b0', '#ffc9a3', '#f7f3ec', '#ffd98c', '#f3b79a', '#e8eef5'].map((x) => new Color(x));
  const roofs = new Color('#c4583a');
  const spots = [];
  for (let k = 0; k < 9000 && spots.length < (small ? 150 : 210); k++) {
    const x = rnd(-8, 7.2);
    const z = rnd(0.2, 2.95);
    const h = ground(x, z);
    // Low along the water under the cliff, climbing a little to the south.
    if (h < 0.12 || h > lerp(0.3, 0.95, smooth(2.6, 4, x)) || z < 1.5 - smooth(2.4, 4, x) * 1.6 || z > shoreAt(x)) continue;
    if (spots.some((s) => Math.abs(s.x - x) < 0.24 && Math.abs(s.z - z) < 0.24)) continue;
    const block = x > 3.4 && rnd() < 0.3;
    spots.push({ x, z, h, w: rnd(0.16, 0.34), t: block ? rnd(0.42, 0.66) : rnd(0.15, 0.31), d: rnd(0.13, 0.2) });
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
  const cx = 4.3;
  let cz = -2;
  while (cz < 2 && ground(cx, cz) > 1.35) cz += 0.02;
  const stone = new MeshStandardMaterial({ color: '#cfa877', roughness: 0.95 });
  put(new BoxGeometry(0.4, 1.3, 0.4), stone, cx, ground(cx, cz) - 0.3, cz);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) put(new BoxGeometry(0.1, 0.1, 0.1), stone, cx + a * 0.15, ground(cx, cz) + 0.39, cz + b * 0.15);

  // The masts on the summit.
  const peak = -5.45;
  for (const [dx, tall] of [[-0.12, 0.3], [0.04, 0.46], [0.2, 0.24]]) put(new CylinderGeometry(0.012, 0.016, tall, 6), new MeshStandardMaterial({ color: '#55585c' }), peak + dx, ground(peak + dx, crestAt(peak)) + tall / 2 - 0.03, crestAt(peak));
  put(new BoxGeometry(0.34, 0.1, 0.16), stone, peak + 0.05, ground(peak, crestAt(peak)) + 0.03, crestAt(peak) + 0.05);

  // Cable car, from the town to the top station.
  const from = new Vector3(3.1, ground(3.1, 1.9) + 0.35, 1.9);
  const to = new Vector3(1.9, ground(1.9, -2.3) + 0.2, -2.2);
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
    s.userData = { x: rand(-6.6, 3.4), life: Math.random(), size: rand(1.6, 3.4), speed: rand(0.05, 0.1) };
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
  trees(scene);
  const { glass, rank } = town(scene);
  const marks = landmarks(scene);
  const sea = seaMesh();
  scene.add(sea.mesh);
  const levanter = cloud(scene);

  const sun = new DirectionalLight('#fff1d6', 3.1);
  sun.position.set(13, 10.5, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -9, near: 1, far: 50 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const sky = new HemisphereLight('#cfe8ff', '#6d86ad', 1.1);
  scene.add(sun, sky);
  // Only the tools move, so the shadows can be redrawn every other frame.
  sun.shadow.autoUpdate = false;
  let odd = false;

  let half = 11;
  let reach = 0.4;
  let mid = 0;
  stage.onResize = (w, h) => {
    const a = w / h;
    // Keep the whole Rock in shot when there is room, crop its ends when not.
    const want = a > 1.15 ? 21.5 : lerp(9.8, 21.5, clamp((a - 0.45) / 0.7, 0, 1));
    const dist = Math.max(23, want / (2 * Math.tan((camera.fov * Math.PI) / 360) * a));
    reach = Math.tan((camera.fov * Math.PI) / 360) * a;
    half = Math.min(11, dist * Math.tan((camera.fov * Math.PI) / 360) * a);
    mid = lerp(-3.1, 0.1, clamp((a - 0.45) / 0.8, 0, 1));
    camera.position.set(mid, 4.7, dist);
    camera.lookAt(mid, a > 1 ? 3.25 : lerp(3.6, 2.9, clamp((a - 0.45) / 0.55, 0, 1)), 0);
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
    b.p.set(mid + lerp(-spread, spread, ((i * 5) % kit.length) / (kit.length - 1)) + rand(-0.4, 0.4), 11 + i * 1.5, rand(0.6, 2.2));
    b.q.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    b.v.set(rand(-1, 1), -3, rand(0, 1.2));
    b.w.set(rand(-3, 3), rand(-3, 3), rand(-3, 3));
    b.place();
  }
  stage.resize();
  things.forEach(drop);
  world.limit = (b, dt) => {
    // Invisible hands that keep everything in the bay, in front of the Rock.
    const x = Math.min(10.4, reach * (camera.position.z - Math.max(0, b.p.z))) - b.radius * 0.75;
    const off = b.p.x - mid;
    if (off > x) b.v.x -= (off - x) * 26 * dt;
    if (off < -x) b.v.x += (-x - off) * 26 * dt;
    if (b.p.z > 6) b.v.z -= (b.p.z - 6) * 26 * dt;
    if (b.wet && b.p.z < 5) b.v.z += 1.3 * dt;
    // Nothing gets to park on the town.
    if (b.p.z < 3.7 && !b.held) b.v.z += 9 * dt;
    if (b.upright && b.wet && !b.held) {
      up.set(0, 1, 0).applyQuaternion(b.q);
      const over = up.y < -0.9 ? 1 : 0;
      b.w.addScaledVector(up.cross(UP), 9 * dt);
      b.w.x += over * 6 * dt;
    }
    if (b.p.y < -9 || b.p.y > 34 || !(b.p.lengthSq() < 5000)) drop(b, things.indexOf(b));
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
    odd = !odd;
    if (odd) sun.shadow.needsUpdate = true;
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
    sky.intensity = lerp(lerp(0.78, 1.35, wind), 0.22, night);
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
