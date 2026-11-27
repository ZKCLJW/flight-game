// Ringway Air drawing: every visual in the game is drawn here from code - the sky, the patchwork
// valley with its river and road, the rings, the runway, the aircraft in chase view, the ground
// shadow, and the lit cockpit instruments along the bottom of the screen. The world is projected
// with one simple rule (see project) so terrain, rings and runway all agree about where things are.
'use strict';

const FlightDraw = (() => {
  const W = 960;
  const H = 540;
  const FOCAL = 340; // projection scale: screen px per world metre at 1 m distance

  // World-to-screen projection. World axes: x = metres right of the valley centreline,
  // z = metres ahead of the camera, alt = metres above the ground. The camera sits at the
  // aircraft, a little above and behind it, looking along the heading.
  function project(cam, x, alt, z) {
    const dz = Math.max(z, 6);
    const s = FOCAL / dz;
    return {
      x: W / 2 + (x - cam.x) * s,
      y: cam.horizon + (cam.alt - alt) * s,
      s,
    };
  }

  function drawSky(ctx, cam, t) {
    const g = ctx.createLinearGradient(0, 0, 0, cam.horizon + 60);
    g.addColorStop(0, '#3f74b8');
    g.addColorStop(0.55, '#79a6d2');
    g.addColorStop(1, '#cfe3f2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, cam.horizon + 60);
    // Sun, high left, with a soft halo.
    const sx = 150;
    const sy = 74;
    const halo = ctx.createRadialGradient(sx, sy, 6, sx, sy, 90);
    halo.addColorStop(0, 'rgba(255,244,200,0.85)');
    halo.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 95, sy - 95, 190, 190);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(sx, sy, 21, 0, Math.PI * 2);
    ctx.fill();
    // Far hills: two slow parallax silhouettes riding on the horizon.
    ctx.fillStyle = '#7d97b5';
    ctx.beginPath();
    ctx.moveTo(0, cam.horizon);
    for (let x = 0; x <= W; x += 32) {
      const y = cam.horizon - 26 - Math.sin((x + cam.x * 0.35) * 0.011) * 15 - Math.sin((x + cam.x * 0.35) * 0.0037) * 10;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, cam.horizon);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#93aec6';
    ctx.beginPath();
    ctx.moveTo(0, cam.horizon);
    for (let x = 0; x <= W; x += 32) {
      const y = cam.horizon - 10 - Math.sin((x + cam.x * 0.5 + 300) * 0.017) * 8;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, cam.horizon);
    ctx.closePath();
    ctx.fill();
    // Clouds: flat-bottomed puffs drifting with the flight.
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    for (const c of cam.clouds) {
      const p = project(cam, c.x, c.alt, c.z);
      if (p.s < 0.02 || p.x < -220 || p.x > W + 220) continue;
      const r = Math.min(85, 30 * p.s);
      if (r < 3) continue;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * 1.7, r * 0.52, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x - r * 0.8, p.y + r * 0.12, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x + r * 0.85, p.y + r * 0.1, r * 1.05, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const FIELD_TONES = ['#79a84e', '#8fbc5a', '#a9c46a', '#c2b280', '#6f9e46', '#97b95e', '#b5a05e', '#86b364'];

  // The valley floor: a grid of fields 90 m wide and 120 m long, coloured by a hash of their
  // world cell so the pattern is stable as it scrolls. A river winds down one sine path and a
  // road down another; cells they cross take the water or tarmac colour.
  function drawGround(ctx, cam, dist) {
    ctx.fillStyle = '#79a84e';
    ctx.fillRect(0, cam.horizon, W, H - cam.horizon);
    const cellW = 90;
    const cellL = 120;
    const zNear = 8;
    const zFar = 1500;
    const firstRow = Math.floor((dist + zNear) / cellL);
    const lastRow = Math.floor((dist + zFar) / cellL);
    for (let row = lastRow; row >= firstRow; row--) {
      const z0 = row * cellL - dist;
      const z1 = z0 + cellL;
      if (z1 < zNear) continue;
      const za = Math.max(z0, zNear);
      const midZ = row * cellL + cellL / 2;
      const riverX = Math.sin(midZ * 0.0016) * 190 - 120;
      const roadX = Math.sin(midZ * 0.0011 + 2.1) * 150 + 170;
      for (let col = -7; col <= 7; col++) {
        const x0 = col * cellW;
        const x1 = x0 + cellW;
        const cx = x0 + cellW / 2;
        const a = project(cam, x0, 0, za);
        const b = project(cam, x1, 0, za);
        const c = project(cam, x1, 0, z1);
        const d = project(cam, x0, 0, z1);
        if (b.x < -40 && c.x < -40) continue;
        if (a.x > W + 40 && d.x > W + 40) continue;
        let tone;
        if (Math.abs(cx - riverX) < 46) tone = '#5d94c4';
        else if (Math.abs(cx - roadX) < 26) tone = '#8d8578';
        else tone = FIELD_TONES[Math.abs((row * 31 + col * 17) % 8 + 8) % 8];
        ctx.fillStyle = tone;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Hedgerow lines between near fields, for speed sensation.
    ctx.strokeStyle = 'rgba(52,84,38,0.35)';
    ctx.lineWidth = 1.5;
    for (let row = firstRow; row <= firstRow + 9; row++) {
      const z = row * cellL - dist;
      if (z < zNear) continue;
      const l = project(cam, -630, 0, z);
      const r = project(cam, 630, 0, z);
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
    }
  }

  // Trees and farmhouses sprinkled by a per-cell hash, drawn far to near by the caller order.
  function drawScenery(ctx, cam, dist, items) {
    for (const it of items) {
      const z = it.z - dist;
      if (z < 10 || z > 1400) continue;
      const p = project(cam, it.x, 0, z);
      if (p.x < -60 || p.x > W + 60) continue;
      const h = it.h * p.s;
      if (h < 2) continue;
      if (it.kind === 'tree') {
        ctx.fillStyle = '#5d4630';
        ctx.fillRect(p.x - h * 0.05, p.y - h * 0.3, h * 0.1, h * 0.3);
        ctx.fillStyle = it.tone;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - h * 1.25);
        ctx.lineTo(p.x - h * 0.42, p.y - h * 0.25);
        ctx.lineTo(p.x + h * 0.42, p.y - h * 0.25);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#e8e0cc';
        ctx.fillRect(p.x - h * 0.5, p.y - h * 0.55, h, h * 0.55);
        ctx.fillStyle = '#a34a38';
        ctx.beginPath();
        ctx.moveTo(p.x - h * 0.6, p.y - h * 0.55);
        ctx.lineTo(p.x, p.y - h * 0.95);
        ctx.lineTo(p.x + h * 0.6, p.y - h * 0.55);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // One target ring: two ellipses (far and near lip) joined by a glow, shrinking with distance.
  function drawRing(ctx, cam, ring, isNext, t) {
    const z = ring.z - cam.dist;
    if (z < 8 || z > 1600) return;
    const p = project(cam, ring.x, ring.alt, z);
    const rx = ring.r * p.s;
    const ry = rx * 0.92;
    if (p.x < -rx * 2 || p.x > W + rx * 2 || p.y < -ry * 2 || p.y > H + ry * 2) return;
    const pulse = isNext ? 1 + Math.sin(t * 5) * 0.05 : 1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(pulse, pulse);
    ctx.lineWidth = Math.max(2, 9 * p.s);
    ctx.strokeStyle = ring.done ? 'rgba(120,200,120,0.35)' : isNext ? '#ffb52e' : 'rgba(255,181,46,0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, 3.4 * p.s);
    ctx.strokeStyle = ring.done ? 'rgba(200,255,200,0.4)' : '#ffe9b0';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (isNext && z > 130) {
      ctx.fillStyle = 'rgba(10,22,36,0.65)';
      const label = Math.round(z) + ' m';
      ctx.font = 'bold 15px Georgia, serif';
      const w = ctx.measureText(label).width + 16;
      ctx.fillRect(p.x - w / 2, p.y - ry - 34, w, 22);
      ctx.fillStyle = '#ffd977';
      ctx.textAlign = 'center';
      ctx.fillText(label, p.x, p.y - ry - 18);
    }
  }

  // The destination runway, drawn once the final approach begins: a long strip on the centreline
  // with a dashed centreline and threshold bars, approach lights, live PAPI glide-slope lights
  // and a windsock, all through the same projection.
  function drawRunway(ctx, cam, runwayZ) {
    const z0 = runwayZ - cam.dist;
    const z1 = z0 + 1150;
    if (z1 < 10) return;
    const za = Math.max(z0, 10);
    const corners = [
      project(cam, -23, 0, za),
      project(cam, 23, 0, za),
      project(cam, 23, 0, z1),
      project(cam, -23, 0, z1),
    ];
    ctx.fillStyle = '#4c4f52';
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 10; i++) {
      const dz0 = za + (z1 - za) * (i / 10) + 8;
      const dz1 = dz0 + (z1 - za) * 0.045;
      const a = project(cam, 0, 0, dz0);
      const b = project(cam, 0, 0, dz1);
      ctx.lineWidth = Math.max(1, 2.6 * a.s);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Threshold bars.
    const t0 = project(cam, -19, 0, za + 4);
    const t1 = project(cam, 19, 0, za + 4);
    ctx.lineWidth = Math.max(2, 7 * t0.s);
    ctx.beginPath();
    ctx.moveTo(t0.x, t0.y);
    ctx.lineTo(t1.x, t1.y);
    ctx.stroke();
    // Approach lights: two rows of amber dots guiding the eye in.
    ctx.fillStyle = '#ffcf5e';
    for (let i = 0; i < 6; i++) {
      const dz = za - 30 - i * 42;
      if (dz < 10) continue;
      const l = project(cam, -30, 0, dz);
      const r = project(cam, 30, 0, dz);
      ctx.beginPath();
      ctx.arc(l.x, l.y, Math.max(1.4, 3.4 * l.s), 0, Math.PI * 2);
      ctx.arc(r.x, r.y, Math.max(1.4, 3.4 * r.s), 0, Math.PI * 2);
      ctx.fill();
    }
    // PAPI glide-slope lights: four units in a row left of the threshold. How many burn white
    // follows the aircraft's height against a 3-degree path to the threshold - two white and
    // two red is on glide, more white is high, more red is low (and low is the dangerous one).
    if (z0 < 1500) {
      const ideal = Math.max(0, z0) * 0.0524; // tan(3 degrees), in metres of altitude
      const dev = cam.alt - ideal;
      const whites = dev > 6 ? 4 : dev > 2 ? 3 : dev > -2 ? 2 : dev > -6 ? 1 : 0;
      for (let i = 0; i < 4; i++) {
        const p = project(cam, -33 - i * 7.5, 1.2, za + 12);
        const r = Math.max(2.2, 5 * p.s);
        ctx.fillStyle = i < whites ? 'rgba(255,255,255,0.28)' : 'rgba(255,59,48,0.28)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = i < whites ? '#ffffff' : '#ff3b30';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // A windsock by the threshold, flying in the day's crosswind (its tilt follows cam.windKt,
    // which the flight model keeps current): the pilot's last visual check before touchdown.
    if (z0 < 1200) {
      const base = project(cam, 34, 0, za + 26);
      const top = project(cam, 34, 7, za + 26);
      const h = Math.max(3, base.y - top.y);
      ctx.strokeStyle = '#e8e8ec';
      ctx.lineWidth = Math.max(1, 1.6 * base.s);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      const w = cam.windKt || 0;
      const dir = w >= 0 ? 1 : -1;
      const len = h * (0.7 + Math.min(0.5, Math.abs(w) * 0.035));
      const droop = Math.max(0, 10 - Math.abs(w)) * 0.09 * h * 0.14;
      ctx.fillStyle = '#ff8c2e';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + dir * len, top.y + droop);
      ctx.lineTo(top.x, top.y + h * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(top.x + dir * len * 0.45, top.y + droop * 0.45);
      ctx.lineTo(top.x + dir * len * 0.68, top.y + droop * 0.68);
      ctx.lineTo(top.x + dir * len * 0.68, top.y + droop * 0.68 + h * 0.13);
      ctx.lineTo(top.x + dir * len * 0.45, top.y + droop * 0.45 + h * 0.2);
      ctx.closePath();
      ctx.fill();
    }
  }

  // The aircraft, chase view: fuselage from behind, wing with ailerons deflected by the bank,
  // tail, canopy glint and a spinning prop arc. Drawn banked around its own centre.
  function drawPlane(ctx, plane, t) {
    const { x, y, bank, pitchPx } = plane;
    ctx.save();
    ctx.translate(x, y + pitchPx);
    ctx.rotate(bank * 0.55);
    ctx.scale(1, 1 - Math.abs(bank) * 0.13);
    // Wing.
    ctx.fillStyle = '#c8402e';
    ctx.beginPath();
    ctx.moveTo(-118, 6);
    ctx.lineTo(-16, -6);
    ctx.lineTo(16, -6);
    ctx.lineTo(118, 6);
    ctx.lineTo(112, 16);
    ctx.lineTo(-112, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a02c1f';
    ctx.fillRect(-118, 12, 236, 4);
    // Fuselage (rear view: a tapered body with the cabin on top).
    const body = ctx.createLinearGradient(-20, 0, 20, 0);
    body.addColorStop(0, '#8f8f96');
    body.addColorStop(0.5, '#e8e8ec');
    body.addColorStop(1, '#83838a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tail fin and stabiliser.
    ctx.fillStyle = '#c8402e';
    ctx.beginPath();
    ctx.moveTo(-3, -18);
    ctx.lineTo(0, -46);
    ctx.lineTo(3, -18);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-27, -22, 54, 6);
    // Canopy.
    const glass = ctx.createLinearGradient(0, -24, 0, -2);
    glass.addColorStop(0, '#bfe2f5');
    glass.addColorStop(1, '#4d7ba6');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -11, 12.5, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-4, -16, 4.5, 6, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Nose and prop arc below the body (the engine faces the camera's pilot, prop ahead of him:
    // from behind, the disc reads as a shimmering circle at the fuselage front, drawn small).
    ctx.fillStyle = '#5a5a60';
    ctx.beginPath();
    ctx.ellipse(0, 9, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,230,230,0.4)';
    ctx.lineWidth = 2;
    const pr = 15 + Math.sin(t * 61) * 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 9, pr, pr * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // The plane's shadow on the ground: the lower and bigger it is, the closer the ground.
  function drawShadow(ctx, cam, altM) {
    const p = project(cam, 0, 0, 46);
    const w = Math.max(16, 130 - altM * 0.55);
    ctx.fillStyle = `rgba(20,40,18,${Math.max(0.08, 0.4 - altM * 0.0016)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // A round cockpit dial with a needle: altimeter, airspeed, or a fuel arc gauge.
  function drawDial(ctx, cx, cy, r, frac, label, valueText, redFrom) {
    ctx.fillStyle = '#10151c';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3d4a58';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#8fa5b8';
    ctx.lineWidth = 1.4;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
      ctx.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
      ctx.stroke();
    }
    if (redFrom !== null) {
      ctx.strokeStyle = '#d84a3a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 7.5, Math.PI * 0.75 + redFrom * Math.PI * 1.5, Math.PI * 0.75 + Math.PI * 1.5);
      ctx.stroke();
    }
    const na = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd977';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12));
    ctx.stroke();
    ctx.fillStyle = '#ffd977';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9fb4c6';
    ctx.font = '9px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r - 9);
    ctx.fillStyle = '#e8f1f8';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillText(valueText, cx, cy + 13);
  }

  // The artificial horizon: sky and ground split by a line that banks and pitches with the plane.
  function drawHorizonGauge(ctx, cx, cy, r, bank, pitchDeg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#10151c';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.translate(cx, cy);
    ctx.rotate(-bank * 0.55);
    const py = Math.max(-r, Math.min(r, pitchDeg * 1.1));
    ctx.fillStyle = '#5d94c4';
    ctx.fillRect(-r, -r, r * 2, r + py);
    ctx.fillStyle = '#7a5c33';
    ctx.fillRect(-r, py, r * 2, r - py);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r, py);
    ctx.lineTo(r, py);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#ffb52e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx + 16, cy);
    ctx.stroke();
    ctx.strokeStyle = '#3d4a58';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#9fb4c6';
    ctx.font = '9px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('HORIZON', cx, cy + r + 11);
  }

  // The cockpit strip: a dark panel across the bottom carrying the lit instruments.
  function drawCockpit(ctx, s) {
    const y = H - 108;
    const g = ctx.createLinearGradient(0, y, 0, H);
    g.addColorStop(0, '#232c36');
    g.addColorStop(0.12, '#171e27');
    g.addColorStop(1, '#0d1219');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, 108);
    ctx.fillStyle = '#39434f';
    ctx.fillRect(0, y, W, 3);
    drawHorizonGauge(ctx, 84, y + 52, 34, s.bank, s.pitchDeg);
    drawDial(ctx, 196, y + 52, 34, s.altFt / 1200, 'ALT ft', String(Math.round(s.altFt)), null);
    drawDial(ctx, 764, y + 52, 34, (s.speedKts - 35) / 140, 'SPEED kt', String(Math.round(s.speedKts)), 0.86);
    drawDial(ctx, 876, y + 52, 34, s.fuel, 'FUEL', Math.round(s.fuel * 100) + '%', null);
    // Compass tape in the middle of the panel.
    ctx.fillStyle = '#10151c';
    roundRect(ctx, 300, y + 16, 360, 34, 6);
    ctx.fill();
    ctx.strokeStyle = '#3d4a58';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.rect(304, y + 18, 352, 30);
    ctx.clip();
    ctx.fillStyle = '#cfe0ee';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'center';
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let i = -8; i < 16; i++) {
      const deg = i * 15;
      const off = ((deg - s.headingDeg + 540) % 360) - 180;
      if (Math.abs(off) > 52) continue;
      const tx = 480 + off * 3.4;
      const nd = ((deg % 360) + 360) % 360;
      const isDir = nd % 45 === 0;
      ctx.fillStyle = isDir ? '#ffd977' : '#7e93a8';
      ctx.fillText(isDir ? dirs[nd / 45] : nd % 30 === 0 ? String(nd / 10) : '·', tx, y + 38);
    }
    ctx.restore();
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath();
    ctx.moveTo(480, y + 12);
    ctx.lineTo(474, y + 20);
    ctx.lineTo(486, y + 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#9fb4c6';
    ctx.font = '11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('HEADING ' + String(Math.round((s.headingDeg % 360 + 360) % 360)).padStart(3, '0') + '°', 480, y + 66);
    // Throttle quadrant.
    ctx.fillStyle = '#10151c';
    roundRect(ctx, 300, y + 76, 170, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#3f9e4d';
    roundRect(ctx, 304, y + 80, 162 * s.throttle, 12, 4);
    ctx.fill();
    ctx.fillStyle = '#9fb4c6';
    ctx.font = '10px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('THROTTLE', 300, y + 72 + 0); // label above the bar
    ctx.fillText('', 0, 0);
    // Vertical speed readout right of the throttle.
    ctx.fillStyle = '#e8f1f8';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('VS ' + (s.vsFpm >= 0 ? '+' : '') + Math.round(s.vsFpm) + ' fpm', 492, y + 92);
    if (s.stall) {
      ctx.fillStyle = '#ff5347';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ STALL', 592, y + 92);
    }
  }

  return { W, H, project, drawSky, drawGround, drawScenery, drawRing, drawRunway, drawPlane, drawShadow, drawCockpit, roundRect };
})();
