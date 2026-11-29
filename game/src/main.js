// main.js — Tumbleworks boot and game loop: the world, the toolbar wiring, mouse
// and keyboard input, the camera, scoring, challenge tracking and the ?shot=
// staged scenes used for screenshots. Fixed 1/60 s steps, several per slow frame.

import { PhysicsWorld, createBody, clamp } from './physics.js';
import { PART_TYPES, makePart, bodyAt, weldBeamToNeighbours } from './parts.js';
import { drawWorld } from './render.js';
import { CHALLENGES, checkChallenge, seedStarterProps } from './challenges.js';
import { stageShot } from './scenes.js';
import { SoundBank } from './audio.js';

const WORLD_W = 1280, WORLD_H = 720;
const GROUND_Y = 640;
const STEP = 1 / 60;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = new PhysicsWorld();
    this.sounds = new SoundBank();
    this.score = 0;
    this.time = 0;
    this.paused = false;
    this.challengeId = 'free';
    this.challengeDone = false;
    this.challengeProgress = null;
    this.zones = [];
    this.popups = [];
    this.ghost = { visible: false };
    this.selectedPart = 'beam';
    this.tool = null; // null = build, 'grab' | 'erase'
    this.drag = null;
    this.grabbed = null;
    this.mouse = { x: 0, y: 0, wx: 0, wy: 0, down: false };
    this.view = { W: 1280, H: 800, ox: 0, oy: 0, zoom: 1, time: 0 };
    this.ball = null;
    this.rover = [];
    this.towerCrates = [];
    this.toastTimer = 0;

    this.world.onBreak = (j, x, y) => {
      this.world.burst(x, y, '#ffd34d', 10, 180);
      this.sounds.snap();
      this.score += 5; // snapped welds pay a little, without spamming popups
      this.updateHud();
    };
    this.world.onImpact = (b, speed) => this.sounds.thud(speed / 300);
    this.world.onExplode = () => { this.sounds.boom(); this.shake = 8; };
    this.shake = 0;

    this.setGroundFull();
    seedStarterProps(this);
    this.bindToolbar();
    this.bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ---- scenery layouts -------------------------------------------------
  clearBuilt() {
    for (const b of [...this.world.bodies]) if (!b.fixed) this.world.removeBody(b);
    // Drop the dead bodies at once (do not wait for the next physics step,
    // which may never come while paused) so counts and rendering stay true.
    this.world.bodies = this.world.bodies.filter((b) => b.fixed || !b.dead);
    this.world.joints = [];
    this.world.springs = [];
    this.world.particles = [];
    this.ball = null; this.rover = []; this.towerCrates = [];
    this.zones = [];
    this.challengeDone = false;
    this.challengeProgress = null;
  }

  addGroundPiece(x, y, w, h, angle = 0, detail = '') {
    const g = createBody({ kind: 'rect', label: 'ground', x, y, w, h, angle, fixed: true, color: '#6b4a2b', detail });
    this.world.addBody(g);
    return g;
  }

  setGroundFull() {
    this.clearBuilt();
    this.addGroundPiece(WORLD_W / 2, GROUND_Y + 40, 1500, 80);
    this.addGroundPiece(-30, 360, 60, 760, 0, 'wall');
    this.addGroundPiece(WORLD_W + 30, 360, 60, 760, 0, 'wall');
  }

  setGroundWithGap(leftEnd, rightStart) {
    this.clearBuilt();
    this.addGroundPiece(leftEnd / 2, GROUND_Y + 40, leftEnd, 80);
    this.addGroundPiece((rightStart + WORLD_W) / 2, GROUND_Y + 40, WORLD_W - rightStart, 80);
    this.addGroundPiece(-30, 360, 60, 760, 0, 'wall');
    this.addGroundPiece(WORLD_W + 30, 360, 60, 760, 0, 'wall');
  }

  setGroundWithRamp() {
    this.clearBuilt();
    this.addGroundPiece(330, GROUND_Y + 40, 660, 80);
    this.addGroundPiece(640, GROUND_Y - 18, 240, 18, -0.42);
    this.addGroundPiece(1050, GROUND_Y + 40, 460, 80);
    this.addGroundPiece(-30, 360, 60, 760, 0, 'wall');
    this.addGroundPiece(WORLD_W + 30, 360, 60, 760, 0, 'wall');
  }

  // ---- scoring / feedback ----------------------------------------------
  addScore(n, x, y, text, color = '#7ee2a0') {
    this.score += n;
    this.popups.push({ x, y, text: text || `+${n}`, color, life: 1.1, maxLife: 1.1 });
    this.updateHud();
  }

  showToast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  updateHud() {
    document.getElementById('score').textContent = this.score;
    const parts = this.world.bodies.filter((b) => !b.fixed && !b.dead).length;
    document.getElementById('partCount').textContent = parts;
    document.getElementById('simState').textContent = this.paused ? 'PAUSED' : 'RUNNING';
    const ch = CHALLENGES[this.challengeId];
    document.getElementById('challengeTitle').textContent = ch.title;
    document.getElementById('challengeDesc').textContent = ch.desc;
    const p = this.challengeProgress;
    const prog = document.getElementById('challengeProgress');
    if (p) {
      prog.innerHTML = `${p.text}<div class="progressBar"><div style="width:${Math.round(p.ratio * 100)}%"></div></div>`;
    } else {
      prog.innerHTML = '';
    }
  }

  setChallenge(id) {
    this.challengeId = id;
    const ch = CHALLENGES[id];
    ch.setup(this);
    this.challengeDone = false;
    this.updateHud();
    this.showToast(ch.title);
  }

  // ---- toolbar ----------------------------------------------------------
  bindToolbar() {
    const partButtons = [...document.querySelectorAll('#partGroup .tool')];
    const toolButtons = [...document.querySelectorAll('[data-tool]')];
    const selectPart = (type) => {
      this.selectedPart = type;
      this.tool = null;
      partButtons.forEach((b) => b.classList.toggle('selected', b.dataset.part === type));
      toolButtons.forEach((b) => b.classList.remove('selected'));
      document.getElementById('hint').textContent = PART_TYPES[type].hint + ' · Space pauses · right-drag to pan';
    };
    partButtons.forEach((b) => b.addEventListener('click', () => { this.sounds.ensure(); selectPart(b.dataset.part); }));
    toolButtons.forEach((b) => b.addEventListener('click', () => {
      this.sounds.ensure();
      this.tool = b.dataset.tool;
      partButtons.forEach((x) => x.classList.remove('selected'));
      toolButtons.forEach((x) => x.classList.toggle('selected', x === b));
    }));
    document.getElementById('btnPlay').addEventListener('click', () => this.togglePause());
    document.getElementById('btnGravity').addEventListener('click', () => this.flipGravity());
    document.getElementById('btnClear').addEventListener('click', () => this.clearPlayerParts());
    document.getElementById('challengeSelect').addEventListener('change', (e) => this.setChallenge(e.target.value));
    window.addEventListener('keydown', (e) => {
      const keys = { 1: 'beam', 2: 'steel', 3: 'ball', 4: 'wheel', 5: 'balloon', 6: 'spring', 7: 'bomb', 8: 'crate' };
      if (keys[e.key]) selectPart(keys[e.key]);
      else if (e.key === ' ' ) { e.preventDefault(); this.togglePause(); }
      else if (e.key === 'g' || e.key === 'G') document.querySelector('[data-tool="grab"]').click();
      else if (e.key === 'e' || e.key === 'E') document.querySelector('[data-tool="erase"]').click();
      else if (e.key === 'v' || e.key === 'V') this.flipGravity();
      else if (e.key === 'c' || e.key === 'C') this.clearPlayerParts();
    });
    this.selectPart = selectPart;
  }

  togglePause() {
    this.paused = !this.paused;
    document.getElementById('btnPlay').textContent = this.paused ? '▶ Play' : '⏸ Pause';
    this.updateHud();
  }

  flipGravity() {
    this.world.gravity = -this.world.gravity;
    document.getElementById('btnGravity').textContent = this.world.gravity > 0 ? '⬇ Gravity' : '⬆ Gravity';
    this.showToast(this.world.gravity > 0 ? 'Gravity: DOWN' : 'Gravity: UP — everything floats!');
  }

  clearPlayerParts() {
    this.clearBuilt();
    this.setGroundFull();
    this.showToast('Field cleared — build something new!');
    this.updateHud();
  }

  // ---- input ------------------------------------------------------------
  toWorld(cx, cy) {
    const rect = this.canvas.getBoundingClientRect();
    const mx = cx - rect.left, my = cy - rect.top;
    return { x: (mx - this.view.ox) / this.view.zoom, y: (my - this.view.oy) / this.view.zoom };
  }

  bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.sounds.ensure();
      c.setPointerCapture(e.pointerId);
      const w = this.toWorld(e.clientX, e.clientY);
      this.mouse.down = true;
      this.mouse.wx = w.x; this.mouse.wy = w.y;
      if (e.button === 2) { this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: this.view.ox, oy: this.view.oy }; return; }
      if (this.tool === 'erase') {
        const b = bodyAt(this.world.bodies, w.x, w.y);
        if (b) { this.world.burst(b.x, b.y, '#ff8866', 16, 200); this.world.removeBody(b); this.sounds.snap(); }
        return;
      }
      if (this.tool === 'grab') {
        const b = bodyAt(this.world.bodies, w.x, w.y);
        if (b) this.grabbed = b;
        return;
      }
      if (this.selectedPart === 'spring') {
        const b = bodyAt(this.world.bodies, w.x, w.y);
        this.drag = { kind: 'spring', from: b, x: w.x, y: w.y };
        return;
      }
      this.drag = { kind: 'place', x1: w.x, y1: w.y, x2: w.x, y2: w.y };
    });
    c.addEventListener('pointermove', (e) => {
      const w = this.toWorld(e.clientX, e.clientY);
      this.mouse.wx = w.x; this.mouse.wy = w.y;
      if (this.drag?.kind === 'pan') {
        this.view.ox = this.drag.ox + (e.clientX - this.drag.sx);
        this.view.oy = this.drag.oy + (e.clientY - this.drag.sy);
        return;
      }
      if (this.drag?.kind === 'place') { this.drag.x2 = w.x; this.drag.y2 = w.y; }
      if (this.drag?.kind === 'spring') { this.drag.x = w.x; this.drag.y = w.y; }
      this.updateGhost();
    });
    c.addEventListener('pointerup', (e) => {
      this.mouse.down = false;
      if (this.drag?.kind === 'pan') { this.drag = null; return; }
      if (this.drag?.kind === 'spring') {
        const target = bodyAt(this.world.bodies, this.mouse.wx, this.mouse.wy);
        if (this.drag.from && target && target !== this.drag.from) {
          this.world.addSpring(this.drag.from, target, this.drag.from.x, this.drag.from.y);
          this.addScore(5, this.mouse.wx, this.mouse.wy, '+5 SPRING', '#f5a623');
          this.sounds.place();
        }
        this.drag = null; this.ghost.visible = false;
        return;
      }
      if (this.drag?.kind === 'place') {
        this.placePart(this.drag);
        this.drag = null; this.ghost.visible = false;
        return;
      }
      if (this.grabbed) this.grabbed = null;
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const before = this.toWorld(e.clientX, e.clientY);
      this.view.zoom = clamp(this.view.zoom * factor, 0.5, 2);
      const rect = this.canvas.getBoundingClientRect();
      this.view.ox = e.clientX - rect.left - before.x * this.view.zoom;
      this.view.oy = e.clientY - rect.top - before.y * this.view.zoom;
    }, { passive: false });
  }

  updateGhost() {
    const g = this.ghost;
    if (this.drag?.kind === 'place') {
      if (this.selectedPart === 'beam' || this.selectedPart === 'steel') {
        Object.assign(g, { visible: true, kind: 'beam', x1: this.drag.x1, y1: this.drag.y1, x2: this.drag.x2, y2: this.drag.y2 });
      } else {
        Object.assign(g, { visible: true, kind: 'dot', x: this.drag.x2, y: this.drag.y2, r: 20 });
      }
    } else if (this.drag?.kind === 'spring') {
      Object.assign(g, { visible: true, kind: 'beam', x1: this.drag.from?.x ?? this.mouse.wx, y1: this.drag.from?.y ?? this.mouse.wy, x2: this.drag.x, y2: this.drag.y });
    } else {
      g.visible = false;
    }
  }

  placePart(drag) {
    const type = this.selectedPart;
    let body = null;
    if (type === 'beam' || type === 'steel') {
      body = makePart(type, drag.x1, drag.y1, drag.x2, drag.y2);
    } else {
      const clicked = bodyAt(this.world.bodies, drag.x1, drag.y1, 26);
      if (type === 'bomb' && clicked?.detail === 'bomb' && clicked.fuse < 0) {
        clicked.fuse = 1.2; // light the fuse on an existing bomb
        this.sounds.place();
        return;
      }
      body = makePart(type, drag.x1, drag.y1);
    }
    if (!body) return;
    this.world.addBody(body);
    if (type === 'beam' || type === 'steel') {
      const welds = weldBeamToNeighbours(this.world, body);
      if (welds) this.addScore(5 * welds, body.x, body.y - 20, `+${5 * welds} WELDED`, '#ffd34d');
    }
    if (type === 'balloon') {
      // Balloons grab whatever they touch and lift it.
      for (const other of this.world.bodies) {
        if (other !== body && !other.fixed && Math.hypot(other.x - body.x, other.y - body.y) < 60) {
          this.world.weld(body, other, body.x, body.y + 20, 1.2);
        }
      }
    }
    this.addScore(10, body.x, body.y - 24, '+10 BUILT');
    this.sounds.place();
    this.updateHud();
  }

  // ---- loop ---------------------------------------------------------------
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = rect.width, ch = rect.height;
    const zoom = Math.min(cw / WORLD_W, ch / WORLD_H);
    this.view.W = cw; this.view.H = ch;
    this.view.zoom = zoom;
    this.view.ox = (cw - WORLD_W * zoom) / 2;
    this.view.oy = (ch - WORLD_H * zoom) / 2;
  }

  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000 || STEP);
    this.last = now;
    if (!this.paused) {
      let acc = dt;
      while (acc > 0) {
        const h = Math.min(STEP, acc);
        this.applyGrab(h);
        this.world.step(h);
        this.time += h;
        acc -= h;
      }
      checkChallenge(this);
    }
    for (const p of this.popups) { p.life -= dt; p.y -= 30 * dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.view.time = this.time;
    const shakeX = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    this.shake = Math.max(0, this.shake - dt * 30);
    const view = { ...this.view, ox: this.view.ox + shakeX, oy: this.view.oy + shakeY };
    drawWorld(this.ctx, this, view);
    if (this.paused && this.shotMode) { /* frozen frame for the screenshot */ }
    requestAnimationFrame((t) => this.frame(t));
  }

  applyGrab(h) {
    const b = this.grabbed;
    if (!b || b.dead) { this.grabbed = null; return; }
    const k = 0.12, damp = 0.86;
    const fx = (this.mouse.wx - b.x) * k * b.mass * 60 * h;
    const fy = (this.mouse.wy - b.y) * k * b.mass * 60 * h;
    b.vx = b.vx * damp + fx;
    b.vy = b.vy * damp + fy;
    b.angVel *= 0.9;
  }

  start() {
    this.last = performance.now();
    this.updateHud();
    requestAnimationFrame((t) => this.frame(t));
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__game = game;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  game.shotMode = true;
  const ok = stageShot(game, shot);
  if (!ok) document.getElementById('hint').textContent = `Unknown shot "${shot}" — try bridge, collapse, vehicle or tower.`;
  document.getElementById('challengeSelect').value = game.challengeId;
  game.updateHud();
} else {
  const challenge = params.get('challenge');
  if (challenge && CHALLENGES[challenge]) {
    document.getElementById('challengeSelect').value = challenge;
    game.setChallenge(challenge);
  }
}
game.start();
