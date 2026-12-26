/**
 * Interactive Canvas Controllers for Category 2: 輪流觸發機關類
 * - PopUpPirateGame (海盜桶)
 * - CrocDentistGame (咬人鱷魚)
 * - SpillBeansGame (別弄灑豆子)
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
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
  evaluateBeansPot,
  dropBeans,
  chooseBeansAIMove,
} from '../engines/trigger-engines.js';

/* ============================================================================
 * 5. POP-UP PIRATE (海盜桶)
 * ============================================================================ */
export function createPirateController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let hoveredSlotId = null;
  let slotHitBoxes = [];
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

    if (res.triggered) {
      api.audio.playSpringBoing();
      pirateLaunchVy = -620;
      shake = 12;
      api.onLog(`${player.name} 插入第 ${slotId + 1} 號孔，觸發彈簧機關！海盜飛天啦！`);
      emitTelemetry(res);
      api.onRoundEnd({ loser: player, summary: `第 ${state.swordsPlaced} 把劍觸發機關` });
      return;
    }

    api.audio.playPlasticClick(0.95 + state.swordsPlaced * 0.03);
    shake = 2.5;
    api.onLog(`${player.name} 穩穩插入第 ${slotId + 1} 號孔，安全過關！`);
    emitTelemetry(res);
    api.onTurnComplete();
  }

  function drawPirateHead(ctx, x, y, spin, popped) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);

    // Pirate bandana & skull hat
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -34, 48, 22, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red bandana band
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(-42, -38, 84, 12, 6);
    ctx.fill();

    // Cute face
    ctx.fillStyle = '#FDE6C4';
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -10, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eye patch (left) & bright eye (right)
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

    // Mustache & beard
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 6, 26, 0.15, Math.PI - 0.15);
    ctx.fill();

    // Surprised mouth when popped, cheeky grin otherwise
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    if (popped) {
      ctx.ellipse(0, 4, 8, 10, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(0, 0, 8, 0, Math.PI);
    }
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

    // Shadow
    ctx.fillStyle = 'rgba(130, 50, 80, 0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, barrelY + barrelH * 0.54, barrelW * 0.65, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pirate popping out of top of barrel
    const idleBob = state.popped ? 0 : Math.sin(now * 0.005) * 3;
    drawPirateHead(ctx, cx, barrelY - barrelH * 0.52 + idleBob + pirateLaunchY, pirateSpin, state.popped);

    // Wooden barrel body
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

    // Barrel top rim & metal bands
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

    // 16 sword slots arranged in 4 rows x 4 columns (generous touch spacing on mobile & desktop!)
    for (let i = 0; i < PIRATE_SLOT_COUNT; i++) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const stagger = row % 2 === 0 ? -0.05 : 0.05;
      const t = (col / 3) * 1.64 - 0.82 + stagger;
      const sx = cx + t * (barrelW * 0.44);
      const sy = barrelY - barrelH * 0.24 + row * (barrelH * 0.165) + Math.abs(t) * 5;
      const slot = state.slots[i];
      const isHov = hoveredSlotId === i && slot.occupiedBy === null && interactive;

      // Slot socket
      ctx.beginPath();
      ctx.roundRect(sx - 9, sy - 6, 18, 12, 4);
      ctx.fillStyle = slot.occupiedBy !== null ? '#1E293B' : isHov ? '#FF2E88' : '#3B1E0D';
      ctx.fill();
      ctx.lineWidth = isHov ? 2.2 : 1.2;
      ctx.strokeStyle = isHov ? '#FFFFFF' : '#F3C79B';
      ctx.stroke();

      // Inserted colorful plastic toy sword
      if (slot.occupiedBy !== null) {
        const swordColor = PLAYER_HEX_COLORS[slot.occupiedBy % 4];
        const dir = t < 0 ? -1 : 1;
        const angle = dir * (0.22 + Math.abs(t) * 0.32);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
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
    badgeText: '每回合插 1 把劍',
    turnHintHuman: '點擊木桶上任意 1 個空孔插入寶劍，小心觸發隱藏彈簧機關！',
    rules: [
      '木桶共有 16 個插孔，每局隨機隱藏 1 個彈簧觸發機關。',
      '玩家輪流選擇 1 個空孔插入代表色寶劍；越到後期剩餘孔洞越少，觸發機率越高。',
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
      state = createPirateState();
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

/* ============================================================================
 * 6. CROCODILE DENTIST (咬人鱷魚)
 * ============================================================================ */
export function createCrocDentistController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let hoveredTooth = null;
  let toothHitBoxes = [];
  let jawCloseAnim = 0; // 0 = wide open, 1 = snapped shut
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
    api.onTurnComplete();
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

    // Ground shadow
    ctx.fillStyle = 'rgba(16, 140, 96, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + mouthH * 0.92, mouthW * 0.82, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower jaw (outer green + pink gums)
    ctx.fillStyle = '#22C55E';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 28, mouthW * 0.78, mouthH * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Pink mouth cavity & tongue
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 22, mouthW * 0.64, mouthH * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FDA4AF';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 32, mouthW * 0.38, mouthH * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // 13 Lower Teeth arranged along a wide U-shaped smiling arc!
    const rx = mouthW * 0.55;
    const ry = mouthH * 0.48;
    for (let i = 0; i < CROC_TOOTH_COUNT; i++) {
      const t = i / (CROC_TOOTH_COUNT - 1); // 0..1
      const angle = Math.PI * 0.08 + t * Math.PI * 0.84;
      const tx = cx - Math.cos(angle) * rx;
      const ty = cy + 16 + Math.sin(angle) * ry;
      const tooth = state.teeth[i];
      const isHov = hoveredTooth === i && !tooth.pressed && interactive;

      const toothH = tooth.pressed ? 8 : isHov ? 25 : 22;
      const toothW = Math.min(20, Math.max(13, Math.round(mouthW * 0.072)));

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

    // Upper jaw (hinged at top; snaps down dramatically on chomp!)
    const upperY = cy - mouthH * 0.92 + jawCloseAnim * (mouthH * 1.12);
    const upperSquash = 1 - jawCloseAnim * 0.12;

    ctx.save();
    ctx.translate(cx, upperY);
    ctx.scale(1, upperSquash);

    // Green snout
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

    // Upper fangs peeking down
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

    // Expressive cartoon crocodile eyes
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

      // Pupils (winking/happy chomp when snapped!)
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

    // Nostrils
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.ellipse(-22, -4, 5, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(22, -4, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (state.chomped && jawCloseAnim > 0.7) {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.font = '900 32px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('喀嚓！咬到了！', cx, 48);
      ctx.fillText('喀嚓！咬到了！', cx, 48);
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
    badgeText: '每回合按 1 顆牙',
    turnHintHuman: '點擊鱷魚下排任意 1 顆白色牙齒，祈禱別按到痛牙！',
    rules: [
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
      state = createCrocState();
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

/* ============================================================================
 * 7. DON'T SPILL THE BEANS (別弄灑豆子)
 * ============================================================================ */
export function createSpillBeansController() {
  let host = null;
  let api = null;
  let state = null;
  let wobbleEnabled = true;
  let interactive = true;
  let hoverNormX = null;
  let visualTilt = 0;
  let spilledBeans = [];
  let dropCount = 1;
  let countBtns = [];

  function emitTelemetry() {
    const phys = evaluateBeansPot(state);
    api.onTelemetry({
      stability: phys.stability,
      status: phys.status,
      label: '豆子罐平衡穩定度',
      counters: [
        { label: '罐內豆子', value: `${state.beans.length} 顆`, swatch: 'pink' },
        { label: '投放數量', value: `${dropCount} 顆`, swatch: 'white' },
      ],
    });
  }

  function executeDrop(normX, count = dropCount) {
    if (!interactive || state.spilled) return;
    interactive = false;
    api.onBusy(true);

    const player = api.getCurrentPlayer();
    const res = dropBeans(state, normX, count, player.colorIdx ?? 0);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.spilled) {
      api.audio.playPuppyFall();
      for (let i = 0; i < 8; i++) api.audio.playBlockClatter(0.08 + i * 0.045, i % 4);
      spilledBeans = state.beans.map((b) => ({
        colorIdx: b.colorIdx,
        x: host.width / 2 + b.x * 78,
        y: host.height * 0.48 - b.y * 9,
        vx: res.physics.spillSide * (90 + Math.random() * 190),
        vy: -50 - Math.random() * 120,
      }));
      api.onLog(`${player.name} 放進 ${count} 顆豆子，豆子罐翻倒傾瀉而出！`);
      emitTelemetry();
      api.onRoundEnd({ loser: player, summary: `罐子共承載了 ${state.beans.length} 顆豆子` });
      return;
    }

    api.audio.playBlockClatter(0, state.beans.length % 4);
    const sideText = normX < -0.25 ? '左側' : normX > 0.25 ? '右側' : '中央';
    api.onLog(`${player.name} 往罐口${sideText}輕放 ${count} 顆豆子。`);
    emitTelemetry();
    api.onTurnComplete();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    countBtns = [];
    if (!state) return;

    const cx = w / 2;
    const pivotY = h * 0.56;
    const potW = 166;
    const potH = 128;

    const rock = wobbleEnabled && !state.spilled ? Math.sin(now * 0.005) * (0.015 + Math.abs(state.tiltRad) * 0.1) : 0;
    const targetTilt = state.spilled ? state.spillSide * 2.15 : state.tiltRad + rock;
    visualTilt += (targetTilt - visualTilt) * 0.12;

    // Top choice toggle: Drop 1 Bean (穩健) vs Drop 2 Beans (高風險)
    const btns = [
      { count: 1, label: '輕放 1 顆豆', x: cx - 122, w: 114 },
      { count: 2, label: '加碼 2 顆豆', x: cx + 8, w: 114 },
    ];
    for (const b of btns) {
      const active = dropCount === b.count;
      ctx.beginPath();
      ctx.roundRect(b.x, 16, b.w, 34, 17);
      ctx.fillStyle = active ? '#EC4899' : '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = active ? '#FFFFFF' : '#FBCFE2';
      ctx.stroke();

      ctx.fillStyle = active ? '#FFFFFF' : '#633B50';
      ctx.font = '800 13px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, b.x + b.w / 2, 33);
      countBtns.push({ ...b, y: 16, h: 34 });
    }

    // Tray & Two Support Pillars holding the tipping pot
    const trayY = h * 0.85;
    ctx.fillStyle = '#34D399';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, trayY, 170, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Side stand arms up to pivot
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    [-112, 112].forEach((dx) => {
      ctx.beginPath();
      ctx.moveTo(cx + dx * 0.9, trayY - 6);
      ctx.lineTo(cx + dx, pivotY);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx + dx, pivotY, 7, 0, Math.PI * 2);
      ctx.fill();
    });

    // Suspended Rocking Bean Pot
    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(visualTilt);

    // Beans piled inside / above rim when not spilled
    if (!state.spilled) {
      for (const b of state.beans) {
        const bx = b.x * (potW * 0.42);
        const by = -potH * 0.28 - b.y * 11;
        ctx.fillStyle = PLAYER_HEX_COLORS[b.colorIdx % 4];
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(bx, by, 12, 8.5, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Pot body (classic glossy red/rose bean pot)
    const potGrad = ctx.createLinearGradient(-potW / 2, 0, potW / 2, 0);
    potGrad.addColorStop(0, '#FB7185');
    potGrad.addColorStop(0.5, '#F43F5E');
    potGrad.addColorStop(1, '#BE123C');

    ctx.beginPath();
    ctx.moveTo(-potW * 0.48, -potH * 0.34);
    ctx.lineTo(potW * 0.48, -potH * 0.34);
    ctx.quadraticCurveTo(potW * 0.56, potH * 0.52, 0, potH * 0.56);
    ctx.quadraticCurveTo(-potW * 0.56, potH * 0.52, -potW * 0.48, -potH * 0.34);
    ctx.closePath();
    ctx.fillStyle = potGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Pot lip rim
    ctx.fillStyle = '#FFE4E6';
    ctx.beginPath();
    ctx.roundRect(-potW * 0.52, -potH * 0.42, potW * 1.04, 15, 7);
    ctx.fill();
    ctx.stroke();

    // Cute bean-pot smiling face
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-22, 8, 5, 0, Math.PI * 2);
    ctx.arc(22, 8, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 14, 12, 0.15, Math.PI - 0.15);
    ctx.stroke();

    // Hover bean drop guide
    if (interactive && !state.spilled && hoverNormX !== null) {
      const gx = hoverNormX * (potW * 0.44);
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(gx, -potH * 0.72, 12, 8.5, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#EC4899';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(gx, -potH * 0.58);
      ctx.lineTo(gx, -potH * 0.38);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();

    // Spilled beans pouring out onto tray
    for (const sb of spilledBeans) {
      ctx.fillStyle = PLAYER_HEX_COLORS[sb.colorIdx % 4];
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(sb.x, sb.y, 11, 8, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  function pointerToNormX(pos) {
    const cx = host.width / 2;
    return Math.max(-0.85, Math.min(0.85, (pos.x - cx) / 86));
  }

  function hitCountBtn(pos) {
    for (const b of countBtns) {
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b.count;
    }
    return null;
  }

  return {
    id: 'spill-beans',
    name: '別弄灑豆子',
    englishName: "Don't Spill the Beans",
    category: 'trigger',
    categoryLabel: '輪流觸發機關',
    badgeText: '點擊罐口放豆子',
    turnHintHuman: '點擊豆子罐上方的左／中／右位置放下豆子，別讓罐子翻倒！',
    rules: [
      '豆子罐懸掛在兩側支點上，隨豆子越堆越高、重心上移，罐子會越來越容易失去平衡。',
      '每回合可選擇放 1 顆豆（穩健）或 2 顆豆（高風險），並點擊罐口左／中／右位置配重投放。',
      '讓豆子罐翻倒傾瀉出所有豆子的玩家落敗！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          const overCountBtn = hitCountBtn(pos) !== null || pos.y < 58;
          hoverNormX = interactive && !overCountBtn ? pointerToNormX(pos) : null;
          canvas.style.cursor = interactive ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoverNormX = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoverNormX = null;
          if (!interactive) return;
          const cnt = hitCountBtn(pos);
          if (cnt !== null) {
            dropCount = cnt;
            api.audio.playPlasticClick(1.1);
            emitTelemetry();
            return;
          }
          if (pos.y < 58) return;
          executeDrop(pointerToNormX(pos), dropCount);
        },
        onUpdate: (dt) => {
          for (const sb of spilledBeans) {
            sb.vy += 680 * dt;
            sb.x += sb.vx * dt;
            sb.y = Math.min(host.height * 0.85, sb.y + sb.vy * dt);
            if (sb.y >= host.height * 0.85) sb.vx *= 0.86;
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
    startRound({ wobbleEnabled: w }) {
      wobbleEnabled = w;
      state = createBeansState();
      spilledBeans = [];
      hoverNormX = null;
      visualTilt = 0;
      dropCount = 1;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      interactive = !state.spilled && player.type === 'human';
    },
    setWobble(flag) {
      wobbleEnabled = flag;
    },
    triggerAIMove(player) {
      const x = chooseBeansAIMove(state, player.aiLevel);
      interactive = true;
      executeDrop(x, 1);
    },
  };
}
