/**
 * Pure Logic & Physics Engines for Category 2: 輪流觸發機關類
 * 5. Pop-up Pirate (海盜桶) — 16-slot barrel with hidden spring trigger
 * 6. Crocodile Dentist (咬人鱷魚) — 13-tooth open jaw with hidden sore tooth
 * 7. Don't Spill the Beans (別弄灑豆子) — Rocking pivot bean pot torque & cascade spill
 */

/* ============================================================================
 * 5. POP-UP PIRATE (海盜桶)
 * ============================================================================ */

export const PIRATE_SLOT_COUNT = 16;

export function createPirateState(rng = Math.random) {
  const triggerSlot = Math.floor(rng() * PIRATE_SLOT_COUNT);
  return {
    slots: Array.from({ length: PIRATE_SLOT_COUNT }, (_, id) => ({
      id,
      occupiedBy: null, // null or player colorIdx (0..3)
    })),
    triggerSlot,
    popped: false,
    swordsPlaced: 0,
  };
}

export function stabPirateSlot(state, slotId, playerColorIdx = 0) {
  if (state.popped) return { ok: false, reason: 'already_popped' };
  const slot = state.slots[slotId];
  if (!slot) return { ok: false, reason: 'invalid_slot' };
  if (slot.occupiedBy !== null) return { ok: false, reason: 'occupied' };

  slot.occupiedBy = playerColorIdx;
  state.swordsPlaced++;

  const triggered = slotId === state.triggerSlot;
  if (triggered) {
    state.popped = true;
  }

  const remaining = PIRATE_SLOT_COUNT - state.swordsPlaced;
  const riskPct = triggered ? 100 : Math.round((1 / Math.max(1, remaining)) * 100);
  const stability = triggered ? 0 : Math.max(5, 100 - riskPct);
  const status = triggered ? 'collapsed' : riskPct >= 25 ? 'danger' : riskPct >= 12 ? 'warning' : 'safe';

  return {
    ok: true,
    triggered,
    remaining,
    riskPct,
    stability,
    status,
  };
}

export function choosePirateAIMove(state, rng = Math.random) {
  const open = state.slots.filter((s) => s.occupiedBy === null);
  if (open.length === 0) return null;
  return open[Math.floor(rng() * open.length)].id;
}

/* ============================================================================
 * 6. CROCODILE DENTIST (咬人鱷魚)
 * ============================================================================ */

export const CROC_TOOTH_COUNT = 13;

export function createCrocState(rng = Math.random) {
  const soreTooth = Math.floor(rng() * CROC_TOOTH_COUNT);
  return {
    teeth: Array.from({ length: CROC_TOOTH_COUNT }, (_, id) => ({
      id,
      pressed: false,
    })),
    soreTooth,
    chomped: false,
    pressedCount: 0,
  };
}

export function pressCrocTooth(state, toothId) {
  if (state.chomped) return { ok: false, reason: 'already_chomped' };
  const tooth = state.teeth[toothId];
  if (!tooth) return { ok: false, reason: 'invalid_tooth' };
  if (tooth.pressed) return { ok: false, reason: 'already_pressed' };

  tooth.pressed = true;
  state.pressedCount++;

  const chomped = toothId === state.soreTooth;
  if (chomped) {
    state.chomped = true;
  }

  const remaining = CROC_TOOTH_COUNT - state.pressedCount;
  const riskPct = chomped ? 100 : Math.round((1 / Math.max(1, remaining)) * 100);
  const stability = chomped ? 0 : Math.max(5, 100 - riskPct);
  const status = chomped ? 'collapsed' : riskPct >= 28 ? 'danger' : riskPct >= 14 ? 'warning' : 'safe';

  return {
    ok: true,
    chomped,
    remaining,
    riskPct,
    stability,
    status,
  };
}

export function chooseCrocAIMove(state, rng = Math.random) {
  const open = state.teeth.filter((t) => !t.pressed);
  if (open.length === 0) return null;
  return open[Math.floor(rng() * open.length)].id;
}

/* ============================================================================
 * 7. DON'T SPILL THE BEANS (別弄灑豆子)
 * ============================================================================ */

export function createBeansState(rng = Math.random) {
  // Subtle hidden manufacturing bias in the pivot so no two pots tip at the exact same count
  const pivotBias = (rng() - 0.5) * 0.35;
  return {
    beans: [],         // { x: -1..+1, y: 0..N, colorIdx }
    pivotBias,
    tiltRad: pivotBias * 0.08,
    maxSafeRad: 0.43,  // ~24.6 deg tipping point
    spilled: false,
    spillSide: 1,
    rng,
  };
}

/**
 * Tipping-bucket torque model:
 * Beans accumulate mass inside the suspended pot. As pile height rises above the pivot,
 * the center of mass shifts upward, reducing restoring stability until lateral torque tips it!
 */
export function evaluateBeansPot(state) {
  let torque = state.pivotBias * 1.1;
  let totalMass = 0;
  let heightFactor = 0;

  for (const b of state.beans) {
    const leverBoost = 1 + b.y * 0.16;
    torque += b.x * leverBoost;
    totalMass += 1;
    heightFactor += b.y * 0.12;
  }

  // Pot becomes progressively more top-heavy as beans pile up (classic Don't Spill the Beans!)
  const restoringK = Math.max(1.35, 6.2 - totalMass * 0.19 - heightFactor * 0.25);
  const tiltRad = Math.atan(torque / restoringK);
  const absTilt = Math.abs(tiltRad);

  // Also tip if pot overflows past 28 beans regardless of perfect symmetry
  const spilled = absTilt >= state.maxSafeRad || totalMass >= 28;
  const stability = spilled
    ? 0
    : Math.max(5, Math.min(100, Math.round((1 - Math.max(absTilt / state.maxSafeRad, totalMass / 30)) * 100)));
  const status = spilled ? 'collapsed' : stability <= 35 ? 'danger' : stability <= 68 ? 'warning' : 'safe';

  return {
    torque,
    totalMass,
    tiltRad,
    spilled,
    spillSide: tiltRad >= 0 ? 1 : -1,
    stability,
    status,
  };
}

/**
 * Drop 1 bean (or 2 beans if count === 2) at normalized rim zone x in [-0.85, +0.85].
 */
export function dropBeans(state, normalizedX, count = 1, colorIdx = 0) {
  if (state.spilled) return { ok: false, reason: 'already_spilled' };
  const clampedCount = Math.max(1, Math.min(2, count));
  const dropped = [];

  for (let i = 0; i < clampedCount; i++) {
    const jitter = (state.rng() - 0.5) * 0.24;
    const x = Math.max(-0.88, Math.min(0.88, normalizedX + jitter));
    // Compute local pile height near x
    let nearby = 0;
    for (const b of state.beans) {
      if (Math.abs(b.x - x) < 0.26) nearby++;
    }
    const bean = { x, y: nearby, colorIdx };
    state.beans.push(bean);
    dropped.push(bean);
  }

  const phys = evaluateBeansPot(state);
  state.tiltRad = phys.tiltRad;
  if (phys.spilled) {
    state.spilled = true;
    state.spillSide = phys.spillSide;
  }

  return {
    ok: true,
    spilled: phys.spilled,
    dropped,
    physics: phys,
  };
}

export function chooseBeansAIMove(state, difficulty = 'smart', rng = Math.random) {
  const zones = [-0.65, -0.32, 0, 0.32, 0.65];
  const scored = zones.map((x) => {
    const simState = {
      ...state,
      beans: [...state.beans, { x, y: Math.floor(state.beans.length / 4), colorIdx: 0 }],
    };
    const phys = evaluateBeansPot(simState);
    return { x, spilled: phys.spilled, absTilt: Math.abs(phys.tiltRad) };
  });

  const safe = scored.filter((s) => !s.spilled);
  if (safe.length === 0) return zones[Math.floor(rng() * zones.length)];
  if (difficulty === 'casual') return safe[Math.floor(rng() * safe.length)].x;
  safe.sort((a, b) => a.absTilt - b.absTilt);
  return safe[0].x;
}
