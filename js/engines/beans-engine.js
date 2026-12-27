/**
 * Don't Spill the Beans (別弄灑豆子) — Rocking Pivot Tipping-Bucket Engine
 */

export function createBeansState(rng = Math.random) {
  const pivotBias = (rng() - 0.5) * 0.35;
  return {
    beans: [],
    pivotBias,
    tiltRad: pivotBias * 0.08,
    maxSafeRad: 0.43,
    spilled: false,
    spillSide: 1,
    rng,
  };
}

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

  const restoringK = Math.max(1.35, 6.2 - totalMass * 0.19 - heightFactor * 0.25);
  const tiltRad = Math.atan(torque / restoringK);
  const absTilt = Math.abs(tiltRad);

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

export function dropBeans(state, normalizedX, count = 1, colorIdx = 0) {
  if (state.spilled) return { ok: false, reason: 'already_spilled' };
  const clampedCount = Math.max(1, Math.min(2, count));
  const dropped = [];

  for (let i = 0; i < clampedCount; i++) {
    const jitter = (state.rng() - 0.5) * 0.24;
    const x = Math.max(-0.88, Math.min(0.88, normalizedX + jitter));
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

  return { ok: true, spilled: phys.spilled, dropped, physics: phys };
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
