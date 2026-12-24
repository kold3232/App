import {
  BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide,
  ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Path,
  Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const C = {
  navy: '#0b1f52', blue: '#0a56cf', sky: '#9fd3ff', red: '#e5262b', orange: '#ff5a1f',
  yellow: '#ffc21a', white: '#fbfaf6', steel: '#c9d0d8', wood: '#d99a55', brass: '#d8a23a', copper: '#d0713a',
};

const paint = (color, extra) =>
  new MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.2, ...extra });
const metal = (color, roughness = 0.24) => new MeshStandardMaterial({ color, metalness: 1, roughness });
const matte = (color, roughness = 0.7) => new MeshStandardMaterial({ color, roughness });

function add(group, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  return m;
}
const cyl = (r1, r2, h, n = 28) => new CylinderGeometry(r1, r2, h, n);
const box = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r);
const lathe = (pts, n = 36) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), n);
const extrude = (shape, depth, bevel = 0.04) => {
  const g = new ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 20,
  });
  g.translate(0, 0, -depth / 2);
  return g;
};

function hammer() {
  const g = new Group();
  add(g, lathe([[0, -1.15], [0.15, -1.13], [0.17, -0.9], [0.12, -0.1], [0.1, 0.9], [0, 0.92]]), paint(C.blue));
  add(g, lathe([[0, -1.16], [0.16, -1.14], [0.185, -0.9], [0.155, -0.45], [0.14, -0.44]]), matte('#10131c'));
  const steel = metal(C.steel, 0.2);
  add(g, box(0.36, 0.42, 0.36, 0.05), steel, 0, 0.95, 0);
  add(g, cyl(0.13, 0.17, 0.3), steel, 0.3, 0.97, 0, 0, 0, Math.PI / 2);
  add(g, cyl(0.24, 0.24, 0.2), steel, 0.5, 0.97, 0, 0, 0, Math.PI / 2);
  const claw = new Shape();
  claw.moveTo(0, 0.16);
  claw.quadraticCurveTo(-0.45, 0.2, -0.78, -0.26);
  claw.quadraticCurveTo(-0.42, 0.02, 0, -0.15);
  for (const z of [-0.1, 0.1]) add(g, extrude(claw, 0.08, 0.02), steel, -0.14, 0.99, z);
  return { g, balls: [[0, -0.95, 0, 0.2], [0, -0.45, 0, 0.17], [0, 0.05, 0, 0.16], [0, 0.5, 0, 0.17], [0.32, 0.95, 0, 0.27], [-0.35, 0.95, 0, 0.24]], mass: 1.6 };
}

function roller(sleeve = C.yellow) {
  const g = new Group();
  add(g, cyl(0.3, 0.3, 1.5), matte(sleeve, 0.95), 0, 0.85, 0, 0, 0, Math.PI / 2);
  for (const x of [-0.76, 0.76]) add(g, cyl(0.24, 0.24, 0.05), matte('#222a3a'), x, 0.85, 0, 0, 0, Math.PI / 2);
  const wire = new CatmullRomCurve3(
    [[0.78, 0.85], [1, 0.84], [1.02, 0.6], [0.98, 0.38], [0.6, 0.3], [0.12, 0.26], [0, 0.12], [0, -0.3]].map(([x, y]) => new Vector3(x, y, 0)),
  );
  add(g, new TubeGeometry(wire, 60, 0.05, 10), metal(C.steel, 0.2));
  add(g, lathe([[0, -1.2], [0.14, -1.17], [0.17, -0.95], [0.12, -0.55], [0.15, -0.25], [0.08, -0.12], [0, -0.12]]), paint(C.red));
  return { g, balls: [[-0.5, 0.85, 0, 0.3], [0, 0.85, 0, 0.3], [0.5, 0.85, 0, 0.3], [0.9, 0.5, 0, 0.12], [0, 0.1, 0, 0.14], [0, -0.4, 0, 0.17], [0, -0.95, 0, 0.18]], mass: 1.2 };
}

function spanner() {
  const s = new Shape();
  s.moveTo(-0.17, -0.8);
  s.lineTo(-0.13, 0.62);
  s.bezierCurveTo(-0.5, 0.78, -0.56, 1.2, -0.3, 1.45);
  s.lineTo(-0.19, 1.05);
  s.lineTo(0.08, 0.98);
  s.lineTo(0.24, 1.4);
  s.bezierCurveTo(0.56, 1.1, 0.46, 0.76, 0.13, 0.62);
  s.lineTo(0.17, -0.8);
  s.absarc(0, -1.05, 0.36, 0.95, Math.PI - 0.95, true);
  const hole = new Path();
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    hole[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.2, -1.05 + Math.sin(a) * 0.2);
  }
  s.holes.push(hole);
  const g = new Group();
  add(g, extrude(s, 0.13, 0.035), metal('#d6dce3', 0.16));
  return { g, balls: [[0, -1.05, 0, 0.32], [0, -0.55, 0, 0.17], [0, -0.05, 0, 0.17], [0, 0.45, 0, 0.17], [-0.22, 0.95, 0, 0.24], [0.2, 0.95, 0, 0.24]], mass: 1.8 };
}

function plunger() {
  const g = new Group();
  add(g, cyl(0.09, 0.1, 1.9), matte(C.wood, 0.55), 0, 0.35, 0);
  add(g, new SphereGeometry(0.12, 20, 14), matte(C.wood, 0.55), 0, 1.3, 0);
  add(g, lathe([[0.1, -0.42], [0.2, -0.46], [0.24, -0.58], [0.44, -0.7], [0.62, -0.98], [0.66, -1.16], [0.7, -1.2], [0.62, -1.22], [0.55, -1.02], [0.38, -0.8], [0.12, -0.66]]), paint(C.red, { side: DoubleSide, roughness: 0.5 }));
  return { g, balls: [[0, -0.85, 0, 0.45], [0.36, -1.03, 0, 0.24], [-0.36, -1.03, 0, 0.24], [0, -1.03, 0.36, 0.24], [0, -1.03, -0.36, 0.24], [0, 0.1, 0, 0.13], [0, 0.7, 0, 0.13], [0, 1.25, 0, 0.14]], mass: 1 };
}

export function bulb(on = 0.8) {
  const g = new Group();
  const glass = new MeshPhysicalMaterial({ color: '#ffe9a8', emissive: new Color('#ffb52e'), emissiveIntensity: on, roughness: 0.08, clearcoat: 1 });
  add(g, lathe([[0, 0.95], [0.3, 0.9], [0.55, 0.68], [0.64, 0.36], [0.56, 0.04], [0.36, -0.28], [0.27, -0.5], [0.25, -0.6]], 44), glass);
  const base = metal(C.brass, 0.3);
  add(g, cyl(0.27, 0.27, 0.42), base, 0, -0.76, 0);
  for (const y of [-0.62, -0.75, -0.88]) add(g, new TorusGeometry(0.275, 0.035, 10, 32), base, 0, y, 0, Math.PI / 2 + 0.08);
  add(g, cyl(0.2, 0.08, 0.13), matte('#1b1d24'), 0, -1.02, 0);
  return { g, balls: [[0, 0.33, 0, 0.62], [0, -0.35, 0, 0.32], [0, -0.82, 0, 0.27]], mass: 0.9, glass };
}

function cone() {
  const g = new Group();
  const orange = paint(C.orange, { roughness: 0.5 });
  add(g, box(1.3, 0.12, 1.3, 0.05), orange, 0, -0.75, 0);
  const at = (y) => lerpR(y);
  const lerpR = (y) => 0.48 - ((y + 0.7) / 1.7) * 0.38;
  const band = (a, b, m, o = 0) => add(g, cyl(at(b) + o, at(a) + o, b - a, 40), m, 0, (a + b) / 2, 0);
  band(-0.7, 1, orange);
  band(-0.32, 0.02, matte(C.white, 0.5), 0.012);
  band(0.32, 0.58, matte(C.white, 0.5), 0.012);
  return { g, balls: [[0.48, -0.68, 0.48, 0.17], [-0.48, -0.68, 0.48, 0.17], [0.48, -0.68, -0.48, 0.17], [-0.48, -0.68, -0.48, 0.17], [0, -0.38, 0, 0.42], [0, 0.15, 0, 0.29], [0, 0.72, 0, 0.18]], mass: 1 };
}

function tin() {
  const g = new Group();
  const steel = metal('#dfe4ea', 0.25);
  add(g, cyl(0.62, 0.62, 1.1, 44), steel);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = C.blue;
  x.fillRect(0, 0, 1024, 256);
  x.fillStyle = C.white;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (const cx of [256, 768]) {
    x.font = '900 104px "Gabarito Variable", Gabarito, sans-serif';
    x.fillText('RockServ', cx, 118);
    x.font = '700 38px "Gabarito Variable", Gabarito, sans-serif';
    x.fillText('Catalan Bay coral', cx, 198);
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  add(g, new CylinderGeometry(0.632, 0.632, 0.78, 44, 1, true), new MeshPhysicalMaterial({ map, roughness: 0.4, clearcoat: 0.6 }));
  for (const y of [-0.55, 0.55]) add(g, new TorusGeometry(0.615, 0.035, 10, 44), steel, 0, y, 0, Math.PI / 2);
  add(g, cyl(0.55, 0.55, 0.05, 40), paint('#ff6f5e'), 0, 0.53, 0);
  add(g, new TorusGeometry(0.64, 0.022, 8, 40, Math.PI), steel, 0, 0.36, 0, 0.5);
  return { g, balls: [[0.3, 0.27, 0.3, 0.33], [-0.3, 0.27, 0.3, 0.33], [0.3, 0.27, -0.3, 0.33], [-0.3, 0.27, -0.3, 0.33], [0.3, -0.27, 0.3, 0.33], [-0.3, -0.27, 0.3, 0.33], [0.3, -0.27, -0.3, 0.33], [-0.3, -0.27, -0.3, 0.33]], mass: 2 };
}

function screwdriver() {
  const g = new Group();
  const h = paint(C.yellow, { roughness: 0.2 });
  add(g, lathe([[0, -1.1], [0.18, -1.05], [0.24, -0.8], [0.24, -0.25], [0.15, -0.08], [0.17, 0.02], [0, 0.03]]), h);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(g, box(0.07, 0.5, 0.07, 0.03), matte('#12182b'), Math.cos(a) * 0.23, -0.55, Math.sin(a) * 0.23, 0, -a);
  }
  add(g, cyl(0.07, 0.07, 1.05), metal(C.steel, 0.15), 0, 0.5, 0);
  add(g, box(0.2, 0.2, 0.05, 0.02), metal(C.steel, 0.2), 0, 1.08, 0);
  return { g, balls: [[0, -0.8, 0, 0.26], [0, -0.35, 0, 0.26], [0, 0.2, 0, 0.12], [0, 0.65, 0, 0.11], [0, 1.05, 0, 0.12]], mass: 1 };
}

function tape() {
  const g = new Group();
  add(g, box(1.05, 1, 0.5, 0.2), paint(C.yellow));
  for (const z of [-0.255, 0.255]) {
    add(g, cyl(0.36, 0.36, 0.05, 40), matte('#12182b'), 0, 0.02, z, Math.PI / 2);
    add(g, cyl(0.2, 0.2, 0.06, 32), paint(C.white), 0, 0.02, z, Math.PI / 2);
  }
  add(g, new BoxGeometry(0.75, 0.025, 0.3), paint('#fff3b8'), 0.85, -0.42, 0);
  add(g, new BoxGeometry(0.03, 0.14, 0.32), metal(C.steel), 1.22, -0.47, 0);
  return { g, balls: [[-0.25, 0.22, 0, 0.28], [0.25, 0.22, 0, 0.28], [-0.25, -0.22, 0, 0.28], [0.25, -0.22, 0, 0.28], [0.75, -0.42, 0, 0.12], [1.12, -0.42, 0, 0.12]], mass: 1.5 };
}

function van() {
  const g = new Group();
  const white = paint(C.white, { roughness: 0.25 });
  const s = new Shape();
  s.moveTo(-1.2, -0.42);
  s.lineTo(-1.2, 0.55);
  s.quadraticCurveTo(-1.2, 0.68, -1.06, 0.68);
  s.lineTo(0.42, 0.68);
  s.quadraticCurveTo(0.58, 0.66, 0.68, 0.5);
  s.lineTo(0.92, 0.12);
  s.quadraticCurveTo(1.24, 0.06, 1.24, -0.14);
  s.lineTo(1.24, -0.42);
  s.closePath();
  add(g, extrude(s, 0.86, 0.06), white);
  const glass = new MeshPhysicalMaterial({ color: '#10203f', roughness: 0.06, clearcoat: 1 });
  const w = new Shape();
  w.moveTo(0.22, 0.12);
  w.lineTo(0.22, 0.5);
  w.lineTo(0.46, 0.5);
  w.lineTo(0.72, 0.12);
  w.closePath();
  add(g, extrude(w, 0.98, 0.01), glass);
  add(g, box(0.05, 0.5, 0.74, 0.02), glass, 0.86, 0.34, 0, 0, 0, 0.56);
  add(g, box(2.36, 0.13, 1.01, 0.02), paint(C.blue), 0, -0.2, 0);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const x = c.getContext('2d');
  x.font = '800 104px "Gabarito Variable", Gabarito, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = C.navy;
  x.fillText('RockServ', 256, 66);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const sign = new MeshStandardMaterial({ map, transparent: true, roughness: 0.4 });
  for (const side of [1, -1]) {
    const p = add(g, new BoxGeometry(1.2, 0.3, 0.001), sign, -0.5, 0.22, side * 0.5, 0, side < 0 ? Math.PI : 0);
    p.castShadow = false;
  }
  for (const wx of [-0.72, 0.74]) for (const z of [-0.45, 0.45]) {
    add(g, cyl(0.25, 0.25, 0.2, 28), matte('#14161d'), wx, -0.46, z, Math.PI / 2);
    add(g, cyl(0.13, 0.13, 0.22, 20), metal(C.steel), wx, -0.46, z, Math.PI / 2);
  }
  for (const z of [-0.32, 0.32]) add(g, new SphereGeometry(0.09, 16, 12), new MeshStandardMaterial({ color: '#fff', emissive: '#fff2c4', emissiveIntensity: 1 }), 1.26, -0.08, z);
  return { g, balls: [-0.8, -0.15, 0.5].flatMap((bx) => [[bx, 0.18, 0.05, 0.48], [bx, -0.3, 0.28, 0.32], [bx, -0.3, -0.28, 0.32]]).concat([[1, -0.18, 0.2, 0.28], [1, -0.18, -0.2, 0.28]]), mass: 3 };
}

function level() {
  const g = new Group();
  const y = paint(C.red);
  add(g, box(2.5, 0.42, 0.22, 0.04), y);
  add(g, box(2.52, 0.06, 0.26, 0.02), metal(C.steel, 0.3), 0, 0.2, 0);
  add(g, box(2.52, 0.06, 0.26, 0.02), metal(C.steel, 0.3), 0, -0.2, 0);
  const vial = new MeshPhysicalMaterial({ color: '#c8f03c', emissive: '#9ad400', emissiveIntensity: 0.35, roughness: 0.05, clearcoat: 1 });
  add(g, box(0.62, 0.26, 0.24, 0.03), matte(C.white));
  add(g, cyl(0.085, 0.085, 0.5), vial, 0, 0, 0.09, 0, 0, Math.PI / 2);
  for (const x of [-0.95, 0.95]) add(g, cyl(0.15, 0.15, 0.25), matte('#10131c'), x, 0, 0, Math.PI / 2);
  return { g, balls: [-1.1, -0.66, -0.22, 0.22, 0.66, 1.1].map((x) => [x, 0, 0, 0.21]), mass: 1.4 };
}

export const TOOLBOX = [van, hammer, roller, plunger, bulb, spanner, cone, tin, screwdriver, tape, level];
export { add, box, cyl, extrude, lathe, matte, metal, paint, roller };
