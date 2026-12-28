/**
 * Don't Spill the Beans (別弄灑豆子) — True 2.5D Hanging Bean Pot & Glossy 3D Plastic Beans
 * Features:
 * - Molded 3D mint-green plastic catch tray with raised rim lip & recessed inner dish
 * - Twin 3D cylindrical support posts with glossy pivot axle caps
 * - Two-pass hollow elliptical pot rim (back interior cavity -> mounding 3D glossy beans -> front pot rim)
 * - Glossy 3D kidney-shaped plastic beans with specular shine & parabolic drop animation
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawGlossySphere } from './iso25d.js';
import {
  createBeansState,
  evaluateBeansPot,
  dropBeans,
  chooseBeansAIMove,
} from '../engines/beans-engine.js';

export function createSpillBeansController() {
  let host = null;
  let api = null;
  let state = null;
  let wobbleEnabled = true;
  let interactive = true;
  let hoverNormX = null;
  let visualTilt = 0;
  let droppingBeans = [];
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

    const cx = host.width / 2;
    const pivotY = host.height * 0.56;
    res.dropped.forEach((b, idx) => {
      droppingBeans.push({
        colorIdx: b.colorIdx,
        startX: cx + b.x * 76,
        startY: pivotY - 122 - idx * 18,
        targetY: pivotY - 44 - b.y * 9,
        progress: 0,
      });
    });

    if (res.spilled) {
      api.audio.playPuppyFall();
      for (let i = 0; i < 8; i++) api.audio.playBlockClatter(0.08 + i * 0.045, i % 4);
      spilledBeans = state.beans.map((b) => ({
        colorIdx: b.colorIdx,
        x: cx + b.x * 78,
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
    host.schedule(() => api.onTurnComplete(), 260);
  }

  function drawGlossyBean25D(ctx, x, y, color, rot = 0.22) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    // Contact shadow underneath bean
    ctx.fillStyle = 'rgba(30, 14, 22, 0.24)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 12.5, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3D Glossy plastic bean body
    const g = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, 14);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.28, color);
    g.addColorStop(1, '#3A1D2D');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp specular toy gleam
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-4, -3, 4.2, 2, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    countBtns = [];
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'rose', horizonRatio: 0.72 });

    const cx = w / 2;
    const pivotY = h * 0.56;
    const potW = 168;
    const potH = 128;

    const rock = wobbleEnabled && !state.spilled ? Math.sin(now * 0.005) * (0.015 + Math.abs(state.tiltRad) * 0.1) : 0;
    const targetTilt = state.spilled ? state.spillSide * 2.15 : state.tiltRad + rock;
    visualTilt += (targetTilt - visualTilt) * 0.12;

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

    const trayY = h * 0.85;
    drawStudioShadow(ctx, cx, trayY + 14, 178, 30, 0.22);

    // 1. 3D Molded Mint-Green Catch Tray (extruded outer wall + recessed inner dish)
    ctx.fillStyle = '#059669';
    ctx.beginPath();
    ctx.ellipse(cx, trayY + 9, 172, 27, 0, 0, Math.PI * 2);
    ctx.fill();

    const trayGrad = ctx.createLinearGradient(cx, trayY - 26, cx, trayY + 26);
    trayGrad.addColorStop(0, '#6EE7B7');
    trayGrad.addColorStop(1, '#10B981');
    ctx.fillStyle = trayGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(cx, trayY, 172, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Recessed inner dish surface
    const innerDishGrad = ctx.createRadialGradient(cx, trayY + 4, 18, cx, trayY, 150);
    innerDishGrad.addColorStop(0, '#047857');
    innerDishGrad.addColorStop(1, '#34D399');
    ctx.fillStyle = innerDishGrad;
    ctx.beginPath();
    ctx.ellipse(cx, trayY + 2, 152, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Twin 3D Cylindrical Support Pillars with Glossy Pivot Caps
    [-114, 114].forEach((dx) => {
      const postGrad = ctx.createLinearGradient(cx + dx - 8, 0, cx + dx + 8, 0);
      postGrad.addColorStop(0, '#6EE7B7');
      postGrad.addColorStop(0.5, '#10B981');
      postGrad.addColorStop(1, '#047857');
      ctx.strokeStyle = postGrad;
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + dx * 0.9, trayY - 4);
      ctx.lineTo(cx + dx, pivotY);
      ctx.stroke();

      drawGlossySphere(ctx, cx + dx, pivotY, 8.5, {
        light: '#FFFFFF',
        mid: '#E2E8F0',
        dark: '#64748B',
        stroke: '#047857',
        lineWidth: 1.5,
      });
    });

    // 3. Two-Pass 2.5D Tilting Glossy Red Bean Pot
    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(visualTilt);

    const rimY = -potH * 0.34;
    const rimRx = potW * 0.50;
    const rimRy = 16;

    // Pass A: Back pot rim & dark hollow interior cavity
    ctx.fillStyle = '#FFE4E6';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, rimY, rimRx + 4, rimRy + 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const cavGrad = ctx.createRadialGradient(0, rimY + 4, 8, 0, rimY, rimRx);
    cavGrad.addColorStop(0, '#4C0519');
    cavGrad.addColorStop(1, '#9F1239');
    ctx.fillStyle = cavGrad;
    ctx.beginPath();
    ctx.ellipse(0, rimY + 1, rimRx - 5, rimRy - 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pass B: Glossy 3D Beans mounding inside & above the open pot rim
    if (!state.spilled) {
      for (const b of state.beans) {
        const bx = b.x * (potW * 0.40);
        const by = rimY + 2 - b.y * 10.5;
        drawGlossyBean25D(ctx, bx, by, PLAYER_HEX_COLORS[b.colorIdx % 4], 0.25);
      }
    }

    // Pass C: 3D Spherical/Rounded Red Pot Front Body overlapping lower bean edge
    const potGrad = ctx.createRadialGradient(-potW * 0.22, -4, 12, 0, 12, potW * 0.72);
    potGrad.addColorStop(0, '#FDA4AF');
    potGrad.addColorStop(0.35, '#F43F5E');
    potGrad.addColorStop(0.78, '#BE123C');
    potGrad.addColorStop(1, '#881337');

    ctx.beginPath();
    ctx.moveTo(-rimRx, rimY);
    ctx.quadraticCurveTo(0, rimY + rimRy * 1.45, rimRx, rimY);
    ctx.quadraticCurveTo(potW * 0.58, potH * 0.54, 0, potH * 0.58);
    ctx.quadraticCurveTo(-potW * 0.58, potH * 0.54, -rimRx, rimY);
    ctx.closePath();
    ctx.fillStyle = potGrad;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Front thick curved lip highlight
    ctx.strokeStyle = '#FFE4E6';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, rimY, rimRx + 1, rimRy, 0, 0.06 * Math.PI, 0.94 * Math.PI);
    ctx.stroke();

    // Glossy specular highlight ribbon on left belly of pot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.beginPath();
    ctx.ellipse(-potW * 0.26, potH * 0.14, 12, 28, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // Cute raised face on pot front
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-22, 14, 5.2, 0, Math.PI * 2);
    ctx.arc(22, 14, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 20, 12, 0.15, Math.PI - 0.15);
    ctx.stroke();

    // Hover aim ghost bean
    if (interactive && !state.spilled && hoverNormX !== null) {
      const gx = hoverNormX * (potW * 0.44);
      ctx.save();
      ctx.globalAlpha = 0.8;
      drawGlossyBean25D(ctx, gx, -potH * 0.72, '#FACC15', -0.2);
      ctx.restore();

      ctx.strokeStyle = '#EC4899';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, -potH * 0.58);
      ctx.lineTo(gx, -potH * 0.36);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();

    // Animated dropping 3D beans
    for (const db of droppingBeans) {
      const ease = db.progress * db.progress;
      const y = db.startY + (db.targetY - db.startY) * ease;
      drawGlossyBean25D(ctx, db.startX, y, PLAYER_HEX_COLORS[db.colorIdx % 4], 0.18);
    }

    // Spilled 3D beans bouncing into catch tray
    for (const sb of spilledBeans) {
      drawGlossyBean25D(ctx, sb.x, sb.y, PLAYER_HEX_COLORS[sb.colorIdx % 4], 0.3);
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
    supportsAdvanced: false,
    badgeText: '點擊罐口放豆子',
    getTurnHint: () => '點擊 2.5D 豆子罐上方的左／中／右位置放下豆子，別讓罐子翻倒！',
    getRules: () => [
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
          for (let i = droppingBeans.length - 1; i >= 0; i--) {
            droppingBeans[i].progress += dt * 4.5;
            if (droppingBeans[i].progress >= 1) droppingBeans.splice(i, 1);
          }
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
      host?.clearTimers();
      wobbleEnabled = w;
      state = createBeansState();
      droppingBeans = [];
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
