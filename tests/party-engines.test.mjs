import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createJengaState,
  getOpenTopSlots,
  pullJengaBlock,
  evaluateJengaStability,
  chooseJengaAIMove,
} from '../js/engines/jenga-engine.js';

import {
  createArkState,
  placeArkAnimal,
  chooseArkAIMove,
} from '../js/engines/noahs-ark-engine.js';

import {
  createAppleTreeState,
  placeTreePiece,
  chooseTreeAIMove,
} from '../js/engines/apple-tree-engine.js';

import {
  createRhinoState,
  buildRhinoFloor,
  chooseRhinoAIMove,
} from '../js/engines/rhino-hero-engine.js';

import {
  PIRATE_SLOT_COUNT,
  createPirateState,
  stabPirateSlot,
  choosePirateAIMove,
} from '../js/engines/pirate-engine.js';

import {
  CROC_TOOTH_COUNT,
  createCrocState,
  pressCrocTooth,
  chooseCrocAIMove,
} from '../js/engines/croc-engine.js';

import {
  createBeansState,
  dropBeans,
  chooseBeansAIMove,
} from '../js/engines/beans-engine.js';

import {
  CAMPUS_W,
  CAMPUS_H,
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
  assert.deepEqual(getOpenTopSlots(jenga), [0, 1, 2]);

  const r1 = pullJengaBlock(jenga, 2, 1, 2);
  assert.equal(r1.ok, true);
  assert.equal(r1.collapsed, false);
  assert.equal(r1.placedSlot, 2);
  assert.equal(r1.placedLevel, 10);
  assert.deepEqual(getOpenTopSlots(jenga), [0, 1]);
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
  assert.equal(pullJengaBlock(fresh, aiMove.level, aiMove.slot, aiMove.stackSlot).collapsed, false);
});

test('Jenga stress: 20 sequential AI pulls terminate cleanly without NaN or crashes', () => {
  const rng = seededRng(2026);
  const jenga = createJengaState(11);
  for (let turn = 0; turn < 20 && !jenga.collapsed; turn++) {
    const move = chooseJengaAIMove(jenga, 'smart', rng);
    assert.ok(move, `AI must find a move on turn ${turn}`);
    const res = pullJengaBlock(jenga, move.level, move.slot, move.stackSlot);
    assert.equal(res.ok, true);
    assert.ok(Number.isFinite(res.evaluation.stability));
    assert.ok(Number.isFinite(res.evaluation.sway));
  }
  assert.ok(jenga.pulledCount >= 5);
});

test("Noah's Ark: balanced placement keeps ark afloat; extreme one-sided stacking tips it", () => {
  const ark = createArkState(seededRng(42));
  assert.equal(ark.deck.length, 15);
  assert.ok(ark.currentCard);

  const centerRes = placeArkAnimal(ark, 0);
  assert.equal(centerRes.ok, true);
  assert.equal(centerRes.spilled, false);

  let tipped = false;
  for (let i = 0; i < 12 && !tipped; i++) {
    const res = placeArkAnimal(ark, 0.9);
    if (res.spilled) tipped = true;
  }
  assert.equal(tipped, true);

  const ark2 = createArkState(seededRng(99));
  placeArkAnimal(ark2, 0.7);
  const aiX = chooseArkAIMove(ark2, 'smart', seededRng(3));
  assert.ok(aiX < 0.2, `Expected AI to counter-balance left/center, got ${aiX}`);
});

test("Noah's Ark advanced: spilling recovers fallen animals into player hand and emptying hand wins", () => {
  const ark = createArkState(seededRng(55), { ruleMode: 'advanced', playerCount: 2 });
  assert.equal(ark.hands[0].length, 4);
  assert.equal(ark.hands[1].length, 4);

  // Deliberately overload right side with player 0's hand until spill occurs
  let spilled = false;
  for (let i = 0; i < 4; i++) {
    const res = placeArkAnimal(ark, 0.92, 0);
    assert.equal(res.ok, true);
    if (res.spilled) {
      spilled = true;
      assert.ok(res.recoveredCount >= 1);
      assert.equal(ark.spilled, false, 'Advanced mode must keep game alive after recovery');
      assert.equal(res.physics.spilled, false, 'Ark must be stable after recovering fallen animals');
      break;
    }
  }
  assert.equal(spilled, true);

  // Player 1 safely places all 4 cards near center -> empties hand and wins!
  const arkWin = createArkState(seededRng(77), { ruleMode: 'advanced', playerCount: 2 });
  let won = false;
  for (let i = 0; i < 4; i++) {
    const x = chooseArkAIMove(arkWin, 'smart', seededRng(77 + i), 1);
    const res = placeArkAnimal(arkWin, x, 1);
    assert.equal(res.ok, true);
    assert.equal(res.spilled, false);
    if (res.handEmpty) won = true;
  }
  assert.equal(won, true);
  assert.equal(arkWin.hands[1].length, 0);
});

test('Arbos Apfel: placing apples only on one side tips the rocking tree', () => {
  const tree = createAppleTreeState();
  assert.equal(placeTreePiece(tree, 0, 'leaf').collapsed, false);
  assert.equal(placeTreePiece(tree, 3, 'leaf').collapsed, false);

  let collapsed = false;
  for (const id of [2, 6, 7, 10, 11, 13]) {
    const res = placeTreePiece(tree, id, 'apple');
    if (res.collapsed) {
      collapsed = true;
      break;
    }
  }
  assert.equal(collapsed, true);

  const tree2 = createAppleTreeState();
  const move = chooseTreeAIMove(tree2, 'smart', seededRng(5));
  assert.ok(move && typeof move.socketId === 'number');
});

test('Arbos Apfel advanced: basket-recovery recovers fallen pieces and emptying basket wins', () => {
  const tree = createAppleTreeState({ ruleMode: 'advanced', playerCount: 2 });
  assert.deepEqual(tree.baskets[0], { apple: 2, leaf: 2 });

  // Balanced placements empty player 0's basket (2 apples + 2 leaves)
  const moves = [
    [0, 'apple'],
    [3, 'apple'],
    [1, 'leaf'],
    [2, 'leaf'],
  ];
  let finalRes = null;
  for (const [sid, kind] of moves) {
    finalRes = placeTreePiece(tree, sid, kind, 0);
    assert.equal(finalRes.ok, true);
    assert.equal(finalRes.collapsed, false);
  }
  assert.equal(finalRes.basketEmpty, true);

  // Overload one side to force recovery
  const tree2 = createAppleTreeState({ ruleMode: 'advanced', playerCount: 2 });
  tree2.baskets[0] = { apple: 5, leaf: 2 };
  let recovered = 0;
  for (const sid of [3, 7, 11, 13, 6]) {
    const res = placeTreePiece(tree2, sid, 'apple', 0);
    if (res.collapsed) {
      recovered = res.recoveredCount;
      assert.equal(tree2.collapsed, false, 'Advanced tree recovers instead of ending round');
      assert.equal(res.physics.collapsed, false, 'Tree must be stable after shaking off pieces');
      break;
    }
  }
  assert.ok(recovered >= 1);
});

test('Rhino Hero: builds floors, climbs Rhino, collapses off-center, and supports advanced special cards', () => {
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

  // Advanced mode: special effects appear and 20-floor stress test stays finite
  const seenEffects = new Set();
  const rng = seededRng(314);
  const adv = createRhinoState(rng, { ruleMode: 'advanced' });
  for (let i = 0; i < 20 && !adv.collapsed; i++) {
    seenEffects.add(adv.nextCard.effect);
    const offset = chooseRhinoAIMove(adv, 'smart', rng);
    const r = buildRhinoFloor(adv, offset);
    assert.equal(r.ok, true);
    assert.ok(Number.isFinite(r.evaluation.stability));
    assert.ok(Number.isFinite(r.evaluation.totalStress));
  }
  assert.ok(
    seenEffects.has('reverse') || seenEffects.has('skip') || seenEffects.has('extra_turn'),
    `Expected advanced special card effects in 20 draws, saw ${[...seenEffects].join(',')}`
  );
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

  const highFlick = flickPenguin(state, 1, -150, -40);
  assert.equal(highFlick.jumped, true);
  assert.ok(state.penguins[1].z > 0);

  const aim = chooseIcecoolAIMove(state, 1, 'smart', seededRng(4));
  assert.ok(Math.hypot(aim.dx, aim.dy) >= 20);
});

test('ICECOOL advanced: Hall Monitor catcher tags runner and wins when all runners arrested', () => {
  const state = createIcecoolState(2, { ruleMode: 'advanced', catcherIdx: 0 });
  assert.equal(state.penguins[0].role, 'catcher');
  assert.equal(state.penguins[1].role, 'runner');

  // Position runner directly ahead of catcher for clean collision test
  state.penguins[0].x = 120;
  state.penguins[0].y = 120;
  state.penguins[1].x = 185;
  state.penguins[1].y = 120;

  flickPenguin(state, 0, 90, 0);
  let tagged = [];
  for (let frame = 0; frame < 120; frame++) {
    const step = stepIcecoolPhysics(state, 1 / 60, 0);
    tagged.push(...step.taggedPlayers);
    if (!step.moving) break;
  }

  assert.deepEqual(tagged, [1]);
  assert.equal(state.penguins[1].tagged, true);
  assert.deepEqual(state.winnerIndices, [0]);
});

test('ICECOOL stress: high-speed corner flicks keep penguin strictly inside campus bounds', () => {
  const state = createIcecoolState(2);
  for (let shot = 0; shot < 10; shot++) {
    const angle = shot * 0.7;
    flickPenguin(state, 0, Math.cos(angle) * 200, Math.sin(angle) * 200);
    for (let f = 0; f < 180; f++) {
      const step = stepIcecoolPhysics(state, 1 / 60, 0);
      const p = state.penguins[0];
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.ok(p.x >= 18 + PENGUIN_R - 0.1 && p.x <= CAMPUS_W - 18 - PENGUIN_R + 0.1);
      assert.ok(p.y >= 18 + PENGUIN_R - 0.1 && p.y <= CAMPUS_H - 18 - PENGUIN_R + 0.1);
      if (!step.moving) break;
    }
  }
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
