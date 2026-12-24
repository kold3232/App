import { Quaternion, Vector3 } from 'three';

// A small rigid-body solver. Every tool is a handful of balls stuck together,
// which is enough to make a hammer land like a hammer, and it only ever has to
// meet two things: the ground, and other tools.
const n = new Vector3();
const r = new Vector3();
const rb = new Vector3();
const v = new Vector3();
const t = new Vector3();
const imp = new Vector3();
const tmp = new Vector3();
const dq = new Quaternion();

export class Body {
  constructor(balls, mass, scale = 1) {
    this.im = 1 / mass;
    this.mass = mass;
    this.p = new Vector3();
    this.q = new Quaternion();
    this.v = new Vector3();
    this.w = new Vector3();
    this.balls = balls.map(([x, y, z, rad]) => ({ l: new Vector3(x, y, z).multiplyScalar(scale), r: rad * scale, o: new Vector3() }));
    const total = this.balls.reduce((s, b) => s + b.r ** 3, 0);
    const c = new Vector3();
    for (const b of this.balls) c.addScaledVector(b.l, b.r ** 3 / total);
    this.com = c;
    const I = new Vector3();
    this.radius = 0;
    this.volume = total;
    for (const b of this.balls) {
      b.l.sub(c);
      const m = (mass * b.r ** 3) / total;
      const k = 0.4 * b.r * b.r;
      I.x += m * (b.l.y ** 2 + b.l.z ** 2 + k);
      I.y += m * (b.l.x ** 2 + b.l.z ** 2 + k);
      I.z += m * (b.l.x ** 2 + b.l.y ** 2 + k);
      this.radius = Math.max(this.radius, b.l.length() + b.r);
    }
    this.ii = new Vector3(1 / I.x, 1 / I.y, 1 / I.z);
    this.iq = new Quaternion();
    this.hit = 0;
    this.place();
  }
  place() {
    this.iq.copy(this.q).invert();
    for (const b of this.balls) b.o.copy(b.l).applyQuaternion(this.q);
  }
  /** Inverse inertia times a world-space vector, in place. */
  spin(a) {
    return a.applyQuaternion(this.iq).multiply(this.ii).applyQuaternion(this.q);
  }
  velAt(o, out) {
    return out.crossVectors(this.w, o).add(this.v);
  }
  push(impulse, o) {
    this.v.addScaledVector(impulse, this.im);
    this.w.add(this.spin(tmp.crossVectors(o, impulse)));
  }
  /** How hard it is to move the point o along direction d. */
  inv(o, d) {
    tmp.crossVectors(o, d);
    this.spin(tmp);
    return this.im + tmp.cross(o).dot(d);
  }
  move(dt) {
    this.p.addScaledVector(this.v, dt);
    const s = this.w.length();
    if (s > 14) this.w.multiplyScalar(14 / s);
    dq.set(this.w.x * dt * 0.5, this.w.y * dt * 0.5, this.w.z * dt * 0.5, 0).multiply(this.q);
    this.q.x += dq.x; this.q.y += dq.y; this.q.z += dq.z; this.q.w += dq.w;
    this.q.normalize();
    this.place();
  }
}

export class World {
  constructor(ground, normal) {
    this.ground = ground;
    this.normal = normal;
    this.bodies = [];
    this.g = -11;
    this.wind = new Vector3();
    this.onHit = null;
    this.sea = () => 0;
  }
  step(dt) {
    for (const b of this.bodies) {
      b.v.y += this.g * dt;
      // Floating. Each ball is lifted by however much of it is under water.
      let under = 0;
      for (const s of b.balls) {
        const depth = this.sea(b.p.x + s.o.x, b.p.z + s.o.z) - (b.p.y + s.o.y) + s.r;
        if (depth <= 0) continue;
        const f = Math.min(1, depth / (2 * s.r));
        const share = s.r ** 3 / b.volume;
        under += f * share;
        imp.set(0, -this.g * b.mass * share * f * 1.75 * dt, 0);
        b.velAt(s.o, v);
        imp.addScaledVector(v, -b.mass * share * f * 2.4 * dt);
        b.push(imp, s.o);
      }
      if (under > 0.05 && !b.wet && b.v.y < -2) this.onHit?.(b, -b.v.y, true);
      b.wet = under > 0.05;
      b.w.multiplyScalar(1 - (b.wet ? 1.6 : 0.25) * dt);
      if (!b.held) b.v.addScaledVector(this.wind, dt * (b.wet ? 0.5 : 1) * b.im);
      if (b.held) {
        // A stiff spring to the pointer, so a heavy thing trails behind it.
        r.copy(b.held.o).applyQuaternion(b.q);
        b.velAt(r, v);
        imp.copy(b.held.to).sub(b.p).sub(r).multiplyScalar(b.mass * 150 * dt).addScaledVector(v, -b.mass * 16 * dt);
        b.push(imp, r);
        b.w.multiplyScalar(1 - 3 * dt);
      }
    }
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < this.bodies.length; i++) {
        const a = this.bodies[i];
        this.land(a, k);
        for (let j = i + 1; j < this.bodies.length; j++) this.bump(a, this.bodies[j], k);
      }
    }
    for (const b of this.bodies) {
      this.limit?.(b, dt);
      b.move(dt);
    }
  }
  land(b, k) {
    for (const s of b.balls) {
      const x = b.p.x + s.o.x;
      const y = b.p.y + s.o.y;
      const z = b.p.z + s.o.z;
      const h = this.ground(x, z);
      if (y - s.r > h) continue;
      this.normal(x, z, n);
      const deep = (h - y) * n.y + s.r;
      if (deep <= 0) continue;
      r.copy(s.o).addScaledVector(n, -s.r);
      b.velAt(r, v);
      const vn = v.dot(n);
      if (k === 0) b.p.addScaledVector(n, Math.min(deep, 0.25) * 0.35);
      if (vn >= 0) continue;
      if (k === 0 && vn < -2.5) this.onHit?.(b, -vn, false);
      const j = (-(1 + (vn < -1.2 ? 0.36 : 0)) * vn) / b.inv(r, n);
      t.copy(v).addScaledVector(n, -vn);
      const vt = t.length();
      imp.copy(n).multiplyScalar(j);
      if (vt > 1e-4) {
        t.multiplyScalar(1 / vt);
        const jt = Math.min(vt / b.inv(r, t), 0.45 * j);
        imp.addScaledVector(t, -jt);
      }
      b.push(imp, r);
    }
  }
  bump(a, b, k) {
    const reach = a.radius + b.radius;
    if (a.p.distanceToSquared(b.p) > reach * reach) return;
    for (const s of a.balls) {
      for (const u of b.balls) {
        n.copy(a.p).add(s.o).sub(b.p).sub(u.o);
        const d = n.length();
        const deep = s.r + u.r - d;
        if (deep <= 0 || d < 1e-5) continue;
        n.multiplyScalar(1 / d);
        r.copy(s.o).addScaledVector(n, -s.r);
        rb.copy(u.o).addScaledVector(n, u.r);
        a.velAt(r, v);
        b.velAt(rb, t);
        v.sub(t);
        const vn = v.dot(n);
        if (k === 0) {
          const fix = (Math.min(deep, 0.2) * 0.3) / (a.im + b.im);
          a.p.addScaledVector(n, fix * a.im);
          b.p.addScaledVector(n, -fix * b.im);
        }
        if (vn >= 0) continue;
        if (k === 0 && vn < -3) this.onHit?.(a, -vn * 0.7, false);
        const j = (-1.3 * vn) / (a.inv(r, n) + b.inv(rb, n));
        t.copy(v).addScaledVector(n, -vn);
        const vt = t.length();
        imp.copy(n).multiplyScalar(j);
        if (vt > 1e-4) {
          t.multiplyScalar(1 / vt);
          imp.addScaledVector(t, -Math.min(vt / (a.inv(r, t) + b.inv(rb, t)), 0.3 * j));
        }
        a.push(imp, r);
        b.push(imp.negate(), rb);
      }
    }
  }
}
