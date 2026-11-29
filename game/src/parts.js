// parts.js — every buildable part in Tumbleworks: what it is made of, how heavy
// it is, and how the factory builds it into a physics body.

import { createBody } from './physics.js';

export const PART_TYPES = {
  beam:    { name: 'Wood Beam',  color: '#c98f4e', hint: 'Drag to draw a beam — it welds where it touches' },
  steel:   { name: 'Steel Beam', color: '#7d8aa5', hint: 'Drag to draw a heavy steel beam — strong welds' },
  ball:    { name: 'Ball',       color: '#e4572e', hint: 'Click to drop a bouncy ball' },
  wheel:   { name: 'Motor Wheel', color: '#2e86ab', hint: 'Click to drop a wheel — it drives itself' },
  balloon: { name: 'Balloon',    color: '#e6399b', hint: 'Click to drop a balloon — it floats up and lifts' },
  spring:  { name: 'Spring',     color: '#f5a623', hint: 'Drag from one part to another to link them' },
  bomb:    { name: 'Bomb',       color: '#22242c', hint: 'Click to place a bomb — click it again to detonate' },
  crate:   { name: 'Crate',      color: '#8a6d3b', hint: 'Click to drop a stackable crate' },
};

// A beam drawn from (x1,y1) to (x2,y2): length follows the drag, thickness fixed.
export function makeBeam(x1, y1, x2, y2, material = 'beam') {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 18) return null;
  const steel = material === 'steel';
  return createBody({
    kind: 'rect',
    label: steel ? 'steel' : 'beam',
    x: (x1 + x2) / 2, y: (y1 + y2) / 2,
    angle: Math.atan2(dy, dx),
    w: Math.min(len, 320), h: steel ? 12 : 14,
    density: steel ? 2.4 : 1,
    restitution: 0.05,
    friction: 0.7,
    color: steel ? '#7d8aa5' : '#c98f4e',
    detail: steel ? 'steel' : 'wood',
  });
}

export function makeBall(x, y) {
  return createBody({
    kind: 'circle', label: 'ball', x, y, r: 17,
    density: 1.1, restitution: 0.62, friction: 0.4, color: '#e4572e', detail: 'ball',
  });
}

export function makeWheel(x, y) {
  return createBody({
    kind: 'circle', label: 'wheel', x, y, r: 24,
    density: 1.6, restitution: 0.2, friction: 0.95, color: '#2e86ab',
    detail: 'wheel', motor: 2.6,
  });
}

export function makeBalloon(x, y) {
  const b = createBody({
    kind: 'circle', label: 'balloon', x, y, r: 22,
    density: 0.35, restitution: 0.3, friction: 0.3, color: '#e6399b',
    detail: 'balloon', lift: 1150,
  });
  return b;
}

export function makeBomb(x, y) {
  return createBody({
    kind: 'circle', label: 'bomb', x, y, r: 16,
    density: 1.4, restitution: 0.1, friction: 0.6, color: '#22242c',
    detail: 'bomb', fuse: -1,
  });
}

export function makeCrate(x, y) {
  return createBody({
    kind: 'rect', label: 'crate', x, y, w: 44, h: 44,
    density: 1.2, restitution: 0.08, friction: 0.8, color: '#8a6d3b', detail: 'crate',
  });
}

// Drop-in factory used by the toolbar, the demo scenes and the challenges.
export function makePart(type, x, y, x2, y2) {
  switch (type) {
    case 'beam': return makeBeam(x, y, x2 ?? x + 90, y2 ?? y, 'beam');
    case 'steel': return makeBeam(x, y, x2 ?? x + 90, y2 ?? y, 'steel');
    case 'ball': return makeBall(x, y);
    case 'wheel': return makeWheel(x, y);
    case 'balloon': return makeBalloon(x, y);
    case 'bomb': return makeBomb(x, y);
    case 'crate': return makeCrate(x, y);
    default: return null;
  }
}

// Find the nearest non-fixed body within radius of a point (for grab / erase).
export function bodyAt(bodies, x, y, radius = 30) {
  let best = null, bestD = radius;
  for (const b of bodies) {
    if (b.fixed || b.dead) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    const reach = (b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2) + 6;
    if (d < Math.max(bestD, reach) && d < reach + 14) {
      if (!best || d < bestD) { best = b; bestD = d; }
    }
  }
  return best;
}

// Auto-weld a freshly placed beam to every body it overlaps at its ends.
export function weldBeamToNeighbours(world, beam) {
  const ends = [
    { x: beam.x - Math.cos(beam.angle) * beam.w / 2, y: beam.y - Math.sin(beam.angle) * beam.w / 2 },
    { x: beam.x + Math.cos(beam.angle) * beam.w / 2, y: beam.y + Math.sin(beam.angle) * beam.w / 2 },
  ];
  let welds = 0;
  for (const end of ends) {
    for (const other of world.bodies) {
      if (other === beam || other.dead) continue;
      const d = Math.hypot(other.x - end.x, other.y - end.y);
      const reach = (other.kind === 'circle' ? other.r : Math.hypot(other.w, other.h) / 2) + 16;
      if (d < reach) {
        const strength = beam.detail === 'steel' ? 1.6 : 1;
        world.weld(beam, other, end.x, end.y, strength);
        welds++;
      }
    }
  }
  return welds;
}
