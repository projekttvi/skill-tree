import { $ , isMobile } from './core/types.js';
import { TreeStore } from './state/store.js';
import { CanvasController } from './engine/canvas.js';
import { TreeDrawer } from './engine/drawer.js';
import { InputController } from './engine/input.js';
import { TooltipController } from './ui/tooltip.js';
import { DockController } from './ui/dock.js';
import { QuestsViewController } from './ui/quests.js';
import { TaskModalController } from './ui/modal-task.js';
import { MentorModalController } from './ui/modal-mentor.js';
import { SidebarController } from './ui/sidebar.js';
import { showToast } from './ui/toast.js';
import { computeDagLayout } from './core/layout.js';
import { dependsOn } from './core/graph.js';

class App {
  constructor() {
    this.store = new TreeStore();

    this.canvasEl = $('tree-canvas');
    this.wrapEl = $('canvas-wrap');
    this.dockEl = $('dock');

    this.canvasController = new CanvasController(this.canvasEl, this.wrapEl, this.dockEl, this.store);
    this.drawer = new TreeDrawer(this.canvasController, this.store);

    this.tooltip = new TooltipController(this.store);

    this.dock = new DockController(this.store, {
      onEditTask: (id) => this.taskModal.openTaskModal(id),
      onCenterTask: (id) => {
        const sk = this.store.skillMap[id];
        if (sk) this.canvasController.centerOn(sk);
      },
      onGotoTask: (id) => {
        const sk = this.store.skillMap[id];
        if (sk) {
          if (this.store.state.clusterView && (sk.cat !== this.store.state.clusterView || sk.id === 'root')) {
            this.exitCluster(false);
          }
          this.store.state.selected = sk.id;
          this.refreshAll();
          requestAnimationFrame(() => this.canvasController.centerOn(sk));
        }
      },
      onNodeUnlocked: (sk) => {
        const cat = this.store.getCat(sk);
        this.drawer.spawnBurst(sk, cat.color || this.currentTheme.primary, 'ОТКРЫТО!');
      },
      onNodeClaimed: (sk, gain) => {
        const cat = this.store.getCat(sk);
        this.drawer.spawnBurst(sk, cat.color || this.currentTheme.primary, `+${gain} XP`);
      }
    });

    this.taskModal = new TaskModalController(this.store, {
      onTaskSaved: (id) => {
        const sk = this.store.skillMap[id];
        if (sk && (!isMobile() || this.mobileView === 'map')) {
          this.canvasController.centerOn(sk);
        }
        this.refreshAll();
      },
      onCategorySaved: () => {
        this.refreshAll();
      }
    });

    this.quests = new QuestsViewController(this.store, {
      onOpenCreateTask: () => this.taskModal.openTaskModal(null),
      onOpenMentor: () => this.mentorModal.open(),
      onOpenMap: () => {
        this.setMobileView('map');
        requestAnimationFrame(() => this.canvasController.fitAll(260));
      },
      onOpenCluster: (catId) => {
        this.setMobileView('map');
        requestAnimationFrame(() => {
          this.canvasController.resize();
          this.enterCluster(catId);
        });
      },
      onInspectTask: (id) => {
        const sk = this.store.skillMap[id];
        if (!sk) return;
        this.setMobileView('map');
        this.store.state.selected = sk.id;
        requestAnimationFrame(() => {
          this.canvasController.resize();
          if (sk.cat && sk.cat !== 'core') {
            this.store.state.clusterView = sk.cat;
            this.syncBreadcrumbUI();
          }
          this.refreshAll();
          this.dock.setTab('node');
          this.dock.setOpen(true);
          this.canvasController.centerOn(sk, 0.9);
        });
      },
      onNodeUnlocked: (sk) => {
        const cat = this.store.getCat(sk);
        this.drawer.spawnBurst(sk, cat.color || this.currentTheme.primary, 'ОТКРЫТО!');
      },
      onNodeClaimed: (sk, gain) => {
        const cat = this.store.getCat(sk);
        this.drawer.spawnBurst(sk, cat.color || this.currentTheme.primary, `+${gain} XP`);
      }
    });

    this.mentorModal = new MentorModalController(this.store, {
      onBranchApplied: (catId) => {
        if (isMobile()) this.setMobileView('map');
        this.refreshAll();
        requestAnimationFrame(() => {
          this.canvasController.resize();
          this.enterCluster(catId);
          setTimeout(() => this.canvasController.fitAll(), 150);
        });
      }
    });

    this.sidebar = new SidebarController(this.store, {
      onOpenCreateTask: () => this.taskModal.openTaskModal(null),
      onOpenCreateCategory: () => this.taskModal.openCatModal(),
      onFitAll: () => {
        if (isMobile()) this.setMobileView('map');
        requestAnimationFrame(() => this.canvasController.fitAll());
      },
      onLayoutDag: () => {
        if (isMobile()) this.setMobileView('map');
        requestAnimationFrame(() => this.applyAutoLayout());
      },
      onFilterChange: () => this.canvasController.requestRender(),
      onSelectTask: (id) => {
        const sk = this.store.skillMap[id];
        if (sk) {
          if (isMobile()) this.setMobileView('map');
          if (this.store.state.clusterView && (sk.cat !== this.store.state.clusterView || sk.id === 'root')) {
            this.exitCluster(false);
          }
          this.store.state.selected = sk.id;
          this.refreshAll();
          this.dock.setTab('node');
          this.dock.setOpen(true);
          requestAnimationFrame(() => {
            this.canvasController.resize();
            this.canvasController.centerOn(sk);
          });
        }
      },
      onImportDone: () => {
        this.syncBreadcrumbUI();
        this.refreshAll();
        requestAnimationFrame(() => this.canvasController.fitAll());
      }
    });

    this.input = new InputController(this.canvasEl, this.canvasController, this.store, this.drawer, {
      onHideTooltip: () => this.tooltip.hide(),
      onShowNodeTooltip: (node, x, y) => this.tooltip.showTask(node, x, y),
      onShowClusterTooltip: (cluster, x, y) => this.tooltip.showCluster(cluster, x, y),
      onRefreshUI: () => this.refreshAll(),
      onOpenDockNode: () => {
        this.dock.setTab('node');
        this.dock.setOpen(true);
      },
      onShowToast: (msg, kind) => showToast(msg, kind),
      onEnterCluster: (catId) => this.enterCluster(catId),
      onExitCluster: (fitAfter = true) => this.exitCluster(fitAfter),
      onAddDependency: (parentId, childId) => this.addDependency(parentId, childId)
    });

    this.layoutAnimId = 0;
    this.currentTheme = this.readTheme();

    const params = new URLSearchParams(location.search);
    const paramView = params.get('view');
    this.mobileView = ['quests', 'map', 'progress', 'journal'].includes(paramView)
      ? paramView
      : (isMobile() ? 'quests' : 'map');

    this.initCanvasRender();
    this.initHeaderControls();
    this.initMobileNav();
    this.initModeBar();
    this.initZoomBar();
    this.initBreadcrumb();
    this.initGlobalNavigation();
    this.initTheme();

    this.store.subscribe(() => {
      this.refreshAll();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.canvasController.requestRender();
    });

    window.addEventListener('resize', () => {
      if (!isMobile()) {
        document.body.dataset.mobileView = 'map';
        this.canvasController.resize();
      } else {
        document.body.dataset.mobileView = this.mobileView;
        this.refreshMobileViews();
      }
    });

    this.syncBreadcrumbUI();
    this.setMobileView(this.mobileView);
    this.refreshAll();
    requestAnimationFrame(() => {
      this.canvasController.fitAll(0);
    });
  }

  readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const g = n => cs.getPropertyValue(n).trim();
    const theme = {
      border: g('--color-border') || '#2e281f',
      primary: g('--color-primary') || '#c8971a',
      connector: g('--node-connector') || '#4a3f30',
      nodeBg: g('--node-default-bg') || '#1a1814',
      nodeBorder: g('--node-default-border') || '#40382c',
      availBorder: g('--node-available-border') || '#c8971a',
      text: g('--color-text') || '#f0ede6',
      muted: g('--color-text-muted') || '#a09888',
      faint: g('--color-text-faint') || '#686054',
      offset: g('--color-surface-offset') || '#1a1814',
      inverse: g('--color-text-inverse') || '#0d0c0a'
    };
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = g('--color-surface') || '#131210';
    return theme;
  }

  initCanvasRender() {
    this.canvasController.renderCallback = (now) => {
      return this.drawer.render(this.currentTheme, now);
    };
  }

  initHeaderControls() {
    $('theme-toggle')?.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = cur === 'dark' ? 'light' : 'dark';
      this.applyTheme(next);
    });

    $('mentor-btn-top')?.addEventListener('click', () => {
      this.mentorModal.open();
    });
  }

  initMobileNav() {
    const nav = $('mobile-nav');
    if (!nav) return;
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mview]');
      if (!btn) return;
      const view = btn.dataset.mview;
      if (view === 'map' && this.mobileView === 'map' && this.store.state.clusterView) {
        this.exitCluster(true);
        return;
      }
      this.setMobileView(view);
      if (view === 'map') {
        requestAnimationFrame(() => {
          this.canvasController.resize();
          if (!this.store.state.clusterView) {
            this.canvasController.fitAll(0);
          }
        });
      }
    });
  }

  setMobileView(view) {
    if (!['quests', 'map', 'progress', 'journal'].includes(view)) return;
    const enteringMap = view === 'map' && this.mobileView !== 'map';
    this.mobileView = view;
    document.body.dataset.mobileView = isMobile() ? view : 'map';
    document.querySelectorAll('.mnav-btn').forEach(btn => {
      const active = btn.dataset.mview === view;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    if (view !== 'map') {
      this.tooltip.hide();
    } else if (enteringMap || !this._mapFitted) {
      requestAnimationFrame(() => {
        this.canvasController.resize();
        if (!this.store.state.clusterView) {
          this.canvasController.fitAll(0);
          this._mapFitted = true;
        }
      });
    }
    this.refreshMobileViews();
  }

  refreshMobileViews() {
    if (isMobile() && this.mobileView !== 'map') {
      this.quests.render(this.mobileView);
    }
    const badge = $('mnav-quests-badge');
    if (badge) {
      const count = this.quests.getActionableCount();
      badge.textContent = count > 9 ? '9+' : String(count);
      badge.hidden = count === 0;
    }
  }

  applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    this.store.state.theme = theme;
    localStorage.setItem('task-tree-theme', theme);
    this.currentTheme = this.readTheme();
    this.canvasController.requestRender();
  }

  initTheme() {
    const saved = localStorage.getItem('task-tree-theme') ||
      (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    this.applyTheme(saved);
  }

  initModeBar() {
    const modes = ['pan', 'move', 'link'];
    modes.forEach(mode => {
      $(`mode-${mode}`)?.addEventListener('click', () => this.setMode(mode));
    });
    this.renderModeUI();
  }

  setMode(mode) {
    this.store.state.editor.mode = mode;
    this.store.state.editor.pendingLinkFrom = null;
    this.renderModeUI();
    this.canvasController.requestRender();
  }

  renderModeUI() {
    const mode = this.store.state.editor.mode;
    ['pan', 'move', 'link'].forEach(m => {
      const btn = $(`mode-${m}`);
      if (btn) {
        btn.setAttribute('aria-pressed', m === mode ? 'true' : 'false');
        btn.classList.toggle('active', m === mode);
      }
    });

    const hint = $('mode-hint');
    if (!hint) return;

    if (mode === 'pan') {
      hint.hidden = true;
    } else if (mode === 'move') {
      hint.hidden = false;
      hint.textContent = 'Зажми и тащи любую ноду, чтобы переместить';
    } else if (mode === 'link') {
      hint.hidden = false;
      const pending = this.store.state.editor.pendingLinkFrom;
      if (pending) {
        const from = this.store.skillMap[pending]?.name || pending;
        hint.textContent = `Выбрана «${from}». Нажми на дочернюю ноду для связи`;
      } else {
        hint.textContent = 'Нажми на ноду-родитель, затем на ноду-потомок';
      }
    }
  }

  initZoomBar() {
    $('zoom-in')?.addEventListener('click', () => {
      this.canvasController.zoomAt(this.canvasController.W() / 2, this.canvasController.H() / 2, 1.25);
    });

    $('zoom-out')?.addEventListener('click', () => {
      this.canvasController.zoomAt(this.canvasController.W() / 2, this.canvasController.H() / 2, 0.8);
    });

    $('fit-btn')?.addEventListener('click', () => {
      this.canvasController.fitAll();
    });

    $('layout-btn')?.addEventListener('click', () => {
      this.applyAutoLayout();
    });

    $('fog-toggle')?.addEventListener('click', () => {
      this.store.state.fogOfWar = !this.store.state.fogOfWar;
      $('fog-toggle')?.classList.toggle('active', this.store.state.fogOfWar);
      showToast(this.store.state.fogOfWar ? 'Туман войны включен' : 'Туман войны выключен: всё дерево открыто', 'info');
      this.canvasController.requestRender();
      this.store.scheduleSave();
    });

    if ($('fog-toggle')) {
      $('fog-toggle').classList.toggle('active', Boolean(this.store.state.fogOfWar));
    }
  }

  initBreadcrumb() {
    $('breadcrumb')?.addEventListener('click', () => {
      this.exitCluster(true);
    });
  }

  initGlobalNavigation() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const openModal = document.querySelector('.modal.open');
        if (openModal) {
          this.sidebar.closeDrawer();
          return;
        }
        if ($('sidebar')?.classList.contains('open')) {
          this.sidebar.closeDrawer();
          return;
        }
        if (this.store.state.clusterView) {
          this.exitCluster(true);
        }
      }
    });

    window.addEventListener('popstate', () => {
      if (this.store.state.clusterView) {
        this.exitCluster(true, false);
      }
    });
  }

  syncBreadcrumbUI() {
    const bc = $('breadcrumb');
    if (!bc) return;
    const catId = this.store.state.clusterView;
    const cat = catId ? this.store.state.categories[catId] : null;
    if (cat) {
      $('bc-icon').textContent = cat.icon || '';
      $('bc-label').textContent = `Назад · ${cat.label}`;
      bc.hidden = false;
      requestAnimationFrame(() => bc.classList.add('visible'));
    } else {
      bc.classList.remove('visible');
      bc.hidden = true;
      $('bc-icon').textContent = '';
      $('bc-label').textContent = '';
    }
  }

  enterCluster(catId) {
    const cat = this.store.state.categories[catId];
    if (!cat || catId === 'core') return;
    if (this.store.state.clusterView !== catId) {
      try { history.pushState({ cluster: catId }, ''); } catch (_) {}
    }
    this.store.state.clusterView = catId;
    this.store.state.selected = null;
    this.store.state.editor.pendingLinkFrom = null;
    this.syncBreadcrumbUI();
    this.refreshAll();
    requestAnimationFrame(() => this.canvasController.fitAll());
    showToast(`${cat.icon} Ветка «${cat.label}»`, 'info');
  }

  exitCluster(fitAfter = true, updateHistory = true) {
    if (!this.store.state.clusterView) {
      this.syncBreadcrumbUI();
      return;
    }
    if (updateHistory && history.state?.cluster) {
      try { history.replaceState(null, ''); } catch (_) {}
    }
    this.store.state.clusterView = null;
    if (fitAfter) {
      this.store.state.selected = null;
    }
    this.store.state.editor.pendingLinkFrom = null;
    this.syncBreadcrumbUI();
    this.refreshAll();
    if (fitAfter) {
      requestAnimationFrame(() => this.canvasController.fitAll());
    }
  }

  addDependency(parentId, childId) {
    if (parentId === childId) return;
    const child = this.store.skillMap[childId];
    if (!child) return;
    if (childId === 'root') {
      showToast('Корневая точка не может зависеть от других задач', 'warning');
      return;
    }
    if (child.deps.includes(parentId)) {
      showToast('Связь уже существует', 'info');
      return;
    }
    if (dependsOn(parentId, childId, this.store.skillMap)) {
      showToast('Нельзя создать циклическую зависимость', 'warning');
      return;
    }

    child.deps.push(parentId);
    this.store.recomputeTiers();
    this.store.notify();
    showToast('Связь добавлена', 'success');
  }

  applyAutoLayout() {
    const tasksToLayout = this.store.state.clusterView
      ? this.store.state.tasks.filter(t => t.id === 'root' || t.cat === this.store.state.clusterView)
      : this.store.state.tasks;

    const targetMap = computeDagLayout(tasksToLayout, this.store.state);
    this.animateLayout(targetMap, 420);
    showToast('Дерево выровнено по уровням (DAG)', 'success');
  }

  animateLayout(targetMap, ms = 420) {
    cancelAnimationFrame(this.layoutAnimId);
    const startMap = {};
    Object.keys(targetMap).forEach(id => {
      const t = this.store.skillMap[id];
      if (t) startMap[id] = { x: t.x, y: t.y };
    });

    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      const ease = 1 - Math.pow(1 - k, 3);

      Object.entries(targetMap).forEach(([id, target]) => {
        const t = this.store.skillMap[id];
        const start = startMap[id];
        if (t && start) {
          t.x = +(start.x + (target.x - start.x) * ease).toFixed(2);
          t.y = +(start.y + (target.y - start.y) * ease).toFixed(2);
        }
      });

      this.canvasController.requestRender();

      if (k < 1) {
        this.layoutAnimId = requestAnimationFrame(step);
      } else {
        this.canvasController.fitAll();
        this.store.scheduleSave();
      }
    };
    this.layoutAnimId = requestAnimationFrame(step);
  }

  updateStats() {
    if ($('points-display')) $('points-display').textContent = this.store.state.points;
    if ($('learned-display')) $('learned-display').textContent = this.store.learned.size;
    if ($('level-display')) $('level-display').textContent = this.store.levelFromXP(this.store.state.xp);
  }

  refreshAll() {
    this.syncBreadcrumbUI();
    this.updateStats();
    this.renderModeUI();
    this.sidebar.render();
    this.dock.render();
    this.refreshMobileViews();
    this.canvasController.requestRender();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
