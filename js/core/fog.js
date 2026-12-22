export function computeFogStatusMap(state, isLearned, isAvailable) {
  const map = new Map();
  if (!state.fogOfWar || (state.editor && state.editor.mode !== 'pan')) {
    state.tasks.forEach(t => map.set(t.id, 0));
    return map;
  }
  // 0: visible/active (unlocked, available, root, or selected)
  // 1: scouted horizon (direct child of active node)
  // 2: deep fog
  state.tasks.forEach(t => {
    if (t.id === 'root' || isLearned(t.id) || isAvailable(t.id) || state.selected === t.id) {
      map.set(t.id, 0);
    }
  });
  state.tasks.forEach(t => {
    if (map.has(t.id)) return;
    const isHorizon = (t.deps || []).some(d => map.get(d) === 0);
    map.set(t.id, isHorizon ? 1 : 2);
  });
  return map;
}

export function getVisibleTasks(state) {
  if (!state.clusterView) return state.tasks;
  return state.tasks.filter(t => t.id === 'root' || t.cat === state.clusterView);
}

export function getClusterSummaries(state, isLearned, isAvailable) {
  const cats = {};
  Object.entries(state.categories).forEach(([id, c]) => {
    if (id === 'core') return;
    const tasks = state.tasks.filter(t => t.cat === id && t.id !== 'root');
    if (!tasks.length) return;
    const done = tasks.filter(t => isLearned(t.id)).length;
    const avail = tasks.filter(t => isAvailable(t.id)).length;
    const cx = tasks.reduce((s, t) => s + t.x, 0) / tasks.length;
    const cy = tasks.reduce((s, t) => s + t.y, 0) / tasks.length;
    cats[id] = { id, label: c.label, icon: c.icon, color: c.color, count: tasks.length, done, avail, x: cx, y: cy };
  });
  return cats;
}

// Crisp orbital constellation layout used in root overview mode so categories
// never shrink to unreadable dots or overlap on narrow phone screens.
export function isConstellationOverview(state) {
  if (state.clusterView) return false;
  if (state.editor && state.editor.mode !== 'pan') return false;
  return state.scale < 0.56;
}

export function getConstellationLayout(state, w, h, isLearned, isAvailable) {
  const summaries = Object.values(getClusterSummaries(state, isLearned, isAvailable));
  const mobile = w <= 820;
  const cx = mobile ? w / 2 : w / 2 + Math.min(110, w * 0.08);
  const topSafe = mobile ? 66 : 72;
  const bottomSafe = mobile ? 154 : 68;
  const usableH = Math.max(200, h - topSafe - bottomSafe);
  const cy = topSafe + usableH * 0.48;

  const rx = mobile ? Math.max(92, Math.min(w * 0.34, 180)) : Math.max(150, Math.min(w * 0.30, 290));
  const ry = Math.max(96, Math.min(usableH * 0.37, 235));
  const bubbleR = Math.max(22, Math.min(36, Math.min(w, usableH) * 0.085));
  const rootR = Math.max(24, Math.min(38, bubbleR * 1.08));

  const n = summaries.length;
  const items = summaries.map((cl, idx) => {
    const angle = -Math.PI / 2 + (idx / Math.max(1, n)) * Math.PI * 2;
    return {
      ...cl,
      sx: cx + Math.cos(angle) * rx,
      sy: cy + Math.sin(angle) * ry,
      r: bubbleR
    };
  });

  return { cx, cy, rootR, items };
}
