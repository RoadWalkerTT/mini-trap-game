/**
 * Arbos Apfel (搖搖蘋果樹) — Rocking Inverted-Pendulum Tree with Bouncing Apples & Hand-Recovery Mode
 */

import { CanvasStageHost } from './canvas-base.js';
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

  function drawTreePiece(ctx, x, y, type, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (type === 'apple') {
      ctx.fillStyle = '#F43F5E';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 2, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(-4, -2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(2, -16);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#10B981';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 9, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    socketHitPts = [];
    pieceBtns = [];
    if (!state) return;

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

    ctx.fillStyle = 'rgba(180, 62, 114, 0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, pivotY + 16, 115, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(visualTilt);

    ctx.fillStyle = '#C98952';
    ctx.strokeStyle = '#9C6231';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -10, 34, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const trunkGrad = ctx.createLinearGradient(-16, 0, 16, 0);
    trunkGrad.addColorStop(0, '#B8733B');
    trunkGrad.addColorStop(0.5, '#D79458');
    trunkGrad.addColorStop(1, '#9B5B28');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(-18, -10);
    ctx.lineTo(-10, -scaleY * 1.12);
    ctx.lineTo(10, -scaleY * 1.12);
    ctx.lineTo(18, -10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(167, 243, 208, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, -scaleY * 0.78, scaleX * 1.08, scaleY * 0.50, 0, 0, Math.PI * 2);
    ctx.fill();

    const cos = Math.cos(visualTilt);
    const sin = Math.sin(visualTilt);

    for (const s of state.sockets) {
      const sx = s.x * scaleX;
      const sy = -s.y * scaleY;

      ctx.strokeStyle = '#B8733B';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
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
        drawTreePiece(ctx, sx, sy, s.item.type, 1);
      } else if (!s.item && !state.collapsed) {
        const isHov = hoveredSocketId === s.id && interactive;
        ctx.beginPath();
        ctx.arc(sx, sy, isHov ? 14 : 10, 0, Math.PI * 2);
        ctx.fillStyle = isHov ? 'rgba(236, 72, 153, 0.25)' : 'rgba(255, 255, 255, 0.9)';
        ctx.fill();
        ctx.lineWidth = isHov ? 2.5 : 1.8;
        ctx.strokeStyle = isHov ? '#EC4899' : '#10B981';
        ctx.stroke();
        if (isHov) drawTreePiece(ctx, sx, sy, state.selectedPiece, 0.6);
      }
    }

    ctx.restore();

    for (const fi of fallenItems) {
      drawTreePiece(ctx, fi.x, fi.y, fi.type, 1);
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
        : '先選上方紅蘋果（重）或綠樹葉（輕），再點擊空樹枝節點掛上',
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
              // Fluttering gentle leaf drift
              fi.vy = Math.min(130, fi.vy + 180 * dt);
              fi.x += (fi.vx * 0.4 + Math.sin(now * 0.008 + fi.phase) * 45) * dt;
              fi.y = Math.min(floorY, fi.y + fi.vy * dt);
              if (fi.y >= floorY) fi.vx *= 0.7;
            } else {
              // Bouncing apple physics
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
