import { esc } from '../core/types.js';

export class TooltipController {
  constructor(store) {
    this.store = store;
    this.el = document.getElementById('tooltip');
    this.nameEl = document.getElementById('tt-name');
    this.catEl = document.getElementById('tt-cat');
    this.descEl = document.getElementById('tt-desc');
    this.statsEl = document.getElementById('tt-stats');
    this.statusEl = document.getElementById('tt-status');
  }

  showTask(sk, screenX, screenY) {
    if (!this.el || !sk) return;
    const cat = this.store.getCat(sk);
    const L = this.store.isLearned(sk.id);
    const A = this.store.isAvailable(sk.id);
    const root = sk.id === 'root';

    let status = '', cls = 'lock';
    if (root) {
      status = 'Стартовая точка';
      cls = 'ok';
    } else if (!L) {
      if (A) {
        status = this.store.state.points >= sk.cost ? `Доступно · ${sk.cost} очк.` : `Нужно ${sk.cost} очк.`;
        cls = this.store.state.points >= sk.cost ? 'warn' : 'lock';
      } else {
        const need = sk.deps.filter(d => !this.store.isLearned(d)).map(d => this.store.skillMap[d]?.name).filter(Boolean);
        status = 'Закрыто: сначала ' + (need.slice(0, 2).join(', ') + (need.length > 2 ? '...' : ''));
        cls = 'lock';
      }
    } else {
      const c = this.store.evaluateClaim(sk);
      status = c.ok ? (sk.taskType === 'milestone' ? 'Веха выполнена' : 'Открыта · можно отметить') : c.reason;
      cls = c.ok ? 'ok' : 'warn';
    }

    this.nameEl.textContent = `${cat.icon} ${sk.name}`;
    this.catEl.textContent = `${cat.label}${sk.tier ? ` · Уровень ${sk.tier}` : ''}${sk.taskType === 'milestone' ? ' · Веха' : ''}`;
    this.descEl.textContent = sk.desc || '';
    this.descEl.style.display = sk.desc ? 'block' : 'none';

    if (sk.stats && Object.keys(sk.stats).length) {
      this.statsEl.innerHTML = Object.entries(sk.stats).map(([k, v]) =>
        `<span class="tt-stat-pill"><b>${esc(k)}</b>: ${esc(String(v))}</span>`
      ).join(' ');
      this.statsEl.style.display = 'flex';
    } else {
      this.statsEl.style.display = 'none';
    }

    this.statusEl.textContent = status;
    this.statusEl.className = `status ${cls}`;
    this.position(screenX, screenY);
  }

  showCluster(cluster, screenX, screenY) {
    if (!this.el || !cluster) return;
    const total = cluster.count ?? cluster.totalCount ?? 0;
    const done = cluster.done ?? cluster.learnedCount ?? 0;
    const avail = cluster.avail ?? cluster.availableCount ?? 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    this.nameEl.textContent = `${cluster.icon} Кластер «${cluster.label}»`;
    this.catEl.textContent = `Прогресс: ${done} / ${total} (${pct}%)`;
    this.descEl.textContent = 'Нажми на сферу, чтобы погрузиться внутрь этой ветки развития.';
    this.descEl.style.display = 'block';
    this.statsEl.style.display = 'none';
    this.statusEl.textContent = pct === 100 ? 'Ветка завершена полностью' : `Доступно к открытию: ${avail}`;
    this.statusEl.className = `status ${pct === 100 ? 'ok' : avail > 0 ? 'warn' : 'lock'}`;
    this.position(screenX, screenY);
  }

  position(x, y) {
    this.el.classList.add('show');
    const pad = 16;
    const w = this.el.offsetWidth || 260;
    const h = this.el.offsetHeight || 120;
    const maxX = Math.max(pad, window.innerWidth - w - pad);
    const maxY = Math.max(pad, window.innerHeight - h - pad);
    const left = Math.max(pad, Math.min(x + 18, maxX));
    const top = Math.max(pad, Math.min(y + 18, maxY));
    this.el.style.left = `${left}px`;
    this.el.style.top = `${top}px`;
  }

  hide() {
    if (this.el) this.el.classList.remove('show');
  }
}
