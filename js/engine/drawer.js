import { GRID } from '../state/defaults.js';
import { alpha, shorten } from '../core/types.js';
import { computeFogStatusMap, isConstellationOverview, getConstellationLayout } from '../core/fog.js';

export class TreeDrawer {
  constructor(canvasController, store) {
    this.cc = canvasController;
    this.ctx = canvasController.ctx;
    this.store = store;
    this.waypointHits = [];
    this.hoveredNodeId = null;
    this.hoveredClusterId = null;
    this.hoveredWaypointKey = null;
    this.effects = []; // { x, y, color, label, start, duration, sparks: [...] }
    this.nodePopAnim = new Map(); // id -> { start, duration }
  }

  setHover(nodeId, clusterId, waypointKey) {
    const changed =
      this.hoveredNodeId !== nodeId ||
      this.hoveredClusterId !== clusterId ||
      this.hoveredWaypointKey !== waypointKey;
    this.hoveredNodeId = nodeId;
    this.hoveredClusterId = clusterId;
    this.hoveredWaypointKey = waypointKey;
    if (changed) this.cc.requestRender();
  }

  spawnBurst(sk, color, label = '') {
    if (!sk) return;
    const now = performance.now();
    const sparks = [];
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 0.55 + Math.random() * 0.85;
      sparks.push({ angle: a, speed: spd, size: 2 + Math.random() * 2.5 });
    }
    this.effects.push({
      wx: sk.x,
      wy: sk.y,
      color: color || '#c8971a',
      label,
      start: now,
      duration: 850,
      sparks
    });
    this.nodePopAnim.set(sk.id, { start: now, duration: 420 });
    this.cc.requestRender();
  }

  nodePath(sk, r) {
    const ctx = this.ctx;
    ctx.beginPath();
    if (sk.tier === 0 || sk.tier >= 4) {
      const sides = sk.tier === 0 ? 4 : 8;
      for (let i = 0; i < sides * 2; i++) {
        const a = (i / (sides * 2)) * Math.PI * 2 - Math.PI / (sides * 2);
        const rr = i % 2 === 0 ? r : r * 0.66;
        i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
    } else if (sk.tier === 3) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
        i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
    } else {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
  }

  render(theme, now = performance.now()) {
    const ctx = this.ctx;
    const w = this.cc.W(), h = this.cc.H(), s = this.store.state.scale;
    const C = theme;
    const reduced = this.cc.reducedMotion;
    const pulse = reduced ? 0.5 : (0.5 + 0.5 * Math.sin(now * 0.0032));
    this.waypointHits = [];

    ctx.setTransform(this.cc.dpr, 0, 0, this.cc.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Background Grid
    let sp = GRID * s;
    while (sp < 28) sp *= 2;
    ctx.fillStyle = C.border;
    const sx = ((this.store.state.offsetX % sp) + sp) % sp;
    const sy = ((this.store.state.offsetY % sp) + sp) % sp;
    for (let x = sx; x < w; x += sp) {
      for (let y = sy; y < h; y += sp) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    const isLearned = id => this.store.isLearned(id);
    const isAvailable = id => this.store.isAvailable(id);
    const inCluster = Boolean(this.store.state.clusterView);
    const overview = isConstellationOverview(this.store.state);

    // Clean Constellation Overview Mode (when zoomed out on root map)
    if (overview) {
      const { cx, cy, rootR, items } = getConstellationLayout(this.store.state, w, h, isLearned, isAvailable);
      const rootSk = this.store.skillMap.root;
      const rootCat = rootSk ? this.store.getCat(rootSk) : { icon: '✦', color: C.primary };
      let hasAvailCluster = false;

      // Constellation rays from center to each branch sphere
      items.forEach(cl => {
        const clr = cl.color || C.primary;
        const pct = cl.count > 0 ? cl.done / cl.count : 0;
        if (cl.avail > 0) hasAvailCluster = true;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cl.sx, cl.sy);
        ctx.strokeStyle = pct > 0 || cl.avail > 0 ? clr : C.connector;
        ctx.lineWidth = pct > 0 ? 2 : 1.3;
        ctx.globalAlpha = pct > 0 ? 0.55 : 0.35;
        if (pct === 0) ctx.setLineDash([4, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      });

      // Central Root Star
      ctx.save();
      const rg = ctx.createRadialGradient(cx, cy, rootR * 0.25, cx, cy, rootR * 2.1);
      rg.addColorStop(0, alpha(C.primary, 0.3));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, rootR * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(cx, cy);
      this.nodePath({ tier: 0 }, rootR);
      const rbg = ctx.createRadialGradient(0, -rootR * 0.3, 0, 0, 0, rootR);
      rbg.addColorStop(0, alpha(C.primary, 0.92));
      rbg.addColorStop(1, alpha(C.primary, 0.42));
      ctx.fillStyle = rbg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = C.primary;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = `${Math.max(15, rootR * 0.56)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.text;
      ctx.fillText(rootCat.icon || '✦', cx, cy);
      ctx.restore();

      // Category Spheres
      items.forEach(cl => {
        const isHovered = this.hoveredClusterId === cl.id;
        const r = cl.r * (isHovered ? 1.09 : 1);
        const pct = cl.count > 0 ? cl.done / cl.count : 0;
        const clr = cl.color || C.primary;

        ctx.save();
        // Outer glow
        const gR = r * (cl.avail > 0 && !reduced ? 1.6 + pulse * 0.2 : 1.5);
        const glow = ctx.createRadialGradient(cl.sx, cl.sy, r * 0.3, cl.sx, cl.sy, gR);
        glow.addColorStop(0, alpha(clr, isHovered ? 0.34 : 0.16));
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cl.sx, cl.sy, gR, 0, Math.PI * 2);
        ctx.fill();

        // Background track ring
        ctx.beginPath();
        ctx.arc(cl.sx, cl.sy, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = C.border;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Progress arc
        if (pct > 0) {
          ctx.beginPath();
          ctx.arc(cl.sx, cl.sy, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
          ctx.strokeStyle = clr;
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        // Core sphere
        ctx.beginPath();
        ctx.arc(cl.sx, cl.sy, r, 0, Math.PI * 2);
        const bg = ctx.createRadialGradient(cl.sx, cl.sy - r * 0.25, 0, cl.sx, cl.sy, r);
        bg.addColorStop(0, alpha(clr, isHovered ? 0.38 : 0.26));
        bg.addColorStop(1, C.nodeBg);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = isHovered ? 2.2 : 1.5;
        ctx.strokeStyle = alpha(clr, isHovered ? 0.95 : 0.65);
        ctx.stroke();

        // Icon
        ctx.font = `${Math.round(r * 0.68)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = C.text;
        ctx.fillText(cl.icon || '•', cl.sx, cl.sy);

        // Available dot badge
        if (cl.avail > 0) {
          const bx = cl.sx + r * 0.72;
          const by = cl.sy - r * 0.72;
          ctx.beginPath();
          ctx.arc(bx, by, 9, 0, Math.PI * 2);
          ctx.fillStyle = C.primary;
          ctx.fill();
          ctx.font = 'bold 10px Inter, system-ui, sans-serif';
          ctx.fillStyle = C.inverse;
          ctx.fillText(String(cl.avail), bx, by + 0.5);
        }

        // Label pill (always legible!)
        const lbl = shorten(cl.label, w < 420 ? 15 : 20);
        ctx.font = `600 ${w < 420 ? 11 : 12}px Inter, system-ui, sans-serif`;
        const sub = `${cl.done}/${cl.count}`;
        const pillW = Math.max(ctx.measureText(lbl).width + 14, 48);
        const pillY = cl.sy + r + 10;

        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(cl.sx - pillW / 2, pillY - 2, pillW, 30, 8);
        else ctx.rect(cl.sx - pillW / 2, pillY - 2, pillW, 30);
        ctx.fillStyle = alpha(C.nodeBg, 0.88);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = alpha(clr, 0.35);
        ctx.stroke();

        ctx.fillStyle = C.text;
        ctx.textBaseline = 'top';
        ctx.fillText(lbl, cl.sx, pillY + 2);
        ctx.font = `500 10px Inter, system-ui, sans-serif`;
        ctx.fillStyle = C.muted;
        ctx.fillText(sub, cl.sx, pillY + 15);
        ctx.restore();
      });

      // Helper caption centered cleanly under constellation
      ctx.save();
      ctx.font = '500 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.muted;
      ctx.fillText('Нажми на ветку, чтобы открыть её дерево', cx, w <= 820 ? h - 148 : h - 26);
      ctx.restore();

      return !reduced && hasAvailCluster;
    }

    const fogMap = computeFogStatusMap(this.store.state, isLearned, isAvailable);
    const visibleTasks = inCluster
      ? this.store.state.tasks.filter(t => t.id === 'root' || t.cat === this.store.state.clusterView)
      : this.store.state.tasks;
    const visibleSet = inCluster ? new Set(visibleTasks.map(t => t.id)) : null;
    const filterQ = (this.store.state.filterText || '').trim().toLowerCase();

    let hasAvailable = false;

    // 1. Draw Connections
    const drawnWaypoints = new Set();
    const dashOffset = reduced ? 0 : -(now * 0.025) % 20;

    this.store.state.tasks.forEach(sk => {
      const fogChild = fogMap.get(sk.id) ?? 0;
      if (fogChild === 2) return;
      if (visibleSet && !visibleSet.has(sk.id)) return;

      sk.deps.forEach(depId => {
        const dep = this.store.skillMap[depId];
        if (!dep) return;
        const fogParent = fogMap.get(depId) ?? 0;
        if (fogParent === 2) return;

        const isExternalParent = Boolean(visibleSet && !visibleSet.has(depId));
        const p2 = this.cc.worldToScreen(sk.x, sk.y);
        let p1 = this.cc.worldToScreen(dep.x, dep.y);

        if (isExternalParent) {
          p1 = { x: p2.x - 130 * s, y: p2.y - 65 * s };
        }

        const minX = Math.min(p1.x, p2.x), maxX = Math.max(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y), maxY = Math.max(p1.y, p2.y);
        if (maxX < -80 || minX > w + 80 || maxY < -80 || minY > h + 80) return;

        const isHorizonEdge = fogChild === 1 || fogParent === 1;
        const active = isLearned(sk.id) && isLearned(depId);
        const avail = !isLearned(sk.id) && isAvailable(sk.id);
        if (avail) hasAvailable = true;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);

        if (isHorizonEdge && !avail && !active) {
          ctx.strokeStyle = C.faint;
          ctx.lineWidth = 1.2 * s;
          ctx.setLineDash([3, 4]);
          ctx.globalAlpha = 0.35;
        } else if (active) {
          ctx.strokeStyle = C.primary;
          ctx.lineWidth = 2.5 * s;
          ctx.shadowColor = C.primary;
          ctx.shadowBlur = 8;
        } else if (avail) {
          ctx.strokeStyle = C.primary;
          ctx.lineWidth = 1.7 * s;
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = dashOffset;
          ctx.globalAlpha = 0.55 + pulse * 0.3;
        } else {
          ctx.strokeStyle = C.connector;
          ctx.lineWidth = 1.5 * s;
          ctx.setLineDash([4, 5]);
          ctx.globalAlpha = 0.5;
        }
        ctx.stroke();
        ctx.restore();

        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const rt = this.cc.nodeRadius(sk) + 7 * s;
        const lineLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);

        if (s > 0.35 && lineLen > rt * 2.4 && !isHorizonEdge) {
          const ax = p2.x - Math.cos(ang) * rt, ay = p2.y - Math.sin(ang) * rt, z = 6 * s;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-z * 1.4, -z * 0.8);
          ctx.lineTo(-z * 1.4, z * 0.8);
          ctx.closePath();
          ctx.fillStyle = active || avail ? C.primary : C.connector;
          ctx.globalAlpha = active ? 1 : 0.7;
          ctx.fill();
          ctx.restore();
        }

        // Waypoint Tags (skip redundant tags on horizon edges — '?' nodes already show parent label)
        const isOffscreen = (p1.x < 30 || p1.x > w - 30 || p1.y < 30 || p1.y > h - 30);
        const wpKey = `${depId}->${sk.id}`;
        const wantTag = isExternalParent || (isOffscreen && !isHorizonEdge);
        if (wantTag && s > 0.35 && !drawnWaypoints.has(wpKey)) {
          drawnWaypoints.add(wpKey);
          const depLearned = isLearned(depId);
          const depCat = this.store.getCat(dep);
          const depColor = depCat.color || C.primary;
          const isWpHover = this.hoveredWaypointKey === wpKey;

          const tagDist = isExternalParent ? lineLen * 0.72 : Math.min(lineLen * 0.55, Math.max(75 * s, 95));
          const labelText = `← ${depCat.icon || ''} ${shorten(dep.name, 14)}${depLearned ? ' ✓' : ''}`;
          ctx.font = `600 ${Math.max(10, 10.5 * s)}px Inter, sans-serif`;
          const tw = ctx.measureText(labelText).width;
          const pw = tw + 18 * s, ph = 22 * s;

          const rawTx = p2.x - Math.cos(ang) * tagDist;
          const rawTy = p2.y - Math.sin(ang) * tagDist;
          const tx = Math.max(pw / 2 + 8, Math.min(w - pw / 2 - 8, rawTx));
          const ty = Math.max(ph / 2 + 8, Math.min(h - ph / 2 - 8, rawTy));

          ctx.save();
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(tx - pw / 2, ty - ph / 2, pw, ph, 11 * s);
          else ctx.rect(tx - pw / 2, ty - ph / 2, pw, ph);
          ctx.fillStyle = isWpHover ? C.offset : C.nodeBg;
          ctx.fill();
          ctx.lineWidth = (depLearned || isWpHover ? 1.6 : 1) * s;
          ctx.strokeStyle = isWpHover ? C.primary : depLearned ? C.primary : isExternalParent ? depColor : C.border;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isWpHover || depLearned ? C.primary : C.muted;
          ctx.fillText(labelText, tx, ty);
          ctx.restore();

          this.waypointHits.push({ key: wpKey, x: tx, y: ty, w: pw, h: ph, depId, childId: sk.id });
        }
      });
    });

    // 2. Draw Nodes
    this.store.state.tasks.forEach(sk => {
      const fogStatus = fogMap.get(sk.id) ?? 0;
      if (fogStatus === 2) return;
      if (visibleSet && !visibleSet.has(sk.id)) return;

      const pos = this.cc.worldToScreen(sk.x, sk.y);
      let r = this.cc.nodeRadius(sk);
      if (pos.x < -r * 3 || pos.x > w + r * 3 || pos.y < -r * 3 || pos.y > h + r * 3) return;

      const L = isLearned(sk.id), A = isAvailable(sk.id);
      if (A) hasAvailable = true;
      const sel = this.store.state.selected === sk.id;
      const pend = this.store.state.editor.pendingLinkFrom === sk.id;
      const isHovered = this.hoveredNodeId === sk.id;
      const cat = this.store.getCat(sk);
      const color = cat.color || C.primary;
      const isHorizon = fogStatus === 1;

      const matchesSearch = !filterQ || sk.name.toLowerCase().includes(filterQ) || (sk.desc || '').toLowerCase().includes(filterQ);

      // Pop-in scale animation on unlock/claim
      const pop = this.nodePopAnim.get(sk.id);
      let popScale = 1;
      if (pop && !reduced) {
        const dt = now - pop.start;
        if (dt < pop.duration) {
          const t = dt / pop.duration;
          popScale = 1 + 0.25 * Math.sin(t * Math.PI) * (1 - t);
        } else {
          this.nodePopAnim.delete(sk.id);
        }
      }

      if (isHovered && !isHorizon) popScale *= 1.07;
      r *= popScale;

      // Horizon Scout Silhouette
      if (isHorizon) {
        ctx.save();
        if (!matchesSearch) ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = C.offset;
        ctx.globalAlpha = matchesSearch ? (isHovered ? 0.7 : 0.45) : 0.15;
        ctx.fill();
        ctx.lineWidth = (isHovered ? 1.8 : 1.2) * s;
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = isHovered ? C.primary : C.faint;
        ctx.stroke();

        ctx.font = `${Math.max(11, r * 0.5)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = C.faint;
        ctx.globalAlpha = 0.55;
        ctx.fillText('?', pos.x, pos.y);

        if (s > 0.65) {
          ctx.font = `${Math.max(10, 10 * s)}px Inter, sans-serif`;
          ctx.textBaseline = 'top';
          ctx.fillStyle = C.faint;
          ctx.globalAlpha = 0.45;
          ctx.fillText(shorten(sk.name, 16), pos.x, pos.y + r + 4 * s);
        }
        if (s > 0.45 && sk.deps.length) {
          const pNames = sk.deps.map(d => this.store.skillMap[d]?.name || d);
          ctx.font = `600 ${Math.max(9, 9.5 * s)}px Inter, sans-serif`;
          ctx.textBaseline = 'top';
          ctx.fillStyle = C.primary;
          ctx.globalAlpha = 0.85;
          ctx.fillText('← ' + shorten(pNames.join(', '), 18), pos.x, pos.y + r + 16 * s);
        }
        ctx.restore();
        return;
      }

      ctx.save();
      if (!matchesSearch) ctx.globalAlpha = 0.22;

      // Available Node Breathing Pulse Halo
      if (A && !L && !reduced) {
        const pr = r * (1.25 + pulse * 0.45);
        const ag = ctx.createRadialGradient(pos.x, pos.y, r * 0.7, pos.x, pos.y, pr);
        ag.addColorStop(0, alpha(C.primary, 0.25 * (1 - pulse * 0.4)));
        ag.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Learned Glow
      if (L) {
        const g = ctx.createRadialGradient(pos.x, pos.y, r * 0.5, pos.x, pos.y, r * (isHovered ? 2.8 : 2.3));
        g.addColorStop(0, alpha(color, isHovered ? 0.36 : 0.26));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Search Match Highlight Ring
      if (filterQ && matchesSearch) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + 11 * s, 0, Math.PI * 2);
        ctx.strokeStyle = '#4a9c5f';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Selection / Hover Ring
      if (sel || pend || isHovered) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + (sel ? 8 : 6) * s, 0, Math.PI * 2);
        ctx.strokeStyle = pend ? C.primary : (sel ? color : C.availBorder);
        ctx.lineWidth = sel ? 2.2 : 1.4;
        ctx.globalAlpha = (matchesSearch ? 1 : 0.22) * (sel ? 0.85 : 0.5);
        if (pend) ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = matchesSearch ? 1 : 0.22;
      }

      ctx.save();
      ctx.translate(pos.x, pos.y);
      this.nodePath(sk, r);

      if (L) {
        const g = ctx.createRadialGradient(0, -r * 0.3, 0, 0, 0, r);
        g.addColorStop(0, alpha(color, 0.87));
        g.addColorStop(1, alpha(color, 0.4));
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = C.nodeBg;
      }
      ctx.fill();

      ctx.lineWidth = (L ? 2.5 : A ? 1.85 : 1) * Math.max(0.7, s);
      ctx.strokeStyle = L ? color : A ? C.primary : isHovered ? C.availBorder : C.nodeBorder;
      if (L) {
        ctx.shadowColor = color;
        ctx.shadowBlur = isHovered ? 16 : 11;
      }
      ctx.stroke();
      ctx.restore();

      ctx.font = `${Math.max(12, r * 0.62)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = (matchesSearch ? 1 : 0.22) * (!L && !A ? 0.35 : 1);
      ctx.fillStyle = C.text;
      ctx.fillText(cat.icon || '•', pos.x, pos.y);
      ctx.globalAlpha = matchesSearch ? 1 : 0.22;

      if (s > 0.55) {
        ctx.font = `${Math.max(11, 11 * s)}px Inter, sans-serif`;
        ctx.textBaseline = 'top';
        ctx.fillStyle = L ? C.text : A ? C.muted : C.faint;
        ctx.fillText(shorten(sk.name), pos.x, pos.y + r + 5 * s);
      }

      if (!L && sk.cost > 0 && s > 0.5) {
        const bx = pos.x + r * 0.72, by = pos.y - r * 0.72, br = 9 * Math.max(0.9, s);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = A ? C.primary : C.offset;
        ctx.fill();
        ctx.font = `bold ${Math.max(10, 10 * s)}px Inter, sans-serif`;
        ctx.fillStyle = A ? C.inverse : C.faint;
        ctx.textBaseline = 'middle';
        ctx.fillText(sk.cost, bx, by);
      }

      if (L && sk.taskType === 'milestone' && this.store.logsFor(sk.id).length) {
        const bx = pos.x + r * 0.72, by = pos.y - r * 0.72;
        ctx.beginPath();
        ctx.arc(bx, by, 9 * Math.max(0.9, s), 0, Math.PI * 2);
        ctx.fillStyle = '#4a9c5f';
        ctx.fill();
        ctx.font = `bold ${Math.max(10, 11 * s)}px sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', bx, by + 1);
      }

      ctx.restore();
    });

    // 3. Draw Unlock / Claim Celebration Effects (Shockwaves + Sparks + Floating Label)
    if (!reduced && this.effects.length) {
      const activeEffects = [];
      for (const eff of this.effects) {
        const dt = now - eff.start;
        if (dt >= eff.duration) continue;
        activeEffects.push(eff);

        const k = dt / eff.duration;
        const ease = 1 - Math.pow(1 - k, 3);
        const pos = this.cc.worldToScreen(eff.wx, eff.wy);

        ctx.save();
        // Expanding shockwave ring
        const ringR = (26 + ease * 72) * s;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = alpha(eff.color, (1 - k) * 0.85);
        ctx.lineWidth = (3.5 * (1 - k)) * Math.max(0.8, s);
        ctx.stroke();

        // Sparks
        for (const spk of eff.sparks) {
          const dist = ease * 68 * spk.speed * s;
          const sxp = pos.x + Math.cos(spk.angle) * dist;
          const syp = pos.y + Math.sin(spk.angle) * dist;
          ctx.beginPath();
          ctx.arc(sxp, syp, spk.size * (1 - k * 0.7) * Math.max(0.7, s), 0, Math.PI * 2);
          ctx.fillStyle = alpha(eff.color, 1 - k);
          ctx.fill();
        }

        // Floating XP / unlock text
        if (eff.label) {
          const ty = pos.y - (32 + ease * 42) * s;
          ctx.font = `bold ${Math.max(12, 13 * s)}px Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = alpha(eff.color, Math.min(1, (1 - k) * 1.4));
          ctx.fillText(eff.label, pos.x, ty);
        }
        ctx.restore();
      }
      this.effects = activeEffects;
    } else if (reduced) {
      this.effects = [];
    }

    const keepAnimating = !reduced && (this.effects.length > 0 || this.nodePopAnim.size > 0 || hasAvailable);
    return keepAnimating;
  }
}
