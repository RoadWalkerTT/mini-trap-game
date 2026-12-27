/**
 * Shared High-DPI Canvas Stage Helper with clean mount/unmount lifecycle.
 * Prevents RAF leaks or duplicate pointer/resize listeners when switching games.
 */

export const PLAYER_HEX_COLORS = ['#EC4899', '#3B82F6', '#10B981', '#F59E0B'];

export class CanvasStageHost {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = handlers;

    this.width = 720;
    this.height = 500;
    this.rafId = null;
    this.mounted = false;
    this.resizeObserver = null;
    this._boundListeners = [];
    this._timers = new Set();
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

    if (this.handlers.onPointerMove) {
      const moveTarget = this.handlers.trackPointerGlobally ? window : this.canvas;
      this._on(moveTarget, 'pointermove', (e) => this.handlers.onPointerMove(toLocal(e)));
    }
    if (this.handlers.onPointerLeave) {
      this._on(this.canvas, 'pointerleave', () => this.handlers.onPointerLeave());
    }
    if (this.handlers.onPointerDown) {
      this._on(this.canvas, 'pointerdown', (e) => this.handlers.onPointerDown(toLocal(e)));
    }
    if (this.handlers.onPointerUp) {
      this._on(window, 'pointerup', (e) => this.handlers.onPointerUp(toLocal(e)));
    }

    this.resize();

    let prev = performance.now();
    const tick = (now) => {
      if (!this.mounted) return;
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (this.handlers.onUpdate) this.handlers.onUpdate(dt, now);
      if (this.handlers.onDraw) this.handlers.onDraw(this.ctx, now, this.width, this.height);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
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
    this.canvas.style.cursor = 'default';
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect?.width || 720));
    const cssH = Math.max(360, Math.min(540, Math.floor(cssW * 0.72)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssW;
    this.height = cssH;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _on(target, event, fn) {
    target.addEventListener(event, fn);
    this._boundListeners.push([target, event, fn]);
  }
}
