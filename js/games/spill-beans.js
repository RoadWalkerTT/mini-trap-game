/**
 * Don't Spill the Beans (別弄灑豆子) — Rocking Bean Pot with Falling Bean Arcs & Cascade Spill
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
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
  let droppingBeans = []; // parabolic drop animation into pot!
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
        startY: pivotY - 120 - idx * 18,
        targetY: pivotY - 46 - b.y * 9,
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
    ctx.fillStyle = '#34D399';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, trayY, 170, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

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

    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(visualTilt);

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

    ctx.fillStyle = '#FFE4E6';
    ctx.beginPath();
    ctx.roundRect(-potW * 0.52, -potH * 0.42, potW * 1.04, 15, 7);
    ctx.fill();
    ctx.stroke();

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

    // Animated beans falling into pot
    for (const db of droppingBeans) {
      const ease = db.progress * db.progress;
      const y = db.startY + (db.targetY - db.startY) * ease;
      ctx.fillStyle = PLAYER_HEX_COLORS[db.colorIdx % 4];
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(db.startX, y, 12, 8.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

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
    supportsAdvanced: false,
    badgeText: '點擊罐口放豆子',
    getTurnHint: () => '點擊豆子罐上方的左／中／右位置放下豆子，別讓罐子翻倒！',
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
