/**
 * Mini Trap Game — Hexagonal Structural Physics & Board Engine
 *
 * Flat-top axial hex grid of radius 3 (37 hexes total: 1 center + 6 + 12 + 18).
 * Models friction-pinch stability, frame-anchor connectivity, cantilever tipping,
 * cascade collapses, and AI move evaluation.
 */

export const BOARD_RADIUS = 3;

export const HEX_DIRECTIONS = [
  { q: 1, r: 0 },   // 30 deg (down-right)
  { q: 0, r: 1 },   // 90 deg (down)
  { q: -1, r: 1 },  // 150 deg (down-left)
  { q: -1, r: 0 },  // 210 deg (up-left)
  { q: 0, r: -1 },  // 270 deg (up)
  { q: 1, r: -1 },  // 330 deg (up-right)
];

const SQRT3 = Math.sqrt(3);

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function hexRing(q, r) {
  const s = -q - r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
}

export function isOuterRing(q, r) {
  return hexRing(q, r) === BOARD_RADIUS;
}

export function isCenter(q, r) {
  return q === 0 && r === 0;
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
 * Polar angle in degrees [0, 360) of a hex relative to center (0,0).
 */
export function hexAngleDeg(q, r) {
  const { x, y } = hexToPlane(q, r);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/**
 * Compute maximum angular gap (in degrees) between sorted angles on a 360° circle.
 */
export function maxAngularGap(anglesDeg) {
  if (anglesDeg.length === 0) return 360;
  if (anglesDeg.length === 1) return 360;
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
 * Center (0,0) is always 'white' to match the classic tabletop look.
 * Remaining 36 blocks: 18 pink + 18 white, shuffled cleanly with optional seed.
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

  // Assign 18 pink and 18 white across the 36 non-center hexes.
  // Use a mildly balanced shuffle so pink & white feel well-mixed like the box art.
  const colors = [
    ...Array(18).fill('pink'),
    ...Array(18).fill('white'),
  ];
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
 * Clone a board Map deeply enough for simulation / AI lookahead.
 */
export function cloneBoard(board) {
  const copy = new Map();
  for (const [key, cell] of board.entries()) {
    copy.set(key, { ...cell });
  }
  return copy;
}

/**
 * Return standing neighbor cells for a given cell.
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
 * Find connected components among all standing blocks.
 */
function getConnectedComponents(board) {
  const visited = new Set();
  const components = [];

  for (const cell of board.values()) {
    if (!cell.standing || visited.has(cell.key)) continue;
    const comp = [];
    const queue = [cell];
    visited.add(cell.key);
    while (queue.length > 0) {
      const curr = queue.shift();
      comp.push(curr);
      for (const nb of getStandingNeighbors(board, curr.q, curr.r)) {
        if (!visited.has(nb.key)) {
          visited.add(nb.key);
          queue.push(nb);
        }
      }
    }
    components.push(comp);
  }

  return components;
}

/**
 * Evaluate one wave of unstable blocks that must fall under current board state.
 * Rules:
 * 1. Any non-outer block with < 2 standing neighbors loses friction pinch -> falls.
 * 2. Center block (holding the puppy) falls if its Ring-1 neighbors are < 2 OR
 *    all lie on one side (max angular gap > 240.1 deg, e.g. 2 adjacent neighbors 60° apart).
 * 3. Any connected component with 0 outer-ring frame anchors -> entire island falls.
 * 4. The component holding center (0,0) must have >= 2 outer-ring anchors spanning
 *    across the center (max angular gap <= 255.1 deg); otherwise the puppy's weight
 *    cantilevers and tips the center block!
 */
function findUnstableBlocks(board) {
  const unstable = new Set();

  // Rule 1 & 2: Local friction & center weight balance
  for (const cell of board.values()) {
    if (!cell.standing) continue;
    const neighbors = getStandingNeighbors(board, cell.q, cell.r);

    if (cell.isCenter) {
      if (neighbors.length < 2) {
        unstable.add(cell.key);
      } else {
        const angles = neighbors.map((nb) => hexAngleDeg(nb.q, nb.r));
        if (maxAngularGap(angles) > 240.1) {
          unstable.add(cell.key);
        }
      }
    } else if (!cell.isOuter) {
      if (neighbors.length < 2) {
        unstable.add(cell.key);
      }
    }
  }

  // Rule 3 & 4: Frame connectivity & cantilever leverage for center
  const components = getConnectedComponents(board);
  for (const comp of components) {
    const outerAnchors = comp.filter((c) => c.isOuter);
    if (outerAnchors.length === 0) {
      for (const c of comp) {
        unstable.add(c.key);
      }
      continue;
    }

    const centerCell = comp.find((c) => c.isCenter);
    if (centerCell) {
      if (outerAnchors.length < 2) {
        unstable.add(centerCell.key);
      } else {
        const anchorAngles = outerAnchors.map((a) => hexAngleDeg(a.q, a.r));
        if (maxAngularGap(anchorAngles) > 255.1) {
          unstable.add(centerCell.key);
        }
      }
    }
  }

  return unstable;
}

/**
 * Knock out a specific block (cannot knock center directly unless allowCenter is true)
 * and resolve all cascading structural collapses wave by wave.
 *
 * Returns {
 *   ok: boolean,
 *   reason?: string,
 *   knockedKey: string,
 *   waves: string[][],     // wave[0] = [knockedKey], wave[1..] = cascading collapses
 *   allFallen: string[],
 *   puppyFell: boolean,
 * }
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

  // Iteratively settle cascading collapses
  for (let guard = 0; guard < 40; guard++) {
    const unstable = findUnstableBlocks(board);
    if (unstable.size === 0) break;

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
 * Return all valid knockable keys for a given required color ('pink' | 'white' | 'any').
 * If a specific color is requested but none remain standing (excluding center),
 * falls back automatically to 'any' with fallbackUsed = true so gameplay never softlocks.
 */
export function getValidMoves(board, requiredColor = 'any') {
  const allKnockable = [];
  for (const cell of board.values()) {
    if (cell.standing && !cell.isCenter) {
      allKnockable.push(cell);
    }
  }

  if (requiredColor === 'any') {
    return {
      keys: allKnockable.map((c) => c.key),
      effectiveColor: 'any',
      fallbackUsed: false,
    };
  }

  const matching = allKnockable.filter((c) => c.color === requiredColor);
  if (matching.length > 0) {
    return {
      keys: matching.map((c) => c.key),
      effectiveColor: requiredColor,
      fallbackUsed: false,
    };
  }

  // Automatic no-softlock fallback
  return {
    keys: allKnockable.map((c) => c.key),
    effectiveColor: 'any',
    fallbackUsed: allKnockable.length > 0,
  };
}

/**
 * Compute overall structural stability (0..100) for the center block holding the puppy,
 * plus per-block stress levels (0..1) for subtle visual feedback.
 */
export function analyzeBoardStability(board) {
  const center = board.get(hexKey(0, 0));
  if (!center || !center.standing) {
    return {
      stability: 0,
      status: 'collapsed',
      centerNeighbors: 0,
      anchorCount: 0,
      standingCount: [...board.values()].filter((c) => c.standing).length,
      blockStress: new Map(),
    };
  }

  const standingCells = [...board.values()].filter((c) => c.standing);
  const centerNbs = getStandingNeighbors(board, 0, 0);
  const centerAngles = centerNbs.map((nb) => hexAngleDeg(nb.q, nb.r));
  const centerGap = maxAngularGap(centerAngles);

  // Connected component containing center
  const components = getConnectedComponents(board);
  const centerComp = components.find((comp) => comp.some((c) => c.isCenter)) || [];
  const anchors = centerComp.filter((c) => c.isOuter);
  const anchorAngles = anchors.map((a) => hexAngleDeg(a.q, a.r));
  const anchorGap = maxAngularGap(anchorAngles);

  // Scoring components (0..1 each)
  const nbScore = Math.min(1, centerNbs.length / 6);
  const nbBalance = Math.max(0, Math.min(1, (250 - centerGap) / 190));
  const anchorScore = Math.min(1, anchors.length / 10);
  const anchorBalance = Math.max(0, Math.min(1, (265 - anchorGap) / 245));
  const densityScore = Math.min(1, (standingCells.length - 1) / 36);

  let raw = (
    nbScore * 0.30 +
    nbBalance * 0.25 +
    anchorScore * 0.15 +
    anchorBalance * 0.15 +
    densityScore * 0.15
  ) * 100;

  // Penalize critically when only 2 center neighbors remain or <= 3 outer anchors
  if (centerNbs.length <= 2) raw = Math.min(raw, 32);
  if (anchors.length <= 3) raw = Math.min(raw, 28);
  if (centerGap >= 235) raw = Math.min(raw, 24);

  const stability = Math.max(5, Math.min(100, Math.round(raw)));
  let status = 'safe';
  if (stability <= 35) status = 'danger';
  else if (stability <= 68) status = 'warning';

  // Per-block stress (0..1)
  const blockStress = new Map();
  for (const cell of standingCells) {
    const nbs = getStandingNeighbors(board, cell.q, cell.r).length;
    if (cell.isCenter) {
      blockStress.set(cell.key, (100 - stability) / 100);
    } else if (cell.isOuter) {
      blockStress.set(cell.key, nbs <= 1 ? 0.55 : nbs === 2 ? 0.2 : 0);
    } else {
      blockStress.set(cell.key, nbs <= 2 ? 0.85 : nbs === 3 ? 0.38 : 0.08);
    }
  }

  return {
    stability,
    status,
    centerNeighbors: centerNbs.length,
    anchorCount: anchors.length,
    standingCount: standingCells.length,
    blockStress,
  };
}

/**
 * Choose a move for an AI player.
 * - 'smart': avoids lethal moves, prefers moves that keep itself safe while
 *   making the board tighter for the next player (small controlled collapses, outer/mid erosion).
 * - 'casual': avoids obvious lethal moves 75% of the time, otherwise picks playfully.
 */
export function chooseAIMove(board, requiredColor = 'any', difficulty = 'smart', rng = Math.random) {
  const { keys } = getValidMoves(board, requiredColor);
  if (keys.length === 0) return null;

  const evaluated = keys.map((key) => {
    const sim = simulateKnock(board, key);
    const cell = board.get(key);
    let score = 0;

    if (sim.puppyFell) {
      score = -10000;
    } else {
      // Safe move!
      const afterBoard = cloneBoard(board);
      knockBlock(afterBoard, key);
      const { stability } = analyzeBoardStability(afterBoard);

      // Smart AI prefers safe moves that gradually tighten tension without triggering huge uncontrolled drops
      const cascadePenalty = (sim.allFallen.length - 1) * 4;
      const ringBonus = cell.isOuter ? 10 : cell.ring === 2 ? 6 : 2;
      // Slight preference to lower stability moderately (putting pressure on next player)
      const pressureBonus = (100 - stability) * 0.25;
      score = 100 + ringBonus + pressureBonus - cascadePenalty + rng() * 8;
    }

    return { key, score, lethal: sim.puppyFell };
  });

  const safeMoves = evaluated.filter((m) => !m.lethal);
  if (safeMoves.length === 0) {
    // All moves are lethal — pick randomly
    return evaluated[Math.floor(rng() * evaluated.length)].key;
  }

  if (difficulty === 'casual') {
    // Casual AI picks any safe move randomly (fun for kids & family)
    return safeMoves[Math.floor(rng() * safeMoves.length)].key;
  }

  safeMoves.sort((a, b) => b.score - a.score);
  const topN = Math.min(3, safeMoves.length);
  return safeMoves[Math.floor(rng() * topN)].key;
}
