import { $, esc, clamp, num, uid, isMobile } from '../core/types.js';
import { descendantsOf, breakCycles } from '../core/graph.js';
import { showToast } from './toast.js';

export const ICON_PRESETS = ['📘','🧠','💼','🛠️','🏃','🫀','🌿','🏡','💰','🎨','🎯','⚙️','🔥','🧪','📚','🧭','🧱','🕯️','🎵','🧹','🥗','💤','🧘','🧩'];

export class TaskModalController {
  constructor(store, callbacks = {}) {
    this.store = store;
    this.callbacks = callbacks;
    this.editingId = null;
    this.chosenIcon = '📘';
    this.formChecked = new Set();
    this.formExcluded = new Set();

    this.taskModal = $('task-modal');
    this.catModal = $('category-modal');
    this.backdrop = $('backdrop');

    this.initEvents();
  }

  initEvents() {
    $('close-task-modal')?.addEventListener('click', () => this.closeTaskModal());
    $('close-category-modal')?.addEventListener('click', () => this.closeCatModal());

    // Close modal when clicking overlay outside modal-card
    this.taskModal?.addEventListener('click', (e) => {
      if (e.target === this.taskModal) this.closeTaskModal();
    });
    this.catModal?.addEventListener('click', (e) => {
      if (e.target === this.catModal) this.closeCatModal();
    });

    $('parent-filter')?.addEventListener('input', () => {
      this.renderParentList();
    });

    $('task-parents')?.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"]');
      if (!cb) return;
      if (cb.checked) {
        this.formChecked.add(cb.value);
      } else {
        this.formChecked.delete(cb.value);
      }
    });

    $('save-task')?.addEventListener('click', () => this.saveTask());

    $('icon-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.icon-choice');
      if (!btn) return;
      this.chosenIcon = btn.dataset.icon;
      $('cat-icon-custom').value = '';
      this.renderIconGrid();
    });

    $('save-category')?.addEventListener('click', () => this.saveCategory());
  }

  freeSpot(x, y) {
    const taken = (px, py) => this.store.state.tasks.some(t => Math.hypot(t.x - px, t.y - py) < 1.3);
    if (!taken(x, y)) return { x, y };
    for (let r = 1; r < 14; r++) {
      for (let k = 0; k < 8 * r; k++) {
        const a = k / (8 * r) * Math.PI * 2;
        const px = x + Math.cos(a) * 1.1 * r;
        const py = y + Math.sin(a) * 1.1 * r;
        if (!taken(px, py)) return { x: +px.toFixed(2), y: +py.toFixed(2) };
      }
    }
    return { x, y };
  }

  openTaskModal(id = null) {
    this.editingId = id;
    const sk = id ? this.store.skillMap[id] : null;
    if (id && (!sk || id === 'root')) {
      showToast('Эту ноду нельзя редактировать', 'warning');
      return;
    }

    $('task-modal-title').textContent = sk ? 'Редактировать задачу' : 'Новая задача';
    $('task-modal-sub').textContent = sk ? 'Изменения применятся сразу, прогресс сохранится.' : 'Создай ноду и выбери, от каких задач она зависит.';
    $('save-task').textContent = sk ? 'Сохранить изменения' : 'Создать ноду';

    this.fillCategorySelect(sk ? sk.cat : (this.store.state.clusterView || (this.store.skillMap[this.store.state.selected]?.cat !== 'core' ? this.store.skillMap[this.store.state.selected]?.cat : null)));

    $('task-name').value = sk ? sk.name : '';
    $('task-desc').value = sk ? sk.desc : '';
    $('task-cost').value = sk ? sk.cost : 2;
    $('task-type').value = sk ? sk.taskType : 'repeatable';
    $('task-gap').value = sk ? sk.proofGapHours : 24;
    $('task-xp').value = sk ? sk.xpReward : 20;
    $('task-cap').value = sk ? sk.dailyCap : 1;
    $('parent-filter').value = '';

    const defaultParent = this.store.state.selected && this.store.skillMap[this.store.state.selected] ? this.store.state.selected : 'root';
    this.formChecked = new Set(sk ? sk.deps : [defaultParent]);
    this.formExcluded = sk ? descendantsOf(sk.id, this.store.state.tasks, this.store.skillMap) : new Set();
    this.renderParentList();

    this.openModal(this.taskModal);
    if (!isMobile()) $('task-name')?.focus();
  }

  closeTaskModal() {
    this.closeModal(this.taskModal);
  }

  openCatModal() {
    $('cat-name').value = '';
    $('cat-color').value = '#3f8f7f';
    $('cat-icon-custom').value = '';
    this.chosenIcon = '📘';
    this.renderIconGrid();
    this.openModal(this.catModal);
    if (!isMobile()) $('cat-name')?.focus();
  }

  closeCatModal() {
    this.closeModal(this.catModal);
  }

  openModal(modal) {
    if (!modal) return;
    modal.classList.add('open');
    this.backdrop?.classList.add('show');
  }

  closeModal(modal) {
    if (!modal) return;
    modal.classList.remove('open');
    this.backdrop?.classList.remove('show');
  }

  fillCategorySelect(selected) {
    const sel = $('task-cat');
    if (!sel) return;
    sel.innerHTML = Object.entries(this.store.state.categories)
      .filter(([id]) => id !== 'core')
      .map(([id, v]) => `<option value="${esc(id)}">${esc(v.icon)} ${esc(v.label)}</option>`)
      .join('');
    if (selected && this.store.state.categories[selected]) {
      sel.value = selected;
    }
  }

  renderParentList() {
    const q = ($('parent-filter')?.value || '').trim().toLowerCase();
    const box = $('task-parents');
    if (!box) return;

    box.innerHTML = this.store.state.tasks
      .filter(t => !this.formExcluded.has(t.id) && (!q || t.name.toLowerCase().includes(q) || this.formChecked.has(t.id)))
      .map(t => `<label class="parent-row"><input type="checkbox" value="${esc(t.id)}" ${this.formChecked.has(t.id) ? 'checked' : ''}><span>${esc(this.store.getCat(t).icon)} ${esc(t.name)}</span></label>`)
      .join('') || '<div class="empty">Нет подходящих задач</div>';
  }

  renderIconGrid() {
    const grid = $('icon-grid');
    if (!grid) return;
    grid.innerHTML = ICON_PRESETS.map(i =>
      `<button type="button" class="icon-choice ${i === this.chosenIcon ? 'active' : ''}" data-icon="${esc(i)}">${esc(i)}</button>`
    ).join('');
  }

  saveTask() {
    const name = $('task-name')?.value.trim();
    if (!name) {
      showToast('Введи название задачи', 'warning');
      return;
    }

    const cat = $('task-cat')?.value || 'core';
    const desc = $('task-desc')?.value.trim() || '';
    const cost = clamp(Math.round(num($('task-cost')?.value, 2)), 1, 5);
    const taskType = $('task-type')?.value === 'milestone' ? 'milestone' : 'repeatable';
    const proofGapHours = clamp(num($('task-gap')?.value, 24), 1, 168);
    const xpReward = clamp(Math.round(num($('task-xp')?.value, 20)), 5, 100);
    const dailyCap = clamp(Math.round(num($('task-cap')?.value, 1)), 1, 5);

    let deps = [...this.formChecked].filter(d => !this.formExcluded.has(d));
    if (!deps.length) deps = ['root'];

    if (this.editingId) {
      const sk = this.store.skillMap[this.editingId];
      if (sk) {
        sk.name = name;
        sk.cat = cat;
        sk.desc = desc;
        sk.cost = cost;
        sk.taskType = taskType;
        sk.proofGapHours = proofGapHours;
        sk.xpReward = xpReward;
        sk.dailyCap = dailyCap;
        sk.deps = deps;
      }
      breakCycles(this.store.state.tasks);
      showToast('Задача обновлена', 'success');
    } else {
      let anchor = { x: 0, y: 0 };
      const firstParent = this.store.skillMap[deps[0]];
      if (firstParent) anchor = { x: firstParent.x, y: firstParent.y };
      const spot = this.freeSpot(anchor.x + 1.2, anchor.y + 0.8);

      const newTask = {
        id: uid('task'),
        name,
        cat,
        desc,
        x: spot.x,
        y: spot.y,
        deps,
        cost,
        tier: 1,
        stats: {},
        taskType,
        proofGapHours,
        xpReward,
        dailyCap
      };
      this.store.state.tasks.push(newTask);
      this.store.state.selected = newTask.id;
      showToast('Нода создана', 'success');
    }

    this.store.rebuildMap();
    this.store.recomputeTiers();
    this.store.notify();
    this.closeTaskModal();
    if (this.callbacks.onTaskSaved) {
      this.callbacks.onTaskSaved(this.editingId || this.store.state.selected);
    }
  }

  saveCategory() {
    const name = $('cat-name')?.value.trim();
    if (!name) {
      showToast('Введи название категории', 'warning');
      return;
    }
    const color = $('cat-color')?.value || '#3f8f7f';
    const custom = $('cat-icon-custom')?.value.trim();
    const icon = custom || this.chosenIcon || '✦';
    const id = uid('cat');

    this.store.state.categories[id] = { label: name, color, icon };
    this.store.notify();
    showToast(`Категория «${name}» создана`, 'success');
    this.closeCatModal();
    if (this.callbacks.onCategorySaved) {
      this.callbacks.onCategorySaved(id);
    }
  }
}
