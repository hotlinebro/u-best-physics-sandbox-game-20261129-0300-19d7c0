// physics.js — the Tumbleworks rigid-body engine: gravity, impulses, friction,
// weld joints that snap under stress, springs, balloons and explosions.
// Bodies are circles or rectangles; collisions use SAT (rect-rect), closest-point
// (circle-rect) and centre distance (circle-circle). No external libraries.

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

let nextBodyId = 1;

export function createBody(opts) {
  const b = {
    id: nextBodyId++,
    kind: opts.kind || 'rect',          // 'rect' | 'circle'
    label: opts.label || 'part',
    x: opts.x || 0, y: opts.y || 0,
    vx: opts.vx || 0, vy: opts.vy || 0,
    angle: opts.angle || 0, angVel: opts.angVel || 0,
    w: opts.w || 40, h: opts.h || 14,   // rect half-extents are w/2, h/2
    r: opts.r || 18,                    // circle radius
    density: opts.density ?? 1,
    restitution: opts.restitution ?? 0.15,
    friction: opts.friction ?? 0.55,
    fixed: !!opts.fixed,                // static scenery: infinite mass
    color: opts.color || '#c98f4e',
    detail: opts.detail || '',
    motor: opts.motor || 0,             // wheel drive torque when touching ground
    lift: opts.lift || 0,               // balloon upward force
    fuse: opts.fuse ?? -1,              // bomb countdown seconds, -1 = idle
    dead: false,
    stress: 0,                          // peak weld stress this step (for sparks)
  };
  const area = b.kind === 'circle' ? Math.PI * b.r * b.r : b.w * b.h;
  b.mass = b.fixed ? Infinity : Math.max(0.2, area * 0.001 * b.density);
  b.invMass = b.fixed ? 0 : 1 / b.mass;
  b.inertia = b.fixed ? Infinity : b.kind === 'circle'
    ? 0.5 * b.mass * b.r * b.r
    : (b.mass * (b.w * b.w + b.h * b.h)) / 12;
  b.invInertia = b.fixed ? 0 : 1 / b.inertia;
  return b;
}

// World-space corners of a rectangle body.
export function rectCorners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = b.w / 2, hh = b.h / 2;
  const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return pts.map(([px, py]) => ({ x: b.x + px * c - py * s, y: b.y + px * s + py * c }));
}

function projectOnto(points, ax, ay) {
  let lo = Infinity, hi = -Infinity;
  for (const p of points) {
    const d = p.x * ax + p.y * ay;
    if (d < lo) lo = d; if (d > hi) hi = d;
  }
  return [lo, hi];
}

export class PhysicsWorld {
  constructor() {
    this.bodies = [];
    this.joints = [];   // weld joints {a, b, ax, ay, bx, by, restAngle, strength, broken}
    this.springs = [];  // {a, b, ax, ay, bx, by, rest, k}
    this.particles = [];
    this.gravity = 900; // px / s^2, positive = down
    this.time = 0;
    this.onBreak = null;   // (joint, x, y) => void
    this.onImpact = null;  // (body, speed) => void
    this.onExplode = null; // (x, y) => void
  }

  addBody(b) { this.bodies.push(b); return b; }
  removeBody(b) {
    b.dead = true;
    this.joints = this.joints.filter((j) => j.a !== b && j.b !== b);
    this.springs = this.springs.filter((s) => s.a !== b && s.b !== b);
  }

  // Weld two bodies at a world point: they hold their relative angle until stress snaps them.
  weld(a, b, wx, wy, strength = 1) {
    const local = (body, x, y) => {
      const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
      const dx = x - body.x, dy = y - body.y;
      return { x: dx * c - dy * s, y: dx * s + dy * c };
    };
    const la = local(a, wx, wy), lb = local(b, wx, wy);
    const j = { a, b, ax: la.x, ay: la.y, bx: lb.x, by: lb.y, restAngle: b.angle - a.angle, strength, broken: false };
    this.joints.push(j);
    return j;
  }

  addSpring(a, b, wx, wy, k = 0.06) {
    const rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.springs.push({ a, b, ax: 0, ay: 0, bx: 0, by: 0, rest: Math.max(30, rest), k, wx, wy });
  }

  localToWorld(body, lx, ly) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
  }

  applyImpulse(body, ix, iy, px, py) {
    if (body.invMass === 0) return;
    body.vx += ix * body.invMass;
    body.vy += iy * body.invMass;
    const rx = px - body.x, ry = py - body.y;
    body.angVel += body.invInertia * (rx * iy - ry * ix);
  }

  explode(x, y, radius = 170, power = 15000) {
    for (const b of this.bodies) {
      if (b.fixed || b.dead) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < radius) {
        const f = (1 - d / radius) * power;
        this.applyImpulse(b, (dx / d) * f, (dy / d) * f - f * 0.35, b.x, b.y);
        b.angVel += (Math.random() - 0.5) * 14;
      }
    }
    // Blast snaps nearby welds.
    for (const j of this.joints) {
      if (j.broken) continue;
      const p = this.localToWorld(j.a, j.ax, j.ay);
      if (Math.hypot(p.x - x, p.y - y) < radius * 0.9) {
        j.broken = true;
        this.onBreak?.(j, p.x, p.y);
      }
    }
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 420;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        life: 0.5 + Math.random() * 0.7, maxLife: 1.2,
        size: 2 + Math.random() * 5,
        color: ['#ffdd55', '#ff8833', '#ff5533', '#888888'][i % 4],
      });
    }
    this.onExplode?.(x, y);
  }

  burst(x, y, color, n = 14, speed = 220) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = speed * (0.3 + Math.random());
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.4 + Math.random() * 0.5, maxLife: 0.9,
        size: 2 + Math.random() * 3, color,
      });
    }
  }

  step(dt) {
    this.time += dt;
    const sub = 3, h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
    // Particles age outside substeps.
    for (const p of this.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.bodies = this.bodies.filter((b) => !b.dead);
  }

  substep(h) {
    for (const b of this.bodies) {
      if (b.fixed || b.dead) continue;
      b.vy += this.gravity * h;
      if (b.lift) b.vy -= b.lift * h;             // balloons rise
      b.vx *= (1 - 0.02 * h * 60 * 0.016);       // mild air drag
      b.angVel *= (1 - 0.05 * h * 60 * 0.016);
      b.x += b.vx * h; b.y += b.vy * h; b.angle += b.angVel * h;
      if (b.fuse > 0) { b.fuse -= h; if (b.fuse <= 0) { this.explode(b.x, b.y); this.removeBody(b); } }
    }
    this.solveSprings(h);
    this.solveJoints(h);
    this.solveJoints(h); // two passes keep welded spans level under load
    this.collideAll();
    // Motor wheels push themselves along the ground.
    for (const b of this.bodies) {
      if (b.motor && !b.fixed && !b.dead) {
        b.angVel += b.motor * h * (this.gravity > 0 ? 1 : -1);
        b.angVel = clamp(b.angVel, -9, 9);
      }
    }
  }

  solveSprings(h) {
    for (const s of this.springs) {
      if (s.a.dead || s.b.dead) continue;
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
      const d = Math.hypot(dx, dy) || 1;
      const f = (d - s.rest) * s.k * 60 * h;
      const fx = (dx / d) * f, fy = (dy / d) * f;
      this.applyImpulse(s.a, fx, fy, s.a.x, s.a.y);
      this.applyImpulse(s.b, -fx, -fy, s.b.x, s.b.y);
    }
  }

  solveJoints(h) {
    for (const j of this.joints) {
      if (j.broken || j.a.dead || j.b.dead) continue;
      const pa = this.localToWorld(j.a, j.ax, j.ay);
      const pb = this.localToWorld(j.b, j.bx, j.by);
      const dx = pb.x - pa.x, dy = pb.y - pa.y;
      const stretch = Math.hypot(dx, dy);
      // Snap when the weld is yanked too far apart.
      if (stretch > 26 / j.strength) {
        j.broken = true;
        this.onBreak?.(j, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2);
        continue;
      }
      const k = 1.0 * j.strength;
      this.applyImpulse(j.a, dx * k, dy * k, pa.x, pa.y);
      this.applyImpulse(j.b, -dx * k, -dy * k, pb.x, pb.y);
      // Hold the relative angle.
      let da = (j.b.angle - j.a.angle) - j.restAngle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const torque = clamp(-da * 900 * h, -6, 6) * j.strength;
      j.a.angVel -= torque * j.a.invInertia * 0.02;
      j.b.angVel += torque * j.b.invInertia * 0.02;
      j.a.stress = Math.max(j.a.stress * 0.9, stretch);
      j.b.stress = Math.max(j.b.stress * 0.9, stretch);
    }
    this.joints = this.joints.filter((j) => !j.broken);
  }

  collideAll() {
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) {
      for (let k = i + 1; k < bs.length; k++) {
        const a = bs[i], b = bs[k];
        if (a.dead || b.dead || (a.fixed && b.fixed)) continue;
        // Broad phase: bounding circles.
        const ra = a.kind === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
        const rb = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
        if (Math.hypot(b.x - a.x, b.y - a.y) > ra + rb + 4) continue;
        this.collidePair(a, b);
      }
    }
  }

  collidePair(a, b) {
    let nx = 0, ny = 0, pen = 0, cx = 0, cy = 0;
    if (a.kind === 'circle' && b.kind === 'circle') {
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.001;
      pen = a.r + b.r - d;
      if (pen <= 0) return;
      nx = dx / d; ny = dy / d; cx = (a.x + b.x) / 2; cy = (a.y + b.y) / 2;
    } else if (a.kind === 'circle' || b.kind === 'circle') {
      const circ = a.kind === 'circle' ? a : b;
      const rect = a.kind === 'circle' ? b : a;
      const c = Math.cos(-rect.angle), s = Math.sin(-rect.angle);
      const dx = circ.x - rect.x, dy = circ.y - rect.y;
      const lx = dx * c - dy * s, ly = dx * s + dy * c;
      const qx = clamp(lx, -rect.w / 2, rect.w / 2);
      const qy = clamp(ly, -rect.h / 2, rect.h / 2);
      const cc = Math.cos(rect.angle), ss = Math.sin(rect.angle);
      const wx = rect.x + qx * cc - qy * ss, wy = rect.y + qx * ss + qy * cc;
      let ddx = circ.x - wx, ddy = circ.y - wy;
      let d = Math.hypot(ddx, ddy);
      if (d > circ.r) return;
      if (d < 0.001) { ddx = circ.x - rect.x; ddy = circ.y - rect.y; d = Math.hypot(ddx, ddy) || 1; }
      pen = circ.r - d;
      nx = ddx / d; ny = ddy / d;
      if (a.kind === 'circle') { nx = -nx; ny = -ny; }
      cx = wx; cy = wy;
    } else {
      // Rect-rect SAT.
      const ca = rectCorners(a), cb = rectCorners(b);
      const axes = [];
      for (const pts of [ca, cb]) {
        for (let i = 0; i < 2; i++) {
          const p0 = pts[i], p1 = pts[(i + 1) % 4];
          const ex = p1.x - p0.x, ey = p1.y - p0.y;
          const len = Math.hypot(ex, ey) || 1;
          axes.push([-ey / len, ex / len]);
        }
      }
      let minPen = Infinity, best = null;
      for (const [ax, ay] of axes) {
        const [loA, hiA] = projectOnto(ca, ax, ay);
        const [loB, hiB] = projectOnto(cb, ax, ay);
        const overlap = Math.min(hiA, hiB) - Math.max(loA, loB);
        if (overlap <= 0) return;
        if (overlap < minPen) { minPen = overlap; best = [ax, ay]; }
      }
      pen = minPen;
      [nx, ny] = best;
      // Normal must point from a toward b.
      if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
      cx = (a.x + b.x) / 2; cy = (a.y + b.y) / 2;
    }
    this.resolveContact(a, b, nx, ny, pen, cx, cy);
  }

  resolveContact(a, b, nx, ny, pen, cx, cy) {
    const rxA = cx - a.x, ryA = cy - a.y;
    const rxB = cx - b.x, ryB = cy - b.y;
    const vAx = a.vx - a.angVel * ryA, vAy = a.vy + a.angVel * rxA;
    const vBx = b.vx - b.angVel * ryB, vBy = b.vy + b.angVel * rxB;
    const rvx = vBx - vAx, rvy = vBy - vAy;
    const vn = rvx * nx + rvy * ny;
    const invSum = a.invMass + b.invMass
      + a.invInertia * (rxA * ny - ryA * nx) ** 2
      + b.invInertia * (rxB * ny - ryB * nx) ** 2;
    if (invSum === 0) return;
    // Positional correction (split by inverse mass).
    const percent = 0.8, slop = 0.5;
    const corr = Math.max(pen - slop, 0) * percent / invSum;
    a.x -= nx * corr * a.invMass; a.y -= ny * corr * a.invMass;
    b.x += nx * corr * b.invMass; b.y += ny * corr * b.invMass;
    if (vn < 0) {
      const e = Math.min(a.restitution, b.restitution);
      const jn = -(1 + e) * vn / invSum;
      const ix = jn * nx, iy = jn * ny;
      this.applyImpulse(a, -ix, -iy, cx, cy);
      this.applyImpulse(b, ix, iy, cx, cy);
      // Friction along the tangent.
      const tx = -ny, ty = nx;
      const vt = rvx * tx + rvy * ty;
      const mu = Math.sqrt(a.friction * b.friction);
      let jt = -vt / invSum;
      jt = clamp(jt, -jn * mu, jn * mu);
      this.applyImpulse(a, -jt * tx, -jt * ty, cx, cy);
      this.applyImpulse(b, jt * tx, jt * ty, cx, cy);
      const impact = -vn;
      if (impact > 260) {
        const louder = a.fixed ? b : b.fixed ? a : (a.mass > b.mass ? a : b);
        this.onImpact?.(louder, impact);
        if (impact > 520) this.burst(cx, cy, '#d8c9a0', 6, 140);
      }
    }
  }
}
