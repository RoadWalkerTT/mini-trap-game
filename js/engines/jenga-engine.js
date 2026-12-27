/**
 * Jenga (疊疊樂) — 3D Layer Center-of-Mass & Support-Span Physics Engine
 */

export function createJengaState(initialLayers = 12) {
  const layers = [];
  for (let i = 0; i < initialLayers; i++) {
    layers.push({
      level: i,
      axis: i % 2 === 0 ? 'x' : 'y',
      slots: [true, true, true],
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

export function evaluateJengaStability(state) {
  const all = getAllJengaLayers(state);
  let maxEccentricity = 0;
  let criticalLayer = -1;
  let collapseDir = 1;

  for (let l = 0; l < all.length - 1; l++) {
    const layer = all[l];
    const present = [];
    for (let s = 0; s < 3; s++) {
      if (layer.slots[s]) present.push(s - 1);
    }

    if (present.length === 0) {
      return { stable: false, stability: 0, status: 'collapsed', collapseLayer: l, collapseDir: 1, sway: 1 };
    }

    const minSupp = Math.min(...present) - 0.44;
    const maxSupp = Math.max(...present) + 0.44;

    let sumMass = 0;
    let sumAxisPos = 0;
    for (let u = l + 1; u < all.length; u++) {
      const upper = all[u];
      for (let s = 0; s < 3; s++) {
        if (!upper.slots[s]) continue;
        sumMass += 1;
        sumAxisPos += upper.axis === layer.axis ? (s - 1) : 0;
      }
    }

    if (sumMass === 0) continue;
    const com = sumAxisPos / sumMass;
    const center = (minSupp + maxSupp) / 2;
    const halfSpan = Math.max(0.05, (maxSupp - minSupp) / 2);

    const isSingleEdge = present.length === 1 && present[0] !== 0;
    const effectiveHalfSpan = isSingleEdge ? halfSpan * 0.55 : halfSpan;
    const ecc = Math.abs(com - center) / effectiveHalfSpan;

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
  return { stable: true, stability, status, collapseLayer: criticalLayer, collapseDir, sway: maxEccentricity };
}

export function getValidJengaPulls(state) {
  if (state.collapsed) return [];
  const pulls = [];
  const maxPullLevel = state.layers.length - 2;
  for (let l = 0; l <= maxPullLevel; l++) {
    for (let s = 0; s < 3; s++) {
      if (state.layers[l].slots[s]) pulls.push({ level: l, slot: s });
    }
  }
  return pulls;
}

export function getOpenTopSlots(state) {
  const open = [];
  for (let s = 0; s < 3; s++) {
    if (!state.topRow.slots[s]) open.push(s);
  }
  return open;
}

export function cloneJengaState(state) {
  return {
    ...state,
    layers: state.layers.map((l) => ({ ...l, slots: [...l.slots] })),
    topRow: { ...state.topRow, slots: [...state.topRow.slots] },
  };
}

export function pullJengaBlock(state, level, slot, stackSlot = null) {
  if (state.collapsed) return { ok: false, reason: 'collapsed' };
  if (level < 0 || level > state.layers.length - 2) return { ok: false, reason: 'top_protected' };
  if (!state.layers[level].slots[slot]) return { ok: false, reason: 'empty_slot' };

  state.layers[level].slots[slot] = false;
  state.pulledCount++;

  const midEval = evaluateJengaStability(state);
  if (!midEval.stable) {
    state.collapsed = true;
    state.collapseLayer = midEval.collapseLayer;
    state.collapseDir = midEval.collapseDir;
    state.swayAngle = midEval.collapseDir * 0.65;
    return { ok: true, collapsed: true, evaluation: midEval, placedSlot: null, placedLevel: state.layers.length };
  }

  let targetSlot = stackSlot;
  if (targetSlot === null || state.topRow.slots[targetSlot]) {
    const preferredOrder = [1, 0, 2];
    targetSlot = preferredOrder.find((idx) => !state.topRow.slots[idx]);
  }
  const placedLevel = state.layers.length;
  state.topRow.slots[targetSlot] = true;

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
    return { ok: true, collapsed: true, evaluation: finalEval, placedSlot: targetSlot, placedLevel };
  }

  state.swayAngle = finalEval.collapseDir * finalEval.sway * 0.08;
  return { ok: true, collapsed: false, evaluation: finalEval, placedSlot: targetSlot, placedLevel };
}

export function chooseJengaAIMove(state, difficulty = 'smart', rng = Math.random) {
  const pulls = getValidJengaPulls(state);
  if (pulls.length === 0) return null;

  const safe = [];
  for (const p of pulls) {
    const sim = cloneJengaState(state);
    const res = pullJengaBlock(sim, p.level, p.slot);
    if (!res.collapsed) {
      safe.push({ ...p, stability: res.evaluation.stability, stackSlot: res.placedSlot });
    }
  }

  if (safe.length === 0) return { ...pulls[Math.floor(rng() * pulls.length)], stackSlot: null };
  if (difficulty === 'casual') return safe[Math.floor(rng() * safe.length)];

  safe.sort((a, b) => b.stability - a.stability);
  const topN = Math.min(4, safe.length);
  return safe[Math.floor(rng() * topN)];
}
