import { GRID } from '../state/defaults.js';
import { computeFogStatusMap, isConstellationOverview, getConstellationLayout } from '../core/fog.js';

export class InputController {
  constructor(canvasEl, canvasController, store, drawer, callbacks = {}) {
    this.canvas = canvasEl;
    this.cc = canvasController;
    this.store = store;
    this.drawer = drawer;
    this.cb = callbacks;

    this.ptrs = new Map();
    this.gesture = null;
    this.pinch = null;

    this.bindEvents();
  }

  nodeAt(cx, cy, type) {
    if (isConstellationOverview(this.store.state)) {
      const rect = this.canvas.getBoundingClientRect();
      const x = cx - rect.left, y = cy - rect.top;
      const { cx: rcx, cy: rcy, rootR } = getConstellationLayout(
        this.store.state, this.cc.W(), this.cc.H(),
        id => this.store.isLearned(id), id => this.store.isAvailable(id)
      );
      if (Math.hypot(x - rcx, y - rcy) < rootR + (type === 'mouse' ? 4 : 12)) {
        return this.store.skillMap.root || null;
      }
      return null;
    }
    const rect = this.canvas.getBoundingClientRect();
    const x = cx - rect.left, y = cy - rect.top;
    const pad = type === 'mouse' ? 4 : 14;
    const fogMap = computeFogStatusMap(this.store.state, id => this.store.isLearned(id), id => this.store.isAvailable(id));
    const visibleSet = this.store.state.clusterView
      ? new Set(this.store.state.tasks.filter(t => t.id === 'root' || t.cat === this.store.state.clusterView).map(t => t.id))
      : null;

    for (let i = this.store.state.tasks.length - 1; i >= 0; i--) {
      const sk = this.store.state.tasks[i];
      if (fogMap.get(sk.id) === 2) continue;
      if (visibleSet && !visibleSet.has(sk.id)) continue;
      const p = this.cc.worldToScreen(sk.x, sk.y);
      if (Math.hypot(x - p.x, y - p.y) < this.cc.nodeRadius(sk) + pad) return sk;
    }
    return null;
  }

  clusterAt(cx, cy) {
    if (!isConstellationOverview(this.store.state)) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = cx - rect.left, y = cy - rect.top;
    const { items } = getConstellationLayout(
      this.store.state, this.cc.W(), this.cc.H(),
      id => this.store.isLearned(id), id => this.store.isAvailable(id)
    );
    for (const cl of items) {
      if (Math.hypot(x - cl.sx, y - cl.sy) < cl.r + 18) return cl;
      // Also accept taps on the label pill directly beneath the sphere
      if (Math.abs(x - cl.sx) <= 58 && y >= cl.sy + cl.r && y <= cl.sy + cl.r + 44) return cl;
    }
    return null;
  }

  waypointAt(cx, cy) {
    const rect = this.canvas.getBoundingClientRect();
    const x = cx - rect.left, y = cy - rect.top;
    for (let i = this.drawer.waypointHits.length - 1; i >= 0; i--) {
      const wp = this.drawer.waypointHits[i];
      if (Math.abs(x - wp.x) <= wp.w / 2 && Math.abs(y - wp.y) <= wp.h / 2) return wp;
    }
    return null;
  }

  bindEvents() {
    this.canvas.addEventListener('pointerdown', e => {
      try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
      cancelAnimationFrame(this.cc.tween);
      this.cb.onHideTooltip?.();
      this.drawer.setHover(null, null, null);

      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, type: e.pointerType });
      if (this.ptrs.size === 1) {
        const hit = this.nodeAt(e.clientX, e.clientY, e.pointerType);
        this.gesture = {
          hit,
          moved: false,
          nodeId: this.store.state.editor.mode === 'move' && hit && hit.id !== 'root' ? hit.id : null,
          dragged: false
        };
        this.canvas.classList.add('grabbing');
      } else if (this.ptrs.size === 2) {
        const [a, b] = [...this.ptrs.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        this.gesture = { hit: null, moved: true, nodeId: null };
      }
    });

    this.canvas.addEventListener('pointermove', e => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse') {
          const hit = this.nodeAt(e.clientX, e.clientY, 'mouse');
          if (hit) {
            this.canvas.style.cursor = 'pointer';
            this.drawer.setHover(hit.id, null, null);
            this.cb.onShowNodeTooltip?.(hit, e.clientX, e.clientY);
          } else {
            const wp = this.waypointAt(e.clientX, e.clientY);
            if (wp && this.store.skillMap[wp.depId]) {
              this.canvas.style.cursor = 'pointer';
              this.drawer.setHover(null, null, wp.key);
              this.cb.onShowNodeTooltip?.(this.store.skillMap[wp.depId], e.clientX, e.clientY);
            } else {
              const cl = this.clusterAt(e.clientX, e.clientY);
              if (cl) {
                this.canvas.style.cursor = 'pointer';
                this.drawer.setHover(null, cl.id, null);
                this.cb.onShowClusterTooltip?.(cl, e.clientX, e.clientY);
              } else {
                this.canvas.style.cursor = 'grab';
                this.drawer.setHover(null, null, null);
                this.cb.onHideTooltip?.();
              }
            }
          }
        }
        return;
      }

      const rect = this.canvas.getBoundingClientRect();
      if (this.ptrs.size >= 2 && this.pinch) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...this.ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        this.store.state.offsetX += cx - this.pinch.cx;
        this.store.state.offsetY += cy - this.pinch.cy;
        this.cc.zoomAt(cx - rect.left, cy - rect.top, d / this.pinch.d);
        this.pinch = { d, cx, cy };
        return;
      }

      if (!this.gesture) return;
      if (!this.gesture.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > (p.type === 'mouse' ? 4 : 9)) {
        this.gesture.moved = true;
      }
      if (!this.gesture.moved) return;

      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;

      if (this.gesture.nodeId) {
        const sk = this.store.skillMap[this.gesture.nodeId];
        sk.x += dx / (GRID * this.store.state.scale);
        sk.y += dy / (GRID * this.store.state.scale);
        this.gesture.dragged = true;
      } else {
        this.store.state.offsetX += dx;
        this.store.state.offsetY += dy;
      }
      this.cc.requestRender();
    });

    const endPointer = e => {
      if (!this.ptrs.has(e.pointerId)) return;
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size === 1) {
        this.pinch = null;
        this.gesture = { hit: null, moved: true, nodeId: null };
        return;
      }
      if (this.ptrs.size > 0) return;

      this.canvas.classList.remove('grabbing');
      this.pinch = null;
      const g = this.gesture;
      this.gesture = null;
      if (!g) return;

      if (!g.moved && e.type === 'pointerup') {
        this.handleTap(g.hit, e.clientX, e.clientY);
      } else if (g.dragged) {
        this.store.state.tasks.forEach(t => { t.x = +t.x.toFixed(2); t.y = +t.y.toFixed(2); });
        this.store.scheduleSave();
      } else {
        this.store.scheduleSave();
      }
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse') {
        this.drawer.setHover(null, null, null);
        this.canvas.style.cursor = 'grab';
        this.cb.onHideTooltip?.();
      }
    });

    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      this.cc.zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });

    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
  }

  handleTap(hit, clientX, clientY) {
    // 1. Waypoint tag jump
    if (this.store.state.editor.mode === 'pan') {
      const wp = this.waypointAt(clientX, clientY);
      if (wp) {
        const dep = this.store.skillMap[wp.depId];
        if (dep) {
          if (this.store.state.clusterView && (dep.cat !== this.store.state.clusterView || dep.id === 'root')) {
            this.cb.onExitCluster?.(false);
          }
          this.store.state.selected = dep.id;
          this.cb.onRefreshUI?.();
          this.cb.onOpenDockNode?.();
          requestAnimationFrame(() => this.cc.centerOn(dep));
          this.cb.onShowToast?.(`Предыдущая задача: ${dep.name}`, 'success');
          return;
        }
      }
    }

    // 2. Cluster Bubble tap
    if (!this.store.state.clusterView && this.store.state.editor.mode === 'pan') {
      const cl = this.clusterAt(clientX, clientY);
      if (cl && !hit) {
        this.cb.onEnterCluster?.(cl.id);
        return;
      }
    }

    // 3. Link mode connecting
    const ed = this.store.state.editor;
    if (ed.mode === 'link') {
      if (!hit) {
        if (ed.pendingLinkFrom) {
          ed.pendingLinkFrom = null;
          this.cb.onShowToast?.('Выбор связи отменён', 'warning');
          this.cb.onRefreshUI?.();
        }
        return;
      }
      if (!ed.pendingLinkFrom) {
        ed.pendingLinkFrom = hit.id;
        this.store.state.selected = hit.id;
        this.cb.onRefreshUI?.();
        return;
      }
      if (ed.pendingLinkFrom === hit.id) {
        ed.pendingLinkFrom = null;
        this.cb.onRefreshUI?.();
        return;
      }
      const parent = ed.pendingLinkFrom;
      ed.pendingLinkFrom = null;
      this.cb.onAddDependency?.(parent, hit.id);
      return;
    }

    // 4. Select node
    this.store.state.selected = hit ? hit.id : null;
    this.cb.onRefreshUI?.();
    if (hit) {
      this.cb.onOpenDockNode?.();
      requestAnimationFrame(() => this.cc.ensureVisible(hit));
    }
  }
}
