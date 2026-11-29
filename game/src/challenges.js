// challenges.js — the goals beyond free play. Each challenge names a target the
// player can see on the field, measures progress every frame, and pays score
// when the player clears it. A cleared challenge can be beaten again for more.

import { createBody } from './physics.js';
import { makePart } from './parts.js';

export const CHALLENGES = {
  free: {
    title: 'FREE PLAY',
    desc: 'Build anything. Welds hold until they are stressed — then they snap!',
    setup(game) {},
    progress(game) { return { done: false, ratio: 0, text: 'No goal — just build and break things.' }; },
  },

  bridge: {
    title: '🌉 BRIDGE THE GAP',
    desc: 'Span the 260px chasm with beams, then roll the ball across to the green flag.',
    setup(game) {
      game.clearBuilt();
      game.setGroundWithGap(560, 820);
      const ball = makePart('ball', 470, 560);
      game.world.addBody(ball);
      game.ball = ball;
      game.zones = [{ shape: 'circle', x: 900, y: 590, r: 42, color: 'rgba(46,160,67,0.45)', label: '★ FLAG ★' }];
    },
    progress(game) {
      const b = game.ball;
      if (!b) return { done: false, ratio: 0, text: '' };
      const crossed = b.x > 860 && b.y < 640;
      const ratio = Math.min(1, Math.max(0, (b.x - 470) / 430));
      return {
        done: crossed,
        ratio,
        text: crossed ? 'Ball reached the flag!' : `Ball progress: ${Math.round(ratio * 100)}% across`,
      };
    },
  },

  tower: {
    title: '🗼 TOWER 400px HIGH',
    desc: 'Stack beams and crates so some built part reaches 400px above the ground. Welds help — until they snap.',
    setup(game) {
      game.clearBuilt();
      game.setGroundFull();
      game.zones = [{ shape: 'rect', x: 640, y: 640 - 400, w: 700, h: 8, color: 'rgba(245,166,35,0.5)', label: '400px LINE' }];
    },
    progress(game) {
      const groundY = 640;
      let top = groundY;
      for (const b of game.world.bodies) {
        if (b.fixed || b.dead) continue;
        const reach = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
        top = Math.min(top, b.y - reach * 0.6);
      }
      const height = Math.max(0, groundY - top);
      return {
        done: height >= 400,
        ratio: Math.min(1, height / 400),
        text: `Tower height: ${Math.round(height)} / 400 px`,
      };
    },
  },

  demolition: {
    title: '💥 DEMOLITION DERBY',
    desc: 'A wobbly crate tower stands on the right. Knock at least 5 of its 8 crates to the ground — balls, bombs, anything goes.',
    setup(game) {
      game.clearBuilt();
      game.setGroundFull();
      game.towerCrates = [];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 2; col++) {
          const c = makePart('crate', 980 + col * 46, 640 - 22 - row * 46);
          game.world.addBody(c);
          game.towerCrates.push(c);
        }
      }
      const ball = makePart('ball', 250, 300);
      game.world.addBody(ball);
      game.zones = [{ shape: 'rect', x: 1000, y: 640 - 100, w: 130, h: 200, color: 'rgba(228,87,46,0.28)', label: 'TARGET' }];
    },
    progress(game) {
      const crates = game.towerCrates || [];
      let down = 0;
      for (const c of crates) {
        if (c.dead) { down++; continue; }
        if (Math.abs(c.angle) > 0.5 || Math.abs(c.x - 1000) > 110) down++;
      }
      return {
        done: down >= 5,
        ratio: Math.min(1, down / 5),
        text: `Crates down: ${down} / 5`,
      };
    },
  },

  flight: {
    title: '🚀 LAUNCH THE ROVER',
    desc: 'Build a rover from wheels + beams, drive it off the ramp, and land it in the gold ring. Airtime is style points.',
    setup(game) {
      game.clearBuilt();
      game.setGroundWithRamp();
      const w1 = makePart('wheel', 300, 590);
      const w2 = makePart('wheel', 380, 590);
      const beam = makePart('beam', 300, 560, 380, 560);
      game.world.addBody(w1); game.world.addBody(w2); game.world.addBody(beam);
      game.world.weld(beam, w1, 305, 575);
      game.world.weld(beam, w2, 375, 575);
      game.rover = [w1, w2, beam];
      game.zones = [{ shape: 'circle', x: 1080, y: 590, r: 46, color: 'rgba(245,166,35,0.45)', label: '★ LAND HERE ★' }];
    },
    progress(game) {
      const parts = game.rover || [];
      if (!parts.length) return { done: false, ratio: 0, text: '' };
      const cx = parts.reduce((s, p) => s + p.x, 0) / parts.length;
      const inRing = parts.some((p) => Math.hypot(p.x - 1080, p.y - 590) < 60);
      const airborne = parts.some((p) => p.y < 520);
      return {
        done: inRing,
        ratio: Math.min(1, Math.max(0, (cx - 340) / 740)),
        text: inRing ? 'Rover landed in the ring!' : airborne ? 'AIRBORNE! Steer it to the ring…' : `Rover: ${Math.round(cx)} px along the track`,
      };
    },
  },
};

// Award score and a popup when a challenge flips to done; returns true on the flip.
export function checkChallenge(game) {
  const ch = CHALLENGES[game.challengeId];
  if (!ch || game.challengeId === 'free') return false;
  const p = ch.progress(game);
  game.challengeProgress = p;
  if (p.done && !game.challengeDone) {
    game.challengeDone = true;
    game.addScore(250, 640, 300, '+250  CHALLENGE CLEAR!');
    game.showToast('🏆 CHALLENGE CLEAR! +250');
    return true;
  }
  return false;
}

// Seed a few friendly props so a fresh field never looks empty.
export function seedStarterProps(game) {
  const c1 = makePart('crate', 180, 618);
  const c2 = makePart('crate', 180, 572);
  const c3 = makePart('crate', 224, 618);
  game.world.addBody(c1); game.world.addBody(c2); game.world.addBody(c3);
  const ball = makePart('ball', 320, 600);
  game.world.addBody(ball);
}
