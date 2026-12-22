export function layoutTreeCluster(nodes, fullTaskMap, startX = 0, startY = 2.2) {
  const localMap = {};
  nodes.forEach(t => localMap[t.id] = t);
  const memo = {};
  const visiting = new Set();

  function getDepth(id) {
    if (memo[id] !== undefined) return memo[id];
    if (visiting.has(id) || !localMap[id]) return 1;
    visiting.add(id);
    const t = localMap[id];
    const parents = (t.deps || []).filter(d => localMap[d] && d !== id);
    const depth = parents.length ? (Math.max(...parents.map(getDepth)) + 1) : 1;
    visiting.delete(id);
    memo[id] = depth;
    return depth;
  }

  nodes.forEach(t => getDepth(t.id));

  const byDepth = {};
  nodes.forEach(t => {
    const d = memo[t.id] || 1;
    if (!byDepth[d]) byDepth[d] = [];
    byDepth[d].push(t.id);
  });

  const positions = {};
  const maxDepth = Math.max(...Object.keys(byDepth).map(Number), 1);
  const spacingX = 2.5;
  const spacingY = 2.2;

  for (let d = 1; d <= maxDepth; d++) {
    const layerNodes = byDepth[d] || [];
    if (!layerNodes.length) continue;

    function barycenter(id) {
      const t = localMap[id];
      const parents = (t.deps || []).filter(p => positions[p]);
      if (!parents.length) return startX;
      return parents.reduce((sum, p) => sum + positions[p].x, 0) / parents.length;
    }

    layerNodes.sort((a, b) => barycenter(a) - barycenter(b));

    const totalLayerW = (layerNodes.length - 1) * spacingX;
    const avgParentX = layerNodes.reduce((sum, id) => sum + barycenter(id), 0) / layerNodes.length;
    const layerY = +(startY + (d - 1) * spacingY).toFixed(2);

    layerNodes.forEach((id, idx) => {
      const nodeX = +(avgParentX - totalLayerW / 2 + idx * spacingX).toFixed(2);
      positions[id] = { x: nodeX, y: layerY };
    });

    for (let i = 1; i < layerNodes.length; i++) {
      const prevId = layerNodes[i - 1];
      const curId = layerNodes[i];
      if (positions[curId].x - positions[prevId].x < spacingX) {
        positions[curId].x = +(positions[prevId].x + spacingX).toFixed(2);
      }
    }
  }

  return positions;
}

export function computeDagLayout(tasksToLayout, state) {
  const taskMap = {};
  tasksToLayout.forEach(t => taskMap[t.id] = t);
  const result = {};

  if (state.clusterView) {
    const clusterTasks = tasksToLayout.filter(t => t.id !== 'root');
    const localPositions = layoutTreeCluster(clusterTasks, taskMap, 0, 2.2);
    result['root'] = { x: 0, y: 0 };
    Object.assign(result, localPositions);
    return result;
  }

  const activeCats = Object.keys(state.categories).filter(c =>
    c !== 'core' && tasksToLayout.some(t => t.cat === c && t.id !== 'root')
  );

  if (!activeCats.length) {
    return { root: { x: 0, y: 0 } };
  }

  result['root'] = { x: 0, y: 0 };

  const catLayouts = {};
  const catWidths = {};
  const spacingY = 2.2;

  activeCats.forEach(catId => {
    const catTasks = tasksToLayout.filter(t => t.cat === catId && t.id !== 'root');
    const local = layoutTreeCluster(catTasks, taskMap, 0, spacingY);
    catLayouts[catId] = local;

    const xs = Object.values(local).map(p => p.x);
    const minX = xs.length ? Math.min(...xs) : 0;
    const maxX = xs.length ? Math.max(...xs) : 0;
    catWidths[catId] = Math.max(3.2, (maxX - minX) + 2.8);
  });

  const totalWidth = Object.values(catWidths).reduce((s, w) => s + w, 0);
  let curX = -totalWidth / 2;

  activeCats.forEach(catId => {
    const colWidth = catWidths[catId];
    const colCenterX = +(curX + colWidth / 2).toFixed(2);
    curX += colWidth;

    const local = catLayouts[catId];
    Object.entries(local).forEach(([id, pos]) => {
      result[id] = {
        x: +(colCenterX + pos.x).toFixed(2),
        y: +pos.y.toFixed(2)
      };
    });
  });

  return result;
}
