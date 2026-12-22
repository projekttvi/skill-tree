export function breakCycles(tasks) {
  const map = Object.fromEntries(tasks.map(t => [t.id, t]));
  const mark = {};
  const dfs = id => {
    mark[id] = 1;
    const t = map[id];
    if (t && Array.isArray(t.deps)) {
      t.deps = t.deps.filter(d => {
        if (mark[d] === 1) return false;
        if (mark[d] === undefined) dfs(d);
        return true;
      });
    }
    mark[id] = 2;
  };
  tasks.forEach(t => { if (!mark[t.id]) dfs(t.id); });
}

export function dependsOn(a, b, skillMap, seen = new Set()) {
  if (a === b) return true;
  if (seen.has(a)) return false;
  seen.add(a);
  return (skillMap[a]?.deps || []).some(d => dependsOn(d, b, skillMap, seen));
}

export function descendantsOf(id, tasks, skillMap) {
  return new Set(tasks.filter(t => dependsOn(t.id, id, skillMap)).map(t => t.id));
}

export function sanitizeGraph(st, defaultCategories, defaultTasks) {
  if (!st.categories.core) st.categories.core = defaultCategories().core;
  if (!st.tasks.some(t => t.id === 'root')) st.tasks.unshift(defaultTasks()[0]);
  const seen = new Set();
  st.tasks = st.tasks.filter(t => !seen.has(t.id) && seen.add(t.id));
  const ids = new Set(st.tasks.map(t => t.id));
  st.tasks.forEach(t => {
    if (!st.categories[t.cat]) t.cat = 'core';
    t.deps = [...new Set(t.deps || [])].filter(d => ids.has(d) && d !== t.id);
    if (t.id === 'root') t.deps = [];
    else if (!t.deps.length) t.deps = ['root'];
  });
  breakCycles(st.tasks);
  st.tasks.forEach(t => { if (t.id !== 'root' && !t.deps.length) t.deps = ['root']; });
}
