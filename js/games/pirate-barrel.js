/**
 * Pop-up Pirate (海盜桶) — True 2.5D Cylindrical Stave Barrel, Recessed Cavity & 3D Toy Swords
 * Features:
 * - Two-pass hollow barrel rim (back rim -> pirate tucked inside cavity -> front barrel wall & rim lip)
 * - Curved 3D oak stave planks, beveled metallic iron hoops with 3D dome rivets
 * - Perspective-foreshortened 3D keyhole slots around the cylindrical curve
 * - 3D sculpted plastic swords with crossguard, pommel, thrust animation & cast barrel shadows
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawGlossySphere } from './iso25d.js';
import {
  PIRATE_SLOT_COUNT,
  createPirateState,
  stabPirateSlot,
  choosePirateAIMove,
} from '../engines/pirate-engine.js';

export function createPirateController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let hoveredSlotId = null;
  let slotHitBoxes = [];
  let swordAnims = new Map();
  let shockwaves = [];
  let confetti = [];
  let pirateLaunchY = 0;
  let pirateLaunchVy = 0;
  let pirateSpin = 0;
  let shake = 0;

  function emitTelemetry(lastRes = null) {
    const rem = PIRATE_SLOT_COUNT - state.swordsPlaced;
    const riskPct = state.popped ? 100 : Math.round((1 / Math.max(1, rem)) * 100);
    const stability = lastRes ? lastRes.stability : Math.max(5, 100 - riskPct);
    const status = lastRes ? lastRes.status : state.popped ? 'collapsed' : riskPct >= 25 ? 'danger' : riskPct >= 12 ? 'warning' : 'safe';

    api.onTelemetry({
      stability,
      status,
      label: '機關安全機率',
      counters: [
        { label: '已插寶劍', value: `${state.swordsPlaced} 把`, swatch: 'pink' },
        { label: '剩餘孔洞', value: `${rem} 個`, swatch: 'white' },
      ],
    });
  }

  function executeStab(slotId) {
    if (!interactive || state.popped) return;
    interactive = false;
    api.onBusy(true);

    const player = api.getCurrentPlayer();
    const res = stabPirateSlot(state, slotId, player.colorIdx ?? 0);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    swordAnims.set(slotId, 0);
    const hitSlotObj = slotHitBoxes.find((s) => s.id === slotId);
    if (hitSlotObj) {
      shockwaves.push({ x: hitSlotObj.x, y: hitSlotObj.y, r: 6, life: 1 });
    }

    if (res.triggered) {
      api.audio.playSpringBoing();
      pirateLaunchVy = -620;
      shake = 12;
      const cx = host.width / 2;
      const topY = host.height * 0.34;
      for (let i = 0; i < 22; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 95 + Math.random() * 215;
        confetti.push({
          x: cx,
          y: topY,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 145,
          color: PLAYER_HEX_COLORS[i % 4],
          size: 4 + Math.random() * 4,
          life: 1,
        });
      }
      api.onLog(`${player.name} 插入第 ${slotId + 1} 號孔，觸發彈簧機關！海盜飛天啦！`);
      emitTelemetry(res);
      api.onRoundEnd({ loser: player, summary: `第 ${state.swordsPlaced} 把劍觸發機關` });
      return;
    }

    api.audio.playPlasticClick(0.95 + state.swordsPlaced * 0.03);
    shake = 2.8;
    api.onLog(`${player.name} 穩穩插入第 ${slotId + 1} 號孔，安全過關！`);
    emitTelemetry(res);
    host.schedule(() => api.onTurnComplete(), 220);
  }

  function drawPirateFigurine25D(ctx, x, y, spin, popped) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);

    // 3D Torso shoulders tucked inside barrel
    const coatGrad = ctx.createLinearGradient(-34, 14, 34, 46);
    coatGrad.addColorStop(0, '#F43F5E');
    coatGrad.addColorStop(1, '#9F1239');
    ctx.fillStyle = coatGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-30, 12, 60, 38, 16);
    ctx.fill();
    ctx.stroke();

    // 3D Shaded Pirate Head
    drawGlossySphere(ctx, 0, -10, 33, {
      light: '#FFF3DF',
      mid: '#FBD3A4',
      dark: '#D4945A',
      stroke: '#B4692E',
      lineWidth: 1.8,
    });

    // 3D Sculpted Tricorn Pirate Hat with curved brim & gold trim
    const hatGrad = ctx.createLinearGradient(-48, -56, 48, -24);
    hatGrad.addColorStop(0, '#475569');
    hatGrad.addColorStop(0.5, '#1E293B');
    hatGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = hatGrad;
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, -34, 49, 22, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(0, -24, -49, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red bandana band
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(-41, -37, 82, 11, 5);
    ctx.fill();

    // Skull emblem dot on hat
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -45, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Eye patch & strap
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(-12, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-29, -23);
    ctx.lineTo(15, -28);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Right eye with glint
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(13, -14, popped ? 5.6 : 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(11.5, -15.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted 3D beard
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 6, 26, 0.14, Math.PI - 0.14);
    ctx.fill();

    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    if (popped) ctx.ellipse(0, 4, 8, 10, 0, 0, Math.PI * 2);
    else ctx.arc(0, 0, 8, 0, Math.PI);
    ctx.fill();

    ctx.restore();
  }

  function draw3DSword(ctx, sx, sy, t, color, animP) {
    const dir = t < 0 ? -1 : 1;
    const angle = dir * (0.20 + Math.abs(t) * 0.30);
    const thrustOffset = (1 - animP) * 38 * dir;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);
    ctx.translate(thrustOffset, 0);

    // Cast shadow on curved barrel wall
    ctx.fillStyle = 'rgba(30, 14, 6, 0.25)';
    ctx.beginPath();
    ctx.roundRect(dir > 0 ? 4 : -44, 2, 42, 7, 3);
    ctx.fill();

    // Beveled toy blade tip entering slot
    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(dir > 0 ? -4 : -12, -3.5, 16, 7, 2);
    ctx.fill();
    ctx.stroke();

    // Sculpted colorful plastic hilt + specular highlight
    const hiltX = dir > 0 ? 10 : -46;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(hiltX, -5, 36, 10, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.roundRect(hiltX + 4, -3.5, 28, 3, 1.5);
    ctx.fill();

    // Thick 3D crossguard
    const guardX = dir > 0 ? 8 : -15;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(guardX, -13, 7, 26, 3.5);
    ctx.fill();
    ctx.stroke();

    // Spherical glossy pommel
    drawGlossySphere(ctx, dir > 0 ? 47 : -47, 0, 5.5, {
      light: '#FFFFFF',
      mid: color,
      dark: '#1E293B',
      stroke: '#FFFFFF',
      lineWidth: 1.2,
    });

    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    slotHitBoxes = [];
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'wood', horizonRatio: 0.70 });

    ctx.save();
    if (shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 1.4);
    }

    const cx = w / 2;
    const barrelY = h * 0.58;
    const barrelW = Math.min(242, w * 0.64);
    const barrelH = Math.min(246, h * 0.51);
    const topRimY = barrelY - barrelH / 2;
    const topRimRx = barrelW * 0.44;
    const topRimRy = 18;

    // Grounded tabletop studio shadow
    drawStudioShadow(ctx, cx, barrelY + barrelH * 0.54, barrelW * 0.64, 26, 0.22);

    // PASS 1: Back wooden barrel rim & dark hollow interior cavity
    ctx.fillStyle = '#7C3E16';
    ctx.beginPath();
    ctx.ellipse(cx, topRimY, topRimRx + 4, topRimRy + 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const cavGrad = ctx.createRadialGradient(cx, topRimY + 6, 8, cx, topRimY, topRimRx);
    cavGrad.addColorStop(0, '#0F172A');
    cavGrad.addColorStop(1, '#334155');
    ctx.fillStyle = cavGrad;
    ctx.beginPath();
    ctx.ellipse(cx, topRimY + 1, topRimRx - 5, topRimRy - 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // PASS 2: Pirate Figurine tucked inside the barrel cavity (clips neatly below front rim unless popped!)
    const idleBob = state.popped ? 0 : Math.sin(now * 0.005) * 3;
    ctx.save();
    if (!state.popped) {
      ctx.beginPath();
      ctx.rect(0, 0, w, topRimY + topRimRy * 0.85);
      ctx.clip();
    }
    drawPirateFigurine25D(ctx, cx, topRimY - 2 + idleBob + pirateLaunchY, pirateSpin, state.popped);
    ctx.restore();

    // PASS 3: 3D Cylindrical Barrel Body with Curved Oak Staves
    const bGrad = ctx.createLinearGradient(cx - barrelW / 2, barrelY, cx + barrelW / 2, barrelY);
    bGrad.addColorStop(0, '#7C3E16');
    bGrad.addColorStop(0.22, '#D98A4E');
    bGrad.addColorStop(0.42, '#F0B27A');
    bGrad.addColorStop(0.72, '#B6632C');
    bGrad.addColorStop(1, '#68310F');

    ctx.beginPath();
    ctx.moveTo(cx - topRimRx, topRimY);
    ctx.quadraticCurveTo(cx - barrelW * 0.60, barrelY, cx - barrelW * 0.42, barrelY + barrelH / 2);
    ctx.quadraticCurveTo(cx, barrelY + barrelH * 0.59, cx + barrelW * 0.42, barrelY + barrelH / 2);
    ctx.quadraticCurveTo(cx + barrelW * 0.60, barrelY, cx + topRimRx, topRimY);
    ctx.quadraticCurveTo(cx, topRimY + topRimRy * 1.45, cx - topRimRx, topRimY);
    ctx.closePath();
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Curved vertical oak stave seams following 3D cylinder curvature
    ctx.strokeStyle = 'rgba(72, 32, 8, 0.28)';
    ctx.lineWidth = 1.4;
    for (const frac of [-0.66, -0.34, 0, 0.34, 0.66]) {
      ctx.beginPath();
      ctx.moveTo(cx + frac * topRimRx, topRimY + (1 - frac * frac) * topRimRy * 0.9);
      ctx.quadraticCurveTo(
        cx + frac * barrelW * 0.56,
        barrelY,
        cx + frac * barrelW * 0.40,
        barrelY + barrelH * 0.5 + (1 - frac * frac) * 14
      );
      ctx.stroke();
    }

    // Front wooden rim bevel lip overlapping pirate torso
    ctx.strokeStyle = '#FCE1BE';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, topRimY, topRimRx, topRimRy, 0, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();

    // Two 3D Curved Metallic Iron Hoops with 3D Rivets
    for (const hoopFrac of [-0.30, 0.30]) {
      const hy = barrelY + barrelH * hoopFrac;
      const hw = barrelW * (hoopFrac < 0 ? 0.51 : 0.49);
      const hoopGrad = ctx.createLinearGradient(cx - hw, hy, cx + hw, hy);
      hoopGrad.addColorStop(0, '#334155');
      hoopGrad.addColorStop(0.32, '#94A3B8');
      hoopGrad.addColorStop(0.55, '#CBD5E1');
      hoopGrad.addColorStop(1, '#1E293B');

      ctx.fillStyle = hoopGrad;
      ctx.beginPath();
      ctx.moveTo(cx - hw, hy - 6);
      ctx.quadraticCurveTo(cx, hy + 10, cx + hw, hy - 6);
      ctx.lineTo(cx + hw - 2, hy + 7);
      ctx.quadraticCurveTo(cx, hy + 23, cx - hw + 2, hy + 7);
      ctx.closePath();
      ctx.fill();

      // Shiny metallic rivets along the hoop
      for (const rf of [-0.68, -0.24, 0.24, 0.68]) {
        const rx = cx + rf * hw;
        const ry = hy + 7 + (1 - rf * rf) * 8;
        drawGlossySphere(ctx, rx, ry, 2.8, {
          light: '#FFFFFF',
          mid: '#CBD5E1',
          dark: '#334155',
          stroke: null,
        });
      }
    }

    // 16 Foreshortened 3D Keyhole Slots wrapping around cylinder curvature
    for (let i = 0; i < PIRATE_SLOT_COUNT; i++) {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const stagger = row % 2 === 0 ? -0.05 : 0.05;
      const t = (col / 3) * 1.62 - 0.81 + stagger;
      const curveBulge = (1 - t * t * 0.65) * 10;
      const sx = cx + t * (barrelW * 0.44);
      const sy = barrelY - barrelH * 0.22 + row * (barrelH * 0.16) + curveBulge;
      const slot = state.slots[i];
      const isHov = hoveredSlotId === i && slot.occupiedBy === null && interactive;
      const foreshorten = Math.max(0.55, Math.cos(t * 0.85));
      const sw = 18 * foreshorten;

      // Recessed 3D slot bezel & inner dark hole
      ctx.beginPath();
      ctx.roundRect(sx - sw / 2 - 1.5, sy - 7, sw + 3, 14, 4);
      ctx.fillStyle = isHov ? '#FCE7F3' : '#F3C79B';
      ctx.fill();

      ctx.beginPath();
      ctx.roundRect(sx - sw / 2, sy - 5.5, sw, 11, 3);
      ctx.fillStyle = slot.occupiedBy !== null ? '#0F172A' : isHov ? '#FF2E88' : '#2C1407';
      ctx.fill();
      ctx.lineWidth = isHov ? 2 : 1;
      ctx.strokeStyle = isHov ? '#FFFFFF' : '#68310F';
      ctx.stroke();

      if (slot.occupiedBy !== null) {
        const swordColor = PLAYER_HEX_COLORS[slot.occupiedBy % 4];
        const animP = swordAnims.has(i) ? swordAnims.get(i) : 1;
        draw3DSword(ctx, sx, sy, t, swordColor, animP);
      } else {
        slotHitBoxes.push({ id: i, x: sx, y: sy, r: 16 });
      }
    }

    // Shockwaves & confetti
    for (const sw of shockwaves) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.life);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const c of confetti) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, c.life);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function hitSlot(pos) {
    for (const s of slotHitBoxes) {
      if (Math.hypot(pos.x - s.x, pos.y - s.y) <= s.r) return s.id;
    }
    return null;
  }

  return {
    id: 'pirate-barrel',
    name: '海盜桶',
    englishName: 'Pop-up Pirate',
    category: 'trigger',
    categoryLabel: '輪流觸發機關',
    supportsAdvanced: false,
    badgeText: '每回合插 1 把劍',
    getTurnHint: () => '點擊 2.5D 木桶上任意 1 個空孔插入立體寶劍，小心觸發隱藏彈簧機關！',
    getRules: () => [
      '木桶共有 16 個插孔，每局隨機隱藏 1 個彈簧觸發機關。',
      '玩家輪流選擇 1 個空孔插入代表色寶劍；剩餘孔洞越少，觸發機率越高。',
      '插中隱藏機關讓海盜彈飛出桶的玩家落敗！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredSlotId = interactive ? hitSlot(pos) : null;
          canvas.style.cursor = hoveredSlotId !== null ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredSlotId = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredSlotId = null;
          if (!interactive) return;
          const id = hitSlot(pos);
          if (id !== null) executeStab(id);
        },
        onUpdate: (dt) => {
          if (shake > 0.05) shake *= Math.pow(0.015, dt);
          else shake = 0;
          for (const [id, p] of swordAnims.entries()) {
            const next = Math.min(1, p + dt * 7.5);
            if (next >= 1) swordAnims.delete(id);
            else swordAnims.set(id, next);
          }
          for (let i = shockwaves.length - 1; i >= 0; i--) {
            shockwaves[i].r += 85 * dt;
            shockwaves[i].life -= dt * 3.4;
            if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
          }
          for (let i = confetti.length - 1; i >= 0; i--) {
            confetti[i].vy += 520 * dt;
            confetti[i].x += confetti[i].vx * dt;
            confetti[i].y += confetti[i].vy * dt;
            confetti[i].life -= dt * 0.9;
            if (confetti[i].life <= 0) confetti.splice(i, 1);
          }
          if (state && state.popped) {
            pirateLaunchY += pirateLaunchVy * dt;
            pirateLaunchVy += 720 * dt;
            pirateSpin += 7 * dt;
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
    startRound() {
      host?.clearTimers();
      state = createPirateState();
      swordAnims.clear();
      shockwaves = [];
      confetti = [];
      hoveredSlotId = null;
      pirateLaunchY = 0;
      pirateLaunchVy = 0;
      pirateSpin = 0;
      shake = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      interactive = !state.popped && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove() {
      const id = choosePirateAIMove(state);
      if (id !== null) {
        interactive = true;
        executeStab(id);
      }
    },
  };
}
