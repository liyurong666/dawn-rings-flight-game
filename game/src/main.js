// Dawn Rings — main game loop, flight model, input and scoring.
// Take off at sunrise, thread twelve rings down the river valley against
// the clock, then land back on the home runway for the final bonus.

import { COURSE, WORLD, terrainHeight, onRunway } from './world.js';
import { Renderer } from './render.js';
import { drawHud } from './hud.js';
import { FlightAudio } from './audio.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const canvas = document.getElementById('game');
const menuEl = document.getElementById('menu');
const endEl = document.getElementById('end');
const bannerEl = document.getElementById('banner');
const renderer = new Renderer(canvas);
const audio = new FlightAudio();

const state = {
  mode: 'menu', // menu | flying | paused | crashed | finished
  camMode: 'chase',
  time: 0,
  timeLeft: 170,
  score: 0,
  combo: 0,
  bestCombo: 0,
  nextRing: 0,
  ringsHit: 0,
  boost: false,
  verticalSpeed: 0,
  agl: 0,
  onGround: true,
  particles: [],
  plane: {
    pos: [0, 5, -360], heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0,
  },
};

const keys = new Set();
const mouse = { x: 0, y: 0, active: false };
let bannerTimer = 0;
let contrailTimer = 0;
let prevRingSide = null;

function banner(main, sub = '') {
  bannerEl.innerHTML = `${main}${sub ? `<small>${sub}</small>` : ''}`;
  bannerEl.style.opacity = '1';
  bannerTimer = 2.4;
}

function reset(airborne) {
  const p = state.plane;
  if (airborne) {
    p.pos = [0, 130, -980];
    p.speed = 64;
    p.throttle = 0.72;
    p.pitch = 0.03;
    state.onGround = false;
  } else {
    p.pos = [0, 5, -360];
    p.speed = 0;
    p.throttle = 0;
    p.pitch = 0;
    state.onGround = true;
  }
  p.heading = 0;
  p.roll = 0;
  state.mode = 'flying';
  state.timeLeft = 170;
  state.score = 0;
  state.combo = 0;
  state.bestCombo = 0;
  state.nextRing = 0;
  state.ringsHit = 0;
  state.particles = [];
  prevRingSide = null;
  menuEl.classList.add('hidden');
  endEl.classList.add('hidden');
  banner(airborne ? 'CLEARED FOR THE VALLEY' : 'THROTTLE UP — ROTATE AT 55 KT',
    'FOLLOW THE GOLDEN RINGS');
}

function endFlight(kind, title, detail) {
  state.mode = kind;
  const best = Number(localStorage.getItem('dawn-rings-best') || 0);
  if (state.score > best) localStorage.setItem('dawn-rings-best', String(state.score));
  document.getElementById('endKicker').textContent =
    kind === 'crashed' ? 'Flight ended early' : 'Flight complete';
  document.getElementById('endTitle').textContent = title;
  document.getElementById('endStats').textContent =
    `${detail} Score ${state.score.toLocaleString()} · rings ${state.ringsHit}/${COURSE.length}` +
    ` · best combo x${Math.max(state.bestCombo, 1)} · best ${Math.max(best, state.score).toLocaleString()}.`;
  endEl.classList.remove('hidden');
  audio.update(0, 0, false);
}

function burst(pos, color, count, speed, size, life) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = (Math.random() - 0.5) * Math.PI;
    state.particles.push({
      pos: [...pos],
      vel: [Math.cos(a) * Math.cos(e) * speed, Math.sin(e) * speed + 4, Math.sin(a) * Math.cos(e) * speed],
      life: life * (0.6 + Math.random() * 0.7),
      maxLife: life,
      size: size * (0.7 + Math.random() * 0.8),
      color,
    });
  }
}

function step(dt) {
  const p = state.plane;
  state.time += dt;
  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) bannerEl.style.opacity = '0';
  }
  // Particles always drift, even on the menu backdrop.
  for (const part of state.particles) {
    part.life -= dt;
    part.pos[0] += part.vel[0] * dt;
    part.pos[1] += part.vel[1] * dt;
    part.pos[2] += part.vel[2] * dt;
    part.vel[1] += 1.6 * dt; // gentle buoyancy for smoke and sparks
  }
  state.particles = state.particles.filter((part) => part.life > 0);

  if (state.mode === 'menu') {
    // Slow orbit over the airfield behind the menu card.
    const t = state.time * 0.05;
    p.pos = [Math.sin(t) * 520, 210 + Math.sin(state.time * 0.23) * 26, Math.cos(t) * 520 + 500];
    p.heading = t + Math.PI / 2 + Math.PI;
    p.pitch = -0.06;
    p.roll = 0.34;
    p.speed = 58;
    p.throttle = 0.6;
    state.verticalSpeed = 0;
    state.agl = p.pos[1] - terrainHeight(p.pos[0], p.pos[2]);
    return;
  }
  if (state.mode !== 'flying') return;

  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endFlight('finished', 'TIME UP', 'The valley mist closed in.');
    return;
  }

  // --- Controls ---
  if (keys.has('KeyW')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('KeyS')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  state.boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const braking = keys.has('Space');

  let rollTarget = 0;
  let pitchTarget = 0;
  if (mouse.active) {
    rollTarget = clamp(mouse.x * 1.15, -1.05, 1.05);
    pitchTarget = clamp(-mouse.y * 0.62, -0.55, 0.55);
  }
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rollTarget = -0.95;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rollTarget = 0.95;
  if (keys.has('ArrowUp')) pitchTarget = 0.42;
  if (keys.has('ArrowDown')) pitchTarget = -0.42;

  const authority = clamp(p.speed / 46, 0.25, 1);
  p.roll = lerp(p.roll, rollTarget, 1 - Math.exp(-dt * 3.4));
  p.pitch = lerp(p.pitch, pitchTarget, 1 - Math.exp(-dt * 2.6));

  // --- Flight model: thrust, drag, climb penalty, stall ---
  const maxSpeed = state.boost ? 118 : 96;
  const thrust = p.throttle * maxSpeed;
  const gravityDrag = Math.sin(p.pitch) * 26;
  const brakeDrag = braking ? 34 : 0;
  p.speed += ((thrust - p.speed) * 0.32 - gravityDrag - brakeDrag * clamp(p.speed / 60, 0, 1)) * dt;
  p.speed = clamp(p.speed, 0, 132);

  const stalled = p.speed < 30 && !state.onGround;
  if (stalled) p.pitch = lerp(p.pitch, -0.5, dt * 1.8);

  if (!state.onGround) {
    p.heading += Math.sin(p.roll) * authority * dt * (52 / Math.max(p.speed, 34));
  } else {
    p.heading += Math.sin(p.roll) * dt * 0.12 * clamp(p.speed / 30, 0, 1);
    p.roll = lerp(p.roll, 0, dt * 4);
  }

  const fwd = [
    Math.sin(p.heading) * Math.cos(p.pitch),
    Math.sin(p.pitch),
    Math.cos(p.heading) * Math.cos(p.pitch),
  ];
  const prevY = p.pos[1];
  p.pos[0] += fwd[0] * p.speed * dt;
  p.pos[1] += fwd[1] * p.speed * dt - (stalled ? 9 * dt : 0);
  p.pos[2] += fwd[2] * p.speed * dt;
  state.verticalSpeed = dt > 0 ? (p.pos[1] - prevY) / dt : 0;

  // Keep the flight inside the valley bowl.
  p.pos[0] = clamp(p.pos[0], -2400, 2400);
  p.pos[2] = clamp(p.pos[2], -2200, 5200);
  p.pos[1] = Math.min(p.pos[1], 900);

  const ground = terrainHeight(p.pos[0], p.pos[2]);
  state.agl = p.pos[1] - ground;
  const runway = onRunway(p.pos[0], p.pos[2]);
  const floorY = (runway ? 2.6 : ground) + 3.2;

  if (state.onGround) {
    p.pos[1] = floorY;
    if (p.speed > 34 && p.pitch > 0.08) {
      state.onGround = false;
      banner('AIRBORNE', 'RING 1 IS AHEAD OVER THE RIVER');
    } else if (!runway && p.speed > 8) {
      crash('You ran off the strip into the rough.');
      return;
    }
  } else if (p.pos[1] <= floorY) {
    const gentle = state.verticalSpeed > -7 && Math.abs(p.roll) < 0.34 && p.pitch > -0.16;
    if (runway && gentle && state.nextRing >= COURSE.length) {
      const bonus = 1500 + Math.round(state.timeLeft) * 12;
      state.score += bonus;
      audio.fanfare();
      burst(p.pos, 'rgba(251,191,36,A)', 46, 22, 2.6, 1.5);
      endFlight('finished', 'HOME SAFE', `A dawn landing back at the club strip, +${bonus} bonus.`);
      return;
    }
    if (runway && gentle) {
      state.onGround = true;
      p.pos[1] = floorY;
      p.pitch = Math.max(p.pitch, 0);
      banner('TOUCHDOWN', 'TAKE OFF AGAIN TO KEEP CHASING RINGS');
    } else {
      crash(runway ? 'A hard arrival bent the undercarriage.' : 'You met the valley floor.');
      return;
    }
  }

  // --- Ring detection: crossing the ring plane inside its radius ---
  if (state.nextRing < COURSE.length && !state.onGround) {
    const ring = COURSE[state.nextRing];
    const rel = [p.pos[0] - ring.x, p.pos[1] - ring.y, p.pos[2] - ring.z];
    const side = rel[0] * ring.dir[0] + rel[1] * ring.dir[1] + rel[2] * ring.dir[2];
    if (prevRingSide !== null && prevRingSide < 0 && side >= 0) {
      const radial = Math.hypot(
        rel[0] - ring.dir[0] * side,
        rel[1] - ring.dir[1] * side,
        rel[2] - ring.dir[2] * side,
      );
      if (radial <= ring.radius) {
        const accuracy = 1 - radial / ring.radius;
        state.combo += 1;
        state.bestCombo = Math.max(state.bestCombo, state.combo);
        const gained = Math.round((320 + accuracy * 680 + p.speed * 2.2) * (1 + (state.combo - 1) * 0.25));
        state.score += gained;
        state.ringsHit += 1;
        state.timeLeft += 9;
        audio.ring(state.combo);
        burst([ring.x, ring.y, ring.z], 'rgba(251,191,36,A)', 40, 26, 3, 1.25);
        burst([ring.x, ring.y, ring.z], 'rgba(125,211,252,A)', 22, 17, 2.2, 1.05);
        banner(accuracy > 0.82 ? 'DEAD CENTRE' : 'RING CLEAR',
          `+${gained} · +9s · COMBO x${state.combo}`);
        state.nextRing += 1;
        prevRingSide = null;
        if (state.nextRing >= COURSE.length) {
          banner('COURSE CLEAR', 'LAND ON THE HOME RUNWAY FOR THE BONUS');
        }
      } else if (radial <= ring.radius * 2.6) {
        state.combo = 0;
        audio.miss();
        banner('MISSED THE RING', 'CIRCLE BACK THROUGH THE GOLD');
        prevRingSide = null;
      }
    }
    if (state.nextRing < COURSE.length) {
      const ringNow = COURSE[state.nextRing];
      const relNow = [p.pos[0] - ringNow.x, p.pos[1] - ringNow.y, p.pos[2] - ringNow.z];
      prevRingSide = relNow[0] * ringNow.dir[0] + relNow[1] * ringNow.dir[1] + relNow[2] * ringNow.dir[2];
    }
  }

  // Wingtip contrails at speed or in a hard bank.
  contrailTimer -= dt;
  if (!state.onGround && (p.speed > 72 || Math.abs(p.roll) > 0.62) && contrailTimer <= 0) {
    contrailTimer = 0.035;
    const right = [Math.cos(p.heading), 0, -Math.sin(p.heading)];
    for (const side of [-1, 1]) {
      state.particles.push({
        pos: [
          p.pos[0] + right[0] * side * 7.4,
          p.pos[1] - Math.sin(p.roll) * side * 2.2,
          p.pos[2] + right[2] * side * 7.4,
        ],
        vel: [0, 0.4, 0],
        life: 1.15, maxLife: 1.15, size: 1.5,
        color: 'rgba(255,250,240,A)',
      });
    }
  }

  audio.update(p.throttle, p.speed, true);
}

function crash(detail) {
  const p = state.plane;
  burst(p.pos, 'rgba(249,115,22,A)', 60, 30, 3.4, 1.4);
  burst(p.pos, 'rgba(80,80,90,A)', 36, 14, 4.4, 2.1);
  audio.crash();
  endFlight('crashed', 'DOWN IN THE VALLEY', detail);
}

// --- Input ---
window.addEventListener('resize', () => renderer.resize());
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyC') {
    state.camMode = state.camMode === 'chase' ? 'cockpit' : 'chase';
    banner(state.camMode === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW');
  }
  if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    banner(audio.muted ? 'SOUND OFF' : 'SOUND ON');
  }
  if (e.code === 'KeyP' && (state.mode === 'flying' || state.mode === 'paused')) {
    state.mode = state.mode === 'flying' ? 'paused' : 'flying';
  }
  if (e.code === 'KeyR' && state.mode !== 'menu') {
    audio.start();
    reset(false);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('mousemove', (e) => {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
  mouse.active = true;
});
window.addEventListener('mouseleave', () => { mouse.active = false; });
canvas.addEventListener('touchmove', (e) => {
  const t = e.touches[0];
  mouse.x = (t.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (t.clientY / window.innerHeight) * 2 - 1;
  mouse.active = true;
  e.preventDefault();
}, { passive: false });

document.getElementById('startRunway').addEventListener('click', () => { audio.start(); reset(false); });
document.getElementById('startAir').addEventListener('click', () => { audio.start(); reset(true); });
document.getElementById('again').addEventListener('click', () => { audio.start(); reset(false); });
document.getElementById('toMenu').addEventListener('click', () => {
  endEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  state.mode = 'menu';
});

// --- Screenshot poses: ?shot=takeoff|ring|valley|cockpit ---
// Deterministic scenes of the real game for the entry screenshots.
function applyShot(name) {
  const p = state.plane;
  menuEl.classList.add('hidden');
  endEl.classList.add('hidden');
  state.mode = 'flying';
  state.time = 12.4;
  const poses = {
    takeoff: () => {
      p.pos = [0, 42, -330]; p.heading = 0.02; p.pitch = 0.10; p.roll = -0.06;
      p.speed = 60; p.throttle = 0.92; state.nextRing = 0;
      state.score = 0; state.combo = 0; state.timeLeft = 168;
      banner('DAWN PATROL', 'RUNWAY 36 · RING 1 AHEAD');
    },
    ring: () => {
      const ring = COURSE[3];
      p.pos = [ring.x - ring.dir[0] * 215, ring.y - 14, ring.z - ring.dir[2] * 215];
      p.heading = Math.atan2(ring.dir[0], ring.dir[2]) + 0.05;
      p.pitch = 0.06; p.roll = 0.52;
      p.speed = 82; p.throttle = 0.85; state.nextRing = 3;
      state.score = 6840; state.combo = 3; state.timeLeft = 141;
      banner('RING 4', 'THREAD THE GOLD');
    },
    valley: () => {
      const ring = COURSE[8];
      p.pos = [ring.x - ring.dir[0] * 285, ring.y - 16, ring.z - ring.dir[2] * 285];
      p.heading = Math.atan2(ring.dir[0], ring.dir[2]) - 0.04;
      p.pitch = 0.02; p.roll = -0.58;
      p.speed = 94; p.throttle = 1; state.nextRing = 8; state.boost = false;
      state.score = 13920; state.combo = 5; state.timeLeft = 118;
      banner('LOW OVER THE PINES', 'COMBO x5');
    },
    cockpit: () => {
      const ring = COURSE[1];
      p.pos = [ring.x - ring.dir[0] * 300, ring.y + 6, ring.z - ring.dir[2] * 300];
      p.heading = Math.atan2(ring.dir[0], ring.dir[2]);
      p.pitch = 0.02; p.roll = -0.18;
      p.speed = 74; p.throttle = 0.78; state.nextRing = 1;
      state.camMode = 'cockpit';
      state.score = 2460; state.combo = 1; state.timeLeft = 156;
      banner('RING 2', 'INSTRUMENTS LIT · VALLEY AHEAD');
    },
  };
  (poses[name] || poses.takeoff)();
  state.onGround = false;
  state.agl = p.pos[1] - terrainHeight(p.pos[0], p.pos[2]);
  state.verticalSpeed = p.speed * Math.sin(p.pitch);
  // Pre-seed wingtip contrails so stills show the flight path.
  const right = [Math.cos(p.heading), 0, -Math.sin(p.heading)];
  const back = [Math.sin(p.heading), 0, Math.cos(p.heading)];
  for (let i = 5; i <= 30; i++) {
    for (const side of [-1, 1]) {
      state.particles.push({
        pos: [
          p.pos[0] + right[0] * side * 7.4 - back[0] * i * 4.6,
          p.pos[1] - Math.sin(p.roll) * side * 2.2 - Math.sin(p.pitch) * i * 4.6,
          p.pos[2] + right[2] * side * 7.4 - back[2] * i * 4.6,
        ],
        vel: [0, 0, 0],
        life: 1.15 * (1 - i / 40), maxLife: 1.15, size: 0.85 + i * 0.035,
        color: 'rgba(255,250,240,A)',
      });
    }
  }
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) applyShot(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) step(dt);
  else {
    state.time += dt * 0.25; // gentle life in stills: beacons, lights, pulse
    if (bannerTimer > 0) bannerEl.style.opacity = '1';
  }
  renderer.draw(state);
  if (state.mode !== 'menu') {
    drawHud(renderer.ctx, renderer.w, renderer.h, state, renderer);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
