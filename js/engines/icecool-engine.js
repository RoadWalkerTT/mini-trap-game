/**
 * Pure 2D Ice-Campus Flick Physics Engine for Category 3:
 * 8. ICECOOL (冰酷企鵝) — Finger-flick roly-poly penguins sliding, wall-bouncing,
 *    high-power wall-jumping, and racing to collect golden fish across icy school rooms!
 */

export const CAMPUS_W = 680;
export const CAMPUS_H = 440;
export const PENGUIN_R = 17;
export const FISH_R = 13;
export const WIN_SCORE = 5;

/**
 * Interior classroom walls with open doorways (classic ICECOOL box-in-box layout).
 * Each wall is an axis-aligned rectangle { x, y, w, h, jumpable: true }.
 */
export const CAMPUS_WALLS = [
  // Vertical divider left-mid with doorway gap in center
  { x: 224, y: 18, w: 12, h: 126, jumpable: true },
  { x: 224, y: 222, w: 12, h: 200, jumpable: true },
  // Vertical divider right-mid with upper & lower doorways
  { x: 444, y: 18, w: 12, h: 168, jumpable: true },
  { x: 444, y: 266, w: 12, h: 156, jumpable: true },
  // Horizontal divider center classroom
  { x: 236, y: 222, w: 72, h: 12, jumpable: true },
  { x: 372, y: 222, w: 72, h: 12, jumpable: true },
  // Horizontal divider left room
  { x: 18, y: 222, w: 118, h: 12, jumpable: true },
];

const SPAWN_POINTS = [
  { x: 74, y: 86 },
  { x: 606, y: 354 },
  { x: 606, y: 86 },
  { x: 74, y: 354 },
];

const FISH_SPOTS = [
  { x: 120, y: 140 },
  { x: 120, y: 326 },
  { x: 340, y: 86 },
  { x: 340, y: 182 },
  { x: 340, y: 334 },
  { x: 560, y: 130 },
  { x: 560, y: 252 },
  { x: 280, y: 280 },
  { x: 400, y: 140 },
];

export function createIcecoolState(playerCount = 2, { ruleMode = 'classic', catcherIdx = 0 } = {}) {
  const count = Math.max(2, Math.min(4, playerCount));
  const penguins = Array.from({ length: count }, (_, idx) => ({
    playerIdx: idx,
    role: ruleMode === 'advanced' ? (idx === catcherIdx ? 'catcher' : 'runner') : 'racer',
    tagged: false,
    x: SPAWN_POINTS[idx].x,
    y: SPAWN_POINTS[idx].y,
    vx: 0,
    vy: 0,
    facing: idx % 2 === 0 ? 0 : Math.PI,
    z: 0,
    vz: 0,
    spin: 0,
    score: 0,
  }));

  const fish = FISH_SPOTS.map((pt, id) => ({
    id,
    x: pt.x,
    y: pt.y,
    collected: false,
  }));

  return {
    ruleMode,
    catcherIdx: ruleMode === 'advanced' ? catcherIdx : -1,
    penguins,
    fish,
    moving: false,
    winnerIdx: null,
    winnerIndices: [],
    lastCollectedCount: 0,
    lastTaggedPlayers: [],
  };
}

/**
 * Apply a finger flick impulse to a penguin.
 * Power >= 0.82 triggers a classic ICECOOL hop-jump over interior walls!
 */
export function flickPenguin(state, playerIdx, dx, dy) {
  const p = state.penguins[playerIdx];
  if (!p) return { ok: false, reason: 'invalid_player' };

  const mag = Math.hypot(dx, dy);
  if (mag < 6) return { ok: false, reason: 'too_weak' };

  const clampedMag = Math.min(150, mag);
  const power = clampedMag / 150; // 0..1
  const speed = 220 + power * 680;
  p.vx = (dx / mag) * speed;
  p.vy = (dy / mag) * speed;
  p.spin = (dx > 0 ? 1 : -1) * (4 + power * 10);

  // Signature ICECOOL jump flick when charged above 82% power!
  const jumped = power >= 0.82;
  if (jumped) {
    p.z = 1;
    p.vz = 240;
  }

  state.moving = true;
  state.lastCollectedCount = 0;
  state.lastTaggedPlayers = [];
  p.facing = Math.atan2(dy, dx);
  return { ok: true, power, jumped };
}

/**
 * Step 2D ice physics forward by `dt` seconds.
 * Returns { moving, collectedFishIds, bumpedPlayers, taggedPlayers, wallHits, winnerIdx, winnerIndices }.
 */
export function stepIcecoolPhysics(state, dt, activePlayerIdx) {
  const pad = 18;
  const collectedFishIds = [];
  const bumpedPlayers = [];
  const taggedPlayers = [];
  const wallHits = [];
  let anyMoving = false;

  for (const p of state.penguins) {
    if (p.z > 0 || p.vz > 0) {
      p.z += p.vz * dt;
      p.vz -= 780 * dt;
      if (p.z <= 0) {
        p.z = 0;
        p.vz = 0;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (Math.hypot(p.vx, p.vy) > 18) {
      p.facing = Math.atan2(p.vy, p.vx);
    }

    if (p.x < pad + PENGUIN_R) {
      p.x = pad + PENGUIN_R;
      p.vx = Math.abs(p.vx) * 0.78;
      wallHits.push({ x: p.x, y: p.y });
    } else if (p.x > CAMPUS_W - pad - PENGUIN_R) {
      p.x = CAMPUS_W - pad - PENGUIN_R;
      p.vx = -Math.abs(p.vx) * 0.78;
      wallHits.push({ x: p.x, y: p.y });
    }
    if (p.y < pad + PENGUIN_R) {
      p.y = pad + PENGUIN_R;
      p.vy = Math.abs(p.vy) * 0.78;
      wallHits.push({ x: p.x, y: p.y });
    } else if (p.y > CAMPUS_H - pad - PENGUIN_R) {
      p.y = CAMPUS_H - pad - PENGUIN_R;
      p.vy = -Math.abs(p.vy) * 0.78;
      wallHits.push({ x: p.x, y: p.y });
    }

    if (p.z < 10) {
      for (const wall of CAMPUS_WALLS) {
        if (resolveCircleRect(p, wall)) {
          wallHits.push({ x: p.x, y: p.y });
        }
      }
    }

    const damping = Math.pow(0.24, dt);
    p.vx *= damping;
    p.vy *= damping;
    p.spin *= Math.pow(0.18, dt);

    if (Math.hypot(p.vx, p.vy) < 12 && p.z === 0) {
      p.vx = 0;
      p.vy = 0;
      p.spin = 0;
    } else {
      anyMoving = true;
    }
  }

  for (let i = 0; i < state.penguins.length; i++) {
    for (let j = i + 1; j < state.penguins.length; j++) {
      const a = state.penguins[i];
      const b = state.penguins[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = PENGUIN_R * 2;
      if (dist > 0.001 && dist < minDist && Math.abs(a.z - b.z) < 18) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.52;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const impulse = -0.92 * velAlongNormal;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          bumpedPlayers.push([i, j]);
        }

        // Hall Monitor tag rule in advanced mode
        if (state.ruleMode === 'advanced') {
          if (a.role === 'catcher' && b.role === 'runner' && !b.tagged) {
            b.tagged = true;
            a.score += 1;
            taggedPlayers.push(b.playerIdx);
            state.lastTaggedPlayers.push(b.playerIdx);
          } else if (b.role === 'catcher' && a.role === 'runner' && !a.tagged) {
            a.tagged = true;
            b.score += 1;
            taggedPlayers.push(a.playerIdx);
            state.lastTaggedPlayers.push(a.playerIdx);
          }
        }
      }
    }
  }

  for (const p of state.penguins) {
    if (p.z > 16 || p.role === 'catcher' || p.tagged) continue;
    for (const f of state.fish) {
      if (f.collected) continue;
      if (Math.hypot(p.x - f.x, p.y - f.y) <= PENGUIN_R + FISH_R) {
        f.collected = true;
        p.score += 1;
        if (p.playerIdx === activePlayerIdx) {
          state.lastCollectedCount += 1;
        }
        collectedFishIds.push({ fishId: f.id, playerIdx: p.playerIdx });
      }
    }
  }

  state.moving = anyMoving;

  // Win check
  if (state.ruleMode === 'advanced') {
    const runners = state.penguins.filter((p) => p.role === 'runner');
    const allTagged = runners.length > 0 && runners.every((r) => r.tagged);
    const runnerTarget = 4;
    const escapedWinner = runners.filter((r) => r.score >= runnerTarget);
    const allCollected = state.fish.every((f) => f.collected);

    if (allTagged) {
      state.winnerIndices = [state.catcherIdx];
      state.winnerIdx = state.catcherIdx;
    } else if (escapedWinner.length > 0) {
      const top = Math.max(...escapedWinner.map((r) => r.score));
      state.winnerIndices = escapedWinner.filter((r) => r.score === top).map((r) => r.playerIdx);
      state.winnerIdx = state.winnerIndices[0];
    } else if (allCollected && !anyMoving) {
      const top = Math.max(...runners.map((r) => r.score));
      state.winnerIndices = runners.filter((r) => r.score === top).map((r) => r.playerIdx);
      state.winnerIdx = state.winnerIndices[0];
    }
  } else {
    const allCollected = state.fish.every((f) => f.collected);
    const reachedTarget = state.penguins.filter((p) => p.score >= WIN_SCORE);
    if (reachedTarget.length > 0) {
      const maxScore = Math.max(...reachedTarget.map((p) => p.score));
      state.winnerIndices = reachedTarget.filter((p) => p.score === maxScore).map((p) => p.playerIdx);
      state.winnerIdx = state.winnerIndices[0];
    } else if (allCollected && !anyMoving) {
      const maxScore = Math.max(...state.penguins.map((p) => p.score));
      state.winnerIndices = state.penguins.filter((p) => p.score === maxScore).map((p) => p.playerIdx);
      state.winnerIdx = state.winnerIndices[0];
    }
  }

  return {
    moving: anyMoving,
    collectedFishIds,
    bumpedPlayers,
    taggedPlayers,
    wallHits,
    winnerIdx: state.winnerIdx,
    winnerIndices: state.winnerIndices,
  };
}

export function resolveCircleRect(circle, rect) {
  const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
  const dx = circle.x - closestX;
  const dy = circle.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= PENGUIN_R * PENGUIN_R) return false;

  if (distSq === 0) {
    const distLeft = circle.x - rect.x;
    const distRight = rect.x + rect.w - circle.x;
    const distTop = circle.y - rect.y;
    const distBottom = rect.y + rect.h - circle.y;
    const minDist = Math.min(distLeft, distRight, distTop, distBottom);

    if (minDist === distLeft) {
      circle.x = rect.x - PENGUIN_R;
      circle.vx = -Math.abs(circle.vx) * 0.75;
    } else if (minDist === distRight) {
      circle.x = rect.x + rect.w + PENGUIN_R;
      circle.vx = Math.abs(circle.vx) * 0.75;
    } else if (minDist === distTop) {
      circle.y = rect.y - PENGUIN_R;
      circle.vy = -Math.abs(circle.vy) * 0.75;
    } else {
      circle.y = rect.y + rect.h + PENGUIN_R;
      circle.vy = Math.abs(circle.vy) * 0.75;
    }
    return true;
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = PENGUIN_R - dist;

  circle.x += nx * overlap;
  circle.y += ny * overlap;

  const dot = circle.vx * nx + circle.vy * ny;
  if (dot < 0) {
    circle.vx -= 1.76 * dot * nx;
    circle.vy -= 1.76 * dot * ny;
  }
  return true;
}

export function chooseIcecoolAIMove(state, playerIdx, difficulty = 'smart', rng = Math.random) {
  const p = state.penguins[playerIdx];
  if (!p) return { dx: 80, dy: 0 };

  let targets = [];
  if (p.role === 'catcher') {
    targets = state.penguins.filter((other) => other.role === 'runner' && !other.tagged);
  } else {
    targets = state.fish.filter((f) => !f.collected);
  }
  if (targets.length === 0) return { dx: 80, dy: 0 };

  targets.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  const target = difficulty === 'casual'
    ? targets[Math.floor(rng() * Math.min(3, targets.length))]
    : targets[0];

  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const dist = Math.hypot(dx, dy) || 1;
  const pull = Math.max(48, Math.min(142, dist * 0.44));
  const spread = difficulty === 'casual' ? 0.28 : 0.09;
  const angle = Math.atan2(dy, dx) + (rng() - 0.5) * spread;

  return {
    dx: Math.cos(angle) * pull,
    dy: Math.sin(angle) * pull,
  };
}
