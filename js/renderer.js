/**
 * Mini Trap Game — High-DPI 2.5D Isometric Canvas Board Renderer
 *
 * Renders:
 * - Pink conical tabletop base & soft studio shadow
 * - Glossy white hexagonal tray frame (back rim + hollow cavity + front rim)
 * - 37 3D-extruded flat-top hexagonal ice blocks (pink & white with inset bevels)
 * - Expressive original white floppy-eared cloud-puppy standing on (0,0)
 * - Tumbling falling block particles & tabletop fallen debris
 * - Animated 3D-styled pink toy hammer with comic impact burst
 */

import { BOARD_RADIUS, hexKey } from './physics.js';

const TILT_Y = 0.62;
const SQRT3 = Math.sqrt(3);

const PALETTE = {
  pink: {
    topLight: '#FFB6D3',
    topDark: '#F282AF',
    bevel: '#E26296',
    wallLeft: '#EC78A7',
    wallMid: '#D95D8F',
    wallRight: '#BE4576',
    stroke: '#C94E80',
  },
  white: {
    topLight: '#FFFFFF',
    topDark: '#EEF1F7',
    bevel: '#CFD6E4',
    wallLeft: '#E6EAF2',
    wallMid: '#D1D7E4',
    wallRight: '#B8C0D2',
    stroke: '#BFC7D8',
  },
};

export class BoardRenderer {
  constructor(canvas, { onHexHover, onHexClick } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHexHover = onHexHover || (() => {});
    this.onHexClick = onHexClick || (() => {});

    this.board = null;
    this.validKeys = new Set();
    this.stabilityInfo = {
      stability: 100,
      status: 'safe',
      blockStress: new Map(),
    };
    this.wobbleEnabled = true;
    this.interactive = true;

    this.hoveredKey = null;
    this.pointerPos = { x: 0, y: 0, inside: false };

    // Animated visual effects
    this.fallingBlocks = [];
    this.tableDebris = [];
    this.impactSparks = [];
    this.hammerAnim = null;
    this.puppyState = {
      mode: 'standing', // 'standing' | 'falling' | 'fallen'
      yOffset: 0,
      vy: 0,
      rotation: 0,
      vRot: 0,
      blockedBump: 0,
    };
    this.shakeIntensity = 0;

    // Layout metrics computed on resize
    this.width = 760;
    this.height = 560;
    this.cx = 380;
    this.cy = 250;
    this.hexR = 36;
    this.blockH = 26;

    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  setBoardState({ board, validKeys = [], stabilityInfo, wobbleEnabled = true, interactive = true }) {
    this.board = board;
    this.validKeys = new Set(validKeys);
    if (stabilityInfo) this.stabilityInfo = stabilityInfo;
    this.wobbleEnabled = wobbleEnabled;
    this.interactive = interactive;
  }

  resetVisuals() {
    this.fallingBlocks = [];
    this.tableDebris = [];
    this.impactSparks = [];
    this.hammerAnim = null;
    this.shakeIntensity = 0;
    this.puppyState = {
      mode: 'standing',
      yOffset: 0,
      vy: 0,
      rotation: 0,
      vRot: 0,
      blockedBump: 0,
    };
  }

  /** Trigger visual bounce on puppy when user taps protected center block */
  triggerCenterBump() {
    this.puppyState.blockedBump = 1;
  }

  /**
   * Animate the pink hammer swinging down onto targetKey, calling onImpact right at hit moment.
   */
  animateHammerStrike(targetKey, onImpact) {
    if (!this.board) return;
    const cell = this.board.get(targetKey);
    if (!cell) return;
    const pt = this.hexToScreen(cell.x, cell.y);

    this.hammerAnim = {
      x: pt.x,
      y: pt.y,
      startTime: performance.now(),
      duration: 390,
      impactTriggered: false,
      onImpact,
    };
  }

  /**
   * Spawn falling block animations grouped by cascade waves.
   */
  spawnFallingWaves(waves, boardSnapshot) {
    const now = performance.now();
    waves.forEach((waveKeys, waveIdx) => {
      waveKeys.forEach((key, idx) => {
        const cell = boardSnapshot.get(key);
        if (!cell) return;
        const pos = this.hexToScreen(cell.x, cell.y);
        const delay = waveIdx * 105 + idx * 18;

        this.fallingBlocks.push({
          key,
          color: cell.color,
          x: pos.x,
          y: pos.y,
          vx: (Math.random() - 0.5) * 45,
          vy: waveIdx === 0 ? 150 : 60,
          rot: 0,
          vRot: (Math.random() - 0.5) * 4.5,
          startAt: now + delay,
          alpha: 1,
          isCenter: cell.isCenter,
          settledDebris: false,
        });

        if (cell.isCenter) {
          this.puppyState.mode = 'falling';
          this.puppyState.yOffset = 0;
          this.puppyState.vy = -85; // brief startled hop before plunging!
          this.puppyState.rotation = 0;
          this.puppyState.vRot = (Math.random() > 0.5 ? 1 : -1) * 4.2;
          this.shakeIntensity = 10;
        }
      });
    });

    // Impact comic burst on knocked block (wave 0)
    if (waves[0] && waves[0][0]) {
      const hitCell = boardSnapshot.get(waves[0][0]);
      if (hitCell) {
        const pt = this.hexToScreen(hitCell.x, hitCell.y);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        for (let i = 0; i < 10; i++) {
          const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.3;
          const speed = 70 + Math.random() * 110;
          this.impactSparks.push({
            x: pt.x,
            y: pt.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed * 0.65 - 35,
            size: 3.5 + Math.random() * 4,
            color: i % 2 === 0 ? '#FFFFFF' : '#FF72AB',
            life: 1,
          });
        }
      }
    }
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect?.width || 720));
    const cssH = Math.max(340, Math.min(580, Math.floor(cssW * 0.74)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssW;
    this.height = cssH;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fit 37-hex board + white frame (outer circumradius 7.42) + pink conical base underneath
    const maxRx = (cssW * 0.90) / 13.0;
    const maxRy = (cssH * 0.86) / 11.4;
    this.hexR = Math.max(18, Math.min(37, Math.min(maxRx, maxRy)));
    this.blockH = Math.round(this.hexR * 0.70);
    this.cx = cssW / 2;
    this.cy = cssH * 0.43;
  }

  hexToScreen(planeX, planeY) {
    return {
      x: this.cx + planeX * this.hexR,
      y: this.cy + planeY * this.hexR * TILT_Y,
    };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());

    const getLocalPos = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    this.canvas.addEventListener('pointermove', (e) => {
      const pos = getLocalPos(e);
      this.pointerPos = { ...pos, inside: true };
      const key = this._hitTestHex(pos.x, pos.y);
      if (key !== this.hoveredKey) {
        this.hoveredKey = key;
        this.onHexHover(key);
      }
      this._updateCursor();
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.pointerPos.inside = false;
      if (this.hoveredKey !== null) {
        this.hoveredKey = null;
        this.onHexHover(null);
      }
      this.canvas.style.cursor = 'default';
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      const pos = getLocalPos(e);
      const key = this._hitTestHex(pos.x, pos.y);
      if (key) {
        this.onHexClick(key);
      }
    });
  }

  _updateCursor() {
    if (!this.interactive || !this.hoveredKey) {
      this.canvas.style.cursor = 'default';
      return;
    }
    if (this.validKeys.has(this.hoveredKey)) {
      this.canvas.style.cursor = 'pointer';
    } else if (this.hoveredKey === hexKey(0, 0)) {
      this.canvas.style.cursor = 'not-allowed';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  /** Accurate hit-test against standing hex top faces (front-to-back) */
  _hitTestHex(mx, my) {
    if (!this.board) return null;
    const candidates = [...this.board.values()]
      .filter((c) => c.standing)
      .sort((a, b) => b.y - a.y);

    const r = this.hexR * 0.94;
    for (const cell of candidates) {
      const pt = this.hexToScreen(cell.x, cell.y);
      const dx = (mx - pt.x) / r;
      const dy = (my - pt.y) / (r * TILT_Y);
      // Point-in-flat-top-hexagon test
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (ay <= SQRT3 / 2 && ax <= 1 && SQRT3 * ax + ay <= SQRT3) {
        return cell.key;
      }
    }
    return null;
  }

  _startLoop() {
    let prev = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      this._update(dt, now);
      this._draw(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _update(dt, now) {
    if (this.shakeIntensity > 0.05) {
      this.shakeIntensity *= Math.pow(0.02, dt);
    } else {
      this.shakeIntensity = 0;
    }

    if (this.puppyState.blockedBump > 0.01) {
      this.puppyState.blockedBump = Math.max(0, this.puppyState.blockedBump - dt * 4.5);
    }

    // Update falling blocks
    for (let i = this.fallingBlocks.length - 1; i >= 0; i--) {
      const fb = this.fallingBlocks[i];
      if (now < fb.startAt) continue;
      fb.vy += 820 * dt;
      fb.x += fb.vx * dt;
      fb.y += fb.vy * dt;
      fb.rot += fb.vRot * dt;

      if (fb.y > this.cy + this.hexR * 5.2) {
        fb.alpha -= dt * 3.2;
      }
      if (!fb.settledDebris && fb.y > this.cy + this.hexR * 4.9 && this.tableDebris.length < 10) {
        fb.settledDebris = true;
        // Scatter a few fallen toy cubes around the tabletop base (just like the box photo!)
        const side = this.tableDebris.length % 2 === 0 ? -1 : 1;
        this.tableDebris.push({
          color: fb.color,
          x: this.cx + side * (this.hexR * (3.1 + Math.random() * 2.3)),
          y: this.cy + this.hexR * (5.3 + Math.random() * 0.75),
          rot: (Math.random() - 0.5) * 0.9,
          scale: 0.72 + Math.random() * 0.14,
        });
      }
      if (fb.alpha <= 0) {
        this.fallingBlocks.splice(i, 1);
      }
    }

    // Update falling puppy
    if (this.puppyState.mode === 'falling') {
      this.puppyState.vy += 860 * dt;
      this.puppyState.yOffset += this.puppyState.vy * dt;
      this.puppyState.rotation += this.puppyState.vRot * dt;
      if (this.puppyState.yOffset > this.hexR * 5.2) {
        this.puppyState.mode = 'fallen';
      }
    }

    // Update impact sparks
    for (let i = this.impactSparks.length - 1; i >= 0; i--) {
      const sp = this.impactSparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 260 * dt;
      sp.life -= dt * 2.8;
      if (sp.life <= 0) this.impactSparks.splice(i, 1);
    }

    // Update hammer strike animation
    if (this.hammerAnim) {
      const elapsed = now - this.hammerAnim.startTime;
      const progress = elapsed / this.hammerAnim.duration;
      if (progress >= 0.48 && !this.hammerAnim.impactTriggered) {
        this.hammerAnim.impactTriggered = true;
        if (this.hammerAnim.onImpact) this.hammerAnim.onImpact();
      }
      if (progress >= 1) {
        this.hammerAnim = null;
      }
    }
  }

  /** Vertices of a flat-top hexagon in isometric screen space */
  _hexVertices(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      pts.push({
        x: cx + Math.cos(a) * r,
        y: cy + Math.sin(a) * r * TILT_Y,
      });
    }
    return pts;
  }

  /** Vertices of the hexagonal outer tray frame (pointy-top/bottom matching the 37-hex boundary) */
  _frameVertices(radiusScale, yShift = 0) {
    // 6 corners of a radius-3 flat-top hex grid align at angles 30°, 90°, 150°, 210°, 270°, 330°
    const R = this.hexR * radiusScale;
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      pts.push({
        x: this.cx + Math.cos(a) * R,
        y: this.cy + yShift + Math.sin(a) * R * TILT_Y,
      });
    }
    return pts;
  }

  _draw(now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    if (this.shakeIntensity > 0) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity * 2;
      const sy = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      ctx.translate(sx, sy);
    }

    // 1. Tabletop ambient shadow & pink conical base
    this._drawTableBase(ctx);

    // 2. Fallen debris blocks resting on the tabletop beside the base
    this._drawTableDebris(ctx);

    // 3. Outer white frame back shell + hollow dark-pink cavity interior
    this._drawFrameBackAndCavity(ctx);

    // 4. Falling blocks dropping into the cavity
    this._drawFallingBlocks(ctx, now);

    // 5. Standing 37 hex blocks sorted back-to-front + Cloud Puppy on center
    if (this.board) {
      const standing = [...this.board.values()]
        .filter((c) => c.standing)
        .sort((a, b) => a.y - b.y);

      let puppyDrawn = false;
      const centerY = 0;

      for (const cell of standing) {
        // Depth-sort puppy at center Y so front blocks naturally occlude it if falling
        if (!puppyDrawn && cell.y > centerY + 0.01 && this.puppyState.mode !== 'fallen') {
          this._drawPuppy(ctx, now);
          puppyDrawn = true;
        }
        this._drawHexBlock(ctx, cell, now);
      }

      if (!puppyDrawn && this.puppyState.mode !== 'fallen') {
        this._drawPuppy(ctx, now);
      }
    }

    // 6. Front white frame rim + bumper stickers (masks falling blocks/puppy!)
    this._drawFrameFrontRim(ctx);

    // 7. Comic impact sparks
    this._drawSparks(ctx);

    // 8. Pink toy hammer (hover preview or active strike swing)
    this._drawHammer(ctx, now);

    ctx.restore();
  }

  _drawTableBase(ctx) {
    const baseY = this.cy + this.hexR * 5.95;

    // Soft studio shadow ellipse on table
    const shadowGrad = ctx.createRadialGradient(
      this.cx, baseY + 12, this.hexR * 0.9,
      this.cx, baseY + 12, this.hexR * 5.6
    );
    shadowGrad.addColorStop(0, 'rgba(180, 62, 114, 0.25)');
    shadowGrad.addColorStop(0.65, 'rgba(180, 62, 114, 0.09)');
    shadowGrad.addColorStop(1, 'rgba(180, 62, 114, 0)');
    ctx.beginPath();
    ctx.ellipse(this.cx, baseY + 12, this.hexR * 5.6, this.hexR * 1.75, 0, 0, Math.PI * 2);
    ctx.fillStyle = shadowGrad;
    ctx.fill();

    // Pink conical / trapezoidal support stand extending below the front white rim
    const topLeftX = this.cx - this.hexR * 4.8;
    const topRightX = this.cx + this.hexR * 4.8;
    const topY = this.cy + this.hexR * 2.8;
    const botLeftX = this.cx - this.hexR * 1.55;
    const botRightX = this.cx + this.hexR * 1.55;
    const botY = baseY + 10;

    const baseGrad = ctx.createLinearGradient(topLeftX, topY, topRightX, botY);
    baseGrad.addColorStop(0, '#FA80B2');
    baseGrad.addColorStop(0.45, '#E94F8D');
    baseGrad.addColorStop(1, '#BC316A');

    ctx.beginPath();
    ctx.moveTo(topLeftX, topY);
    ctx.lineTo(topRightX, topY);
    ctx.lineTo(botRightX, botY);
    ctx.quadraticCurveTo(this.cx, botY + 16, botLeftX, botY);
    ctx.closePath();
    ctx.fillStyle = baseGrad;
    ctx.fill();

    // Specular highlight facet on pink base
    ctx.beginPath();
    ctx.moveTo(this.cx - this.hexR * 2.6, topY + 10);
    ctx.lineTo(this.cx - this.hexR * 0.45, topY + 10);
    ctx.lineTo(this.cx - this.hexR * 0.35, botY + 4);
    ctx.lineTo(this.cx - this.hexR * 1.3, botY + 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
  }

  _drawTableDebris(ctx) {
    for (const d of this.tableDebris) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.scale(d.scale, d.scale);
      const pal = PALETTE[d.color];
      const r = this.hexR * 0.62;
      const h = this.blockH * 0.52;
      const topPts = this._hexVertices(0, 0, r);

      // Soft shadow
      ctx.beginPath();
      ctx.ellipse(3, h + 4, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(130, 42, 82, 0.16)';
      ctx.fill();

      // Side walls
      this._drawQuad(ctx, topPts[2], topPts[3], h, pal.wallLeft);
      this._drawQuad(ctx, topPts[1], topPts[2], h, pal.wallMid);
      this._drawQuad(ctx, topPts[0], topPts[1], h, pal.wallRight);

      // Top face
      ctx.beginPath();
      topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = pal.topLight;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = pal.stroke;
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawFrameBackAndCavity(ctx) {
    const outerPts = this._frameVertices(7.42, 0);
    const innerPts = this._frameVertices(6.46, 0);
    const rimH = this.blockH * 1.12;

    // Outer tray top surface (glossy white ABS plastic)
    const frameGrad = ctx.createLinearGradient(
      this.cx - this.hexR * 6.5, this.cy - this.hexR * 4.5,
      this.cx + this.hexR * 6.5, this.cy + this.hexR * 4.5
    );
    frameGrad.addColorStop(0, '#FFFFFF');
    frameGrad.addColorStop(0.55, '#F5F6FA');
    frameGrad.addColorStop(1, '#E4E8F2');

    ctx.beginPath();
    outerPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = frameGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#DCE1EE';
    ctx.stroke();

    // Inner hollow cavity
    const cavityGrad = ctx.createRadialGradient(
      this.cx, this.cy + 14, this.hexR * 0.5,
      this.cx, this.cy, this.hexR * 6.2
    );
    cavityGrad.addColorStop(0, '#892E54');
    cavityGrad.addColorStop(0.65, '#B44574');
    cavityGrad.addColorStop(1, '#CC5A8B');

    ctx.beginPath();
    innerPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = cavityGrad;
    ctx.fill();

    // Inner back vertical walls of the white frame (visible inside the top half of cavity)
    this._drawQuad(ctx, innerPts[3], innerPts[4], rimH * 0.72, '#D7DCE8');
    this._drawQuad(ctx, innerPts[4], innerPts[5], rimH * 0.72, '#C8CFE0');

    // Back-right pink sticker accent on white frame (matching box photo!)
    this._drawFrameSticker(ctx, outerPts[4], outerPts[5], innerPts[4], innerPts[5], 'MINI TRAP');
  }

  _drawFrameFrontRim(ctx) {
    const outerPts = this._frameVertices(7.42, 0);
    const innerPts = this._frameVertices(6.46, 0);
    const rimH = this.blockH * 1.15;

    // Front top-lip strips covering any falling block/puppy passing beneath the front rim
    const drawStrip = (oA, oB, iB, iA, color) => {
      ctx.beginPath();
      ctx.moveTo(oA.x, oA.y);
      ctx.lineTo(oB.x, oB.y);
      ctx.lineTo(iB.x, iB.y);
      ctx.lineTo(iA.x, iA.y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#DCE2EE';
      ctx.stroke();
    };

    // Front-left lip (vertex 2 -> 1), front-right lip (vertex 1 -> 0)
    drawStrip(outerPts[2], outerPts[1], innerPts[1], innerPts[2], '#F8F9FC');
    drawStrip(outerPts[1], outerPts[0], innerPts[0], innerPts[1], '#F1F3F8');

    // Outer extruded 3D front walls of white frame
    this._drawQuad(ctx, outerPts[1], outerPts[2], rimH, '#E1E6F0');
    this._drawQuad(ctx, outerPts[0], outerPts[1], rimH, '#CFD6E4');

    // Crisp rim outline highlights
    ctx.beginPath();
    ctx.moveTo(outerPts[2].x, outerPts[2].y);
    ctx.lineTo(outerPts[1].x, outerPts[1].y);
    ctx.lineTo(outerPts[0].x, outerPts[0].y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.stroke();

    // Front-left pink sticker ("MINI TRAP GAME") matching box photo!
    this._drawFrameSticker(ctx, outerPts[2], outerPts[1], innerPts[2], innerPts[1], 'MINI TRAP GAME');
  }

  _drawFrameSticker(ctx, oA, oB, iA, iB, text) {
    const midOuterX = (oA.x + oB.x) / 2;
    const midOuterY = (oA.y + oB.y) / 2;
    const midInnerX = (iA.x + iB.x) / 2;
    const midInnerY = (iA.y + iB.y) / 2;
    const cx = (midOuterX + midInnerX) / 2;
    const cy = (midOuterY + midInnerY) / 2;
    const angle = Math.atan2(oB.y - oA.y, oB.x - oA.x);
    const len = Math.hypot(oB.x - oA.x, oB.y - oA.y) * 0.56;
    const thick = Math.max(8, this.hexR * 0.32);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Pink capsule sticker
    const r = thick / 2;
    ctx.beginPath();
    ctx.roundRect(-len / 2, -thick / 2, len, thick, r);
    const grad = ctx.createLinearGradient(-len / 2, 0, len / 2, 0);
    grad.addColorStop(0, '#F05996');
    grad.addColorStop(1, '#FF88B9');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.max(7, Math.round(thick * 0.64))}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0.5);

    ctx.restore();
  }

  _drawQuad(ctx, pA, pB, height, fill) {
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.lineTo(pB.x, pB.y + height);
    ctx.lineTo(pA.x, pA.y + height);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  _drawHexBlock(ctx, cell, now) {
    const pt = this.hexToScreen(cell.x, cell.y);
    const pal = PALETTE[cell.color];
    const isHovered = this.hoveredKey === cell.key && this.interactive;
    const isValid = this.validKeys.has(cell.key) && this.interactive;
    const stress = this.stabilityInfo.blockStress?.get(cell.key) || 0;

    let ox = 0;
    let oy = 0;

    // Subtle wobble for stressed blocks when danger hint is ON
    if (this.wobbleEnabled && stress > 0.45) {
      const amp = cell.isCenter
        ? (stress > 0.6 ? 2.2 : 1.0)
        : (stress > 0.75 ? 1.15 : 0.45);
      const speed = cell.isCenter ? 0.022 : 0.017;
      ox = Math.sin(now * speed + cell.q * 2.1 + cell.r * 3.7) * amp;
      oy = Math.cos(now * speed * 1.1 + cell.r * 1.9) * (amp * 0.45);
    }

    // Hover lift for valid clickable blocks
    if (isHovered && isValid) {
      oy -= 4.5;
    }

    const r = this.hexR * 0.94;
    const h = this.blockH;
    const cx = pt.x + ox;
    const cy = pt.y + oy;
    const topPts = this._hexVertices(cx, cy, r);

    // 3 visible extruded front walls of flat-top hex:
    // vertices: 0(0° right), 1(60° bot-right), 2(120° bot-left), 3(180° left), 4(240° top-left), 5(300° top-right)
    this._drawQuad(ctx, topPts[2], topPts[3], h, pal.wallLeft);
    this._drawQuad(ctx, topPts[1], topPts[2], h, pal.wallMid);
    this._drawQuad(ctx, topPts[0], topPts[1], h, pal.wallRight);

    // Subtle vertical edge creases on walls
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 1;
    [1, 2].forEach((idx) => {
      ctx.beginPath();
      ctx.moveTo(topPts[idx].x, topPts[idx].y);
      ctx.lineTo(topPts[idx].x, topPts[idx].y + h);
      ctx.stroke();
    });

    // Top face fill with soft studio gradient
    const topGrad = ctx.createLinearGradient(cx - r, cy - r * TILT_Y, cx + r, cy + r * TILT_Y);
    topGrad.addColorStop(0, pal.topLight);
    topGrad.addColorStop(1, pal.topDark);

    ctx.beginPath();
    topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = topGrad;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = isHovered && isValid ? '#FF2E88' : pal.stroke;
    ctx.stroke();

    // Molded inset inner hexagon bevel (signature detail from the physical toy!)
    const innerPts = this._hexVertices(cx, cy, r * 0.72);
    ctx.beginPath();
    innerPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = pal.bevel;
    ctx.stroke();

    // Inner top specular rim
    ctx.beginPath();
    ctx.moveTo(innerPts[3].x, innerPts[3].y);
    ctx.lineTo(innerPts[4].x, innerPts[4].y);
    ctx.lineTo(innerPts[5].x, innerPts[5].y);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.stroke();

    // Valid target subtle glow & hover feedback
    if (isValid) {
      if (isHovered) {
        ctx.beginPath();
        topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 46, 136, 0.14)';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#FF2E88';
        ctx.stroke();
      } else {
        const pulse = 0.22 + 0.16 * Math.sin(now * 0.005);
        ctx.beginPath();
        innerPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = cell.color === 'pink'
          ? `rgba(255, 255, 255, ${pulse + 0.25})`
          : `rgba(236, 72, 153, ${pulse + 0.15})`;
        ctx.stroke();
      }
    } else if (this.interactive && this.validKeys.size > 0 && !cell.isCenter) {
      // Gently tone down non-matching color blocks so required color stands out
      ctx.beginPath();
      topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
    }
  }

  _drawFallingBlocks(ctx, now) {
    for (const fb of this.fallingBlocks) {
      if (now < fb.startAt) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fb.alpha);
      ctx.translate(fb.x, fb.y);
      ctx.rotate(fb.rot);

      const pal = PALETTE[fb.color];
      const r = this.hexR * 0.9;
      const h = this.blockH * 0.85;
      const topPts = this._hexVertices(0, 0, r);

      this._drawQuad(ctx, topPts[2], topPts[3], h, pal.wallLeft);
      this._drawQuad(ctx, topPts[1], topPts[2], h, pal.wallMid);
      this._drawQuad(ctx, topPts[0], topPts[1], h, pal.wallRight);

      ctx.beginPath();
      topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = pal.topLight;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = pal.stroke;
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Original floppy-eared white cloud-puppy standing on center hex (0,0) */
  _drawPuppy(ctx, now) {
    const centerPt = this.hexToScreen(0, 0);
    const status = this.stabilityInfo.status || 'safe';
    const scale = this.hexR / 34;

    const idleBounce = this.puppyState.mode === 'standing'
      ? Math.sin(now * 0.0055) * 2.2
      : 0;
    const bumpHop = Math.sin(this.puppyState.blockedBump * Math.PI) * 14;
    const panicJitterX = (this.puppyState.mode === 'standing' && status === 'danger' && this.wobbleEnabled)
      ? Math.sin(now * 0.045) * 2.6
      : 0;

    const px = centerPt.x + panicJitterX;
    const py = centerPt.y + this.puppyState.yOffset - idleBounce - bumpHop;

    ctx.save();
    ctx.translate(px, py);

    // Contact shadow on center hex when standing
    if (this.puppyState.mode === 'standing') {
      ctx.beginPath();
      ctx.ellipse(0, 4 + idleBounce * 0.5, 20 * scale, 9 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(130, 56, 94, 0.22)';
      ctx.fill();
    }

    ctx.rotate(this.puppyState.rotation);
    ctx.scale(scale, scale);

    const earFlap = this.puppyState.mode === 'falling'
      ? Math.sin(now * 0.04) * 0.55 - 0.5
      : status === 'danger'
        ? Math.sin(now * 0.025) * 0.18 - 0.12
        : Math.sin(now * 0.0045) * 0.06;

    // Feet
    ctx.fillStyle = '#E6ECF5';
    ctx.strokeStyle = '#9AA7BD';
    ctx.lineWidth = 2;
    [-9, 9].forEach((fx) => {
      ctx.beginPath();
      ctx.ellipse(fx, -4, 7.5, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Little arms (raised when panicking or falling!)
    const armAngle = (status === 'danger' || this.puppyState.mode === 'falling') ? -0.85 : 0.35;
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(side * 15, -22);
      ctx.rotate(side * armAngle);
      ctx.beginPath();
      ctx.ellipse(side * 4, 0, 7, 4.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Chubby white body
    const bodyGrad = ctx.createRadialGradient(-5, -25, 3, 0, -20, 22);
    bodyGrad.addColorStop(0, '#FFFFFF');
    bodyGrad.addColorStop(0.75, '#F2F5FA');
    bodyGrad.addColorStop(1, '#DCE2EE');
    ctx.beginPath();
    ctx.ellipse(0, -18, 16, 15, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.stroke();

    // Long floppy cloud ears (left & right)
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(side * 20, -45);
      ctx.rotate(side * (0.28 + earFlap));
      const earGrad = ctx.createLinearGradient(0, -10, side * 34, 14);
      earGrad.addColorStop(0, '#FFFFFF');
      earGrad.addColorStop(1, '#E3E9F4');
      ctx.beginPath();
      ctx.ellipse(side * 18, 4, 22, 10.5, side * 0.12, 0, Math.PI * 2);
      ctx.fillStyle = earGrad;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Big adorable round head
    const headGrad = ctx.createRadialGradient(-7, -54, 4, 0, -45, 29);
    headGrad.addColorStop(0, '#FFFFFF');
    headGrad.addColorStop(0.72, '#F7F9FC');
    headGrad.addColorStop(1, '#DFE5F2');
    ctx.beginPath();
    ctx.ellipse(0, -45, 25, 20.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = headGrad;
    ctx.fill();
    ctx.stroke();

    // Rosy pink cheeks
    ctx.fillStyle = 'rgba(255, 114, 171, 0.58)';
    [-14.5, 14.5].forEach((cxOff) => {
      ctx.beginPath();
      ctx.ellipse(cxOff, -40, 5.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Eyes (expression changes by stability & state!)
    if (this.puppyState.mode === 'falling') {
      // Comic > < squeezed eyes
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      // Left >
      ctx.beginPath();
      ctx.moveTo(-13, -50);
      ctx.lineTo(-7.5, -46.5);
      ctx.lineTo(-13, -43);
      ctx.stroke();
      // Right <
      ctx.beginPath();
      ctx.moveTo(13, -50);
      ctx.lineTo(7.5, -46.5);
      ctx.lineTo(13, -43);
      ctx.stroke();
    } else {
      // Bright sky-blue oval eyes
      [-10.5, 10.5].forEach((ex) => {
        ctx.beginPath();
        ctx.ellipse(ex, -46.5, 3.6, status === 'danger' ? 4.8 : 4.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#38A3E8';
        ctx.fill();
        // Catchlight
        ctx.beginPath();
        ctx.arc(ex - 1.1, -48.2, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      });
    }

    // Mouth
    if (this.puppyState.mode === 'falling' || status === 'danger') {
      // Surprised 'o' mouth
      ctx.beginPath();
      ctx.ellipse(0, -40.5, 3.8, 4.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FF7EA8';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#8B5A76';
      ctx.stroke();
    } else if (status === 'warning') {
      // Tiny wavy nervous mouth
      ctx.beginPath();
      ctx.moveTo(-4, -41);
      ctx.quadraticCurveTo(-2, -39, 0, -41);
      ctx.quadraticCurveTo(2, -39, 4, -41);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#7A657A';
      ctx.stroke();
    } else {
      // Happy cheerful open smile
      ctx.beginPath();
      ctx.moveTo(-4.5, -42.5);
      ctx.quadraticCurveTo(0, -35.5, 4.5, -42.5);
      ctx.closePath();
      ctx.fillStyle = '#FF7EA8';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#7A657A';
      ctx.stroke();
    }

    // Animated blue sweat drop when in danger
    if (this.puppyState.mode === 'standing' && status === 'danger') {
      const dropY = -58 + ((now * 0.015) % 8);
      ctx.beginPath();
      ctx.moveTo(19, dropY - 6);
      ctx.quadraticCurveTo(23.5, dropY + 1, 19, dropY + 4);
      ctx.quadraticCurveTo(14.5, dropY + 1, 19, dropY - 6);
      ctx.fillStyle = '#60C5FF';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawSparks(ctx) {
    for (const sp of this.impactSparks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * sp.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawHammer(ctx, now) {
    // Active strike swing animation
    if (this.hammerAnim) {
      const elapsed = now - this.hammerAnim.startTime;
      const p = Math.min(1, elapsed / this.hammerAnim.duration);
      let angle;
      let yLift = 0;

      if (p < 0.30) {
        // Wind-up backswing
        const k = p / 0.30;
        angle = 0.25 + k * 0.55;
        yLift = -18 - k * 14;
      } else if (p < 0.52) {
        // Fast snappy strike down!
        const k = (p - 0.30) / 0.22;
        angle = 0.80 - k * 1.18;
        yLift = -32 + k * 34;
      } else {
        // Elastic rebound & fade out
        const k = (p - 0.52) / 0.48;
        angle = -0.38 + Math.sin(k * Math.PI) * 0.42;
        yLift = 2 - k * 24;
      }

      const alpha = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;

      // Draw comic impact burst lines right at strike frame (just like the box photo!)
      if (p >= 0.44 && p <= 0.72) {
        this._drawImpactBurst(ctx, this.hammerAnim.x, this.hammerAnim.y - 4, (p - 0.44) / 0.28);
      }

      this._renderToyHammerSprite(ctx, this.hammerAnim.x + 12, this.hammerAnim.y + yLift - 8, angle, alpha);
      return;
    }

    // Hover preview hammer poised over valid target block
    if (this.interactive && this.hoveredKey && this.validKeys.has(this.hoveredKey) && this.board) {
      const cell = this.board.get(this.hoveredKey);
      if (cell && cell.standing) {
        const pt = this.hexToScreen(cell.x, cell.y);
        const bob = Math.sin(now * 0.008) * 4;
        this._renderToyHammerSprite(ctx, pt.x + 22, pt.y - 24 + bob, 0.36, 0.92);
      }
    }
  }

  _drawImpactBurst(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';

    const rays = 7;
    for (let i = 0; i < rays; i++) {
      const a = -Math.PI + (Math.PI / (rays - 1)) * i;
      const r0 = 14 + t * 10;
      const r1 = 26 + t * 18;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.7);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.7);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Draw the iconic hot-pink plastic toy mallet from the photo */
  _renderToyHammerSprite(ctx, pivotX, pivotY, angle, alpha = 1) {
    const s = this.hexR / 36;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pivotX, pivotY);
    ctx.scale(s, s);
    ctx.rotate(angle);

    // Handle extending up-right
    const handleGrad = ctx.createLinearGradient(0, -6, 95, 6);
    handleGrad.addColorStop(0, '#F05A97');
    handleGrad.addColorStop(0.5, '#FF8BBC');
    handleGrad.addColorStop(1, '#D93B7B');

    ctx.beginPath();
    ctx.roundRect(0, -6, 92, 12, 6);
    ctx.fillStyle = handleGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Mallet head (angled ice-pick back + flat hammer face front, matching the box photo!)
    const headGrad = ctx.createLinearGradient(-16, -24, 22, 22);
    headGrad.addColorStop(0, '#FFA3C8');
    headGrad.addColorStop(0.5, '#EC508F');
    headGrad.addColorStop(1, '#C6306C');

    ctx.beginPath();
    ctx.moveTo(-18, -14);
    ctx.lineTo(14, -14);
    ctx.lineTo(22, -34); // pointed pick tail
    ctx.lineTo(6, -28);
    ctx.lineTo(-14, -22);
    ctx.lineTo(-22, 16); // flat striking face
    ctx.lineTo(12, 20);
    ctx.lineTo(14, -14);
    ctx.closePath();
    ctx.fillStyle = headGrad;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Cute white sticker badge on hammer head
    ctx.beginPath();
    ctx.roundRect(-10, -8, 18, 16, 4);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.fillStyle = '#EC508F';
    ctx.beginPath();
    ctx.arc(-1, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
