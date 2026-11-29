// scenes.js — staged demo scenes. Each one builds a busy, dramatic sandbox state
// (a bridge with a rolling ball, a tower mid-collapse, a rover mid-flight, a tall
// tower with balloons) and pre-runs the physics so a screenshot catches motion,
// not an empty field. Used by ?shot=… for the entry's screenshots.

import { makePart, weldBeamToNeighbours } from './parts.js';
import { createBody } from './physics.js';

function beamRow(game, x, y, count, gap = 96) {
  let prev = null;
  for (let i = 0; i < count; i++) {
    const b = makePart('beam', x + i * gap, y, x + i * gap + gap, y);
    game.world.addBody(b);
    if (prev) game.world.weld(prev, b, x + i * gap, y);
    prev = b;
  }
  return prev;
}

function stackTower(game, x, baseY, rows) {
  for (let r = 0; r < rows; r++) {
    const y = baseY - 23 - r * 46;
    const left = makePart('crate', x - 23, y);
    const right = makePart('crate', x + 23, y);
    game.world.addBody(left); game.world.addBody(right);
    if (r % 2 === 0) {
      const cap = makePart('beam', x - 46, y - 30, x + 46, y - 30);
      game.world.addBody(cap);
    }
  }
}

export const SHOT_SCENES = {
  // Cover: a bridge across the gap, ball rolling over it, a balloon rising free.
  bridge(game) {
    game.setGroundWithGap(560, 820);
    const first = beamRow(game, 540, 632, 3);
    // Anchor both ends of the bridge to the cliff edges so it holds its span.
    const grounds = game.world.bodies.filter((b) => b.fixed && b.detail !== 'wall' && b.angle === 0);
    const left = grounds.find((b) => b.x < 400);
    const right = grounds.find((b) => b.x > 900);
    const beams = game.world.bodies.filter((b) => b.detail === 'wood');
    if (left && beams[0]) game.world.weld(beams[0], left, 545, 632, 2);
    if (right && beams[beams.length - 1]) game.world.weld(beams[beams.length - 1], right, 828, 632, 2);
    void first;
    const ball = makePart('ball', 460, 560);
    ball.vx = 300;
    game.world.addBody(ball);
    game.ball = ball;
    const crate = makePart('crate', 1080, 610);
    game.world.addBody(crate);
    const bal = makePart('balloon', 1080, 420);
    game.world.addBody(bal);
    game.zones = [{ shape: 'circle', x: 900, y: 590, r: 42, color: 'rgba(46,160,67,0.45)', label: '★ FLAG ★' }];
    game.challengeId = 'bridge';
    return { runSeconds: 0.95, freeze: true };
  },

  // A crate tower with a bomb going off at its base — debris everywhere.
  collapse(game) {
    game.setGroundFull();
    stackTower(game, 820, 640, 4);
    stackTower(game, 640, 640, 3);
    const bomb = makePart('bomb', 820, 610);
    bomb.fuse = 0.9;
    game.world.addBody(bomb);
    const ball = makePart('ball', 300, 300);
    ball.vx = 260; ball.vy = 40;
    game.world.addBody(ball);
    const wheel = makePart('wheel', 200, 580);
    game.world.addBody(wheel);
    game.challengeId = 'demolition';
    game.towerCrates = game.world.bodies.filter((b) => b.detail === 'crate');
    game.zones = [{ shape: 'rect', x: 820, y: 540, w: 260, h: 200, color: 'rgba(228,87,46,0.28)', label: 'TARGET' }];
    return { runSeconds: 1.25, freeze: true };
  },

  // A rover built from two motor wheels + a steel beam, caught mid-air off the ramp.
  vehicle(game) {
    game.setGroundWithRamp();
    // Start the rover already on the ramp slope so the launch reads instantly.
    const w1 = makePart('wheel', 560, 545);
    const w2 = makePart('wheel', 640, 520);
    const beam = makePart('beam', 560, 512, 640, 487, 'steel');
    game.world.addBody(w1); game.world.addBody(w2); game.world.addBody(beam);
    game.world.weld(beam, w1, 565, 528, 2);
    game.world.weld(beam, w2, 635, 503, 2);
    game.rover = [w1, w2, beam];
    const bal = makePart('balloon', 980, 300);
    game.world.addBody(bal);
    const crate = makePart('crate', 980, 360);
    game.world.addBody(crate);
    game.world.weld(bal, crate, 980, 338, 1.2);
    game.zones = [{ shape: 'circle', x: 1080, y: 590, r: 46, color: 'rgba(245,166,35,0.45)', label: '★ LAND HERE ★' }];
    game.challengeId = 'flight';
    // Launch the rover: speed along the ramp, let the slope throw it airborne.
    w1.vx = 430; w2.vx = 430; beam.vx = 430;
    w1.vy = -60; w2.vy = -60; beam.vy = -60;
    return { runSeconds: 0.85, freeze: true };
  },

  // A tall tower of crates and beams with balloons — a stable pyramid that stands.
  tower(game) {
    game.setGroundFull();
    // Crate pyramid: 4-3-2-1, each row resting on the one below — every crate
    // welded to its neighbours so the tower stands as one built structure.
    const grid = [];
    for (let row = 0; row < 4; row++) {
      const count = 4 - row;
      grid[row] = [];
      for (let i = 0; i < count; i++) {
        const c = makePart('crate', 610 + (i - (count - 1) / 2) * 46, 640 - 22 - row * 46);
        game.world.addBody(c);
        grid[row][i] = c;
        if (i > 0) game.world.weld(grid[row][i - 1], c, 610 + (i - 1 - (count - 1) / 2) * 46 + 23, 640 - 22 - row * 46, 1.5);
        if (row > 0) {
          const below = grid[row - 1][Math.min(i, grid[row - 1].length - 1)];
          game.world.weld(below, c, c.x, 640 - 22 - row * 46 + 23, 1.5);
        }
      }
    }
    const cap = makePart('beam', 540, 640 - 4 * 46 - 8, 680, 640 - 4 * 46 - 8);
    game.world.addBody(cap);
    const crate = makePart('crate', 610, 640 - 4 * 46 - 38);
    game.world.addBody(crate);
    game.world.weld(cap, crate, 610, 640 - 4 * 46 - 16, 1.5);
    const bal1 = makePart('balloon', 420, 300);
    const bal2 = makePart('balloon', 800, 300);
    game.world.addBody(bal1); game.world.addBody(bal2);
    const ball = makePart('ball', 950, 300);
    ball.vx = -140;
    game.world.addBody(ball);
    const wheel = makePart('wheel', 250, 590);
    game.world.addBody(wheel);
    game.zones = [{ shape: 'rect', x: 610, y: 240, w: 700, h: 8, color: 'rgba(245,166,35,0.5)', label: '400px LINE' }];
    game.challengeId = 'tower';
    return { runSeconds: 0.8, freeze: true };
  },
};

// Build the named shot scene into the game and pre-run it. Returns true if found.
export function stageShot(game, name) {
  const scene = SHOT_SCENES[name];
  if (!scene) return false;
  game.clearBuilt();
  const plan = scene(game);
  const dt = 1 / 60;
  const steps = Math.round((plan.runSeconds || 1) * 60);
  for (let i = 0; i < steps; i++) game.world.step(dt);
  game.time += plan.runSeconds || 1;
  if (plan.freeze) game.paused = true;
  game.updateHud();
  window.__shotReady = true;
  return true;
}
