/**
 * Rhino Hero (超級犀牛) — Card Skyscraper Multi-Story Sway Engine
 * Supports:
 * - Standard mode ('classic'): 2-wall, 1-wall pillar, and Rhino Climb cards.
 * - Advanced mode ('advanced'): authentic special roof cards (反轉順位, 跳過下家, 再蓋一層, 犀牛攀爬, 單柱窄樓)!
 */

const CLASSIC_CARDS = [
  { id: 'normal', label: '標準雙牆', moveRhino: false, wallCount: 2, effect: 'none' },
  { id: 'rhino', label: '犀牛攀爬！', moveRhino: true, wallCount: 2, effect: 'rhino' },
  { id: 'pillar', label: '單柱窄樓', moveRhino: false, wallCount: 1, effect: 'none' },
  { id: 'rhino-pillar', label: '犀牛單柱！', moveRhino: true, wallCount: 1, effect: 'rhino' },
];

const ADVANCED_CARDS = [
  ...CLASSIC_CARDS,
  { id: 'reverse', label: '反轉順位！', moveRhino: false, wallCount: 2, effect: 'reverse' },
  { id: 'skip', label: '跳過下家！', moveRhino: false, wallCount: 2, effect: 'skip' },
  { id: 'double', label: '連蓋一層！', moveRhino: false, wallCount: 1, effect: 'extra_turn' },
];

export function createRhinoState(rng = Math.random, { ruleMode = 'classic' } = {}) {
  return {
    ruleMode,
    floors: [
      { level: 0, offsetX: 0, supportWidth: 1.0, wallType: 2, hasRhino: true, effect: 'none' },
    ],
    rhinoFloor: 0,
    nextCard: _drawRhinoCard(rng, ruleMode),
    sway: 0,
    collapsed: false,
    collapseDir: 1,
    rng,
  };
}

function _drawRhinoCard(rng, ruleMode) {
  if (ruleMode === 'advanced') {
    const idx = Math.floor(rng() * ADVANCED_CARDS.length);
    return { ...ADVANCED_CARDS[idx] };
  }
  const r = rng();
  if (r < 0.35) return { ...CLASSIC_CARDS[0] };
  if (r < 0.68) return { ...CLASSIC_CARDS[1] };
  if (r < 0.88) return { ...CLASSIC_CARDS[2] };
  return { ...CLASSIC_CARDS[3] };
}

export function evaluateRhinoTower(floors, rhinoFloor) {
  let moment = 0;
  const height = floors.length;

  for (let i = 1; i < floors.length; i++) {
    const f = floors[i];
    const m = f.level === rhinoFloor ? 3.2 : 1.0;
    moment += m * f.offsetX * (1 + i * 0.22);
  }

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

export function buildRhinoFloor(state, slotOffset) {
  if (state.collapsed) return { ok: false, reason: 'collapsed' };
  const card = state.nextCard;
  const prev = state.floors[state.floors.length - 1];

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
    effect: card.effect || 'none',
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

  state.nextCard = _drawRhinoCard(state.rng, state.ruleMode);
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
