import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  createDefaultPersistedState,
  sanitizePersistedState,
  loadPersistedState,
  savePersistedState,
  clearPersistedState,
} from '../js/storage.js';

import {
  createPartyCup,
  getCurrentCupGameId,
  recordCupRoundResult,
} from '../js/party-cup.js';

function createMockStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
}

function seededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('storage: saves, reloads, and clears valid state cleanly', () => {
  const mock = createMockStorage();
  const sample = {
    players: [
      { name: '  小明  ', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 3 },
      { name: '電腦隊友', type: 'ai', aiLevel: 'casual', colorIdx: 1, wins: 1 },
    ],
    soundEnabled: false,
    wobbleEnabled: false,
    tabletopFlip: true,
    activeGameId: 'icecool',
    ruleModes: { jenga: 'advanced', icecool: 'classic', bogus: 'invalid' },
  };

  assert.equal(savePersistedState(sample, mock), true);
  const loaded = loadPersistedState(mock);
  assert.equal(loaded.schemaVersion, SCHEMA_VERSION);
  assert.equal(loaded.players[0].name, '小明');
  assert.equal(loaded.players[0].wins, 3);
  assert.equal(loaded.players[1].type, 'ai');
  assert.equal(loaded.players[1].aiLevel, 'casual');
  assert.equal(loaded.soundEnabled, false);
  assert.equal(loaded.tabletopFlip, true);
  assert.equal(loaded.activeGameId, 'icecool');
  assert.deepEqual(loaded.ruleModes, { jenga: 'advanced', icecool: 'classic' });

  assert.equal(clearPersistedState(mock), true);
  assert.equal(mock.getItem(STORAGE_KEY), null);
  assert.deepEqual(loadPersistedState(mock), createDefaultPersistedState());
});

test('storage: falls back safely on corrupted JSON, wrong schemaVersion, or invalid players', () => {
  const mock = createMockStorage();
  mock.setItem(STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadPersistedState(mock), createDefaultPersistedState());

  mock.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 999, players: [] }));
  assert.deepEqual(loadPersistedState(mock), createDefaultPersistedState());

  const sanitized = sanitizePersistedState({
    schemaVersion: SCHEMA_VERSION,
    players: [{ name: '', type: 'hacker', wins: -5 }], // invalid length (1 < 2)
    soundEnabled: 'yes',
  });
  assert.equal(sanitized.players.length, 2);
  assert.equal(sanitized.soundEnabled, true);
});

test('Party Cup: drafts distinct games, accumulates scores, and crowns sole or tied champions', () => {
  const allGames = ['mini-trap', 'jenga', 'noahs-ark', 'apple-tree', 'rhino-hero', 'pirate-barrel', 'croc-dentist', 'spill-beans', 'icecool'];
  const players = [{ name: '玩家 1' }, { name: '玩家 2' }, { name: '玩家 3' }];

  const cup3 = createPartyCup(allGames, players, { totalRounds: 3, rng: seededRng(11) });
  assert.equal(cup3.schedule.length, 3);
  assert.equal(new Set(cup3.schedule).size, 3, 'Schedule must contain distinct games');
  assert.equal(getCurrentCupGameId(cup3), cup3.schedule[0]);

  const r1 = recordCupRoundResult(cup3, [0], players);
  assert.equal(r1.finished, false);
  assert.equal(r1.nextGameId, cup3.schedule[1]);
  assert.deepEqual(r1.scores, [1, 0, 0]);

  const r2 = recordCupRoundResult(cup3, [1], players);
  assert.equal(r2.finished, false);
  assert.equal(r2.nextGameId, cup3.schedule[2]);

  const r3 = recordCupRoundResult(cup3, [0], players);
  assert.equal(r3.finished, true);
  assert.equal(r3.nextGameId, null);
  assert.deepEqual(r3.championIndices, [0]);
  assert.deepEqual(r3.championNames, ['玩家 1']);
  assert.equal(r3.maxScore, 2);
  assert.equal(getCurrentCupGameId(cup3), null);
  assert.equal(recordCupRoundResult(cup3, [1], players), null);

  // 5-round cup tie test (co-champions)
  const cup5 = createPartyCup(allGames, players.slice(0, 2), { totalRounds: 5, rng: seededRng(99) });
  assert.equal(cup5.schedule.length, 5);
  assert.equal(new Set(cup5.schedule).size, 5);
  recordCupRoundResult(cup5, [0], players.slice(0, 2));
  recordCupRoundResult(cup5, [1], players.slice(0, 2));
  recordCupRoundResult(cup5, [0], players.slice(0, 2));
  recordCupRoundResult(cup5, [1], players.slice(0, 2));
  const finalTie = recordCupRoundResult(cup5, [0, 1], players.slice(0, 2));
  assert.equal(finalTie.finished, true);
  assert.deepEqual(finalTie.championIndices, [0, 1]);
  assert.equal(finalTie.maxScore, 3);
});
