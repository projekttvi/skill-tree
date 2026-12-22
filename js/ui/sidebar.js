import { $, esc, nowISO } from '../core/types.js';
import { sanitizeGraph } from '../core/graph.js';
import { DEFAULT_CATEGORIES, DEFAULT_TASKS } from '../state/defaults.js';
import { normTask } from '../state/store.js';
import { showToast } from './toast.js';

export class SidebarController {
  constructor(store, callbacks = {}) {
    this.store = store;
    this.callbacks = callbacks;

    this.sidebarEl = $('sidebar');
    this.burgerEl = $('burger');
    this.backdropEl = $('backdrop');
    this.searchInput = $('search-input');
    this.categoryTabs = $('category-tabs');
    this.skillList = $('skill-list');
    this.importFileInput = $('import-file');

    this.initEvents();
  }

  initEvents() {
    this.burgerEl?.addEventListener('click', () => this.toggleDrawer());
    this.backdropEl?.addEventListener('click', () => this.closeDrawer());

    this.searchInput?.addEventListener('input', () => {
      this.store.state.filterText = (this.searchInput.value || '').trim().toLowerCase();
      this.renderSkillList();
      if (this.callbacks.onFilterChange) this.callbacks.onFilterChange();
    });

    $('open-create-task')?.addEventListener('click', () => {
      this.closeDrawer();
      if (this.callbacks.onOpenCreateTask) this.callbacks.onOpenCreateTask();
    });

    $('open-create-category')?.addEventListener('click', () => {
      this.closeDrawer();
      if (this.callbacks.onOpenCreateCategory) this.callbacks.onOpenCreateCategory();
    });

    $('fit-btn-side')?.addEventListener('click', () => {
      this.closeDrawer();
      if (this.callbacks.onFitAll) this.callbacks.onFitAll();
    });

    $('layout-btn-side')?.addEventListener('click', () => {
      this.closeDrawer();
      if (this.callbacks.onLayoutDag) this.callbacks.onLayoutDag();
    });

    $('export-json')?.addEventListener('click', () => this.exportJson());

    $('import-json')?.addEventListener('click', () => {
      this.importFileInput?.click();
    });

    $('load-demo-btn')?.addEventListener('click', () => this.loadDemo());
    $('add-points-btn')?.addEventListener('click', () => {
      this.store.state.points += 3;
      this.store.notify();
      showToast('+3 очка добавлено', 'info');
    });

    this.importFileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) this.importJsonFile(file);
      e.target.value = '';
    });

    $('reset-btn')?.addEventListener('click', () => this.confirmReset());
  }

  openDrawer() {
    this.sidebarEl?.classList.add('open');
    this.backdropEl?.classList.add('show');
    this.burgerEl?.setAttribute('aria-expanded', 'true');
  }

  closeDrawer() {
    this.sidebarEl?.classList.remove('open');
    this.backdropEl?.classList.remove('show');
    this.burgerEl?.setAttribute('aria-expanded', 'false');
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
  }

  toggleDrawer() {
    if (this.sidebarEl?.classList.contains('open')) {
      this.closeDrawer();
    } else {
      this.openDrawer();
    }
  }

  renderCategoryTabs() {
    if (!this.categoryTabs) return;
    const current = this.store.state.filterCat;
    const cats = [{ id: 'all', label: 'Все', icon: '✦' }, ...Object.entries(this.store.state.categories).map(([id, c]) => ({ id, label: c.label, icon: c.icon }))];

    this.categoryTabs.innerHTML = cats.map(c =>
      `<button class="tab-btn ${c.id === current ? 'active' : ''}" data-cat="${esc(c.id)}" type="button">${esc(c.icon)} ${esc(c.label)}</button>`
    ).join('');

    this.categoryTabs.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.store.state.filterCat = btn.dataset.cat;
        this.renderCategoryTabs();
        this.renderSkillList();
        if (this.callbacks.onFilterChange) this.callbacks.onFilterChange();
      });
    });
  }

  renderSkillList() {
    if (!this.skillList) return;
    const cat = this.store.state.filterCat;
    const q = this.store.state.filterText;

    const list = this.store.state.tasks.filter(t => {
      if (cat !== 'all' && t.cat !== cat && t.id !== 'root') return false;
      if (q && !t.name.toLowerCase().includes(q) && !(t.desc || '').toLowerCase().includes(q)) return false;
      return true;
    });

    if (!list.length) {
      this.skillList.innerHTML = '<div class="empty">Ничего не найдено</div>';
      return;
    }

    this.skillList.innerHTML = list.map(t => {
      const isL = this.store.isLearned(t.id);
      const isA = this.store.isAvailable(t.id);
      const isSel = this.store.state.selected === t.id;
      const c = this.store.getCat(t);
      const badge = isL ? '✓' : (isA ? `${t.cost}о` : '🔒');
      const badgeCls = isL ? 'ok' : (isA ? 'warn' : 'lock');

      return `
        <div class="skill-item ${isSel ? 'active' : ''} ${isL ? 'learned' : ''}" data-id="${esc(t.id)}" tabindex="0" role="button">
          <div class="skill-icon-sm" style="color:${esc(c.color)}">${esc(c.icon)}</div>
          <div class="skill-info">
            <div class="skill-name">${esc(t.name)}</div>
            <div class="skill-sub">${esc(c.label)}${t.tier ? ` · T${t.tier}` : ''}</div>
          </div>
          <span class="si-badge ${badgeCls}">${esc(badge)}</span>
        </div>
      `;
    }).join('');

    this.skillList.querySelectorAll('.skill-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        this.store.state.selected = id;
        this.renderSkillList();
        if (this.callbacks.onSelectTask) {
          this.callbacks.onSelectTask(id);
        }
        if (window.innerWidth <= 820) {
          this.closeDrawer();
        }
      });
    });
  }

  exportJson() {
    const payload = {
      app: 'task-skill-tree-editor',
      version: 2,
      exportedAt: nowISO(),
      categories: this.store.state.categories,
      tasks: this.store.state.tasks,
      logs: this.store.state.logs,
      meta: {
        points: this.store.state.points,
        xp: this.store.state.xp,
        totalCompletions: this.store.state.totalCompletions,
        learned: [...this.store.learned],
        antiCheat: this.store.state.antiCheat
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `task-tree-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Дерево экспортировано в JSON', 'success');
  }

  importPayload(data) {
    if (!data || typeof data !== 'object') throw new Error('Некорректный JSON-файл.');
    if (!data.categories || typeof data.categories !== 'object') throw new Error('Отсутствует объект categories.');
    if (!Array.isArray(data.tasks)) throw new Error('Отсутствует массив tasks.');

    const ids = new Set();
    data.tasks.forEach(t => {
      if (!t || !t.id || !t.name) throw new Error('У каждой задачи должны быть id и name.');
      if (ids.has(String(t.id))) throw new Error('Дубликат id: ' + t.id);
      ids.add(String(t.id));
    });

    if (!ids.has('root')) throw new Error('В дереве должна быть нода root.');

    const st = {
      categories: data.categories,
      tasks: data.tasks.map(normTask)
    };
    sanitizeGraph(st, DEFAULT_CATEGORIES, DEFAULT_TASKS);

    this.store.state.categories = st.categories;
    this.store.state.tasks = st.tasks;
    this.store.state.logs = Array.isArray(data.logs)
      ? data.logs.slice(0, 500).sort((a, b) => new Date(b.ts) - new Date(a.ts))
      : [];

    if (data.meta) {
      if (Number.isFinite(data.meta.points)) this.store.state.points = data.meta.points;
      if (Number.isFinite(data.meta.xp)) this.store.state.xp = data.meta.xp;
      if (Number.isFinite(data.meta.totalCompletions)) this.store.state.totalCompletions = data.meta.totalCompletions;
      if (Array.isArray(data.meta.learned)) this.store.learned = new Set(data.meta.learned);
    }

    this.store.state.clusterView = null;
    this.store.state.selected = 'root';
    this.store.rebuildMap();
    this.store.recomputeTiers();
    this.store.normalizeLearned();
    this.store.notify();
  }

  importJsonFile(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        if (!confirm('Заменить текущее дерево задачами из файла?')) return;
        this.importPayload(JSON.parse(r.result));
        this.closeDrawer();
        showToast('Дерево успешно импортировано', 'success');
        if (this.callbacks.onImportDone) this.callbacks.onImportDone();
      } catch (err) {
        showToast('Ошибка импорта: ' + err.message, 'warning');
      }
    };
    r.onerror = () => showToast('Не удалось прочитать файл', 'warning');
    r.readAsText(file);
  }

  async loadDemo() {
    if (!confirm('Загрузить готовое демо-дерево (59 задач, 16 уровень) с историей прокачки? Текущие данные будут заменены.')) {
      return;
    }
    try {
      const res = await fetch('./demo-showcase-tree.json');
      if (!res.ok) throw new Error('Не найден файл demo-showcase-tree.json');
      const data = await res.json();
      this.importPayload(data);
      this.closeDrawer();
      showToast('Загружено демо-дерево (59 задач, Уровень 16)!', 'success');
      if (this.callbacks.onImportDone) this.callbacks.onImportDone();
    } catch (err) {
      showToast('Ошибка загрузки демо: ' + err.message, 'warning');
    }
  }

  confirmReset() {
    if (confirm('Сбросить всё дерево к начальному состоянию? Весь прогресс и добавленные задачи будут очищены.')) {
      this.store.resetAll();
    }
  }

  render() {
    this.renderCategoryTabs();
    this.renderSkillList();
  }
}
