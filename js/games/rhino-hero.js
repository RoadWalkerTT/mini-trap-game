/**
 * Rhino Hero (超級犀牛) — Card Skyscraper with Drop-In Animation, Hero Leap & Special Roof Cards
 */

import { CanvasStageHost } from './canvas-base.js';
import {
  createRhinoState,
  evaluateRhinoTower,
  buildRhinoFloor,
  chooseRhinoAIMove,
} from '../engines/rhino-hero-engine.js';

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
  let dropAnim = null; // { level, progress: 0..1 }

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

  function drawRhinoMascot(ctx, x, y, leapOffset = 0) {
    ctx.save();
    ctx.translate(x, y - leapOffset);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.lineTo(-22 - leapOffset * 0.25, -2);
    ctx.lineTo(-4, -4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#94A3B8';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -12, 13, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.moveTo(10, -14);
    ctx.lineTo(19, -20);
    ctx.lineTo(12, -8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(5, -15, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    slotBtns = [];
    if (!state) return;

    const cx = w / 2;
    const baseY = h * 0.87;
    const ev = evaluateRhinoTower(state.floors, state.rhinoFloor);

    if (!state.collapsed && state.nextCard) {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = state.nextCard.effect !== 'none' ? '#EC4899' : '#FBCFE2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 154, 12, 308, 46, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3A1D2D';
      ctx.font = '800 13.5px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const wallLabel = state.nextCard.wallCount === 1 ? '1 面牆' : '2 面牆';
      ctx.fillText(`本回合屋頂牌：${state.nextCard.label}（${wallLabel}）`, cx, 35);
    }

    const floorH = 38;
    const roofW = 124;
    const visibleHeight = h * 0.62;
    const totalH = state.floors.length * floorH;
    const camShiftY = Math.max(0, totalH - visibleHeight);

    const swayAmp = wobbleEnabled ? (0.015 + ev.totalStress * 0.08) * Math.min(2.2, state.floors.length / 4) : 0;
    const liveSway = state.collapsed
      ? state.collapseDir * Math.min(1.1, collapseAnim * 1.4)
      : Math.sin(now * 0.0042) * swayAmp;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 62, w, Math.max(120, h - 114));
    ctx.clip();

    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.roundRect(cx - 95, baseY - 6 + camShiftY, 190, 14, 7);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, baseY - 6 + camShiftY);
    ctx.rotate(liveSway);

    for (let i = 0; i < state.floors.length; i++) {
      const f = state.floors[i];
      const fx = f.offsetX * 68;
      const isDropping = dropAnim && dropAnim.level === f.level;
      const dropLift = isDropping ? (1 - dropAnim.progress) * 28 : 0;
      const fy = -i * floorH - dropLift;

      if (i > 0) {
        ctx.fillStyle = '#FFF7ED';
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 2;
        if (f.wallType === 1) {
          ctx.beginPath();
          ctx.roundRect(fx - 8, fy, 16, floorH - 6, 3);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.roundRect(fx - 42, fy, 14, floorH - 6, 3);
          ctx.roundRect(fx + 28, fy, 14, floorH - 6, 3);
          ctx.fill();
          ctx.stroke();
        }
      }

      const roofColor = f.effect === 'reverse'
        ? '#A855F7'
        : f.effect === 'skip'
          ? '#F59E0B'
          : f.effect === 'extra_turn'
            ? '#10B981'
            : f.hasRhino
              ? '#F472B6'
              : '#38BDF8';

      ctx.fillStyle = roofColor;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(fx - roofW / 2, fy - 7, roofW, 11, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 9px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}F`, fx, fy + 1);

      if (i === state.rhinoFloor) {
        const leap = isDropping ? Math.sin(dropAnim.progress * Math.PI) * 24 : 0;
        drawRhinoMascot(ctx, fx, fy - 7, leap);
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
    getTurnHint: () => '依目前屋頂牌選擇偏左、置中或偏右蓋上新樓層，平衡手抖與犀牛重量',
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
