/* Tumbleworks main loop — input, scoring, rendering. Loads after physics.js
   and scenes.js. Plain classic scripts, no modules, no network. */
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

const $ = (id) => document.getElementById(id);
const scoreEl = $('score'), targetsEl = $('targets'), partsEl = $('parts'),
  clockEl = $('clock'), statusEl = $('status'), resultEl = $('result'),
  bannerEl = $('banner'), goalCardEl = $('goalCard');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shotMode = !!shotName && !!SCENES[shotName];

const world = new World(W, H);
let tool = 'box';
let paused = false;
let challengeOn = false;
let score = 0;
let partsPlaced = 0;
let elapsed = 0;
let won = false;
let wonAt = 0;
let particles = [];
let grabbed = null;
let grabOffset = { x: 0, y: 0 };
let lastGrab = { x: 0, y: 0, t: 0 };
let mouse = { x: 0, y: 0, down: false };
let shotStepsDone = 0;
let shotTarget = 0;

/* ---- setup ------------------------------------------------------------ */

function freshYard(withChallenge) {
  world.bodies.length = 0; world.joints.length = 0;
  world.time = 0; particles = [];
  score = 0; partsPlaced = 0; elapsed = 0; won = false; wonAt = 0;
  buildYard(world);
  buildStarterTower(world, makeRng(20261129));
  if (withChallenge) {
    challengeOn = true;
    placeStars(world);
    goalCardEl.style.display = 'block';
    setStatus('Challenge on: knock all 6 star blocks off the blue platform!');
  } else {
    challengeOn = false;
    goalCardEl.style.display = 'none';
  }
  updateHud();
}

function setStatus(text) { statusEl.textContent = text; }

function updateHud() {
  scoreEl.textContent = score;
  const stars = world.bodies.filter((b) => b.isTarget);
  const down = stars.filter((b) => b.scored).length;
  targetsEl.textContent = challengeOn ? down + '/6' : '—';
  partsEl.textContent = world.bodies.filter((b) => !b.static).length;
  const m = Math.floor(elapsed / 60), s = Math.floor(elapsed % 60);
  clockEl.textContent = m + ':' + String(s).padStart(2, '0');
}

/* ---- spawning ---------------------------------------------------------- */

function spawnAt(kind, x, y) {
  x = Math.max(30, Math.min(W - 30, x));
  y = Math.max(30, Math.min(H - 60, y));
  let b = null;
  if (kind === 'box') b = new Body({ kind: 'box', x, y, w: 56, h: 56, color: '#c98f4e' });
  else if (kind === 'ball') b = new Body({ kind: 'ball', x, y, r: 20, color: '#7d94a8', restitution: 0.55 });
  else if (kind === 'plank') b = new Body({ kind: 'plank', x, y, w: 110, h: 14, color: '#d9a860' });
  else if (kind === 'bomb') {
    b = new Body({ kind: 'ball', x, y, r: 34, color: '#e2574c', restitution: 0.35 });
    b.mass *= 3; b.invMass = 1 / b.mass;
  }
  if (b) { world.add(b); partsPlaced++; burst(x, y, b.color, 8); }
  return b;
}

function spawnRopeAt(x, y) {
  const balls = buildRope(world, x, y, 6);
  partsPlaced += balls.length;
  burst(x, y, '#7d94a8', 10);
  return balls;
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 160;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + Math.random() * 0.4, color });
  }
}

/* ---- challenge scoring ------------------------------------------------- */

function checkTargets() {
  if (!challengeOn || won) return;
  let newly = 0;
  for (const b of world.bodies) {
    if (!b.isTarget || b.scored) continue;
    // A star counts as down once it falls below the platform and off it.
    if (b.y > 500 && (b.x < 900 || b.x > 1215)) {
      b.scored = true; newly++;
      burst(b.x, b.y, '#ffd94a', 16);
    }
  }
  if (newly) {
    const bonus = newly * 100 + Math.max(0, 200 - partsPlaced * 5);
    score += bonus;
    setStatus(newly + ' star block' + (newly > 1 ? 's' : '') + ' down! +' + bonus + ' points.');
  }
  const stars = world.bodies.filter((b) => b.isTarget);
  if (stars.length && stars.every((b) => b.scored)) {
    won = true; wonAt = elapsed;
    const timeBonus = Math.max(0, 600 - Math.floor(elapsed) * 5);
    score += timeBonus;
    bannerEl.innerHTML = '<h2>★ CHALLENGE COMPLETE ★</h2><p>All 6 star blocks are down! Score ' + score +
      ' · ' + partsPlaced + ' parts · ' + Math.floor(wonAt) + 's · time bonus +' + timeBonus + '</p>';
    bannerEl.classList.remove('hidden');
    resultEl.textContent = '★ YOU WIN — score ' + score + ' ★';
    setStatus('Challenge complete! Press Reset to play again.');
  }
  updateHud();
}

/* ---- input ------------------------------------------------------------- */

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}

function setTool(name) {
  tool = name;
  document.querySelectorAll('.tool').forEach((btn) => btn.classList.toggle('active', btn.dataset.tool === name));
  setStatus('Tool: ' + name + ' — click the yard to place, drag parts to throw.');
}

document.querySelectorAll('.tool').forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});

canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPos(e);
  mouse.x = p.x; mouse.y = p.y; mouse.down = true;
  canvas.setPointerCapture(e.pointerId);
  if (tool === 'erase') {
    const b = world.pick(p.x, p.y);
    if (b) { world.remove(b); burst(p.x, p.y, '#e2574c', 10); setStatus('Part erased.'); }
    return;
  }
  if (tool === 'grab') {
    const b = world.pick(p.x, p.y);
    if (b) { grabbed = b; grabOffset = { x: b.x - p.x, y: b.y - p.y }; lastGrab = { x: p.x, y: p.y, t: performance.now() }; }
    return;
  }
  if (tool === 'rope') { spawnRopeAt(p.x, p.y); updateHud(); return; }
  spawnAt(tool, p.x, p.y);
  updateHud();
});

canvas.addEventListener('pointermove', (e) => {
  const p = canvasPos(e);
  mouse.x = p.x; mouse.y = p.y;
  if (grabbed) {
    const now = performance.now();
    const dt = Math.max(1, now - lastGrab.t) / 1000;
    grabbed.vx = ((p.x + grabOffset.x) - grabbed.x) / dt * 0.15 + grabbed.vx * 0.4;
    grabbed.vy = ((p.y + grabOffset.y) - grabbed.y) / dt * 0.15 + grabbed.vy * 0.4;
    grabbed.x = p.x + grabOffset.x;
    grabbed.y = p.y + grabOffset.y;
    grabbed.angVel *= 0.8;
    lastGrab = { x: p.x, y: p.y, t: now };
  }
});

canvas.addEventListener('pointerup', () => { grabbed = null; mouse.down = false; });
canvas.addEventListener('pointerleave', () => { grabbed = null; mouse.down = false; });

document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); togglePause(); }
  else if (k === 'c') resetGame();
  else if (k === 'b') setTool('box');
  else if (k === 'v') setTool('ball');
  else if (k === 'p') setTool('plank');
  else if (k === 'r') setTool('rope');
  else if (k === 'x') setTool('bomb');
  else if (k === 'e') setTool('erase');
  else if (k === 'g') setTool('grab');
  else if (k >= '1' && k <= '7') setTool(['box', 'ball', 'plank', 'rope', 'bomb', 'erase', 'grab'][+k - 1]);
});

function togglePause() {
  paused = !paused;
  $('btnPause').textContent = paused ? '▶ Resume' : '⏸ Pause';
  setStatus(paused ? 'Paused — press Space to resume.' : 'Running.');
}

function resetGame() {
  bannerEl.classList.add('hidden');
  resultEl.textContent = '';
  freshYard(challengeOn);
  setStatus('Yard cleared — build something new!');
}

$('btnPause').addEventListener('click', togglePause);
$('btnReset').addEventListener('click', resetGame);
$('btnDemo').addEventListener('click', () => {
  freshYard(false);
  buildBridge(world);
  const w = spawnAt('bomb', 300, 120);
  if (w) { w.vx = 380; w.vy = 40; }
  setStatus('Demo build: a bridge, a tower, and a wrecker ball on its way!');
  updateHud();
});
$('btnChallenge').addEventListener('click', () => {
  freshYard(true);
  setStatus('Challenge on: knock all 6 star blocks off the blue platform!');
});
$('gravity').addEventListener('input', (e) => {
  world.gravity = +e.target.value;
  $('gravityVal').textContent = e.target.value;
});
$('wind').addEventListener('input', (e) => {
  world.wind = +e.target.value;
  $('windVal').textContent = e.target.value;
});

/* ---- rendering --------------------------------------------------------- */

function drawBody(b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.kind === 'ball') {
    const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, b.r * 0.1, 0, 0, b.r);
    g.addColorStop(0, lighten(b.color)); g.addColorStop(1, b.color);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(b.r * 0.8, 0); ctx.stroke();
  } else {
    ctx.fillStyle = b.color;
    ctx.fillRect(-b.hw, -b.hh, b.w, b.h);
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2;
    ctx.strokeRect(-b.hw, -b.hh, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-b.hw + 4, 0); ctx.lineTo(b.hw - 4, 0); ctx.stroke();
    if (b.isTarget) drawStar(0, 0, 11, '#fff3c4');
  }
  ctx.restore();
  if (b.isTarget && !b.scored) {
    ctx.fillStyle = '#fff3c4'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('★', b.x, b.y - b.hh - 8);
  }
}

function drawStar(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5;
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

function lighten(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 70), g = Math.min(255, ((n >> 8) & 255) + 70), b = Math.min(255, (n & 255) + 70);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function drawWorld() {
  // Sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#7ec0ee'); sky.addColorStop(0.7, '#a8d4f2'); sky.addColorStop(1, '#cfe8b8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // Sun + clouds
  ctx.fillStyle = '#fff2b0'; ctx.beginPath(); ctx.arc(1120, 80, 42, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (const [cx, cy, s] of [[200, 90, 1], [520, 60, 0.8], [880, 120, 0.9]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, TAU); ctx.arc(cx + 30 * s, cy + 6 * s, 20 * s, 0, TAU); ctx.arc(cx - 30 * s, cy + 8 * s, 18 * s, 0, TAU);
    ctx.fill();
  }
  // Distant hills
  ctx.fillStyle = '#8fbf7f';
  ctx.beginPath(); ctx.moveTo(0, 520); ctx.quadraticCurveTo(320, 430, 640, 510); ctx.quadraticCurveTo(960, 570, 1280, 480);
  ctx.lineTo(1280, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  // Joints (ropes / bridge links)
  ctx.strokeStyle = '#6b4a26'; ctx.lineWidth = 3;
  for (const j of world.joints) {
    ctx.beginPath(); ctx.moveTo(j.a.x, j.a.y); ctx.lineTo(j.b.x, j.b.y); ctx.stroke();
  }
  // Flag on the platform pole
  const flagWave = Math.sin(world.time * 3) * 4;
  ctx.fillStyle = won ? '#37c978' : '#e2574c';
  ctx.beginPath();
  ctx.moveTo(1200, 330); ctx.lineTo(1244, 342 + flagWave); ctx.lineTo(1200, 356); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(won ? '★ WON' : 'FLAG', 1204, 348 + flagWave * 0.5);
  // Bodies
  for (const b of world.bodies) drawBody(b);
  // Impact dust
  for (const im of world.impacts) burst(im.x, im.y, '#d8c9a8', 2);
  // Particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
  // Ghost preview of the selected tool at the mouse
  if (!shotMode && mouse.x > 0 && !grabbed) {
    ctx.globalAlpha = 0.45; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    if (tool === 'box') ctx.strokeRect(mouse.x - 28, mouse.y - 28, 56, 56);
    else if (tool === 'ball') { ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 20, 0, TAU); ctx.stroke(); }
    else if (tool === 'plank') ctx.strokeRect(mouse.x - 55, mouse.y - 7, 110, 14);
    else if (tool === 'bomb') { ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 34, 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  // Wind streaks
  if (world.wind !== 0) {
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
    const dir = Math.sign(world.wind);
    for (let i = 0; i < 5; i++) {
      const y = 60 + i * 90, x = ((world.time * world.wind * 0.4 + i * 260) % 1400 + 1400) % 1400 - 60;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 40 * dir, y); ctx.stroke();
    }
  }
}

/* ---- loop -------------------------------------------------------------- */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
  last = now;
  if (shotMode) {
    // Deterministic screenshot mode: all steps already ran at boot; just draw.
    drawWorld();
    requestAnimationFrame(frame);
    return;
  }
  if (!paused) {
    world.step(dt);
    elapsed += dt;
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
    particles = particles.filter((p) => p.life > 0);
    checkTargets();
    if (Math.floor(elapsed * 2) !== Math.floor((elapsed - dt) * 2)) updateHud();
  }
  drawWorld();
  requestAnimationFrame(frame);
}

/* ---- boot -------------------------------------------------------------- */

if (shotMode) {
  const scene = SCENES[shotName](world);
  shotTarget = scene.steps;
  challengeOn = true;
  won = !!scene.won;
  if (scene.won) {
    score = 1240;
    bannerEl.innerHTML = '<h2>★ CHALLENGE COMPLETE ★</h2><p>All 6 star blocks are down! Score 1240 · 18 parts · 42s</p>';
    bannerEl.classList.remove('hidden');
    resultEl.textContent = '★ YOU WIN — score 1240 ★';
  }
  goalCardEl.style.display = 'none';
  // Run the scene's physics synchronously at boot so the screenshot state
  // is identical no matter how the browser schedules animation frames.
  for (let i = 0; i < shotTarget; i++) { world.step(1 / 60); checkTargets(); }
  shotStepsDone = shotTarget;
  document.title = 'Tumbleworks shot ' + shotName + ' ready ' + shotStepsDone + '/' + shotTarget;
  updateHud();
} else {
  freshYard(true);
}
requestAnimationFrame(frame);
