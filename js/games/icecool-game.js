/**
 * Interactive Canvas Controller for Category 3: 企鵝主題／手指彈射類
 * - ICECOOL (冰酷企鵝) — Drag-and-flick roly-poly penguins across icy school rooms!
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
import {
  CAMPUS_W,
  CAMPUS_H,
  CAMPUS_WALLS,
  PENGUIN_R,
  FISH_R,
  WIN_SCORE,
  createIcecoolState,
  flickPenguin,
  stepIcecoolPhysics,
  chooseIcecoolAIMove,
} from '../engines/icecool-engine.js';

export function createIcecoolController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let activePlayerIdx = 0;
  let dragging = false;
  let dragCur = null;
  let turnResolved = true;

  function getScaleTransform() {
    const padX = 16;
    const padY = 16;
    const scale = Math.min((host.width - padX * 2) / CAMPUS_W, (host.height - padY * 2) / CAMPUS_H);
    const ox = (host.width - CAMPUS_W * scale) / 2;
    const oy = (host.height - CAMPUS_H * scale) / 2;
    return { scale, ox, oy };
  }

  function toCampus(pos) {
    const { scale, ox, oy } = getScaleTransform();
    return {
      x: (pos.x - ox) / scale,
      y: (pos.y - oy) / scale,
    };
  }

  function emitTelemetry() {
    const remainingFish = state.fish.filter((f) => !f.collected).length;
    const leader = [...state.penguins].sort((a, b) => b.score - a.score)[0];
    const progress = Math.min(100, Math.round(((leader?.score || 0) / WIN_SCORE) * 100));

    api.onTelemetry({
      stability: progress,
      status: progress >= 80 ? 'danger' : progress >= 40 ? 'warning' : 'safe',
      label: `領先搶魚進度（先集滿 ${WIN_SCORE} 條魚勝出）`,
      counters: [
        { label: '場上剩魚', value: `${remainingFish} 條`, swatch: 'pink' },
        { label: '最高得分', value: `${leader?.score || 0} / ${WIN_SCORE}`, swatch: 'white' },
      ],
    });
  }

  function launchFlick(dx, dy) {
    const res = flickPenguin(state, activePlayerIdx, dx, dy);
    if (!res.ok) return false;
    interactive = false;
    turnResolved = false;
    api.onBusy(true);
    api.audio.playIceFlick(res.jumped);
    const player = api.getCurrentPlayer();
    api.onLog(`${player.name} ${res.jumped ? '強力蓄力跳躍彈射' : '滑行彈射'}企鵝！`);
    return true;
  }

  function onUpdate(dt) {
    if (!state || !state.moving) return;

    const step = stepIcecoolPhysics(state, dt, activePlayerIdx);
    if (step.collectedFishIds.length > 0) {
      api.audio.playFishDing();
      emitTelemetry();
    }
    if (step.bumpedPlayers.length > 0) {
      api.audio.playWoodTap(1.3);
    }

    if (!step.moving && !turnResolved) {
      turnResolved = true;
      emitTelemetry();

      if (state.lastCollectedCount > 0) {
        api.onLog(`${api.getCurrentPlayer().name} 搶到 ${state.lastCollectedCount} 條金魚！`);
      }

      if (step.winnerIndices && step.winnerIndices.length > 0) {
        const players = api.getPlayers();
        const coWinners = step.winnerIndices.map((idx) => players[idx]).filter(Boolean);
        const topScore = state.penguins[step.winnerIndices[0]].score;
        const isTie = coWinners.length > 1;
        const names = coWinners.map((w) => w.name).join('、');

        api.onRoundEnd({
          winners: coWinners,
          customTitle: isTie ? `同分平手！並列冠軍！` : `${names} 搶魚大賽奪冠！`,
          customSub: isTie
            ? `並列冠軍：${names}（各得 ${topScore} 條金魚）`
            : `最終以 ${topScore} 條金魚稱霸冰酷校園`,
          summary: state.penguins
            .map((p, idx) => `${players[idx]?.name || `P${idx + 1}`}: ${p.score} 魚`)
            .join(' · '),
        });
        return;
      }

      api.onTurnComplete();
    }
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    if (!state) return;

    const { scale, ox, oy } = getScaleTransform();
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // Outer icy school box frame
    ctx.fillStyle = '#E0F2FE';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(12, 12, CAMPUS_W - 24, CAMPUS_H - 24, 18);
    ctx.fill();
    ctx.stroke();

    // Subtle ice tile grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1.5;
    for (let x = 60; x < CAMPUS_W - 20; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, CAMPUS_H - 16);
      ctx.stroke();
    }
    for (let y = 60; y < CAMPUS_H - 20; y += 56) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(CAMPUS_W - 16, y);
      ctx.stroke();
    }

    // Classroom walls (jumpable low ice partitions)
    for (const wall of CAMPUS_WALLS) {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 5);
      ctx.fill();
      ctx.stroke();
    }

    // Golden Fish tokens
    for (const f of state.fish) {
      if (f.collected) continue;
      const bob = Math.sin(now * 0.006 + f.id) * 2.5;
      ctx.save();
      ctx.translate(f.x, f.y + bob);
      // Glow halo
      ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, FISH_R + 5, 0, Math.PI * 2);
      ctx.fill();

      // Golden fish body
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-2, 0, 11, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tail fin
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(15, -6);
      ctx.lineTo(15, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Slingshot aim line when dragging active penguin
    const activeP = state.penguins[activePlayerIdx];
    if (dragging && activeP && dragCur) {
      const pullX = activeP.x - dragCur.x;
      const pullY = activeP.y - dragCur.y;
      const mag = Math.min(150, Math.hypot(pullX, pullY));
      const power = mag / 150;
      const isJump = power >= 0.82;
      const nx = mag > 0.1 ? pullX / Math.hypot(pullX, pullY) : 0;
      const ny = mag > 0.1 ? pullY / Math.hypot(pullX, pullY) : 0;

      // Forward trajectory arrow
      ctx.strokeStyle = isJump ? '#F59E0B' : '#EC4899';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(activeP.x, activeP.y);
      ctx.lineTo(activeP.x + nx * mag * 1.45, activeP.y + ny * mag * 1.45);
      ctx.stroke();
      ctx.setLineDash([]);

      // Power badge
      ctx.fillStyle = isJump ? '#F59E0B' : '#EC4899';
      ctx.beginPath();
      ctx.roundRect(activeP.x - 42, activeP.y - 44, 84, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 11px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isJump ? '跳牆蓄力！' : `力道 ${Math.round(power * 100)}%`, activeP.x, activeP.y - 33);
    }

    // Roly-poly Penguins
    for (const p of state.penguins) {
      const isActive = p.playerIdx === activePlayerIdx && interactive && !state.moving;
      const pColor = PLAYER_HEX_COLORS[p.playerIdx % 4];

      // Ground shadow (shrinks & offsets when jumping!)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4, PENGUIN_R * (1 - p.z * 0.008), PENGUIN_R * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      // Active turn pulsing ring
      if (isActive) {
        const rPulse = PENGUIN_R + 7 + Math.sin(now * 0.008) * 3;
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(p.x, p.y - p.z * 0.85);
      const jumpScale = 1 + p.z * 0.008;
      ctx.scale(jumpScale, jumpScale);

      // Penguin outer color ring & body
      ctx.fillStyle = pColor;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, PENGUIN_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White penguin belly
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 2, PENGUIN_R * 0.6, 0, Math.PI * 2);
      ctx.fill();

      // Cute eyes & orange beak
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(-4.5, -3, 2.2, 0, Math.PI * 2);
      ctx.arc(4.5, -3, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.moveTo(-3.5, 1);
      ctx.lineTo(3.5, 1);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();

      // Score badge on top-right
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(13, -13, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.font = '800 10px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.score), 13, -13);

      ctx.restore();
    }

    ctx.restore();
  }

  return {
    id: 'icecool',
    name: '冰酷企鵝',
    englishName: 'ICECOOL',
    category: 'flick',
    categoryLabel: '企鵝主題／手指彈射',
    badgeText: '拖曳企鵝彈射搶魚',
    turnHintHuman: '按住你的企鵝往反方向拖曳蓄力並放開彈射（蓄力超過 82% 可跳過矮牆！）',
    rules: [
      '輪流按住自己代表色的企鵝往反方向拖曳瞄準，放開即在冰面校園滑行、反彈並撞開對手。',
      '蓄力拉滿超過 82% 會觸發《冰酷企鵝》招牌「跳牆彈射」，直接飛躍教室內牆捷徑搶魚！',
      '率先收集滿 5 條金魚（或搶完場上全部 9 條魚時最高分）的玩家獲勝！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        trackPointerGlobally: true,
        onPointerMove: (pos) => {
          if (dragging) {
            dragCur = toCampus(pos);
            return;
          }
          if (!interactive || !state || state.moving) {
            canvas.style.cursor = 'default';
            return;
          }
          if (pos.x < 0 || pos.y < 0 || pos.x > host.width || pos.y > host.height) return;
          const cp = toCampus(pos);
          const p = state.penguins[activePlayerIdx];
          canvas.style.cursor = p && Math.hypot(cp.x - p.x, cp.y - p.y) <= PENGUIN_R + 24 ? 'grab' : 'default';
        },
        onPointerDown: (pos) => {
          if (!interactive || !state || state.moving) return;
          const cp = toCampus(pos);
          const p = state.penguins[activePlayerIdx];
          if (p && Math.hypot(cp.x - p.x, cp.y - p.y) <= PENGUIN_R + 34) {
            dragging = true;
            dragCur = cp;
            canvas.style.cursor = 'grabbing';
          }
        },
        onPointerUp: (pos) => {
          if (!dragging) return;
          dragging = false;
          canvas.style.cursor = 'default';
          const p = state.penguins[activePlayerIdx];
          const cp = toCampus(pos);
          dragCur = null;
          if (!p) return;
          const dx = p.x - cp.x;
          const dy = p.y - cp.y;
          launchFlick(dx, dy);
        },
        onUpdate,
        onDraw: draw,
      });
      host.mount();
    },
    unmount() {
      dragging = false;
      if (host) host.unmount();
      host = null;
    },
    startRound({ players, currentPlayerIdx = 0 }) {
      state = createIcecoolState(players.length);
      activePlayerIdx = currentPlayerIdx;
      dragging = false;
      dragCur = null;
      turnResolved = true;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player, playerIdx }) {
      activePlayerIdx = playerIdx;
      interactive = state.winnerIdx === null && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove(player) {
      const aim = chooseIcecoolAIMove(state, activePlayerIdx, player.aiLevel);
      launchFlick(aim.dx, aim.dy);
    },
  };
}
