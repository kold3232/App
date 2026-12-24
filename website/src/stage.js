import {
  Color, NeutralToneMapping, PCFSoftShadowMap, PerspectiveCamera, PMREMGenerator,
  Raycaster, Scene, SRGBColorSpace, Vector2, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const small = Math.min(innerWidth, innerHeight) < 600;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent easing towards a target. */
export const ease = (v, target, rate, dt) => target + (v - target) * Math.exp(-rate * dt);
export const rand = (a, b) => a + Math.random() * (b - a);
/** Same scenery every visit. */
export function seeded(seed) {
  let s = seed;
  return (a = 0, b = 1) => {
    s = (s * 16807) % 2147483647;
    return a + ((s - 1) / 2147483646) * (b - a);
  };
}

let dprCap = small ? 1.5 : 2;

/**
 * One canvas with its own scene. Nothing is drawn while it is off screen, and
 * the pointer is reported in both screen (-1..1) and world terms.
 */
export function makeStage(canvas, { fov = 30, shadows = true, exposure = 1, env = 0.55 } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.setClearColor(new Color(0), 0);
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = env;
  pmrem.dispose();

  const camera = new PerspectiveCamera(fov, 1, 0.1, 400);
  const stage = {
    renderer, scene, camera, canvas,
    pointer: { ndc: new Vector2(0, 0), over: false, down: false },
    ray: new Raycaster(),
    w: 0, h: 0,
    onResize: null, update: null, onDown: null, onMove: null, onUp: null, hit: null,
  };

  let scale = 1;
  stage.resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, dprCap) * scale;
    if (w === stage.w && h === stage.h && dpr === stage.dpr) return;
    Object.assign(stage, { w, h, dpr });
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    stage.onResize?.(w, h);
    camera.updateProjectionMatrix();
  };

  // A slow machine gets fewer pixels, not fewer frames.
  let slow = 0;
  stage.frame = (dt, t) => {
    stage.resize();
    if (!stage.w) return;
    stage.update?.(dt, t);
    renderer.render(scene, camera);
    slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && scale > 0.55) {
      scale *= 0.8;
      slow = 0;
    }
  };

  const read = (e) => {
    const r = canvas.getBoundingClientRect();
    stage.pointer.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    stage.ray.setFromCamera(stage.pointer.ndc, camera);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    read(e);
    stage.pointer.over = stage.pointer.down = true;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    stage.onDown?.(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    read(e);
    stage.pointer.over = true;
    stage.onMove?.(e);
  });
  const end = (e) => {
    if (e.type === 'pointerleave' && stage.pointer.down) return;
    if (stage.pointer.down) stage.onUp?.(e);
    stage.pointer.down = false;
    if (e.type !== 'pointerup' || e.pointerType !== 'mouse') stage.pointer.over = false;
  };
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(type, end);
  // On a phone the page still has to scroll, so a touch is only taken over
  // when it lands on something that can be held.
  canvas.addEventListener('touchstart', (e) => {
    const p = e.touches[0];
    read(p);
    if (stage.hit?.()) e.preventDefault();
  }, { passive: false });

  return stage;
}
