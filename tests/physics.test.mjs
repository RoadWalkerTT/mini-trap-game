import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_RADIUS,
  createBoard,
  hexKey,
  hexRing,
  knockBlock,
  simulateKnock,
  getValidMoves,
  hasAnySafeMove,
  analyzeBoardStability,
  chooseAIMove,
  maxAngularGap,
  isBlockInEquilibrium,
} from '../js/physics.js';

function seededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('createBoard builds exact 37-hex grid with balanced colors and white center', () => {
  const board = createBoard(seededRng(123));
  assert.equal(board.size, 37);

  const center = board.get(hexKey(0, 0));
  assert.ok(center);
  assert.equal(center.isCenter, true);
  assert.equal(center.color, 'white');
  assert.equal(center.standing, true);

  let pinkCount = 0;
  let whiteNonCenter = 0;
  let outerCount = 0;
  for (const cell of board.values()) {
    if (cell.isOuter) outerCount++;
    if (!cell.isCenter) {
      if (cell.color === 'pink') pinkCount++;
      else if (cell.color === 'white') whiteNonCenter++;
    }
  }

  assert.equal(pinkCount, 18);
  assert.equal(whiteNonCenter, 18);
  assert.equal(outerCount, 18);
  assert.equal(hexRing(3, 0), BOARD_RADIUS);
});

test('center block cannot be knocked directly by default', () => {
  const board = createBoard(seededRng(1));
  const res = knockBlock(board, hexKey(0, 0));
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'center_protected');
  assert.equal(board.get(hexKey(0, 0)).standing, true);
});

test('isolated outer-edge block and isolated corner block both fall (no magical wall glue)', () => {
  const board = createBoard(seededRng(3));
  for (const cell of board.values()) {
    cell.standing = cell.key === hexKey(2, 1) || cell.key === hexKey(-3, 0) || cell.key === hexKey(3, -3);
  }

  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(2, 1))), false);
  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(3, -3))), false);

  const res = knockBlock(board, hexKey(-3, 0));
  assert.equal(res.ok, true);
  assert.equal(board.get(hexKey(2, 1)).standing, false);
  assert.equal(board.get(hexKey(3, -3)).standing, false);
});

test('inner block with 2 adjacent (60 deg) or 2 non-opposite (120 deg) neighbors falls', () => {
  const board = createBoard(seededRng(15));
  for (const cell of board.values()) {
    cell.standing = [hexKey(0, 0), hexKey(1, 0), hexKey(0, 1)].includes(cell.key);
  }
  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(0, 0))), false);

  for (const cell of board.values()) {
    cell.standing = [hexKey(0, 0), hexKey(1, 0), hexKey(-1, 1)].includes(cell.key);
  }
  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(0, 0))), false);
});

test('straight 180-degree opposite bridge holds until any single link is knocked', () => {
  const board = createBoard(seededRng(7));
  const bridge = new Set([
    hexKey(-3, 0),
    hexKey(-2, 0),
    hexKey(-1, 0),
    hexKey(0, 0),
    hexKey(1, 0),
    hexKey(2, 0),
    hexKey(3, 0),
  ]);

  for (const cell of board.values()) {
    cell.standing = bridge.has(cell.key);
  }

  for (const k of bridge) {
    assert.equal(isBlockInEquilibrium(board, board.get(k)), true, `Bridge block ${k} should be stable`);
  }

  assert.equal(hasAnySafeMove(board), false);
  const stats = analyzeBoardStability(board);
  assert.equal(stats.status, 'danger');
  assert.equal(stats.safeMoveCount, 0);

  const sim = simulateKnock(board, hexKey(-3, 0));
  assert.equal(sim.ok, true);
  assert.equal(sim.puppyFell, true);
  assert.equal(sim.allFallen.length, 7);
});

test('3-way 120-degree Y-arch holds center in equilibrium and collapses when any arm breaks', () => {
  const board = createBoard(seededRng(11));
  const yArch = new Set([
    hexKey(0, 0),
    hexKey(1, 0), hexKey(2, 0), hexKey(3, 0),
    hexKey(-1, 1), hexKey(-2, 2), hexKey(-3, 3),
    hexKey(0, -1), hexKey(0, -2), hexKey(0, -3),
  ]);

  for (const cell of board.values()) {
    cell.standing = yArch.has(cell.key);
  }

  for (const k of yArch) {
    assert.equal(isBlockInEquilibrium(board, board.get(k)), true, `Y-arch block ${k} should be stable`);
  }

  const res = knockBlock(board, hexKey(1, 0));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
  assert.equal(res.allFallen.length, 10);
});

test('one-sided shelf (3 adjacent neighbors on same half, gap 240 deg) tips the puppy', () => {
  const board = createBoard(seededRng(9));
  for (const cell of board.values()) {
    cell.standing = cell.q >= 0;
  }
  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(0, 0))), true);

  const res = knockBlock(board, hexKey(0, 1));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
});

test('floating inner cluster with zero frame contact collapses completely', () => {
  const board = createBoard(seededRng(21));
  for (const cell of board.values()) {
    cell.standing = cell.ring <= 1 || cell.key === hexKey(2, 0);
  }

  const res = knockBlock(board, hexKey(2, 0));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
  assert.equal(res.allFallen.length, 8);
});

test('smart AI takes guaranteed checkmate trap 100% of the time without dilution', () => {
  // Horizontal bridge (-3,0)..(3,0) + bottom-right edge (2,1),(1,2),(0,3).
  // Notice (2,1) is vertically pinched between (2,0) and the bottom-right frame wall:
  // - Knocking (0,3) or (1,2) leaves (2,1) standing -> opponent still has 1 safe move (and wins next turn!).
  // - Knocking (2,1) drops (2,1), (1,2), and (0,3) together -> leaves ONLY the bridge -> 0 safe moves (CHECKMATE!).
  const keep = new Set([
    hexKey(-3, 0), hexKey(-2, 0), hexKey(-1, 0), hexKey(0, 0), hexKey(1, 0), hexKey(2, 0), hexKey(3, 0),
    hexKey(2, 1), hexKey(1, 2), hexKey(0, 3),
  ]);
  const board = createBoard(seededRng(77));
  for (const cell of board.values()) {
    cell.standing = keep.has(cell.key);
  }

  // Verify (2,1) is the unique 1-move checkmate trap while (1,2) and (0,3) are non-checkmate safe moves
  const afterTrap = createBoard(seededRng(77));
  for (const cell of afterTrap.values()) cell.standing = keep.has(cell.key);
  assert.equal(knockBlock(afterTrap, hexKey(2, 1)).puppyFell, false);
  assert.equal(hasAnySafeMove(afterTrap), false);

  const afterNonTrap = createBoard(seededRng(77));
  for (const cell of afterNonTrap.values()) cell.standing = keep.has(cell.key);
  assert.equal(knockBlock(afterNonTrap, hexKey(1, 2)).puppyFell, false);
  assert.equal(hasAnySafeMove(afterNonTrap), true);

  // Across 20 distinct RNG seeds, Smart AI MUST pick (2,1) every single time
  for (let seed = 1; seed <= 20; seed++) {
    const chosen = chooseAIMove(board, 'smart', seededRng(seed * 13));
    assert.equal(chosen, hexKey(2, 1), `Seed ${seed} must choose checkmate trap (2,1)`);
  }
});

test('hasAnySafeMove stays consistent with analyzeBoardStability.safeMoveCount', () => {
  const board = createBoard(seededRng(55));
  assert.equal(hasAnySafeMove(board), true);
  assert.equal(analyzeBoardStability(board, { includeStress: false }).blockStress.size, 0);
  assert.ok(analyzeBoardStability(board, { includeStress: false }).safeMoveCount > 0);
});

test('full random-play games always terminate with puppy falling (zero deadlocks)', () => {
  for (let trial = 0; trial < 30; trial++) {
    const rng = seededRng(2000 + trial);
    const board = createBoard(rng);
    let puppyFell = false;
    let steps = 0;

    while (!puppyFell && steps < 40) {
      const keys = getValidMoves(board);
      assert.ok(keys.length > 0, 'Must always have valid moves while puppy stands');
      const pick = keys[Math.floor(rng() * keys.length)];
      const res = knockBlock(board, pick);
      assert.equal(res.ok, true);
      puppyFell = res.puppyFell;
      steps++;
    }

    assert.equal(puppyFell, true, `Trial ${trial} must terminate with puppy falling`);
  }
});

test('maxAngularGap calculates wrap-around gap accurately', () => {
  assert.equal(maxAngularGap([0, 180]), 180);
  assert.equal(maxAngularGap([30, 90]), 300);
  assert.equal(maxAngularGap([350, 10]), 340);
  assert.equal(maxAngularGap([0, 120, 240]), 120);
});
