/**
 * Jenga (疊疊樂) — True Alternating-Axis 2.5D Isometric Wooden Tower
 * Features:
 * - Authentic crossed X/Y isometric wood blocks (Top / Left-front / Right-front faces)
 * - Painter's Algorithm back-to-front depth sorting & pixel-accurate 3D polygon picking
 * - Tactile hover slide-out preview along the block's true extraction axis
 * - Smooth 3D flying pull-and-stack arc animation onto the isometric top layer
 * - Optional Advanced Mode top-slot selector
 */

import { CanvasStageHost } from './canvas-base.js';
import { drawStudioShadow, drawIsoBox, pointInPoly } from './iso25d.js';
import {
  createJengaState,
  evaluateJengaStability,
  getOpenTopSlots,
  pullJengaBlock,
  chooseJengaAIMove,
} from '../engines/jenga-engine.js';

const WOOD_THEMES = {
  x: {
    topLight: '#FBE5C8',
    topDark: '#E6BC89',
    left: '#D69F64',
    right: '#B57B40',
    stroke: '#8F5B28',
  },
  y: {
    topLight: '#F7D9B4',
    topDark: '#DEAE76',
    left: '#CE965A',
    right: '#AC7238',
    stroke: '#8F5B28',
  },
  hover: {
    topLight: '#FFE0EE',
    topDark: '#FF9EC7',
    left: '#F26CA4',
    right: '#C9447C',
    stroke: '#9D174D',
  },
  selected: {
    topLight: '#FEF08A',
    topDark: '#FACC15',
    left: '#EAB308',
    right: '#CA8A04',
    stroke: '#854D0E',
  },
  locked: {
    topLight: '#F1D4B0',
    topDark: '#D8AD7C',
    left: '#C5925D',
    right: '#A4713D',
    stroke: '#8B5E34',
  },
};

export function createJengaController() {
  let host = null;
  let api = null;
  let state = null;
  let ruleMode = 'classic';
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredBlock = null;
  let blockHitPolys = [];
  let renderedBlocks = [];
  let topSlotBtns = [];
  let pendingPull = null;
  let flyingBlock = null;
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

  function getIsoMetrics(w, h) {
    const totalLevels = Math.max(12, state.layers.length + (state.topRow.slots.some(Boolean) ? 1 : 0) + 1);
    const maxW = Math.min(w * 0.44, 240);
    const uX = Math.max(16, Math.min(28, maxW / 6.2));
    const uY = uX * 0.44;
    const availH = h * 0.72;
    const uZ = Math.max(13, Math.min(22, availH / (totalLevels + 1.5)));
    return {
      cx: w / 2,
      baseY: h * 0.85,
      uX,
      uY,
      uZ,
    };
  }

  function makeProj(m, swayRad = 0) {
    const cos = Math.cos(swayRad);
    const sin = Math.sin(swayRad);
    return (lx, ly, lz) => {
      // Shift around tower center (1.5, 1.5)
      const cx3 = lx - 1.5;
      const cy3 = ly - 1.5;
      const rawX = (cx3 - cy3) * m.uX;
      const rawY = (cx3 + cy3) * m.uY - lz * m.uZ;
      return {
        x: m.cx + rawX * cos - rawY * sin,
        y: m.baseY + rawX * sin + rawY * cos,
      };
    };
  }

  function blockBoxCoords(level, slot, axis, slideOut = 0) {
    const gap = 0.045;
    if (axis === 'x') {
      return {
        x: 0 + slideOut,
        y: slot + gap,
        z: level,
        dx: 3,
        dy: 1 - gap * 2,
        dz: 0.92,
      };
    }
    return {
      x: slot + gap,
      y: 0 + slideOut,
      z: level,
      dx: 1 - gap * 2,
      dy: 3,
      dz: 0.92,
    };
  }

  function commitPull(level, slot, stackSlot = null) {
    if (state.collapsed) return;
    interactive = false;
    pendingPull = null;
    api.onBusy(true);

    const srcLayer = state.layers[level];
    const srcAxis = srcLayer ? srcLayer.axis : 'x';
    const destAxis = state.topRow.axis;

    const res = pullJengaBlock(state, level, slot, stackSlot);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.collapsed) {
      api.audio.playPuppyFall();
      fallingPieces = renderedBlocks
        .filter((b) => b.level >= res.evaluation.collapseLayer)
        .map((b) => ({
          x: b.center.x,
          y: b.center.y,
          w: b.uX * 2.2,
          h: b.uZ * 0.95,
          vx: res.evaluation.collapseDir * (95 + Math.random() * 175) + (Math.random() - 0.5) * 65,
          vy: -55 - Math.random() * 115,
          rot: (Math.random() - 0.5) * 0.5,
          vRot: (Math.random() - 0.5) * 7.5,
          axis: b.axis,
        }));
      api.onLog(`${api.getCurrentPlayer().name} 抽出第 ${level + 1} 層木塊，整座積木塔失去重心倒塌！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共撐過 ${state.pulledCount} 次抽疊` });
      return;
    }

    api.audio.playWoodTap(0.95 + Math.random() * 0.15);

    flyingBlock = {
      startBox: blockBoxCoords(level, slot, srcAxis, 0.35),
      endBox: blockBoxCoords(res.placedLevel, res.placedSlot, destAxis, 0),
      srcAxis,
      destAxis,
      startTime: performance.now(),
      duration: 380,
      done: false,
    };

    const slotLabel = res.placedSlot === 0 ? '左側' : res.placedSlot === 2 ? '右側' : '中央';
    api.onLog(`${api.getCurrentPlayer().name} 抽出第 ${level + 1} 層木塊並疊至頂層${slotLabel}。`);
    emitTelemetry();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    blockHitPolys = [];
    renderedBlocks = [];
    topSlotBtns = [];
    if (!state) return;

    const m = getIsoMetrics(w, h);
    const ev = evaluateJengaStability(state);
    const targetSway = state.collapsed
      ? state.collapseDir * 0.34
      : wobbleEnabled
        ? Math.sin(now * 0.004) * ev.sway * 0.042 + state.swayAngle * 0.55
        : state.swayAngle * 0.35;
    visualSway += (targetSway - visualSway) * 0.12;

    // Grounded tabletop studio shadow
    drawStudioShadow(ctx, m.cx, m.baseY + m.uY * 1.4, m.uX * 4.4, m.uY * 3.1, 0.2);

    // 3D Isometric Wooden Plinth Pedestal (stationary on table)
    const staticProj = makeProj(m, 0);
    drawIsoBox(
      ctx,
      staticProj,
      { x: -0.55, y: -0.55, z: -0.72, dx: 4.1, dy: 4.1, dz: 0.72 },
      {
        topLight: '#FFF5EB',
        topDark: '#ECD7C2',
        left: '#DBBE9F',
        right: '#C2A07D',
        stroke: '#A9845E',
      },
      { lineWidth: 1.5 }
    );

    // Subtle tower base contact shadow on the plinth
    drawStudioShadow(ctx, m.cx, m.baseY, m.uX * 2.95, m.uY * 2.1, 0.16);

    const proj = makeProj(m, state.collapsed ? 0 : visualSway);
    const maxPullLevel = state.layers.length - 2;
    const renderLevels = state.topRow.slots.some(Boolean)
      ? [...state.layers, { level: state.layers.length, ...state.topRow, isTopIncomplete: true }]
      : state.layers;

    // Painter's Algorithm: bottom level to top level, back slot (0) to front slot (2)
    for (const layer of renderLevels) {
      if (state.collapsed && layer.level >= state.collapseLayer) continue;
      const isPullable = !state.collapsed && !layer.isTopIncomplete && layer.level <= maxPullLevel;

      for (let s = 0; s < 3; s++) {
        if (!layer.slots[s]) continue;

        const isHov =
          hoveredBlock &&
          hoveredBlock.level === layer.level &&
          hoveredBlock.slot === s &&
          interactive &&
          !pendingPull;
        const isSel = pendingPull && pendingPull.level === layer.level && pendingPull.slot === s;

        const slideOut = isSel ? 0.55 : isHov ? 0.36 : 0;
        const box = blockBoxCoords(layer.level, s, layer.axis, slideOut);
        const palette = isSel
          ? WOOD_THEMES.selected
          : isHov
            ? WOOD_THEMES.hover
            : !isPullable
              ? WOOD_THEMES.locked
              : (WOOD_THEMES[layer.axis] || WOOD_THEMES.y);

        const geom = drawIsoBox(ctx, proj, box, palette, {
          lineWidth: isHov || isSel ? 1.8 : 1.15,
          grainAxis: layer.axis === 'x' ? 'x' : 'y',
        });

        const entry = {
          level: layer.level,
          slot: s,
          axis: layer.axis,
          hitPoly: geom.hitPoly,
          center: geom.center,
          uX: m.uX,
          uZ: m.uZ,
        };
        renderedBlocks.push(entry);
        if (isPullable) blockHitPolys.push(entry);
      }
    }

    // Advanced mode: top-slot selection buttons
    if (pendingPull && interactive && !state.collapsed) {
      const openSlots = getOpenTopSlots(state);
      const labels = ['疊頂層左', '疊頂層中', '疊頂層右'];
      const bw = 92;
      const gap = 10;
      const startX = m.cx - (openSlots.length * bw + (openSlots.length - 1) * gap) / 2;
      openSlots.forEach((slotIdx, i) => {
        const bx = startX + i * (bw + gap);
        const by = 14;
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

    // Smooth 3D Isometric flying pull-and-stack block
    if (flyingBlock) {
      const t = Math.min(1, (now - flyingBlock.startTime) / flyingBlock.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const useDest = t >= 0.45;
      const curBox = useDest ? flyingBlock.endBox : flyingBlock.startBox;
      const arcOut = Math.sin(t * Math.PI) * 2.6;
      const zLift = flyingBlock.startBox.z + (flyingBlock.endBox.z - flyingBlock.startBox.z) * ease + Math.sin(t * Math.PI) * 1.4;
      const animBox = {
        x: flyingBlock.startBox.x + (flyingBlock.endBox.x - flyingBlock.startBox.x) * ease + (flyingBlock.srcAxis === 'x' ? arcOut : 0),
        y: flyingBlock.startBox.y + (flyingBlock.endBox.y - flyingBlock.startBox.y) * ease + (flyingBlock.srcAxis === 'y' ? arcOut : 0),
        z: zLift,
        dx: curBox.dx,
        dy: curBox.dy,
        dz: curBox.dz,
      };
      drawIsoBox(ctx, proj, animBox, WOOD_THEMES.hover, { lineWidth: 1.6 });

      if (t >= 1 && !flyingBlock.done) {
        flyingBlock.done = true;
        flyingBlock = null;
        api.onTurnComplete();
      }
    }

    // Tumbling 3D collapsed wood pieces
    for (const fp of fallingPieces) {
      ctx.save();
      ctx.translate(fp.x, fp.y);
      ctx.rotate(fp.rot);
      ctx.fillStyle = '#B57B40';
      ctx.beginPath();
      ctx.roundRect(-fp.w / 2 + 3, -fp.h / 2 + 4, fp.w, fp.h, 3);
      ctx.fill();
      const g = ctx.createLinearGradient(0, -fp.h / 2, 0, fp.h / 2);
      g.addColorStop(0, '#FBE5C8');
      g.addColorStop(1, '#D69F64');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#8F5B28';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-fp.w / 2, -fp.h / 2, fp.w, fp.h, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function hitTest(pos) {
    // Check front-to-back (reverse painter's order) for exact 3D occlusion picking!
    for (let i = blockHitPolys.length - 1; i >= 0; i--) {
      if (pointInPoly(pos.x, pos.y, blockHitPolys[i].hitPoly)) {
        return blockHitPolys[i];
      }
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
        : '點擊 2.5D 積木塔下方任意 1 根木塊抽出並疊上頂端（最頂層不可抽）',
    getRules: () => [
      '輪流從立體交錯的積木塔下方抽出 1 根木塊並疊放至最頂層（最高完整層與未滿頂層不可抽）。',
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
              commitPull(pendingPull.level, pendingPull.slot, chosenSlot);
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
            commitPull(hit.level, hit.slot, null);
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
      host?.clearTimers();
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
        commitPull(move.level, move.slot, move.stackSlot);
      }
    },
  };
}
