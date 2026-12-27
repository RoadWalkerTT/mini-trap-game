/**
 * Jenga (疊疊樂) — 2.5D Wooden Tower with Smooth Pull-and-Stack Tween & Optional Top-Slot Choice
 */

import { CanvasStageHost } from './canvas-base.js';
import {
  createJengaState,
  evaluateJengaStability,
  getOpenTopSlots,
  pullJengaBlock,
  chooseJengaAIMove,
} from '../engines/jenga-engine.js';

export function createJengaController() {
  let host = null;
  let api = null;
  let state = null;
  let ruleMode = 'classic'; // 'classic' (auto-stack) | 'advanced' (pick top slot)
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredBlock = null;
  let blockHitBoxes = [];
  let renderedBlocks = [];
  let topSlotBtns = [];
  let pendingPull = null; // { level, slot, startX, startY, w, h } when ruleMode === 'advanced'
  let flyingBlock = null; // smooth slide-out -> arc-to-top tween animation!
  let fallingPieces = [];
  let visualSway = 0;

  function emitTelemetry() {
    const ev = evaluateJengaStability(state);
    api.onTelemetry({
      stability: ev.stability,
      status: ev.status,
      label: '積木塔重心穩定度',
      counters: [
        { label: '目前層數', value: String(state.layers.length + (state.topRow.slots.some(Boolean) ? 1 : 0)), swatch: 'wood' },
        { label: '已抽出', value: `${state.pulledCount} 根`, swatch: 'pink' },
      ],
    });
  }

  function commitPull(level, slot, stackSlot = null, srcBox = null) {
    if (state.collapsed) return;
    interactive = false;
    pendingPull = null;
    api.onBusy(true);

    const res = pullJengaBlock(state, level, slot, stackSlot);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.collapsed) {
      api.audio.playPuppyFall();
      fallingPieces = renderedBlocks
        .filter((box) => box.level >= res.evaluation.collapseLayer)
        .map((box) => ({
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          vx: res.evaluation.collapseDir * (90 + Math.random() * 170) + (Math.random() - 0.5) * 60,
          vy: -40 - Math.random() * 110,
          rot: 0,
          vRot: (Math.random() - 0.5) * 7,
        }));
      api.onLog(`${api.getCurrentPlayer().name} 抽出第 ${level + 1} 層木塊，整座積木塔失去重心倒塌！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共撐過 ${state.pulledCount} 次抽疊` });
      return;
    }

    api.audio.playWoodTap(0.95 + Math.random() * 0.15);

    // Smooth 380ms slide-out -> fly-up -> land-on-top tween animation!
    const w = host.width;
    const h = host.height;
    const cx = w / 2;
    const baseY = h * 0.86;
    const totalLevels = state.layers.length + (state.topRow.slots.some(Boolean) ? 1 : 0);
    const layerH = Math.max(18, Math.min(26, Math.floor((h * 0.68) / Math.max(12, totalLevels))));
    const towerW = Math.min(186, w * 0.34);
    const slotW = towerW / 3;
    const endX = cx - towerW / 2 + res.placedSlot * slotW + 2;
    const endY = baseY - 6 - (res.placedLevel + 1) * layerH + 1;

    flyingBlock = {
      startX: srcBox ? srcBox.x : cx,
      startY: srcBox ? srcBox.y : baseY - (level + 1) * layerH,
      endX,
      endY,
      w: slotW - 4,
      h: layerH - 2,
      startTime: performance.now(),
      duration: 360,
      done: false,
    };

    const slotLabel = res.placedSlot === 0 ? '左側' : res.placedSlot === 2 ? '右側' : '中央';
    api.onLog(`${api.getCurrentPlayer().name} 抽出第 ${level + 1} 層木塊並疊至頂層${slotLabel}。`);
    emitTelemetry();
  }

  function drawWoodBlock(ctx, x, y, w, h, hovered, locked, isEndGrain, isSelected = false) {
    // 2.5D extruded side shadow for tactile wooden depth
    ctx.fillStyle = 'rgba(120, 72, 24, 0.22)';
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, w, h, 4);
    ctx.fill();

    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (isSelected) {
      grad.addColorStop(0, '#FDE68A');
      grad.addColorStop(1, '#F59E0B');
    } else if (hovered) {
      grad.addColorStop(0, '#FFD4E6');
      grad.addColorStop(1, '#F48FB8');
    } else if (isEndGrain) {
      grad.addColorStop(0, '#F8DCB6');
      grad.addColorStop(1, '#DDA86D');
    } else {
      grad.addColorStop(0, '#EBC592');
      grad.addColorStop(1, '#CA945A');
    }
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = hovered || isSelected ? 2.2 : 1.3;
    ctx.strokeStyle = isSelected ? '#B45309' : hovered ? '#EC4899' : locked ? '#B7834D' : '#A9743E';
    ctx.stroke();

    // Specular highlight & grain line
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 3);
    ctx.lineTo(x + w - 5, y + 3);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 5, y + h * 0.56);
    ctx.lineTo(x + w - 5, y + h * 0.56);
    ctx.strokeStyle = 'rgba(120, 72, 24, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    blockHitBoxes = [];
    renderedBlocks = [];
    topSlotBtns = [];
    if (!state) return;

    const cx = w / 2;
    const baseY = h * 0.86;
    const ev = evaluateJengaStability(state);
    const targetSway = state.collapsed
      ? state.collapseDir * 0.35
      : wobbleEnabled
        ? Math.sin(now * 0.004) * ev.sway * 0.045 + state.swayAngle * 0.6
        : state.swayAngle * 0.4;
    visualSway += (targetSway - visualSway) * 0.12;

    // Tabletop pedestal
    ctx.fillStyle = 'rgba(180, 62, 114, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 12, 140, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F7E7D5';
    ctx.strokeStyle = '#D5B594';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 120, baseY - 6, 240, 22, 10);
    ctx.fill();
    ctx.stroke();

    const totalLevels = state.layers.length + (state.topRow.slots.some(Boolean) ? 1 : 0);
    const layerH = Math.max(18, Math.min(26, Math.floor((h * 0.68) / Math.max(12, totalLevels))));
    const towerW = Math.min(186, w * 0.34);
    const slotW = towerW / 3;
    const maxPullLevel = state.layers.length - 2;

    ctx.save();
    ctx.translate(cx, baseY - 6);
    if (!state.collapsed) ctx.rotate(visualSway);

    const renderLevels = state.topRow.slots.some(Boolean)
      ? [...state.layers, { level: state.layers.length, ...state.topRow, isTopIncomplete: true }]
      : state.layers;

    for (const layer of renderLevels) {
      if (state.collapsed && layer.level >= state.collapseLayer) continue;
      const y = -(layer.level + 1) * layerH;
      const isPullable = !state.collapsed && !layer.isTopIncomplete && layer.level <= maxPullLevel;

      for (let s = 0; s < 3; s++) {
        if (!layer.slots[s]) continue;
        const bx = -towerW / 2 + s * slotW;
        const isHov = hoveredBlock && hoveredBlock.level === layer.level && hoveredBlock.slot === s && interactive && !pendingPull;
        const isSel = pendingPull && pendingPull.level === layer.level && pendingPull.slot === s;
        const liftY = isHov || isSel ? -3 : 0;

        drawWoodBlock(ctx, bx + 2, y + liftY + 1, slotW - 4, layerH - 2, isHov, !isPullable, layer.axis === 'x', isSel);
        const box = {
          level: layer.level,
          slot: s,
          x: cx + bx + 2,
          y: baseY - 6 + y + 1,
          w: slotW - 4,
          h: layerH - 2,
        };
        renderedBlocks.push(box);
        if (isPullable) blockHitBoxes.push(box);
      }
    }

    ctx.restore();

    // Advanced mode: interactive top-slot placement buttons after picking a block
    if (pendingPull && interactive && !state.collapsed) {
      const openSlots = getOpenTopSlots(state);
      const labels = ['疊頂層左', '疊頂層中', '疊頂層右'];
      const bw = 92;
      const gap = 10;
      const startX = cx - (openSlots.length * bw + (openSlots.length - 1) * gap) / 2;
      openSlots.forEach((slotIdx, i) => {
        const bx = startX + i * (bw + gap);
        const by = 16;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 34, 17);
        ctx.fillStyle = '#EC4899';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 12.5px ui-rounded, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[slotIdx], bx + bw / 2, by + 17);
        topSlotBtns.push({ slotIdx, x: bx, y: by, w: bw, h: 34 });
      });
    }

    // Smooth flying pull-and-stack animation
    if (flyingBlock) {
      const t = Math.min(1, (now - flyingBlock.startTime) / flyingBlock.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const arcX = Math.sin(t * Math.PI) * 95;
      const fx = flyingBlock.startX + (flyingBlock.endX - flyingBlock.startX) * ease + arcX;
      const fy = flyingBlock.startY + (flyingBlock.endY - flyingBlock.startY) * ease - Math.sin(t * Math.PI) * 35;
      drawWoodBlock(ctx, fx, fy, flyingBlock.w, flyingBlock.h, true, false, true);
      if (t >= 1 && !flyingBlock.done) {
        flyingBlock.done = true;
        flyingBlock = null;
        api.onTurnComplete();
      }
    }

    // Falling collapse pieces
    for (const fp of fallingPieces) {
      ctx.save();
      ctx.translate(fp.x + fp.w / 2, fp.y + fp.h / 2);
      ctx.rotate(fp.rot);
      drawWoodBlock(ctx, -fp.w / 2, -fp.h / 2, fp.w, fp.h, false, false, true);
      ctx.restore();
    }
  }

  function hitTest(pos) {
    for (let i = blockHitBoxes.length - 1; i >= 0; i--) {
      const b = blockHitBoxes[i];
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b;
    }
    return null;
  }

  function hitTopSlotBtn(pos) {
    for (const b of topSlotBtns) {
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b.slotIdx;
    }
    return null;
  }

  return {
    id: 'jenga',
    name: '疊疊樂',
    englishName: 'Jenga',
    category: 'balance',
    categoryLabel: '抽積木／物理平衡',
    supportsAdvanced: true,
    advancedLabel: '進階：自選頂層落位',
    badgeText: '抽 1 根木塊疊頂',
    getTurnHint: () =>
      ruleMode === 'advanced' && pendingPull
        ? '請點擊上方選擇將木塊疊放至頂層左／中／右位置'
        : '點擊下方任意 1 根木塊抽出並疊上頂端（最頂層不可抽）',
    getRules: () => [
      '輪流從積木塔下方抽出 1 根木塊並疊放至最頂層（最高完整層與未滿頂層不可抽）。',
      '引擎即時計算每層上方累積重心；若重心偏移出該層剩餘支撐範圍，整座塔立刻倒塌。',
      ruleMode === 'advanced'
        ? '【進階規則】抽出木塊後可自行挑選疊放至頂層左／中／右空位，刻意製造偏心陷阱！'
        : '【標準規則】抽出後自動平穩疊上頂層空位；可切換「進階規則」自選頂層落位。',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          const overTop = pendingPull && hitTopSlotBtn(pos) !== null;
          hoveredBlock = interactive && !pendingPull ? hitTest(pos) : null;
          canvas.style.cursor = overTop || hoveredBlock ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredBlock = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredBlock = null;
          if (!interactive) return;
          if (pendingPull) {
            const chosenSlot = hitTopSlotBtn(pos);
            if (chosenSlot !== null) {
              commitPull(pendingPull.level, pendingPull.slot, chosenSlot, pendingPull);
              return;
            }
          }
          const hit = hitTest(pos);
          if (!hit) return;
          if (ruleMode === 'advanced' && getOpenTopSlots(state).length > 1) {
            pendingPull = hit;
            api.audio.playPlasticClick(1.1);
            api.onHintRefresh();
          } else {
            commitPull(hit.level, hit.slot, null, hit);
          }
        },
        onUpdate: (dt) => {
          for (const fp of fallingPieces) {
            fp.vy += 680 * dt;
            fp.x += fp.vx * dt;
            fp.y += fp.vy * dt;
            fp.rot += fp.vRot * dt;
          }
        },
        onDraw: draw,
      });
      host.mount();
    },
    unmount() {
      flyingBlock = null;
      if (host) host.unmount();
      host = null;
    },
    startRound({ wobbleEnabled: w, ruleMode: rm = 'classic' }) {
      wobbleEnabled = w;
      ruleMode = rm;
      state = createJengaState(11);
      fallingPieces = [];
      flyingBlock = null;
      pendingPull = null;
      hoveredBlock = null;
      visualSway = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      pendingPull = null;
      interactive = !state.collapsed && player.type === 'human';
    },
    setWobble(flag) {
      wobbleEnabled = flag;
    },
    triggerAIMove(player) {
      const move = chooseJengaAIMove(state, player.aiLevel);
      if (move) {
        const src = renderedBlocks.find((b) => b.level === move.level && b.slot === move.slot) || null;
        commitPull(move.level, move.slot, move.stackSlot, src);
      }
    },
  };
}
