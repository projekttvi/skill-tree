import { KEY, DEFAULT_CATEGORIES, DEFAULT_TASKS, MIN_SCALE, MAX_SCALE } from './defaults.js';
import { num, clamp, nowISO, uid, sameDay, startOfDay, dayKey, hoursBetween } from '../core/types.js';
import { sanitizeGraph, breakCycles } from '../core/graph.js';

export function normTask(t) {
  const isRoot = String(t.id) === 'root';
  return {
    id: String(t.id),
    name: String(t.name || 'Без названия'),
    cat: t.cat || 'core',
    desc: String(t.desc || ''),
    x: num(t.x, 0),
    y: num(t.y, 0),
    deps: Array.isArray(t.deps) ? t.deps.map(String) : [],
    cost: isRoot ? 0 : clamp(Math.round(num(t.cost, 1)), 0, 5),
    tier: num(t.tier, 0),
    stats: t.stats && typeof t.stats === 'object' ? t.stats : {},
    taskType: isRoot ? 'root' : (t.taskType === 'milestone' ? 'milestone' : 'repeatable'),
    proofGapHours: num(t.proofGapHours, 24),
    xpReward: num(t.xpReward, 20),
    dailyCap: num(t.dailyCap, 1)
  };
}

export class TreeStore {
  constructor() {
    this.listeners = new Set();
    this.saveTimer = null;
    this._skipSave = false;
    this.state = this.loadState();
    this.learned = new Set(this.state.learned);
    this.skillMap = {};
    this.rebuildMap();
    this.recomputeTiers();
    this.normalizeLearned();

    window.addEventListener('pagehide', () => this.saveNow());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveNow(); });
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(save = true) {
    this.listeners.forEach(fn => fn(this.state));
    if (save) this.scheduleSave();
  }

  defaultState() {
    return {
      points: 8,
      xp: 0,
      totalCompletions: 0,
      learned: ['root'],
      selected: 'root',
      filterCat: 'all',
      filterText: '',
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      tasks: DEFAULT_TASKS().map(normTask),
      categories: DEFAULT_CATEGORIES(),
      logs: [],
      antiCheat: { maxClaimsPerDay: 8, suspiciousWindowMinutes: 5 },
      editor: { mode: 'pan', pendingLinkFrom: null },
      theme: null,
      fogOfWar: true,
      clusterView: null
    };
  }

  loadState() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    const d = this.defaultState();
    if (!s || typeof s !== 'object') return d;
    const st = { ...d, ...s };
    st.categories = s.categories && typeof s.categories === 'object' ? s.categories : d.categories;
    st.tasks = (Array.isArray(s.tasks) && s.tasks.length ? s.tasks : d.tasks).filter(t => t && t.id).map(normTask);
    st.logs = Array.isArray(s.logs) ? s.logs.slice(0, 500) : [];
    st.points = num(s.points, 8);
    st.xp = num(s.xp, 0);
    st.totalCompletions = num(s.totalCompletions, 0);
    st.scale = clamp(num(s.scale, 1), MIN_SCALE, MAX_SCALE);
    st.offsetX = num(s.offsetX, 0);
    st.offsetY = num(s.offsetY, 0);
    st.antiCheat = { ...d.antiCheat, ...(s.antiCheat || {}) };
    st.editor = { mode: 'pan', pendingLinkFrom: null };
    st.fogOfWar = s.fogOfWar !== undefined ? Boolean(s.fogOfWar) : true;
    st.clusterView = null;
    sanitizeGraph(st, DEFAULT_CATEGORIES, DEFAULT_TASKS);
    return st;
  }

  saveNow() {
    if (this._skipSave) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.state.learned = [...this.learned];
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) {}
  }

  resetAll() {
    this._skipSave = true;
    clearTimeout(this.saveTimer);
    try { localStorage.removeItem(KEY); } catch (e) {}
    location.reload();
  }

  scheduleSave() {
    if (this._skipSave) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 300);
  }

  rebuildMap() {
    this.skillMap = {};
    this.state.tasks.forEach(t => this.skillMap[t.id] = t);
  }

  recomputeTiers() {
    const memo = {};
    const tier = id => {
      if (memo[id] !== undefined) return memo[id];
      memo[id] = 0;
      const t = this.skillMap[id];
      if (!t || id === 'root' || !t.deps.length) return memo[id] = 0;
      return memo[id] = Math.min(4, 1 + Math.max(...t.deps.map(tier)));
    };
    this.state.tasks.forEach(t => t.tier = tier(t.id));
  }

  normalizeLearned() {
    this.learned = new Set([...this.learned].filter(id => this.skillMap[id]));
    this.learned.add('root');
  }

  isLearned(id) {
    return this.learned.has(id);
  }

  isAvailable(id) {
    const sk = this.skillMap[id];
    if (!sk || this.isLearned(id)) return false;
    return sk.deps.every(d => this.isLearned(d));
  }

  getCat(sk) {
    return this.state.categories[sk.cat] || this.state.categories.core;
  }

  logsFor(id) {
    return this.state.logs
      .filter(l => l.taskId === id && !l.rejected)
      .sort((a, b) => new Date(b.ts) - new Date(a.ts));
  }

  logsToday() {
    return this.state.logs.filter(l => !l.rejected && sameDay(l.ts, new Date()));
  }

  weekActiveDays() {
    const today = startOfDay(), seen = new Set();
    this.state.logs.forEach(l => {
      if (l.rejected) return;
      const diff = Math.round((today - startOfDay(l.ts)) / 864e5);
      if (diff >= 0 && diff < 7) seen.add(dayKey(l.ts));
    });
    return seen.size;
  }

  last7Days() {
    const today = startOfDay();
    const active = new Set();
    this.state.logs.forEach(l => {
      if (l.rejected) return;
      active.add(dayKey(l.ts));
    });
    const labels = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 864e5);
      days.push({
        key: dayKey(d),
        label: labels[d.getDay()],
        day: d.getDate(),
        active: active.has(dayKey(d)),
        isToday: i === 0
      });
    }
    return days;
  }

  streakDays() {
    const active = new Set();
    this.state.logs.forEach(l => {
      if (l.rejected) return;
      active.add(dayKey(l.ts));
    });
    if (!active.size) return 0;
    const today = startOfDay();
    let cursor = today;
    if (!active.has(dayKey(cursor))) {
      cursor = new Date(today.getTime() - 864e5);
      if (!active.has(dayKey(cursor))) return 0;
    }
    let streak = 0;
    while (active.has(dayKey(cursor))) {
      streak++;
      cursor = new Date(cursor.getTime() - 864e5);
    }
    return streak;
  }

  levelFromXP(xp) {
    return 1 + Math.floor(xp / 100);
  }

  isBurst() {
    // Only flag genuine spam-clicking (5+ claims inside 2 minutes), never honest evening check-ins
    const now = Date.now();
    const recent = this.state.logs.filter(l => !l.rejected && (now - new Date(l.ts).getTime()) / 6e4 <= 2);
    return recent.length >= 4;
  }

  evaluateClaim(t) {
    if (!t || t.id === 'root') return { ok: false, reason: 'Стартовую точку нельзя отмечать.', status: 'root' };
    if (!this.isLearned(t.id)) return { ok: false, reason: 'Сначала открой ноду.', status: 'locked' };
    const mine = this.logsFor(t.id);
    if (t.taskType === 'milestone' && mine.length) return { ok: false, reason: 'Веха уже выполнена.', status: 'done' };
    if (this.logsToday().length >= this.state.antiCheat.maxClaimsPerDay) return { ok: false, reason: 'Дневной лимит отметок достигнут.', status: 'limit' };
    if (mine.filter(l => sameDay(l.ts, new Date())).length >= (t.dailyCap || 1)) return { ok: false, reason: 'Сегодня уже выполнено.', status: 'done_today' };
    const last = mine[0];
    if (last) {
      const gap = t.proofGapHours || 0, passed = hoursBetween(last.ts, nowISO());
      if (passed < gap) {
        const waitH = Math.ceil(gap - passed);
        return { ok: false, reason: `Слишком рано. Подожди ещё ${waitH} ч.`, status: 'cooldown', waitHours: waitH };
      }
    }
    return { ok: true, status: 'ready' };
  }

  addClaim(id) {
    const t = this.skillMap[id];
    const chk = this.evaluateClaim(t);
    if (!chk.ok) return { success: false, reason: chk.reason };
    const sus = this.isBurst();
    const base = t.xpReward || 20;
    const gain = sus ? Math.max(5, Math.floor(base * 0.35)) : base;
    const lvlBefore = this.levelFromXP(this.state.xp);
    const logId = uid('log');
    this.state.logs.unshift({ id: logId, taskId: id, taskName: t.name, ts: nowISO(), xpGain: gain, suspicious: sus, rejected: false });
    this.state.logs = this.state.logs.slice(0, 500);
    this.state.totalCompletions++;
    this.state.xp += gain;
    if (!sus) this.state.points++;
    const lvlAfter = this.levelFromXP(this.state.xp);
    this.notify();
    return { success: true, logId, gain, lvlUp: lvlAfter > lvlBefore, newLvl: lvlAfter, suspicious: sus };
  }

  undoLog(logId) {
    const idx = this.state.logs.findIndex(l => l.id === logId);
    if (idx === -1) return false;
    const entry = this.state.logs[idx];
    this.state.logs.splice(idx, 1);
    if (!entry.rejected) {
      this.state.xp = Math.max(0, this.state.xp - num(entry.xpGain, 0));
      this.state.totalCompletions = Math.max(0, this.state.totalCompletions - 1);
      if (!entry.suspicious && entry.taskId !== 'root') {
        this.state.points = Math.max(0, this.state.points - 1);
      }
    }
    this.notify();
    return true;
  }

  unlockTask(id) {
    const t = this.skillMap[id];
    if (!t) return { success: false, reason: 'Нода не найдена' };
    this.state.selected = id;
    if (this.isLearned(id)) return { success: false, reason: 'Нода уже открыта' };
    if (!this.isAvailable(id)) return { success: false, reason: 'Сначала открой все зависимости' };
    if (this.state.points < t.cost) return { success: false, reason: `Нужно ${t.cost} очк., у тебя ${this.state.points}` };
    this.state.points -= t.cost;
    this.learned.add(id);
    this.notify();
    return { success: true, name: t.name, cost: t.cost };
  }

  relockTask(id) {
    const t = this.skillMap[id];
    if (!t || id === 'root' || !this.learned.has(id)) return false;
    // Only allow undo if no descendant is learned
    const hasLearnedChild = this.state.tasks.some(x => x.deps.includes(id) && this.learned.has(x.id));
    if (hasLearnedChild) return false;
    this.learned.delete(id);
    this.state.points += t.cost;
    this.notify();
    return true;
  }

  deleteNode(id) {
    const sk = this.skillMap[id];
    if (!sk || id === 'root') return false;
    this.state.tasks.forEach(t => {
      if (t.deps.includes(id)) {
        t.deps = [...new Set([...t.deps.filter(d => d !== id), ...sk.deps])];
      }
    });
    this.state.tasks = this.state.tasks.filter(t => t.id !== id);
    this.learned.delete(id);
    this.state.tasks.forEach(t => { if (t.id !== 'root' && !t.deps.length) t.deps = ['root']; });
    breakCycles(this.state.tasks);
    this.rebuildMap();
    this.recomputeTiers();
    this.state.selected = 'root';
    this.notify();
    return true;
  }
}
