/**
 * Arbos Apfel (搖搖蘋果樹) — True 2.5D Turned-Wood Rocking Tree & Glossy 3D Apples/Leaves
 * Features:
 * - Turned-wood hemispherical rocking base with studio radial lighting & dynamic contact shadow
 * - Multi-depth layered canopy (shaded back canopy + cylindrical 3D trunk + beveled branch pegs)
 * - Recessed 3D wooden peg sockets with inner depth rim
 * - Glossy 3D spherical red apples (bounce physics) & sculpted dual-tone 3D leaves (flutter drift)
 */

import { CanvasStageHost } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawGlossySphere } from './iso25d.js';
import {
  createAppleTreeState,
  evaluateTreePhysics,
  placeTreePiece,
  chooseTreeAIMove,
} from '../engines/apple-tree-engine.js';

export function createAppleTreeController() {
  let host = null;
  let api = null;
  let state = null;
  let ruleMode = 'classic';
  let activePlayerIdx = 0;
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredSocketId = null;
  let socketHitPts = [];
  let pieceBtns = [];
  let visualTilt = 0;
  let fallenItems = [];

  function emitTelemetry() {
    const phys = evaluateTreePhysics(state.sockets, state.maxSafeRad);
    const counters = [
      { label: '已掛配件', value: `${state.placedCount} / 14`, swatch: 'pink' },
    ];
    if (ruleMode === 'advanced') {
      const b = state.baskets[activePlayerIdx] || { apple: 0, leaf: 0 };
      counters.push({ label: '剩餘果葉', value: `果${b.apple} 葉${b.leaf}`, swatch: 'white' });
    } else {
      counters.push({ label: '目前選擇', value: state.selectedPiece === 'apple' ? '蘋果(重)' : '樹葉(輕)', swatch: 'white' });
    }

    api.onTelemetry({
      stability: phys.stability,
      status: phys.status,
      label: '搖搖樹幹平衡度',
      counters,
    });
  }

  function executePlace(socketId, pieceType = state.selectedPiece) {
    if (!interactive || (state.collapsed && ruleMode === 'classic')) return;
    interactive = false;
    api.onBusy(true);

    const ptById = new Map(socketHitPts.map((pt) => [pt.id, pt]));
    const res = placeTreePiece(state, socketId, pieceType, activePlayerIdx);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.collapsed) {
      api.audio.playPuppyFall();
      const side = res.fallSide || res.physics.fallSide || 1;
      const toDrop = ruleMode === 'advanced'
        ? res.fallenSockets
        : state.sockets.filter((s) => s.item !== null).map((s) => ({ id: s.id, type: s.item.type }));

      for (const item of toDrop) {
        const pt = ptById.get(item.id) || { x: host.width / 2, y: host.height * 0.45 };
        fallenItems.push({
          type: item.type,
          x: pt.x,
          y: pt.y,
          vx: side * (75 + Math.random() * 125),
          vy: -45 - Math.random() * 85,
          phase: Math.random() * Math.PI * 2,
          bounces: 0,
        });
      }

      if (ruleMode === 'advanced') {
        api.onLog(`${api.getCurrentPlayer().name} 掛上${res.piece.label}震落 ${res.recoveredCount} 個配件，收回籃子！`);
        api.onToast(`樹枝晃落 ${res.recoveredCount} 個配件收回！`);
        emitTelemetry();
        host.schedule(() => api.onTurnComplete(), 520);
        return;
      }

      api.onLog(`${api.getCurrentPlayer().name} 掛上${res.piece.label}，樹幹失衡傾倒，蘋果樹葉撒滿一地！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共成功掛上 ${state.placedCount} 個配件` });
      return;
    }

    api.audio.playWoodTap(pieceType === 'apple' ? 0.92 : 1.25);
    api.onLog(`${api.getCurrentPlayer().name} 掛上 1 個${res.piece.label}。`);
    emitTelemetry();

    if (res.basketEmpty) {
      api.onRoundEnd({
        winner: api.getCurrentPlayer(),
        customTitle: `${api.getCurrentPlayer().name} 掛完所有配件奪冠！`,
        customSub: '搖搖蘋果樹穩穩站立！',
        summary: `場上共掛了 ${state.placedCount} 個配件`,
      });
      return;
    }

    if (res.allFilled) {
      api.onRoundEnd({
        winner: api.getCurrentPlayer(),
        customTitle: '14 個樹枝全掛滿！完美平衡！',
        customSub: `最後神手：${api.getCurrentPlayer().name}`,
        summary: '整棵搖搖蘋果樹屹立不倒！',
      });
      return;
    }

    api.onTurnComplete();
  }

  function drawTreePiece25D(ctx, x, y, type, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    // Cast shadow onto branch peg
    ctx.fillStyle = 'rgba(72, 34, 14, 0.22)';
    ctx.beginPath();
    ctx.ellipse(3, 12, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (type === 'apple') {
      drawGlossySphere(ctx, 0, 2, 13.5, {
        light: '#FDA4AF',
        mid: '#F43F5E',
        dark: '#9F1239',
        stroke: '#FFFFFF',
        lineWidth: 1.8,
      });
      // Top stem dimple & wooden twig
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.quadraticCurveTo(2, -15, 4, -17);
      ctx.stroke();
      // Tiny green crown leaf
      ctx.fillStyle = '#34D399';
      ctx.beginPath();
      ctx.ellipse(6, -13, 5, 2.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Sculpted 3D dual-tone wooden leaf with thickness underside
      ctx.fillStyle = '#047857';
      ctx.beginPath();
      ctx.ellipse(2, 3, 15, 9.5, -0.35, 0, Math.PI * 2);
      ctx.fill();

      const leafGrad = ctx.createLinearGradient(-12, -8, 12, 8);
      leafGrad.addColorStop(0, '#6EE7B7');
      leafGrad.addColorStop(0.5, '#10B981');
      leafGrad.addColorStop(1, '#059669');
      ctx.fillStyle = leafGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14.5, 9, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Central leaf rib highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-9, 3);
      ctx.lineTo(9, -3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    socketHitPts = [];
    pieceBtns = [];
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'mint', horizonRatio: 0.72 });

    const cx = w / 2;
    const pivotY = h * 0.84;
    const scaleX = Math.min(165, w * 0.28);
    const scaleY = Math.min(240, h * 0.56);

    const gentleRock = wobbleEnabled && !state.collapsed
      ? Math.sin(now * 0.0045) * (0.018 + Math.abs(state.tiltRad) * 0.08)
      : 0;
    const targetTilt = state.collapsed ? state.fallSide * 0.95 : state.tiltRad + gentleRock;
    visualTilt += (targetTilt - visualTilt) * 0.12;

    const basket = state.baskets[activePlayerIdx] || { apple: 0, leaf: 0 };
    const btnY = 16;
    const defs = [
      {
        type: 'apple',
        label: ruleMode === 'advanced' ? `紅蘋果 ×${basket.apple}` : '紅蘋果 (重)',
        x: cx - 126,
        w: 118,
        bg: '#FB7185',
        disabled: ruleMode === 'advanced' && basket.apple <= 0,
      },
      {
        type: 'leaf',
        label: ruleMode === 'advanced' ? `綠樹葉 ×${basket.leaf}` : '綠樹葉 (輕)',
        x: cx + 8,
        w: 118,
        bg: '#34D399',
        disabled: ruleMode === 'advanced' && basket.leaf <= 0,
      },
    ];
    for (const d of defs) {
      const active = state.selectedPiece === d.type && !d.disabled;
      ctx.save();
      if (d.disabled) ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.roundRect(d.x, btnY, d.w, 34, 17);
      ctx.fillStyle = active ? d.bg : '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = active ? '#FFFFFF' : '#FBCFE2';
      ctx.stroke();

      ctx.fillStyle = active ? '#FFFFFF' : '#633B50';
      ctx.font = '800 13px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.label, d.x + d.w / 2, btnY + 17);
      ctx.restore();
      if (!d.disabled) pieceBtns.push({ ...d, y: btnY, h: 34 });
    }

    // Dynamic tabletop studio contact shadow shifting with tilt
    drawStudioShadow(ctx, cx + visualTilt * 36, pivotY + 22, 118, 22, 0.2);

    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(visualTilt);

    // 1. Multi-puff 2.5D back foliage silhouette (gives volumetric depth behind trunk)
    const backPuffs = [
      { x: -scaleX * 0.56, y: -scaleY * 0.72, r: scaleX * 0.52 },
      { x: scaleX * 0.56, y: -scaleY * 0.72, r: scaleX * 0.52 },
      { x: 0, y: -scaleY * 0.96, r: scaleX * 0.62 },
    ];
    for (const puff of backPuffs) {
      const cg = ctx.createRadialGradient(puff.x - 18, puff.y - 20, 8, puff.x, puff.y, puff.r);
      cg.addColorStop(0, 'rgba(167, 243, 208, 0.68)');
      cg.addColorStop(0.7, 'rgba(52, 211, 153, 0.42)');
      cg.addColorStop(1, 'rgba(16, 185, 129, 0.16)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Turned-Wood 3D Hemispherical Rocking Base
    const baseGrad = ctx.createRadialGradient(-14, -6, 4, 0, 4, 42);
    baseGrad.addColorStop(0, '#F6D3A8');
    baseGrad.addColorStop(0.55, '#CA884F');
    baseGrad.addColorStop(1, '#7D471D');
    ctx.fillStyle = baseGrad;
    ctx.strokeStyle = '#6E3C16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -10, 38, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Top flat rim of the hemispherical wooden rocker (2.5D oblique ellipse!)
    const rimGrad = ctx.createLinearGradient(-38, -10, 38, -10);
    rimGrad.addColorStop(0, '#FCE3C2');
    rimGrad.addColorStop(1, '#D1935A');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.ellipse(0, -10, 38, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3. 3D Cylindrical Tapered Wooden Trunk
    const trunkGrad = ctx.createLinearGradient(-20, 0, 20, 0);
    trunkGrad.addColorStop(0, '#F2C794');
    trunkGrad.addColorStop(0.28, '#D79458');
    trunkGrad.addColorStop(0.76, '#9B5B28');
    trunkGrad.addColorStop(1, '#B8733B');
    ctx.fillStyle = trunkGrad;
    ctx.strokeStyle = '#7C451A';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-20, -10);
    ctx.lineTo(-10, -scaleY * 1.14);
    ctx.lineTo(10, -scaleY * 1.14);
    ctx.lineTo(20, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Trunk top bevel cap
    ctx.fillStyle = '#F6D3A8';
    ctx.beginPath();
    ctx.ellipse(0, -scaleY * 1.14, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const cos = Math.cos(visualTilt);
    const sin = Math.sin(visualTilt);

    // 4. 3D Beveled Wooden Dowel Branches & Recessed Peg Sockets
    for (const s of state.sockets) {
      const sx = s.x * scaleX;
      const sy = -s.y * scaleY;

      // Shadowed branch underside
      ctx.strokeStyle = '#7C451A';
      ctx.lineWidth = 8.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, sy + 22);
      ctx.lineTo(sx, sy + 2);
      ctx.stroke();

      // Sunlit upper wooden dowel highlight
      ctx.strokeStyle = '#DDA064';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(0, sy + 20);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      socketHitPts.push({
        id: s.id,
        x: cx + sx * cos - sy * sin,
        y: pivotY + sx * sin + sy * cos,
        item: s.item,
      });

      if (s.item && !state.collapsed) {
        drawTreePiece25D(ctx, sx, sy, s.item.type, 1);
      } else if (!s.item && !state.collapsed) {
        const isHov = hoveredSocketId === s.id && interactive;
        // 3D wooden collar + dark recessed peg hole
        ctx.beginPath();
        ctx.ellipse(sx, sy + 1.5, isHov ? 14 : 11, isHov ? 11 : 8.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = isHov ? '#FCE7F3' : '#F6D3A8';
        ctx.fill();
        ctx.lineWidth = isHov ? 2.4 : 1.6;
        ctx.strokeStyle = isHov ? '#EC4899' : '#9C6231';
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(sx, sy + 1, 5.2, 3.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = isHov ? '#EC4899' : '#5C2F0E';
        ctx.fill();

        if (isHov) drawTreePiece25D(ctx, sx, sy, state.selectedPiece, 0.65);
      }
    }

    ctx.restore();

    for (const fi of fallenItems) {
      drawTreePiece25D(ctx, fi.x, fi.y, fi.type, 1);
    }
  }

  function hitSocket(pos) {
    for (const pt of socketHitPts) {
      if (!pt.item && Math.hypot(pos.x - pt.x, pos.y - pt.y) <= 20) return pt.id;
    }
    return null;
  }

  function hitPieceBtn(pos) {
    for (const b of pieceBtns) {
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b.type;
    }
    return null;
  }

  return {
    id: 'apple-tree',
    name: '搖搖蘋果樹',
    englishName: 'Arbos Apfel',
    category: 'balance',
    categoryLabel: '抽積木／物理平衡',
    supportsAdvanced: true,
    advancedLabel: '進階：原版配件收回制',
    badgeText: '選蘋果／樹葉掛枝',
    getTurnHint: () =>
      ruleMode === 'advanced'
        ? '【進階收回制】掛完自己籃中的 2 蘋果＋2 樹葉即勝；晃落則收回籃中！'
        : '先選上方紅蘋果（重）或綠樹葉（輕），再點擊立體木枝插孔掛上',
    getRules: () => [
      '樹幹底部為圓弧搖晃底座，越高層樹枝力臂越長，倒單擺失衡效應越強。',
      ruleMode === 'advanced'
        ? '【進階規則】每位玩家開局持有 2 顆紅蘋果與 2 片樹葉；若樹枝傾斜震落則收回籃中，率先清空者勝出！'
        : '【標準規則】每回合自由選掛紅蘋果（重）或綠樹葉（輕），讓整棵樹傾倒的玩家落敗。',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredSocketId = interactive ? hitSocket(pos) : null;
          const overBtn = interactive && hitPieceBtn(pos) !== null;
          canvas.style.cursor = hoveredSocketId !== null || overBtn ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredSocketId = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredSocketId = null;
          if (!interactive) return;
          const btnType = hitPieceBtn(pos);
          if (btnType) {
            state.selectedPiece = btnType;
            api.audio.playPlasticClick(1.1);
            emitTelemetry();
            return;
          }
          const sid = hitSocket(pos);
          if (sid !== null) executePlace(sid, state.selectedPiece);
        },
        onUpdate: (dt, now) => {
          const floorY = host.height * 0.87;
          for (const fi of fallenItems) {
            if (fi.type === 'leaf') {
              fi.vy = Math.min(130, fi.vy + 180 * dt);
              fi.x += (fi.vx * 0.4 + Math.sin(now * 0.008 + fi.phase) * 45) * dt;
              fi.y = Math.min(floorY, fi.y + fi.vy * dt);
              if (fi.y >= floorY) fi.vx *= 0.7;
            } else {
              fi.vy += 650 * dt;
              fi.x += fi.vx * dt;
              fi.y += fi.vy * dt;
              if (fi.y >= floorY) {
                fi.y = floorY;
                if (fi.bounces < 2) {
                  fi.vy = -Math.abs(fi.vy) * 0.42;
                  fi.vx *= 0.72;
                  fi.bounces++;
                } else {
                  fi.vy = 0;
                  fi.vx *= 0.85;
                }
              }
            }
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
    startRound({ wobbleEnabled: w, ruleMode: rm = 'classic', players, currentPlayerIdx = 0 }) {
      host?.clearTimers();
      wobbleEnabled = w;
      ruleMode = rm;
      activePlayerIdx = currentPlayerIdx;
      state = createAppleTreeState({ ruleMode, playerCount: players.length });
      fallenItems = [];
      hoveredSocketId = null;
      visualTilt = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player, playerIdx }) {
      activePlayerIdx = playerIdx;
      if (ruleMode === 'advanced') {
        const b = state.baskets[playerIdx];
        if (b && b[state.selectedPiece] <= 0) {
          state.selectedPiece = b.apple > 0 ? 'apple' : 'leaf';
        }
      }
      interactive = (!state.collapsed || ruleMode === 'advanced') && player.type === 'human';
      emitTelemetry();
    },
    setWobble(flag) {
      wobbleEnabled = flag;
    },
    triggerAIMove(player) {
      const move = chooseTreeAIMove(state, player.aiLevel, Math.random, activePlayerIdx);
      if (move) {
        state.selectedPiece = move.pieceType;
        interactive = true;
        executePlace(move.socketId, move.pieceType);
      }
    },
  };
}
