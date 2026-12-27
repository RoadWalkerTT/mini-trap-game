/**
 * Pop-up Pirate (海盜桶) — 16-Slot Hidden Spring Trigger Engine
 */

export const PIRATE_SLOT_COUNT = 16;

export function createPirateState(rng = Math.random) {
  return {
    slots: Array.from({ length: PIRATE_SLOT_COUNT }, (_, id) => ({
      id,
      occupiedBy: null,
    })),
    triggerSlot: Math.floor(rng() * PIRATE_SLOT_COUNT),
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
  if (triggered) state.popped = true;

  const remaining = PIRATE_SLOT_COUNT - state.swordsPlaced;
  const riskPct = triggered ? 100 : Math.round((1 / Math.max(1, remaining)) * 100);
  const stability = triggered ? 0 : Math.max(5, 100 - riskPct);
  const status = triggered ? 'collapsed' : riskPct >= 25 ? 'danger' : riskPct >= 12 ? 'warning' : 'safe';

  return { ok: true, triggered, remaining, riskPct, stability, status };
}

export function choosePirateAIMove(state, rng = Math.random) {
  const open = state.slots.filter((s) => s.occupiedBy === null);
  if (open.length === 0) return null;
  return open[Math.floor(rng() * open.length)].id;
}
