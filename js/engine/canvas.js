import { GRID, MIN_SCALE, MAX_SCALE } from '../state/defaults.js';
import { clamp, isMobile } from '../core/types.js';

export class CanvasController {
  constructor(canvasEl, wrapEl, dockEl, store) {
    this.canvas = canvasEl;
    this.wrap = wrapEl;
    this.dock = dockEl;
    this.store = store;
    this.ctx = canvasEl.getContext('2d');
    this.dpr = window.devicePixelRatio || 1;
    this.tween = 0;
    this.raf = 0;
    this.loopActive = false;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;

    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.wrap);
    new ResizeObserver(() => this.wrap.style.setProperty('--dock-h', (this.dock?.offsetHeight || 90) + 'px')).observe(this.dock);
  }

  W() { return this.canvas.clientWidth; }
  H() { return this.canvas.clientHeight; }

  worldToScreen(wx, wy) {
    const s = this.store.state;
    return {
      x: wx * GRID * s.scale + s.offsetX,
      y: wy * GRID * s.scale + s.offsetY
    };
  }

  screenToWorld(sx, sy) {
    const s = this.store.state;
    return {
      x: (sx - s.offsetX) / (GRID * s.scale),
      y: (sy - s.offsetY) / (GRID * s.scale)
    };
  }

  nodeRadius(sk) {
    return ([34, 26, 24, 22, 28][sk.tier] || 26) * this.store.state.scale;
  }

  visibleH() {
    return isMobile() && this.dock?.dataset.open === 'true'
      ? Math.max(120, this.H() - this.dock.offsetHeight)
      : this.H();
  }

  resize() {
    const w = this.W();
    const h = this.H();
    if (w < 10 || h < 10) return;
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    const s = this.store.state;
    if (s.offsetX === 0 && s.offsetY === 0) {
      s.offsetX = w / 2;
      s.offsetY = h / 2;
    }
    this.requestRender();
  }

  requestRender() {
    if (!this.raf) {
      this.raf = requestAnimationFrame((now) => {
        this.raf = 0;
        const keepRunning = this.renderCallback?.(now);
        if (keepRunning && !document.hidden && !this.reducedMotion) {
          this.requestRender();
        }
      });
    }
  }

  animateView(tx, ty, ts, ms = 320) {
    cancelAnimationFrame(this.tween);
    const s = this.store.state;
    const x0 = s.offsetX, y0 = s.offsetY, s0 = s.scale, t0 = performance.now();
    if (this.reducedMotion || ms <= 0) {
      s.scale = ts;
      s.offsetX = tx;
      s.offsetY = ty;
      this.requestRender();
      this.store.scheduleSave();
      return;
    }
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      s.scale = s0 + (ts - s0) * e;
      s.offsetX = x0 + (tx - x0) * e;
      s.offsetY = y0 + (ty - y0) * e;
      this.requestRender();
      if (k < 1) this.tween = requestAnimationFrame(step);
      else this.store.scheduleSave();
    };
    this.tween = requestAnimationFrame(step);
  }

  centerOn(sk, scale = Math.max(this.store.state.scale, 0.85)) {
    if (!sk) return;
    const targetScale = clamp(scale, MIN_SCALE, MAX_SCALE);
    this.animateView(
      this.W() / 2 - sk.x * GRID * targetScale,
      this.visibleH() / 2 - sk.y * GRID * targetScale,
      targetScale,
      360
    );
  }

  ensureVisible(sk) {
    if (!sk) return;
    const p = this.worldToScreen(sk.x, sk.y);
    const vh = this.visibleH(), m = 70;
    if (p.x < m || p.x > this.W() - m || p.y < m + 40 || p.y > vh - m) {
      this.centerOn(sk, this.store.state.scale);
    }
  }

  fitAll(ms = 340) {
    if (this.W() < 10 || this.H() < 10) return;
    let t;
    if (this.store.state.clusterView) {
      const clusterTasks = this.store.state.tasks.filter(x => x.id !== 'root' && x.cat === this.store.state.clusterView);
      t = clusterTasks.length ? clusterTasks : this.store.state.tasks.filter(x => x.id === 'root');
    } else {
      t = this.store.state.tasks;
    }
    if (!t.length) return;
    const mobile = isMobile();
    const xs = t.map(a => a.x), ys = t.map(a => a.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const padL = mobile ? 58 : 80;
    const padR = mobile ? 76 : 80;
    const topSafe = this.store.state.clusterView ? (mobile ? 110 : 68) : (mobile ? 62 : 60);
    const botSafe = mobile ? 148 : 64;
    const vw = Math.max(120, this.W() - padL - padR);
    const vh = Math.max(120, this.visibleH() - topSafe - botSafe);
    const spanX = Math.max(2.2, (maxX - minX) * GRID);
    const spanY = Math.max(2.2, (maxY - minY) * GRID);
    const s = clamp(Math.min(vw / spanX, vh / spanY), MIN_SCALE, mobile ? 1.1 : 1.25);
    this.animateView(
      padL + vw / 2 - (minX + maxX) / 2 * GRID * s,
      topSafe + vh / 2 - (minY + maxY) / 2 * GRID * s,
      s,
      ms
    );
  }

  zoomAt(mx, my, factor) {
    const s = this.store.state;
    const ns = clamp(s.scale * factor, MIN_SCALE, MAX_SCALE), k = ns / s.scale;
    s.offsetX = mx - (mx - s.offsetX) * k;
    s.offsetY = my - (my - s.offsetY) * k;
    s.scale = ns;
    this.requestRender();
    this.store.scheduleSave();
  }
}
