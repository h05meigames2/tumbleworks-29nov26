/* Tumbleworks scenes — the challenge yard and the deterministic demo scenes
   used for screenshots (?shot=start|play|collapse|end). */
'use strict';

const YARD = { width: 1280, height: 640 };
const COLORS = {
  timber: '#c98f4e', timberDark: '#a8743a', plank: '#d9a860',
  steel: '#7d94a8', steelDark: '#5d7488', ball: '#e2574c',
  star: '#ffd94a', flag: '#37c978', platform: '#3f6fb5',
};

/** Static ground, walls and the blue target platform. Returns the platform body. */
function buildYard(world) {
  world.add(new Body({ kind: 'box', x: 640, y: world.groundY() + 12, w: 1280, h: 24, static: true, color: '#5b7a45' }));
  world.add(new Body({ kind: 'box', x: -12, y: 320, w: 24, h: 700, static: true, color: '#4a5a68' }));
  world.add(new Body({ kind: 'box', x: 1292, y: 320, w: 24, h: 700, static: true, color: '#4a5a68' }));
  // Blue target platform on the right, with a flag pole on its end.
  const plat = world.add(new Body({ kind: 'box', x: 1060, y: 470, w: 300, h: 22, static: true, color: COLORS.platform, label: 'platform' }));
  world.add(new Body({ kind: 'box', x: 1196, y: 400, w: 8, h: 150, static: true, color: '#8a6b3d', label: 'flagpole' }));
  return plat;
}

/** Six star blocks lined up on the platform — the challenge targets. */
function placeStars(world) {
  const stars = [];
  for (let i = 0; i < 6; i++) {
    stars.push(world.add(new Body({
      kind: 'box', x: 950 + i * 42, y: 436, w: 36, h: 36,
      color: COLORS.star, isTarget: true, label: 'star', restitution: 0.35,
    })));
  }
  return stars;
}

/** A neat starter tower of boxes + planks on the left, for free play. */
function buildStarterTower(world, rng) {
  const parts = [];
  for (let row = 0; row < 4; row++) {
    const y = world.groundY() - 28 - row * 58;
    const n = 4 - Math.min(row, 2);
    for (let i = 0; i < n; i++) {
      parts.push(world.add(new Body({
        kind: 'box', x: 220 + (i - (n - 1) / 2) * 62 + (rng() - 0.5) * 4, y,
        w: 56, h: 56, color: row % 2 ? COLORS.timber : COLORS.timberDark,
      })));
    }
    parts.push(world.add(new Body({
      kind: 'plank', x: 220, y: y - 40, w: n * 62 + 20, h: 14, color: COLORS.plank,
    })));
  }
  return parts;
}

/** A rope: chain of small balls joined together, hanging from a beam. */
function buildRope(world, x, y, links) {
  const balls = [];
  let prev = null;
  for (let i = 0; i < links; i++) {
    const b = world.add(new Body({ kind: 'ball', x, y: y + i * 26, r: 11, color: COLORS.steel, restitution: 0.3 }));
    balls.push(b);
    if (prev) world.addJoint(new Joint(prev, b, 0, 0, 0, 0, 0.95));
    prev = b;
  }
  return balls;
}

/** A wobbly bridge of planks chained together between two posts. */
function buildBridge(world) {
  const parts = [];
  const postL = world.add(new Body({ kind: 'box', x: 430, y: world.groundY() - 60, w: 26, h: 120, static: true, color: '#8a6b3d' }));
  const postR = world.add(new Body({ kind: 'box', x: 830, y: world.groundY() - 60, w: 26, h: 120, static: true, color: '#8a6b3d' }));
  let prev = postL, prevAnchor = { x: 0, y: -52 };
  for (let i = 0; i < 7; i++) {
    const p = world.add(new Body({
      kind: 'plank', x: 470 + i * 56, y: world.groundY() - 132, w: 58, h: 13, color: COLORS.plank,
    }));
    parts.push(p);
    world.addJoint(new Joint(prev, p, prevAnchor.x, prevAnchor.y, -26, 0, 0.85));
    prev = p; prevAnchor = { x: 26, y: 0 };
  }
  world.addJoint(new Joint(prev, postR, 26, 0, 0, -52, 0.85));
  return parts;
}

/* ---- Deterministic screenshot scenes (?shot=...) ----------------------- */
/* Each scene builds a fixed layout, then the main loop runs it for a fixed
   number of steps before the screenshot is taken, so renders are repeatable. */

function sceneStart(world) {
  buildYard(world);
  const rng = makeRng(29);
  buildStarterTower(world, rng);
  placeStars(world);
  // A steel ball already rolling in from the left, mid-flight.
  world.add(new Body({ kind: 'ball', x: 560, y: 180, r: 24, vx: 260, vy: 40, color: COLORS.ball, restitution: 0.5 }));
  world.add(new Body({ kind: 'ball', x: 700, y: 120, r: 17, vx: 180, vy: 90, color: COLORS.steel, restitution: 0.5 }));
  buildRope(world, 880, 90, 6);
  return { steps: 55, note: 'tower, stars, balls in motion, rope swinging' };
}

function scenePlay(world) {
  buildYard(world);
  const rng = makeRng(7);
  buildStarterTower(world, rng);
  placeStars(world);
  buildBridge(world);
  // Wrecker ball swinging in to smash the bridge mid-flight.
  const w = world.add(new Body({ kind: 'ball', x: 250, y: 150, r: 34, vx: 420, vy: 60, color: COLORS.ball, restitution: 0.4 }));
  w.mass = w.mass * 3; w.invMass = 1 / w.mass;
  world.add(new Body({ kind: 'ball', x: 620, y: 90, r: 16, vx: -120, vy: 30, color: COLORS.steel }));
  return { steps: 70, note: 'bridge, tower, wrecker ball mid-flight' };
}

function sceneCollapse(world) {
  buildYard(world);
  const rng = makeRng(41);
  buildStarterTower(world, rng);
  placeStars(world);
  buildBridge(world);
  // Heavy ball dropped on the bridge so planks tumble mid-collapse.
  const w = world.add(new Body({ kind: 'ball', x: 630, y: 60, r: 40, vy: 120, color: COLORS.ball, restitution: 0.35 }));
  w.mass = w.mass * 4; w.invMass = 1 / w.mass;
  // Two star blocks already knocked off the platform, bouncing on the ground.
  const s1 = world.bodies.find((b) => b.isTarget);
  if (s1) { s1.x = 900; s1.y = 520; s1.vx = -160; s1.vy = -260; s1.angVel = 2.2; }
  return { steps: 95, note: 'bridge collapsing, stars falling' };
}

function sceneEnd(world) {
  buildYard(world);
  // Challenge won: all stars knocked down, flag up, a proud little tower left standing.
  const rng = makeRng(99);
  for (let i = 0; i < 6; i++) {
    const s = world.add(new Body({
      kind: 'box', x: 880 + i * 48, y: world.groundY() - 18 - (i % 2) * 38, w: 36, h: 36,
      color: COLORS.star, isTarget: true, label: 'star', angle: (rng() - 0.5) * 0.9,
    }));
    s.scored = true;
  }
  buildStarterTower(world, rng);
  world.add(new Body({ kind: 'ball', x: 700, y: 200, r: 22, vx: 60, vy: 0, color: COLORS.ball }));
  return { steps: 40, note: 'all stars down, flag raised, tower standing', won: true };
}

const SCENES = { start: sceneStart, play: scenePlay, collapse: sceneCollapse, end: sceneEnd };
