import { $, esc, num, uid, isMobile } from '../core/types.js';
import { JarvisMentorClient } from '../mentor/client.js';
import { layoutTreeCluster } from '../core/layout.js';
import { showToast } from './toast.js';

export class MentorModalController {
  constructor(store, callbacks = {}) {
    this.store = store;
    this.callbacks = callbacks;
    this.client = new JarvisMentorClient();
    this.generatedData = null;

    this.modalEl = $('mentor-modal');
    this.backdrop = $('backdrop');

    this.initDOM();
    this.initEvents();
  }

  initDOM() {
    if ($('mentor-modal')) return;

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'mentor-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'mentor-modal-title');

    modal.innerHTML = `
      <div class="modal-card wide mentor-card">
        <div class="modal-head">
          <div class="mentor-head-title">
            <span class="mentor-badge-ai">AI MENTOR</span>
            <div class="modal-title" id="mentor-modal-title">🤖 Джарвис — Архитектор навыков</div>
            <div class="note" style="margin-top:4px">Опиши любую цель — Наставник разложит её на RPG-ветку тиров от простых привычек до финального триумфа.</div>
          </div>
          <button class="btn-icon" id="close-mentor-modal" aria-label="Закрыть">✕</button>
        </div>

        <div class="mentor-body">
          <div class="form-grid full-grid">
            <label class="field full">
              <span>Цель или направление развития</span>
              <div class="mentor-input-row">
                <input id="mentor-goal-input" class="search-input" placeholder="Например: Запустить YouTube канал с обзорами гаджетов или Научиться играть на гитаре" maxlength="120">
                <button class="btn-primary" id="mentor-generate-btn">⚡ Сгенерировать ветку</button>
              </div>
            </label>

            <div class="field full">
              <span class="note" style="margin-bottom:6px">Быстрые идеи целей:</span>
              <div class="mentor-presets" id="mentor-presets">
                <button type="button" class="preset-pill" data-goal="Запустить YouTube-канал с обзорами техники и набрать первую 1000 подписчиков">🎬 YouTube-канал</button>
                <button type="button" class="preset-pill" data-goal="Выучить разговорный английский с нуля для свободного общения">🇬🇧 Английский с нуля</button>
                <button type="button" class="preset-pill" data-goal="Собрать финансовую подушку 300 000 рублей и инвестировать">🏰 Капитал и подушка</button>
                <button type="button" class="preset-pill" data-goal="Освоить электрогитару с нуля до исполнения любимых риффов">🎸 Электрогитара</button>
                <button type="button" class="preset-pill" data-goal="Регулярно читать книги по 30 минут в день и внедрять идеи">📚 Привычка чтения</button>
              </div>
            </div>

            <details class="mentor-settings-details" id="mentor-settings">
              <summary class="mentor-settings-summary">⚙️ Настройки ИИ (Провайдер, API-ключ, модель)</summary>
              <div class="mentor-settings-grid">
                <label class="field">
                  <span>Провайдер</span>
                  <select id="mentor-provider" class="search-input">
                    <option value="groq">Groq (Быстрый & Бесплатный)</option>
                    <option value="ollama">Ollama (Локальный localhost:11434)</option>
                    <option value="openrouter">OpenRouter (Gemini, Claude, Llama)</option>
                    <option value="custom">Custom (OpenAI-compatible)</option>
                  </select>
                </label>

                <label class="field">
                  <span>Модель</span>
                  <input id="mentor-model" class="search-input" placeholder="llama-3.3-70b-versatile">
                </label>

                <label class="field full" id="mentor-key-field">
                  <span>API-ключ (сохраняется только в твоем браузере)</span>
                  <input id="mentor-api-key" class="search-input" type="password" placeholder="gsk_... (Groq) или sk-or-... (OpenRouter)">
                </label>

                <label class="field full" id="mentor-url-field" style="display:none">
                  <span>URL эндпоинта</span>
                  <input id="mentor-endpoint" class="search-input" placeholder="http://localhost:11434/v1/chat/completions">
                </label>
              </div>
            </details>

            <div id="mentor-status-area" class="mentor-status-area" hidden>
              <div class="spinner"></div>
              <span id="mentor-status-text">Джарвис проектирует ветку...</span>
            </div>

            <div id="mentor-preview-area" class="mentor-preview-area" hidden>
              <div class="mentor-preview-header">
                <div>
                  <span class="preview-badge" id="preview-cat-badge">✦ Новая ветка</span>
                  <h3 id="preview-cat-title" style="margin:4px 0 0 0;font-size:1.1rem"></h3>
                </div>
                <button class="btn-primary" id="mentor-apply-btn">✨ Добавить в дерево</button>
              </div>
              <div class="mentor-tasks-grid" id="mentor-tasks-list"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    this.modalEl = modal;
  }

  initEvents() {
    $('close-mentor-modal')?.addEventListener('click', () => this.close());
    this.modalEl?.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });

    const presets = $('mentor-presets');
    if (presets) {
      presets.addEventListener('click', (e) => {
        const pill = e.target.closest('.preset-pill');
        if (!pill) return;
        const input = $('mentor-goal-input');
        if (input) {
          input.value = pill.dataset.goal;
          input.focus();
        }
      });
    }

    const provSelect = $('mentor-provider');
    if (provSelect) {
      provSelect.addEventListener('change', () => {
        this.syncProviderFields(provSelect.value, true);
      });
    }

    $('mentor-generate-btn')?.addEventListener('click', () => this.generate());
    $('mentor-apply-btn')?.addEventListener('click', () => this.applyBranch());
  }

  syncProviderFields(val, resetDefaults = false) {
    const keyField = $('mentor-key-field');
    const urlField = $('mentor-url-field');
    const modelInput = $('mentor-model');
    const endpointInput = $('mentor-endpoint');

    if (val === 'groq') {
      if (keyField) keyField.style.display = 'flex';
      if (urlField) urlField.style.display = 'none';
      const ep = 'https://api.groq.com/openai/v1/chat/completions';
      this.client.config.endpoint = ep;
      if (endpointInput) endpointInput.value = ep;
      if (resetDefaults && modelInput) modelInput.value = 'llama-3.3-70b-versatile';
    } else if (val === 'ollama') {
      if (keyField) keyField.style.display = 'none';
      if (urlField) urlField.style.display = 'flex';
      const ep = 'http://localhost:11434/v1/chat/completions';
      if (resetDefaults || !endpointInput?.value) {
        this.client.config.endpoint = ep;
        if (endpointInput) endpointInput.value = ep;
      }
      if (resetDefaults && modelInput) modelInput.value = 'llama3';
    } else if (val === 'openrouter') {
      if (keyField) keyField.style.display = 'flex';
      if (urlField) urlField.style.display = 'none';
      const ep = 'https://openrouter.ai/api/v1/chat/completions';
      this.client.config.endpoint = ep;
      if (endpointInput) endpointInput.value = ep;
      if (resetDefaults && modelInput) modelInput.value = 'meta-llama/llama-3.3-70b-instruct:free';
    } else {
      if (keyField) keyField.style.display = 'flex';
      if (urlField) urlField.style.display = 'flex';
    }
    this.client.config.provider = val;
  }

  open() {
    this.initDOM();
    const cfg = this.client.config;
    if ($('mentor-provider')) $('mentor-provider').value = cfg.provider || 'groq';
    if ($('mentor-model')) $('mentor-model').value = cfg.model || 'llama-3.3-70b-versatile';
    if ($('mentor-api-key')) $('mentor-api-key').value = cfg.apiKey || '';
    if ($('mentor-endpoint')) $('mentor-endpoint').value = cfg.endpoint || '';
    this.syncProviderFields(cfg.provider || 'groq', false);

    this.modalEl.classList.add('open');
    this.backdrop?.classList.add('show');
    if (!isMobile()) $('mentor-goal-input')?.focus();
  }

  close() {
    if (!this.modalEl) return;
    this.modalEl.classList.remove('open');
    this.backdrop?.classList.remove('show');
  }

  async generate() {
    const goal = $('mentor-goal-input')?.value.trim();
    if (!goal) {
      showToast('Введи цель или выбери одну из быстрых идей', 'warning');
      return;
    }

    const provider = $('mentor-provider')?.value || 'groq';
    let endpoint = this.client.config.endpoint;
    if (provider === 'ollama' || provider === 'custom') {
      endpoint = $('mentor-endpoint')?.value.trim() || endpoint;
    } else if (provider === 'groq') {
      endpoint = 'https://api.groq.com/openai/v1/chat/completions';
    } else if (provider === 'openrouter') {
      endpoint = 'https://openrouter.ai/api/v1/chat/completions';
    }

    this.client.saveConfig({
      provider,
      model: $('mentor-model')?.value.trim(),
      apiKey: $('mentor-api-key')?.value.trim(),
      endpoint
    });

    const statusArea = $('mentor-status-area');
    const statusText = $('mentor-status-text');
    const previewArea = $('mentor-preview-area');
    const genBtn = $('mentor-generate-btn');

    statusArea.hidden = false;
    previewArea.hidden = true;
    genBtn.disabled = true;

    try {
      const result = await this.client.generateSkillBranch(goal, (msg) => {
        if (statusText) statusText.textContent = msg;
      });

      this.generatedData = result;
      this.renderPreview(result);
      statusArea.hidden = true;
      previewArea.hidden = false;
      showToast('Ветка успешно спроектирована!', 'success');
    } catch (err) {
      console.error(err);
      statusArea.hidden = true;
      showToast(err.message, 'warning');
    } finally {
      genBtn.disabled = false;
    }
  }

  renderPreview(data) {
    const cat = data.category;
    const catBadge = $('preview-cat-badge');
    const catTitle = $('preview-cat-title');
    const list = $('mentor-tasks-list');

    if (catBadge) {
      catBadge.textContent = `${cat.icon || '✦'} ${cat.label || 'Ветка'}`;
      catBadge.style.backgroundColor = cat.color || 'var(--color-primary)';
    }
    if (catTitle) {
      catTitle.textContent = `Спроектировано ${data.tasks.length} нод развития`;
    }

    if (list) {
      list.innerHTML = data.tasks.map((t, idx) => {
        const isMilestone = t.taskType === 'milestone';
        return `
          <div class="mentor-task-card tier-${t.tier || 1}">
            <div class="mt-head">
              <span class="mt-tier">Тир ${t.tier || (idx + 1)}</span>
              <span class="mt-type">${isMilestone ? '🏆 Веха' : '🔄 Привычка'}</span>
            </div>
            <div class="mt-title">${esc(t.name)}</div>
            <div class="mt-desc">${esc(t.desc)}</div>
            <div class="mt-foot">
              <span>Стоимость: <b>${t.cost || 1} очк.</b></span>
              <span>Награда: <b>+${t.xpReward || 20} XP</b></span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  applyBranch() {
    if (!this.generatedData || !this.generatedData.tasks.length) return;
    const { category, tasks } = this.generatedData;

    const catId = category.id || uid('cat');
    if (!this.store.state.categories[catId]) {
      this.store.state.categories[catId] = {
        label: category.label || 'Новая ветка',
        color: category.color || '#4a80c0',
        icon: category.icon || '✦'
      };
    }

    const idMap = { 'root': 'root' };
    tasks.forEach(t => {
      idMap[t.id] = uid('ai');
    });

    const newTasks = tasks.map((t, index) => {
      let deps = (t.deps || []).map(d => idMap[d] || d);
      if (!deps.length || (deps.length === 1 && deps[0] === t.id)) {
        deps = index === 0 ? ['root'] : [idMap[tasks[index - 1].id]];
      }

      return {
        id: idMap[t.id],
        name: t.name,
        cat: catId,
        desc: t.desc || '',
        x: 0,
        y: 0,
        deps,
        cost: num(t.cost, 1),
        tier: num(t.tier, index + 1),
        stats: t.stats || {},
        taskType: t.taskType === 'milestone' ? 'milestone' : 'repeatable',
        proofGapHours: num(t.proofGapHours, 24),
        xpReward: num(t.xpReward, 25),
        dailyCap: num(t.dailyCap, 1)
      };
    });

    // Place the new branch cleanly beside existing branches using DAG layout
    const existingMaxX = this.store.state.tasks.reduce((m, t) => Math.max(m, t.x), 0);
    const branchStartX = existingMaxX + 4.5;
    const localMap = {};
    newTasks.forEach(t => localMap[t.id] = t);
    const positions = layoutTreeCluster(newTasks, localMap, branchStartX, 2.2);
    newTasks.forEach(t => {
      if (positions[t.id]) {
        t.x = positions[t.id].x;
        t.y = positions[t.id].y;
      }
    });

    this.store.state.tasks.push(...newTasks);
    this.store.rebuildMap();
    this.store.recomputeTiers();

    this.store.state.selected = newTasks[0].id;
    this.store.notify();

    showToast(`Ветка «${category.label}» добавлена в дерево!`, 'success');
    this.close();

    if (this.callbacks.onBranchApplied) {
      this.callbacks.onBranchApplied(catId, newTasks);
    }
  }
}
