import { $, esc, sameDay } from '../core/types.js';
import { showToast } from './toast.js';
import { buildProgressHTML, buildJournalHTML } from './quests.js';

export class DockController {
  constructor(store, callbacks = {}) {
    this.store = store;
    this.callbacks = callbacks;
    this.dockEl = $('dock');
    this.handleEl = $('dock-handle');
    this.tabs = document.querySelectorAll('.dock-tab');
    this.paneNode = $('pane-node');
    this.paneProgress = $('pane-progress');
    this.paneJournal = $('pane-journal');
    this.activeTab = 'node';

    this.initEvents();
  }

  initEvents() {
    if (this.handleEl) {
      this.handleEl.addEventListener('click', () => {
        if (this._suppressClick) {
          this._suppressClick = false;
          return;
        }
        const isOpen = this.dockEl.dataset.open === 'true';
        this.setOpen(!isOpen);
      });

      // Swipe up/down gesture for natural mobile bottom sheet
      let startY = null;
      this.handleEl.addEventListener('pointerdown', (e) => {
        startY = e.clientY;
        try { this.handleEl.setPointerCapture(e.pointerId); } catch (_) {}
      });
      this.handleEl.addEventListener('pointerup', (e) => {
        if (startY === null) return;
        const dy = e.clientY - startY;
        startY = null;
        if (Math.abs(dy) > 24) {
          this._suppressClick = true;
          this.setOpen(dy < 0);
        }
      });
      this.handleEl.addEventListener('pointercancel', () => { startY = null; });
    }

    this.tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        const isSame = target === this.activeTab;
        const isOpen = this.dockEl?.dataset.open === 'true';
        this.setTab(target);
        if (window.matchMedia('(max-width: 820px)').matches) {
          this.setOpen(isSame ? !isOpen : true);
        }
      });
    });

    if (this.paneNode) {
      this.paneNode.addEventListener('click', (e) => this.handlePaneAction(e));
    }

    if (this.paneJournal) {
      this.paneJournal.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-undo-log]');
        if (!btn) return;
        if (this.store.undoLog(btn.dataset.undoLog)) {
          showToast('Отметка отменена', 'info');
        }
      });
    }
  }

  setOpen(open) {
    if (!this.dockEl) return;
    this.dockEl.dataset.open = open ? 'true' : 'false';
  }

  setTab(tabName) {
    this.activeTab = tabName;
    this.tabs.forEach(t => {
      const match = t.dataset.tab === tabName;
      t.setAttribute('aria-selected', match ? 'true' : 'false');
    });
    if (this.paneNode) this.paneNode.hidden = tabName !== 'node';
    if (this.paneProgress) this.paneProgress.hidden = tabName !== 'progress';
    if (this.paneJournal) this.paneJournal.hidden = tabName !== 'journal';
    this.render();
  }

  handlePaneAction(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const selectedId = this.store.state.selected;
    const sk = this.store.skillMap[selectedId];

    if (act === 'claim') {
      if (!sk) return;
      if (!this.store.isLearned(sk.id)) {
        const res = this.store.unlockTask(sk.id);
        if (res.success) {
          try { navigator.vibrate?.(16); } catch (_) {}
          showToast(`Нода «${res.name}» открыта!`, 'success', {
            label: 'Отменить',
            onAction: () => {
              if (this.store.relockTask(sk.id)) showToast('Открытие отменено, очки возвращены', 'info');
            }
          });
          this.callbacks.onNodeUnlocked?.(sk);
        } else {
          showToast(res.reason, 'warning');
        }
      } else {
        const res = this.store.addClaim(sk.id);
        if (res.success) {
          try { navigator.vibrate?.(res.lvlUp ? [20, 40, 30] : 14); } catch (_) {}
          this.callbacks.onNodeClaimed?.(sk, res.gain);
          const msg = res.lvlUp
            ? `УРОВЕНЬ ${res.newLvl}! (+${res.gain} XP)`
            : res.suspicious
              ? `Быстрая серия: +${res.gain} XP (урезано)`
              : `+${res.gain} XP и +1 очко!`;
          showToast(msg, res.suspicious ? 'warning' : 'success', {
            label: 'Отменить',
            onAction: () => {
              if (this.store.undoLog(res.logId)) showToast('Отметка отменена', 'info');
            }
          });
        } else {
          showToast(res.reason, 'warning');
        }
      }
      this.render();
    } else if (act === 'edit') {
      if (sk && sk.id !== 'root' && this.callbacks.onEditTask) {
        this.callbacks.onEditTask(sk.id);
      }
    } else if (act === 'delete') {
      if (sk && sk.id !== 'root') {
        if (confirm(`Удалить задачу «${sk.name}»? Связи её потомков переподключатся к её родителям.`)) {
          this.store.deleteNode(sk.id);
          showToast(`Задача «${sk.name}» удалена`, 'info');
          this.render();
        }
      }
    } else if (act === 'center') {
      if (sk && this.callbacks.onCenterTask) {
        this.callbacks.onCenterTask(sk.id);
      }
    } else if (act === 'goto') {
      const targetId = btn.dataset.node;
      if (targetId && this.callbacks.onGotoTask) {
        this.callbacks.onGotoTask(targetId);
      }
    } else if (act === 'rmdep') {
      e.stopPropagation();
      const depId = btn.dataset.dep;
      if (sk && depId) {
        sk.deps = sk.deps.filter(d => d !== depId);
        if (!sk.deps.length && sk.id !== 'root') sk.deps = ['root'];
        this.store.recomputeTiers();
        this.store.notify();
        showToast('Связь удалена', 'info');
        this.render();
      }
    }
  }

  render() {
    this.renderNodePane();
    this.renderProgressPane();
    this.renderJournalPane();
  }

  renderNodePane() {
    if (!this.paneNode) return;
    const selectedId = this.store.state.selected;
    const sk = this.store.skillMap[selectedId];

    if (!sk) {
      this.paneNode.innerHTML = '<div class="empty">Нажми на ноду в дереве, чтобы увидеть детали.</div>';
      return;
    }

    const cat = this.store.getCat(sk);
    const L = this.store.isLearned(sk.id);
    const A = this.store.isAvailable(sk.id);
    const root = sk.id === 'root';

    let status = '', cls = 'lock';
    if (root) {
      status = 'Стартовая точка сборки';
      cls = 'ok';
    } else if (!L) {
      if (A) {
        status = this.store.state.points >= sk.cost ? `Можно открыть за ${sk.cost} очк.` : `Нужно ${sk.cost} очк., у тебя ${this.store.state.points}`;
        cls = this.store.state.points >= sk.cost ? 'warn' : 'lock';
      } else {
        const need = sk.deps.filter(d => !this.store.isLearned(d)).map(d => this.store.skillMap[d]?.name).filter(Boolean);
        status = 'Закрыта: сначала ' + (need.join(', ') || 'родительские ноды');
        cls = 'lock';
      }
    } else {
      const c = this.store.evaluateClaim(sk);
      status = c.ok ? (sk.taskType === 'milestone' ? 'Веха выполнена' : 'Открыта · можно отметить') : c.reason;
      cls = c.ok ? 'ok' : 'warn';
    }

    const today = this.store.logsFor(sk.id).filter(l => sameDay(l.ts, new Date())).length;
    const chips = (sk.deps || []).map(d => {
      const p = this.store.skillMap[d];
      const pName = p ? p.name : d;
      const pCat = p ? this.store.getCat(p) : { icon: '' };
      const pDone = this.store.isLearned(d);
      return `<span class="chip" data-act="goto" data-node="${esc(d)}" style="cursor:pointer" title="Перейти к этой задаче">${esc(pCat.icon)} ${esc(pName)} ${pDone ? '✓' : '🔒'}${root ? '' : `<button type="button" data-act="rmdep" data-dep="${esc(d)}" aria-label="Убрать связь с ${esc(pName)}" title="Убрать связь">×</button>`}</span>`;
    }).join('');

    this.paneNode.innerHTML = `
      <div class="h-title"><span>${esc(cat.icon)}</span><span>${esc(sk.name)}</span></div>
      <div class="note" style="margin-top:2px">${esc(cat.label)}${sk.taskType === 'milestone' ? ' · веха' : ''}</div>
      <div class="status ${cls}">${esc(status)}</div>
      ${sk.desc ? `<p class="muted" style="font-size:var(--text-sm);line-height:1.5;margin-top:8px">${esc(sk.desc)}</p>` : ''}
      ${root ? '' : `<div class="node-meta">
        <div class="meta-cell"><b>${sk.cost}</b><span>цена</span></div>
        <div class="meta-cell"><b>+${sk.xpReward}</b><span>XP</span></div>
        <div class="meta-cell"><b>${today}/${sk.dailyCap}</b><span>сегодня</span></div>
      </div>`}
      ${root ? '' : `<div class="section-label">Зависит от</div><div class="chips">${chips || '<span class="note">нет</span>'}</div>`}
      <div class="actions">
        ${root ? '' : `<button type="button" class="btn-primary wide" data-act="claim">${L ? 'Отметить выполнение' : `Открыть (${sk.cost} очк.)`}</button>
        <button type="button" class="mini-btn" data-act="edit">Редактировать</button><button type="button" class="mini-btn danger" data-act="delete">Удалить</button>`}
        <button type="button" class="mini-btn wide" data-act="center">Показать на карте</button>
      </div>`;
  }

  renderProgressPane() {
    if (!this.paneProgress) return;
    this.paneProgress.innerHTML = buildProgressHTML(this.store, { interactiveCats: false });
  }

  renderJournalPane() {
    if (!this.paneJournal) return;
    this.paneJournal.innerHTML = buildJournalHTML(this.store, 15);
  }
}
