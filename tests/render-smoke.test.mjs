/**
 * Render & Lifecycle Smoke Tests for ALL 9 Game Controllers (Classic + Advanced Modes)
 * Uses a lightweight headless 2D Canvas mock to execute mount -> startRound ->
 * render frames -> AI move -> render frames -> unmount on every game with zero runtime errors,
 * zero RAF leaks, and zero dangling timers after unmount.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_FACTORIES } from '../js/games/registry.js';
import { getOptimalDpr } from '../js/games/canvas-base.js';
import { pointInPoly, drawIsoBox3D } from '../js/games/iso25d.js';

function createMockCanvas(width = 360, height = 440) {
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
    fillRect: noop,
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

const mockAudio = new Proxy({}, { get: () => () => {} });

test('All 9 game controllers mount, render Classic & Advanced modes, run AI moves, and unmount cleanly', () => {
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

  assert.equal(GAME_FACTORIES.length, 9);

  for (const factory of GAME_FACTORIES) {
    const game = factory();
    const modesToTest = game.supportsAdvanced ? ['classic', 'advanced'] : ['classic'];

    for (const ruleMode of modesToTest) {
      rafQueue.length = 0;
      const canvas = createMockCanvas(360, 440);
      let telemetryCount = 0;

      game.mount(canvas, {
        audio: mockAudio,
        getCurrentPlayer: () => players[0],
        getPlayers: () => players,
        onBusy: () => {},
        onHintRefresh: () => {},
        onTelemetry: () => { telemetryCount++; },
        onLog: () => {},
        onToast: () => {},
        onTurnComplete: () => {},
        onRoundEnd: () => {},
      });

      game.startRound({ players, currentPlayerIdx: 0, wobbleEnabled: true, ruleMode });
      game.setTurn({ player: players[0], playerIdx: 0, players });

      assert.equal(typeof game.getTurnHint(), 'string');
      assert.ok(game.getTurnHint().length > 0, `${game.id} (${ruleMode}) getTurnHint must be non-empty`);
      assert.ok(Array.isArray(game.getRules()) && game.getRules().length >= 2, `${game.id} (${ruleMode}) getRules must return rules`);

      for (let f = 0; f < 3; f++) {
        const pending = rafQueue.splice(0, rafQueue.length);
        for (const item of pending) {
          if (item.active) item.cb(performance.now() + f * 16);
        }
      }

      game.triggerAIMove(players[1]);
      for (let f = 0; f < 3; f++) {
        const pending = rafQueue.splice(0, rafQueue.length);
        for (const item of pending) {
          if (item.active) item.cb(performance.now() + 200 + f * 16);
        }
      }

      assert.ok(telemetryCount >= 1, `${game.id} (${ruleMode}) must emit telemetry`);
      const expectedTouch = game.id === 'icecool' ? 'none' : 'pan-y';
      assert.equal(canvas.style.touchAction, expectedTouch, `${game.id} touchAction must be ${expectedTouch}`);
      game.unmount();

      const leftover = rafQueue.splice(0, rafQueue.length);
      for (const item of leftover) {
        if (item.active) item.cb(performance.now() + 500);
      }
      assert.equal(rafQueue.length, 0, `${game.id} (${ruleMode}) must not schedule new RAF after unmount`);
    }
  }
});

test('iso25d: drawIsoBox3D convex-hull hitPoly accurately picks 3D blocks across all 4 orbit quadrants', () => {
  const canvas = createMockCanvas(640, 460);
  const ctx = canvas.getContext('2d');

  for (const deg of [45, 135, 225, 315]) {
    const yaw = (deg * Math.PI) / 180;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const proj = (x, y, z) => {
      const cx3 = x - 1.5;
      const cy3 = y - 1.5;
      const rx = cx3 * cosY - cy3 * sinY;
      const ry = cx3 * sinY + cy3 * cosY;
      return { x: 320 + rx * 30, y: 360 + ry * 30 * 0.45 - z * 18 };
    };

    const geom = drawIsoBox3D(
      ctx,
      proj,
      yaw,
      { x: 0, y: 0, z: 0, dx: 3, dy: 1, dz: 1 },
      { topLight: '#FFF', topDark: '#EEE', left: '#DDD', right: '#CCC', stroke: '#999' }
    );

    assert.ok(geom.hitPoly.length >= 4 && geom.hitPoly.length <= 6, `Invalid hull at yaw=${deg}`);
    assert.equal(pointInPoly(geom.center.x, geom.center.y, geom.hitPoly), true, `Center missed at yaw=${deg}`);
    assert.equal(pointInPoly(geom.topCenter.x, geom.topCenter.y, geom.hitPoly), true, `Top missed at yaw=${deg}`);
    assert.equal(pointInPoly(10, 10, geom.hitPoly), false, `Outside point false-hit at yaw=${deg}`);
  }
});

test('canvas-base: getOptimalDpr caps mobile coarse screens at 1.5 and desktop at 2', () => {
  globalThis.window = { devicePixelRatio: 3, innerWidth: 1440, matchMedia: () => ({ matches: false }) };
  assert.equal(getOptimalDpr(), 2);

  globalThis.window = { devicePixelRatio: 3, innerWidth: 390, matchMedia: () => ({ matches: true }) };
  assert.equal(getOptimalDpr(), 1.5);
});
