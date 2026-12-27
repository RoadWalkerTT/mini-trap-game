/**
 * Noah's Ark (諾亞方舟) — Rocking Buoyancy & Rotational Torque Engine
 * Supports:
 * - Standard mode ('classic'): spilling immediately loses the round.
 * - Advanced mode ('advanced'): authentic hand-recovery rule (each player gets dealt
 *   a hand of animal cards; spilling drops unstable animals back into your hand; first to empty hand wins!).
 */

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

export function createArkState(rng = Math.random, { ruleMode = 'classic', playerCount = 2 } = {}) {
  const deck = [];
  for (let rep = 0; rep < 2; rep++) {
    for (const a of ARK_ANIMALS) deck.push({ ...a });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  const count = Math.max(2, Math.min(4, playerCount));
  const hands = Array.from({ length: count }, () => []);
  if (ruleMode === 'advanced') {
    // Deal evenly (4 cards each for 2-4 players, capped by deck)
    const perPlayer = Math.min(4, Math.floor(deck.length / count));
    for (let c = 0; c < perPlayer; c++) {
      for (let p = 0; p < count; p++) {
        if (deck.length > 0) hands[p].push(deck.pop());
      }
    }
  }

  return {
    ruleMode,
    deck,
    hands,
    currentCard: ruleMode === 'classic' ? deck.pop() : hands[0][0] || null,
    placed: [],
    tiltRad: 0,
    maxSafeRad: 0.44,
    spilled: false,
    spillSide: 1,
    totalSpills: 0,
  };
}

export function getActiveArkCard(state, playerIdx = 0) {
  if (state.ruleMode === 'advanced') {
    const hand = state.hands[playerIdx] || [];
    return hand[0] || null;
  }
  return state.currentCard;
}

export function evaluateArkPhysics(placed, maxSafeRad = 0.44) {
  let torque = 0;
  let totalWeight = 0;

  for (const item of placed) {
    const heightBoost = 1 + item.stackY * 0.14;
    torque += item.weight * item.x * heightBoost;
    totalWeight += item.weight;
  }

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

export function placeArkAnimal(state, normalizedX, playerIdx = 0) {
  if (state.spilled && state.ruleMode === 'classic') return { ok: false, reason: 'spilled' };
  const card = getActiveArkCard(state, playerIdx);
  if (!card) return { ok: false, reason: 'no_card' };

  const x = Math.max(-0.92, Math.min(0.92, normalizedX));
  let stackY = 0;
  for (const p of state.placed) {
    if (Math.abs(p.x - x) < 0.16) stackY = Math.max(stackY, p.stackY + 1);
  }

  const placedItem = { ...card, x, stackY };
  state.placed.push(placedItem);

  if (state.ruleMode === 'advanced') {
    state.hands[playerIdx].shift();
  }

  const phys = evaluateArkPhysics(state.placed, state.maxSafeRad);
  state.tiltRad = phys.tiltRad;

  if (phys.spilled) {
    state.totalSpills++;
    if (state.ruleMode === 'advanced') {
      // Authentic Hand-Recovery Mode: fallen heavy-side animals return to current player's hand!
      const initialSide = phys.spillSide;
      const fallen = [];
      let curPhys = phys;
      while (curPhys.spilled && state.placed.length > 0) {
        const side = curPhys.spillSide;
        const remaining = [];
        let removedThisPass = 0;
        for (const a of state.placed) {
          if ((side > 0 && a.x >= 0) || (side < 0 && a.x <= 0)) {
            fallen.push(a);
            removedThisPass++;
          } else {
            remaining.push(a);
          }
        }
        if (removedThisPass === 0) {
          fallen.push(remaining.pop());
        }
        state.placed = remaining;
        curPhys = evaluateArkPhysics(state.placed, state.maxSafeRad);
      }
      for (const f of fallen) {
        state.hands[playerIdx].push({ id: f.id, name: f.name, weight: f.weight, color: f.color, size: f.size });
      }
      state.tiltRad = curPhys.tiltRad;
      return {
        ok: true,
        spilled: true,
        spillSide: initialSide,
        recoveredCount: fallen.length,
        fallenItems: fallen,
        item: placedItem,
        physics: curPhys,
        handEmpty: false,
        deckEmpty: false,
      };
    }

    state.spilled = true;
    state.spillSide = phys.spillSide;
    return {
      ok: true,
      spilled: true,
      recoveredCount: 0,
      fallenItems: [...state.placed],
      item: placedItem,
      physics: phys,
      handEmpty: false,
      deckEmpty: false,
    };
  }

  if (state.ruleMode === 'advanced') {
    const handEmpty = state.hands[playerIdx].length === 0;
    return { ok: true, spilled: false, recoveredCount: 0, fallenItems: [], item: placedItem, physics: phys, handEmpty, deckEmpty: false };
  }

  if (state.deck.length === 0) {
    state.currentCard = null;
    return { ok: true, spilled: false, recoveredCount: 0, fallenItems: [], item: placedItem, physics: phys, handEmpty: false, deckEmpty: true };
  }

  state.currentCard = state.deck.pop();
  return { ok: true, spilled: false, recoveredCount: 0, fallenItems: [], item: placedItem, physics: phys, handEmpty: false, deckEmpty: false };
}

export function chooseArkAIMove(state, difficulty = 'smart', rng = Math.random, playerIdx = 0) {
  const card = getActiveArkCard(state, playerIdx);
  if (!card) return 0;

  const candidates = [];
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.11;
    let stackY = 0;
    for (const p of state.placed) {
      if (Math.abs(p.x - x) < 0.16) stackY = Math.max(stackY, p.stackY + 1);
    }
    const phys = evaluateArkPhysics([...state.placed, { ...card, x, stackY }], state.maxSafeRad);
    candidates.push({ x, spilled: phys.spilled, absTilt: Math.abs(phys.tiltRad) });
  }

  const safe = candidates.filter((c) => !c.spilled);
  if (safe.length === 0) return candidates[0].x;
  if (difficulty === 'casual') return safe[Math.floor(rng() * safe.length)].x;
  safe.sort((a, b) => a.absTilt - b.absTilt);
  return safe[Math.floor(rng() * Math.min(2, safe.length))].x;
}
