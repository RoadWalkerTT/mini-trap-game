/**
 * Crocodile Dentist (咬人鱷魚) — Breathing Jaw, Springy Teeth & Starburst CHOMP
 */

import { CanvasStageHost } from './canvas-base.js';
import {
  CROC_TOOTH_COUNT,
  createCrocState,
  pressCrocTooth,
  chooseCrocAIMove,
} from '../engines/croc-engine.js';

export function createCrocDentistController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let hoveredTooth = null;
  let toothHitBoxes = [];
  let toothPressAnim = new Map();
  let jawCloseAnim = 0;
  let shake = 0;

  function emitTelemetry(lastRes = null) {
    const rem = CROC_TOOTH_COUNT - state.pressedCount;
    const riskPct = state.chomped ? 100 : Math.round((1 / Math.max(1, rem)) * 100);
    const stability = lastRes ? lastRes.stability : Math.max(5, 100 - riskPct);
    const status = lastRes ? lastRes.status : state.chomped ? 'collapsed' : riskPct >= 28 ? 'danger' : riskPct >= 14 ? 'warning' : 'safe';

    api.onTelemetry({
      stability,
      status,
      label: '安全未咬機率',
      counters: [
        { label: '已壓牙齒', value: `${state.pressedCount} 顆`, swatch: 'pink' },
        { label: '剩餘牙齒', value: `${rem} 顆`, swatch: 'white' },
      ],
    });
  }

  function executePress(toothId) {
    if (!interactive || state.chomped) return;
    interactive = false;
    api.onBusy(true);

    const player = api.getCurrentPlayer();
    const res = pressCrocTooth(state, toothId);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    toothPressAnim.set(toothId, 0);

    if (res.chomped) {
      api.audio.playChomp();
      shake = 14;
      api.onLog(`${player.name} 按下第 ${toothId + 1} 顆蛀牙，鱷魚「喀嚓」一口咬下！`);
      emitTelemetry(res);
      api.onRoundEnd({ loser: player, summary: `第 ${state.pressedCount} 顆牙觸發咬合` });
      return;
    }

    api.audio.playPlasticClick(1.05 + state.pressedCount * 0.03);
    api.onLog(`${player.name} 按下第 ${toothId + 1} 顆牙齒，鱷魚沒反應！`);
    emitTelemetry(res);
    host.schedule(() => api.onTurnComplete(), 180);
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    toothHitBoxes = [];
    if (!state) return;

    ctx.save();
    if (shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 1.4);
    }

    const cx = w / 2;
    const cy = h * 0.56;
    const mouthW = Math.min(280, w * 0.76);
    const mouthH = Math.min(150, h * 0.31);

    ctx.fillStyle = 'rgba(16, 140, 96, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + mouthH * 0.92, mouthW * 0.82, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower jaw
    ctx.fillStyle = '#22C55E';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, mouthW * 0.78, mouthH * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 22, mouthW * 0.64, mouthH * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FDA4AF';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 32, mouthW * 0.38, mouthH * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // 13 Lower Teeth with springy press animation
    const rx = mouthW * 0.55;
    const ry = mouthH * 0.48;
    const toothW = Math.min(20, Math.max(13, Math.round(mouthW * 0.072)));

    for (let i = 0; i < CROC_TOOTH_COUNT; i++) {
      const t = i / (CROC_TOOTH_COUNT - 1);
      const angle = Math.PI * 0.08 + t * Math.PI * 0.84;
      const tx = cx - Math.cos(angle) * rx;
      const ty = cy + 16 + Math.sin(angle) * ry;
      const tooth = state.teeth[i];
      const isHov = hoveredTooth === i && !tooth.pressed && interactive;

      const animP = toothPressAnim.has(i) ? toothPressAnim.get(i) : 1;
      const toothH = tooth.pressed
        ? 22 - 14 * animP
        : isHov
          ? 25
          : 22;

      ctx.save();
      ctx.translate(tx, ty);
      ctx.fillStyle = tooth.pressed ? '#CBD5E1' : isHov ? '#FFF0F6' : '#FFFFFF';
      ctx.strokeStyle = isHov ? '#EC4899' : '#94A3B8';
      ctx.lineWidth = isHov ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.roundRect(-toothW / 2, -toothH + 6, toothW, toothH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (!tooth.pressed) {
        toothHitBoxes.push({ id: i, x: tx, y: ty - 6, r: 17 });
      }
    }

    // Breathing idle motion on upper jaw
    const breathOffset = state.chomped ? 0 : Math.sin(now * 0.0036) * 4;
    const upperY = cy - mouthH * 0.92 + breathOffset + jawCloseAnim * (mouthH * 1.12);
    const upperSquash = 1 - jawCloseAnim * 0.12;

    ctx.save();
    ctx.translate(cx, upperY);
    ctx.scale(1, upperSquash);

    const snoutGrad = ctx.createLinearGradient(0, -56, 0, 44);
    snoutGrad.addColorStop(0, '#4ADE80');
    snoutGrad.addColorStop(1, '#16A34A');
    ctx.fillStyle = snoutGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, mouthW * 0.72, 54, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(mouthW * 0.72, 16);
    ctx.quadraticCurveTo(0, 34, -mouthW * 0.72, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    for (let f = -4; f <= 4; f++) {
      const fx = f * (mouthW * 0.14);
      ctx.beginPath();
      ctx.moveTo(fx - 7, 16);
      ctx.lineTo(fx, 32);
      ctx.lineTo(fx + 7, 16);
      ctx.closePath();
      ctx.fill();
    }

    [-46, 46].forEach((ex) => {
      ctx.fillStyle = '#22C55E';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ex, -46, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex, -46, 14, 0, Math.PI * 2);
      ctx.fill();

      if (state.chomped) {
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ex, -44, 7, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        const glanceX = Math.sin(now * 0.002) * 3;
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(ex + glanceX, -45, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.ellipse(-22, -4, 5, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(22, -4, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Comic starburst + text on CHOMP
    if (state.chomped && jawCloseAnim > 0.65) {
      ctx.save();
      ctx.translate(cx, 54);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      for (let r = 0; r < 10; r++) {
        const a = (Math.PI * 2 * r) / 10;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 68, Math.sin(a) * 24);
        ctx.lineTo(Math.cos(a) * 92, Math.sin(a) * 34);
        ctx.stroke();
      }
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.font = '900 30px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText('喀嚓！咬到了！', 0, 0);
      ctx.fillText('喀嚓！咬到了！', 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  function hitTooth(pos) {
    for (const t of toothHitBoxes) {
      if (Math.hypot(pos.x - t.x, pos.y - t.y) <= t.r) return t.id;
    }
    return null;
  }

  return {
    id: 'croc-dentist',
    name: '咬人鱷魚',
    englishName: 'Crocodile Dentist',
    category: 'trigger',
    categoryLabel: '輪流觸發機關',
    supportsAdvanced: false,
    badgeText: '每回合按 1 顆牙',
    getTurnHint: () => '點擊鱷魚下排任意 1 顆白色牙齒，祈禱別按到痛牙！',
    getRules: () => [
      '鱷魚下排共有 13 顆牙齒，其中隨機 1 顆是會痛的蛀牙。',
      '玩家輪流按下 1 顆尚未按下的牙齒，規則零門檻、節奏明快。',
      '按到蛀牙被鱷魚一口咬住的玩家落敗！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredTooth = interactive ? hitTooth(pos) : null;
          canvas.style.cursor = hoveredTooth !== null ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredTooth = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredTooth = null;
          if (!interactive) return;
          const id = hitTooth(pos);
          if (id !== null) executePress(id);
        },
        onUpdate: (dt) => {
          if (shake > 0.05) shake *= Math.pow(0.015, dt);
          else shake = 0;
          for (const [id, p] of toothPressAnim.entries()) {
            const next = Math.min(1, p + dt * 9);
            if (next >= 1) toothPressAnim.delete(id);
            else toothPressAnim.set(id, next);
          }
          if (state && state.chomped) {
            jawCloseAnim = Math.min(1, jawCloseAnim + dt * 9.5);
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
      state = createCrocState();
      toothPressAnim.clear();
      hoveredTooth = null;
      jawCloseAnim = 0;
      shake = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      interactive = !state.chomped && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove() {
      const id = chooseCrocAIMove(state);
      if (id !== null) {
        interactive = true;
        executePress(id);
      }
    },
  };
}
