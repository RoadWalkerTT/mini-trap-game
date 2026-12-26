/**
 * Interactive Canvas Controllers for Category 1: 抽積木／物理平衡類
 * - JengaGame (疊疊樂)
 * - NoahsArkGame (諾亞方舟)
 * - AppleTreeGame (搖搖蘋果樹)
 * - RhinoHeroGame (超級犀牛)
 */

import { CanvasStageHost } from './canvas-base.js';
import {
  createJengaState,
  evaluateJengaStability,
  pullJengaBlock,
  chooseJengaAIMove,
  createArkState,
  evaluateArkPhysics,
  placeArkAnimal,
  chooseArkAIMove,
  createAppleTreeState,
  evaluateTreePhysics,
  placeTreePiece,
  chooseTreeAIMove,
  createRhinoState,
  evaluateRhinoTower,
  buildRhinoFloor,
  chooseRhinoAIMove,
} from '../engines/balance-engines.js';

/* ============================================================================
 * 1. JENGA (疊疊樂)
 * ============================================================================ */
export function createJengaController() {
  let host = null;
  let api = null;
  let state = null;
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredBlock = null;
  let blockHitBoxes = [];
  let renderedBlocks = [];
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

  function executePull(level, slot) {
    if (!interactive || state.collapsed) return;
    interactive = false;
    api.onBusy(true);

    const res = pullJengaBlock(state, level, slot);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.collapsed) {
      api.audio.playPuppyFall();
      // Spawn tumbling wooden blocks for EVERY layer at or above collapseLayer (including top 2 protected layers!)
      fallingPieces = [];
      for (const box of renderedBlocks) {
        if (box.level >= res.evaluation.collapseLayer) {
          fallingPieces.push({
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
            vx: res.evaluation.collapseDir * (90 + Math.random() * 170) + (Math.random() - 0.5) * 60,
            vy: -40 - Math.random() * 110,
            rot: 0,
            vRot: (Math.random() - 0.5) * 7,
          });
        }
      }
      api.onLog(`${api.getCurrentPlayer().name} 抽出第 ${level + 1} 層木塊，整座積木塔失去重心倒塌！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共撐過 ${state.pulledCount} 次抽疊` });
      return;
    }

    api.audio.playWoodTap(0.95 + Math.random() * 0.15);
    api.onLog(`${api.getCurrentPlayer().name} 穩穩抽出第 ${level + 1} 層木塊並疊上頂端。`);
    emitTelemetry();
    api.onTurnComplete();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    blockHitBoxes = [];
    renderedBlocks = [];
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

    // Draw intact layers (or collapsed base)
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

      if (layer.axis === 'x') {
        // 3 front-facing short ends (side by side)
        for (let s = 0; s < 3; s++) {
          if (!layer.slots[s]) continue;
          const bx = -towerW / 2 + s * slotW;
          const isHov = hoveredBlock && hoveredBlock.level === layer.level && hoveredBlock.slot === s && interactive;
          const liftY = isHov ? -3 : 0;

          drawWoodBlock(ctx, bx + 2, y + liftY + 1, slotW - 4, layerH - 2, isHov, !isPullable, true);
          const box = {
            level: layer.level,
            slot: s,
            x: cx + bx + 2,
            y: baseY - 6 + y + 1,
            w: slotW - 4,
            h: layerH - 2,
          };
          renderedBlocks.push(box);
          if (isPullable) {
            blockHitBoxes.push(box);
          }
        }
      } else {
        // Sideways layer: show 3 clickable horizontal slices (front / mid / back depth cue)
        const visibleSlots = [0, 1, 2].filter((s) => layer.slots[s]);
        const segW = towerW / 3;
        visibleSlots.forEach((s) => {
          const bx = -towerW / 2 + s * segW;
          const isHov = hoveredBlock && hoveredBlock.level === layer.level && hoveredBlock.slot === s && interactive;
          const liftY = isHov ? -3 : 0;
          drawWoodBlock(ctx, bx + 2, y + liftY + 1, segW - 4, layerH - 2, isHov, !isPullable, false);
          const box = {
            level: layer.level,
            slot: s,
            x: cx + bx + 2,
            y: baseY - 6 + y + 1,
            w: segW - 4,
            h: layerH - 2,
          };
          renderedBlocks.push(box);
          if (isPullable) {
            blockHitBoxes.push(box);
          }
        });
      }
    }

    ctx.restore();

    // Falling collapse pieces
    for (const fp of fallingPieces) {
      ctx.save();
      ctx.translate(fp.x + fp.w / 2, fp.y + fp.h / 2);
      ctx.rotate(fp.rot);
      drawWoodBlock(ctx, -fp.w / 2, -fp.h / 2, fp.w, fp.h, false, false, true);
      ctx.restore();
    }
  }

  function drawWoodBlock(ctx, x, y, w, h, hovered, locked, isEndGrain) {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (hovered) {
      grad.addColorStop(0, '#FFD4E6');
      grad.addColorStop(1, '#F48FB8');
    } else if (isEndGrain) {
      grad.addColorStop(0, '#F6D7AE');
      grad.addColorStop(1, '#DDA86D');
    } else {
      grad.addColorStop(0, '#EBC592');
      grad.addColorStop(1, '#CA945A');
    }
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = hovered ? 2.2 : 1.3;
    ctx.strokeStyle = hovered ? '#EC4899' : locked ? '#B7834D' : '#A9743E';
    ctx.stroke();

    // Subtle wood grain line
    ctx.beginPath();
    ctx.moveTo(x + 5, y + h * 0.45);
    ctx.lineTo(x + w - 5, y + h * 0.45);
    ctx.strokeStyle = 'rgba(120, 72, 24, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function hitTest(pos) {
    for (let i = blockHitBoxes.length - 1; i >= 0; i--) {
      const b = blockHitBoxes[i];
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  return {
    id: 'jenga',
    name: '疊疊樂',
    englishName: 'Jenga',
    category: 'balance',
    categoryLabel: '抽積木／物理平衡',
    badgeText: '抽 1 根木塊疊頂',
    turnHintHuman: '點擊下方任意 1 根木塊抽出並疊上頂端（最頂層不可抽）',
    rules: [
      '輪流從積木塔下方抽出 1 根木塊，自動疊放至最頂層（最頂層未完成或最高完整層不可抽）。',
      '引擎會即時計算每一層上方所有木塊的累積重心，只要重心偏出該層剩餘木塊支撐範圍，積木塔立刻倒塌。',
      '讓積木塔倒塌的玩家落敗，其餘玩家獲勝！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredBlock = interactive ? hitTest(pos) : null;
          canvas.style.cursor = hoveredBlock ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredBlock = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredBlock = null;
          if (!interactive) return;
          const hit = hitTest(pos);
          if (hit) executePull(hit.level, hit.slot);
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
      if (host) host.unmount();
      host = null;
    },
    startRound({ wobbleEnabled: w }) {
      wobbleEnabled = w;
      state = createJengaState(11);
      fallingPieces = [];
      hoveredBlock = null;
      visualSway = 0;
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
      const move = chooseJengaAIMove(state, player.aiLevel);
      if (move) {
        interactive = true;
        executePull(move.level, move.slot);
      }
    },
  };
}

/* ============================================================================
 * 2. NOAH'S ARK (諾亞方舟)
 * ============================================================================ */
export function createNoahsArkController() {
  let host = null;
  let api = null;
  let state = null;
  let wobbleEnabled = true;
  let interactive = true;
  let hoverNormX = null;
  let visualTilt = 0;
  let spilledParticles = [];

  function emitTelemetry() {
    const phys = evaluateArkPhysics(state.placed, state.maxSafeRad);
    api.onTelemetry({
      stability: phys.stability,
      status: phys.status,
      label: '方舟平衡穩定度',
      counters: [
        { label: '船上動物', value: `${state.placed.length} 隻`, swatch: 'pink' },
        { label: '剩餘牌堆', value: `${state.deck.length + (state.currentCard ? 1 : 0)} 張`, swatch: 'white' },
      ],
    });
  }

  function executePlace(normX) {
    if (!interactive || state.spilled || !state.currentCard) return;
    interactive = false;
    api.onBusy(true);

    const cardName = state.currentCard.name;
    const cardWeight = state.currentCard.weight;
    const res = placeArkAnimal(state, normX);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.spilled) {
      api.audio.playPuppyFall();
      const cx = host.width / 2;
      const pivotY = host.height * 0.77 - 8;
      const deckHalfW = Math.min(205, host.width * 0.35);
      const cos = Math.cos(visualTilt);
      const sin = Math.sin(visualTilt);
      spilledParticles = state.placed.map((p) => {
        const lx = p.x * deckHalfW;
        const ly = -40 - p.size * 0.75 - p.stackY * 34;
        return {
          ...p,
          px: cx + lx * cos - ly * sin,
          py: pivotY + lx * sin + ly * cos,
          vx: res.physics.spillSide * (110 + Math.random() * 140),
          vy: -70 - Math.random() * 90,
          rot: visualTilt,
          vRot: res.physics.spillSide * (3 + Math.random() * 4),
        };
      });
      api.onLog(`${api.getCurrentPlayer().name} 放上「${cardName}（${cardWeight}kg）」，方舟傾斜翻覆，動物全掉進海裡！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共放上 ${state.placed.length} 隻動物` });
      return;
    }

    api.audio.playWoodTap(1.1);
    const posLabel = normX < -0.25 ? '左舷' : normX > 0.25 ? '右舷' : '船中';
    api.onLog(`${api.getCurrentPlayer().name} 將「${cardName}（${cardWeight}kg）」穩穩放上${posLabel}。`);
    emitTelemetry();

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

  function drawAnimalBadge(ctx, animal, x, y, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    const r = animal.size;
    // Cute rounded wooden animal token
    ctx.fillStyle = animal.color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.9, r * 2, r * 1.65, 10);
    ctx.fill();
    ctx.stroke();

    // Cute ears
    ctx.beginPath();
    ctx.arc(-r * 0.6, -r * 0.85, r * 0.3, 0, Math.PI * 2);
    ctx.arc(r * 0.6, -r * 0.85, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes & name
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-r * 0.32, -r * 0.2, 2.5, 0, Math.PI * 2);
    ctx.arc(r * 0.32, -r * 0.2, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '800 10.5px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(animal.name, 0, r * 0.32);

    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    if (!state) return;

    const cx = w / 2;
    const waterY = h * 0.77;
    const deckHalfW = Math.min(205, w * 0.35);

    const waveBob = wobbleEnabled && !state.spilled ? Math.sin(now * 0.0038) * 0.025 : 0;
    const targetTilt = state.spilled ? state.spillSide * 0.85 : state.tiltRad + waveBob;
    visualTilt += (targetTilt - visualTilt) * 0.12;

    // Next Animal Card preview in top-center
    if (state.currentCard && !state.spilled) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = '#FBCFE2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 125, 16, 250, 56, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#633B50';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('本回合放置動物：', cx - 108, 36);
      ctx.fillStyle = '#EC4899';
      ctx.font = '800 16px ui-rounded, sans-serif';
      ctx.fillText(`${state.currentCard.name}  (${state.currentCard.weight} kg)`, cx - 108, 57);

      ctx.fillStyle = state.currentCard.color;
      ctx.beginPath();
      ctx.arc(cx + 96, 44, 16, 0, Math.PI * 2);
      ctx.fill();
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

    // Rocking Ark around pivot (cx, waterY - 8)
    ctx.save();
    ctx.translate(cx, waterY - 8);
    ctx.rotate(visualTilt);

    // Ark hull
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

    // Deck top rail
    ctx.fillStyle = '#F6C999';
    ctx.beginPath();
    ctx.roundRect(-deckHalfW - 10, -40, (deckHalfW + 10) * 2, 12, 6);
    ctx.fill();

    // Center fulcrum marker
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 6, 6, 0, Math.PI * 2);
    ctx.fill();

    // Placed animals on deck (when not spilled)
    if (!state.spilled) {
      for (const a of state.placed) {
        drawAnimalBadge(ctx, a, a.x * deckHalfW, -40 - a.size * 0.75 - a.stackY * 34);
      }

      // Hover placement ghost preview
      if (interactive && hoverNormX !== null && state.currentCard) {
        const px = hoverNormX * deckHalfW;
        drawAnimalBadge(ctx, state.currentCard, px, -84, 0.65);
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
      drawAnimalBadge(ctx, sp, 0, 0);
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
    badgeText: '點擊船板放動物',
    turnHintHuman: '觀察上方本回合動物重量，點擊船板左／中／右位置平衡放置',
    rules: [
      '每回合自動抽 1 張動物牌（大象最重 4.2 kg、小兔最輕 1.0 kg），點擊方舟甲板決定放置位置。',
      '方舟依真實力矩與浮力剛度即時搖晃，動物越重、放得越外側或疊越高，傾斜力矩越大。',
      '讓方舟過度傾斜翻覆、動物落海的玩家落敗；若 16 隻全部平安登船則共同勝出！',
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
          for (const sp of spilledParticles) {
            sp.vy += 640 * dt;
            sp.px += sp.vx * dt;
            sp.py += sp.vy * dt;
            sp.rot += sp.vRot * dt;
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
      wobbleEnabled = w;
      state = createArkState();
      spilledParticles = [];
      hoverNormX = null;
      visualTilt = 0;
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
      const x = chooseArkAIMove(state, player.aiLevel);
      interactive = true;
      executePlace(x);
    },
  };
}

/* ============================================================================
 * 3. ARBOS APFEL (搖搖蘋果樹)
 * ============================================================================ */
export function createAppleTreeController() {
  let host = null;
  let api = null;
  let state = null;
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredSocketId = null;
  let socketHitPts = [];
  let pieceBtns = [];
  let visualTilt = 0;
  let fallenItems = [];

  function emitTelemetry() {
    const phys = evaluateTreePhysics(state.sockets, state.maxSafeRad);
    api.onTelemetry({
      stability: phys.stability,
      status: phys.status,
      label: '搖搖樹幹平衡度',
      counters: [
        { label: '已掛配件', value: `${state.placedCount} / 14`, swatch: 'pink' },
        { label: '目前選擇', value: state.selectedPiece === 'apple' ? '蘋果(重)' : '樹葉(輕)', swatch: 'white' },
      ],
    });
  }

  function executePlace(socketId, pieceType = state.selectedPiece) {
    if (!interactive || state.collapsed) return;
    interactive = false;
    api.onBusy(true);

    const res = placeTreePiece(state, socketId, pieceType);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    if (res.collapsed) {
      api.audio.playPuppyFall();
      const ptById = new Map(socketHitPts.map((pt) => [pt.id, pt]));
      fallenItems = state.sockets
        .filter((s) => s.item !== null)
        .map((s) => {
          const pt = ptById.get(s.id) || { x: host.width / 2, y: host.height * 0.5 };
          return {
            type: s.item.type,
            x: pt.x,
            y: pt.y,
            vx: res.physics.fallSide * (80 + Math.random() * 140),
            vy: -50 - Math.random() * 90,
          };
        });
      api.onLog(`${api.getCurrentPlayer().name} 掛上${res.piece.label}，樹幹失衡傾倒，蘋果樹葉撒滿一地！`);
      emitTelemetry();
      api.onRoundEnd({ loser: api.getCurrentPlayer(), summary: `共成功掛上 ${state.placedCount} 個配件` });
      return;
    }

    api.audio.playWoodTap(pieceType === 'apple' ? 0.92 : 1.25);
    api.onLog(`${api.getCurrentPlayer().name} 掛上 1 個${res.piece.label}。`);
    emitTelemetry();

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

    // Top toggle selector on Canvas: Apple (重 2.3) vs Leaf (輕 1.0)
    const btnY = 16;
    const defs = [
      { type: 'apple', label: '紅蘋果 (重)', x: cx - 126, w: 118, bg: '#FB7185' },
      { type: 'leaf', label: '綠樹葉 (輕)', x: cx + 8, w: 118, bg: '#34D399' },
    ];
    for (const d of defs) {
      const active = state.selectedPiece === d.type;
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
      pieceBtns.push({ ...d, y: btnY, h: 34 });
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(180, 62, 114, 0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, pivotY + 16, 115, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rocking tree around rounded bottom base
    ctx.save();
    ctx.translate(cx, pivotY);
    ctx.rotate(visualTilt);

    // Rounded wooden rocking base
    ctx.fillStyle = '#C98952';
    ctx.strokeStyle = '#9C6231';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -10, 34, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tree trunk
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

    // Canopy backdrop silhouette
    ctx.fillStyle = 'rgba(167, 243, 208, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, -scaleY * 0.78, scaleX * 1.08, scaleY * 0.50, 0, 0, Math.PI * 2);
    ctx.fill();

    // Branches & Sockets
    for (const s of state.sockets) {
      const sx = s.x * scaleX;
      const sy = -s.y * scaleY;

      // Branch limb from trunk to socket
      ctx.strokeStyle = '#B8733B';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, sy + 20);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      // Compute approximate world coords for pointer hit-testing
      const cos = Math.cos(visualTilt);
      const sin = Math.sin(visualTilt);
      const worldX = cx + sx * cos - sy * sin;
      const worldY = pivotY + sx * sin + sy * cos;
      socketHitPts.push({ id: s.id, x: worldX, y: worldY, item: s.item });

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

        if (isHov) {
          drawTreePiece(ctx, sx, sy, state.selectedPiece, 0.6);
        }
      }
    }

    ctx.restore();

    // Fallen apples/leaves on collapse
    for (const fi of fallenItems) {
      drawTreePiece(ctx, fi.x, fi.y, fi.type, 1);
    }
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
      // Shine & stem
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
    badgeText: '選蘋果／樹葉掛枝',
    turnHintHuman: '先選上方紅蘋果（重）或綠樹葉（輕），再點擊空樹枝節點掛上',
    rules: [
      '樹幹底部為圓弧搖晃底座，越高層的樹枝力臂越長，掛上重配件會產生更強的倒單擺失衡效應。',
      '每回合可自由選擇掛「紅蘋果（較重）」或「綠樹葉（較輕）」到任意空枝節點。',
      '讓整棵樹傾倒、蘋果與樹葉震落的玩家落敗！',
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
        onUpdate: (dt) => {
          for (const fi of fallenItems) {
            fi.vy += 650 * dt;
            fi.x += fi.vx * dt;
            fi.y += fi.vy * dt;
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
      wobbleEnabled = w;
      state = createAppleTreeState();
      fallenItems = [];
      hoveredSocketId = null;
      visualTilt = 0;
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
      const move = chooseTreeAIMove(state, player.aiLevel);
      if (move) {
        state.selectedPiece = move.pieceType;
        interactive = true;
        executePlace(move.socketId, move.pieceType);
      }
    },
  };
}

/* ============================================================================
 * 4. RHINO HERO (超級犀牛)
 * ============================================================================ */
export function createRhinoHeroController() {
  let host = null;
  let api = null;
  let state = null;
  let wobbleEnabled = true;
  let interactive = true;
  let hoveredSlot = null;
  let slotBtns = [];
  let collapseAnim = 0;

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
    const climbNote = res.card.moveRhino ? '，超級犀牛爬上頂樓！' : '。';
    api.onLog(`${api.getCurrentPlayer().name} ${posText}蓋好第 ${state.floors.length} 樓（${res.card.label}）${climbNote}`);
    emitTelemetry();
    api.onTurnComplete();
  }

  function drawRhinoMascot(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    // Cute red hero cape
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.lineTo(-22, -2);
    ctx.lineTo(-4, -4);
    ctx.closePath();
    ctx.fill();
    // Chubby rhino body
    ctx.fillStyle = '#94A3B8';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -12, 13, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Horn
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.moveTo(10, -14);
    ctx.lineTo(19, -20);
    ctx.lineTo(12, -8);
    ctx.closePath();
    ctx.fill();
    // Hero mask eye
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

    // Card instruction header
    if (!state.collapsed && state.nextCard) {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = '#FBCFE2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - 148, 12, 296, 46, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3A1D2D';
      ctx.font = '800 14px ui-rounded, sans-serif';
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

    // Clipped skyscraper viewport so tall towers (>7F) never overlap header card or bottom buttons
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 62, w, Math.max(120, h - 114));
    ctx.clip();

    // Ground base card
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
      const fy = -i * floorH;

      // Vertical wall cards supporting this floor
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

      // Roof card
      ctx.fillStyle = f.hasRhino ? '#F472B6' : '#38BDF8';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(fx - roofW / 2, fy - 7, roofW, 11, 5);
      ctx.fill();
      ctx.stroke();

      // Floor badge
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 9px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}F`, fx, fy + 1);

      if (i === state.rhinoFloor) {
        drawRhinoMascot(ctx, fx, fy - 7);
      }
    }

    ctx.restore();
    ctx.restore();

    // Interactive placement buttons (偏左 / 置中 / 偏右) anchored cleanly at bottom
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
    badgeText: '選擇位置蓋高樓',
    turnHintHuman: '依目前屋頂牌選擇偏左、置中或偏右蓋上新樓層，平衡手抖與犀牛重量',
    rules: [
      '每回合抽取一張屋頂牌（雙牆標準層、單柱窄樓，或附帶超級犀牛攀爬指令），選擇「偏左／置中／偏右」往上疊蓋。',
      '樓層越高晃動與手抖幅度越大；當超級犀牛爬到偏心高樓時，傾覆力矩會急劇放大。',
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
      wobbleEnabled = w;
      state = createRhinoState();
      collapseAnim = 0;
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
