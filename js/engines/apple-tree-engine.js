/**
 * Arbos Apfel (搖搖蘋果樹) — Inverted-Pendulum Rocking Tree Engine
 * Supports:
 * - Standard mode ('classic'): tipping the tree loses immediately.
 * - Advanced mode ('advanced'): authentic hand-recovery rule (each player starts with
 *   a pool of apples & leaves; if branches shake loose, fallen pieces return to your basket; first to empty wins!).
 */

export function createAppleTreeState({ ruleMode = 'classic', playerCount = 2 } = {}) {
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

  const count = Math.max(2, Math.min(4, playerCount));
  const baskets = Array.from({ length: count }, () => ({ apple: 2, leaf: 2 }));

  return {
    ruleMode,
    sockets,
    baskets,
    selectedPiece: 'apple',
    tiltRad: 0,
    maxSafeRad: 0.40,
    collapsed: false,
    fallSide: 1,
    placedCount: 0,
  };
}

export function evaluateTreePhysics(sockets, maxSafeRad = 0.40) {
  let lateralMoment = 0;
  let verticalLoad = 0;

  for (const s of sockets) {
    if (!s.item) continue;
    const w = s.item.weight;
    lateralMoment += w * s.x * (0.85 + s.y * 0.45);
    verticalLoad += w * s.y;
  }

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

export function placeTreePiece(state, socketId, pieceType = state.selectedPiece, playerIdx = 0) {
  if (state.collapsed && state.ruleMode === 'classic') return { ok: false, reason: 'collapsed' };
  const socket = state.sockets.find((s) => s.id === socketId);
  if (!socket) return { ok: false, reason: 'not_found' };
  if (socket.item) return { ok: false, reason: 'occupied' };

  let effectiveType = pieceType === 'leaf' ? 'leaf' : 'apple';
  if (state.ruleMode === 'advanced') {
    const basket = state.baskets[playerIdx];
    if (!basket) return { ok: false, reason: 'invalid_player' };
    if (basket[effectiveType] <= 0) {
      effectiveType = effectiveType === 'apple' ? 'leaf' : 'apple';
      if (basket[effectiveType] <= 0) return { ok: false, reason: 'empty_basket' };
    }
    basket[effectiveType] -= 1;
  }

  const isApple = effectiveType === 'apple';
  socket.item = {
    type: effectiveType,
    weight: isApple ? 2.3 : 1.0,
    label: isApple ? '蘋果' : '樹葉',
  };
  state.placedCount++;

  const phys = evaluateTreePhysics(state.sockets, state.maxSafeRad);
  state.tiltRad = phys.tiltRad;

  if (phys.collapsed) {
    if (state.ruleMode === 'advanced') {
      // Hand-recovery mode: shake loose pieces on the tipping side back into player's basket!
      const initialSide = phys.fallSide;
      const fallenSockets = [];
      let curPhys = phys;
      while (curPhys.collapsed && state.placedCount > 0) {
        const side = curPhys.fallSide;
        let removedThisPass = 0;
        for (const s of state.sockets) {
          if (s.item && ((side > 0 && s.x > 0) || (side < 0 && s.x < 0))) {
            fallenSockets.push({ id: s.id, type: s.item.type });
            state.baskets[playerIdx][s.item.type] += 1;
            s.item = null;
            state.placedCount = Math.max(0, state.placedCount - 1);
            removedThisPass++;
          }
        }
        if (removedThisPass === 0) {
          const fallback = state.sockets.find((s) => s.item !== null);
          if (!fallback) break;
          fallenSockets.push({ id: fallback.id, type: fallback.item.type });
          state.baskets[playerIdx][fallback.item.type] += 1;
          fallback.item = null;
          state.placedCount = Math.max(0, state.placedCount - 1);
        }
        curPhys = evaluateTreePhysics(state.sockets, state.maxSafeRad);
      }
      state.tiltRad = curPhys.tiltRad;
      return {
        ok: true,
        collapsed: true,
        fallSide: initialSide,
        recoveredCount: fallenSockets.length,
        fallenSockets,
        allFilled: false,
        basketEmpty: false,
        piece: { type: effectiveType, label: isApple ? '蘋果' : '樹葉' },
        physics: curPhys,
      };
    }

    state.collapsed = true;
    state.fallSide = phys.fallSide;
  }

  const basketEmpty =
    state.ruleMode === 'advanced' &&
    state.baskets[playerIdx].apple + state.baskets[playerIdx].leaf === 0;

  return {
    ok: true,
    collapsed: phys.collapsed,
    recoveredCount: 0,
    fallenSockets: [],
    allFilled: state.sockets.every((s) => s.item !== null),
    basketEmpty,
    piece: socket.item,
    physics: phys,
  };
}

export function chooseTreeAIMove(state, difficulty = 'smart', rng = Math.random, playerIdx = 0) {
  const open = state.sockets.filter((s) => !s.item);
  if (open.length === 0) return null;

  const allowedTypes = state.ruleMode === 'advanced'
    ? ['apple', 'leaf'].filter((t) => (state.baskets[playerIdx]?.[t] || 0) > 0)
    : ['apple', 'leaf'];
  if (allowedTypes.length === 0) return null;

  const options = [];
  for (const s of open) {
    for (const pieceType of allowedTypes) {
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
