// Dawn Rings renderer: a small software 3D engine on Canvas 2D.
// Analytic terrain mesh with sunrise shading and fog, a river, runway,
// village, pine forest, clouds, glowing course rings and the aircraft,
// drawn back-to-front with a painter's sort. No libraries, no assets:
// every shape and colour below is generated in code.

import { WORLD, COURSE, TREES, HOUSES, CLOUDS, terrainHeight, riverX, fieldTone } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => [
  lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t),
];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const FOG = [233, 208, 182];
const PALETTE = {
  sand: [188, 168, 118], meadow: [78, 148, 66], fieldGold: [178, 156, 78],
  fieldDeep: [50, 122, 58], forest: [36, 96, 52], rock: [118, 108, 100],
  snow: [240, 246, 252], river: [64, 138, 188], riverGlint: [255, 214, 150],
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { pos: [0, 60, -700], fwd: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] };
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.f = (this.h / 2) / Math.tan((62 * Math.PI / 180) / 2);
  }

  // Camera basis from the aircraft attitude; the chase camera rolls only
  // part-way with the plane so banking reads clearly on screen.
  setCamera(state) {
    const p = state.plane;
    const rollFactor = state.camMode === 'cockpit' ? 0.88 : 0.52;
    const pitch = p.pitch * (state.camMode === 'cockpit' ? 1 : 0.9);
    const fwd = [
      Math.sin(p.heading) * Math.cos(pitch), Math.sin(pitch),
      Math.cos(p.heading) * Math.cos(pitch),
    ];
    const right0 = [Math.cos(p.heading), 0, -Math.sin(p.heading)];
    const up0 = [
      fwd[1] * right0[2] - fwd[2] * right0[1],
      fwd[2] * right0[0] - fwd[0] * right0[2],
      fwd[0] * right0[1] - fwd[1] * right0[0],
    ];
    const r = p.roll * rollFactor;
    const right = right0.map((v, i) => v * Math.cos(r) - up0[i] * Math.sin(r));
    const up = up0.map((v, i) => v * Math.cos(r) + right0[i] * Math.sin(r));
    let pos;
    if (state.camMode === 'cockpit') {
      pos = [p.pos[0] + fwd[0] * 2.4 + up0[0] * 2.1,
             p.pos[1] + fwd[1] * 2.4 + up0[1] * 2.1,
             p.pos[2] + fwd[2] * 2.4 + up0[2] * 2.1];
    } else {
      const back = 31, lift = 9.5;
      pos = [p.pos[0] - fwd[0] * back + up0[0] * lift,
             p.pos[1] - fwd[1] * back + up0[1] * lift,
             p.pos[2] - fwd[2] * back + up0[2] * lift];
      const ground = terrainHeight(pos[0], pos[2]) + 3.5;
      if (pos[1] < ground) pos[1] = ground;
    }
    this.cam = { pos, fwd, right, up };
    this.state = state;
  }

  // World point -> camera space [right, up, depth].
  toCam(p) {
    const d = [p[0] - this.cam.pos[0], p[1] - this.cam.pos[1], p[2] - this.cam.pos[2]];
    return [dot(d, this.cam.right), dot(d, this.cam.up), dot(d, this.cam.fwd)];
  }

  projectCam(c) {
    return [this.w / 2 + this.f * c[0] / c[2], this.h / 2 - this.f * c[1] / c[2], c[2]];
  }

  project(p) {
    const c = this.toCam(p);
    if (c[2] < 0.5) return null;
    const s = this.projectCam(c);
    return { x: s[0], y: s[1], depth: s[2] };
  }

  // Clip a world polygon against the near plane, then project it.
  poly(points) {
    let pts = points.map((p) => this.toCam(p));
    const clipped = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ain = a[2] >= 2.5, bin = b[2] >= 2.5;
      if (ain) clipped.push(a);
      if (ain !== bin) {
        const t = (2.5 - a[2]) / (b[2] - a[2]);
        clipped.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), 2.5]);
      }
    }
    if (clipped.length < 3) return null;
    const depth = clipped.reduce((s, c) => s + c[2], 0) / clipped.length;
    return { pts: clipped.map((c) => this.projectCam(c)), depth };
  }

  fillPoly(points, color, alpha = 1) {
    const p = this.poly(points);
    if (!p) return;
    const { ctx } = this;
    ctx.beginPath();
    p.pts.forEach((s, i) => (i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])));
    ctx.closePath();
    ctx.fillStyle = css(color, alpha);
    ctx.fill();
    return p;
  }

  fogMix(color, depth) {
    const t = 1 - Math.exp(-depth / 2100);
    return mix(color, FOG, clamp(t, 0, 0.88));
  }

  draw(state) {
    this.setCamera(state);
    this.drawSky(state);
    this.drawTerrain(state);
    this.drawRiver(state);
    this.drawRunway(state);
    this.drawScenery(state);
    this.drawRings(state);
    this.drawParticles(state);
    this.drawShadow(state);
    if (state.camMode === 'cockpit') this.drawCockpit(state);
    else this.drawPlane(state);
    this.drawVignette(state);
  }

  drawSky(state) {
    const { ctx, w, h } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3a5c94');
    grad.addColorStop(0.34, '#7d9cc4');
    grad.addColorStop(0.55, '#d9b08e');
    grad.addColorStop(0.68, '#f8c98d');
    grad.addColorStop(0.78, '#f9dcb2');
    grad.addColorStop(1, '#e8c9a0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sun disc and halo, low over the north-west ridge.
    const sun = this.project([
      this.cam.pos[0] + WORLD.sunDir[0] * 4200,
      this.cam.pos[1] + WORLD.sunDir[1] * 4200,
      this.cam.pos[2] + WORLD.sunDir[2] * 4200,
    ]);
    if (sun) {
      const halo = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, h * 0.55);
      halo.addColorStop(0, 'rgba(255,226,160,0.85)');
      halo.addColorStop(0.12, 'rgba(255,196,120,0.45)');
      halo.addColorStop(0.45, 'rgba(255,170,110,0.14)');
      halo.addColorStop(1, 'rgba(255,170,110,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, h * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3d0';
      ctx.fill();
    }

    // Faint dawn stars high up, and two far ridge silhouettes for depth.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173.3) % w), sy = ((i * 97.7) % (h * 0.3));
      ctx.globalAlpha = 0.25 + 0.4 * ((i * 37) % 10) / 10;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
    this.ridge(state, 0.62, 62, 'rgba(104,116,158,0.38)', 0.9);
    this.ridge(state, 0.68, 88, 'rgba(82,96,132,0.45)', 1.7);
  }

  ridge(state, base, amp, color, seed) {
    const { ctx, w, h } = this;
    const shift = -state.plane.heading * w * 0.55;
    ctx.beginPath();
    ctx.moveTo(-60, h);
    for (let x = -60; x <= w + 60; x += 36) {
      const u = (x - shift) / w;
      const y = h * base
        - amp * (0.45 + 0.4 * Math.sin(u * 9.1 + seed * 7) + 0.3 * Math.sin(u * 23.7 + seed * 3))
        - amp * 0.35 * Math.abs(Math.sin(u * 5.3 + seed));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w + 60, h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  groundColor(x, z, hgt, slope, shade) {
    let c;
    if (hgt < 1.6) c = PALETTE.sand;
    else if (hgt < 62) {
      const tone = fieldTone(x, z);
      c = tone < 0.18 ? PALETTE.fieldGold : tone < 0.6 ? PALETTE.meadow : PALETTE.fieldDeep;
    } else if (hgt < 190) c = mix(PALETTE.forest, PALETTE.meadow, clamp((190 - hgt) / 260, 0, 0.55));
    else if (hgt < 320) c = mix(PALETTE.rock, PALETTE.forest, clamp((320 - hgt) / 300, 0, 0.6));
    else c = PALETTE.snow;
    if (slope > 0.85 && hgt < 330) c = mix(c, PALETTE.rock, clamp((slope - 0.85) * 0.9, 0, 0.8));
    const warm = 0.68 + shade * 0.52;
    return [clamp(c[0] * warm * 1.06, 0, 255), clamp(c[1] * warm, 0, 255), clamp(c[2] * warm * 0.94, 0, 255)];
  }

  drawTerrain(state) {
    const step = 60, radius = 1680;
    const cx = Math.round(this.cam.pos[0] / step), cz = Math.round(this.cam.pos[2] / step);
    const n = Math.ceil(radius / step);
    const heights = new Map();
    const heightAt = (ix, iz) => {
      const key = ix + ':' + iz;
      let v = heights.get(key);
      if (v === undefined) {
        v = terrainHeight(ix * step, iz * step);
        heights.set(key, v);
      }
      return v;
    };
    const cells = [];
    for (let iz = cz - n; iz < cz + n; iz++) {
      for (let ix = cx - n; ix < cx + n; ix++) {
        const x0 = ix * step, z0 = iz * step;
        const dx = x0 + step / 2 - this.cam.pos[0], dz = z0 + step / 2 - this.cam.pos[2];
        const dist = Math.hypot(dx, dz);
        if (dist > radius) continue;
        const h00 = heightAt(ix, iz), h10 = heightAt(ix + 1, iz);
        const h01 = heightAt(ix, iz + 1), h11 = heightAt(ix + 1, iz + 1);
        const corners = [
          [x0, h00, z0], [x0 + step, h10, z0],
          [x0 + step, h11, z0 + step], [x0, h01, z0 + step],
        ];
        const p = this.poly(corners);
        if (!p) continue;
        // Skip cells entirely off-screen.
        if (p.pts.every((s) => s[0] < -80 || s[0] > this.w + 80 || s[1] < -80 || s[1] > this.h + 80)) continue;
        const hAvg = (h00 + h10 + h01 + h11) / 4;
        const dhdx = ((h10 + h11) - (h00 + h01)) / (2 * step);
        const dhdz = ((h01 + h11) - (h00 + h10)) / (2 * step);
        const inv = 1 / Math.hypot(dhdx, 1, dhdz);
        const shade = clamp(dot([-dhdx * inv, inv, -dhdz * inv], WORLD.sunDir), 0, 1);
        const slope = Math.hypot(dhdx, dhdz);
        const color = this.fogMix(
          this.groundColor(x0 + step / 2, z0 + step / 2, hAvg, slope, shade), p.depth);
        cells.push({ p, color });
      }
    }
    cells.sort((a, b) => b.p.depth - a.p.depth);
    const { ctx } = this;
    for (const cell of cells) {
      ctx.beginPath();
      cell.p.pts.forEach((s, i) => (i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])));
      ctx.closePath();
      ctx.fillStyle = css(cell.color);
      ctx.strokeStyle = css(cell.color);
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
    }
  }

  drawRiver(state) {
    const zStart = Math.floor((this.cam.pos[2] - 1700) / 90) * 90;
    for (let z = zStart + 3400; z > zStart; z -= 90) {
      // Follow the carved channel height so the water never cuts a hillside.
      const seg = (zz, half, lift) => [riverX(zz) + half, terrainHeight(riverX(zz), zz) + lift, zz];
      const water = this.fogMix(PALETTE.river, Math.abs(z - this.cam.pos[2]));
      this.fillPoly([seg(z, -27, 1.1), seg(z, 27, 1.1), seg(z + 92, 27, 1.1), seg(z + 92, -27, 1.1)], water, 0.92);
      // Sun glint running down the middle of the channel.
      const glint = this.fogMix(PALETTE.riverGlint, Math.abs(z - this.cam.pos[2]));
      this.fillPoly([seg(z, -6, 1.5), seg(z, 3, 1.5), seg(z + 92, 3, 1.5), seg(z + 92, -6, 1.5)], glint, 0.35);
    }
  }

  drawRunway(state) {
    const r = WORLD.runway;
    const y = 2.6;
    // Apron and taxiway.
    this.fillPoly([[r.x + 30, y - 0.2, -260], [r.x + 150, y - 0.2, -260],
      [r.x + 150, y - 0.2, 60], [r.x + 30, y - 0.2, 60]], this.fogMix([104, 108, 114], 500));
    // Asphalt strip with pale edge lines.
    this.fillPoly([[r.x - r.halfWidth, y, r.z0], [r.x + r.halfWidth, y, r.z0],
      [r.x + r.halfWidth, y, r.z1], [r.x - r.halfWidth, y, r.z1]], [52, 56, 64]);
    for (const side of [-1, 1]) {
      this.fillPoly([[r.x + side * (r.halfWidth - 2), y + 0.15, r.z0],
        [r.x + side * r.halfWidth, y + 0.15, r.z0],
        [r.x + side * r.halfWidth, y + 0.15, r.z1],
        [r.x + side * (r.halfWidth - 2), y + 0.15, r.z1]], [226, 232, 240]);
    }
    // Threshold piano keys and centreline dashes.
    for (const end of [r.z0 + 14, r.z1 - 44]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        this.fillPoly([[r.x + i * 6.4 - 1.7, y + 0.2, end], [r.x + i * 6.4 + 1.7, y + 0.2, end],
          [r.x + i * 6.4 + 1.7, y + 0.2, end + 30], [r.x + i * 6.4 - 1.7, y + 0.2, end + 30]],
          [238, 242, 248]);
      }
    }
    for (let z = r.z0 + 70; z < r.z1 - 60; z += 62) {
      this.fillPoly([[r.x - 1.1, y + 0.2, z], [r.x + 1.1, y + 0.2, z],
        [r.x + 1.1, y + 0.2, z + 34], [r.x - 1.1, y + 0.2, z + 34]], [240, 244, 250]);
    }
    // Edge lights, lit for dawn.
    const { ctx } = this;
    for (let z = r.z0; z <= r.z1; z += 70) {
      for (const side of [-1, 1]) {
        const s = this.project([r.x + side * (r.halfWidth + 4), y + 1.2, z]);
        if (!s) continue;
        const rad = clamp(this.f * 0.55 / s.depth, 1.2, 5);
        const glow = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad * 4);
        glow.addColorStop(0, 'rgba(255,214,130,0.95)');
        glow.addColorStop(1, 'rgba(255,214,130,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(s.x, s.y, rad * 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    this.drawAirfieldBuildings(state);
  }

  box(cx, cy, cz, w, h, d, rot, wall, roof) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const corner = (lx, ly, lz) => [
      cx + lx * cos - lz * sin, cy + ly, cz + lx * sin + lz * cos,
    ];
    const faces = [
      { pts: [corner(-w, 0, d), corner(w, 0, d), corner(w, h, d), corner(-w, h, d)], n: [sin, 0, cos] },
      { pts: [corner(w, 0, -d), corner(-w, 0, -d), corner(-w, h, -d), corner(w, h, -d)], n: [-sin, 0, -cos] },
      { pts: [corner(w, 0, d), corner(w, 0, -d), corner(w, h, -d), corner(w, h, d)], n: [cos, 0, -sin] },
      { pts: [corner(-w, 0, -d), corner(-w, 0, d), corner(-w, h, d), corner(-w, h, -d)], n: [-cos, 0, sin] },
    ];
    const depth = Math.hypot(cx - this.cam.pos[0], cz - this.cam.pos[2]);
    for (const face of faces) {
      const shade = 0.55 + 0.6 * clamp(dot(face.n, WORLD.sunDir), 0, 1);
      const c = this.fogMix(wall.map((v) => clamp(v * shade, 0, 255)), depth);
      this.fillPoly(face.pts, c);
    }
    if (roof) {
      const ridgeY = h + Math.min(w, d) * 0.55;
      const roofFaces = [
        [corner(-w - 1, h, d + 1), corner(w + 1, h, d + 1), corner(w + 1, ridgeY, 0), corner(-w - 1, ridgeY, 0)],
        [corner(w + 1, h, -d - 1), corner(-w - 1, h, -d - 1), corner(-w - 1, ridgeY, 0), corner(w + 1, ridgeY, 0)],
      ];
      roofFaces.forEach((pts, i) => {
        const shade = i === 0 ? 1.0 : 0.72;
        this.fillPoly(pts, this.fogMix(roof.map((v) => clamp(v * shade, 0, 255)), depth));
      });
    }
    return depth;
  }

  drawAirfieldBuildings(state) {
    // Hangar, clubhouse and tower east of the strip.
    this.box(105, 2, -170, 34, 17, 26, 0.08, [150, 158, 168], [86, 96, 112]);
    this.box(92, 2, -60, 20, 11, 15, -0.05, [232, 220, 196], [164, 74, 54]);
    this.box(128, 2, 30, 7, 34, 7, 0, [210, 214, 220], null);
    this.box(128, 36, 30, 11, 8, 11, 0, [70, 120, 150], [52, 60, 74]);
    // Parked club aircraft: fuselage blob and wing bar on the apron.
    const { ctx } = this;
    for (const [px, pz, tone] of [[70, -120, '#e8eef4'], [86, -96, '#f3d9a4']]) {
      const s = this.project([px, 6, pz]);
      if (!s) continue;
      const scale = this.f / s.depth;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.fillStyle = tone;
      ctx.beginPath(); ctx.ellipse(0, 0, 9 * scale, 2.4 * scale, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-1.2 * scale, -0.8 * scale, 2.4 * scale, 1.6 * scale);
      ctx.restore();
    }
  }

  drawScenery(state) {
    const { ctx } = this;
    const items = [];
    for (const t of TREES) {
      const dist = Math.hypot(t.x - this.cam.pos[0], t.z - this.cam.pos[2]);
      if (dist < 1750) items.push({ kind: 'tree', dist, t });
    }
    for (const hse of HOUSES) {
      const dist = Math.hypot(hse.x - this.cam.pos[0], hse.z - this.cam.pos[2]);
      if (dist < 2400) items.push({ kind: 'house', dist, t: hse });
    }
    for (const c of CLOUDS) {
      const dist = Math.hypot(c.x - this.cam.pos[0], c.y - this.cam.pos[1], c.z - this.cam.pos[2]);
      if (dist > 300 && dist < 4200) items.push({ kind: 'cloud', dist, t: c });
    }
    items.sort((a, b) => b.dist - a.dist);
    for (const item of items) {
      if (item.kind === 'tree') this.drawTree(item.t, item.dist);
      else if (item.kind === 'house') this.drawHouse(item.t, item.dist, state);
      else this.drawCloud(item.t, item.dist);
    }
  }

  drawTree(t, dist) {
    const base = this.project([t.x, t.y, t.z]);
    if (!base) return;
    const { ctx } = this;
    const scale = this.f / base.depth;
    const height = 17 * t.s * scale;
    if (height < 2.5) return;
    const width = height * 0.34;
    const fogT = clamp(1 - Math.exp(-dist / 1500), 0, 0.85);
    const greens = [[34, 92, 48], [46, 112, 56], [28, 78, 44]];
    const c = mix(greens[(t.tone * 3) | 0], FOG, fogT);
    ctx.fillStyle = css(mix([92, 64, 40], FOG, fogT));
    ctx.fillRect(base.x - width * 0.06, base.y - height * 0.16, width * 0.12, height * 0.16);
    for (let layer = 0; layer < 3; layer++) {
      const ly = base.y - height * (0.12 + layer * 0.27);
      const lw = width * (1 - layer * 0.26);
      const top = ly - height * 0.42;
      const shade = 0.82 + layer * 0.14;
      ctx.beginPath();
      ctx.moveTo(base.x - lw, ly);
      ctx.lineTo(base.x, top);
      ctx.lineTo(base.x + lw, ly);
      ctx.closePath();
      ctx.fillStyle = css(c.map((v) => clamp(v * shade, 0, 255)));
      ctx.fill();
      // Sunlit edge on the western side.
      ctx.beginPath();
      ctx.moveTo(base.x - lw, ly);
      ctx.lineTo(base.x, top);
      ctx.lineTo(base.x - lw * 0.25, ly);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,205,130,0.20)';
      ctx.fill();
    }
  }

  drawHouse(hse, dist, state) {
    const walls = [[238, 228, 208], [226, 205, 178], [214, 222, 232], [240, 214, 190]];
    const roofs = [[168, 76, 56], [120, 84, 66], [96, 104, 122], [150, 62, 48]];
    const idx = (hse.tone * 4) | 0;
    this.box(hse.x, hse.y - 1, hse.z, hse.w / 2, hse.h, hse.d / 2, hse.rot, walls[idx], roofs[idx]);
    // Windows still lit at dawn.
    if (dist > 900) return;
    const s = this.project([hse.x, hse.y + hse.h * 0.55, hse.z]);
    if (!s) return;
    const { ctx } = this;
    const scale = this.f / s.depth;
    ctx.fillStyle = 'rgba(255,205,110,0.95)';
    for (let i = -1; i <= 1; i++) {
      ctx.fillRect(s.x + i * hse.w * 0.28 * scale - 1.4 * scale, s.y, 2.8 * scale, 3.4 * scale);
    }
  }

  drawCloud(c, dist) {
    const s = this.project([c.x, c.y, c.z]);
    if (!s) return;
    const { ctx } = this;
    const scale = this.f / s.depth;
    const w = c.s * scale;
    if (w < 8) return;
    const alpha = clamp(0.92 - dist / 4200, 0.18, 0.72);
    const puffs = [[0, 0, 1], [-0.55, 0.12, 0.72], [0.55, 0.1, 0.78], [-0.25, -0.18, 0.8], [0.3, -0.15, 0.66]];
    for (const [ox, oy, os] of puffs) {
      const px = s.x + ox * w, py = s.y + oy * w * 0.32, pr = w * 0.34 * os;
      const g = ctx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
      g.addColorStop(0, `rgba(255,244,230,${alpha})`);
      g.addColorStop(0.65, `rgba(250,214,196,${alpha * 0.75})`);
      g.addColorStop(1, 'rgba(240,200,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.5, pr * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ringBasis(dir) {
    const helper = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [
      dir[1] * helper[2] - dir[2] * helper[1],
      dir[2] * helper[0] - dir[0] * helper[2],
      dir[0] * helper[1] - dir[1] * helper[0],
    ];
    const lu = Math.hypot(...u) || 1;
    u = u.map((v) => v / lu);
    const v = [
      dir[1] * u[2] - dir[2] * u[1],
      dir[2] * u[0] - dir[0] * u[2],
      dir[0] * u[1] - dir[1] * u[0],
    ];
    return [u, v];
  }

  drawRings(state) {
    const { ctx } = this;
    const order = COURSE.map((ring, i) => ({
      ring, i,
      dist: Math.hypot(ring.x - this.cam.pos[0], ring.y - this.cam.pos[1], ring.z - this.cam.pos[2]),
    })).sort((a, b) => b.dist - a.dist);
    for (const { ring, i, dist } of order) {
      const isNext = i === state.nextRing;
      const passed = i < state.nextRing;
      // Only the ring just flown, the target and the next two: the rest of
      // the course would clutter the sky as overlapping circles.
      if (i < state.nextRing - 1 || i > state.nextRing + 2) continue;
      if (dist > 2700 && !isNext) continue;
      const [u, v] = this.ringBasis(ring.dir);
      const pulse = isNext ? 1 + 0.05 * Math.sin(state.time * 4.2) : 1;
      const radius = ring.radius * pulse;
      const pts = [];
      let visible = true;
      for (let k = 0; k <= 44; k++) {
        const a = (k / 44) * Math.PI * 2;
        const p = [0, 1, 2].map((j) =>
          [ring.x, ring.y, ring.z][j] + (u[j] * Math.cos(a) + v[j] * Math.sin(a)) * radius);
        const s = this.project(p);
        if (!s) { visible = false; break; }
        pts.push(s);
      }
      if (!visible) continue;
      const tube = clamp(this.f * 1.5 / dist, 1.4, 13);
      const main = passed ? 'rgba(74,222,128,' : isNext ? 'rgba(251,191,36,' : 'rgba(56,189,248,';
      const alpha = passed ? 0.4 : isNext ? 1 : 0.72;
      const trace = () => {
        ctx.beginPath();
        pts.forEach((s, k) => (k ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y)));
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      trace(); ctx.strokeStyle = main + (alpha * 0.22) + ')'; ctx.lineWidth = tube * 3.4; ctx.stroke();
      trace(); ctx.strokeStyle = main + alpha + ')'; ctx.lineWidth = tube; ctx.stroke();
      trace(); ctx.strokeStyle = `rgba(255,252,240,${alpha * 0.9})`; ctx.lineWidth = Math.max(1, tube * 0.32); ctx.stroke();
      // Beacon bulbs around the rim.
      for (let k = 0; k < 12; k++) {
        const s = pts[Math.floor(k * 44 / 12)];
        const on = ((state.time * 2 + k) % 2) < 1.2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(1.4, tube * 0.55), 0, Math.PI * 2);
        ctx.fillStyle = on ? 'rgba(255,246,200,0.98)' : main + '0.55)';
        ctx.fill();
      }
      if (isNext) {
        // Light pillar so the target reads from far away.
        const groundY = terrainHeight(ring.x, ring.z);
        this.fillPoly([
          [ring.x - 3, groundY, ring.z], [ring.x + 3, groundY, ring.z],
          [ring.x + 3, ring.y - radius, ring.z], [ring.x - 3, ring.y - radius, ring.z],
        ], [251, 191, 36], 0.13 + 0.05 * Math.sin(state.time * 4.2));
      }
    }
  }

  drawParticles(state) {
    const { ctx } = this;
    const sorted = [...state.particles].sort((a, b) =>
      Math.hypot(b.pos[0] - this.cam.pos[0], b.pos[2] - this.cam.pos[2])
      - Math.hypot(a.pos[0] - this.cam.pos[0], a.pos[2] - this.cam.pos[2]));
    for (const p of sorted) {
      const s = this.project(p.pos);
      if (!s) continue;
      const lifeT = p.life / p.maxLife;
      const rad = Math.max(1, this.f * p.size * (1.6 - lifeT) / s.depth);
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad);
      g.addColorStop(0, p.color.replace('A', String(0.55 * lifeT)));
      g.addColorStop(1, p.color.replace('A', '0'));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawShadow(state) {
    if (state.camMode === 'cockpit') return;
    const p = state.plane.pos;
    const gy = terrainHeight(p[0], p[2]) + 0.6;
    const agl = p[1] - gy;
    if (agl > 260) return;
    const s = this.project([p[0] + agl * 0.35, gy, p[2] - agl * 0.2]);
    if (!s) return;
    const { ctx } = this;
    const scale = Math.min(this.f / s.depth, 5);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(-state.plane.heading * 0.4);
    ctx.fillStyle = `rgba(20,30,24,${clamp(0.34 - agl * 0.0011, 0.05, 0.34)})`;
    ctx.beginPath(); ctx.ellipse(0, 0, 8.5 * scale, 2.2 * scale, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 2.0 * scale, 5.5 * scale, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // The club's sport plane from behind and slightly above: low wing,
  // bubble canopy, sunburst tail, lit navigation lights.
  drawPlane(state) {
    const { ctx } = this;
    const p = state.plane;
    const s = this.project(p.pos);
    if (!s) return;
    const u = this.f * 7.6 / s.depth; // half wingspan in px
    ctx.save();
    ctx.translate(s.x, s.y + Math.sin(state.time * 2.1) * u * 0.012);
    ctx.rotate(p.roll * 0.48);
    const wing = (side) => {
      const g = ctx.createLinearGradient(0, 0, side * u, 0);
      g.addColorStop(0, '#f4f7fa');
      g.addColorStop(0.72, '#dbe7f0');
      g.addColorStop(1, '#f59e0b');
      ctx.beginPath();
      ctx.moveTo(side * u * 0.10, -u * 0.055);
      ctx.lineTo(side * u * 0.98, u * 0.10);
      ctx.quadraticCurveTo(side * u * 1.02, u * 0.16, side * u * 0.96, u * 0.20);
      ctx.lineTo(side * u * 0.16, u * 0.17);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,50,80,0.35)';
      ctx.lineWidth = Math.max(1, u * 0.008);
      ctx.stroke();
      // Aileron hinge line and teal cheatline.
      ctx.beginPath();
      ctx.moveTo(side * u * 0.42, u * 0.045);
      ctx.lineTo(side * u * 0.94, u * 0.165);
      ctx.strokeStyle = 'rgba(13,116,144,0.55)';
      ctx.lineWidth = Math.max(1, u * 0.02);
      ctx.stroke();
    };
    wing(-1); wing(1);

    // Horizontal stabiliser.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * u * 0.05, u * 0.30);
      ctx.lineTo(side * u * 0.42, u * 0.40);
      ctx.lineTo(side * u * 0.40, u * 0.46);
      ctx.lineTo(side * u * 0.06, u * 0.40);
      ctx.closePath();
      ctx.fillStyle = '#e2ebf3';
      ctx.fill();
    }

    // Fuselage with sunrise shading.
    const body = ctx.createLinearGradient(-u * 0.16, 0, u * 0.16, 0);
    body.addColorStop(0, '#8fa9bf');
    body.addColorStop(0.32, '#ffffff');
    body.addColorStop(0.62, '#eef4f9');
    body.addColorStop(1, '#7e97ad');
    ctx.beginPath();
    ctx.moveTo(0, -u * 0.34);
    ctx.bezierCurveTo(u * 0.17, -u * 0.26, u * 0.19, u * 0.05, u * 0.11, u * 0.34);
    ctx.quadraticCurveTo(0, u * 0.46, -u * 0.11, u * 0.34);
    ctx.bezierCurveTo(-u * 0.19, u * 0.05, -u * 0.17, -u * 0.26, 0, -u * 0.34);
    ctx.fillStyle = body;
    ctx.fill();

    // Teal spine stripe.
    ctx.beginPath();
    ctx.moveTo(0, -u * 0.33);
    ctx.quadraticCurveTo(u * 0.045, 0, 0, u * 0.40);
    ctx.quadraticCurveTo(-u * 0.045, 0, 0, -u * 0.33);
    ctx.fillStyle = 'rgba(13,116,144,0.85)';
    ctx.fill();

    // Bubble canopy, glossy with a dawn reflection.
    const canopy = ctx.createRadialGradient(-u * 0.05, -u * 0.22, u * 0.02, 0, -u * 0.12, u * 0.2);
    canopy.addColorStop(0, 'rgba(190,235,255,0.98)');
    canopy.addColorStop(0.45, 'rgba(56,130,180,0.95)');
    canopy.addColorStop(1, 'rgba(16,44,78,0.97)');
    ctx.beginPath();
    ctx.ellipse(0, -u * 0.13, u * 0.115, u * 0.19, 0, 0, Math.PI * 2);
    ctx.fillStyle = canopy;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-u * 0.045, -u * 0.21, u * 0.035, u * 0.08, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();

    // Vertical fin with the club sunburst.
    ctx.beginPath();
    ctx.moveTo(-u * 0.035, u * 0.34);
    ctx.lineTo(0, -u * 0.02);
    ctx.lineTo(u * 0.035, u * 0.34);
    ctx.closePath();
    const fin = ctx.createLinearGradient(0, -u * 0.02, 0, u * 0.34);
    fin.addColorStop(0, '#fbbf24');
    fin.addColorStop(1, '#ea580c');
    ctx.fillStyle = fin;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, u * 0.17, u * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#fff7e0';
    ctx.fill();

    // Exhaust glow and navigation lights.
    const boost = state.boost ? 1 : 0;
    const glow = ctx.createRadialGradient(0, u * 0.42, 0, 0, u * 0.42, u * (0.10 + boost * 0.16));
    glow.addColorStop(0, `rgba(255,190,90,${0.55 + boost * 0.4})`);
    glow.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, u * 0.42, u * (0.10 + boost * 0.16), 0, Math.PI * 2); ctx.fill();
    const blink = (state.time % 1.1) < 0.14;
    const light = (x, y, color, r) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
    };
    light(-u * 0.985, u * 0.155, blink ? '#ff5a5a' : 'rgba(255,90,90,0.55)', u * 0.028);
    light(u * 0.985, u * 0.155, blink ? '#4ade80' : 'rgba(74,222,128,0.55)', u * 0.028);
    light(0, u * 0.44, blink ? '#ffffff' : 'rgba(255,255,255,0.6)', u * 0.024);
    ctx.restore();
  }

  // Cockpit: glareshield, pillars and a lit six-gauge panel over the nose.
  drawCockpit(state) {
    const { ctx, w, h } = this;
    const p = state.plane;
    // Engine cowling.
    const cowl = ctx.createLinearGradient(0, h * 0.66, 0, h * 0.86);
    cowl.addColorStop(0, '#f2f6fa');
    cowl.addColorStop(1, '#93a9bd');
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.86);
    ctx.quadraticCurveTo(w * 0.42, h * 0.68, w * 0.5, h * 0.665);
    ctx.quadraticCurveTo(w * 0.58, h * 0.68, w * 0.64, h * 0.86);
    ctx.closePath();
    ctx.fillStyle = cowl;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * 0.485, h * 0.86);
    ctx.lineTo(w * 0.5, h * 0.67);
    ctx.lineTo(w * 0.515, h * 0.86);
    ctx.closePath();
    ctx.fillStyle = 'rgba(13,116,144,0.9)';
    ctx.fill();

    // Panel.
    const panelY = h * 0.80;
    const panel = ctx.createLinearGradient(0, panelY, 0, h);
    panel.addColorStop(0, '#26344c');
    panel.addColorStop(1, '#111a2c');
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, panelY + h * 0.045);
    ctx.quadraticCurveTo(w * 0.5, panelY - h * 0.035, w, panelY + h * 0.045);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = panel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(125,211,252,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Windscreen pillars.
    ctx.fillStyle = '#1b2942';
    for (const side of [0, 1]) {
      ctx.beginPath();
      const x0 = side ? w : 0, x1 = side ? w * 0.90 : w * 0.10;
      ctx.moveTo(x0, h * 0.86);
      ctx.lineTo(x1, h * 0.30);
      ctx.lineTo(x1 + (side ? w * 0.035 : -w * 0.035), h * 0.30);
      ctx.lineTo(x0 + (side ? -w * 0.02 : w * 0.02), h * 0.86);
      ctx.closePath();
      ctx.fill();
    }

    const gauge = (cx, cy, r, label, drawFace) => {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1322'; ctx.fill();
      ctx.strokeStyle = 'rgba(251,191,36,0.75)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, Math.PI * 2); ctx.clip();
      drawFace(cx, cy, r - 3);
      ctx.restore();
      ctx.fillStyle = '#fcd34d';
      ctx.font = `600 ${Math.max(9, r * 0.24)}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + r * 0.72);
    };
    const needle = (cx, cy, r, angle, color = '#fbbf24') => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.sin(angle) * r * 0.82, cy - Math.cos(angle) * r * 0.82);
      ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e5eef8'; ctx.fill();
    };
    const ticks = (cx, cy, r, count, from, to) => {
      ctx.strokeStyle = 'rgba(220,235,250,0.8)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i <= count; i++) {
        const a = from + (to - from) * i / count;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * r * 0.8, cy - Math.cos(a) * r * 0.8);
        ctx.lineTo(cx + Math.sin(a) * r * 0.94, cy - Math.cos(a) * r * 0.94);
        ctx.stroke();
      }
    };

    const gy = h * 0.905, gr = Math.min(w, h) * 0.052;
    const speedKt = p.speed * 1.94;
    gauge(w * 0.335, gy, gr, 'AIRSPEED', (cx, cy, r) => {
      ticks(cx, cy, r, 10, -2.35, 2.35);
      needle(cx, cy, r, -2.35 + clamp(speedKt / 260, 0, 1) * 4.7);
    });
    gauge(w * 0.435, gy, gr, 'ATTITUDE', (cx, cy, r) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-p.roll);
      ctx.translate(0, clamp(p.pitch, -0.6, 0.6) * r * 0.9);
      ctx.fillStyle = '#3d7ab8'; ctx.fillRect(-r, -r * 1.4, r * 2, r * 1.4);
      ctx.fillStyle = '#8a6a44'; ctx.fillRect(-r, 0, r * 2, r * 1.4);
      ctx.fillStyle = '#fff'; ctx.fillRect(-r, -1, r * 2, 2);
      ctx.restore();
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.16, cy);
      ctx.lineTo(cx, cy + r * 0.14); ctx.lineTo(cx + r * 0.16, cy);
      ctx.lineTo(cx + r * 0.55, cy); ctx.stroke();
    });
    gauge(w * 0.535, gy, gr, 'ALTITUDE', (cx, cy, r) => {
      ticks(cx, cy, r, 10, 0, Math.PI * 2);
      needle(cx, cy, r, (p.pos[1] * 3.28 / 1000) * Math.PI * 2);
      needle(cx, cy, r * 0.62, (p.pos[1] * 3.28 / 10000) * Math.PI * 2, '#7dd3fc');
    });
    gauge(w * 0.635, gy, gr, 'HEADING', (cx, cy, r) => {
      ticks(cx, cy, r, 12, 0, Math.PI * 2);
      needle(cx, cy, r, p.heading, '#7dd3fc');
      ctx.fillStyle = '#fcd34d';
      ctx.font = `700 ${r * 0.34}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('N', cx, cy - r * 0.52);
    });
    gauge(w * 0.235, gy, gr * 0.82, 'THROTTLE', (cx, cy, r) => {
      ticks(cx, cy, r, 5, -2.35, 2.35);
      needle(cx, cy, r, -2.35 + p.throttle * 4.7, '#4ade80');
    });
    gauge(w * 0.735, gy, gr * 0.82, 'CLIMB', (cx, cy, r) => {
      ticks(cx, cy, r, 6, -2.35, 2.35);
      needle(cx, cy, r, clamp(state.verticalSpeed / 18, -1, 1) * 2.35, '#f472b6');
    });
  }

  drawVignette(state) {
    const { ctx, w, h } = this;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
    g.addColorStop(0, 'rgba(10,16,30,0)');
    g.addColorStop(1, 'rgba(10,16,30,0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (state.boost) {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + state.time * 0.7;
        const r0 = Math.min(w, h) * (0.34 + 0.1 * ((i * 37) % 10) / 10);
        ctx.beginPath();
        ctx.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0);
        ctx.lineTo(w / 2 + Math.cos(a) * (r0 + 46), h / 2 + Math.sin(a) * (r0 + 46));
        ctx.stroke();
      }
    }
  }
}
