/**
 * ICECOOL (冰酷企鵝) — True 2.5D Oblique 3/4 School Box-in-Box Tabletop Arena
 * Features:
 * - Oblique 3/4 tabletop projection (TILT_Y = 0.68) matching Mini Trap Game's studio perspective
 * - Extruded 3D nested cardboard box walls with cast ice-floor shadows & visible doorways
 * - Unified Painter's Algorithm depth-sorting (walls, golden fish tokens & tumbler penguins sorted by Y;
 *   jumping penguins soar cleanly OVER the 3D walls!)
 * - Glossy 3D roly-poly tumbler penguins with velocity tilt, frost skid trails & wall ice sparkles
 * - Phase 3 Advanced Non-Symmetric Mode (風紀股長抓人 vs 翹課企鵝搶魚)
 */

import { CanvasStageHost, PLAYER_HEX_COLORS } from './canvas-base.js';
import { drawTabletopStudio, drawStudioShadow, drawObliqueBox, drawGlossySphere } from './iso25d.js';
import {
  CAMPUS_W,
  CAMPUS_H,
  CAMPUS_WALLS,
  PENGUIN_R,
  FISH_R,
  WIN_SCORE,
  createIcecoolState,
  flickPenguin,
  stepIcecoolPhysics,
  chooseIcecoolAIMove,
} from '../engines/icecool-engine.js';

const TILT_Y = 0.68;
const WALL_HEIGHT_3D = 24;

export function createIcecoolController() {
  let host = null;
  let api = null;
  let state = null;
  let ruleMode = 'classic';
  let interactive = true;
  let activePlayerIdx = 0;
  let dragging = false;
  let dragCur = null;
  let turnResolved = true;
  let skidTrails = [];
  let sparkles = [];

  function getObliqueTransform() {
    const padX = 18;
    const padTop = 34; // room for extruded 3D back box rim + jumping penguins
    const padBottom = 28; // room for extruded 3D front box wall + studio shadow
    const scaleX = (host.width - padX * 2) / CAMPUS_W;
    const scaleY = (host.height - padTop - padBottom) / (CAMPUS_H * TILT_Y);
    const scale = Math.min(scaleX, scaleY);
    const ox = (host.width - CAMPUS_W * scale) / 2;
    const oy = padTop + (host.height - padTop - padBottom - CAMPUS_H * scale * TILT_Y) / 2;
    return { scale, ox, oy };
  }

  function toScreen(cx, cy, cz = 0, tf = getObliqueTransform()) {
    return {
      x: tf.ox + cx * tf.scale,
      y: tf.oy + cy * tf.scale * TILT_Y - cz * tf.scale,
    };
  }

  function toCampus(pos) {
    const tf = getObliqueTransform();
    return {
      x: (pos.x - tf.ox) / tf.scale,
      y: (pos.y - tf.oy) / (tf.scale * TILT_Y),
    };
  }

  function emitTelemetry() {
    const remainingFish = state.fish.filter((f) => !f.collected).length;
    if (ruleMode === 'advanced') {
      const runners = state.penguins.filter((p) => p.role === 'runner');
      const taggedCount = runners.filter((r) => r.tagged).length;
      const topRunner = Math.max(0, ...runners.map((r) => r.score));
      const progress = Math.min(100, Math.round((Math.max(topRunner / 4, taggedCount / Math.max(1, runners.length))) * 100));
      api.onTelemetry({
        stability: progress,
        status: progress >= 75 ? 'danger' : progress >= 40 ? 'warning' : 'safe',
        label: '校園追逐進度（抓光逃犯或搶滿 4 魚勝）',
        counters: [
          { label: '已逮捕', value: `${taggedCount} / ${runners.length}`, swatch: 'pink' },
          { label: '剩餘金魚', value: `${remainingFish} 條`, swatch: 'white' },
        ],
      });
      return;
    }

    const leader = [...state.penguins].sort((a, b) => b.score - a.score)[0];
    const progress = Math.min(100, Math.round(((leader?.score || 0) / WIN_SCORE) * 100));
    api.onTelemetry({
      stability: progress,
      status: progress >= 80 ? 'danger' : progress >= 40 ? 'warning' : 'safe',
      label: `領先搶魚進度（先集滿 ${WIN_SCORE} 條魚勝出）`,
      counters: [
        { label: '場上剩魚', value: `${remainingFish} 條`, swatch: 'pink' },
        { label: '最高得分', value: `${leader?.score || 0} / ${WIN_SCORE}`, swatch: 'white' },
      ],
    });
  }

  function launchFlick(dx, dy) {
    const res = flickPenguin(state, activePlayerIdx, dx, dy);
    if (!res.ok) return false;
    interactive = false;
    turnResolved = false;
    api.onBusy(true);
    api.audio.playIceFlick(res.jumped);
    const player = api.getCurrentPlayer();
    const roleTag = state.penguins[activePlayerIdx]?.role === 'catcher' ? '【風紀股長】' : '';
    api.onLog(`${roleTag}${player.name} ${res.jumped ? '強力蓄力跳牆彈射' : '滑行彈射'}企鵝！`);
    return true;
  }

  function onUpdate(dt) {
    for (let i = skidTrails.length - 1; i >= 0; i--) {
      skidTrails[i].life -= dt * 1.6;
      if (skidTrails[i].life <= 0) skidTrails.splice(i, 1);
    }
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt * 2.8;
      if (s.life <= 0) sparkles.splice(i, 1);
    }

    if (!state || !state.moving) return;

    for (const p of state.penguins) {
      if (p.z === 0 && Math.hypot(p.vx, p.vy) > 55 && skidTrails.length < 90) {
        skidTrails.push({ x: p.x, y: p.y, r: 4 + Math.random() * 2, life: 0.72 });
      }
    }

    const step = stepIcecoolPhysics(state, dt, activePlayerIdx);
    if (step.collectedFishIds.length > 0) {
      api.audio.playFishDing();
      emitTelemetry();
    }
    if (step.taggedPlayers.length > 0) {
      api.audio.playSpringBoing();
      const players = api.getPlayers();
      for (const tid of step.taggedPlayers) {
        api.onLog(`【逮捕】風紀股長成功逮捕了 ${players[tid]?.name || `玩家 ${tid + 1}`}！`);
      }
      emitTelemetry();
    }
    if (step.bumpedPlayers.length > 0) {
      api.audio.playWoodTap(1.3);
    }
    for (const wh of step.wallHits) {
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * Math.PI * 2;
        sparkles.push({ x: wh.x, y: wh.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, life: 0.9 });
      }
    }

    if (!step.moving && !turnResolved) {
      turnResolved = true;
      emitTelemetry();

      if (state.lastCollectedCount > 0) {
        api.onLog(`${api.getCurrentPlayer().name} 搶到 ${state.lastCollectedCount} 條金魚！`);
      }

      if (step.winnerIndices && step.winnerIndices.length > 0) {
        const players = api.getPlayers();
        const coWinners = step.winnerIndices.map((idx) => players[idx]).filter(Boolean);
        const names = coWinners.map((w) => w.name).join('、');
        const isCatcherWin = ruleMode === 'advanced' && step.winnerIndices[0] === state.catcherIdx;
        const isTie = coWinners.length > 1;

        api.onRoundEnd({
          winners: coWinners,
          customTitle: isCatcherWin
            ? `風紀股長 ${names} 全員逮捕勝利！`
            : isTie
              ? '同分平手！並列冠軍！'
              : `${names} 搶魚大賽奪冠！`,
          customSub: isCatcherWin
            ? '所有翹課企鵝已被捉拿歸案！'
            : `勝出者：${names}`,
          summary: state.penguins
            .map((p, idx) => `${players[idx]?.name || `P${idx + 1}`}: ${p.role === 'catcher' ? `抓 ${p.score}` : `${p.score} 魚`}`)
            .join(' · '),
        });
        return;
      }

      api.onTurnComplete();
    }
  }

  function drawFishToken25D(ctx, f, now, tf) {
    const sc = tf.scale;
    const bob = Math.sin(now * 0.006 + f.id) * 3;
    const floorPt = toScreen(f.x, f.y, 0, tf);
    const bodyPt = toScreen(f.x, f.y, 7 + bob * 0.5, tf);

    // Cast floor reflection shadow on the ice
    ctx.fillStyle = 'rgba(2, 132, 199, 0.22)';
    ctx.beginPath();
    ctx.ellipse(floorPt.x + 2, floorPt.y + 2, FISH_R * sc * 0.9, FISH_R * sc * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3D Gold Token Depth Slab
    ctx.save();
    ctx.translate(bodyPt.x, bodyPt.y);
    ctx.scale(sc, sc);

    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.ellipse(-2, 3.5, 11.5, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();

    const fishGrad = ctx.createLinearGradient(-12, -7, 14, 7);
    fishGrad.addColorStop(0, '#FEF08A');
    fishGrad.addColorStop(0.5, '#F59E0B');
    fishGrad.addColorStop(1, '#D97706');
    ctx.fillStyle = fishGrad;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(15, -6);
    ctx.lineTo(15, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-6, -2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTumblerPenguin25D(ctx, p, now, tf) {
    const sc = tf.scale;
    const isActive = p.playerIdx === activePlayerIdx && interactive && !state.moving;
    const pColor = PLAYER_HEX_COLORS[p.playerIdx % 4];
    const floorPt = toScreen(p.x, p.y, 0, tf);
    const bodyPt = toScreen(p.x, p.y, p.z * 0.95 + 8, tf);

    // Ice floor contact shadow (shrinks dramatically as penguin vaults over 3D walls!)
    const shFactor = Math.max(0.45, 1 - p.z * 0.009);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.beginPath();
    ctx.ellipse(
      floorPt.x + p.z * 0.14 * sc,
      floorPt.y + 3 * sc,
      PENGUIN_R * sc * shFactor,
      PENGUIN_R * sc * TILT_Y * shFactor,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Active turn pulsing ring projected onto tilted ice floor!
    if (isActive) {
      const rPulse = (PENGUIN_R + 7 + Math.sin(now * 0.008) * 3) * sc;
      ctx.strokeStyle = pColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(floorPt.x, floorPt.y, rPulse, rPulse * TILT_Y, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.globalAlpha = p.tagged ? 0.45 : 1;
    ctx.translate(bodyPt.x, bodyPt.y);
    const jumpScale = sc * (1 + p.z * 0.006);
    ctx.scale(jumpScale, jumpScale);

    // Dynamic roly-poly lean into sliding velocity!
    const lean = Math.max(-0.28, Math.min(0.28, p.vx * 0.0006));
    ctx.rotate(lean);

    // Weighted roly-poly 3D lower tumbler base
    drawGlossySphere(ctx, 0, 4, PENGUIN_R * 0.94, {
      light: '#FFFFFF',
      mid: pColor,
      dark: '#1E293B',
      stroke: p.role === 'catcher' ? '#FACC15' : '#FFFFFF',
      lineWidth: p.role === 'catcher' ? 3 : 2,
    });

    // Glossy snow-white penguin belly patch
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(Math.cos(p.facing) * 3.5, 4, PENGUIN_R * 0.52, PENGUIN_R * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rounded 3D Penguin Head sitting on top of tumbler body
    drawGlossySphere(ctx, 0, -10, PENGUIN_R * 0.68, {
      light: '#F8FAFC',
      mid: pColor,
      dark: '#0F172A',
      stroke: p.role === 'catcher' ? '#FACC15' : '#FFFFFF',
      lineWidth: 1.8,
    });

    // Face features turned gently toward facing direction
    const fx = Math.cos(p.facing) * 4.5;
    const fy = Math.sin(p.facing) * 2.2;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(fx, -9 + fy * 0.5, 7, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(fx - 2.8, -10.5 + fy * 0.5, 1.8, 0, Math.PI * 2);
    ctx.arc(fx + 2.8, -10.5 + fy * 0.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // 3D Orange Beak
    ctx.fillStyle = '#FB923C';
    ctx.strokeStyle = '#C2410C';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx - 3, -7 + fy * 0.5);
    ctx.lineTo(fx + 3, -7 + fy * 0.5);
    ctx.lineTo(fx + Math.cos(p.facing) * 5, -4 + fy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Score / Role floating badge
    ctx.fillStyle = p.role === 'catcher' ? '#DC2626' : '#0F172A';
    ctx.beginPath();
    ctx.arc(13, -18, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.font = '800 9.5px ui-rounded, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.role === 'catcher' ? '抓' : String(p.score), 13, -18);

    ctx.restore();
  }

  function draw(ctx, now, w, h) {
    ctx.clearRect(0, 0, w, h);
    if (!state) return;

    drawTabletopStudio(ctx, w, h, { camX: host.camX, camY: host.camY, accent: 'ocean', horizonRatio: 0.62 });

    const tf = getObliqueTransform();
    const sc = tf.scale;
    const boxX = tf.ox + 12 * sc;
    const boxY = tf.oy + 12 * sc * TILT_Y;
    const boxW = (CAMPUS_W - 24) * sc;
    const boxH = (CAMPUS_H - 24) * sc * TILT_Y;
    const outerDepth = 18 * sc;

    // 1. Studio tabletop drop shadow beneath the entire 2.5D School Box Arena
    drawStudioShadow(ctx, w / 2, boxY + boxH + outerDepth * 0.85, boxW * 0.52, 24 * sc, 0.22);

    // 2. Extruded 3D Outer Cardboard Box Rim Wall (front skirt beneath ice floor)
    const outerWallGrad = ctx.createLinearGradient(boxX, boxY + boxH, boxX + boxW, boxY + boxH + outerDepth);
    outerWallGrad.addColorStop(0, '#0284C7');
    outerWallGrad.addColorStop(0.5, '#0369A1');
    outerWallGrad.addColorStop(1, '#075985');
    ctx.fillStyle = outerWallGrad;
    ctx.beginPath();
    ctx.roundRect(boxX - 4 * sc, boxY + 6 * sc, boxW + 8 * sc, boxH + outerDepth, 14 * sc);
    ctx.fill();

    // 3. Shiny Tilted Ice Floor Plane
    const iceGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    iceGrad.addColorStop(0, '#F0F9FF');
    iceGrad.addColorStop(0.5, '#E0F2FE');
    iceGrad.addColorStop(1, '#BAE6FD');
    ctx.fillStyle = iceGrad;
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 4 * sc;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 12 * sc);
    ctx.fill();
    ctx.stroke();

    // Back, Left & Right elevated 3D outer box rims (complete 3D nested box enclosure!)
    drawObliqueBox(
      ctx,
      boxX - 2 * sc,
      boxY - 2 * sc,
      boxW + 4 * sc,
      8 * sc,
      WALL_HEIGHT_3D * sc * 0.85,
      {
        topLight: '#FFFFFF',
        topDark: '#E0F2FE',
        frontTop: '#7DD3FC',
        frontBottom: '#38BDF8',
        stroke: '#0284C7',
      },
      { radius: 4 * sc, shadow: true, shadowDx: 0, shadowDy: 6 * sc }
    );

    // Left & Right 3D cardboard side walls
    drawObliqueBox(
      ctx,
      boxX - 4 * sc,
      boxY + 2 * sc,
      7 * sc,
      boxH - 2 * sc,
      WALL_HEIGHT_3D * sc * 0.68,
      {
        topLight: '#FFFFFF',
        topDark: '#E0F2FE',
        frontTop: '#7DD3FC',
        frontBottom: '#0284C7',
        stroke: '#0284C7',
      },
      { radius: 3 * sc, shadow: false }
    );
    drawObliqueBox(
      ctx,
      boxX + boxW - 3 * sc,
      boxY + 2 * sc,
      7 * sc,
      boxH - 2 * sc,
      WALL_HEIGHT_3D * sc * 0.68,
      {
        topLight: '#FFFFFF',
        topDark: '#BAE6FD',
        frontTop: '#38BDF8',
        frontBottom: '#0369A1',
        stroke: '#0284C7',
      },
      { radius: 3 * sc, shadow: false }
    );

    // Subtle diagonal specular ice-rink sheen across floor
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(boxX + 4 * sc, boxY + 4 * sc, boxW - 8 * sc, boxH - 8 * sc, 10 * sc);
    ctx.clip();
    const sheenShift = (host?.camX || 0) * 28;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(boxX + boxW * 0.14 + sheenShift, boxY);
    ctx.lineTo(boxX + boxW * 0.30 + sheenShift, boxY);
    ctx.lineTo(boxX + boxW * 0.10 + sheenShift, boxY + boxH);
    ctx.lineTo(boxX - boxW * 0.06 + sheenShift, boxY + boxH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Ice floor grid lines projected in oblique 3/4 space
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.20)';
    ctx.lineWidth = 1.2;
    for (let x = 60; x < CAMPUS_W - 20; x += 56) {
      const a = toScreen(x, 16, 0, tf);
      const b = toScreen(x, CAMPUS_H - 16, 0, tf);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let y = 60; y < CAMPUS_H - 20; y += 56) {
      const a = toScreen(16, y, 0, tf);
      const b = toScreen(CAMPUS_W - 16, y, 0, tf);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Frost skid trails on tilted ice floor
    for (const t of skidTrails) {
      const pt = toScreen(t.x, t.y, 0, tf);
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, t.life) * 0.8})`;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, t.r * sc, t.r * sc * TILT_Y, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drag aim vector projected on tilted ice floor
    const activeP = state.penguins[activePlayerIdx];
    if (dragging && activeP && dragCur) {
      const pullX = activeP.x - dragCur.x;
      const pullY = activeP.y - dragCur.y;
      const rawMag = Math.hypot(pullX, pullY);
      const mag = Math.min(150, rawMag);
      const power = mag / 150;
      const isJump = power >= 0.82;
      const nx = rawMag > 0.1 ? pullX / rawMag : 0;
      const ny = rawMag > 0.1 ? pullY / rawMag : 0;

      const pStart = toScreen(activeP.x, activeP.y, 4, tf);
      const pEnd = toScreen(activeP.x + nx * mag * 1.45, activeP.y + ny * mag * 1.45, 4, tf);

      ctx.strokeStyle = isJump ? '#F59E0B' : '#EC4899';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pEnd.x, pEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isJump ? '#F59E0B' : '#EC4899';
      ctx.beginPath();
      ctx.roundRect(pStart.x - 42, pStart.y - 52, 84, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 11px ui-rounded, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isJump ? '跳牆蓄力！' : `力道 ${Math.round(power * 100)}%`, pStart.x, pStart.y - 41);
    }

    // 4. Unified Painter's Algorithm Depth-Sorted Pass (3D Walls, Golden Fish, Tumbler Penguins!)
    const drawQueue = [];

    for (const wall of CAMPUS_WALLS) {
      drawQueue.push({
        sortY: wall.y + wall.h,
        draw: () => {
          const tl = toScreen(wall.x, wall.y, 0, tf);
          drawObliqueBox(
            ctx,
            tl.x,
            tl.y,
            wall.w * sc,
            wall.h * sc * TILT_Y,
            WALL_HEIGHT_3D * sc,
            {
              topLight: '#FFFFFF',
              topDark: '#F0F9FF',
              frontTop: '#BAE6FD',
              frontBottom: '#7DD3FC',
              sideShade: 'rgba(2, 132, 199, 0.20)',
              stroke: '#0284C7',
            },
            { radius: 3 * sc, shadow: true, shadowDx: 7 * sc, shadowDy: 6 * sc }
          );
        },
      });
    }

    for (const f of state.fish) {
      if (f.collected) continue;
      drawQueue.push({
        sortY: f.y,
        draw: () => drawFishToken25D(ctx, f, now, tf),
      });
    }

    for (const p of state.penguins) {
      // Jumping penguins (z > 10) sort above all interior walls so they visibly soar OVER them!
      drawQueue.push({
        sortY: p.z > 10 ? CAMPUS_H + 100 + p.y : p.y + PENGUIN_R * 0.4,
        draw: () => drawTumblerPenguin25D(ctx, p, now, tf),
      });
    }

    drawQueue.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawQueue) {
      item.draw();
    }

    // 5. Front crisp translucent lip trim along bottom box edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(boxX + 12 * sc, boxY + boxH);
    ctx.lineTo(boxX + boxW - 12 * sc, boxY + boxH);
    ctx.stroke();

    // Wall impact ice sparkles
    for (const s of sparkles) {
      const pt = toScreen(s.x, s.y, 10, tf);
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, s.life)})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    id: 'icecool',
    name: '冰酷企鵝',
    englishName: 'ICECOOL',
    category: 'flick',
    categoryLabel: '企鵝主題／手指彈射',
    supportsAdvanced: true,
    advancedLabel: '進階：風紀股長抓人模式',
    badgeText: '拖曳企鵝彈射搶魚',
    getTurnHint: () => {
      if (ruleMode === 'advanced') {
        const activeP = state?.penguins[activePlayerIdx];
        if (activeP?.role === 'catcher') {
          return '【風紀股長回合】按住你的 3D 企鵝蓄力撞擊逮捕所有翹課企鵝！';
        }
        return '【翹課企鵝回合】躲避風紀股長並彈射搶滿 4 條金魚勝出（超過 82% 可跳牆）！';
      }
      return '按住你的 3D 企鵝往反方向拖曳蓄力並放開彈射（蓄力超過 82% 可飛躍矮牆！）';
    },
    getRules: () => [
      '按住自己代表色的企鵝往反方向拖曳瞄準，放開即在 2.5D 立體冰面校園滑行反彈；蓄力超過 82% 可觸發招牌「跳牆彈射」！',
      ruleMode === 'advanced'
        ? '【進階規則：風紀股長抓人】1 號先手擔任風紀股長（黃框「抓」字徽章），撞到其他企鵝即可逮捕；其餘玩家需邊躲避邊搶滿 4 條魚勝出！'
        : '【標準規則：搶魚競速】全員同場競速搶魚，率先收集滿 5 條魚（或搶完 9 條魚最高分）獲勝！',
    ],
    mount(canvas, callbacks) {
      api = callbacks;
      host = new CanvasStageHost(canvas, {
        touchAction: 'none',
        trackPointerGlobally: true,
        onPointerMove: (pos) => {
          if (dragging) {
            dragCur = toCampus(pos);
            return;
          }
          if (!interactive || !state || state.moving) {
            canvas.style.cursor = 'default';
            return;
          }
          if (pos.x < 0 || pos.y < 0 || pos.x > host.width || pos.y > host.height) return;
          const cp = toCampus(pos);
          const p = state.penguins[activePlayerIdx];
          canvas.style.cursor = p && !p.tagged && Math.hypot(cp.x - p.x, cp.y - p.y) <= PENGUIN_R + 26 ? 'grab' : 'default';
        },
        onPointerDown: (pos) => {
          if (!interactive || !state || state.moving) return;
          const cp = toCampus(pos);
          const p = state.penguins[activePlayerIdx];
          if (p && !p.tagged && Math.hypot(cp.x - p.x, cp.y - p.y) <= PENGUIN_R + 36) {
            dragging = true;
            dragCur = cp;
            canvas.style.cursor = 'grabbing';
          }
        },
        onPointerUp: (pos) => {
          if (!dragging) return;
          dragging = false;
          canvas.style.cursor = 'default';
          const p = state.penguins[activePlayerIdx];
          const cp = toCampus(pos);
          dragCur = null;
          if (!p) return;
          launchFlick(p.x - cp.x, p.y - cp.y);
        },
        onUpdate,
        onDraw: draw,
      });
      host.mount();
    },
    unmount() {
      dragging = false;
      if (host) host.unmount();
      host = null;
    },
    startRound({ players, currentPlayerIdx = 0, ruleMode: rm = 'classic' }) {
      host?.clearTimers();
      ruleMode = rm;
      state = createIcecoolState(players.length, { ruleMode, catcherIdx: currentPlayerIdx });
      activePlayerIdx = currentPlayerIdx;
      dragging = false;
      dragCur = null;
      skidTrails = [];
      sparkles = [];
      turnResolved = true;
      interactive = true;
      emitTelemetry();
    },
    setTurn({ player, playerIdx }) {
      activePlayerIdx = playerIdx;
      const p = state.penguins[playerIdx];
      if (p && p.tagged && state.winnerIdx === null) {
        interactive = false;
        host.schedule(() => api.onTurnComplete(), 160);
        return;
      }
      interactive = state.winnerIdx === null && player.type === 'human';
    },
    setWobble() {},
    triggerAIMove(player) {
      const p = state.penguins[activePlayerIdx];
      if (p && p.tagged) return;
      const aim = chooseIcecoolAIMove(state, activePlayerIdx, player.aiLevel);
      launchFlick(aim.dx, aim.dy);
    },
  };
}
