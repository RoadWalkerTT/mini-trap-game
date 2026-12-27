/**
 * ICECOOL (冰酷企鵝) — Upgraded with Frost Skid Trails, Wall Sparkles, Facing Rotation,
 * and Phase 3 Advanced Non-Symmetric Mode (風紀股長抓人 vs 翹課企鵝搶魚)!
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
  let ruleMode = 'classic';
  let interactive = true;
  let activePlayerIdx = 0;
  let dragging = false;
  let dragCur = null;
  let turnResolved = true;
  let skidTrails = [];
  let sparkles = [];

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
    return { x: (pos.x - ox) / scale, y: (pos.y - oy) / scale };
  }

  function emitTelemetry() {
    const remainingFish = state.fish.filter((f) => !f.collected).length;
    if (ruleMode === 'advanced') {
      const runners = state.penguins.filter((p) => p.role === 'runner');
      const taggedCount = runners.filter((r) => r.tagged).length;
      const topRunner = Math.max(0, ...runners.map((r) => r.score));
      const progress = Math.min(100, Math.round((Math.max(topRunner / 4, taggedCount / Math.max(1, runners.length))) * 100));
      api.onTelemetry({
        stability: progress,
        status: progress >= 75 ? 'danger' : progress >= 40 ? 'warning' : 'safe',
        label: '校園追逐進度（抓光逃犯或搶滿 4 魚勝）',
        counters: [
          { label: '已逮捕', value: `${taggedCount} / ${runners.length}`, swatch: 'pink' },
          { label: '剩餘金魚', value: `${remainingFish} 條`, swatch: 'white' },
        ],
      });
      return;
    }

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
    const roleTag = state.penguins[activePlayerIdx]?.role === 'catcher' ? '【風紀股長】' : '';
    api.onLog(`${roleTag}${player.name} ${res.jumped ? '強力蓄力跳牆彈射' : '滑行彈射'}企鵝！`);
    return true;
  }

  function onUpdate(dt) {
    for (let i = skidTrails.length - 1; i >= 0; i--) {
      skidTrails[i].life -= dt * 1.6;
      if (skidTrails[i].life <= 0) skidTrails.splice(i, 1);
    }
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt * 2.8;
      if (s.life <= 0) sparkles.splice(i, 1);
    }

    if (!state || !state.moving) return;

    // Leave frost skid trails behind moving penguins on the ice!
    for (const p of state.penguins) {
      if (p.z === 0 && Math.hypot(p.vx, p.vy) > 55 && skidTrails.length < 90) {
        skidTrails.push({ x: p.x, y: p.y, r: 4 + Math.random() * 2, life: 0.7 });
      }
    }

    const step = stepIcecoolPhysics(state, dt, activePlayerIdx);
    if (step.collectedFishIds.length > 0) {
      api.audio.playFishDing();
      emitTelemetry();
    }
    if (step.taggedPlayers.length > 0) {
      api.audio.playSpringBoing();
      const players = api.getPlayers();
      for (const tid of step.taggedPlayers) {
        api.onLog(`【逮捕】風紀股長成功逮捕了 ${players[tid]?.name || `玩家 ${tid + 1}`}！`);
      }
      emitTelemetry();
    }
    if (step.bumpedPlayers.length > 0) {
      api.audio.playWoodTap(1.3);
    }
    for (const wh of step.wallHits) {
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * Math.PI * 2;
        sparkles.push({ x: wh.x, y: wh.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, life: 0.9 });
      }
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
        const names = coWinners.map((w) => w.name).join('、');
        const isCatcherWin = ruleMode === 'advanced' && step.winnerIndices[0] === state.catcherIdx;
        const isTie = coWinners.length > 1;

        api.onRoundEnd({
          winners: coWinners,
          customTitle: isCatcherWin
            ? `風紀股長 ${names} 全員逮捕勝利！`
            : isTie
              ? '同分平手！並列冠軍！'
              : `${names} 搶魚大賽奪冠！`,
          customSub: isCatcherWin
            ? '所有翹課企鵝已被捉拿歸案！'
            : `勝出者：${names}`,
          summary: state.penguins
            .map((p, idx) => `${players[idx]?.name || `P${idx + 1}`}: ${p.role === 'catcher' ? `抓 ${p.score}` : `${p.score} 魚`}`)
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

    ctx.fillStyle = '#E0F2FE';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(12, 12, CAMPUS_W - 24, CAMPUS_H - 24, 18);
    ctx.fill();
    ctx.stroke();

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

    // Frost skid trails on ice
    for (const t of skidTrails) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, t.life) * 0.75})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const wall of CAMPUS_WALLS) {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 5);
      ctx.fill();
      ctx.stroke();
    }

    for (const f of state.fish) {
      if (f.collected) continue;
      const bob = Math.sin(now * 0.006 + f.id) * 2.5;
      ctx.save();
      ctx.translate(f.x, f.y + bob);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, FISH_R + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-2, 0, 11, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(15, -6);
      ctx.lineTo(15, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const activeP = state.penguins[activePlayerIdx];
    if (dragging && activeP && dragCur) {
      const pullX = activeP.x - dragCur.x;
      const pullY = activeP.y - dragCur.y;
      const rawMag = Math.hypot(pullX, pullY);
      const mag = Math.min(150, rawMag);
      const power = mag / 150;
      const isJump = power >= 0.82;
      const nx = rawMag > 0.1 ? pullX / rawMag : 0;
      const ny = rawMag > 0.1 ? pullY / rawMag : 0;

      ctx.strokeStyle = isJump ? '#F59E0B' : '#EC4899';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(activeP.x, activeP.y);
      ctx.lineTo(activeP.x + nx * mag * 1.45, activeP.y + ny * mag * 1.45);
      ctx.stroke();
      ctx.setLineDash([]);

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

    // Penguins
    for (const p of state.penguins) {
      const isActive = p.playerIdx === activePlayerIdx && interactive && !state.moving;
      const pColor = PLAYER_HEX_COLORS[p.playerIdx % 4];

      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4, PENGUIN_R * Math.max(0.55, 1 - p.z * 0.008), PENGUIN_R * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isActive) {
        const rPulse = PENGUIN_R + 7 + Math.sin(now * 0.008) * 3;
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      ctx.globalAlpha = p.tagged ? 0.45 : 1;
      ctx.translate(p.x, p.y - p.z * 0.85);
      const jumpScale = 1 + p.z * 0.008;
      ctx.scale(jumpScale, jumpScale);

      // Rotate head/beak gently toward movement direction
      ctx.save();
      ctx.rotate(p.facing + Math.PI / 2);

      ctx.fillStyle = pColor;
      ctx.strokeStyle = p.role === 'catcher' ? '#FACC15' : '#FFFFFF';
      ctx.lineWidth = p.role === 'catcher' ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, PENGUIN_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, -1, PENGUIN_R * 0.58, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(-4.5, -5, 2.2, 0, Math.PI * 2);
      ctx.arc(4.5, -5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.moveTo(-3.5, -10);
      ctx.lineTo(3.5, -10);
      ctx.lineTo(0, -16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Score / Role badge
      ctx.fillStyle = p.role === 'catcher' ? '#DC2626' : '#0F172A';
      ctx.beginPath();
      ctx.arc(13, -13, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.font = '800 9.5px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.role === 'catcher' ? '抓' : String(p.score), 13, -13);

      ctx.restore();
    }

    // Wall impact ice sparkles
    for (const s of sparkles) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, s.life)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  return {
    id: 'icecool',
    name: '冰酷企鵝',
    englishName: 'ICECOOL',
    category: 'flick',
    categoryLabel: '企鵝主題／手指彈射',
    supportsAdvanced: true,
    advancedLabel: '進階：風紀股長抓人模式',
    badgeText: '拖曳企鵝彈射搶魚',
    getTurnHint: () => {
      if (ruleMode === 'advanced') {
        const activeP = state?.penguins[activePlayerIdx];
        if (activeP?.role === 'catcher') {
          return '【風紀股長回合】按住你的企鵝蓄力撞擊逮捕所有翹課企鵝！';
        }
        return '【翹課企鵝回合】躲避風紀股長並彈射搶滿 4 條金魚勝出（超過 82% 可跳牆）！';
      }
      return '按住你的企鵝往反方向拖曳蓄力並放開彈射（蓄力超過 82% 可跳過矮牆！）';
    },
    getRules: () => [
      '按住自己代表色的企鵝往反方向拖曳瞄準，放開即在冰面校園滑行反彈；蓄力超過 82% 可觸發招牌「跳牆彈射」！',
      ruleMode === 'advanced'
        ? '【進階規則：風紀股長抓人】1 號先手擔任風紀股長（黃框「抓」字徽章），撞到其他企鵝即可逮捕；其餘玩家需邊躲避邊搶滿 4 條魚勝出！'
        : '【標準規則：搶魚競速】全員同場競速搶魚，率先收集滿 5 條魚（或搶完 9 條魚最高分）獲勝！',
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
          canvas.style.cursor = p && !p.tagged && Math.hypot(cp.x - p.x, cp.y - p.y) <= PENGUIN_R + 24 ? 'grab' : 'default';
        },
        onPointerDown: (pos) => {
          if (!interactive || !state || state.moving) return;
          const cp = toCampus(pos);
          const p = state.penguins[activePlayerIdx];
          if (p && !p.tagged && Math.hypot(cp.x - p.x, cp.y - p.y) <= PENGUIN_R + 34) {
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
          launchFlick(p.x - cp.x, p.y - cp.y);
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
    startRound({ players, currentPlayerIdx = 0, ruleMode: rm = 'classic' }) {
      host?.clearTimers();
      ruleMode = rm;
      state = createIcecoolState(players.length, { ruleMode, catcherIdx: currentPlayerIdx });
      activePlayerIdx = currentPlayerIdx;
      dragging = false;
      dragCur = null;
      skidTrails = [];
      sparkles = [];
      turnResolved = true;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player, playerIdx }) {
      activePlayerIdx = playerIdx;
      const p = state.penguins[playerIdx];
      // Skip tagged runners cleanly in advanced mode
      if (p && p.tagged && state.winnerIdx === null) {
        interactive = false;
        host.schedule(() => api.onTurnComplete(), 160);
        return;
      }
      interactive = state.winnerIdx === null && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove(player) {
      const p = state.penguins[activePlayerIdx];
      if (p && p.tagged) return;
      const aim = chooseIcecoolAIMove(state, activePlayerIdx, player.aiLevel);
      launchFlick(aim.dx, aim.dy);
    },
  };
}
