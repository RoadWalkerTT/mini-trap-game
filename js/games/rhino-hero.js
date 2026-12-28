/**
 * Rhino Hero (超級犀牛) — True 2.5D Isometric Cardstock Skyscraper & 3D Wooden Rhino Meeple
 * Features:
 * - 3D isometric foundation base tile & grounded tabletop shadow
 * - Folded V-shaped 3D cardstock walls with dual-face lighting & cast floor shadows
 * - Oblique 3D isometric roof slabs with card thickness, floor numbers & effect color-coding
 * - Extruded 3D wooden Rhino Hero meeple figurine leaping cleanly from roof to roof
 */

import { CanvasStageHost } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawPoly } from './iso25d.js';
import {
  createRhinoState,
  evaluateRhinoTower,
  buildRhinoFloor,
  chooseRhinoAIMove,
} from '../engines/rhino-hero-engine.js';

const ROOF_PALETTES = {
  reverse: { top: '#C084FC', edgeL: '#9333EA', edgeR: '#7E22CE', stroke: '#FAF5FF', tag: '反轉' },
  skip: { top: '#FBBF24', edgeL: '#D97706', edgeR: '#B45309', stroke: '#FFFBEB', tag: '跳過' },
  extra_turn: { top: '#34D399', edgeL: '#059669', edgeR: '#047857', stroke: '#ECFDF5', tag: '連蓋' },
  rhino: { top: '#F472B6', edgeL: '#DB2777', edgeR: '#BE185D', stroke: '#FDF2F8', tag: '' },
  normal: { top: '#38BDF8', edgeL: '#0284C7', edgeR: '#0369A1', stroke: '#F0F9FF', tag: '' },
};

export function createRhinoHeroController() {
  let host = null;
  let api = null;
  let state = null;
  let ruleMode = 'classic';
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredSlot = null;
  let slotBtns = [];
  let collapseAnim = 0;
  let dropAnim = null;

  function emitTelemetry() {
    const ev = evaluateRhinoTower(state.floors, state.rhinoFloor);
    api.onTelemetry({
      stability: ev.stability,
      status: ev.status,
      label: '卡牌高樓防晃度',
      counters: [
        { label: '大樓樓層', value: `${state.floors.length} 樓`, swatch: 'pink' },
        { label: '犀牛位置', value: `第 ${state.rhinoFloor + 1} 樓`, swatch: 'white' },
      ],
    });
  }

  function executeBuild(offset) {
    if (!interactive || state.collapsed) return;
    interactive = false;
    api.onBusy(true);

    const res = buildRhinoFloor(state, offset);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    dropAnim = { level: res.floor.level, progress: 0 };
    const posText = offset < -0.1 ? '偏左' : offset > 0.1 ? '偏右' : '置中';

    if (res.collapsed) {
      api.audio.playPuppyFall();
      collapseAnim = 0.01;
      api.onLog(`${api.getCurrentPlayer().name} 蓋上第 ${state.floors.length} 樓（${res.card.label}），高樓劇烈晃動倒塌！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `最高蓋到第 ${state.floors.length} 樓` });
      return;
    }

    api.audio.playWoodTap(1.15);
    let effectNote = '。';
    const turnOpts = {};

    if (res.card.effect === 'reverse') {
      effectNote = '，觸發【反轉順位】！';
      turnOpts.reverseOrder = true;
      api.onToast('特殊屋頂牌：順位反轉！');
    } else if (res.card.effect === 'skip') {
      effectNote = '，觸發【跳過下家】！';
      turnOpts.skipCount = 1;
      api.onToast('特殊屋頂牌：跳過下一位玩家！');
    } else if (res.card.effect === 'extra_turn') {
      effectNote = '，觸發【連蓋一層】！';
      turnOpts.staySamePlayer = true;
      api.onToast('特殊屋頂牌：再蓋一層！');
    } else if (res.card.moveRhino) {
      effectNote = '，超級犀牛飛躍爬上頂樓！';
    }

    api.onLog(`${api.getCurrentPlayer().name} ${posText}蓋好第 ${state.floors.length} 樓（${res.card.label}）${effectNote}`);
    emitTelemetry();
    host.schedule(() => api.onTurnComplete(turnOpts), 240);
  }

  /**
   * 2.5D Isometric Roof Card Slab (diamond perspective plane + crisp card thickness edges)
   */
  function drawIsoRoofCard(ctx, cx, cy, halfW, halfD, thick, palette, labelText) {
    const topPts = [
      { x: cx, y: cy - halfD },
      { x: cx + halfW, y: cy },
      { x: cx, y: cy + halfD },
      { x: cx - halfW, y: cy },
    ];
    const leftEdge = [
      topPts[3],
      topPts[2],
      { x: topPts[2].x, y: topPts[2].y + thick },
      { x: topPts[3].x, y: topPts[3].y + thick },
    ];
    const rightEdge = [
      topPts[2],
      topPts[1],
      { x: topPts[1].x, y: topPts[1].y + thick },
      { x: topPts[2].x, y: topPts[2].y + thick },
    ];

    drawPoly(ctx, leftEdge, palette.edgeL, '#FFFFFF', 1);
    drawPoly(ctx, rightEdge, palette.edgeR, '#FFFFFF', 1);
    drawPoly(ctx, topPts, palette.top, palette.stroke, 1.8);

    // Subtle folded-wall target lines printed on the roof card!
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - halfW * 0.42, cy - halfD * 0.2);
    ctx.lineTo(cx - halfW * 0.2, cy + halfD * 0.35);
    ctx.moveTo(cx + halfW * 0.42, cy - halfD * 0.2);
    ctx.lineTo(cx + halfW * 0.2, cy + halfD * 0.35);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 10.5px ui-rounded, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, cx, cy);
  }

  /**
   * 2.5D Folded V-Shaped Cardstock Wall standing between two roof cards
   */
  function drawFoldedCardWall(ctx, x, baseY, h, spanX, spanDepth) {
    // Cast floor shadow onto roof below
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.ellipse(x + 4, baseY + 2, spanX * 0.95, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Left sunlit wall wing (angled forward-left)
    const wingL = [
      { x: x - spanX, y: baseY - spanDepth },
      { x: x, y: baseY + spanDepth },
      { x: x, y: baseY + spanDepth - h },
      { x: x - spanX, y: baseY - spanDepth - h },
    ];
    // Right shaded wall wing (angled back-right)
    const wingR = [
      { x: x, y: baseY + spanDepth },
      { x: x + spanX, y: baseY - spanDepth },
      { x: x + spanX, y: baseY - spanDepth - h },
      { x: x, y: baseY + spanDepth - h },
    ];

    drawPoly(ctx, wingL, '#FFF7ED', '#EA580C', 1.5);
    drawPoly(ctx, wingR, '#FED7AA', '#C2410C', 1.5);

    // Printed window graphics on the cardstock wall!
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(x - spanX * 0.65, baseY - h * 0.66, spanX * 0.36, h * 0.28);
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(x + spanX * 0.28, baseY - h * 0.66, spanX * 0.36, h * 0.28);
  }

  /**
   * 2.5D Extruded Wooden Rhino Hero Meeple Figurine
   */
  function drawRhinoMeeple25D(ctx, x, y, leapOffset = 0) {
    // Ground contact shadow on roof card (shrinks when leaping!)
    const shScale = Math.max(0.45, 1 - leapOffset * 0.02);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 2, 14 * shScale, 5.5 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - leapOffset);

    // 3D Red superhero cape (back depth + bright top fold)
    ctx.fillStyle = '#B91C1C';
    ctx.beginPath();
    ctx.moveTo(-6, -18);
    ctx.lineTo(-26 - leapOffset * 0.25, -1);
    ctx.lineTo(-4, -3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(-6, -19);
    ctx.lineTo(-23 - leapOffset * 0.22, -4);
    ctx.lineTo(-4, -6);
    ctx.closePath();
    ctx.fill();

    // Extruded wooden back thickness of meeple
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(4, -15, 13, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front painted wooden Rhino body
    const bodyGrad = ctx.createLinearGradient(-12, -26, 12, 0);
    bodyGrad.addColorStop(0, '#CBD5E1');
    bodyGrad.addColorStop(1, '#64748B');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -13, 13, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Golden 3D rhino horn
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(9, -16);
    ctx.lineTo(20, -23);
    ctx.lineTo(12, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eye & heroic smile
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(5, -16, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    slotBtns = [];
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'rose', horizonRatio: 0.72 });

    const cx = w / 2;
    const baseY = h * 0.84;
    const ev = evaluateRhinoTower(state.floors, state.rhinoFloor);

    if (!state.collapsed && state.nextCard) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = state.nextCard.effect !== 'none' ? '#EC4899' : '#FBCFE2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 154, 12, 308, 44, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3A1D2D';
      ctx.font = '800 13.5px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const wallLabel = state.nextCard.wallCount === 1 ? '1 面折牆' : '2 面折牆';
      ctx.fillText(`本回合屋頂牌：${state.nextCard.label}（${wallLabel}）`, cx, 34);
    }

    const floorH = 44;
    const roofHalfW = Math.min(78, w * 0.21);
    const roofHalfD = Math.round(roofHalfW * 0.34);
    const visibleHeight = h * 0.56;
    const totalH = state.floors.length * floorH;
    const camShiftY = Math.max(0, totalH - visibleHeight);

    const swayAmp = wobbleEnabled ? (0.014 + ev.totalStress * 0.075) * Math.min(2.1, state.floors.length / 4) : 0;
    const liveSway = state.collapsed
      ? state.collapseDir * Math.min(1.08, collapseAnim * 1.4)
      : Math.sin(now * 0.0042) * swayAmp;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 60, w, Math.max(120, h - 112));
    ctx.clip();

    // Grounded shadow beneath isometric base tile
    drawStudioShadow(ctx, cx, baseY + 12 + camShiftY, roofHalfW * 1.35, roofHalfD * 1.35, 0.2);

    ctx.save();
    ctx.translate(cx, baseY + camShiftY);
    ctx.rotate(liveSway);

    // 3D Isometric Foundation Base Tile
    drawIsoRoofCard(
      ctx,
      0,
      4,
      roofHalfW * 1.15,
      roofHalfD * 1.15,
      10,
      { top: '#E2E8F0', edgeL: '#94A3B8', edgeR: '#64748B', stroke: '#FFFFFF' },
      'BASE'
    );

    // Render floors bottom-to-top (Painter's Algorithm!)
    for (let i = 0; i < state.floors.length; i++) {
      const f = state.floors[i];
      const fx = f.offsetX * 66;
      const isDropping = dropAnim && dropAnim.level === f.level;
      const dropLift = isDropping ? (1 - dropAnim.progress) * 30 : 0;
      const fy = -i * floorH - dropLift;

      if (i > 0) {
        const wallBaseY = -(i - 1) * floorH - dropLift;
        const wallH = floorH - 4;
        if (f.wallType === 1) {
          drawFoldedCardWall(ctx, fx, wallBaseY, wallH, 16, 6);
        } else {
          drawFoldedCardWall(ctx, fx - roofHalfW * 0.44, wallBaseY - 2, wallH, 15, 5);
          drawFoldedCardWall(ctx, fx + roofHalfW * 0.44, wallBaseY - 2, wallH, 15, 5);
        }
      }

      const pal =
        f.effect === 'reverse'
          ? ROOF_PALETTES.reverse
          : f.effect === 'skip'
            ? ROOF_PALETTES.skip
            : f.effect === 'extra_turn'
              ? ROOF_PALETTES.extra_turn
              : f.hasRhino
                ? ROOF_PALETTES.rhino
                : ROOF_PALETTES.normal;

      const floorLabel = pal.tag ? `${i + 1}F·${pal.tag}` : `${i + 1}F`;
      drawIsoRoofCard(ctx, fx, fy, roofHalfW, roofHalfD, 6, pal, floorLabel);

      if (i === state.rhinoFloor) {
        const leap = isDropping ? Math.sin(dropAnim.progress * Math.PI) * 26 : 0;
        drawRhinoMeeple25D(ctx, fx, fy - 2, leap);
      }
    }

    ctx.restore();
    ctx.restore();

    if (interactive && !state.collapsed) {
      const choices = [
        { offset: -0.5, label: '偏左蓋牆' },
        { offset: 0, label: '置中蓋牆' },
        { offset: 0.5, label: '偏右蓋牆' },
      ];
      const bw = 96;
      const gap = 12;
      const startX = cx - (bw * 3 + gap * 2) / 2;
      const by = h - 44;

      choices.forEach((c, idx) => {
        const bx = startX + idx * (bw + gap);
        const isHov = hoveredSlot === c.offset;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 34, 17);
        ctx.fillStyle = isHov ? '#EC4899' : '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = isHov ? '#FFFFFF' : '#EC4899';
        ctx.stroke();

        ctx.fillStyle = isHov ? '#FFFFFF' : '#3A1D2D';
        ctx.font = '800 13px ui-rounded, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.label, bx + bw / 2, by + 17);
        slotBtns.push({ offset: c.offset, x: bx, y: by, w: bw, h: 34 });
      });
    }
  }

  function hitSlot(pos) {
    for (const b of slotBtns) {
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b.offset;
    }
    return null;
  }

  return {
    id: 'rhino-hero',
    name: '超級犀牛',
    englishName: 'Rhino Hero',
    category: 'balance',
    categoryLabel: '抽積木／物理平衡',
    supportsAdvanced: true,
    advancedLabel: '進階：加入特殊功能屋頂牌',
    badgeText: '選擇位置蓋高樓',
    getTurnHint: () => '依目前屋頂牌選擇偏左、置中或偏右折牆蓋上立體樓層，平衡手抖與犀牛重量',
    getRules: () => [
      '每回合依屋頂牌選擇偏左、置中或偏右往上蓋樓；樓層越高與犀牛爬得越高時，晃動與傾覆風險越大。',
      ruleMode === 'advanced'
        ? '【進階規則】牌庫加入「反轉順位」、「跳過下家」與「連蓋一層」原版特殊功能屋頂牌！'
        : '【標準規則】純粹雙牆、單柱與犀牛攀爬考驗；可切換「進階規則」開啟特殊屋頂牌。',
      '讓整座卡牌高樓倒塌的玩家落敗！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredSlot = interactive ? hitSlot(pos) : null;
          canvas.style.cursor = hoveredSlot !== null ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredSlot = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredSlot = null;
          if (!interactive) return;
          const off = hitSlot(pos);
          if (off !== null) executeBuild(off);
        },
        onUpdate: (dt) => {
          if (state && state.collapsed) {
            collapseAnim = Math.min(1.5, collapseAnim + dt * 2.2);
          }
          if (dropAnim) {
            dropAnim.progress = Math.min(1, dropAnim.progress + dt * 5.2);
            if (dropAnim.progress >= 1) dropAnim = null;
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
    startRound({ wobbleEnabled: w, ruleMode: rm = 'classic' }) {
      host?.clearTimers();
      wobbleEnabled = w;
      ruleMode = rm;
      state = createRhinoState(Math.random, { ruleMode });
      collapseAnim = 0;
      dropAnim = null;
      hoveredSlot = null;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      interactive = !state.collapsed && player.type === 'human';
    },
    setWobble(flag) {
      wobbleEnabled = flag;
    },
    triggerAIMove(player) {
      const off = chooseRhinoAIMove(state, player.aiLevel);
      interactive = true;
      executeBuild(off);
    },
  };
}
