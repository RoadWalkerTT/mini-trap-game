import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createJengaState,
  pullJengaBlock,
  evaluateJengaStability,
  chooseJengaAIMove,
  createArkState,
  placeArkAnimal,
  chooseArkAIMove,
  createAppleTreeState,
  placeTreePiece,
  chooseTreeAIMove,
  createRhinoState,
  buildRhinoFloor,
  chooseRhinoAIMove,
} from '../js/engines/balance-engines.js';

import {
  PIRATE_SLOT_COUNT,
  createPirateState,
  stabPirateSlot,
  choosePirateAIMove,
  CROC_TOOTH_COUNT,
  createCrocState,
  pressCrocTooth,
  chooseCrocAIMove,
  createBeansState,
  dropBeans,
  chooseBeansAIMove,
} from '../js/engines/trigger-engines.js';

import {
  CAMPUS_WALLS,
  PENGUIN_R,
  createIcecoolState,
  flickPenguin,
  stepIcecoolPhysics,
  resolveCircleRect,
  chooseIcecoolAIMove,
} from '../js/engines/icecool-engine.js';

function seededRng(seed = 101) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('Jenga: pulling center block is safe; emptying an entire layer collapses tower', () => {
  const jenga = createJengaState(10);
  const r1 = pullJengaBlock(jenga, 2, 1);
  assert.equal(r1.ok, true);
  assert.equal(r1.collapsed, false);
  assert.equal(evaluateJengaStability(jenga).stable, true);

  // Pull remaining two side blocks from layer 2 -> must collapse!
  const r2 = pullJengaBlock(jenga, 2, 0);
  if (!r2.collapsed) {
    const r3 = pullJengaBlock(jenga, 2, 2);
    assert.equal(r3.collapsed, true);
  }
  assert.equal(jenga.collapsed, true);

  // AI picks a safe pull on a fresh tower
  const fresh = createJengaState(10);
  const aiMove = chooseJengaAIMove(fresh, 'smart', seededRng(7));
  assert.ok(aiMove);
  assert.equal(pullJengaBlock(fresh, aiMove.level, aiMove.slot).collapsed, false);
});

test("Noah's Ark: balanced placement keeps ark afloat; extreme one-sided stacking tips it", () => {
  const ark = createArkState(seededRng(42));
  assert.equal(ark.deck.length, 15);
  assert.ok(ark.currentCard);

  // Place first animal right in the center -> guaranteed safe
  const centerRes = placeArkAnimal(ark, 0);
  assert.equal(centerRes.ok, true);
  assert.equal(centerRes.spilled, false);

  // Stack heavy animals all on far right edge (+0.9) until ark tips
  let tipped = false;
  for (let i = 0; i < 12 && !tipped; i++) {
    const res = placeArkAnimal(ark, 0.9);
    if (res.spilled) tipped = true;
  }
  assert.equal(tipped, true);

  // AI picks a safe counter-balance spot
  const ark2 = createArkState(seededRng(99));
  placeArkAnimal(ark2, 0.7);
  const aiX = chooseArkAIMove(ark2, 'smart', seededRng(3));
  assert.ok(aiX < 0.2, `Expected AI to counter-balance left/center, got ${aiX}`);
});

test('Arbos Apfel: placing apples only on one side tips the rocking tree', () => {
  const tree = createAppleTreeState();
  // Place balanced pair on lower left & right -> safe
  assert.equal(placeTreePiece(tree, 0, 'leaf').collapsed, false);
  assert.equal(placeTreePiece(tree, 3, 'leaf').collapsed, false);

  // Pile heavy apples strictly on the right branches -> tips!
  let collapsed = false;
  for (const id of [2, 6, 7, 10, 11, 13]) {
    const res = placeTreePiece(tree, id, 'apple');
    if (res.collapsed) {
      collapsed = true;
      break;
    }
  }
  assert.equal(collapsed, true);

  // AI selects a valid open socket
  const tree2 = createAppleTreeState();
  const move = chooseTreeAIMove(tree2, 'smart', seededRng(5));
  assert.ok(move && typeof move.socketId === 'number');
});

test('Rhino Hero: builds floors, climbs Rhino, and collapses if stacked heavily off-center', () => {
  const rhino = createRhinoState(seededRng(12));
  const first = buildRhinoFloor(rhino, 0);
  assert.equal(first.ok, true);
  assert.equal(first.collapsed, false);

  let collapsed = false;
  for (let i = 0; i < 14 && !collapsed; i++) {
    const r = buildRhinoFloor(rhino, 0.55);
    if (r.collapsed) collapsed = true;
  }
  assert.equal(collapsed, true);

  const rhino2 = createRhinoState(seededRng(19));
  const aiOffset = chooseRhinoAIMove(rhino2, 'smart', seededRng(2));
  assert.ok([-0.5, 0, 0.5].includes(aiOffset));
});

test('Pop-up Pirate: exact hidden trigger pops once within 16 stabs', () => {
  const state = createPirateState(seededRng(33));
  let poppedAt = -1;
  for (let i = 0; i < PIRATE_SLOT_COUNT; i++) {
    const pick = choosePirateAIMove(state, seededRng(33 + i));
    const res = stabPirateSlot(state, pick, i % 2);
    assert.equal(res.ok, true);
    if (res.triggered) {
      poppedAt = i + 1;
      break;
    }
  }
  assert.ok(poppedAt >= 1 && poppedAt <= PIRATE_SLOT_COUNT);
  assert.equal(state.popped, true);
});

test('Crocodile Dentist: hidden sore tooth triggers chomp within 13 presses', () => {
  const state = createCrocState(seededRng(88));
  let chompedAt = -1;
  for (let i = 0; i < CROC_TOOTH_COUNT; i++) {
    const pick = chooseCrocAIMove(state, seededRng(88 + i));
    const res = pressCrocTooth(state, pick);
    assert.equal(res.ok, true);
    if (res.chomped) {
      chompedAt = i + 1;
      break;
    }
  }
  assert.ok(chompedAt >= 1 && chompedAt <= CROC_TOOTH_COUNT);
  assert.equal(state.chomped, true);
});

test("Don't Spill the Beans: dropping beans off-center eventually tips the pot", () => {
  const state = createBeansState(seededRng(17));
  let spilled = false;
  for (let i = 0; i < 20 && !spilled; i++) {
    const res = dropBeans(state, 0.75, 1, i % 2);
    assert.equal(res.ok, true);
    if (res.spilled) spilled = true;
  }
  assert.equal(spilled, true);

  const state2 = createBeansState(seededRng(23));
  const aiX = chooseBeansAIMove(state2, 'smart', seededRng(23));
  assert.ok(aiX >= -0.88 && aiX <= 0.88);
});

test('ICECOOL: flick moves penguin, high-power flick jumps walls, and collects fish', () => {
  const state = createIcecoolState(2);
  const p0 = state.penguins[0];
  // Aim directly at first fish (120, 140) from spawn (74, 86)
  const flick = flickPenguin(state, 0, 46, 54);
  assert.equal(flick.ok, true);
  assert.equal(flick.jumped, false);

  let collected = 0;
  for (let frame = 0; frame < 180; frame++) {
    const step = stepIcecoolPhysics(state, 1 / 60, 0);
    collected += step.collectedFishIds.length;
    if (!step.moving) break;
  }
  assert.ok(collected >= 1, 'Penguin should slide into and collect target fish');
  assert.ok(p0.score >= 1);

  // Full-power flick triggers jump arc (z > 0)
  const highFlick = flickPenguin(state, 1, -150, -40);
  assert.equal(highFlick.jumped, true);
  assert.ok(state.penguins[1].z > 0);

  // AI produces a valid aim vector
  const aim = chooseIcecoolAIMove(state, 1, 'smart', seededRng(4));
  assert.ok(Math.hypot(aim.dx, aim.dy) >= 20);
});

test('ICECOOL: penguin landing directly inside wall center is cleanly ejected (never stuck)', () => {
  const wall = CAMPUS_WALLS[0];
  const penguin = {
    x: wall.x + wall.w / 2,
    y: wall.y + wall.h / 2,
    vx: 100,
    vy: 50,
  };
  resolveCircleRect(penguin, wall);
  const insideX = penguin.x > wall.x - PENGUIN_R + 0.01 && penguin.x < wall.x + wall.w + PENGUIN_R - 0.01;
  const insideY = penguin.y > wall.y - PENGUIN_R + 0.01 && penguin.y < wall.y + wall.h + PENGUIN_R - 0.01;
  assert.equal(insideX && insideY, false, 'Penguin must be ejected completely outside the wall');
});

test('ICECOOL: tied score after all fish collected returns all tied winnerIndices fairly', () => {
  const state = createIcecoolState(3);
  state.fish.forEach((f) => { f.collected = true; });
  state.penguins[0].score = 3;
  state.penguins[1].score = 3;
  state.penguins[2].score = 3;
  state.moving = true;

  const step = stepIcecoolPhysics(state, 1 / 60, 0);
  assert.deepEqual(step.winnerIndices, [0, 1, 2]);
});
