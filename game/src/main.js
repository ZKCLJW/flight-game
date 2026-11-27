// Ringway Air - The Valley Run: a chase-view flight game. Thread ten glowing rings strung down a
// patchwork valley, mind your fuel, your speed and the veering crosswind, then put the aircraft
// on the runway at the end of the valley - low, slow and centred, riding the PAPI lights down a
// 3-degree glide. Too fast, too high or off the side and the landing is a crash or a go-around.
// The rings shrink and wander further as the valley goes on, clean flying pays a precision bonus,
// and the touchdown is graded. All state lives here; drawing lives in draw.js, sound in audio.js.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const DW = FlightDraw.W;
const DH = FlightDraw.H;

const COURSE = {
  rings: 10,
  firstRingZ: 520,
  ringGap: 435,
  runwayZ: 5050,
  runwayLen: 1150,
  groundM: 0,
};

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || '1') >>> 0;

// Small seeded RNG so a run's rings, trees and clouds are the same for a given seed.
function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const keys = new Set();
let mouseSteer = null; // {x: -1..1, y: -1..1} while the mouse button is held

const S = {
  mode: 'title', // title | flying | over
  t: 0,
  // aircraft
  x: 0, // metres right of the centreline
  altM: 120, // metres above the ground
  speedKts: 88,
  throttle: 0.62,
  bank: 0, // -1..1
  pitchDeg: 0,
  headingDeg: 0,
  vsFpm: 0,
  fuel: 1,
  dist: 0, // metres flown
  // run
  rings: [],
  nextRing: 0,
  hit: 0,
  clipped: 0,
  missed: 0,
  streak: 0,
  bestStreak: 0,
  score: 0,
  popups: [],
  banner: '',
  bannerT: 0,
  finalCalled: false,
  endKind: null, // landed | crashed | overshot
  endTitle: '',
  endDetail: '',
  time: 0,
  stallWarnT: 0,
  // wind and feedback
  windBase: 0, // kt, signed: positive pushes the aircraft to the right
  windPhase: 0,
  windKt: 0, // the wind acting right now, gusts included
  shake: 0, // seconds of camera buffet left
  // score breakdown, shown on the end screen
  ringScore: 0,
  landGrade: '',
  landBonus: 0,
  fuelBonus: 0,
  scenery: [],
  clouds: [],
  camAlt: 129,
  horizon: 226,
  muted: false,
};

function buildWorld(seed) {
  const rng = makeRng(seed * 7919 + 13);
  S.rings = [];
  for (let i = 0; i < COURSE.rings; i++) {
    S.rings.push({
      z: COURSE.firstRingZ + i * COURSE.ringGap,
      // The course tightens as it goes: later rings sit further off the centreline and shrink
      // from 18 m to 13 m across, so the last three are a genuinely harder thread than the first.
      x: Math.round((rng() * 2 - 1) * (118 + i * 5)),
      alt: Math.round(55 + rng() * 190),
      r: Math.round(18 - i * 0.55),
      done: false,
      result: null,
    });
  }
  // The day's wind, seeded with the course: a crosswind that veers along the valley, with gusts
  // laid over it in step(). Never a flat-calm day - there is always something to correct for.
  S.windBase = Math.round((rng() * 2 - 1) * 9);
  if (Math.abs(S.windBase) < 3) S.windBase = S.windBase < 0 ? -5 : 5;
  S.windPhase = rng() * Math.PI * 2;
  S.windKt = S.windBase;
  S.scenery = [];
  for (let z = 140; z < COURSE.runwayZ + COURSE.runwayLen + 500; z += 60) {
    const roll = rng();
    if (roll < 0.34) {
      S.scenery.push({ z: z + rng() * 40, x: (rng() * 2 - 1) * 560, kind: 'tree', h: 9 + rng() * 8, tone: rng() < 0.5 ? '#3f7031' : '#548c3c' });
      if (rng() < 0.5) S.scenery.push({ z: z + rng() * 40, x: (rng() * 2 - 1) * 560, kind: 'tree', h: 8 + rng() * 7, tone: '#477a34' });
    } else if (roll < 0.42) {
      S.scenery.push({ z: z + rng() * 30, x: (rng() < 0.5 ? -1 : 1) * (210 + rng() * 260), kind: 'house', h: 11 + rng() * 5, tone: '#fff' });
    }
  }
  S.clouds = [];
  for (let i = 0; i < 15; i++) {
    S.clouds.push({ x: (rng() * 2 - 1) * 620, alt: 150 + rng() * 300, z: rng() * 1500 });
  }
}

function reset() {
  buildWorld(SEED + Math.floor(S.t));
  S.x = 0;
  S.altM = 120;
  S.speedKts = 88;
  S.throttle = 0.62;
  S.bank = 0;
  S.pitchDeg = 0;
  S.headingDeg = 0;
  S.vsFpm = 0;
  S.fuel = 1;
  S.dist = 0;
  S.nextRing = 0;
  S.hit = 0;
  S.clipped = 0;
  S.missed = 0;
  S.streak = 0;
  S.bestStreak = 0;
  S.score = 0;
  S.popups = [];
  S.banner = '';
  S.bannerT = 0;
  S.finalCalled = false;
  S.endKind = null;
  S.time = 0;
  S.shake = 0;
  S.ringScore = 0;
  S.landGrade = '';
  S.landBonus = 0;
  S.fuelBonus = 0;
  S.camAlt = S.altM + 9;
}

function popup(text, color) {
  S.popups.push({ text, color, t: 0, y: 150 });
}

// The wind as the pilot reads it: an arrow for the way it is pushing, then its strength.
function windText() {
  const w = S.windKt;
  if (Math.abs(w) < 1.5) return 'calm';
  return (w > 0 ? '→ ' : '← ') + Math.abs(Math.round(w)) + ' kt';
}

function endFlight(kind, title, detail) {
  S.mode = 'over';
  S.endKind = kind;
  S.endTitle = title;
  S.endDetail = detail;
  if (kind === 'landed') { FlightAudio.touchdown(); FlightAudio.fanfare(); }
  if (kind === 'crashed') FlightAudio.crash();
  FlightAudio.setEngine(0, 0, false);
  announce(title + '. ' + detail + ' Final score ' + S.score + '.');
}

function step(dt) {
  S.t += dt;
  for (const p of S.popups) { p.t += dt; p.y -= 22 * dt; }
  S.popups = S.popups.filter((p) => p.t < 1.15);
  if (S.bannerT > 0) S.bannerT -= dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt);
  if (S.mode !== 'flying') return;
  S.time += dt;

  // --- controls: bank and pitch targets from keys or held-mouse steering ---
  let bankIn = 0;
  let pitchIn = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) bankIn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) bankIn += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitchIn += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitchIn -= 1;
  if (mouseSteer) { bankIn = mouseSteer.x; pitchIn = mouseSteer.y; }
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyR')) S.throttle = Math.min(1, S.throttle + 0.5 * dt);
  if (keys.has('ControlLeft') || keys.has('KeyF')) S.throttle = Math.max(0, S.throttle - 0.5 * dt);
  const bankTarget = bankIn * 0.95;
  S.bank += (bankTarget - S.bank) * Math.min(1, dt * 5.5);
  const pitchTarget = pitchIn * 17;
  S.pitchDeg += (pitchTarget - S.pitchDeg) * Math.min(1, dt * 4.2);

  // --- flight model ---
  const outOfFuel = S.fuel <= 0;
  const effThrottle = outOfFuel ? 0 : S.throttle;
  if (!outOfFuel) S.fuel = Math.max(0, S.fuel - dt * (0.0016 + effThrottle * 0.0042));
  const targetSpeed = 46 + effThrottle * 112 - Math.max(0, S.pitchDeg) * 0.85 + Math.min(0, S.pitchDeg) * 0.5;
  S.speedKts += (targetSpeed - S.speedKts) * Math.min(1, dt * 0.5);
  const stalling = S.speedKts < 54 && S.altM > 4;
  if (stalling) {
    S.shake = Math.max(S.shake, 0.12); // buffet: the airframe shudders as the wing lets go
    S.stallWarnT += dt;
    if (S.stallWarnT > 0.28) { S.stallWarnT = 0; FlightAudio.stall(); }
    S.pitchDeg = Math.max(S.pitchDeg - 26 * dt, -16);
  }
  S.vsFpm = (S.pitchDeg / 17) * 1250 * (0.45 + S.speedKts / 130) - (stalling ? 620 : 0);
  S.altM += (S.vsFpm / 60) * dt * 0.5144 * 3.28 / 3.28; // fpm to metres per second, kept simple
  S.altM = Math.min(S.altM, 420);
  S.headingDeg += S.bank * 24 * dt * (86 / Math.max(55, S.speedKts));
  // Wind: the seeded crosswind veers with distance and breathes with gusts. It shoves the
  // aircraft sideways - the pilot holds it off with bank - and its headwind part steals a
  // little ground speed, so a strong day is slower over the ground as well as harder to fly.
  const veer = 0.62 + 0.38 * Math.sin(S.dist * 0.0011 + S.windPhase);
  const gust = 3.2 * Math.sin(S.time * 0.9 + S.windPhase * 2) + 1.8 * Math.sin(S.time * 2.27 + 1.3);
  S.windKt = S.windBase * veer + gust;
  if (Math.abs(S.windKt) > 11) S.shake = Math.max(S.shake, 0.06); // gust buffet
  const headKt = Math.max(-4, Math.min(7, S.windBase * 0.45));
  const speedMs = S.speedKts * 0.5144 * 1.55 * (1 - headKt * 0.006); // game pace: flown a little faster than life
  S.dist += speedMs * dt;
  S.x += (Math.sin(S.headingDeg * Math.PI / 180) * speedMs * 0.72 + S.bank * 26 + S.windKt * 0.5144 * 0.85) * dt;
  S.x = Math.max(-640, Math.min(640, S.x));
  S.camAlt += ((S.altM + 9) - S.camAlt) * Math.min(1, dt * 6);
  S.horizon = 226 - S.pitchDeg * 1.15 + Math.max(0, (60 - S.altM)) * 0.35;

  // Clouds recycle ahead.
  for (const c of S.clouds) {
    if (c.z - S.dist < -80) { c.z += 1650; c.x = (Math.random() * 2 - 1) * 620; }
  }

  FlightAudio.setEngine(effThrottle, S.speedKts, true);

  // --- rings ---
  const ring = S.rings[S.nextRing];
  if (ring && S.dist >= ring.z) {
    const dx = S.x - ring.x;
    const dAlt = S.altM - ring.alt;
    const off = Math.hypot(dx, dAlt);
    ring.done = true;
    if (off <= ring.r * 0.68) {
      ring.result = 'clean';
      S.hit++;
      S.streak++;
      S.bestStreak = Math.max(S.bestStreak, S.streak);
      // Precision pays: the closer to the ring's centre, the bigger the bonus on top of the
      // streak value, and every third clean ring in a row pays a streak bonus on top of that.
      const precision = Math.round((1 - off / (ring.r * 0.68)) * 60);
      let pts = 150 + (S.streak - 1) * 25 + precision;
      let note = 'RING +' + pts + (precision >= 40 ? '  DEAD CENTRE' : '');
      if (S.streak % 3 === 0) { pts += 100; note += '  ×' + S.streak + ' STREAK +100'; }
      else if (S.streak > 1) note += '  ×' + S.streak + ' streak';
      S.score += pts;
      S.ringScore += pts;
      popup(note, '#7be382');
      FlightAudio.ring();
    } else if (off <= ring.r) {
      ring.result = 'clip';
      S.clipped++;
      S.streak = 0;
      S.score += 50;
      S.ringScore += 50;
      S.shake = 0.3; // a wingtip through the ring's edge rattles the airframe
      popup('CLIPPED +50', '#ffd977');
      FlightAudio.clip();
    } else {
      ring.result = 'miss';
      S.missed++;
      S.streak = 0;
      popup('MISSED', '#ff8d84');
      FlightAudio.miss();
    }
    S.nextRing++;
    announce('Ring ' + S.nextRing + ' of ' + COURSE.rings + ': ' + ring.result + '. Score ' + S.score + '.');
  }

  // --- final approach and the runway ---
  if (!S.finalCalled && S.dist > COURSE.runwayZ - 780) {
    S.finalCalled = true;
    S.banner = 'FINAL — runway ahead · wind ' + windText() + ' · under 90 ft, under 80 kt, on the centreline';
    S.bannerT = 4.2;
  }
  const overRunway = S.dist > COURSE.runwayZ && S.dist < COURSE.runwayZ + COURSE.runwayLen;
  if (S.altM <= 1.2) {
    if (overRunway && Math.abs(S.x) <= 23) {
      if (S.speedKts <= 80 && S.vsFpm >= -640) {
        const soft = Math.max(0, 1 - Math.abs(S.vsFpm) / 640);
        S.landBonus = Math.round(220 + soft * 280 - Math.abs(S.x) * 3);
        S.fuelBonus = Math.round(S.fuel * 120);
        S.score += S.landBonus + S.fuelBonus;
        // The touchdown is graded like a checkride: sink rate and centreline together.
        const vsAbs = Math.abs(S.vsFpm);
        S.landGrade = vsAbs <= 180 && Math.abs(S.x) <= 8 ? 'GREASED IT'
          : vsAbs <= 320 && Math.abs(S.x) <= 14 ? 'SMOOTH'
          : vsAbs <= 500 ? 'FIRM' : 'HARD — GEAR BENT';
        S.shake = 0.25; // the arrival thump
        endFlight('landed', 'TOUCHDOWN!', 'On the runway at ' + Math.round(S.speedKts) + ' kt, ' + Math.round(vsAbs) + ' fpm down. Landing bonus +' + (S.landBonus + S.fuelBonus) + '.');
      } else {
        endFlight('crashed', 'HARD ARRIVAL', S.speedKts > 80 ? 'You reached the runway at ' + Math.round(S.speedKts) + ' kt - far too fast to stay on it.' : 'You came down at ' + Math.round(Math.abs(S.vsFpm)) + ' fpm. The gear did not survive it.');
      }
    } else if (S.dist > COURSE.runwayZ + COURSE.runwayLen) {
      endFlight('overshot', 'OVERSHOT', 'You floated past the end of the runway and bellied into the field beyond.');
    } else {
      endFlight('crashed', 'CRASHED', 'The valley floor arrived before the runway did.');
    }
    return;
  }
  if (S.dist > COURSE.runwayZ + COURSE.runwayLen + 260 && S.altM > 1.2) {
    endFlight('overshot', 'OVERSHOT', 'The runway slid past underneath and there was nowhere left to land.');
  }
}

// ---------- rendering ----------
function cam() {
  return { x: S.x, alt: S.camAlt, horizon: S.horizon, dist: S.dist, clouds: S.clouds, windKt: S.windKt };
}

function chip(x, y, w, label, value, color) {
  ctx.fillStyle = 'rgba(9,20,33,0.87)';
  FlightDraw.roundRect(ctx, x, y, w, 46, 8);
  ctx.fill();
  ctx.fillStyle = '#8fa5b8';
  ctx.font = '10px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 12, y + 16);
  ctx.fillStyle = color || '#eaf3fa';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText(value, x + 12, y + 38);
}

function drawWorld() {
  const c = cam();
  ctx.save();
  if (S.shake > 0) { // buffet: stall shudder, a clipped ring, a gust, the touchdown thump
    const m = S.shake * 13;
    ctx.translate(Math.sin(S.t * 91) * m, Math.cos(S.t * 113) * m * 0.7);
  }
  FlightDraw.drawSky(ctx, c, S.t);
  FlightDraw.drawGround(ctx, c, S.dist);
  FlightDraw.drawRunway(ctx, c, COURSE.runwayZ);
  const sorted = S.scenery.filter((it) => it.z - S.dist > 8 && it.z - S.dist < 1400).sort((a, b) => b.z - a.z);
  FlightDraw.drawScenery(ctx, c, S.dist, sorted);
  // Rings: far ones first, the next ring last so its glow sits on top.
  for (let i = S.rings.length - 1; i >= 0; i--) {
    if (i === S.nextRing) continue;
    FlightDraw.drawRing(ctx, c, S.rings[i], false, S.t);
  }
  if (S.rings[S.nextRing]) FlightDraw.drawRing(ctx, c, S.rings[S.nextRing], true, S.t);
  FlightDraw.drawShadow(ctx, c, S.altM);
  FlightDraw.drawPlane(ctx, { x: DW / 2 - S.bank * 26, y: 318, bank: S.bank, pitchPx: -S.pitchDeg * 0.7 }, S.t);
  ctx.restore();
}

function drawHud() {
  const altFt = S.altM * 3.28084;
  chip(18, 16, 148, 'ALTITUDE', Math.round(altFt) + ' ft');
  chip(18, 70, 148, 'VERT SPEED', (S.vsFpm >= 0 ? '+' : '') + Math.round(S.vsFpm) + ' fpm', S.vsFpm < -500 ? '#ff8d84' : '#eaf3fa');
  chip(794, 16, 148, 'SPEED', Math.round(S.speedKts) + ' kt');
  chip(794, 70, 148, 'HEADING', String(Math.round((S.headingDeg % 360 + 360) % 360)).padStart(3, '0') + '°');
  chip(794, 124, 148, 'WIND', windText(), Math.abs(S.windKt) >= 11 ? '#ff8d84' : '#eaf3fa');
  chip(372, 16, 216, 'SCORE', String(S.score), '#ffd977');
  chip(372, 70, 216, 'RINGS', S.hit + ' clean · ' + S.clipped + ' clip · ' + S.missed + ' miss', '#cfe0ee');
  if (S.fuel < 0.25 && S.mode === 'flying') {
    ctx.fillStyle = '#ff5347';
    ctx.font = 'bold 17px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(S.fuel <= 0 ? '⚠ FUEL EMPTY — GLIDE!' : '⚠ LOW FUEL', DW / 2, 148);
  }
  if (S.bannerT > 0) {
    ctx.fillStyle = 'rgba(9,20,33,0.78)';
    FlightDraw.roundRect(ctx, DW / 2 - 330, 396, 660, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#ffd977';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(S.banner, DW / 2, 418);
  }
  for (const p of S.popups) {
    ctx.globalAlpha = Math.max(0, 1.15 - p.t);
    ctx.fillStyle = p.color;
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.text, DW / 2, p.y);
    ctx.globalAlpha = 1;
  }
  // Guide arrow to the next ring when it is off-screen.
  const ring = S.rings[S.nextRing];
  if (ring && S.mode === 'flying') {
    const p = FlightDraw.project(cam(), ring.x, ring.alt, Math.max(ring.z - S.dist, 6));
    if (p.x < 30 || p.x > DW - 30 || p.y < 20 || p.y > 400) {
      const ax = Math.max(36, Math.min(DW - 36, p.x));
      const ay = Math.max(120, Math.min(380, p.y));
      ctx.fillStyle = '#ffb52e';
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(p.y - ay, p.x - ax));
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawTitle() {
  const keepNext = S.nextRing;
  S.nextRing = -1; // no "next ring" callouts behind the title text
  drawWorld();
  S.nextRing = keepNext;
  ctx.fillStyle = 'rgba(8,18,30,0.45)';
  ctx.fillRect(0, 0, DW, DH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd977';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('RINGWAY AIR', DW / 2, 128);
  ctx.fillStyle = '#eaf3fa';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('— The Valley Run —', DW / 2, 162);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#d7e5f0';
  const lines = [
    'Thread all 10 rings down the valley, then land on the runway at its end.',
    'A clean ring scores 150 and builds your streak; a clip scores 50.',
    'Dead-centre flying pays a precision bonus; every 3rd streak ring pays +100.',
    'The rings shrink as you go, and a veering crosswind works the whole valley.',
    'Landing counts only low (under 90 ft), slow (under 80 kt) and centred —',
    'and the touchdown is graded. Ride the red-and-white PAPI lights down.',
    '',
    '← → bank · ↑ ↓ pitch · SHIFT / CTRL throttle (or R / F)',
    'or hold the mouse and steer with it · M mutes',
    '',
  ];
  lines.forEach((l, i) => ctx.fillText(l, DW / 2, 196 + i * 23));
  ctx.fillStyle = '#ffb52e';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText('Click or press SPACE to fly', DW / 2, 416);
}

function drawOver() {
  drawWorld();
  FlightDraw.drawCockpit(ctx, cockpitState());
  ctx.fillStyle = 'rgba(8,18,30,0.55)';
  ctx.fillRect(0, 0, DW, DH - 108);
  const good = S.endKind === 'landed';
  ctx.fillStyle = 'rgba(10,22,36,0.88)';
  FlightDraw.roundRect(ctx, DW / 2 - 268, 64, 536, 308, 14);
  ctx.fill();
  ctx.strokeStyle = good ? '#7be382' : '#ff8d84';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = good ? '#7be382' : '#ff8d84';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText(S.endTitle, DW / 2, 120);
  ctx.fillStyle = '#d7e5f0';
  ctx.font = '16px Georgia, serif';
  wrapText(S.endDetail, DW / 2, 152, 470, 21);
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '18px Georgia, serif';
  const stats = [];
  if (S.endKind === 'landed') {
    stats.push('Landing: ' + S.landGrade + ' · touchdown +' + S.landBonus + ' · fuel +' + S.fuelBonus);
  }
  stats.push('Rings: ' + S.hit + ' clean · ' + S.clipped + ' clipped · ' + S.missed + ' missed — ' + S.ringScore + ' ring points');
  stats.push('Best streak ×' + S.bestStreak + ' · Flight time ' + Math.round(S.time) + ' s · Fuel left ' + Math.round(S.fuel * 100) + '%');
  stats.forEach((l, i) => ctx.fillText(l, DW / 2, 226 + i * 26));
  ctx.fillStyle = '#ffd977';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('SCORE ' + S.score, DW / 2, 322);
  ctx.fillStyle = '#9fb4c6';
  ctx.font = '15px Georgia, serif';
  ctx.fillText('Click or press R to fly the valley again', DW / 2, 352);
}

function wrapText(text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

function cockpitState() {
  return {
    bank: S.bank,
    pitchDeg: S.pitchDeg,
    altFt: S.altM * 3.28084,
    speedKts: S.speedKts,
    fuel: S.fuel,
    headingDeg: S.headingDeg,
    throttle: S.throttle,
    vsFpm: S.vsFpm,
    stall: S.speedKts < 54 && S.altM > 4 && S.mode === 'flying',
  };
}

function render() {
  if (S.mode === 'title') { drawTitle(); return; }
  drawWorld();
  drawHud();
  FlightDraw.drawCockpit(ctx, cockpitState());
  if (S.mode === 'over') drawOver();
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

// ---------- input ----------
function startFlight() {
  FlightAudio.unlock();
  FlightAudio.click();
  reset();
  S.mode = 'flying';
  announce('Airborne. Ring 1 ahead. Fly through all ten rings, then land on the runway.');
}

canvas.addEventListener('click', () => {
  if (S.mode === 'title') startFlight();
  else if (S.mode === 'over') startFlight();
});
canvas.addEventListener('mousedown', (e) => {
  if (S.mode === 'flying') updateMouse(e);
});
canvas.addEventListener('mousemove', (e) => {
  if (mouseSteer) updateMouse(e);
});
window.addEventListener('mouseup', () => { mouseSteer = null; });
function updateMouse(e) {
  const r = canvas.getBoundingClientRect();
  const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
  const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
  mouseSteer = { x: Math.max(-1, Math.min(1, nx * 1.3)), y: Math.max(-1, Math.min(1, -ny * 1.2)) };
}
window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Space' && S.mode !== 'flying') startFlight();
  if (e.code === 'KeyR' && S.mode === 'over') startFlight();
  if (e.code === 'KeyM') { S.muted = FlightAudio.toggleMute(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// ---------- screenshot hooks: a fixed scene per ?shot= name, for the maker's screenshots ----------
function setupShot(name) {
  reset();
  if (name === 'start') {
    S.mode = 'title';
  } else if (name === 'play') {
    S.mode = 'flying';
    S.dist = 1180;
    S.x = 30;
    S.altM = 128;
    S.speedKts = 104;
    S.throttle = 0.7;
    S.bank = 0.24;
    S.headingDeg = 6;
    S.nextRing = 2;
    S.rings[0].done = true; S.rings[0].result = 'clean';
    S.rings[1].done = true; S.rings[1].result = 'clean';
    S.hit = 2;
    S.streak = 2;
    S.score = 325;
    S.ringScore = 325;
    S.windKt = 7;
    S.fuel = 0.82;
    S.time = 14;
  } else if (name === 'final') {
    S.mode = 'flying';
    S.dist = 4420;
    S.x = 6;
    S.altM = 26;
    S.speedKts = 74;
    S.throttle = 0.3;
    S.pitchDeg = -4;
    S.vsFpm = -180;
    S.nextRing = COURSE.rings;
    S.hit = 8;
    S.clipped = 1;
    S.missed = 1;
    S.score = 1490;
    S.ringScore = 1490;
    S.windKt = 9;
    S.fuel = 0.31;
    S.finalCalled = true;
    S.banner = 'FINAL — runway ahead · wind → 9 kt · under 90 ft, under 80 kt, on the centreline';
    S.bannerT = 99;
  } else if (name === 'end') {
    S.mode = 'flying';
    S.dist = 4420;
    S.nextRing = COURSE.rings;
    S.hit = 8;
    S.clipped = 1;
    S.missed = 1;
    S.ringScore = 1490;
    S.landGrade = 'SMOOTH';
    S.landBonus = 350;
    S.fuelBonus = 120;
    S.score = 1960;
    S.fuel = 0.27;
    S.time = 96;
    S.bestStreak = 5;
    endFlight('landed', 'TOUCHDOWN!', 'On the runway at 71 kt, 210 fpm down. Landing bonus +470.');
    S.score = 1960;
  }
  S.camAlt = S.altM + 9;
  render();
}

if (SHOT) {
  setupShot(SHOT);
  window.__shotReady = true;
} else {
  reset();
  S.mode = 'title';
}

// Test and screenshot hooks.
window.__flight = {
  start: startFlight,
  state: () => ({ mode: S.mode, score: S.score, ringScore: S.ringScore, landBonus: S.landBonus, fuelBonus: S.fuelBonus, hit: S.hit, clipped: S.clipped, missed: S.missed, nextRing: S.nextRing, x: Math.round(S.x), altM: Math.round(S.altM), speedKts: Math.round(S.speedKts), vsFpm: Math.round(S.vsFpm), dist: Math.round(S.dist), endKind: S.endKind, windKt: Math.round(S.windKt), landGrade: S.landGrade }),
  setDist: (d) => { S.dist = d; },
  forceEnd: (kind) => {
    if (kind === 'landed') { S.score += 400; endFlight('landed', 'TOUCHDOWN!', 'On the runway, gentle and centred.'); }
    else endFlight('crashed', 'CRASHED', 'The valley floor arrived before the runway did.');
  },
};

let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  if (!SHOT) {
    step(dt);
    render();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
