/**
 * Shared High-DPI 2.5D Canvas Stage Helper with clean mount/unmount lifecycle.
 * 3D Web Experience Optimizations:
 * - Adaptive Mobile DPR cap (<= 1.5 on coarse/mobile screens, <= 2 on desktop)
 * - Automatic RAF pause when tab is backgrounded (`visibilitychange`)
 * - Smooth spring-damped desktop pointer parallax (`camX`, `camY`), auto-disabled on touch/reduced-motion
 * - Scroll-safe `touch-action` (`pan-y` by default for tap games; `none` only for drag games like ICECOOL)
 * - Managed timeout scheduler (`schedule` / `clearTimers`) preventing cross-game stale callbacks
 */

export const PLAYER_HEX_COLORS = ['#EC4899', '#3B82F6', '#10B981', '#F59E0B'];

export function getOptimalDpr() {
  const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const isCoarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const isNarrow = typeof window !== 'undefined' && (window.innerWidth || 1024) <= 768;
  const cap = isCoarse || isNarrow ? 1.5 : 2;
  return Math.min(raw, cap);
}

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export class CanvasStageHost {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = handlers;

    this.width = 720;
    this.height = 500;
    this.rafId = null;
    this.mounted = false;
    this.paused = false;
    this.resizeObserver = null;
    this._boundListeners = [];
    this._timers = new Set();

    // Smooth 2.5D camera parallax offset (-1..+1), desktop hover only
    this.camX = 0;
    this.camY = 0;
    this._targetCamX = 0;
    this._targetCamY = 0;
  }

  schedule(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      if (this.mounted) fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  clearTimers() {
    for (const id of this._timers) {
      clearTimeout(id);
    }
    this._timers.clear();
  }

  mount() {
    if (this.mounted) return;
    this.mounted = true;
    this.paused = typeof document !== 'undefined' && Boolean(document.hidden);

    // Prevent blocking mobile page scroll on tap-only games; lock touch only for drag games
    if (this.canvas.style) {
      this.canvas.style.touchAction = this.handlers.touchAction || 'pan-y';
    }

    let resizeRaf = null;
    const scheduleResize = () => {
      if (resizeRaf !== null) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = null;
        if (this.mounted) this.resize();
      });
    };

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(scheduleResize);
      this.resizeObserver.observe(this.canvas.parentElement);
    } else {
      this._on(window, 'resize', scheduleResize);
    }

    const toLocal = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        pointerType: e.pointerType || 'mouse',
        rawEvent: e,
      };
    };

    const moveTarget = this.handlers.trackPointerGlobally ? window : this.canvas;
    this._on(moveTarget, 'pointermove', (e) => {
      const local = toLocal(e);
      if (local.pointerType !== 'touch' && !prefersReducedMotion()) {
        this._targetCamX = Math.max(-1, Math.min(1, (local.x / Math.max(1, this.width) - 0.5) * 2));
        this._targetCamY = Math.max(-1, Math.min(1, (local.y / Math.max(1, this.height) - 0.5) * 2));
      }
      if (this.handlers.onPointerMove) this.handlers.onPointerMove(local);
    });

    this._on(this.canvas, 'pointerleave', () => {
      this._targetCamX = 0;
      this._targetCamY = 0;
      if (this.handlers.onPointerLeave) this.handlers.onPointerLeave();
    });

    if (this.handlers.onPointerDown) {
      this._on(this.canvas, 'pointerdown', (e) => this.handlers.onPointerDown(toLocal(e)));
    }
    if (this.handlers.onPointerUp) {
      this._on(window, 'pointerup', (e) => this.handlers.onPointerUp(toLocal(e)));
    }
    if (this.handlers.onKeyDown) {
      this._on(window, 'keydown', (e) => this.handlers.onKeyDown(e));
    }

    let prev = performance.now();
    const tick = (now) => {
      if (!this.mounted || this.paused) return;
      const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      prev = now;

      // Smoothly damp 2.5D studio camera parallax
      const damp = 1 - Math.pow(0.008, dt);
      this.camX += (this._targetCamX - this.camX) * damp;
      this.camY += (this._targetCamY - this.camY) * damp;

      if (this.handlers.onUpdate) this.handlers.onUpdate(dt, now);
      if (this.handlers.onDraw) this.handlers.onDraw(this.ctx, now, this.width, this.height);
      this.rafId = requestAnimationFrame(tick);
    };

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this._on(document, 'visibilitychange', () => {
        if (!this.mounted) return;
        this.paused = Boolean(document.hidden);
        if (this.paused) {
          if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
          }
        } else if (this.rafId === null) {
          prev = performance.now();
          this.rafId = requestAnimationFrame(tick);
        }
      });
    }

    this.resize();
    if (!this.paused) {
      this.rafId = requestAnimationFrame(tick);
    }
  }

  unmount() {
    this.mounted = false;
    this.clearTimers();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    for (const [target, event, fn] of this._boundListeners) {
      target.removeEventListener(event, fn);
    }
    this._boundListeners = [];
    if (this.canvas.style) {
      this.canvas.style.cursor = 'default';
      this.canvas.style.touchAction = 'pan-y';
    }
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect?.width || 720));
    const cssH = Math.max(360, Math.min(540, Math.floor(cssW * 0.72)));
    const dpr = getOptimalDpr();

    this.width = cssW;
    this.height = cssH;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  _on(target, event, fn) {
    target.addEventListener(event, fn);
    this._boundListeners.push([target, event, fn]);
  }
}
