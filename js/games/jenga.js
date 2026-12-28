/**
 * Jenga (疊疊樂) — True 360-Degree Orbitable 2.5D Isometric Wooden Tower
 * Features:
 * - Authentic crossed X/Y isometric wood blocks with dynamic directional lighting
 * - Interactive 360-degree Turntable Orbit (`↺ 轉左` / `↻ 轉右` buttons + keyboard ← / → arrows)
 * - Real-time Painter's Algorithm back-to-front depth sorting & convex-hull picking at ANY yaw
 * - Tactile hover slide-out preview along the block's true extraction axis
 * - Smooth 3D flying pull-and-stack arc animation onto the isometric top layer
 */

import { CanvasStageHost } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawIsoBox3D, pointInPoly } from './iso25d.js';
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

const TILT_Y = 0.45;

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
  let orbitBtns = [];
  let pendingPull = null;
  let flyingBlock = null;
  let fallingPieces = [];
  let visualSway = 0;

  // Interactive 360-degree turntable camera yaw (starts at classic 45° isometric corner)
  let camYaw = Math.PI / 4;
  let targetYaw = Math.PI / 4;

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
    const maxSpan = Math.min(w * 0.44, 240);
    const scale = Math.max(22, Math.min(38, maxSpan / 4.4));
    const availH = h * 0.70;
    const uZ = Math.max(13, Math.min(22, availH / (totalLevels + 1.6)));
    return {
      cx: w / 2 + (host?.camX || 0) * -6,
      baseY: h * 0.85,
      scale,
      uZ,
    };
  }

  function makeProj(m, yaw, swayRad = 0) {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosS = Math.cos(swayRad);
    const sinS = Math.sin(swayRad);
    return (lx, ly, lz) => {
      const cx3 = lx - 1.5;
      const cy3 = ly - 1.5;
      const rotX = cx3 * cosY - cy3 * sinY;
      const rotY = cx3 * sinY + cy3 * cosY; // larger rotY = closer to camera
      const rawX = rotX * m.scale;
      const rawY = rotY * m.scale * TILT_Y - lz * m.uZ;
      return {
        x: m.cx + rawX * cosS - rawY * sinS,
        y: m.baseY + rawX * sinS + rawY * cosS,
      };
    };
  }

  function blockDepth(box, yaw) {
    const cx3 = box.x + box.dx * 0.5 - 1.5;
    const cy3 = box.y + box.dy * 0.5 - 1.5;
    return cx3 * Math.sin(yaw) + cy3 * Math.cos(yaw);
  }

  function blockBoxCoords(level, slot, axis, slideOut = 0, yaw = camYaw) {
    const gap = 0.045;
    if (axis === 'x') {
      // Slide toward the viewer-facing end of the X axis!
      const dir = Math.sin(yaw) >= 0 ? 1 : -1;
      return {
        x: 0 + slideOut * dir,
        y: slot + gap,
        z: level,
        dx: 3,
        dy: 1 - gap * 2,
        dz: 0.92,
      };
    }
    const dir = Math.cos(yaw) >= 0 ? 1 : -1;
    return {
      x: slot + gap,
      y: 0 + slideOut * dir,
      z: level,
      dx: 1 - gap * 2,
      dy: 3,
      dz: 0.92,
    };
  }

  function rotateView(deltaRad) {
    targetYaw += deltaRad;
    api.audio.playPlasticClick(1.18);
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
          w: b.scale * 1.6,
          h: b.uZ * 0.95,
          vx: res.evaluation.collapseDir * (95 + Math.random() * 175) + (Math.random() - 0.5) * 65,
          vy: -55 - Math.random() * 115,
          rot: (Math.random() - 0.5) * 0.5,
          vRot: (Math.random() - 0.5) * 7.5,
        }));
      api.onLog(`${api.getCurrentPlayer().name} 抽出第 ${level + 1} 層木塊，整座積木塔失去重心倒塌！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共撐過 ${state.pulledCount} 次抽疊` });
      return;
    }

    api.audio.playWoodTap(0.95 + Math.random() * 0.15);

    flyingBlock = {
      startBox: blockBoxCoords(level, slot, srcAxis, 0.4, camYaw),
      endBox: blockBoxCoords(res.placedLevel, res.placedSlot, destAxis, 0, camYaw),
      srcAxis,
      srcDir: srcAxis === 'x' ? (Math.sin(camYaw) >= 0 ? 1 : -1) : (Math.cos(camYaw) >= 0 ? 1 : -1),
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
    orbitBtns = [];
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'wood', horizonRatio: 0.68 });

    const m = getIsoMetrics(w, h);
    const ev = evaluateJengaStability(state);
    const targetSway = state.collapsed
      ? state.collapseDir * 0.34
      : wobbleEnabled
        ? Math.sin(now * 0.004) * ev.sway * 0.042 + state.swayAngle * 0.55
        : state.swayAngle * 0.35;
    visualSway += (targetSway - visualSway) * 0.12;

    // Grounded tabletop studio shadow
    drawStudioShadow(ctx, m.cx, m.baseY + m.scale * 0.52, m.scale * 3.1, m.scale * 1.15, 0.22);

    // 3D Orbitable Wooden Turntable Plinth
    const staticProj = makeProj(m, camYaw, 0);
    drawIsoBox3D(
      ctx,
      staticProj,
      camYaw,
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

    drawStudioShadow(ctx, m.cx, m.baseY, m.scale * 2.1, m.scale * 0.85, 0.16);

    const proj = makeProj(m, camYaw, state.collapsed ? 0 : visualSway);
    const maxPullLevel = state.layers.length - 2;
    const renderLevels = state.topRow.slots.some(Boolean)
      ? [...state.layers, { level: state.layers.length, ...state.topRow, isTopIncomplete: true }]
      : state.layers;

    // Painter's Algorithm: bottom level to top level, dynamically sorted back-to-front by current camYaw!
    for (const layer of renderLevels) {
      if (state.collapsed && layer.level >= state.collapseLayer) continue;
      const isPullable = !state.collapsed && !layer.isTopIncomplete && layer.level <= maxPullLevel;

      const slotsInLayer = [];
      for (let s = 0; s < 3; s++) {
        if (!layer.slots[s]) continue;
        const isHov =
          hoveredBlock &&
          hoveredBlock.level === layer.level &&
          hoveredBlock.slot === s &&
          interactive &&
          !pendingPull;
        const isSel = pendingPull && pendingPull.level === layer.level && pendingPull.slot === s;
        const slideOut = isSel ? 0.55 : isHov ? 0.38 : 0;
        const box = blockBoxCoords(layer.level, s, layer.axis, slideOut, camYaw);
        slotsInLayer.push({ s, isHov, isSel, box, depth: blockDepth(box, camYaw) });
      }

      // Sort farthest-from-camera first, closest last!
      slotsInLayer.sort((a, b) => a.depth - b.depth);

      for (const item of slotsInLayer) {
        const palette = item.isSel
          ? WOOD_THEMES.selected
          : item.isHov
            ? WOOD_THEMES.hover
            : !isPullable
              ? WOOD_THEMES.locked
              : (WOOD_THEMES[layer.axis] || WOOD_THEMES.y);

        const geom = drawIsoBox3D(ctx, proj, camYaw, item.box, palette, {
          lineWidth: item.isHov || item.isSel ? 1.8 : 1.15,
          grainAxis: layer.axis === 'x' ? 'x' : 'y',
        });

        const entry = {
          level: layer.level,
          slot: item.s,
          axis: layer.axis,
          hitPoly: geom.hitPoly,
          center: geom.center,
          scale: m.scale,
          uZ: m.uZ,
        };
        renderedBlocks.push(entry);
        if (isPullable) blockHitPolys.push(entry);
      }
    }

    // 360° Turntable Orbit Controls (bottom-left & bottom-right corners)
    const orbitDefs = [
      { dir: -Math.PI / 4, label: '↺ 轉左', x: 14, y: h - 44, w: 74, h: 32 },
      { dir: Math.PI / 4, label: '轉右 ↻', x: w - 88, y: h - 44, w: 74, h: 32 },
    ];
    for (const ob of orbitDefs) {
      ctx.beginPath();
      ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#E6BC89';
      ctx.stroke();

      ctx.fillStyle = '#633B50';
      ctx.font = '800 12px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ob.label, ob.x + ob.w / 2, ob.y + ob.h / 2);
      orbitBtns.push(ob);
    }

    // Advanced mode: top-slot selection buttons
    if (pendingPull && interactive && !state.collapsed) {
      const openSlots = getOpenTopSlots(state);
      const labels = ['疊頂層左', '疊頂層中', '疊頂層右'];
      const bw = 92;
      const gap = 10;
      const startX = w / 2 - (openSlots.length * bw + (openSlots.length - 1) * gap) / 2;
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
      const arcOut = Math.sin(t * Math.PI) * 2.5 * flyingBlock.srcDir;
      const zLift = flyingBlock.startBox.z + (flyingBlock.endBox.z - flyingBlock.startBox.z) * ease + Math.sin(t * Math.PI) * 1.4;
      const animBox = {
        x: flyingBlock.startBox.x + (flyingBlock.endBox.x - flyingBlock.startBox.x) * ease + (flyingBlock.srcAxis === 'x' ? arcOut : 0),
        y: flyingBlock.startBox.y + (flyingBlock.endBox.y - flyingBlock.startBox.y) * ease + (flyingBlock.srcAxis === 'y' ? arcOut : 0),
        z: zLift,
        dx: curBox.dx,
        dy: curBox.dy,
        dz: curBox.dz,
      };
      drawIsoBox3D(ctx, proj, camYaw, animBox, WOOD_THEMES.hover, { lineWidth: 1.6 });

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

  function hitOrbitBtn(pos) {
    for (const b of orbitBtns) {
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b.dir;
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
    badgeText: '360° 轉盤抽積木',
    getTurnHint: () =>
      ruleMode === 'advanced' && pendingPull
        ? '請點擊上方選擇將木塊疊放至頂層左／中／右位置'
        : '點擊 3D 積木塔下方木塊抽出（可按左下／右下按鈕或鍵盤 ← → 360° 旋轉視角）',
    getRules: () => [
      '輪流從立體交錯的積木塔下方抽出 1 根木塊並疊放至最頂層（最高完整層與未滿頂層不可抽）。',
      '支援 360° 旋轉轉盤視角（畫布左下／右下按鈕或鍵盤左右鍵），完整檢視各面支撐結構與重心偏移。',
      ruleMode === 'advanced'
        ? '【進階規則】抽出木塊後可自行挑選疊放至頂層左／中／右空位，刻意製造偏心陷阱！'
        : '【標準規則】抽出後自動平穩疊上頂層空位；可切換「進階規則」自選頂層落位。',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onKeyDown: (e) => {
          if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            rotateView(-Math.PI / 4);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            rotateView(Math.PI / 4);
          }
        },
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          const overOrbit = hitOrbitBtn(pos) !== null;
          const overTop = pendingPull && hitTopSlotBtn(pos) !== null;
          hoveredBlock = !overOrbit && interactive && !pendingPull ? hitTest(pos) : null;
          canvas.style.cursor = overOrbit || overTop || hoveredBlock ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredBlock = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredBlock = null;
          const orbitDir = hitOrbitBtn(pos);
          if (orbitDir !== null) {
            rotateView(orbitDir);
            return;
          }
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
          // Smooth spring interpolation for 360° turntable orbit
          const yawEase = 1 - Math.pow(0.0008, dt);
          camYaw += (targetYaw - camYaw) * yawEase;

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
      camYaw = Math.PI / 4;
      targetYaw = Math.PI / 4;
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
