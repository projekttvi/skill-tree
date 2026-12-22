import { $, esc, sameDay } from '../core/types.js';
import { showToast } from './toast.js';

export function buildProgressHTML(store, { interactiveCats = false } = {}) {
  const xp = store.state.xp;
  const xpPct = xp % 100;
  const lvl = store.levelFromXP(xp);
  const wd = store.weekActiveDays();
  const streak = store.streakDays();
  const days = store.last7Days();

  const weekStrip = days.map(d =>
    `<div class="week-day ${d.active ? 'active' : ''} ${d.isToday ? 'today' : ''}">
      <span class="wd-dot">${d.active ? '✓' : ''}</span>
      <span class="wd-lbl">${esc(d.label)}</span>
    </div>`
  ).join('');

  const rows = Object.entries(store.state.categories)
    .filter(([id]) => id !== 'core')
    .map(([id, c]) => {
      const all = store.state.tasks.filter(t => t.cat === id && t.id !== 'root');
      if (!all.length) return '';
      const done = all.filter(t => store.isLearned(t.id)).length;
      const pct = Math.round((done / all.length) * 100);
      const attrs = interactiveCats ? ` data-open-cat="${esc(id)}" role="button" tabindex="0"` : '';
      return `<div class="bar-row ${interactiveCats ? 'bar-row-link' : ''}"${attrs}>
        <div class="bar-label"><span>${esc(c.icon)} ${esc(c.label)}</span><span>${done}/${all.length} (${pct}%)</span></div>
        <div class="bar"><i style="width:${pct}%;background:${esc(c.color)}"></i></div>
      </div>`;
    }).join('');

  return `
    <div class="progress-kpis">
      <div class="kpi-card"><b>${lvl}</b><span>Уровень</span></div>
      <div class="kpi-card kpi-streak"><b>${streak > 0 ? '🔥 ' + streak : '0'}</b><span>Серия дней</span></div>
      <div class="kpi-card"><b>${store.state.totalCompletions}</b><span>Отметок</span></div>
    </div>
    <div class="bar-row" style="margin-top:12px">
      <div class="bar-label"><span>До уровня ${lvl + 1}</span><span>${xpPct}/100 XP</span></div>
      <div class="bar"><i style="width:${xpPct}%;background:var(--color-primary)"></i></div>
    </div>
    <div class="section-label">Последние 7 дней · ${wd}/7</div>
    <div class="week-strip">${weekStrip}</div>
    <div class="section-label">По веткам</div>
    ${rows || '<div class="note" style="margin-top:8px">Пока нет задач.</div>'}
  `;
}

export function buildJournalHTML(store, limit = 25) {
  const logs = store.state.logs.slice(0, limit);
  const todayCount = store.logsToday().length;
  const maxDay = store.state.antiCheat.maxClaimsPerDay;

  return `
    <div class="bar-label" style="margin:0">
      <span>Отметок сегодня</span>
      <span>${todayCount}/${maxDay}</span>
    </div>
    <div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, (todayCount / Math.max(1, maxDay)) * 100)}%;background:var(--color-success)"></i></div>
    <div class="note" style="margin-top:8px">Если нажал случайно — можно отменить отметку прямо здесь.</div>
    ${logs.length ? logs.map(l => {
      const timeStr = new Date(l.ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const canUndo = l.taskId !== 'root' && !l.rejected;
      return `<div class="log">
        <div class="log-top">
          <span class="log-name">${esc(l.taskName)}</span>
          <span class="log-xp ${l.suspicious ? 'sus' : ''}">+${esc(l.xpGain)} XP</span>
        </div>
        <div class="log-bottom">
          <span class="note">${esc(timeStr)}</span>
          ${canUndo ? `<button type="button" class="log-undo-btn" data-undo-log="${esc(l.id)}">Отменить</button>` : ''}
        </div>
        ${l.suspicious ? '<div class="note" style="color:var(--color-primary)">Слишком быстрая серия — награда снижена.</div>' : ''}
      </div>`;
    }).join('') : '<div class="empty">Пока нет отметок.<br>Открой квест и нажми «Готово».</div>'}
  `;
}

export class QuestsViewController {
  constructor(store, callbacks = {}) {
    this.store = store;
    this.callbacks = callbacks;
    this.rootEl = $('mobile-quests-view');
    this.filterCat = 'all';
    this.doneExpanded = false;
    this.initEvents();
  }

  initEvents() {
    if (!this.rootEl) return;

    this.rootEl.addEventListener('click', (e) => {
      const catFilterBtn = e.target.closest('[data-qcat]');
      if (catFilterBtn) {
        this.filterCat = catFilterBtn.dataset.qcat;
        this.render('quests');
        return;
      }

      const quickBtn = e.target.closest('[data-qquick]');
      if (quickBtn) {
        const act = quickBtn.dataset.qquick;
        if (act === 'add') this.callbacks.onOpenCreateTask?.();
        else if (act === 'mentor') this.callbacks.onOpenMentor?.();
        else if (act === 'map') this.callbacks.onOpenMap?.();
        return;
      }

      const undoBtn = e.target.closest('[data-undo-log]');
      if (undoBtn) {
        const logId = undoBtn.dataset.undoLog;
        if (this.store.undoLog(logId)) {
          showToast('Отметка отменена', 'info');
        }
        return;
      }

      const openCat = e.target.closest('[data-open-cat]');
      if (openCat) {
        this.callbacks.onOpenCluster?.(openCat.dataset.openCat);
        return;
      }

      const actionBtn = e.target.closest('[data-qact]');
      if (actionBtn) {
        e.stopPropagation();
        const act = actionBtn.dataset.qact;
        const id = actionBtn.dataset.id;
        if (act === 'claim') this.handleClaim(id);
        else if (act === 'unlock') this.handleUnlock(id);
        return;
      }

      const card = e.target.closest('[data-inspect-id]');
      if (card) {
        this.callbacks.onInspectTask?.(card.dataset.inspectId);
      }
    });

    this.rootEl.addEventListener('toggle', (e) => {
      if (e.target.id === 'q-done-details') {
        this.doneExpanded = e.target.open;
      }
    }, true);
  }

  haptic(ms = 14) {
    try { navigator.vibrate?.(ms); } catch (_) {}
  }

  handleClaim(id) {
    const sk = this.store.skillMap[id];
    if (!sk) return;
    const res = this.store.addClaim(id);
    if (!res.success) {
      showToast(res.reason, 'warning');
      return;
    }
    this.haptic(res.lvlUp ? [20, 40, 30] : 16);
    this.callbacks.onNodeClaimed?.(sk, res.gain);
    const msg = res.lvlUp
      ? `Уровень ${res.newLvl}! +${res.gain} XP`
      : res.suspicious
        ? `Быстрая серия: +${res.gain} XP`
        : `+${res.gain} XP и +1 очко`;
    showToast(msg, res.suspicious ? 'warning' : 'success', {
      label: 'Отменить',
      onAction: () => {
        if (this.store.undoLog(res.logId)) showToast('Отметка отменена', 'info');
      }
    });
  }

  handleUnlock(id) {
    const sk = this.store.skillMap[id];
    if (!sk) return;
    const res = this.store.unlockTask(id);
    if (!res.success) {
      showToast(res.reason, 'warning');
      return;
    }
    this.haptic(18);
    this.callbacks.onNodeUnlocked?.(sk);
    showToast(`Открыто: «${res.name}»`, 'success', {
      label: 'Отменить',
      onAction: () => {
        if (this.store.relockTask(id)) showToast('Открытие отменено, очки возвращены', 'info');
      }
    });
  }

  getActionableCount() {
    let ready = 0, unlockable = 0;
    for (const t of this.store.state.tasks) {
      if (t.id === 'root') continue;
      if (this.store.isLearned(t.id)) {
        if (this.store.evaluateClaim(t).ok) ready++;
      } else if (this.store.isAvailable(t.id) && this.store.state.points >= t.cost) {
        unlockable++;
      }
    }
    return ready + unlockable;
  }

  render(activeView = 'quests') {
    if (!this.rootEl) return;
    if (activeView === 'progress') {
      this.rootEl.innerHTML = `<div class="mv-inner">
        <div class="mv-header-title">Прогресс героя</div>
        <div class="mv-card-panel">${buildProgressHTML(this.store, { interactiveCats: true })}</div>
      </div>`;
      return;
    }
    if (activeView === 'journal') {
      this.rootEl.innerHTML = `<div class="mv-inner">
        <div class="mv-header-title">Журнал действий</div>
        <div class="mv-card-panel">${buildJournalHTML(this.store, 40)}</div>
      </div>`;
      return;
    }

    // Main 'quests' (Today) view
    const xp = this.store.state.xp;
    const xpPct = xp % 100;
    const lvl = this.store.levelFromXP(xp);
    const streak = this.store.streakDays();
    const todayLogs = this.store.logsToday().length;
    const maxDay = this.store.state.antiCheat.maxClaimsPerDay;

    const allTasks = this.store.state.tasks.filter(t => t.id !== 'root');
    const filtered = this.filterCat === 'all' ? allTasks : allTasks.filter(t => t.cat === this.filterCat);

    const readyList = [];
    const unlockList = [];
    const restList = [];

    for (const t of filtered) {
      if (this.store.isLearned(t.id)) {
        const evalRes = this.store.evaluateClaim(t);
        if (evalRes.ok) readyList.push(t);
        else restList.push({ t, evalRes });
      } else if (this.store.isAvailable(t.id)) {
        unlockList.push(t);
      }
    }

    // Put affordable unlocks first
    unlockList.sort((a, b) => {
      const aCan = this.store.state.points >= a.cost ? 0 : 1;
      const bCan = this.store.state.points >= b.cost ? 0 : 1;
      return aCan - bCan || a.cost - b.cost;
    });

    const catEntries = Object.entries(this.store.state.categories)
      .filter(([id]) => id !== 'core' && allTasks.some(t => t.cat === id));

    const filterChips = [
      `<button type="button" class="q-chip ${this.filterCat === 'all' ? 'active' : ''}" data-qcat="all">✦ Все</button>`,
      ...catEntries.map(([id, c]) =>
        `<button type="button" class="q-chip ${this.filterCat === id ? 'active' : ''}" data-qcat="${esc(id)}">${esc(c.icon)} ${esc(c.label)}</button>`
      )
    ].join('');

    const renderReadyCard = (t) => {
      const c = this.store.getCat(t);
      const todayMine = this.store.logsFor(t.id).filter(l => sameDay(l.ts, new Date())).length;
      const capTag = t.taskType === 'milestone' ? 'Веха' : `${todayMine}/${t.dailyCap} сегодня`;
      return `<article class="q-card" data-inspect-id="${esc(t.id)}" style="--q-accent:${esc(c.color || 'var(--color-primary)')}">
        <div class="q-card-main">
          <div class="q-icon">${esc(c.icon)}</div>
          <div class="q-body">
            <div class="q-title">${esc(t.name)}</div>
            <div class="q-meta">${esc(c.label)} · ${esc(capTag)}</div>
            ${t.desc ? `<div class="q-desc">${esc(t.desc)}</div>` : ''}
          </div>
        </div>
        <button type="button" class="q-btn q-btn-claim" data-qact="claim" data-id="${esc(t.id)}">
          ✓ Готово <span>+${t.xpReward} XP</span>
        </button>
      </article>`;
    };

    const renderUnlockCard = (t) => {
      const c = this.store.getCat(t);
      const canAfford = this.store.state.points >= t.cost;
      return `<article class="q-card q-card-unlock" data-inspect-id="${esc(t.id)}" style="--q-accent:${esc(c.color || 'var(--color-primary)')}">
        <div class="q-card-main">
          <div class="q-icon">${esc(c.icon)}</div>
          <div class="q-body">
            <div class="q-title">${esc(t.name)}</div>
            <div class="q-meta">${esc(c.label)} · +${t.xpReward} XP${t.taskType === 'milestone' ? ' · Веха' : ''}</div>
            ${t.desc ? `<div class="q-desc">${esc(t.desc)}</div>` : ''}
          </div>
        </div>
        <button type="button" class="q-btn ${canAfford ? 'q-btn-unlock' : 'q-btn-locked'}" data-qact="unlock" data-id="${esc(t.id)}" ${canAfford ? '' : 'disabled'}>
          ${canAfford ? `Открыть · ${t.cost} оч.` : `Нужно ${t.cost} оч.`}
        </button>
      </article>`;
    };

    const renderRestCard = ({ t, evalRes }) => {
      const c = this.store.getCat(t);
      const badge = evalRes.status === 'done' ? 'Веха ✓'
        : evalRes.status === 'done_today' ? 'Сегодня ✓'
          : evalRes.status === 'cooldown' ? `Через ${evalRes.waitHours} ч`
            : 'Лимит дня';
      return `<div class="q-rest-row" data-inspect-id="${esc(t.id)}">
        <span class="q-rest-icon">${esc(c.icon)}</span>
        <span class="q-rest-name">${esc(t.name)}</span>
        <span class="q-rest-badge">${esc(badge)}</span>
      </div>`;
    };

    const branchCards = catEntries.map(([id, c]) => {
      const list = allTasks.filter(t => t.cat === id);
      const done = list.filter(t => this.store.isLearned(t.id)).length;
      const readyHere = list.filter(t => this.store.isLearned(t.id) && this.store.evaluateClaim(t).ok).length;
      const pct = Math.round((done / list.length) * 100);
      return `<button type="button" class="branch-card" data-open-cat="${esc(id)}" style="--b-color:${esc(c.color)}">
        <div class="branch-top">
          <span class="branch-icon">${esc(c.icon)}</span>
          <span class="branch-count">${done}/${list.length}</span>
        </div>
        <div class="branch-name">${esc(c.label)}</div>
        <div class="bar"><i style="width:${pct}%;background:${esc(c.color)}"></i></div>
        ${readyHere ? `<div class="branch-ready">${readyHere} готово</div>` : ''}
      </button>`;
    }).join('');

    const showUnlockFirst = readyList.length === 0 && unlockList.length > 0;

    const readySection = readyList.length ? `
      <section class="q-section">
        <div class="q-section-head">
          <h2>Сделать сегодня</h2>
          <span class="q-pill">${readyList.length}</span>
        </div>
        <div class="q-list">${readyList.map(renderReadyCard).join('')}</div>
      </section>` : '';

    const unlockSection = unlockList.length ? `
      <section class="q-section">
        <div class="q-section-head">
          <h2>${showUnlockFirst ? 'Выбери первые квесты' : 'Можно открыть'}</h2>
          <span class="q-pill">${this.store.state.points} оч.</span>
        </div>
        ${showUnlockFirst ? '<p class="q-tip">Открой 2–3 простые задачи на старт — они сразу появятся в списке на сегодня.</p>' : ''}
        <div class="q-list">${unlockList.slice(0, showUnlockFirst ? 12 : 6).map(renderUnlockCard).join('')}</div>
      </section>` : '';

    const emptyNotice = (!readyList.length && !unlockList.length) ? `
      <div class="q-empty">
        <div class="q-empty-icon">${restList.length ? '🎉' : '✦'}</div>
        <div class="q-empty-title">${restList.length ? 'На сегодня всё выполнено!' : 'В этой ветке пока пусто'}</div>
        <div class="note">${restList.length ? 'Отдохни или открой новый шаг на карте.' : 'Создай задачу вручную или попроси Джарвиса разложить цель.'}</div>
      </div>` : '';

    this.rootEl.innerHTML = `<div class="mv-inner">
      <section class="q-hero">
        <div class="q-hero-top">
          <div>
            <div class="q-hero-lvl">Уровень ${lvl} · ${xpPct}/100 XP</div>
            <div class="q-hero-sub">${streak > 0 ? `🔥 Серия: ${streak} дн.` : 'Сделай 1 шаг сегодня'} · Сегодня ${todayLogs}/${maxDay}</div>
          </div>
          <div class="q-hero-actions">
            <button type="button" class="q-mini-cta" data-qquick="add">+ Задача</button>
            <button type="button" class="q-mini-cta q-mini-ai" data-qquick="mentor" aria-label="Джарвис">🤖</button>
          </div>
        </div>
        <div class="bar q-hero-bar"><i style="width:${xpPct}%;background:var(--color-primary)"></i></div>
      </section>

      <div class="q-chips" role="tablist" aria-label="Фильтр по веткам">${filterChips}</div>

      ${showUnlockFirst ? unlockSection + readySection : readySection + unlockSection}
      ${emptyNotice}

      ${restList.length ? `
        <details class="q-details" id="q-done-details" ${this.doneExpanded ? 'open' : ''}>
          <summary>Выполнено или на паузе (${restList.length})</summary>
          <div class="q-rest-list">${restList.map(renderRestCard).join('')}</div>
        </details>` : ''}

      <section class="q-section" style="margin-top:18px">
        <div class="q-section-head">
          <h2>Ветки на карте</h2>
          <button type="button" class="q-link-btn" data-qquick="map">Открыть карту →</button>
        </div>
        <div class="branch-grid">${branchCards}</div>
      </section>
    </div>`;
  }
}
