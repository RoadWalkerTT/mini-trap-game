/**
 * Mini Trap Game — Interactive Tactile Toy Spinner Wheel
 * 6 colorful wedges with mini hexagonal block icons & pink toy-hammer pointer.
 */

export const SPINNER_WEDGES = [
  {
    id: 'pink-white',
    label: '粉紅 + 白色',
    shortLabel: '粉 + 白',
    description: '依序敲掉 1 塊粉紅與 1 塊白色冰塊',
    quota: ['pink', 'white'],
    bg: '#3B82F6',
    bgLight: '#60A5FA',
    icon: 'both',
  },
  {
    id: 'white-1',
    label: '白色 ×1',
    shortLabel: '白 ×1',
    description: '敲掉 1 塊白色冰塊',
    quota: ['white'],
    bg: '#E11D6D',
    bgLight: '#F43F8C',
    icon: 'white',
  },
  {
    id: 'skip',
    label: '幸運跳過',
    shortLabel: 'PASS',
    description: '安全過關！本回合免敲冰塊',
    quota: [],
    bg: '#10B981',
    bgLight: '#34D399',
    icon: 'skip',
  },
  {
    id: 'pink-1',
    label: '粉紅 ×1',
    shortLabel: '粉 ×1',
    description: '敲掉 1 塊粉紅冰塊',
    quota: ['pink'],
    bg: '#F59E0B',
    bgLight: '#FBBF24',
    icon: 'pink',
  },
  {
    id: 'any-1',
    label: '任選 ×1',
    shortLabel: '任選',
    description: '自由挑選 1 塊粉紅或白色冰塊敲掉',
    quota: ['any'],
    bg: '#8B5CF6',
    bgLight: '#A78BFA',
    icon: 'any',
  },
  {
    id: 'any-1-alt',
    label: '任選 ×1',
    shortLabel: '任選',
    description: '自由挑選 1 塊粉紅或白色冰塊敲掉',
    quota: ['any'],
    bg: '#F97316',
    bgLight: '#FB923C',
    icon: 'any',
  },
];

export class ToySpinner {
  constructor(canvas, { onTick, onResult } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onTick = onTick || (() => {});
    this.onResult = onResult || (() => {});

    this.angle = -Math.PI / 2; // Pointer angle in radians
    this.spinning = false;
    this.highlightIndex = -1;
    this.rafId = null;

    this._resize();
    this.draw();
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 210;
    this.logicalSize = size;
    this.canvas.width = size * dpr;
    this.canvas.height = size * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Spin the pink hammer pointer with realistic deceleration and tick sounds */
  spin() {
    if (this.spinning) return false;
    this.spinning = true;
    this.highlightIndex = -1;

    const count = SPINNER_WEDGES.length;
    const sliceAngle = (Math.PI * 2) / count;
    const targetIndex = Math.floor(Math.random() * count);

    // Center angle of chosen wedge (wedge 0 starts at -PI/2)
    const wedgeCenter = -Math.PI / 2 + targetIndex * sliceAngle + sliceAngle / 2;
    const jitter = (Math.random() - 0.5) * sliceAngle * 0.58;
    const fullSpins = (5 + Math.floor(Math.random() * 3)) * Math.PI * 2;

    const startAngle = this.angle;
    const normalizedStart = ((startAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const desiredMod = ((wedgeCenter + jitter) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    let deltaMod = desiredMod - normalizedStart;
    if (deltaMod <= 0) deltaMod += Math.PI * 2;

    const targetAngle = startAngle + fullSpins + deltaMod;
    const duration = 1850 + Math.random() * 350;
    const startTime = performance.now();

    let lastSector = this._sectorAt(startAngle);

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Quintic ease-out for satisfying heavy plastic toy spinner deceleration
      const eased = 1 - Math.pow(1 - t, 4.2);
      this.angle = startAngle + (targetAngle - startAngle) * eased;

      const currentSector = this._sectorAt(this.angle);
      if (currentSector !== lastSector) {
        lastSector = currentSector;
        this.onTick(1 - t);
      }

      this.draw();

      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.spinning = false;
        this.highlightIndex = targetIndex;
        this.draw();
        this.onResult(SPINNER_WEDGES[targetIndex], targetIndex);
      }
    };

    this.rafId = requestAnimationFrame(step);
    return true;
  }

  resetHighlight() {
    this.highlightIndex = -1;
    this.draw();
  }

  _sectorAt(angle) {
    const count = SPINNER_WEDGES.length;
    const slice = (Math.PI * 2) / count;
    const shifted = ((angle + Math.PI / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(shifted / slice) % count;
  }

  _drawMiniHex(ctx, cx, cy, r, fill, stroke) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }

  draw() {
    const ctx = this.ctx;
    const size = this.logicalSize;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size * 0.46;
    const wheelR = size * 0.385;

    ctx.clearRect(0, 0, size, size);

    // Drop shadow under physical wheel
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 6, outerR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(180, 62, 114, 0.22)';
    ctx.fill();
    ctx.restore();

    // Hot-pink 3D plastic outer rim
    const rimGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
    rimGrad.addColorStop(0, '#FF9EC4');
    rimGrad.addColorStop(0.5, '#EC5B96');
    rimGrad.addColorStop(1, '#C93874');
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Inner recessed white groove
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR + 3, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF5F9';
    ctx.fill();

    // 6 colorful wedges
    const count = SPINNER_WEDGES.length;
    const slice = (Math.PI * 2) / count;

    SPINNER_WEDGES.forEach((wedge, i) => {
      const a0 = -Math.PI / 2 + i * slice;
      const a1 = a0 + slice;
      const mid = (a0 + a1) / 2;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelR, a0, a1);
      ctx.closePath();

      const wGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, wheelR);
      wGrad.addColorStop(0, wedge.bgLight);
      wGrad.addColorStop(1, wedge.bg);
      ctx.fillStyle = wGrad;
      ctx.fill();

      // Highlight glow on winning wedge
      if (i === this.highlightIndex) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.fill();
      }

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Icon inside each wedge
      const iconR = wheelR * 0.62;
      const ix = cx + Math.cos(mid) * iconR;
      const iy = cy + Math.sin(mid) * iconR;

      if (wedge.icon === 'pink') {
        this._drawMiniHex(ctx, ix, iy, 11.5, '#FFA8CA', '#FFFFFF');
      } else if (wedge.icon === 'white') {
        this._drawMiniHex(ctx, ix, iy, 11.5, '#FFFFFF', '#D1D5DB');
      } else if (wedge.icon === 'both') {
        this._drawMiniHex(ctx, ix - 7, iy - 3, 8.5, '#FFA8CA', '#FFFFFF');
        this._drawMiniHex(ctx, ix + 7, iy + 5, 8.5, '#FFFFFF', '#D1D5DB');
      } else if (wedge.icon === 'any') {
        this._drawMiniHex(ctx, ix, iy, 11.5, '#FFF0F6', '#FFFFFF');
        ctx.fillStyle = '#7C3AED';
        ctx.font = '800 12px ui-rounded, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', ix, iy + 0.5);
      } else if (wedge.icon === 'skip') {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 10.5px ui-rounded, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PASS', ix, iy + 0.5);
      }

      ctx.restore();
    });

    // Rim pegs around circumference
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + i * slice;
      const px = cx + Math.cos(a) * (wheelR + 1.5);
      const py = cy + Math.sin(a) * (wheelR + 1.5);
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }

    // Spinning Pink Toy-Hammer Pointer
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.angle);

    // Pointer shadow
    ctx.save();
    ctx.translate(0, 3);
    ctx.fillStyle = 'rgba(130, 30, 74, 0.30)';
    this._tracePointerPath(ctx);
    ctx.fill();
    ctx.restore();

    // Main pink arrow-hammer body
    const pGrad = ctx.createLinearGradient(-34, -14, 52, 14);
    pGrad.addColorStop(0, '#FF9FC6');
    pGrad.addColorStop(0.55, '#F25A98');
    pGrad.addColorStop(1, '#D83B7B');
    this._tracePointerPath(ctx);
    ctx.fillStyle = pGrad;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Glossy hub cap
    const hubGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 14);
    hubGrad.addColorStop(0, '#FFD4E6');
    hubGrad.addColorStop(0.6, '#F4629D');
    hubGrad.addColorStop(1, '#C63570');
    ctx.beginPath();
    ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Center gloss dot
    ctx.beginPath();
    ctx.arc(-4, -4, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fill();

    ctx.restore();
  }

  _tracePointerPath(ctx) {
    ctx.beginPath();
    // Pointed tip facing +X (angle 0)
    ctx.moveTo(56, 0);
    ctx.lineTo(35, -13);
    ctx.lineTo(35, -5.5);
    ctx.lineTo(-26, -5.5);
    ctx.lineTo(-34, -11);
    ctx.lineTo(-38, -7);
    ctx.lineTo(-38, 7);
    ctx.lineTo(-34, 11);
    ctx.lineTo(-26, 5.5);
    ctx.lineTo(35, 5.5);
    ctx.lineTo(35, 13);
    ctx.closePath();
  }
}
