import {
  AdditiveBlending, CanvasTexture, CatmullRomCurve3, Color, Group, HemisphereLight, Mesh, MeshStandardMaterial, Plane,
  PlaneGeometry, PointLight, SpotLight, Sprite, SpriteMaterial, TubeGeometry, Vector3,
} from 'three';
import { SRGBColorSpace } from 'three';
import { calm, clamp, ease, lerp, makeStage, smooth } from './stage.js';
import { add, box, bulb, C, cyl, matte, metal, paint } from './tools.js';
import * as sound from './sound.js';

const SEG = 30;

/** No power. The pointer is a torch; the plug goes in the socket. */
export function makeDark(canvas, { onChange, word }) {
  const stage = makeStage(canvas, { fov: 26, env: 0.03 });
  const { scene, camera } = stage;
  const H = 10;
  let W = 16;

  const plaster = matte('#ffc53d', 0.92);
  const wall = new Mesh(new PlaneGeometry(70, 34), plaster);
  wall.receiveShadow = true;
  scene.add(wall);
  const skirt = add(scene, box(70, 1.05, 0.3, 0.06), matte('#fff6e0', 0.6), 0, -H / 2 + 0.2, 0.1);
  skirt.receiveShadow = true;
  const ambient = new HemisphereLight('#5d7dff', '#1a2350', 0.16);
  scene.add(ambient);

  // The word is paint on the plaster, so it is only as visible as the light on it.
  const art = document.createElement('canvas');
  const ink = art.getContext('2d');
  const artMap = new CanvasTexture(art);
  artMap.colorSpace = SRGBColorSpace;
  const mural = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ map: artMap, transparent: true, roughness: 0.9 }));
  mural.position.z = 0.02;
  mural.receiveShadow = true;
  scene.add(mural);
  function letter() {
    const px = 700;
    const font = `900 ${px}px "Gabarito Variable", Gabarito, sans-serif`;
    ink.font = font;
    ink.letterSpacing = `${-0.025 * px}px`;
    const text = word.textContent;
    art.width = Math.ceil(ink.measureText(text).width) + 40;
    art.height = Math.ceil(px * 0.95);
    ink.font = font;
    ink.letterSpacing = `${-0.025 * px}px`;
    ink.fillStyle = '#fff';
    ink.fillText(text, 8, px * 0.75);
    artMap.dispose();
    artMap.needsUpdate = true;
    const gut = Math.max(0.026 * W, (16 / stage.h) * H);
    const k = Math.min((W - gut * 2) / art.width, (H * 0.56) / px);
    mural.scale.set(art.width * k, art.height * k, 1);
    mural.position.x = -W / 2 + gut + (art.width * k) / 2;
    mural.position.y = -H / 2 + 0.95 + (px * 0.75 * k) - (art.height * k) / 2;
  }

  const torch = new SpotLight('#eaf2ff', 0, 40, 0.24, 0.65, 1.3);
  torch.position.set(0, -1, 16);
  torch.castShadow = true;
  torch.shadow.mapSize.setScalar(1024);
  torch.shadow.bias = -0.0008;
  scene.add(torch, torch.target);
  const aim = new Vector3();

  /* Lamps */
  const glowMap = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,236,180,.95)');
    g.addColorStop(0.25, 'rgba(255,205,110,.42)');
    g.addColorStop(1, 'rgba(255,180,60,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new CanvasTexture(c);
  })();
  const lamps = [];
  function hang() {
    for (const l of lamps) scene.remove(l.g);
    lamps.length = 0;
    const count = clamp(Math.round(W / 2.5), 3, 8);
    for (let i = 0; i < count; i++) {
      const g = new Group();
      const len = [1.5, 2.3, 1.1, 2, 1.4, 1.9, 1.2, 1.7][i % 8];
      add(g, cyl(0.035, 0.035, len, 8), matte('#1a1d28'), 0, -len / 2, 0);
      const b = bulb(0);
      b.g.rotation.x = Math.PI;
      b.g.scale.setScalar(0.62);
      b.g.position.y = -len - 0.62;
      b.g.traverse((o) => { o.castShadow = false; });
      g.add(b.g);
      add(g, cyl(0.24, 0.17, 0.5), paint(C.navy), 0, -len - 0.05, 0).castShadow = false;
      const glow = new Sprite(new SpriteMaterial({ map: glowMap, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      glow.position.set(0, -len - 0.9, 0.7);
      glow.scale.setScalar(5.2);
      g.add(glow);
      g.position.set(lerp(-W / 2, W / 2, (i + 0.5) / count), H / 2 + 0.3, 1.6);
      scene.add(g);
      lamps.push({ g, len, glass: b.glass, glow, a: 0, v: 0, on: 0, at: 0.12 + i * 0.13 });
    }
  }
  const pools = [-0.32, 0, 0.32].map((k) => {
    const l = new PointLight('#ffc469', 0, 40, 1.25);
    l.userData.k = k;
    scene.add(l);
    return l;
  });

  /* Socket, UK pattern, because this is Gibraltar */
  const socket = new Group();
  const ivory = paint('#fffdf5', { roughness: 0.3 });
  const hole = matte('#0c0f18');
  add(socket, box(1.9, 1.9, 0.18, 0.08), ivory);
  add(socket, box(0.17, 0.42, 0.04, 0.015), hole, 0, 0.42, 0.09);
  for (const x of [-0.36, 0.36]) add(socket, box(0.36, 0.17, 0.04, 0.015), hole, x, -0.22, 0.09);
  for (const x of [-0.72, 0.72]) add(socket, cyl(0.06, 0.06, 0.03), metal(C.steel), x, 0.05, 0.1, Math.PI / 2);
  scene.add(socket);
  const seat = new Vector3();

  /* Plug */
  const plug = new Group();
  const white = paint('#fffdf5', { roughness: 0.35 });
  add(plug, box(1.25, 1.2, 0.4, 0.17), white, 0, 0, 0.1);
  add(plug, box(0.8, 0.72, 0.34, 0.14), white, 0, 0.02, 0.34);
  add(plug, cyl(0.13, 0.2, 0.55), white, 0, -0.75, 0.12);
  const pin = metal(C.brass, 0.25);
  add(plug, box(0.13, 0.36, 0.6, 0.02), pin, 0, 0.42, -0.35);
  for (const x of [-0.36, 0.36]) add(plug, box(0.3, 0.13, 0.5, 0.02), pin, x, -0.22, -0.3);
  scene.add(plug);

  /* Cable: a string of points that remember where they were */
  const pts = Array.from({ length: SEG + 1 }, () => ({ p: new Vector3(), o: new Vector3() }));
  let link = 0.3;
  let cable = null;
  const flex = matte('#fff3df', 0.55);
  const from = new Vector3();
  let held = false;
  let fitted = false;
  let auto = 0;
  let power = 0;
  const lift = new Vector3();
  const grab = new Vector3();

  function layout() {
    const narrow = W < 9;
    socket.position.set(narrow ? W * 0.24 : W * 0.28, narrow ? 0.9 : 1.2, 0.09);
    from.set(socket.position.x - Math.min(W * 0.42, 4.6), H / 2 + 0.6, 0.7);
    seat.copy(socket.position).add(new Vector3(0, 0, 0.18));
    const span = Math.hypot(from.x - socket.position.x, from.y - socket.position.y + 0.95) * 1.07;
    link = span / SEG;
    pts.forEach((k, i) => {
      const t = i / SEG;
      k.p.set(from.x + t * 0.6, from.y - t * span, 0.75);
      k.o.copy(k.p);
    });
    hang();
    letter();
  }
  stage.onResize = (w, h) => {
    W = (H * w) / h;
    camera.position.set(0, 0, H / 2 / Math.tan((camera.fov * Math.PI) / 360) + 0.6);
    camera.lookAt(0, 0, 0);
    layout();
  };

  const plane = new Plane(new Vector3(0, 0, 1), 0);
  const hit = new Vector3();
  const point = (z) => {
    plane.constant = -z;
    return stage.ray.ray.intersectPlane(plane, hit);
  };
  const onPlug = () => point(0.9) && hit.distanceTo(plug.position) < 1.25;
  stage.hit = onPlug;
  stage.onDown = () => {
    if (!onPlug()) return;
    held = true;
    grab.copy(plug.position).sub(hit).setZ(0);
    canvas.style.cursor = 'grabbing';
  };
  stage.onMove = () => { if (!held) canvas.style.cursor = onPlug() ? 'grab' : ''; };
  stage.onUp = () => {
    held = false;
    canvas.style.cursor = '';
  };

  let since = 0;
  const wallDark = new Color('#2b3f8f');
  const wallLit = new Color('#ffc331');
  const warm = new Color('#ffb52e');
  stage.update = (dt, t) => {
    dt = Math.min(dt, 0.033);
    const end = pts[SEG];
    let to = null;
    if (held && point(1)) to = lift.copy(hit).add(grab);
    if (auto) {
      auto += dt;
      lift.copy(end.p);
      if (auto > 0.03) lift.y += 0.95;
      to = lift.lerp(seat, 1 - Math.exp(-5 * dt)).setZ(1);
    }
    if (to && !fitted && Math.hypot(to.x - seat.x, to.y - seat.y) < (auto ? 0.12 : 0.75)) {
      fitted = true;
      held = held && false;
      auto = 0;
      since = 0;
      sound.plugIn();
      onChange(true);
    } else if (to && fitted && Math.hypot(to.x - seat.x, to.y - seat.y) > 1.5) {
      fitted = false;
      sound.click(1);
      onChange(false);
    }

    // Cable
    for (let k = 0; k < 2; k++) {
      for (let i = 1; i <= SEG; i++) {
        const n = pts[i];
        const vx = (n.p.x - n.o.x) * 0.985;
        const vy = (n.p.y - n.o.y) * 0.985;
        n.o.copy(n.p);
        n.p.x += vx;
        n.p.y += vy - (i === SEG ? 30 : 16) * (dt * 0.5) ** 2;
      }
      const goal = fitted ? seat : to;
      for (let j = 0; j < 14; j++) {
        pts[0].p.copy(from);
        if (goal) end.p.set(goal.x, goal.y - 0.95, 0.75);
        for (let i = 0; i < SEG; i++) {
          const a = pts[i].p;
          const b = pts[i + 1].p;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const l = Math.hypot(dx, dy) || 1e-4;
          if (l < link) continue;
          const f = ((l - link) / l) * 0.5;
          a.x += dx * f; a.y += dy * f;
          b.x -= dx * f; b.y -= dy * f;
        }
      }
      for (const n of pts) n.p.y = Math.max(n.p.y, -H / 2 + 0.95);
    }
    const back = pts[SEG - 3].p;
    const lean = fitted || to ? 0 : clamp(Math.atan2(end.p.x - back.x, back.y - end.p.y), -1, 1);
    const z = ease(plug.position.z, fitted ? seat.z + 0.02 : 1, fitted ? 26 : 10, dt);
    plug.position.set(end.p.x, end.p.y + (fitted || to ? 0.95 : -0.75), z);
    plug.rotation.z = ease(plug.rotation.z, fitted || to ? 0 : Math.PI + lean, 12, dt);
    plug.rotation.x = ease(plug.rotation.x, fitted || to ? 0 : 0.35, 10, dt);
    const tail = new Vector3(0, -0.95, 0.12).applyEuler(plug.rotation).add(plug.position);
    const path = pts.filter((_, i) => i % 2 === 0 && i < SEG - 1).map((n) => n.p.clone().setZ(0.7)).concat(tail);
    if (cable) {
      scene.remove(cable);
      cable.geometry.dispose();
    }
    cable = new Mesh(new TubeGeometry(new CatmullRomCurve3(path), 70, 0.085, 8), flex);
    cable.castShadow = true;
    scene.add(cable);

    // Power
    since += dt;
    let sum = 0;
    lamps.forEach((l, i) => {
      const age = since - l.at;
      let want = fitted && age > 0 ? 1 : 0;
      if (want && age < 0.45 && !calm) want = Math.sin(age * 70 + i) > 0 ? 1 : 0.15;
      l.on = ease(l.on, want, 22, dt);
      sum += l.on;
      l.glass.emissive.copy(warm);
      l.glass.emissiveIntensity = l.on * 1.7;
      l.glass.color.set(l.on > 0.5 ? '#ffe9a8' : '#8393b8');
      l.glow.material.opacity = l.on * 0.55;
      const gust = stage.pointer.over && !held && point(1.6) && Math.hypot(hit.x - l.g.position.x, hit.y - (H / 2 - l.len - 0.6)) < 0.9;
      l.v += (-l.a * 9 - l.v * 0.55 + (gust ? Math.sign(l.g.position.x - hit.x || 1) * 7 : 0) + (calm ? 0 : Math.sin(t * 0.9 + i) * 0.06)) * dt;
      l.a += l.v * dt;
      l.g.rotation.z = l.a;
    });
    power = lamps.length ? sum / lamps.length : 0;
    for (const p of pools) {
      p.position.set(p.userData.k * W, 1.6, 3.4);
      p.intensity = power * 9;
    }
    ambient.intensity = lerp(0.24, 1.45, power);
    ambient.color.set(power > 0.5 ? '#fff0cf' : '#5d7dff');
    mural.material.color.set(power > 0.5 ? '#e5262b' : '#ffffff');
    plaster.color.copy(wallDark).lerp(wallLit, smooth(0.1, 0.8, power));
    scene.environmentIntensity = lerp(0.03, 0.3, power);

    // The torch goes where you look. With nobody pointing, it finds the plug.
    if (stage.pointer.over && !held && point(0)) aim.lerp(hit, 1 - Math.exp(-12 * dt));
    else aim.lerp(lift.copy(plug.position).lerp(socket.position, to ? 0.5 : calm ? 0 : smooth(-0.35, 0.35, Math.sin(t * 0.55))), 1 - Math.exp(-3 * dt));
    torch.target.position.copy(aim);
    torch.position.set(aim.x * 0.4, aim.y * 0.4 - 1, 16);
    torch.intensity = lerp(300, 0, smooth(0, 0.6, power));
  };
  stage.finish = () => { if (!fitted) auto = 0.01; };
  stage.reset = () => {
    fitted = false;
    since = 0;
    onChange(false);
    sound.click(1);
    pts[SEG].o.x += 0.35;
  };
  stage.letter = letter;
  return stage;
}
