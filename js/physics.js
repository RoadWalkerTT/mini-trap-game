/**
 * Mini Trap Game — 2D Force-Closure Hexagonal Compression Physics Engine
 *
 * Flat-top axial hex grid of radius 3 (37 hexes total: 1 center + 6 + 12 + 18).
 *
 * Physical Model (Static Equilibrium under Lateral Frame Compression):
 * - Every hexagonal block has 6 side faces at 30°, 90°, 150°, 210°, 270°, 330°.
 * - A face receives inward compressive reaction if it touches either:
 *     (a) the rigid outer white frame (neighbor coordinate outside radius 3), OR
 *     (b) an adjacent standing hexagonal block.
 * - By 2D static force-closure (convex hull of unit face normals contains the origin),
 *   a block remains wedged in place if and only if the maximum angular gap between
 *   consecutive supporting faces is <= 180°.
 */

export const BOARD_RADIUS = 3;

export const HEX_DIRECTIONS = [
  { q: 1, r: 0, angle: 30 },    // down-right
  { q: 0, r: 1, angle: 90 },    // down
  { q: -1, r: 1, angle: 150 },  // down-left
  { q: -1, r: 0, angle: 210 },  // up-left
  { q: 0, r: -1, angle: 270 },  // up
  { q: 1, r: -1, angle: 330 },  // up-right
];

const SQRT3 = Math.sqrt(3);

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function hexRing(q, r) {
  const s = -q - r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
}

/**
 * Convert flat-top axial coordinates to unscaled 2D plane coordinates (unit radius = 1).
 */
export function hexToPlane(q, r) {
  return {
    x: 1.5 * q,
    y: SQRT3 * (0.5 * q + r),
  };
}

/**
 * Compute maximum angular gap (in degrees) between sorted angles on a 360° circle.
 */
export function maxAngularGap(anglesDeg) {
  if (anglesDeg.length < 2) return 360;
  const sorted = [...anglesDeg].sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];
    const next = i === sorted.length - 1 ? sorted[0] + 360 : sorted[i + 1];
    const gap = next - current;
    if (gap > maxGap) maxGap = gap;
  }
  return maxGap;
}

/**
 * Generate the 37-hex board with balanced pink/white distribution.
 * Center (0,0) is always 'white'; remaining 36 blocks are 18 pink + 18 white.
 */
export function createBoard(rng = Math.random) {
  const hexes = new Map();
  const nonCenterCoords = [];

  for (let q = -BOARD_RADIUS; q <= BOARD_RADIUS; q++) {
    const rMin = Math.max(-BOARD_RADIUS, -q - BOARD_RADIUS);
    const rMax = Math.min(BOARD_RADIUS, -q + BOARD_RADIUS);
    for (let r = rMin; r <= rMax; r++) {
      const key = hexKey(q, r);
      const ring = hexRing(q, r);
      const plane = hexToPlane(q, r);
      const cell = {
        key,
        q,
        r,
        ring,
        isCenter: q === 0 && r === 0,
        isOuter: ring === BOARD_RADIUS,
        x: plane.x,
        y: plane.y,
        color: 'white',
        standing: true,
      };
      hexes.set(key, cell);
      if (!cell.isCenter) {
        nonCenterCoords.push(key);
      }
    }
  }

  const colors = [...Array(18).fill('pink'), ...Array(18).fill('white')];
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }

  nonCenterCoords.forEach((key, idx) => {
    hexes.get(key).color = colors[idx];
  });

  return hexes;
}

/**
 * Clone a board Map for non-mutating lookahead and AI simulation.
 */
export function cloneBoard(board) {
  const copy = new Map();
  for (const [key, cell] of board.entries()) {
    copy.set(key, { ...cell });
  }
  return copy;
}

/**
 * Return standing neighbor cells for a given cell (excluding rigid frame walls).
 */
export function getStandingNeighbors(board, q, r) {
  const result = [];
  for (const dir of HEX_DIRECTIONS) {
    const neighbor = board.get(hexKey(q + dir.q, r + dir.r));
    if (neighbor && neighbor.standing) {
      result.push(neighbor);
    }
  }
  return result;
}

/**
 * Return all supporting face angles (0..330°) for a block, counting both
 * rigid white frame walls (outside radius 3) and adjacent standing blocks.
 */
export function getSupportAngles(board, q, r) {
  const angles = [];
  for (const dir of HEX_DIRECTIONS) {
    const nq = q + dir.q;
    const nr = r + dir.r;
    if (hexRing(nq, nr) > BOARD_RADIUS) {
      angles.push(dir.angle);
    } else {
      const nb = board.get(hexKey(nq, nr));
      if (nb && nb.standing) {
        angles.push(dir.angle);
      }
    }
  }
  return angles;
}

/**
 * Check if a single standing block satisfies 2D compressive force-closure.
 * A block is pinched in equilibrium iff maxAngularGap(supportAngles) <= 180°.
 */
export function isBlockInEquilibrium(board, cell) {
  const angles = getSupportAngles(board, cell.q, cell.r);
  return maxAngularGap(angles) <= 180.1;
}

/**
 * Identify all currently standing blocks that violate static force-closure
 * in the current wave.
 */
function findUnstableBlocks(board) {
  const unstable = [];
  for (const cell of board.values()) {
    if (!cell.standing) continue;
    if (!isBlockInEquilibrium(board, cell)) {
      unstable.push(cell.key);
    }
  }
  return unstable;
}

/**
 * Knock out a specific block (center is protected by default since the puppy stands on it)
 * and resolve all cascading collapses wave by wave until static equilibrium is restored.
 */
export function knockBlock(board, key, { allowCenter = false } = {}) {
  const target = board.get(key);
  if (!target) {
    return { ok: false, reason: 'not_found', knockedKey: key, waves: [], allFallen: [], puppyFell: false };
  }
  if (!target.standing) {
    return { ok: false, reason: 'already_fallen', knockedKey: key, waves: [], allFallen: [], puppyFell: false };
  }
  if (target.isCenter && !allowCenter) {
    return { ok: false, reason: 'center_protected', knockedKey: key, waves: [], allFallen: [], puppyFell: false };
  }

  target.standing = false;
  const waves = [[key]];
  const allFallen = [key];

  for (let guard = 0; guard < 40; guard++) {
    const unstable = findUnstableBlocks(board);
    if (unstable.length === 0) break;

    const wave = [];
    for (const uKey of unstable) {
      const cell = board.get(uKey);
      if (cell && cell.standing) {
        cell.standing = false;
        wave.push(uKey);
        allFallen.push(uKey);
      }
    }
    if (wave.length === 0) break;
    waves.push(wave);
  }

  const centerCell = board.get(hexKey(0, 0));
  const puppyFell = !centerCell || !centerCell.standing;

  return {
    ok: true,
    knockedKey: key,
    waves,
    allFallen,
    puppyFell,
  };
}

/**
 * Simulate knocking a block without mutating the live board.
 */
export function simulateKnock(board, key) {
  const copy = cloneBoard(board);
  return knockBlock(copy, key);
}

/**
 * Return all valid knockable keys (all standing non-center blocks).
 */
export function getValidMoves(board) {
  const keys = [];
  for (const cell of board.values()) {
    if (cell.standing && !cell.isCenter) {
      keys.push(cell.key);
    }
  }
  return keys;
}

/**
 * Fast short-circuit check: returns true as soon as any single safe non-lethal move exists.
 */
export function hasAnySafeMove(board) {
  for (const cell of board.values()) {
    if (cell.standing && !cell.isCenter) {
      if (!simulateKnock(board, cell.key).puppyFell) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Analyze structural stability (0..100) and per-block mechanical stress (0..1)
 * directly from 2D force-closure margins and load-bearing criticality.
 */
export function analyzeBoardStability(board, { includeStress = true } = {}) {
  const center = board.get(hexKey(0, 0));
  const standingCells = [...board.values()].filter((c) => c.standing);

  if (!center || !center.standing) {
    return {
      stability: 0,
      status: 'collapsed',
      centerNeighbors: 0,
      safeMoveCount: 0,
      lethalMoveCount: 0,
      standingCount: standingCells.length,
      blockStress: new Map(),
    };
  }

  const centerNbs = getStandingNeighbors(board, 0, 0);
  const knockable = standingCells.filter((c) => !c.isCenter);

  let safeMoveCount = 0;
  let lethalMoveCount = 0;
  for (const cell of knockable) {
    if (simulateKnock(board, cell.key).puppyFell) lethalMoveCount++;
    else safeMoveCount++;
  }

  const safeRatio = knockable.length > 0 ? safeMoveCount / knockable.length : 0;
  const centerPinchAxes = countOpposingPairs(getSupportAngles(board, 0, 0));
  const centerRedundancy = Math.min(1, (centerNbs.length / 6) * 0.65 + (centerPinchAxes / 3) * 0.35);
  const densityScore = Math.min(1, knockable.length / 36);

  let raw = (safeRatio * 0.55 + centerRedundancy * 0.30 + densityScore * 0.15) * 100;

  if (safeMoveCount === 0) raw = 5;
  else if (safeMoveCount <= 2) raw = Math.min(raw, 22);
  else if (safeMoveCount <= 5) raw = Math.min(raw, 38);
  else if (lethalMoveCount >= 3) raw = Math.min(raw, 62);

  const stability = Math.max(5, Math.min(100, Math.round(raw)));
  let status = 'safe';
  if (stability <= 35) status = 'danger';
  else if (stability <= 68) status = 'warning';

  const blockStress = new Map();
  if (includeStress) {
    for (const cell of standingCells) {
      const angles = getSupportAngles(board, cell.q, cell.r);
      const gap = maxAngularGap(angles);
      const opposingPairs = countOpposingPairs(angles);

      if (cell.isCenter) {
        blockStress.set(cell.key, (100 - stability) / 100);
      } else if (angles.length <= 2 || (gap >= 179.9 && opposingPairs <= 1 && angles.length <= 3)) {
        blockStress.set(cell.key, 0.85);
      } else if (angles.length === 3) {
        blockStress.set(cell.key, 0.62);
      } else if (angles.length === 4) {
        blockStress.set(cell.key, 0.25);
      } else {
        blockStress.set(cell.key, 0);
      }
    }
  }

  return {
    stability,
    status,
    centerNeighbors: centerNbs.length,
    safeMoveCount,
    lethalMoveCount,
    standingCount: standingCells.length,
    blockStress,
  };
}

function countOpposingPairs(angles) {
  const set = new Set(angles);
  let pairs = 0;
  if (set.has(30) && set.has(210)) pairs++;
  if (set.has(90) && set.has(270)) pairs++;
  if (set.has(150) && set.has(330)) pairs++;
  return pairs;
}

/**
 * Choose a move for an AI player using fast force-closure simulation.
 * - Uses short-circuit `hasAnySafeMove` to detect winning 1-ply traps without redundant O(N^2) stress maps.
 * - Smart AI always takes guaranteed checkmate traps (never dilutes them via top-N random sampling).
 */
export function chooseAIMove(board, difficulty = 'smart', rng = Math.random) {
  const keys = getValidMoves(board);
  if (keys.length === 0) return null;

  const safeMoves = [];
  for (const key of keys) {
    const afterBoard = cloneBoard(board);
    const sim = knockBlock(afterBoard, key);
    if (sim.puppyFell) continue;

    if (difficulty === 'casual') {
      safeMoves.push({ key, score: 100 });
      continue;
    }

    // Fast short-circuit trap check: if opponent has ZERO safe moves after this knock, it's an instant win!
    const isWinningTrap = !hasAnySafeMove(afterBoard);
    const remaining = getValidMoves(afterBoard).length;
    const cascadeBonus = Math.min(sim.allFallen.length - 1, 4) * 3;
    const pressureBonus = Math.max(0, 36 - remaining) * 0.4;
    const score = (isWinningTrap ? 1000 : 100) + cascadeBonus + pressureBonus + rng() * 6;

    safeMoves.push({ key, score });
  }

  if (safeMoves.length === 0) {
    return keys[Math.floor(rng() * keys.length)];
  }

  if (difficulty === 'casual') {
    return safeMoves[Math.floor(rng() * safeMoves.length)].key;
  }

  safeMoves.sort((a, b) => b.score - a.score);
  const bestScore = safeMoves[0].score;
  // Only randomize among truly equivalent top-tier moves so winning traps are never diluted
  const bestTier = safeMoves.filter((m) => bestScore - m.score <= 12);
  return bestTier[Math.floor(rng() * bestTier.length)].key;
}
