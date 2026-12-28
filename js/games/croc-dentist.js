/**
 * Crocodile Dentist (咬人鱷魚) — True 2.5D Molded Tabletop Plastic Toy & 3D Cuboid Teeth
 * Features:
 * - Sculpted 3D molded plastic lower jaw with extruded outer wall thickness & studio table shadow
 * - Recessed 3D crimson oral cavity with sculpted glossy tongue ridge
 * - 13 individual 3D cuboid plastic teeth (Top/Front/Side faces) that visibly sink into recessed gum sockets
 * - Hinged 3D upper snout with spherical eye domes, nostrils, upper fangs & dramatic chomp slam
 */

import { CanvasStageHost } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawObliqueBox, drawGlossySphere } from './iso25d.js';
import {
  CROC_TOOTH_COUNT,
  createCrocState,
  pressCrocTooth,
  chooseCrocAIMove,
} from '../engines/croc-engine.js';

export function createCrocDentistController() {
  let host = null;
  let api = null;
  let state = null;
  let interactive = true;
  let hoveredTooth = null;
  let toothHitBoxes = [];
  let toothPressAnim = new Map();
  let jawCloseAnim = 0;
  let shake = 0;

  function emitTelemetry(lastRes = null) {
    const rem = CROC_TOOTH_COUNT - state.pressedCount;
    const riskPct = state.chomped ? 100 : Math.round((1 / Math.max(1, rem)) * 100);
    const stability = lastRes ? lastRes.stability : Math.max(5, 100 - riskPct);
    const status = lastRes ? lastRes.status : state.chomped ? 'collapsed' : riskPct >= 28 ? 'danger' : riskPct >= 14 ? 'warning' : 'safe';

    api.onTelemetry({
      stability,
      status,
      label: '安全未咬機率',
      counters: [
        { label: '已壓牙齒', value: `${state.pressedCount} 顆`, swatch: 'pink' },
        { label: '剩餘牙齒', value: `${rem} 顆`, swatch: 'white' },
      ],
    });
  }

  function executePress(toothId) {
    if (!interactive || state.chomped) return;
    interactive = false;
    api.onBusy(true);

    const player = api.getCurrentPlayer();
    const res = pressCrocTooth(state, toothId);
    if (!res.ok) {
      interactive = true;
      api.onBusy(false);
      return;
    }

    toothPressAnim.set(toothId, 0);

    if (res.chomped) {
      api.audio.playChomp();
      shake = 14;
      api.onLog(`${player.name} 按下第 ${toothId + 1} 顆蛀牙，鱷魚「喀嚓」一口咬下！`);
      emitTelemetry(res);
      api.onRoundEnd({ loser: player, summary: `第 ${state.pressedCount} 顆牙觸發咬合` });
      return;
    }

    api.audio.playPlasticClick(1.05 + state.pressedCount * 0.03);
    api.onLog(`${player.name} 按下第 ${toothId + 1} 顆牙齒，鱷魚沒反應！`);
    emitTelemetry(res);
    host.schedule(() => api.onTurnComplete(), 180);
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    toothHitBoxes = [];
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'mint', horizonRatio: 0.66 });

    ctx.save();
    if (shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 1.4);
    }

    const cx = w / 2;
    const cy = h * 0.57;
    const mouthW = Math.min(284, w * 0.77);
    const mouthH = Math.min(148, h * 0.30);

    // Tabletop studio shadow
    drawStudioShadow(ctx, cx, cy + mouthH * 0.94, mouthW * 0.84, 30, 0.22);

    // 1. 3D Extruded Molded Plastic Lower Jaw Side Wall (depth thickness below rim!)
    const wallGrad = ctx.createLinearGradient(cx - mouthW * 0.8, cy, cx + mouthW * 0.8, cy + mouthH);
    wallGrad.addColorStop(0, '#16A34A');
    wallGrad.addColorStop(0.5, '#15803D');
    wallGrad.addColorStop(1, '#14532D');
    ctx.fillStyle = wallGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 44, mouthW * 0.79, mouthH * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 2. Top Molded Rim of Lower Jaw (sunlit green plastic bevel)
    const rimGrad = ctx.createLinearGradient(cx, cy - mouthH * 0.5, cx, cy + mouthH);
    rimGrad.addColorStop(0, '#4ADE80');
    rimGrad.addColorStop(1, '#22C55E');
    ctx.fillStyle = rimGrad;
    ctx.strokeStyle = '#DCFCE7';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 26, mouthW * 0.78, mouthH * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3. Recessed 3D Crimson Oral Cavity & Inner Gum Depth
    const cavityGrad = ctx.createRadialGradient(cx, cy + 6, 12, cx, cy + 24, mouthW * 0.68);
    cavityGrad.addColorStop(0, '#9F1239');
    cavityGrad.addColorStop(0.55, '#E11D48');
    cavityGrad.addColorStop(1, '#FB7185');
    ctx.fillStyle = cavityGrad;
    ctx.strokeStyle = '#BE123C';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 22, mouthW * 0.65, mouthH * 0.59, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sculpted 3D glossy pink tongue cushion
    const tongueGrad = ctx.createRadialGradient(cx - 14, cy + 24, 6, cx, cy + 32, mouthW * 0.42);
    tongueGrad.addColorStop(0, '#FFE4E6');
    tongueGrad.addColorStop(0.5, '#FDA4AF');
    tongueGrad.addColorStop(1, '#F43F5E');
    ctx.fillStyle = tongueGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 32, mouthW * 0.37, mouthH * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();
    // Central tongue groove
    ctx.strokeStyle = 'rgba(159, 18, 57, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 16);
    ctx.lineTo(cx, cy + 46);
    ctx.stroke();

    // 4. 13 Individual 3D Cuboid Teeth sorted back-to-front by screen Y (Painter's Algorithm!)
    const rx = mouthW * 0.55;
    const ry = mouthH * 0.48;
    const toothW = Math.min(20, Math.max(13, Math.round(mouthW * 0.072)));

    const toothEntries = [];
    for (let i = 0; i < CROC_TOOTH_COUNT; i++) {
      const t = i / (CROC_TOOTH_COUNT - 1);
      const angle = Math.PI * 0.08 + t * Math.PI * 0.84;
      toothEntries.push({
        id: i,
        tx: cx - Math.cos(angle) * rx,
        ty: cy + 18 + Math.sin(angle) * ry,
      });
    }
    toothEntries.sort((a, b) => a.ty - b.ty);

    for (const te of toothEntries) {
      const tooth = state.teeth[te.id];
      const isHov = hoveredTooth === te.id && !tooth.pressed && interactive;
      const animP = toothPressAnim.has(te.id) ? toothPressAnim.get(te.id) : 1;
      const extH = tooth.pressed ? 17 - 14 * animP : isHov ? 21 : 17;

      // Recessed dark pink gum socket base
      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.ellipse(te.tx, te.ty + 2, toothW * 0.62, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3D Extruded glossy white plastic tooth prism
      drawObliqueBox(
        ctx,
        te.tx - toothW / 2,
        te.ty - 4,
        toothW,
        11,
        extH,
        tooth.pressed
          ? {
              topLight: '#E2E8F0',
              topDark: '#CBD5E1',
              frontTop: '#CBD5E1',
              frontBottom: '#94A3B8',
              sideShade: 'rgba(15,23,42,0.12)',
              stroke: '#64748B',
            }
          : isHov
            ? {
                topLight: '#FFF0F6',
                topDark: '#FBCFE8',
                frontTop: '#F9A8D4',
                frontBottom: '#EC4899',
                sideShade: 'rgba(157,23,77,0.15)',
                stroke: '#DB2777',
              }
            : {
                topLight: '#FFFFFF',
                topDark: '#F1F5F9',
                frontTop: '#E2E8F0',
                frontBottom: '#CBD5E1',
                sideShade: 'rgba(51,65,85,0.12)',
                stroke: '#94A3B8',
              },
        { radius: 4, shadow: !tooth.pressed, shadowDx: 3, shadowDy: 3 }
      );

      if (!tooth.pressed) {
        toothHitBoxes.push({ id: te.id, x: te.tx, y: te.ty - 10, r: 17 });
      }
    }

    // 5. Hinged 3D Sculpted Upper Snout hovering obliquely above the mouth
    const breathOffset = state.chomped ? 0 : Math.sin(now * 0.0036) * 4;
    const upperY = cy - mouthH * 0.92 + breathOffset + jawCloseAnim * (mouthH * 1.14);
    const upperSquash = 1 - jawCloseAnim * 0.14;

    ctx.save();
    ctx.translate(cx, upperY);
    ctx.scale(1, upperSquash);

    // 3D Conical Upper Fangs casting shadows
    for (let f = -4; f <= 4; f++) {
      const fx = f * (mouthW * 0.14);
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.moveTo(fx - 6, 15);
      ctx.lineTo(fx + 2, 34);
      ctx.lineTo(fx + 7, 15);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(fx - 7, 14);
      ctx.lineTo(fx, 32);
      ctx.lineTo(fx + 5, 14);
      ctx.closePath();
      ctx.fill();
    }

    // 3D Molded Upper Snout Outer Dome
    const snoutGrad = ctx.createRadialGradient(-mouthW * 0.22, -26, 10, 0, -4, mouthW * 0.85);
    snoutGrad.addColorStop(0, '#86EFAC');
    snoutGrad.addColorStop(0.55, '#22C55E');
    snoutGrad.addColorStop(1, '#15803D');
    ctx.fillStyle = snoutGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, mouthW * 0.72, 54, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(mouthW * 0.72, 16);
    ctx.quadraticCurveTo(0, 34, -mouthW * 0.72, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glossy plastic ridge highlight across snout
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 4, mouthW * 0.56, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Raised 3D Spherical Eye Domes
    [-48, 48].forEach((ex) => {
      drawGlossySphere(ctx, ex, -46, 22, {
        light: '#86EFAC',
        mid: '#22C55E',
        dark: '#15803D',
        stroke: '#FFFFFF',
        lineWidth: 2.2,
      });

      drawGlossySphere(ctx, ex, -46, 13.5, {
        light: '#FFFFFF',
        mid: '#F8FAFC',
        dark: '#CBD5E1',
        stroke: '#16A34A',
        lineWidth: 1.4,
      });

      if (state.chomped) {
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ex, -44, 7, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        const glanceX = Math.sin(now * 0.002) * 3;
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(ex + glanceX, -45, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex + glanceX - 2, -47, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // Raised 3D nostril bumps
    [-22, 22].forEach((nx) => {
      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.ellipse(nx, -4, 6.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#052E16';
      ctx.beginPath();
      ctx.ellipse(nx, -3, 3.8, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();

    // Comic starburst + text on CHOMP
    if (state.chomped && jawCloseAnim > 0.65) {
      ctx.save();
      ctx.translate(cx, 54);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      for (let r = 0; r < 10; r++) {
        const a = (Math.PI * 2 * r) / 10;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 68, Math.sin(a) * 24);
        ctx.lineTo(Math.cos(a) * 92, Math.sin(a) * 34);
        ctx.stroke();
      }
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.font = '900 30px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText('喀嚓！咬到了！', 0, 0);
      ctx.fillText('喀嚓！咬到了！', 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  function hitTooth(pos) {
    for (let i = toothHitBoxes.length - 1; i >= 0; i--) {
      const t = toothHitBoxes[i];
      if (Math.hypot(pos.x - t.x, pos.y - t.y) <= t.r) return t.id;
    }
    return null;
  }

  return {
    id: 'croc-dentist',
    name: '咬人鱷魚',
    englishName: 'Crocodile Dentist',
    category: 'trigger',
    categoryLabel: '輪流觸發機關',
    supportsAdvanced: false,
    badgeText: '每回合按 1 顆牙',
    getTurnHint: () => '點擊立體鱷魚下排任意 1 顆白色牙齒，祈禱別按到痛牙！',
    getRules: () => [
      '鱷魚下排共有 13 顆牙齒，其中隨機 1 顆是會痛的蛀牙。',
      '玩家輪流按下 1 顆尚未按下的牙齒，規則零門檻、節奏明快。',
      '按到蛀牙被鱷魚一口咬住的玩家落敗！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        onPointerMove: (pos) => {
          if (pos.pointerType === 'touch') return;
          hoveredTooth = interactive ? hitTooth(pos) : null;
          canvas.style.cursor = hoveredTooth !== null ? 'pointer' : 'default';
        },
        onPointerLeave: () => {
          hoveredTooth = null;
          canvas.style.cursor = 'default';
        },
        onPointerDown: (pos) => {
          if (pos.pointerType === 'touch') hoveredTooth = null;
          if (!interactive) return;
          const id = hitTooth(pos);
          if (id !== null) executePress(id);
        },
        onUpdate: (dt) => {
          if (shake > 0.05) shake *= Math.pow(0.015, dt);
          else shake = 0;
          for (const [id, p] of toothPressAnim.entries()) {
            const next = Math.min(1, p + dt * 9);
            if (next >= 1) toothPressAnim.delete(id);
            else toothPressAnim.set(id, next);
          }
          if (state && state.chomped) {
            jawCloseAnim = Math.min(1, jawCloseAnim + dt * 9.5);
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
      state = createCrocState();
      toothPressAnim.clear();
      hoveredTooth = null;
      jawCloseAnim = 0;
      shake = 0;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player }) {
      interactive = !state.chomped && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove() {
      const id = chooseCrocAIMove(state);
      if (id !== null) {
        interactive = true;
        executePress(id);
      }
    },
  };
}
