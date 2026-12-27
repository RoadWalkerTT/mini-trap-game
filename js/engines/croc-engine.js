/**
 * Crocodile Dentist (咬人鱷魚) — 13-Tooth Hidden Sore Tooth Engine
 */

export const CROC_TOOTH_COUNT = 13;

export function createCrocState(rng = Math.random) {
  return {
    teeth: Array.from({ length: CROC_TOOTH_COUNT }, (_, id) => ({
      id,
      pressed: false,
    })),
    soreTooth: Math.floor(rng() * CROC_TOOTH_COUNT),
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
  if (chomped) state.chomped = true;

  const remaining = CROC_TOOTH_COUNT - state.pressedCount;
  const riskPct = chomped ? 100 : Math.round((1 / Math.max(1, remaining)) * 100);
  const stability = chomped ? 0 : Math.max(5, 100 - riskPct);
  const status = chomped ? 'collapsed' : riskPct >= 28 ? 'danger' : riskPct >= 14 ? 'warning' : 'safe';

  return { ok: true, chomped, remaining, riskPct, stability, status };
}

export function chooseCrocAIMove(state, rng = Math.random) {
  const open = state.teeth.filter((t) => !t.pressed);
  if (open.length === 0) return null;
  return open[Math.floor(rng() * open.length)].id;
}
