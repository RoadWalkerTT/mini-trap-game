/**
 * Pop-up Pirate (海盜桶) — 2.5D Barrel with Sword-Thrust Animation, Shockwave & Confetti Launch
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
import {
  PIRATE_SLOT_COUNT,
  createPirateState,
  stabPirateSlot,
  choosePirateAIMove,
} from '../engines/pirate-engine.js';

export function createPirateController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let hoveredSlotId = null;
  let slotHitBoxes = [];
  let swordAnims = new Map(); // slotId -> 0..1 thrust progress
  let shockwaves = [];
  let confetti = [];
  let pirateLaunchY = 0;
  let pirateLaunchVy = 0;
  let pirateSpin = 0;
  let shake = 0;

  function emitTelemetry(lastRes = null) {
    const rem = PIRATE_SLOT_COUNT - state.swordsPlaced;
    const riskPct = state.popped ? 100 : Math.round((1 / Math.max(1, rem)) * 100);
    const stability = lastRes ? lastRes.stability : Math.max(5, 100 - riskPct);
    const status = lastRes ? lastRes.status : state.popped ? 'collapsed' : riskPct >= 25 ? 'danger' : riskPct >= 12 ? 'warning' : 'safe';

    api.onTelemetry({
      stability,
      status,
      label: '機關安全機率',
      counters: [
        { label: '已插寶劍', value: `${state.swordsPlaced} 把`, swatch: 'pink' },
        { label: '剩餘孔洞', value: `${rem} 個`, swatch: 'white' },
      ],
    });
  }

  function executeStab(slotId) {
    if (!interactive || state.popped) return;
    interactive = false;
    api.onBusy(true);

    const player = api.getCurrentPlayer();
    const res = stabPirateSlot(state, slotId, player.colorIdx ?? 0);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    swordAnims.set(slotId, 0);
    const hitSlotObj = slotHitBoxes.find((s) => s.id === slotId);
    if (hitSlotObj) {
      shockwaves.push({ x: hitSlotObj.x, y: hitSlotObj.y, r: 6, life: 1 });
    }

    if (res.triggered) {
      api.audio.playSpringBoing();
      pirateLaunchVy = -620;
      shake = 12;
      const cx = host.width / 2;
      const topY = host.height * 0.34;
      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 210;
        confetti.push({
          x: cx,
          y: topY,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 140,
          color: PLAYER_HEX_COLORS[i % 4],
          size: 4 + Math.random() * 4,
          life: 1,
        });
      }
      api.onLog(`${player.name} 插入第 ${slotId + 1} 號孔，觸發彈簧機關！海盜飛天啦！`);
      emitTelemetry(res);
      api.onRoundEnd({ loser: player, summary: `第 ${state.swordsPlaced} 把劍觸發機關` });
      return;
    }

    api.audio.playPlasticClick(0.95 + state.swordsPlaced * 0.03);
    shake = 2.8;
    api.onLog(`${player.name} 穩穩插入第 ${slotId + 1} 號孔，安全過關！`);
    emitTelemetry(res);
    host.schedule(() => api.onTurnComplete(), 220);
  }

  function drawPirateHead(ctx, x, y, spin, popped) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);

    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -34, 48, 22, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(-42, -38, 84, 12, 6);
    ctx.fill();

    ctx.fillStyle = '#FDE6C4';
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -10, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(-12, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-28, -24);
    ctx.lineTo(14, -28);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(13, -14, popped ? 5.5 : 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 6, 26, 0.15, Math.PI - 0.15);
    ctx.fill();

    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    if (popped) ctx.ellipse(0, 4, 8, 10, 0, 0, Math.PI * 2);
    else ctx.arc(0, 0, 8, 0, Math.PI);
    ctx.fill();

    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    slotHitBoxes = [];
    if (!state) return;

    ctx.save();
    if (shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 1.4);
    }

    const cx = w / 2;
    const barrelY = h * 0.58;
    const barrelW = Math.min(236, w * 0.62);
    const barrelH = Math.min(244, h * 0.50);

    ctx.fillStyle = 'rgba(130, 50, 80, 0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, barrelY + barrelH * 0.54, barrelW * 0.65, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    const idleBob = state.popped ? 0 : Math.sin(now * 0.005) * 3;
    drawPirateHead(ctx, cx, barrelY - barrelH * 0.52 + idleBob + pirateLaunchY, pirateSpin, state.popped);

    const bGrad = ctx.createLinearGradient(cx - barrelW / 2, barrelY, cx + barrelW / 2, barrelY);
    bGrad.addColorStop(0, '#9A5122');
    bGrad.addColorStop(0.35, '#D4844A');
    bGrad.addColorStop(0.65, '#C06E35');
    bGrad.addColorStop(1, '#7C3E16');

    ctx.beginPath();
    ctx.moveTo(cx - barrelW * 0.44, barrelY - barrelH / 2);
    ctx.quadraticCurveTo(cx - barrelW * 0.58, barrelY, cx - barrelW * 0.42, barrelY + barrelH / 2);
    ctx.lineTo(cx + barrelW * 0.42, barrelY + barrelH / 2);
    ctx.quadraticCurveTo(cx + barrelW * 0.58, barrelY, cx + barrelW * 0.44, barrelY - barrelH / 2);
    ctx.closePath();
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.roundRect(cx - barrelW * 0.48, barrelY - barrelH * 0.34, barrelW * 0.96, 12, 6);
    ctx.roundRect(cx - barrelW * 0.47, barrelY + barrelH * 0.28, barrelW * 0.94, 12, 6);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(cx, barrelY - barrelH / 2, barrelW * 0.44, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 16 sword slots in spacious 4x4 staggered grid
    for (let i = 0; i < PIRATE_SLOT_COUNT; i++) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const stagger = row % 2 === 0 ? -0.05 : 0.05;
      const t = (col / 3) * 1.64 - 0.82 + stagger;
      const sx = cx + t * (barrelW * 0.44);
      const sy = barrelY - barrelH * 0.24 + row * (barrelH * 0.165) + Math.abs(t) * 5;
      const slot = state.slots[i];
      const isHov = hoveredSlotId === i && slot.occupiedBy === null && interactive;

      ctx.beginPath();
      ctx.roundRect(sx - 9, sy - 6, 18, 12, 4);
      ctx.fillStyle = slot.occupiedBy !== null ? '#1E293B' : isHov ? '#FF2E88' : '#3B1E0D';
      ctx.fill();
      ctx.lineWidth = isHov ? 2.2 : 1.2;
      ctx.strokeStyle = isHov ? '#FFFFFF' : '#F3C79B';
      ctx.stroke();

      if (slot.occupiedBy !== null) {
        const swordColor = PLAYER_HEX_COLORS[slot.occupiedBy % 4];
        const dir = t < 0 ? -1 : 1;
        const angle = dir * (0.22 + Math.abs(t) * 0.32);
        const animP = swordAnims.has(i) ? swordAnims.get(i) : 1;
        const thrustOffset = (1 - animP) * 34 * dir;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.translate(thrustOffset, 0);
        ctx.fillStyle = swordColor;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(dir > 0 ? 4 : -42, -4, 38, 8, 4);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(dir > 0 ? 8 : -14, -12, 6, 24, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        slotHitBoxes.push({ id: i, x: sx, y: sy, r: 16 });
      }
    }

    // Expanding shockwaves & confetti
    for (const sw of shockwaves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.life);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const c of confetti) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, c.life);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function hitSlot(pos) {
    for (const s of slotHitBoxes) {
      if (Math.hypot(pos.x - s.x, pos.y - s.y) <= s.r) return s.id;
    }
    return null;
  }

  return {
    id: 'pirate-barrel',
    name: '海盜桶',
    englishName: 'Pop-up Pirate',
    category: 'trigger',
    categoryLabel: '輪流觸發機關',
    supportsAdvanced: false,
    badgeText: '每回合插 1 把劍',
    getTurnHint: () => '點擊木桶上任意 1 個空孔插入寶劍，小心觸發隱藏彈簧機關！',
    getRules: () => [
      '木桶共有 16 個插孔，每局隨機隱藏 1 個彈簧觸發機關。',
      '玩家輪流選擇 1 個空孔插入代表色寶劍；剩餘孔洞越少，觸發機率越高。',
      '插中隱藏機關讓海盜彈飛出桶的玩家落敗！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredSlotId = interactive ? hitSlot(pos) : null;
          canvas.style.cursor = hoveredSlotId !== null ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredSlotId = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredSlotId = null;
          if (!interactive) return;
          const id = hitSlot(pos);
          if (id !== null) executeStab(id);
        },
        onUpdate: (dt) => {
          if (shake > 0.05) shake *= Math.pow(0.015, dt);
          else shake = 0;
          for (const [id, p] of swordAnims.entries()) {
            const next = Math.min(1, p + dt * 7.5);
            if (next >= 1) swordAnims.delete(id);
            else swordAnims.set(id, next);
          }
          for (let i = shockwaves.length - 1; i >= 0; i--) {
            shockwaves[i].r += 85 * dt;
            shockwaves[i].life -= dt * 3.4;
            if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
          }
          for (let i = confetti.length - 1; i >= 0; i--) {
            confetti[i].vy += 520 * dt;
            confetti[i].x += confetti[i].vx * dt;
            confetti[i].y += confetti[i].vy * dt;
            confetti[i].life -= dt * 0.9;
            if (confetti[i].life <= 0) confetti.splice(i, 1);
          }
          if (state && state.popped) {
            pirateLaunchY += pirateLaunchVy * dt;
            pirateLaunchVy += 720 * dt;
            pirateSpin += 7 * dt;
          }
        },
        onDraw: draw,
      });
      host.mount();
    },
    unmount() {
      if (host) host.unmount();
      host = null;
    },
    startRound() {
      host?.clearTimers();
      state = createPirateState();
      swordAnims.clear();
      shockwaves = [];
      confetti = [];
      hoveredSlotId = null;
      pirateLaunchY = 0;
      pirateLaunchVy = 0;
      pirateSpin = 0;
      shake = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      interactive = !state.popped && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove() {
      const id = choosePirateAIMove(state);
      if (id !== null) {
        interactive = true;
        executeStab(id);
      }
    },
  };
}
