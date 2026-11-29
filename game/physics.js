/* Tumbleworks physics engine — written from scratch for this game.
   Bodies are circles or boxes; the world steps gravity, wind, joints and
   impulse collisions. No external libraries. */
'use strict';

/** Small deterministic RNG (mulberry32) so demo scenes replay identically. */
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const TAU = Math.PI * 2;

let NEXT_ID = 1;

/** A physical body: circle (kind 'ball') or rectangle (kind 'box'/'plank'). */
class Body {
  constructor(opts) {
    this.id = NEXT_ID++;
    this.kind = opts.kind;               // 'ball' | 'box' | 'plank'
    this.x = opts.x; this.y = opts.y;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0;
    this.angle = opts.angle || 0;
    this.angVel = opts.angVel || 0;
    this.static = !!opts.static;
    this.restitution = opts.restitution ?? 0.25;
    this.friction = opts.friction ?? 0.55;
    this.color = opts.color || '#c98f4e';
    this.label = opts.label || '';
    this.isTarget = !!opts.isTarget;     // star block for the challenge
    this.scored = false;                 // target already counted as down
    if (this.kind === 'ball') {
      this.r = opts.r || 18;
      this.mass = Math.PI * this.r * this.r * 0.0012;
      this.inertia = 0.5 * this.mass * this.r * this.r;
    } else {
      this.w = opts.w || 56; this.h = opts.h || 56;
      this.mass = this.w * this.h * 0.0012;
      this.inertia = (this.mass * (this.w * this.w + this.h * this.h)) / 12;
    }
    if (this.static) { this.mass = Infinity; this.inertia = Infinity; this.invMass = 0; this.invInertia = 0; }
    else { this.invMass = 1 / this.mass; this.invInertia = 1 / this.inertia; }
    this.dead = false;
  }
  get hw() { return (this.w || 0) / 2; }
  get hh() { return (this.h || 0) / 2; }
  corners() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const out = [];
    for (const [dx, dy] of [[-this.hw, -this.hh], [this.hw, -this.hh], [this.hw, this.hh], [-this.hw, this.hh]]) {
      out.push([this.x + dx * c - dy * s, this.y + dx * s + dy * c]);
    }
    return out;
  }
  axes() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [[c, s], [-s, c]];
  }
  speed() { return Math.hypot(this.vx, this.vy); }
}

/** A distance joint: keeps two anchor points a fixed distance apart (rope links). */
class Joint {
  constructor(a, b, ax, ay, bx, by, stiff) {
    this.a = a; this.b = b;
    this.ax = ax; this.ay = ay; this.bx = bx; this.by = by;
    this.rest = Math.hypot(b.x + bx - (a.x + ax), b.y + by - (a.y + ay)) || 1;
    this.stiff = stiff ?? 0.9;
  }
  solve() {
    const c1 = Math.cos(this.a.angle), s1 = Math.sin(this.a.angle);
    const c2 = Math.cos(this.b.angle), s2 = Math.sin(this.b.angle);
    const p1x = this.a.x + this.ax * c1 - this.ay * s1;
    const p1y = this.a.y + this.ax * s1 + this.ay * c1;
    const p2x = this.b.x + this.bx * c2 - this.by * s2;
    const p2y = this.b.y + this.bx * s2 + this.by * c2;
    let dx = p2x - p1x, dy = p2y - p1y;
    const d = Math.hypot(dx, dy) || 0.0001;
    dx /= d; dy /= d;
    const err = (d - this.rest) * this.stiff;
    const w = this.a.invMass + this.b.invMass || 1;
    const ka = this.a.invMass / w, kb = this.b.invMass / w;
    this.a.x += dx * err * ka; this.a.y += dy * err * ka;
    this.b.x -= dx * err * kb; this.b.y -= dy * err * kb;
  }
}

/** The world: gravity, wind, bounds, bodies, joints, collision solving. */
class World {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.bodies = [];
    this.joints = [];
    this.gravity = 980;
    this.wind = 0;
    this.time = 0;
    this.impacts = [];   // {x, y, mag} for dust/impact effects
  }
  add(body) { this.bodies.push(body); return body; }
  addJoint(j) { this.joints.push(j); return j; }
  remove(body) {
    body.dead = true;
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
  }
  clearDynamic() {
    this.bodies = this.bodies.filter((b) => b.static);
    this.joints = [];
  }
  groundY() { return this.height - 24; }

  step(dt) {
    this.time += dt;
    this.impacts.length = 0;
    const sub = 2, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      for (const b of this.bodies) {
        if (b.static) continue;
        b.vy += this.gravity * h;
        b.vx += this.wind * h * 0.12;
        b.vx *= (1 - 0.02 * h * 60 / 60);
        b.x += b.vx * h; b.y += b.vy * h;
        b.angle += b.angVel * h;
        b.angVel *= 0.995;
      }
      for (const j of this.joints) j.solve();
      this.collide();
      this.bounds();
    }
  }

  bounds() {
    const g = this.groundY();
    for (const b of this.bodies) {
      if (b.static) continue;
      const rad = b.kind === 'ball' ? b.r : Math.hypot(b.hw, b.hh);
      if (b.x < rad * 0.4) { b.x = rad * 0.4; if (b.vx < 0) b.vx *= -b.restitution; }
      if (b.x > this.width - rad * 0.4) { b.x = this.width - rad * 0.4; if (b.vx > 0) b.vx *= -b.restitution; }
      const bottom = b.kind === 'ball' ? b.y + b.r : b.y + rad;
      if (bottom > g) {
        const push = bottom - g;
        b.y -= push;
        if (b.vy > 0) {
          if (b.vy > 260) this.impacts.push({ x: b.x, y: g, mag: b.vy });
          b.vy = -b.vy * b.restitution;
          if (Math.abs(b.vy) < 24) b.vy = 0;
          b.vx *= (1 - b.friction * 0.25);
          b.angVel *= 0.7;
        }
      }
      if (b.y < -400) { b.y = -400; b.vy = Math.abs(b.vy) * 0.3; }
    }
  }

  collide() {
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) {
      for (let k = i + 1; k < bs.length; k++) {
        const a = bs[i], b = bs[k];
        if (a.static && b.static) continue;
        if (a.kind === 'ball' && b.kind === 'ball') this.circleCircle(a, b);
        else if (a.kind === 'ball') this.circleBox(a, b);
        else if (b.kind === 'ball') this.circleBox(b, a);
        else this.boxBox(a, b);
      }
    }
  }

  /** Positional correction + impulse for two circles. */
  circleCircle(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy), min = a.r + b.r;
    if (d >= min || d === 0) return;
    const nx = dx / d, ny = dy / d, overlap = min - d;
    this.separate(a, b, nx, ny, overlap);
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) this.impulse(a, b, nx, ny, vn, a.x + nx * a.r, a.y + ny * a.r);
  }

  /** Circle vs box: closest point on the box to the circle centre. */
  circleBox(c, box) {
    const cos = Math.cos(-box.angle), sin = Math.sin(-box.angle);
    const lx = (c.x - box.x) * cos - (c.y - box.y) * sin;
    const ly = (c.x - box.x) * sin + (c.y - box.y) * cos;
    const qx = clamp(lx, -box.hw, box.hw), qy = clamp(ly, -box.hh, box.hh);
    let dx = lx - qx, dy = ly - qy;
    let d = Math.hypot(dx, dy);
    if (d >= c.r) return;
    let nx, ny;
    if (d < 0.001) { // centre inside the box: push out along the smallest axis
      const px = box.hw - Math.abs(lx), py = box.hh - Math.abs(ly);
      if (px < py) { nx = lx > 0 ? 1 : -1; ny = 0; d = -px; }
      else { nx = 0; ny = ly > 0 ? 1 : -1; d = -py; }
    } else { nx = dx / d; ny = dy / d; }
    const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
    const wnx = nx * wc - ny * ws, wny = nx * ws + ny * wc;
    const overlap = c.r - d;
    this.separate(c, box, wnx, wny, overlap);
    const rvx = box.vx - c.vx, rvy = box.vy - c.vy;
    const vn = rvx * wnx + rvy * wny;
    if (vn < 0) this.impulse(c, box, wnx, wny, vn, c.x - wnx * c.r, c.y - wny * c.r);
  }

  /** Box vs box via the separating axis theorem on both bodies' axes. */
  boxBox(a, b) {
    const axes = [...a.axes(), ...b.axes()];
    let minOverlap = Infinity, bestAxis = null;
    for (const ax of axes) {
      const pa = this.project(a, ax), pb = this.project(b, ax);
      const overlap = Math.min(pa[1], pb[1]) - Math.max(pa[0], pb[0]);
      if (overlap <= 0) return;
      if (overlap < minOverlap) { minOverlap = overlap; bestAxis = ax; }
    }
    let nx = bestAxis[0], ny = bestAxis[1];
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
    this.separate(a, b, nx, ny, minOverlap);
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) this.impulse(a, b, nx, ny, vn, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  project(body, axis) {
    let min = Infinity, max = -Infinity;
    for (const [x, y] of body.corners()) {
      const v = x * axis[0] + y * axis[1];
      if (v < min) min = v; if (v > max) max = v;
    }
    return [min, max];
  }

  separate(a, b, nx, ny, overlap) {
    const total = a.invMass + b.invMass;
    if (total === 0) return;
    const corr = Math.max(overlap - 0.5, 0) * 0.8;
    a.x -= nx * corr * (a.invMass / total);
    a.y -= ny * corr * (a.invMass / total);
    b.x += nx * corr * (b.invMass / total);
    b.y += ny * corr * (b.invMass / total);
    if (overlap > 6) this.impacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, mag: overlap * 22 });
  }

  impulse(a, b, nx, ny, vn, px, py) {
    const e = Math.min(a.restitution, b.restitution);
    const raX = px - a.x, raY = py - a.y, rbX = px - b.x, rbY = py - b.y;
    const raCn = raX * ny - raY * nx, rbCn = rbX * ny - rbY * nx;
    const denom = a.invMass + b.invMass + raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
    if (denom === 0) return;
    const j = (-(1 + e) * vn) / denom;
    const jx = j * nx, jy = j * ny;
    a.vx -= jx * a.invMass; a.vy -= jy * a.invMass;
    a.angVel -= a.invInertia * (raX * jy - raY * jx);
    b.vx += jx * b.invMass; b.vy += jy * b.invMass;
    b.angVel += b.invInertia * (rbX * jy - rbY * jx);
    // Tangential friction
    const tx = -ny, ty = nx;
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vt = rvx * tx + rvy * ty;
    const mu = Math.sqrt(a.friction * b.friction);
    const jt = clamp(-vt / denom, -j * mu, j * mu);
    a.vx -= jt * tx * a.invMass; a.vy -= jt * ty * a.invMass;
    b.vx += jt * tx * b.invMass; b.vy += jt * ty * b.invMass;
  }

  /** Point query: topmost dynamic body under (x, y), or null. */
  pick(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.static) continue;
      if (b.kind === 'ball') {
        if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
      } else {
        const cos = Math.cos(-b.angle), sin = Math.sin(-b.angle);
        const lx = (x - b.x) * cos - (y - b.y) * sin;
        const ly = (x - b.x) * sin + (y - b.y) * cos;
        if (Math.abs(lx) <= b.hw && Math.abs(ly) <= b.hh) return b;
      }
    }
    return null;
  }
}
