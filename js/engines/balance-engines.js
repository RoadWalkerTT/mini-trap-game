/**
 * Pure Physics & Logic Engines for Category 1: 抽積木／物理平衡類
 * 1. Jenga (疊疊樂) — 3D layer Center-of-Mass & support-polygon stability
 * 2. Noah's Ark (諾亞方舟) — Rocking boat buoyancy + rotational torque + slip threshold
 * 3. Arbos Apfel (搖搖蘋果樹) — Inverted-pendulum rocking trunk + multi-height branch moments
 * 4. Rhino Hero (超級犀牛) — Card skyscraper eccentric load + Rhino Hero elevation sway
 */

/* ============================================================================
 * 1. JENGA (疊疊樂)
 * ============================================================================ */

export function createJengaState(initialLayers = 12) {
  const layers = [];
  for (let i = 0; i < initialLayers; i++) {
    layers.push({
      level: i,
      axis: i % 2 === 0 ? 'x' : 'y', // alternating orientation
      slots: [true, true, true],     // slot positions: -1 (left), 0 (center), +1 (right)
    });
  }
  return {
    layers,
    topRow: { axis: initialLayers % 2 === 0 ? 'x' : 'y', slots: [false, false, false] },
    collapsed: false,
    collapseLayer: -1,
    collapseDir: 1,
    swayAngle: 0,
    pulledCount: 0,
  };
}

function getAllJengaLayers(state) {
  const hasTop = state.topRow.slots.some(Boolean);
  return hasTop ? [...state.layers, { level: state.layers.length, ...state.topRow }] : state.layers;
}

/**
 * Evaluate cumulative center of mass above every layer L.
 * If COM above layer L falls outside the remaining blocks' support span on layer L
 * (or layer L has 0 blocks), the tower topples!
 */
export function evaluateJengaStability(state) {
  const all = getAllJengaLayers(state);
  let maxEccentricity = 0;
  let criticalLayer = -1;
  let collapseDir = 1;

  for (let l = 0; l < all.length - 1; l++) {
    const layer = all[l];
    const present = [];
    for (let s = 0; s < 3; s++) {
      if (layer.slots[s]) present.push(s - 1); // -1, 0, +1
    }

    if (present.length === 0) {
      return { stable: false, stability: 0, status: 'collapsed', collapseLayer: l, collapseDir: 1, sway: 1 };
    }

    // Support interval along layer.axis: each block spans [pos - 0.5, pos + 0.5]
    // Slightly tightened physical margin (0.44) accounts for wood tolerance and pull friction.
    const minSupp = Math.min(...present) - 0.44;
    const maxSupp = Math.max(...present) + 0.44;

    // Cumulative COM of all layers strictly above layer l along layer.axis
    let sumMass = 0;
    let sumAxisPos = 0;
    for (let u = l + 1; u < all.length; u++) {
      const upper = all[u];
      for (let s = 0; s < 3; s++) {
        if (!upper.slots[s]) continue;
        sumMass += 1;
        // Blocks parallel to layer.axis are centered at (s - 1); perpendicular blocks center at 0
        const pos = upper.axis === layer.axis ? (s - 1) : 0;
        sumAxisPos += pos;
      }
    }

    if (sumMass === 0) continue;
    const com = sumAxisPos / sumMass;
    const center = (minSupp + maxSupp) / 2;
    const halfSpan = Math.max(0.05, (maxSupp - minSupp) / 2);

    // Also penalize single-side edge block holding heavy weight above (tipping hazard!)
    const isSingleEdge = present.length === 1 && present[0] !== 0;
    const effectiveHalfSpan = isSingleEdge ? halfSpan * 0.55 : halfSpan;
    const distFromCenter = Math.abs(com - center);
    const ecc = distFromCenter / effectiveHalfSpan;

    if (com < minSupp || com > maxSupp || ecc >= 1.0) {
      return {
        stable: false,
        stability: 0,
        status: 'collapsed',
        collapseLayer: l,
        collapseDir: com >= center ? 1 : -1,
        sway: 1,
      };
    }

    // Extra structural stress when only 1 block remains in a low/mid load-bearing layer
    const loadStress = present.length === 1 ? 0.35 + (all.length - l) * 0.025 : present.length === 2 ? 0.14 : 0;
    const combined = Math.min(0.96, Math.max(ecc, loadStress));
    if (combined > maxEccentricity) {
      maxEccentricity = combined;
      criticalLayer = l;
      collapseDir = com >= center ? 1 : -1;
    }
  }

  const stability = Math.max(8, Math.min(100, Math.round((1 - maxEccentricity * 0.88) * 100)));
  const status = stability <= 35 ? 'danger' : stability <= 68 ? 'warning' : 'safe';
  return {
    stable: true,
    stability,
    status,
    collapseLayer: criticalLayer,
    collapseDir,
    sway: maxEccentricity,
  };
}

/** Pullable blocks: any block strictly below the highest completed layer */
export function getValidJengaPulls(state) {
  if (state.collapsed) return [];
  const pulls = [];
  // Standard Jenga rule: cannot pull from the top-most completed layer or incomplete topRow
  const maxPullLevel = state.layers.length - 2;
  for (let l = 0; l <= maxPullLevel; l++) {
    for (let s = 0; s < 3; s++) {
      if (state.layers[l].slots[s]) {
        pulls.push({ level: l, slot: s });
      }
    }
  }
  return pulls;
}

export function cloneJengaState(state) {
  return {
    ...state,
    layers: state.layers.map((l) => ({ ...l, slots: [...l.slots] })),
    topRow: { ...state.topRow, slots: [...state.topRow.slots] },
  };
}

/**
 * Pull block (level, slot) and stack it onto the top row (balancing automatically to next open slot).
 */
export function pullJengaBlock(state, level, slot, stackSlot = null) {
  if (state.collapsed) return { ok: false, reason: 'collapsed' };
  if (level < 0 || level > state.layers.length - 2) return { ok: false, reason: 'top_protected' };
  if (!state.layers[level].slots[slot]) return { ok: false, reason: 'empty_slot' };

  state.layers[level].slots[slot] = false;
  state.pulledCount++;

  // Step 1: Check stability immediately upon extraction (before placing on top!)
  const midEval = evaluateJengaStability(state);
  if (!midEval.stable) {
    state.collapsed = true;
    state.collapseLayer = midEval.collapseLayer;
    state.collapseDir = midEval.collapseDir;
    state.swayAngle = midEval.collapseDir * 0.65;
    return { ok: true, collapsed: true, evaluation: midEval, placedSlot: null };
  }

  // Step 2: Stack onto topRow (choose center first or requested open slot)
  let targetSlot = stackSlot;
  if (targetSlot === null || state.topRow.slots[targetSlot]) {
    const preferredOrder = [1, 0, 2];
    targetSlot = preferredOrder.find((idx) => !state.topRow.slots[idx]);
  }
  state.topRow.slots[targetSlot] = true;

  // Promote completed topRow into layers
  if (state.topRow.slots.every(Boolean)) {
    state.layers.push({
      level: state.layers.length,
      axis: state.topRow.axis,
      slots: [true, true, true],
    });
    state.topRow = {
      axis: state.layers.length % 2 === 0 ? 'x' : 'y',
      slots: [false, false, false],
    };
  }

  const finalEval = evaluateJengaStability(state);
  if (!finalEval.stable) {
    state.collapsed = true;
    state.collapseLayer = finalEval.collapseLayer;
    state.collapseDir = finalEval.collapseDir;
    state.swayAngle = finalEval.collapseDir * 0.65;
    return { ok: true, collapsed: true, evaluation: finalEval, placedSlot: targetSlot };
  }

  state.swayAngle = finalEval.collapseDir * finalEval.sway * 0.08;
  return { ok: true, collapsed: false, evaluation: finalEval, placedSlot: targetSlot };
}

export function chooseJengaAIMove(state, difficulty = 'smart', rng = Math.random) {
  const pulls = getValidJengaPulls(state);
  if (pulls.length === 0) return null;

  const safe = [];
  for (const p of pulls) {
    const sim = cloneJengaState(state);
    const res = pullJengaBlock(sim, p.level, p.slot);
    if (!res.collapsed) {
      safe.push({ ...p, stability: res.evaluation.stability });
    }
  }

  if (safe.length === 0) return pulls[Math.floor(rng() * pulls.length)];
  if (difficulty === 'casual') return safe[Math.floor(rng() * safe.length)];

  // Smart AI prefers safe pulls that keep itself safe while gradually tightening tension
  safe.sort((a, b) => b.stability - a.stability);
  const topN = Math.min(4, safe.length);
  return safe[Math.floor(rng() * topN)];
}

/* ============================================================================
 * 2. NOAH'S ARK (諾亞方舟)
 * ============================================================================ */

export const ARK_ANIMALS = [
  { id: 'elephant', name: '大象', weight: 4.2, color: '#94A3B8', size: 28 },
  { id: 'hippo', name: '河馬', weight: 3.7, color: '#A78BFA', size: 25 },
  { id: 'giraffe', name: '長頸鹿', weight: 3.0, color: '#FBBF24', size: 24 },
  { id: 'lion', name: '獅子', weight: 2.6, color: '#F97316', size: 22 },
  { id: 'panda', name: '熊貓', weight: 2.2, color: '#334155', size: 21 },
  { id: 'zebra', name: '斑馬', weight: 1.9, color: '#64748B', size: 20 },
  { id: 'penguin', name: '企鵝', weight: 1.4, color: '#38BDF8', size: 18 },
  { id: 'bunny', name: '小兔', weight: 1.0, color: '#F472B6', size: 16 },
];

export function createArkState(rng = Math.random) {
  const deck = [];
  // 2 copies of each animal (16 cards), shuffled
  for (let rep = 0; rep < 2; rep++) {
    for (const a of ARK_ANIMALS) deck.push({ ...a });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  return {
    deck,
    currentCard: deck.pop(),
    placed: [],          // { ...animal, x: -1..+1, stackY: number }
    tiltRad: 0,          // equilibrium tilt in radians
    maxSafeRad: 0.44,    // ~25.2 deg tipping limit
    spilled: false,
    spillSide: 1,
  };
}

export function evaluateArkPhysics(placed, maxSafeRad = 0.44) {
  let torque = 0;
  let totalWeight = 0;

  for (const item of placed) {
    // Higher stacked animals slightly amplify instability torque
    const heightBoost = 1 + item.stackY * 0.14;
    torque += item.weight * item.x * heightBoost;
    totalWeight += item.weight;
  }

  // Buoyancy restoring stiffness softens slightly as the ark gets heavier
  const restoringK = Math.max(4.4, 8.8 - totalWeight * 0.11);
  const tiltRad = Math.atan(torque / restoringK);
  const absTilt = Math.abs(tiltRad);
  const spilled = absTilt >= maxSafeRad;

  const stability = spilled
    ? 0
    : Math.max(6, Math.min(100, Math.round((1 - absTilt / maxSafeRad) * 100)));
  const status = spilled ? 'collapsed' : stability <= 35 ? 'danger' : stability <= 68 ? 'warning' : 'safe';

  return {
    torque,
    totalWeight,
    tiltRad,
    spilled,
    spillSide: tiltRad >= 0 ? 1 : -1,
    stability,
    status,
  };
}

export function placeArkAnimal(state, normalizedX) {
  if (state.spilled || !state.currentCard) return { ok: false, reason: 'no_card' };
  const x = Math.max(-0.92, Math.min(0.92, normalizedX));

  // Stack vertically if placed right on top of existing nearby animal
  let stackY = 0;
  for (const p of state.placed) {
    if (Math.abs(p.x - x) < 0.16) {
      stackY = Math.max(stackY, p.stackY + 1);
    }
  }

  const placedItem = { ...state.currentCard, x, stackY };
  state.placed.push(placedItem);

  const phys = evaluateArkPhysics(state.placed, state.maxSafeRad);
  state.tiltRad = phys.tiltRad;

  if (phys.spilled) {
    state.spilled = true;
    state.spillSide = phys.spillSide;
    return { ok: true, spilled: true, item: placedItem, physics: phys, deckEmpty: false };
  }

  // Draw next card (if deck empty, reshuffle fresh wave so party game stays continuous or declare draw-victory)
  if (state.deck.length === 0) {
    state.currentCard = null;
    return { ok: true, spilled: false, item: placedItem, physics: phys, deckEmpty: true };
  }

  state.currentCard = state.deck.pop();
  return { ok: true, spilled: false, item: placedItem, physics: phys, deckEmpty: false };
}

export function chooseArkAIMove(state, difficulty = 'smart', rng = Math.random) {
  if (!state.currentCard) return 0;
  const candidates = [];
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.11;
    let stackY = 0;
    for (const p of state.placed) {
      if (Math.abs(p.x - x) < 0.16) stackY = Math.max(stackY, p.stackY + 1);
    }
    const phys = evaluateArkPhysics([...state.placed, { ...state.currentCard, x, stackY }], state.maxSafeRad);
    candidates.push({ x, spilled: phys.spilled, absTilt: Math.abs(phys.tiltRad) });
  }

  const safe = candidates.filter((c) => !c.spilled);
  if (safe.length === 0) return candidates[0].x;
  if (difficulty === 'casual') {
    return safe[Math.floor(rng() * safe.length)].x;
  }
  safe.sort((a, b) => a.absTilt - b.absTilt);
  return safe[Math.floor(rng() * Math.min(2, safe.length))].x;
}

/* ============================================================================
 * 3. ARBOS APFEL (搖搖蘋果樹)
 * ============================================================================ */

export function createAppleTreeState() {
  // 14 branch sockets at varying horizontal arms (x: -1..+1) and heights (y: 0.35..1.05)
  const sockets = [
    { id: 0, x: -0.92, y: 0.42, item: null },
    { id: 1, x: -0.48, y: 0.48, item: null },
    { id: 2, x: 0.48, y: 0.48, item: null },
    { id: 3, x: 0.92, y: 0.42, item: null },
    { id: 4, x: -0.82, y: 0.70, item: null },
    { id: 5, x: -0.34, y: 0.74, item: null },
    { id: 6, x: 0.34, y: 0.74, item: null },
    { id: 7, x: 0.82, y: 0.70, item: null },
    { id: 8, x: -0.64, y: 0.94, item: null },
    { id: 9, x: -0.20, y: 0.98, item: null },
    { id: 10, x: 0.20, y: 0.98, item: null },
    { id: 11, x: 0.64, y: 0.94, item: null },
    { id: 12, x: -0.36, y: 1.14, item: null },
    { id: 13, x: 0.36, y: 1.14, item: null },
  ];

  return {
    sockets,
    selectedPiece: 'apple', // 'apple' (weight 2.3) | 'leaf' (weight 1.0)
    tiltRad: 0,
    maxSafeRad: 0.40,       // ~23 deg rocking tree limit
    collapsed: false,
    fallSide: 1,
    placedCount: 0,
  };
}

/**
 * Inverted-pendulum tree equilibrium:
 * Higher sockets increase gravitational overturning moment proportional to y * sin(theta).
 */
export function evaluateTreePhysics(sockets, maxSafeRad = 0.40) {
  let lateralMoment = 0;
  let verticalLoad = 0;

  for (const s of sockets) {
    if (!s.item) continue;
    const w = s.item.weight;
    lateralMoment += w * s.x * (0.85 + s.y * 0.45);
    verticalLoad += w * s.y;
  }

  // Inverted pendulum reduces effective restoring stiffness as high canopy weight rises!
  const effectiveK = Math.max(2.6, 8.2 - verticalLoad * 0.26);
  const tiltRad = Math.atan(lateralMoment / effectiveK);
  const absTilt = Math.abs(tiltRad);
  const collapsed = absTilt >= maxSafeRad;

  const stability = collapsed
    ? 0
    : Math.max(6, Math.min(100, Math.round((1 - absTilt / maxSafeRad) * 100)));
  const status = collapsed ? 'collapsed' : stability <= 35 ? 'danger' : stability <= 68 ? 'warning' : 'safe';

  return {
    lateralMoment,
    verticalLoad,
    tiltRad,
    collapsed,
    fallSide: tiltRad >= 0 ? 1 : -1,
    stability,
    status,
  };
}

export function placeTreePiece(state, socketId, pieceType = state.selectedPiece) {
  if (state.collapsed) return { ok: false, reason: 'collapsed' };
  const socket = state.sockets.find((s) => s.id === socketId);
  if (!socket) return { ok: false, reason: 'not_found' };
  if (socket.item) return { ok: false, reason: 'occupied' };

  const isApple = pieceType === 'apple';
  socket.item = {
    type: isApple ? 'apple' : 'leaf',
    weight: isApple ? 2.3 : 1.0,
    label: isApple ? '蘋果' : '樹葉',
  };
  state.placedCount++;

  const phys = evaluateTreePhysics(state.sockets, state.maxSafeRad);
  state.tiltRad = phys.tiltRad;
  if (phys.collapsed) {
    state.collapsed = true;
    state.fallSide = phys.fallSide;
  }

  return {
    ok: true,
    collapsed: phys.collapsed,
    allFilled: state.sockets.every((s) => s.item !== null),
    piece: socket.item,
    physics: phys,
  };
}

export function chooseTreeAIMove(state, difficulty = 'smart', rng = Math.random) {
  const open = state.sockets.filter((s) => !s.item);
  if (open.length === 0) return null;

  const options = [];
  for (const s of open) {
    for (const pieceType of ['apple', 'leaf']) {
      const simSockets = state.sockets.map((x) =>
        x.id === s.id
          ? { ...x, item: { type: pieceType, weight: pieceType === 'apple' ? 2.3 : 1.0 } }
          : x
      );
      const phys = evaluateTreePhysics(simSockets, state.maxSafeRad);
      options.push({ socketId: s.id, pieceType, collapsed: phys.collapsed, absTilt: Math.abs(phys.tiltRad) });
    }
  }

  const safe = options.filter((o) => !o.collapsed);
  if (safe.length === 0) return options[0];
  if (difficulty === 'casual') return safe[Math.floor(rng() * safe.length)];
  safe.sort((a, b) => a.absTilt - b.absTilt);
  return safe[Math.floor(rng() * Math.min(3, safe.length))];
}

/* ============================================================================
 * 4. RHINO HERO (超級犀牛)
 * ============================================================================ */

const RHINO_ROOF_TYPES = [
  { id: 'normal', label: '標準屋頂', moveRhino: false, wallCount: 2 },
  { id: 'rhino', label: '犀牛攀爬！', moveRhino: true, wallCount: 2 },
  { id: 'pillar', label: '單柱窄樓', moveRhino: false, wallCount: 1 },
  { id: 'rhino-pillar', label: '犀牛單柱！', moveRhino: true, wallCount: 1 },
];

export function createRhinoState(rng = Math.random) {
  return {
    floors: [
      { level: 0, offsetX: 0, supportWidth: 1.0, wallType: 2, hasRhino: true },
    ],
    rhinoFloor: 0,
    nextCard: _drawRhinoCard(rng),
    sway: 0,
    collapsed: false,
    collapseDir: 1,
    rng,
  };
}

function _drawRhinoCard(rng) {
  const r = rng();
  if (r < 0.35) return { ...RHINO_ROOF_TYPES[0] };
  if (r < 0.68) return { ...RHINO_ROOF_TYPES[1] };
  if (r < 0.88) return { ...RHINO_ROOF_TYPES[2] };
  return { ...RHINO_ROOF_TYPES[3] };
}

/**
 * Evaluate multi-story card tower sway & eccentric stability.
 * Height amplifies cumulative sway; narrow 1-wall pillars and elevated Rhino mass increase overturning risk.
 */
export function evaluateRhinoTower(floors, rhinoFloor) {
  let moment = 0;
  let weight = 0;
  const height = floors.length;

  for (let i = 1; i < floors.length; i++) {
    const f = floors[i];
    const m = f.level === rhinoFloor ? 3.2 : 1.0;
    // Higher floors have larger lever amplification
    moment += m * f.offsetX * (1 + i * 0.22);
    weight += m;
  }

  // Narrowest wall below the top acts as structural bottleneck
  let minSupport = 1.0;
  for (let i = 1; i < floors.length; i++) {
    minSupport = Math.min(minSupport, floors[i].supportWidth);
  }

  const heightInstability = Math.max(0, (height - 2) * 0.045);
  const lateralStress = Math.abs(moment) / (2.35 * minSupport);
  const totalStress = lateralStress + heightInstability * (0.4 + Math.abs(moment) * 0.35);

  const collapsed = totalStress >= 1.0;
  const stability = collapsed
    ? 0
    : Math.max(6, Math.min(100, Math.round((1 - totalStress) * 100)));
  const status = collapsed ? 'collapsed' : stability <= 35 ? 'danger' : stability <= 68 ? 'warning' : 'safe';

  return {
    moment,
    totalStress,
    collapsed,
    collapseDir: moment >= 0 ? 1 : -1,
    stability,
    status,
  };
}

/**
 * Add a new floor with placement choice `slotOffset` in {-0.55 (left), 0 (center), +0.55 (right)}.
 */
export function buildRhinoFloor(state, slotOffset) {
  if (state.collapsed) return { ok: false, reason: 'collapsed' };
  const card = state.nextCard;
  const prev = state.floors[state.floors.length - 1];

  // Slight human hand tremor increases with height
  const tremor = (state.rng() - 0.5) * (0.04 + state.floors.length * 0.012);
  const clampedDelta = Math.max(-0.6, Math.min(0.6, slotOffset));
  const newOffsetX = prev.offsetX * 0.65 + clampedDelta * 0.42 + tremor;
  const supportWidth = card.wallCount === 1 ? 0.58 : 0.92;

  const newLevel = state.floors.length;
  const newFloor = {
    level: newLevel,
    offsetX: newOffsetX,
    supportWidth,
    wallType: card.wallCount,
    hasRhino: card.moveRhino,
  };

  if (card.moveRhino) {
    state.floors.forEach((f) => { f.hasRhino = false; });
    state.rhinoFloor = newLevel;
  }
  state.floors.push(newFloor);

  const evalRes = evaluateRhinoTower(state.floors, state.rhinoFloor);
  state.sway = evalRes.totalStress * (evalRes.collapseDir || 1);

  if (evalRes.collapsed) {
    state.collapsed = true;
    state.collapseDir = evalRes.collapseDir;
    return { ok: true, collapsed: true, card, floor: newFloor, evaluation: evalRes };
  }

  state.nextCard = _drawRhinoCard(state.rng);
  return { ok: true, collapsed: false, card, floor: newFloor, evaluation: evalRes };
}

export function chooseRhinoAIMove(state, difficulty = 'smart', rng = Math.random) {
  const slots = [-0.5, 0, 0.5];
  const scored = slots.map((offset) => {
    const prev = state.floors[state.floors.length - 1];
    const simFloor = {
      level: state.floors.length,
      offsetX: prev.offsetX * 0.65 + offset * 0.42,
      supportWidth: state.nextCard.wallCount === 1 ? 0.58 : 0.92,
      wallType: state.nextCard.wallCount,
      hasRhino: state.nextCard.moveRhino,
    };
    const simFloors = [...state.floors, simFloor];
    const simRhino = state.nextCard.moveRhino ? simFloor.level : state.rhinoFloor;
    const ev = evaluateRhinoTower(simFloors, simRhino);
    return { offset, collapsed: ev.collapsed, stress: ev.totalStress };
  });

  const safe = scored.filter((s) => !s.collapsed);
  if (safe.length === 0) return 0;
  if (difficulty === 'casual') return safe[Math.floor(rng() * safe.length)].offset;
  safe.sort((a, b) => a.stress - b.stress);
  return safe[0].offset;
}
