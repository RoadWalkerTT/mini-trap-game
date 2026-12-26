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

test('single straight opposite bridge holds the puppy until broken', () => {
  const board = createBoard(seededRng(7));
  // Keep ONLY a horizontal-ish straight bridge: (-3,0), (-2,0), (-1,0), (0,0), (1,0), (2,0), (3,0)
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

  const before = analyzeBoardStability(board);
  assert.equal(before.status, 'danger');
  assert.equal(before.centerNeighbors, 2);
  assert.equal(before.anchorCount, 2);

  // Knocking any inner link of the bridge MUST drop the puppy and collapse inner bridge blocks
  const sim = simulateKnock(board, hexKey(-1, 0));
  assert.equal(sim.ok, true);
  assert.equal(sim.puppyFell, true);
  assert.ok(sim.allFallen.includes(hexKey(0, 0)));
  assert.ok(sim.allFallen.includes(hexKey(-2, 0)));
  assert.ok(sim.allFallen.includes(hexKey(1, 0)));
  assert.ok(sim.allFallen.includes(hexKey(2, 0)));
});

test('cantilever on one side tips the center block and drops the puppy', () => {
  const board = createBoard(seededRng(9));
  // Leave only blocks on the +q / +r side: center (0,0) + adjacent (1,0), (0,1) + supporting wedge
  // Knocking the opposite side off should tip center when only 2 adjacent (60° apart) neighbors remain
  const keep = new Set([
    hexKey(0, 0),
    hexKey(1, 0),
    hexKey(0, 1),
    hexKey(2, 0),
    hexKey(1, 1),
    hexKey(0, 2),
    hexKey(3, 0),
    hexKey(2, 1),
    hexKey(1, 2),
    hexKey(0, 3),
    hexKey(-1, 0), // last counter-balance block
    hexKey(-2, 0),
    hexKey(-3, 0),
  ]);
  for (const cell of board.values()) {
    cell.standing = keep.has(cell.key);
  }

  // Still standing with (-1,0) bracing
  assert.equal(board.get(hexKey(0, 0)).standing, true);

  // Knock (-1,0) -> center only has (1,0) and (0,1) at 60° apart -> tips and falls!
  const res = knockBlock(board, hexKey(-1, 0));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
});

test('disconnected inner island falls immediately', () => {
  const board = createBoard(seededRng(21));
  // Clear entire outer ring except 2 anchors, then knock the last 2 anchors
  for (const cell of board.values()) {
    if (cell.isOuter && cell.key !== hexKey(3, 0) && cell.key !== hexKey(-3, 0)) {
      cell.standing = false;
    }
  }
  // Knock (3,0) -> only 1 outer anchor left -> center cantilevers
  const res = knockBlock(board, hexKey(3, 0));
  assert.equal(res.ok, true);
  assert.equal(res.puppyFell, true);
});

test('getValidMoves automatically falls back to any color when required color is exhausted', () => {
  const board = createBoard(seededRng(5));
  // Force all remaining non-center blocks to be white
  for (const cell of board.values()) {
    if (!cell.isCenter) cell.color = 'white';
  }

  const moves = getValidMoves(board, 'pink');
  assert.equal(moves.fallbackUsed, true);
  assert.equal(moves.effectiveColor, 'any');
  assert.equal(moves.keys.length, 36);
});

test('chooseAIMove avoids lethal moves when safe moves exist', () => {
  const board = createBoard(seededRng(99));
  // Keep a bridge PLUS one extra expendable outer block (0,3)
  const keep = new Set([
    hexKey(-3, 0),
    hexKey(-2, 0),
    hexKey(-1, 0),
    hexKey(0, 0),
    hexKey(1, 0),
    hexKey(2, 0),
    hexKey(3, 0),
    hexKey(0, 3), // expendable outer block!
  ]);
  for (const cell of board.values()) {
    cell.standing = keep.has(cell.key);
    if (!cell.isCenter) cell.color = 'pink';
  }

  const chosen = chooseAIMove(board, 'pink', 'smart', seededRng(11));
  assert.equal(chosen, hexKey(0, 3));
});

test('full random-play game always terminates with puppy falling (zero deadlocks)', () => {
  for (let trial = 0; trial < 20; trial++) {
    const rng = seededRng(1000 + trial);
    const board = createBoard(rng);
    let puppyFell = false;
    let steps = 0;

    while (!puppyFell && steps < 40) {
      const color = steps % 2 === 0 ? 'pink' : 'white';
      const { keys } = getValidMoves(board, color);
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
