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
  // Leave only a single outer-edge block (2,1) and one extra dummy block far away to knock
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
  // Clear everything except center + 2 adjacent neighbors (1,0) & (0,1)
  for (const cell of board.values()) {
    cell.standing = [hexKey(0, 0), hexKey(1, 0), hexKey(0, 1)].includes(cell.key);
  }
  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(0, 0))), false);

  // Also check 2 neighbors 120 deg apart: (1,0) at 30° and (-1,1) at 150° -> gap 240° -> unstable!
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

  // Every single block in the bridge must be in static force-closure
  for (const k of bridge) {
    assert.equal(isBlockInEquilibrium(board, board.get(k)), true, `Bridge block ${k} should be stable`);
  }

  const stats = analyzeBoardStability(board);
  assert.equal(stats.status, 'danger');
  assert.equal(stats.safeMoveCount, 0);

  // Knocking any block (even an outer anchor like (-3,0)) collapses the entire bridge + puppy!
  const sim = simulateKnock(board, hexKey(-3, 0));
  assert.equal(sim.ok, true);
  assert.equal(sim.puppyFell, true);
  assert.equal(sim.allFallen.length, 7);
});

test('3-way 120-degree Y-arch holds center in equilibrium and collapses when any arm breaks', () => {
  const board = createBoard(seededRng(11));
  const yArch = new Set([
    hexKey(0, 0),
    hexKey(1, 0), hexKey(2, 0), hexKey(3, 0),       // 30° arm
    hexKey(-1, 1), hexKey(-2, 2), hexKey(-3, 3),    // 150° arm
    hexKey(0, -1), hexKey(0, -2), hexKey(0, -3),    // 270° arm
  ]);

  for (const cell of board.values()) {
    cell.standing = yArch.has(cell.key);
  }

  for (const k of yArch) {
    assert.equal(isBlockInEquilibrium(board, board.get(k)), true, `Y-arch block ${k} should be stable`);
  }

  // Break one arm -> remaining 2 arms are 120° apart (gap 240°) -> entire Y-arch collapses!
  const res = knockBlock(board, hexKey(1, 0));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
  assert.equal(res.allFallen.length, 10);
});

test('one-sided shelf (3 adjacent neighbors on same half, gap 240 deg) tips the puppy', () => {
  const board = createBoard(seededRng(9));
  // Keep right half (q >= 0), including full vertical spine (0,-3)..(0,3)
  for (const cell of board.values()) {
    cell.standing = cell.q >= 0;
  }
  // Vertical spine pinches (0,0) at 90° and 270° -> stable
  assert.equal(isBlockInEquilibrium(board, board.get(hexKey(0, 0))), true);

  // Knock (0,1) -> (0,0) only has neighbors at 270°, 330°, 30° (gap 240°) -> puppy falls!
  const res = knockBlock(board, hexKey(0, 1));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
});

test('floating inner cluster with zero frame contact collapses completely', () => {
  const board = createBoard(seededRng(21));
  // Keep only center + Ring 1 (7 blocks) + 1 sacrificial block (2,0)
  for (const cell of board.values()) {
    cell.standing = cell.ring <= 1 || cell.key === hexKey(2, 0);
  }

  const res = knockBlock(board, hexKey(2, 0));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
  assert.equal(res.allFallen.length, 8);
});

test('chooseAIMove avoids lethal moves when safe moves exist', () => {
  const board = createBoard(seededRng(99));
  // Straight horizontal bridge + full bottom-right outer edge (3,0)-(2,1)-(1,2)-(0,3)
  // Knocking (1,2) drops (2,1) & (0,3) along the edge but keeps the horizontal bridge & puppy alive!
  const keep = new Set([
    hexKey(-3, 0), hexKey(-2, 0), hexKey(-1, 0), hexKey(0, 0), hexKey(1, 0), hexKey(2, 0), hexKey(3, 0),
    hexKey(2, 1), hexKey(1, 2), hexKey(0, 3),
  ]);
  for (const cell of board.values()) {
    cell.standing = keep.has(cell.key);
  }

  const chosen = chooseAIMove(board, 'any', 'smart', seededRng(11));
  assert.ok([hexKey(2, 1), hexKey(1, 2), hexKey(0, 3)].includes(chosen));
});

test('full random-play games always terminate with puppy falling (zero deadlocks)', () => {
  for (let trial = 0; trial < 30; trial++) {
    const rng = seededRng(2000 + trial);
    const board = createBoard(rng);
    let puppyFell = false;
    let steps = 0;

    while (!puppyFell && steps < 40) {
      const { keys } = getValidMoves(board, 'any');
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
