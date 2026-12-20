// Dawn Rings HUD: glass instrument tapes over the 3D view — airspeed,
// altitude, compass, attitude, throttle, course minimap and the marker
// that leads the pilot to the next ring.

import { COURSE, WORLD, riverX } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad = (v, n) => String(Math.round(v)).padStart(n, '0');

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(10,18,34,0.70)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,211,252,0.38)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, w, h, state, renderer) {
  const p = state.plane;
  const speedKt = p.speed * 1.94;
  const altFt = p.pos[1] * 3.28;
  const headingDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;

  // --- Score block, top left ---
  panel(ctx, 18, 16, 232, 92);
  text(ctx, 'SCORE', 34, 40, 11, '#7dd3fc');
  text(ctx, pad(state.score, 6), 34, 72, 30, '#fff7e0');
  text(ctx, `RING ${Math.min(state.nextRing + 1, COURSE.length)}/${COURSE.length}`, 34, 96, 13, '#bae6fd');
  if (state.combo > 1) {
    text(ctx, `COMBO x${state.combo}`, 150, 96, 14, '#fbbf24');
  }
  const mins = Math.max(0, Math.floor(state.timeLeft / 60));
  const secs = Math.max(0, Math.floor(state.timeLeft % 60));
  text(ctx, `${mins}:${pad(secs, 2)}`, 234, 42, 20,
    state.timeLeft < 20 ? '#f87171' : '#e0f2fe', 'right');
  text(ctx, 'TIME', 234, 58, 10, '#7dd3fc', 'right');

  // --- Compass tape, top centre ---
  const cw = Math.min(430, w * 0.42), cx = w / 2 - cw / 2;
  panel(ctx, cx, 16, cw, 46, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx, 16, cw, 46, 10); ctx.clip();
  const pxPerDeg = cw / 90;
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const x = w / 2 + (deg - headingDeg) * pxPerDeg;
    if (x < cx + 6 || x > cx + cw - 6) continue;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? '#e0f2fe' : 'rgba(186,230,253,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 52);
    ctx.lineTo(x, major ? 38 : 45);
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] ?? String(norm / 10).padStart(2, '0');
      text(ctx, label, x, 34, 13, norm === 0 ? '#fbbf24' : '#e0f2fe', 'center');
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, 14); ctx.lineTo(w / 2 + 8, 14); ctx.lineTo(w / 2, 26);
  ctx.closePath();
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  text(ctx, `${pad(headingDeg, 3)}°`, w / 2, 84, 15, '#fff7e0', 'center');

  // --- Airspeed tape, left ---
  tape(ctx, 18, h * 0.30, 86, h * 0.40, speedKt, 20, 'KT', '#7dd3fc');
  // --- Altitude tape, right ---
  tape(ctx, w - 104, h * 0.30, 86, h * 0.40, altFt, 200, 'FT', '#fcd34d');

  // --- Attitude + throttle, bottom left ---
  const ax = 74, ay = h - 84, ar = 52;
  panel(ctx, 14, h - 148, 196, 132);
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-p.roll);
  ctx.translate(0, clamp(p.pitch, -0.65, 0.65) * ar * 0.95);
  ctx.fillStyle = '#3d7ab8'; ctx.fillRect(-ar * 1.5, -ar * 1.8, ar * 3, ar * 1.8);
  ctx.fillStyle = '#7c5c38'; ctx.fillRect(-ar * 1.5, 0, ar * 3, ar * 1.8);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-ar * 1.5, -1.2, ar * 3, 2.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const off of [-0.45, -0.22, 0.22, 0.45]) {
    ctx.beginPath();
    ctx.moveTo(-ar * 0.34, off * ar * 1.4);
    ctx.lineTo(ar * 0.34, off * ar * 1.4);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(251,191,36,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(ax - 30, ay); ctx.lineTo(ax - 9, ay); ctx.lineTo(ax, ay + 8);
  ctx.lineTo(ax + 9, ay); ctx.lineTo(ax + 30, ay);
  ctx.stroke();
  text(ctx, 'THR', 140, h - 122, 10, '#7dd3fc');
  ctx.fillStyle = 'rgba(125,211,252,0.25)';
  ctx.fillRect(140, h - 116, 18, 88);
  const thrH = 88 * p.throttle;
  const thrGrad = ctx.createLinearGradient(0, h - 116, 0, h - 28);
  thrGrad.addColorStop(0, '#f59e0b');
  thrGrad.addColorStop(1, '#4ade80');
  ctx.fillStyle = thrGrad;
  ctx.fillRect(140, h - 28 - thrH, 18, thrH);
  text(ctx, `${Math.round(p.throttle * 100)}%`, 149, h - 14, 11, '#e0f2fe', 'center');
  const vs = state.verticalSpeed * 196.85;
  text(ctx, `${vs >= 0 ? '+' : ''}${Math.round(vs)} fpm`, 74, h - 14, 11, '#bae6fd', 'center');

  // --- Minimap, bottom right ---
  drawMinimap(ctx, w - 196, h - 196, 178, 178, state);

  // --- Centre reticle and next-ring marker ---
  ctx.strokeStyle = 'rgba(224,242,254,0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 30, h / 2); ctx.lineTo(w / 2 - 19, h / 2);
  ctx.moveTo(w / 2 + 19, h / 2); ctx.lineTo(w / 2 + 30, h / 2);
  ctx.moveTo(w / 2, h / 2 - 30); ctx.lineTo(w / 2, h / 2 - 19);
  ctx.stroke();

  const target = state.nextRing < COURSE.length
    ? COURSE[state.nextRing]
    : { x: WORLD.runway.x, y: 40, z: 0 };
  const dist = Math.hypot(target.x - p.pos[0], target.y - p.pos[1], target.z - p.pos[2]);
  const s = renderer.project([target.x, target.y, target.z]);
  const label = state.nextRing < COURSE.length
    ? `RING ${state.nextRing + 1} · ${Math.round(dist)} m`
    : `LAND · ${Math.round(dist)} m`;
  if (s && s.x > 40 && s.x < w - 40 && s.y > 90 && s.y < h - 60) {
    const pulse = 1 + 0.14 * Math.sin(state.time * 5);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(-11 * pulse, -11 * pulse, 22 * pulse, 22 * pulse);
    ctx.restore();
    text(ctx, label, s.x, s.y - 26, 13, '#fde68a', 'center');
  } else {
    // Edge arrow pointing toward the target.
    const cam = renderer.toCam([target.x, target.y, target.z]);
    let ang = Math.atan2(-cam[1], cam[0]);
    if (cam[2] < 0) ang = cam[0] >= 0 ? 0 : Math.PI;
    const ex = w / 2 + Math.cos(ang) * (w * 0.36);
    const ey = h / 2 + Math.sin(ang) * (h * 0.34);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(18, 0); ctx.lineTo(-10, -11); ctx.lineTo(-4, 0); ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.restore();
    text(ctx, label, ex, ey - 22, 13, '#fde68a', 'center');
  }

  // --- Warnings ---
  const warnings = [];
  if (state.mode === 'flying' && p.speed < 30 && p.pos[1] > 40) warnings.push(['STALL', '#f87171']);
  if (state.agl < 26 && state.verticalSpeed < -6 && !state.onGround) warnings.push(['TERRAIN', '#f87171']);
  if (state.timeLeft < 15 && state.mode === 'flying') warnings.push(['TIME', '#fbbf24']);
  warnings.forEach(([msg, color], i) => {
    if ((state.time * 2 + i) % 1 < 0.72) {
      text(ctx, msg, w / 2, h * 0.24 + i * 30, 24, color, 'center', 800);
    }
  });

  if (state.mode === 'paused') {
    text(ctx, 'PAUSED', w / 2, h * 0.42, 42, '#fff7e0', 'center', 800);
    text(ctx, 'Press P to resume', w / 2, h * 0.42 + 34, 15, '#bae6fd', 'center', 500);
  }
}

function tape(ctx, x, y, w, h, value, step, unit, color) {
  panel(ctx, x, y, w, h, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  const pxPerUnit = h / (step * 7);
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 5; v <= base + step * 5; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    if (ty < y + 8 || ty > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(186,230,253,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w - 22, ty);
    ctx.lineTo(x + w - 8, ty);
    ctx.stroke();
    text(ctx, String(v), x + w - 28, ty + 4, 12, '#c9d9f2', 'right', 600);
  }
  ctx.restore();
  // Current value box.
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 17, w - 12, 34, 7);
  ctx.fillStyle = 'rgba(8,14,28,0.92)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2 - 8, y + h / 2 + 7, 19, '#ffffff', 'center', 800);
  text(ctx, unit, x + w - 16, y + h / 2 + 6, 10, color, 'center');
}

function drawMinimap(ctx, x, y, w, h, state) {
  panel(ctx, x, y, w, h, 14);
  const toMap = (wx, wz) => [
    x + w / 2 + wx * (w / 2600),
    y + h - 18 - (wz + 700) * (h / 5200),
  ];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.clip();
  // River ribbon.
  ctx.beginPath();
  for (let z = -800; z <= 4200; z += 160) {
    const [mx, my] = toMap(riverX(z), z);
    z === -800 ? ctx.moveTo(mx, my) : ctx.lineTo(mx, my);
  }
  ctx.strokeStyle = 'rgba(96,178,232,0.85)';
  ctx.lineWidth = 5;
  ctx.stroke();
  // Course line and rings.
  ctx.beginPath();
  COURSE.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    i === 0 ? ctx.moveTo(mx, my) : ctx.lineTo(mx, my);
  });
  ctx.strokeStyle = 'rgba(251,191,36,0.5)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  COURSE.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(mx, my, i === state.nextRing ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = i < state.nextRing ? '#4ade80' : i === state.nextRing ? '#fbbf24' : '#38bdf8';
    ctx.fill();
  });
  // Runway.
  const [rx0, ry0] = toMap(WORLD.runway.x, WORLD.runway.z0);
  const [rx1, ry1] = toMap(WORLD.runway.x, WORLD.runway.z1);
  ctx.strokeStyle = '#e5eef8';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry1); ctx.stroke();
  // Aircraft arrow.
  const [px, py] = toMap(state.plane.pos[0], state.plane.pos[2]);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'VALLEY', x + 12, y + 20, 10, '#7dd3fc');
}
