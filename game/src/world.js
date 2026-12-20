// Dawn Rings world: an analytic river valley at sunrise.
// Terrain height is a pure function of (x, z) so physics, rendering and the
// minimap all agree, and every flight crosses the same recognisable valley:
// a flat airfield in the south, a winding river, patchwork fields, a small
// town, pine slopes and snow-capped ridges on both sides.

export const WORLD = {
  runway: { x: 0, z0: -420, z1: 420, halfWidth: 26 },
  sunDir: normalize([-0.55, 0.30, 0.78]), // low in the north-west: dawn light
};

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Deterministic value noise from integer lattice points (no Math.random,
// so the valley is identical on every load and in every screenshot).
function hash(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}
function noise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
export function rand(seed) { // small deterministic PRNG for scenery placement
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The river meanders north through the valley floor.
export function riverX(z) {
  // Offset east so the channel never crosses the airfield strip.
  return 330 + 240 * Math.sin(z * 0.00085) + 120 * Math.sin(z * 0.0021 + 1.7);
}

export function terrainHeight(x, z) {
  const d = Math.abs(x - riverX(z));
  // Valley walls: gentle fields near the river, steep ridges beyond.
  let h = 4
    + 235 * Math.pow(smooth(240, 1500, d), 1.6)
    + 460 * Math.pow(smooth(900, 2600, d), 2.0);
  // Rolling detail, stronger up on the slopes than on the valley floor.
  const detail = 0.25 + smooth(200, 1100, d);
  h += (noise(x, z, 520) - 0.5) * 120 * detail;
  h += (noise(x, z, 170) - 0.5) * 42 * detail;
  h += (noise(x, z, 55) - 0.5) * 9 * detail;
  // A shoulder of hills closing the valley far to the north and south.
  h += 260 * smooth(3400, 5600, Math.abs(z));
  // Flatten the airfield plateau around the runway.
  const ax = smooth(340, 120, Math.abs(x));
  const az = smooth(980, 560, Math.abs(z));
  const flat = ax * az;
  h = h * (1 - flat) + 2 * flat;
  // Carve the river channel a touch below the fields.
  const channel = smooth(70, 18, d) * (1 - flat);
  h = h * (1 - channel) + 0.5 * channel;
  return h;
}

export function onRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) < r.halfWidth + 6 && z > r.z0 - 30 && z < r.z1 + 30;
}

// Twelve rings: out over the river, a climbing turn around the town,
// a low run between the pines, then home toward the runway.
export const COURSE = [
  { x: 0,    y: 95,  z: 760 },
  { x: 150,  y: 120, z: 1350 },
  { x: 330,  y: 150, z: 1980 },
  { x: 250,  y: 185, z: 2650 },
  { x: -60,  y: 215, z: 3250 },
  { x: -420, y: 250, z: 3650 },
  { x: -640, y: 225, z: 3050 },
  { x: -560, y: 175, z: 2350 },
  { x: -330, y: 135, z: 1700 },
  { x: -190, y: 105, z: 1080 },
  { x: -90,  y: 85,  z: 520 },
  { x: 0,    y: 70,  z: -60 },
].map((p, i, arr) => {
  const next = arr[Math.min(i + 1, arr.length - 1)];
  const prev = arr[Math.max(i - 1, 0)];
  const dir = normalize([next.x - prev.x, next.y - prev.y, next.z - prev.z]);
  return { ...p, dir, radius: 30, index: i };
});

// Scenery anchors, generated once with fixed seeds.
function scatter(count, seed, place) {
  const rng = rand(seed);
  const out = [];
  let guard = count * 30;
  while (out.length < count && guard-- > 0) {
    const item = place(rng);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(900, 1234567, (rng) => {
  const z = -1600 + rng() * 6400;
  const side = rng() < 0.5 ? -1 : 1;
  const x = riverX(z) + side * (150 + rng() * 950);
  const y = terrainHeight(x, z);
  if (y > 300 || onRunway(x, z)) return null;
  return { x, y, z, s: 0.8 + rng() * 1.5, tone: rng() };
});

export const HOUSES = scatter(46, 987654, (rng) => {
  // A village on the east bank plus a few farmsteads along the fields.
  const village = rng() < 0.72;
  const z = village ? 2250 + rng() * 520 : -500 + rng() * 3200;
  const x = riverX(z) + 210 + rng() * (village ? 260 : 420);
  if (onRunway(x, z)) return null;
  return {
    x, y: terrainHeight(x, z), z,
    w: 16 + rng() * 14, d: 14 + rng() * 12, h: 9 + rng() * 8,
    rot: (rng() - 0.5) * 0.7, tone: rng(),
  };
});

export const CLOUDS = scatter(70, 24680, (rng) => ({
  x: (rng() - 0.5) * 5200,
  y: 430 + rng() * 260,
  z: -1800 + rng() * 7600,
  s: 90 + rng() * 220,
  tone: rng(),
}));

// Patchwork field tint for a ground point, from a coarse lattice.
export function fieldTone(x, z) {
  return hash(Math.floor(x / 125), Math.floor(z / 125));
}
