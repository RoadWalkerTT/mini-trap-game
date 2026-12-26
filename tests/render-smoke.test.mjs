/**
 * Render & Lifecycle Smoke Tests for ALL 9 Game Controllers
 * Uses a lightweight headless 2D Canvas mock to execute mount -> startRound ->
 * render frame -> AI move -> render frame -> unmount on every game with zero runtime errors.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { createMiniTrapController } from '../js/games/mini-trap-game.js';
import {
  createJengaController,
  createNoahsArkController,
  createAppleTreeController,
  createRhinoHeroController,
} from '../js/games/balance-games.js';
import {
  createPirateController,
  createCrocDentistController,
  createSpillBeansController,
} from '../js/games/trigger-games.js';
import { createIcecoolController } from '../js/games/icecool-game.js';

function createMockCanvas(width = 640, height = 460) {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    save: noop,
    restore: noop,
    clearRect: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  };

  return {
    width,
    height,
    style: {},
    parentElement: {
      getBoundingClientRect: () => ({ width, height }),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    getContext: () => ctx,
    addEventListener: noop,
    removeEventListener: noop,
  };
}

const mockAudio = new Proxy(
  {},
  { get: () => () => {} }
);

const FACTORIES = [
  createMiniTrapController,
  createJengaController,
  createNoahsArkController,
  createAppleTreeController,
  createRhinoHeroController,
  createPirateController,
  createCrocDentistController,
  createSpillBeansController,
  createIcecoolController,
];

test('All 9 game controllers mount, render multiple frames, execute AI moves, and unmount cleanly', () => {
  const rafQueue = [];
  globalThis.window = {
    devicePixelRatio: 2,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.requestAnimationFrame = (cb) => {
    const id = rafQueue.length + 1;
    rafQueue.push({ id, cb, active: true });
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    const item = rafQueue.find((x) => x.id === id);
    if (item) item.active = false;
  };

  const players = [
    { name: '玩家 1', type: 'human', aiLevel: 'smart', colorIdx: 0, wins: 0 },
    { name: '電腦 2', type: 'ai', aiLevel: 'smart', colorIdx: 1, wins: 0 },
  ];

  for (const factory of FACTORIES) {
    rafQueue.length = 0;
    const game = factory();
    const canvas = createMockCanvas(360, 440); // narrow mobile viewport test!
    let telemetryCount = 0;

    game.mount(canvas, {
      audio: mockAudio,
      getCurrentPlayer: () => players[0],
      getPlayers: () => players,
      onBusy: () => {},
      onTelemetry: () => { telemetryCount++; },
      onLog: () => {},
      onToast: () => {},
      onTurnComplete: () => {},
      onRoundEnd: () => {},
    });

    game.startRound({ players, currentPlayerIdx: 0, wobbleEnabled: true });
    game.setTurn({ player: players[0], playerIdx: 0, players });

    // Run 3 animation frames before AI move
    for (let f = 0; f < 3; f++) {
      const pending = rafQueue.splice(0, rafQueue.length);
      for (const item of pending) {
        if (item.active) item.cb(performance.now() + f * 16);
      }
    }

    // Trigger AI move and render 3 more frames
    game.triggerAIMove(players[1]);
    for (let f = 0; f < 3; f++) {
      const pending = rafQueue.splice(0, rafQueue.length);
      for (const item of pending) {
        if (item.active) item.cb(performance.now() + 200 + f * 16);
      }
    }

    assert.ok(telemetryCount >= 1, `${game.id} must emit telemetry`);
    game.unmount();

    // Ensure any remaining queued RAF callbacks are cancelled or no-op after unmount
    const leftover = rafQueue.splice(0, rafQueue.length);
    for (const item of leftover) {
      if (item.active) item.cb(performance.now() + 500);
    }
    assert.equal(rafQueue.length, 0, `${game.id} must not schedule new RAF after unmount`);
  }
});
