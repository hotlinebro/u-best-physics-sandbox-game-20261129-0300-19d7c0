// render.js — draws the whole sandbox on one canvas: sky, hills and grid, the
// ground and platforms, every part with its own material look, weld bolts,
// springs, particles, placement ghosts and floating score popups.

export function drawWorld(ctx, game, view) {
  const { W, H } = view;
  drawSky(ctx, W, H, view);
  ctx.save();
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.zoom, view.zoom);
  drawGroundAndZones(ctx, game);
  drawSprings(ctx, game);
  drawJoints(ctx, game);
  for (const b of game.world.bodies) drawBody(ctx, b, game.time);
  drawParticles(ctx, game);
  drawGhost(ctx, game, view);
  drawPopups(ctx, game);
  ctx.restore();
  drawVignette(ctx, W, H);
}

function drawSky(ctx, W, H, view) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7ec3ee');
  g.addColorStop(0.55, '#a8d8f5');
  g.addColorStop(1, '#d9edc9');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun.
  ctx.fillStyle = '#ffdf6b';
  ctx.beginPath(); ctx.arc(W - 120, 84, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,223,107,0.35)';
  ctx.beginPath(); ctx.arc(W - 120, 84, 62, 0, Math.PI * 2); ctx.fill();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 340 + view.time * 12) % (W + 260)) - 130;
    const cy = 50 + (i % 3) * 46;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 58, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy + 6, 40, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Faint build grid.
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
}

function drawGroundAndZones(ctx, game) {
  // Rolling hills behind the playfield.
  ctx.fillStyle = '#8fbf7f';
  ctx.beginPath();
  ctx.moveTo(-200, 606);
  for (let x = -200; x <= 2200; x += 40) ctx.lineTo(x, 606 - Math.sin(x * 0.006) * 30 - 14);
  ctx.lineTo(2200, 900); ctx.lineTo(-200, 900); ctx.closePath(); ctx.fill();
  // Challenge target zones.
  for (const z of game.zones) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = z.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 7]);
    if (z.shape === 'circle') {
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h);
      ctx.strokeRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h);
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(z.label, z.x, z.y + 7);
    ctx.restore();
  }
}

function drawBody(ctx, b, time) {
  if (b.dead) return;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
  if (b.kind === 'circle') {
    drawCircleBody(ctx, b, time);
  } else {
    drawRectBody(ctx, b);
  }
  ctx.restore();
  // Stressed welds spark.
  if (b.stress > 12) {
    ctx.fillStyle = '#ffcc33';
    ctx.beginPath();
    ctx.arc(b.x + (Math.random() - 0.5) * 20, b.y + (Math.random() - 0.5) * 20, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCircleBody(ctx, b, time) {
  const r = b.r;
  if (b.detail === 'balloon') {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#8a2a5e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, r * 0.9); ctx.lineTo(0, r + 26); ctx.stroke();
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ff7fc0'); g.addColorStop(1, '#c2187a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a1048';
    ctx.beginPath(); ctx.moveTo(-5, r - 2); ctx.lineTo(5, r - 2); ctx.lineTo(0, r + 8); ctx.closePath(); ctx.fill();
    return;
  }
  if (b.detail === 'wheel') {
    ctx.fillStyle = '#22303f';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2e86ab';
    ctx.beginPath(); ctx.arc(0, 0, r - 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#dfe9f5'; ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * (r - 7), Math.sin(a) * (r - 7)); ctx.stroke();
    }
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (b.detail === 'bomb') {
    ctx.fillStyle = '#22242c';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3d4a';
    ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.3, r * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(6, -r - 10, 12, -r - 8); ctx.stroke();
    const flick = 3 + Math.sin(time * 18) * 2;
    ctx.fillStyle = b.fuse > 0 ? '#ff5522' : '#ffcc33';
    ctx.beginPath(); ctx.arc(12, -r - 8, flick, 0, Math.PI * 2); ctx.fill();
    if (b.fuse > 0) {
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(Math.ceil(b.fuse), 0, 5);
    }
    return;
  }
  // Plain bouncy ball.
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ff8a5c'); g.addColorStop(1, '#c23c14');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r - 4, 0.6, 2.2); ctx.stroke();
}

function drawRectBody(ctx, b) {
  const w = b.w, h = b.h;
  if (b.fixed) {
    if (b.detail === 'wall') return; // invisible side walls keep parts in play
    ctx.fillStyle = '#6b4a2b';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5da24a';
    ctx.fillRect(-w / 2, -h / 2, w, Math.min(14, h));
    ctx.fillStyle = '#7cc465';
    for (let x = -w / 2 + 8; x < w / 2; x += 22) {
      ctx.fillRect(x, -h / 2 - 4, 4, 8);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = -w / 2 + 14; x < w / 2; x += 46) {
      ctx.beginPath(); ctx.arc(x, h / 4, 5, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  if (b.detail === 'steel') {
    ctx.fillStyle = '#7d8aa5';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#9aa7bf';
    ctx.fillRect(-w / 2, -h / 2, w, 4);
    ctx.fillStyle = '#5d6a84';
    ctx.fillRect(-w / 2, h / 2 - 4, w, 4);
    ctx.fillStyle = '#3c465c';
    for (const bx of [-w / 2 + 8, w / 2 - 8]) {
      ctx.beginPath(); ctx.arc(bx, 0, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
    return;
  }
  if (b.detail === 'crate') {
    ctx.fillStyle = '#a87c42';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = '#6e4f24'; ctx.lineWidth = 3;
    ctx.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2);
    ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2);
    ctx.stroke();
    return;
  }
  // Wood beam: planks with grain.
  ctx.fillStyle = '#c98f4e';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = '#b57a38';
  ctx.fillRect(-w / 2, -h / 2, w, 3);
  ctx.fillRect(-w / 2, h / 2 - 3, w, 3);
  ctx.strokeStyle = 'rgba(90,55,15,0.6)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 6, -2); ctx.lineTo(w / 2 - 6, -2);
  ctx.moveTo(-w / 2 + 10, 3); ctx.lineTo(w / 2 - 10, 3);
  ctx.stroke();
  ctx.fillStyle = '#5a370f';
  for (const bx of [-w / 2 + 7, w / 2 - 7]) {
    ctx.beginPath(); ctx.arc(bx, 0, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawJoints(ctx, game) {
  for (const j of game.world.joints) {
    const pa = game.world.localToWorld(j.a, j.ax, j.ay);
    ctx.fillStyle = '#2c2c34';
    ctx.beginPath(); ctx.arc(pa.x, pa.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath(); ctx.arc(pa.x, pa.y, 2.2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSprings(ctx, game) {
  ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 3;
  for (const s of game.world.springs) {
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    ctx.beginPath();
    ctx.moveTo(s.a.x, s.a.y);
    const coils = 7;
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const off = (i % 2 === 0 ? 1 : -1) * 9;
      ctx.lineTo(s.a.x + dx * t + nx * off, s.a.y + dy * t + ny * off);
    }
    ctx.lineTo(s.b.x, s.b.y);
    ctx.stroke();
  }
}

function drawParticles(ctx, game) {
  for (const p of game.world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGhost(ctx, game) {
  const g = game.ghost;
  if (!g || !g.visible) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  if (g.kind === 'beam') {
    ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(Math.hypot(g.x2 - g.x1, g.y2 - g.y1))} px`, g.x2 + 8, g.y2);
  } else {
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawPopups(ctx, game) {
  ctx.textAlign = 'center';
  for (const p of game.popups) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.font = '900 22px "Trebuchet MS", sans-serif';
    ctx.fillStyle = p.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4;
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

function drawVignette(ctx, W, H) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(10,20,40,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
