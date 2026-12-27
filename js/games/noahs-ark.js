/**
 * Noah's Ark (諾亞方舟) — Rocking Boat with Detailed Animal Characters, Splash Particles & Hand-Recovery Mode
 */

import { CanvasStageHost } from './canvas-base.js';
import {
  createArkState,
  getActiveArkCard,
  evaluateArkPhysics,
  placeArkAnimal,
  chooseArkAIMove,
} from '../engines/noahs-ark-engine.js';

export function createNoahsArkController() {
  let host = null;
  let api = null;
  let state = null;
  let ruleMode = 'classic';
  let activePlayerIdx = 0;
  let wobbleEnabled = true;
  let interactive = true;
  let hoverNormX = null;
  let visualTilt = 0;
  let spilledParticles = [];
  let splashDroplets = [];

  function emitTelemetry() {
    const phys = evaluateArkPhysics(state.placed, state.maxSafeRad);
    const counters = [
      { label: '船上動物', value: `${state.placed.length} 隻`, swatch: 'pink' },
    ];
    if (ruleMode === 'advanced') {
      const handLen = state.hands[activePlayerIdx]?.length ?? 0;
      counters.push({ label: '目前手牌', value: `${handLen} 張`, swatch: 'white' });
    } else {
      counters.push({ label: '剩餘牌堆', value: `${state.deck.length + (state.currentCard ? 1 : 0)} 張`, swatch: 'white' });
    }

    api.onTelemetry({
      stability: phys.stability,
      status: phys.status,
      label: '方舟平衡穩定度',
      counters,
    });
  }

  function spawnSplash(x, y) {
    for (let i = 0; i < 6; i++) {
      splashDroplets.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 140,
        vy: -90 - Math.random() * 120,
        r: 3 + Math.random() * 3.5,
        life: 1,
      });
    }
  }

  function executePlace(normX) {
    const card = getActiveArkCard(state, activePlayerIdx);
    if (!interactive || (state.spilled && ruleMode === 'classic') || !card) return;
    interactive = false;
    api.onBusy(true);

    const cx = host.width / 2;
    const pivotY = host.height * 0.77 - 8;
    const deckHalfW = Math.min(205, host.width * 0.35);
    const cos = Math.cos(visualTilt);
    const sin = Math.sin(visualTilt);

    const res = placeArkAnimal(state, normX, activePlayerIdx);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.spilled) {
      api.audio.playPuppyFall();
      const side = res.spillSide || res.physics.spillSide || 1;
      for (const p of res.fallenItems) {
        const lx = p.x * deckHalfW;
        const ly = -40 - p.size * 0.75 - p.stackY * 34;
        spilledParticles.push({
          ...p,
          px: cx + lx * cos - ly * sin,
          py: pivotY + lx * sin + ly * cos,
          vx: side * (100 + Math.random() * 130),
          vy: -70 - Math.random() * 90,
          rot: visualTilt,
          vRot: side * (3 + Math.random() * 4),
          splashed: false,
        });
      }

      if (ruleMode === 'advanced') {
        api.onLog(`${api.getCurrentPlayer().name} 放上「${card.name}」造成傾斜！收回 ${res.recoveredCount} 隻落海動物！`);
        api.onToast(`翻船收回 ${res.recoveredCount} 張手牌！`);
        emitTelemetry();
        host.schedule(() => api.onTurnComplete(), 550);
        return;
      }

      api.onLog(`${api.getCurrentPlayer().name} 放上「${card.name}（${card.weight}kg）」，方舟翻覆，動物全掉進海裡！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共放上 ${state.placed.length} 隻動物` });
      return;
    }

    api.audio.playWoodTap(1.1);
    const posLabel = normX < -0.25 ? '左舷' : normX > 0.25 ? '右舷' : '船中';
    api.onLog(`${api.getCurrentPlayer().name} 將「${card.name}（${card.weight}kg）」穩穩放上${posLabel}。`);
    emitTelemetry();

    if (res.handEmpty) {
      api.onRoundEnd({
        winner: api.getCurrentPlayer(),
        customTitle: `${api.getCurrentPlayer().name} 清空手牌奪冠！`,
        customSub: '所有動物安全登上方舟！',
        summary: `共經歷 ${state.totalSpills} 次落海收回`,
      });
      return;
    }

    if (res.deckEmpty) {
      api.onRoundEnd({
        winner: api.getCurrentPlayer(),
        customTitle: '全部 16 隻動物平安登船！',
        customSub: `最後關鍵平衡手：${api.getCurrentPlayer().name}`,
        summary: '全員成功守護諾亞方舟！',
      });
      return;
    }

    api.onTurnComplete();
  }

  function drawAnimalSprite(ctx, animal, x, y, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    const r = animal.size;
    // Distinctive silhouette features per species!
    ctx.fillStyle = animal.color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;

    if (animal.id === 'lion') {
      // Fluffy mane ring
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.arc(0, -2, r * 1.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (animal.id === 'bunny') {
      // Tall bunny ears
      ctx.beginPath();
      ctx.ellipse(-r * 0.42, -r * 1.15, r * 0.24, r * 0.56, -0.15, 0, Math.PI * 2);
      ctx.ellipse(r * 0.42, -r * 1.15, r * 0.24, r * 0.56, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (animal.id === 'elephant') {
      // Big floppy elephant ears
      ctx.beginPath();
      ctx.ellipse(-r * 0.95, -r * 0.15, r * 0.42, r * 0.56, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.95, -r * 0.15, r * 0.42, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-r * 0.58, -r * 0.78, r * 0.28, 0, Math.PI * 2);
      ctx.arc(r * 0.58, -r * 0.78, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Main body token
    ctx.fillStyle = animal.id === 'panda' ? '#FFFFFF' : animal.color;
    ctx.beginPath();
    ctx.roundRect(-r * 0.95, -r * 0.85, r * 1.9, r * 1.55, 10);
    ctx.fill();
    ctx.stroke();

    // Species markings
    if (animal.id === 'panda') {
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.22, r * 0.24, r * 0.18, -0.2, 0, Math.PI * 2);
      ctx.ellipse(r * 0.34, -r * 0.22, r * 0.24, r * 0.18, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (animal.id === 'giraffe') {
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.arc(-r * 0.45, r * 0.12, 3, 0, Math.PI * 2);
      ctx.arc(r * 0.48, -r * 0.4, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (animal.id === 'zebra') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.5);
      ctx.lineTo(-r * 0.2, -r * 0.5);
      ctx.moveTo(r * 0.2, -r * 0.5);
      ctx.lineTo(r * 0.7, -r * 0.5);
      ctx.stroke();
    }

    // Eyes
    ctx.fillStyle = animal.id === 'panda' ? '#FFFFFF' : '#1E293B';
    ctx.beginPath();
    ctx.arc(-r * 0.32, -r * 0.22, 2.4, 0, Math.PI * 2);
    ctx.arc(r * 0.32, -r * 0.22, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.fillStyle = animal.id === 'panda' ? '#1E293B' : '#FFFFFF';
    ctx.font = '800 10px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(animal.name, 0, r * 0.34);

    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    if (!state) return;

    const cx = w / 2;
    const waterY = h * 0.77;
    const deckHalfW = Math.min(205, w * 0.35);
    const activeCard = getActiveArkCard(state, activePlayerIdx);

    const waveBob = wobbleEnabled && !state.spilled ? Math.sin(now * 0.0038) * 0.025 : 0;
    const targetTilt = state.spilled ? state.spillSide * 0.85 : state.tiltRad + waveBob;
    visualTilt += (targetTilt - visualTilt) * 0.12;

    if (activeCard && !state.spilled) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = '#FBCFE2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 132, 14, 264, 58, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#633B50';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'left';
      const subText = ruleMode === 'advanced' ? `手牌出牌（剩 ${state.hands[activePlayerIdx]?.length || 0} 張）：` : '本回合放置動物：';
      ctx.fillText(subText, cx - 114, 34);
      ctx.fillStyle = '#EC4899';
      ctx.font = '800 16px ui-rounded, sans-serif';
      ctx.fillText(`${activeCard.name}  (${activeCard.weight} kg)`, cx - 114, 56);

      drawAnimalSprite(ctx, { ...activeCard, size: 15 }, cx + 98, 45);
      ctx.restore();
    }

    // Ocean waves behind boat
    ctx.fillStyle = '#BAE6FD';
    ctx.beginPath();
    ctx.moveTo(0, waterY);
    for (let x = 0; x <= w; x += 28) {
      ctx.lineTo(x, waterY + Math.sin(x * 0.025 + now * 0.003) * 6);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Rocking Ark
    ctx.save();
    ctx.translate(cx, waterY - 8);
    ctx.rotate(visualTilt);

    const hullGrad = ctx.createLinearGradient(0, -34, 0, 44);
    hullGrad.addColorStop(0, '#D98A4E');
    hullGrad.addColorStop(1, '#9A5122');
    ctx.beginPath();
    ctx.moveTo(-deckHalfW - 18, -32);
    ctx.lineTo(deckHalfW + 18, -32);
    ctx.quadraticCurveTo(deckHalfW - 12, 42, 0, 46);
    ctx.quadraticCurveTo(-deckHalfW + 12, 42, -deckHalfW - 18, -32);
    ctx.closePath();
    ctx.fillStyle = hullGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#F6C999';
    ctx.beginPath();
    ctx.roundRect(-deckHalfW - 10, -40, (deckHalfW + 10) * 2, 12, 6);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 6, 6, 0, Math.PI * 2);
    ctx.fill();

    if (!state.spilled) {
      for (const a of state.placed) {
        drawAnimalSprite(ctx, a, a.x * deckHalfW, -40 - a.size * 0.75 - a.stackY * 34);
      }

      if (interactive && hoverNormX !== null && activeCard) {
        const px = hoverNormX * deckHalfW;
        drawAnimalSprite(ctx, activeCard, px, -84, 0.65);
        ctx.strokeStyle = '#EC4899';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, -62);
        ctx.lineTo(px, -40);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore();

    // Spilled falling animals
    for (const sp of spilledParticles) {
      ctx.save();
      ctx.translate(sp.px, sp.py);
      ctx.rotate(sp.rot);
      drawAnimalSprite(ctx, sp, 0, 0);
      ctx.restore();
    }

    // Water splash droplets
    for (const d of splashDroplets) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, d.life);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Foreground translucent wave
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, waterY + 14);
    for (let x = 0; x <= w; x += 24) {
      ctx.lineTo(x, waterY + 14 + Math.cos(x * 0.03 - now * 0.0035) * 5);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }

  function pointerToNormX(pos) {
    const cx = host.width / 2;
    const deckHalfW = Math.min(205, host.width * 0.35);
    return Math.max(-0.9, Math.min(0.9, (pos.x - cx) / deckHalfW));
  }

  return {
    id: 'noahs-ark',
    name: '諾亞方舟',
    englishName: "Noah's Ark",
    category: 'balance',
    categoryLabel: '抽積木／物理平衡',
    supportsAdvanced: true,
    advancedLabel: '進階：原版手牌收回制',
    badgeText: '點擊船板放動物',
    getTurnHint: () =>
      ruleMode === 'advanced'
        ? '【進階手牌制】點擊甲板出牌；若動物落海將收回手牌，最先清空手牌者勝！'
        : '觀察上方本回合動物重量，點擊船板左／中／右位置平衡放置',
    getRules: () => [
      '方舟依真實力矩與浮力剛度搖晃，動物越重、越外側或疊越高，傾斜力矩越大。',
      ruleMode === 'advanced'
        ? '【進階規則】每位玩家開局分得 4 張動物手牌，放翻船時落海動物會收回你的手牌，率先出完手牌者獲勝！'
        : '【標準規則】輪流抽動物牌放上甲板，讓方舟翻覆落海的玩家落敗；可切換「進階規則」玩原版收回制。',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          const inPlayArea = pos.y >= 78;
          hoverNormX = interactive && inPlayArea ? pointerToNormX(pos) : null;
          canvas.style.cursor = interactive && inPlayArea ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoverNormX = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoverNormX = null;
          if (!interactive || pos.y < 78) return;
          executePlace(pointerToNormX(pos));
        },
        onUpdate: (dt) => {
          const waterY = host.height * 0.77;
          for (let i = spilledParticles.length - 1; i >= 0; i--) {
            const sp = spilledParticles[i];
            sp.vy += 640 * dt;
            sp.px += sp.vx * dt;
            sp.py += sp.vy * dt;
            sp.rot += sp.vRot * dt;
            if (!sp.splashed && sp.py >= waterY) {
              sp.splashed = true;
              spawnSplash(sp.px, waterY);
            }
            if (sp.py > host.height + 60) spilledParticles.splice(i, 1);
          }
          for (let i = splashDroplets.length - 1; i >= 0; i--) {
            const d = splashDroplets[i];
            d.vy += 460 * dt;
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.life -= dt * 2.1;
            if (d.life <= 0) splashDroplets.splice(i, 1);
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
      state = createArkState(Math.random, { ruleMode, playerCount: players.length });
      spilledParticles = [];
      splashDroplets = [];
      hoverNormX = null;
      visualTilt = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player, playerIdx }) {
      activePlayerIdx = playerIdx;
      interactive = (!state.spilled || ruleMode === 'advanced') && player.type === 'human';
      emitTelemetry();
    },
    setWobble(flag) {
      wobbleEnabled = flag;
    },
    triggerAIMove(player) {
      const x = chooseArkAIMove(state, player.aiLevel, Math.random, activePlayerIdx);
      interactive = true;
      executePlace(x);
    },
  };
}
