(() => {
  const state = {
    tasks: [],
    filters: {
      q: '',
      status: 'all',
      priority: 'all',
      tag: 'all',
      quick: 'all',
      sort: 'newest'
    },
    provider: localStorage.getItem('ai-todo-provider') || 'auto',
    geminiApiKey: localStorage.getItem('ai-todo-gemini-key') || '',
    geminiModel: localStorage.getItem('ai-todo-gemini-model') || 'gemini-3.8-flash',
    availableGeminiModels: [],
    health: null,
    modalSubtasks: [],
    draggedTaskId: null,
    lastPlanText: '',
    hasRenderedOnce: false,
    highlightTaskId: null,
    spotlightTaskId: null,
    offlineMode: false,
    previousCounts: { todo: 0, doing: 0, done: 0 },
    focusTimer: {
      taskId: null,
      totalSec: 25 * 60,
      remainingSec: 25 * 60,
      running: false,
      intervalId: null
    }
  };

  const els = {
    healthBadge: document.getElementById('healthBadge'),
    healthText: document.getElementById('healthText'),
    providerSwitch: document.getElementById('providerSwitch'),
    aiSetupBtn: document.getElementById('aiSetupBtn'),
    nextTaskBtn: document.getElementById('nextTaskBtn'),
    archiveModalBtn: document.getElementById('archiveModalBtn'),
    archiveDoneBtn: document.getElementById('archiveDoneBtn'),
    ollamaAlert: document.getElementById('ollamaAlert'),
    ollamaAlertTitle: document.getElementById('ollamaAlertTitle'),
    ollamaAlertMessage: document.getElementById('ollamaAlertMessage'),
    dismissAlertBtn: document.getElementById('dismissAlertBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIcon: document.getElementById('themeIcon'),
    newTaskBtn: document.getElementById('newTaskBtn'),
    dailyPlanBtn: document.getElementById('dailyPlanBtn'),
    exportImportBtn: document.getElementById('exportImportBtn'),
    progressRingFill: document.getElementById('progressRingFill'),
    progressRingText: document.getElementById('progressRingText'),
    statOpen: document.getElementById('statOpen'),
    statToday: document.getElementById('statToday'),
    statOverdueWrap: document.getElementById('statOverdueWrap'),
    statOverdue: document.getElementById('statOverdue'),
    statDone: document.getElementById('statDone'),
    quickChips: document.getElementById('quickChips'),
    smartAddCard: document.querySelector('.smart-add-card'),
    smartAddForm: document.getElementById('smartAddForm'),
    smartAddInput: document.getElementById('smartAddInput'),
    voiceAddBtn: document.getElementById('voiceAddBtn'),
    smartAutoSave: document.getElementById('smartAutoSave'),
    smartAddSubmit: document.getElementById('smartAddSubmit'),
    smartStatus: document.getElementById('smartStatus'),
    smartPreview: document.getElementById('smartPreview'),
    nextSpotlight: document.getElementById('nextSpotlight'),
    nextSpotlightTitle: document.getElementById('nextSpotlightTitle'),
    nextSpotlightReason: document.getElementById('nextSpotlightReason'),
    nextSpotlightStartBtn: document.getElementById('nextSpotlightStartBtn'),
    nextSpotlightDismissBtn: document.getElementById('nextSpotlightDismissBtn'),
    searchInput: document.getElementById('searchInput'),
    filterStatus: document.getElementById('filterStatus'),
    filterPriority: document.getElementById('filterPriority'),
    filterTag: document.getElementById('filterTag'),
    sortSelect: document.getElementById('sortSelect'),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),
    taskSummary: document.getElementById('taskSummary'),
    columns: {
      todo: document.getElementById('col-todo'),
      doing: document.getElementById('col-doing'),
      done: document.getElementById('col-done')
    },
    counts: {
      todo: document.getElementById('count-todo'),
      doing: document.getElementById('count-doing'),
      done: document.getElementById('count-done')
    },
    taskModal: document.getElementById('taskModal'),
    taskModalTitle: document.getElementById('taskModalTitle'),
    taskForm: document.getElementById('taskForm'),
    taskIdField: document.getElementById('taskIdField'),
    taskTitleField: document.getElementById('taskTitleField'),
    taskDescField: document.getElementById('taskDescField'),
    taskStatusField: document.getElementById('taskStatusField'),
    taskPriorityField: document.getElementById('taskPriorityField'),
    taskDueDateField: document.getElementById('taskDueDateField'),
    taskDueTimeField: document.getElementById('taskDueTimeField'),
    taskRecurrenceField: document.getElementById('taskRecurrenceField'),
    taskTagsField: document.getElementById('taskTagsField'),
    modalSubtasksList: document.getElementById('modalSubtasksList'),
    newSubtaskInput: document.getElementById('newSubtaskInput'),
    addSubtaskBtn: document.getElementById('addSubtaskBtn'),
    planModal: document.getElementById('planModal'),
    planBody: document.getElementById('planBody'),
    copyPlanBtn: document.getElementById('copyPlanBtn'),
    regeneratePlanBtn: document.getElementById('regeneratePlanBtn'),
    ioModal: document.getElementById('ioModal'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    exportTxtBtn: document.getElementById('exportTxtBtn'),
    importFileInput: document.getElementById('importFileInput'),
    importModeSelect: document.getElementById('importModeSelect'),
    importTextPreview: document.getElementById('importTextPreview'),
    importFeedback: document.getElementById('importFeedback'),
    runImportBtn: document.getElementById('runImportBtn'),
    archiveModal: document.getElementById('archiveModal'),
    archiveList: document.getElementById('archiveList'),
    aiSetupModal: document.getElementById('aiSetupModal'),
    googleSignInKeyBtn: document.getElementById('googleSignInKeyBtn'),
    geminiKeyInput: document.getElementById('geminiKeyInput'),
    toggleGeminiKeyVisBtn: document.getElementById('toggleGeminiKeyVisBtn'),
    geminiModelSelect: document.getElementById('geminiModelSelect'),
    loadGeminiModelsBtn: document.getElementById('loadGeminiModelsBtn'),
    aiSetupFeedback: document.getElementById('aiSetupFeedback'),
    saveGeminiSetupBtn: document.getElementById('saveGeminiSetupBtn'),
    clearGeminiKeyBtn: document.getElementById('clearGeminiKeyBtn'),
    setupOllamaStatusText: document.getElementById('setupOllamaStatusText'),
    useOllamaSetupBtn: document.getElementById('useOllamaSetupBtn'),
    skipAiSetupBtn: document.getElementById('skipAiSetupBtn'),
    toastContainer: document.getElementById('toastContainer')
  };

  function loadBridgeGeminiConfig() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getGeminiApiKey === 'function') {
        const nativeKey = window.AndroidBridge.getGeminiApiKey() || '';
        const nativeModel =
          typeof window.AndroidBridge.getGeminiModel === 'function'
            ? window.AndroidBridge.getGeminiModel() || ''
            : '';
        if (nativeKey && !state.geminiApiKey) {
          state.geminiApiKey = nativeKey;
          localStorage.setItem('ai-todo-gemini-key', nativeKey);
        }
        if (nativeModel) {
          state.geminiModel = nativeModel;
          localStorage.setItem('ai-todo-gemini-model', nativeModel);
        }
      }
    } catch {
      // ignore bridge errors
    }
  }

  function persistGeminiConfig(key, model) {
    state.geminiApiKey = (key || '').trim();
    state.geminiModel = (model || 'gemini-2.5-flash').trim();
    if (state.geminiApiKey) {
      localStorage.setItem('ai-todo-gemini-key', state.geminiApiKey);
    } else {
      localStorage.removeItem('ai-todo-gemini-key');
    }
    localStorage.setItem('ai-todo-gemini-model', state.geminiModel);
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.setGeminiConfig === 'function') {
        window.AndroidBridge.setGeminiConfig(state.geminiApiKey, state.geminiModel);
      }
    } catch {
      // ignore bridge errors
    }
  }

  function triggerHaptic() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.haptic === 'function') {
        window.AndroidBridge.haptic();
      } else if (navigator.vibrate) {
        navigator.vibrate(14);
      }
    } catch {
      // ignore haptic errors
    }
  }

  function cacheTasksLocally(tasks) {
    try {
      localStorage.setItem('ai-todo-cache', JSON.stringify(tasks));
    } catch {
      // ignore storage quota errors
    }
  }

  function readCachedTasks() {
    try {
      const raw = localStorage.getItem('ai-todo-cache');
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function showToast(message, type = 'info', onUndo = null) {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    const row = document.createElement('div');
    row.className = 'toast-row';
    const msgEl = document.createElement('span');
    msgEl.textContent = message;
    row.appendChild(msgEl);

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      toast.classList.add('toast-leaving');
      setTimeout(() => toast.remove(), 220);
    };

    if (typeof onUndo === 'function') {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'toast-undo-btn';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', async () => {
        undoBtn.disabled = true;
        triggerHaptic();
        await onUndo();
        dismiss();
      });
      row.appendChild(undoBtn);
    }

    toast.appendChild(row);
    els.toastContainer.appendChild(toast);
    setTimeout(dismiss, onUndo ? 4800 : 3200);
  }

  function spawnConfettiBurst(anchorEl) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const rect = anchorEl
      ? anchorEl.getBoundingClientRect()
      : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 };
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;

    const burst = document.createElement('div');
    burst.className = 'confetti-burst';
    burst.style.left = `${originX}px`;
    burst.style.top = `${originY}px`;

    const colors = ['#4f46e5', '#14b8a6', '#16a34a', '#f59e0b', '#ec4899'];
    const count = 12;
    for (let i = 0; i < count; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'confetti-dot';
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.35 - 0.175);
      const dist = 26 + Math.random() * 34;
      dot.style.setProperty('--tx', `${Math.round(Math.cos(angle) * dist)}px`);
      dot.style.setProperty('--ty', `${Math.round(Math.sin(angle) * dist - 8)}px`);
      dot.style.background = colors[i % colors.length];
      burst.appendChild(dot);
    }

    document.body.appendChild(burst);
    setTimeout(() => burst.remove(), 720);
  }

  async function api(path, options = {}) {
    const extraHeaders = {};
    if (state.geminiApiKey) {
      extraHeaders['x-gemini-api-key'] = state.geminiApiKey;
    }
    if (state.geminiModel) {
      extraHeaders['x-gemini-model'] = state.geminiModel;
    }
    const res = await fetch(path, {
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
        ...(options.headers || {})
      },
      ...options
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const msg = data?.error || `Request failed (${res.status})`;
      const err = new Error(msg);
      err.code = data?.code || 'HTTP_ERROR';
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // Theme management
  function initTheme() {
    const saved = localStorage.getItem('ai-todo-theme');
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    els.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    localStorage.setItem('ai-todo-theme', theme);
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.syncTheme === 'function') {
        window.AndroidBridge.syncTheme(theme === 'dark');
      }
    } catch {
      // ignore bridge errors
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    els.themeToggleBtn.classList.remove('spinning');
    void els.themeToggleBtn.offsetWidth;
    els.themeToggleBtn.classList.add('spinning');
    setTimeout(() => els.themeToggleBtn.classList.remove('spinning'), 380);
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  function syncProviderSwitchUI() {
    if (!els.providerSwitch) return;
    els.providerSwitch.dataset.active = state.provider;
    els.providerSwitch.querySelectorAll('.provider-opt').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.provider === state.provider);
    });
  }

  function setAiSetupFeedback(msg, type = 'info') {
    if (!els.aiSetupFeedback) return;
    if (!msg) {
      els.aiSetupFeedback.textContent = '';
      els.aiSetupFeedback.className = 'smart-status hidden';
      return;
    }
    els.aiSetupFeedback.textContent = msg;
    els.aiSetupFeedback.className = `smart-status ${type}`;
  }

  function populateGeminiModelOptions(models, selectedModel) {
    if (!els.geminiModelSelect) return;
    if (!Array.isArray(models) || models.length === 0) {
      if (selectedModel) {
        const exists = Array.from(els.geminiModelSelect.options).some((o) => o.value === selectedModel);
        if (!exists) {
          const opt = document.createElement('option');
          opt.value = selectedModel;
          opt.textContent = selectedModel;
          els.geminiModelSelect.prepend(opt);
        }
        els.geminiModelSelect.value = selectedModel;
      }
      return;
    }

    state.availableGeminiModels = models;
    els.geminiModelSelect.innerHTML = '';
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      els.geminiModelSelect.appendChild(opt);
    }
    const target = selectedModel && models.includes(selectedModel) ? selectedModel : models[0];
    els.geminiModelSelect.value = target;
  }

  function openAiSetupModal() {
    if (!els.aiSetupModal) return;
    if (els.geminiKeyInput) {
      els.geminiKeyInput.value = state.geminiApiKey || '';
      els.geminiKeyInput.type = 'password';
      const hint = state.health?.gemini?.keyHint;
      els.geminiKeyInput.placeholder =
        !state.geminiApiKey && hint ? `Server key active (${hint}) — paste to override` : 'AIza...';
    }
    const liveModels = state.health?.gemini?.availableModels || state.availableGeminiModels;
    populateGeminiModelOptions(liveModels, state.geminiModel || 'gemini-3.8-flash');
    if (els.clearGeminiKeyBtn) {
      els.clearGeminiKeyBtn.classList.toggle('hidden', !state.geminiApiKey);
    }
    if (els.setupOllamaStatusText) {
      const ol = state.health?.ollama;
      els.setupOllamaStatusText.textContent = ol?.reachable && ol?.modelAvailable
        ? `Ready offline (${ol.modelConfigured}).`
        : 'Use local Ollama running on this device with no API key.';
    }
    setAiSetupFeedback('');
    openModal(els.aiSetupModal);
  }

  function maybeShowFirstTimeSetup(healthData) {
    if (localStorage.getItem('ai-todo-onboarded') === '1') return;
    if (state.geminiApiKey || healthData?.gemini?.configured) {
      localStorage.setItem('ai-todo-onboarded', '1');
      return;
    }
    openAiSetupModal();
  }

  // Health & AI provider status notice
  async function checkHealth(showBannerOnIssue = true, isInitial = false) {
    syncProviderSwitchUI();
    els.healthBadge.className = 'health-pill health-checking';
    els.healthText.textContent = 'Checking AI…';
    try {
      const data = await api(`/api/health?provider=${encodeURIComponent(state.provider)}`);
      state.health = data;
      const active = data.activeProvider || 'ollama';
      const gm = data.gemini || {};
      const ol = data.ollama || {};

      if (active === 'gemini') {
        if (Array.isArray(gm.availableModels) && gm.availableModels.length > 0) {
          populateGeminiModelOptions(gm.availableModels, gm.modelConfigured || state.geminiModel);
        }
        if (gm.reachable && gm.modelAvailable) {
          if (gm.modelConfigured && gm.modelConfigured !== state.geminiModel && state.geminiApiKey) {
            persistGeminiConfig(state.geminiApiKey, gm.modelConfigured);
          }
          els.healthBadge.className = 'health-pill health-ok';
          els.healthText.textContent = `Gemini: ${gm.modelConfigured}`;
          els.ollamaAlert.classList.add('hidden');
        } else if (!gm.configured) {
          els.healthBadge.className = 'health-pill health-warn';
          els.healthText.textContent = 'Gemini: Key missing';
          if (showBannerOnIssue) {
            showOllamaAlert(
              'Gemini API key not set',
              gm.error || 'Click AI Setup to sign in with Google and paste your Gemini key.',
              false
            );
          }
        } else {
          els.healthBadge.className = 'health-pill health-offline';
          els.healthText.textContent = 'Gemini Offline';
          if (showBannerOnIssue) {
            showOllamaAlert(
              'Gemini issue',
              gm.error || 'Could not reach Gemini API. Check your key in AI Setup or switch to Ollama.',
              true
            );
          }
        }
        if (isInitial) maybeShowFirstTimeSetup(data);
        return;
      }

      if (ol.reachable && ol.modelAvailable) {
        els.healthBadge.className = 'health-pill health-ok';
        els.healthText.textContent = `Ollama: ${ol.modelConfigured}`;
        els.ollamaAlert.classList.add('hidden');
      } else if (ol.reachable && !ol.modelAvailable) {
        els.healthBadge.className = 'health-pill health-warn';
        els.healthText.textContent = `Model missing (${ol.modelConfigured})`;
        if (showBannerOnIssue) {
          showOllamaAlert(
            'Model not pulled',
            ol.error || `Run "ollama pull ${ol.modelConfigured}" or click AI Setup to pass a Gemini key.`,
            false
          );
        }
      } else {
        els.healthBadge.className = 'health-pill health-offline';
        els.healthText.textContent = 'AI Offline';
        if (showBannerOnIssue) {
          showOllamaAlert(
            'AI not configured',
            'Click AI Setup to sign in with Google for a Gemini key, or start Ollama.',
            true
          );
        }
      }
      if (isInitial) maybeShowFirstTimeSetup(data);
    } catch (err) {
      els.healthBadge.className = 'health-pill health-offline';
      els.healthText.textContent = 'Server Offline';
      if (showBannerOnIssue) {
        showOllamaAlert('Server unreachable', err.message, true);
      }
    }
  }

  function showOllamaAlert(title, message, isError = false) {
    els.ollamaAlertTitle.textContent = title;
    els.ollamaAlertMessage.textContent = message;
    els.ollamaAlert.classList.remove('hidden', 'alert-error');
    if (isError) els.ollamaAlert.classList.add('alert-error');
  }

  // Tasks CRUD
  async function loadTasks() {
    try {
      state.tasks = await api('/api/tasks');
      state.offlineMode = false;
      cacheTasksLocally(state.tasks);
      populateTagFilter();
      renderBoard();
    } catch (err) {
      const cached = readCachedTasks();
      if (cached.length > 0) {
        state.tasks = cached;
        state.offlineMode = true;
        populateTagFilter();
        renderBoard();
        showOllamaAlert(
          'Offline cache mode',
          'Showing cached tasks because the server is unreachable.',
          false
        );
      } else {
        showToast(`Failed to load tasks: ${err.message}`, 'error');
      }
    }
  }

  function populateTagFilter() {
    const previous = state.filters.tag;
    const tagSet = new Set();
    for (const task of state.tasks) {
      for (const tag of task.tags || []) tagSet.add(tag);
    }
    const sorted = Array.from(tagSet).sort();
    els.filterTag.innerHTML = '<option value="all">Tag: All</option>';
    for (const tag of sorted) {
      const opt = document.createElement('option');
      opt.value = tag;
      opt.textContent = `#${tag}`;
      els.filterTag.appendChild(opt);
    }
    if (previous === 'all' || tagSet.has(previous)) {
      els.filterTag.value = previous;
    } else {
      state.filters.tag = 'all';
      els.filterTag.value = 'all';
    }
  }

  function getFilteredTasks() {
    const { q, status, priority, tag, quick, sort } = state.filters;
    const needle = q.trim().toLowerCase();
    const today = getTodayDateString();

    const filtered = state.tasks.filter((task) => {
      if (status !== 'all' && task.status !== status) return false;
      if (priority !== 'all' && task.priority !== priority) return false;
      if (tag !== 'all' && !(task.tags || []).includes(tag)) return false;

      if (quick === 'today') {
        const datePart = task.due ? task.due.slice(0, 10) : '';
        if (datePart !== today || task.status === 'done') return false;
      } else if (quick === 'overdue') {
        const datePart = task.due ? task.due.slice(0, 10) : '';
        if (!datePart || datePart >= today || task.status === 'done') return false;
      } else if (quick === 'high') {
        if (task.priority !== 'high' || task.status === 'done') return false;
      }

      if (needle) {
        const hay = [
          task.title,
          task.description || '',
          ...(task.tags || []),
          ...(task.subtasks || []).map((s) => s.title)
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    if (sort === 'priority') {
      const rank = { high: 0, medium: 1, low: 2 };
      filtered.sort((a, b) => (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1));
    } else if (sort === 'due') {
      filtered.sort((a, b) => {
        if (!a.due && !b.due) return 0;
        if (!a.due) return 1;
        if (!b.due) return -1;
        return a.due.localeCompare(b.due);
      });
    }

    return filtered;
  }

  function updateStatsStrip() {
    const today = getTodayDateString();
    const total = state.tasks.length;
    let done = 0;
    let open = 0;
    let dueToday = 0;
    let overdue = 0;

    for (const t of state.tasks) {
      if (t.status === 'done') {
        done += 1;
      } else {
        open += 1;
        if (t.due) {
          const d = t.due.slice(0, 10);
          if (d === today) dueToday += 1;
          else if (d < today) overdue += 1;
        }
      }
    }

    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const circumference = 113.1;
    if (els.progressRingFill) {
      els.progressRingFill.style.strokeDashoffset = String(circumference * (1 - pct / 100));
    }
    if (els.progressRingText) els.progressRingText.textContent = `${pct}%`;
    if (els.statOpen) els.statOpen.textContent = String(open);
    if (els.statToday) els.statToday.textContent = String(dueToday);
    if (els.statDone) els.statDone.textContent = String(done);
    if (els.statOverdue) els.statOverdue.textContent = String(overdue);
    if (els.statOverdueWrap) els.statOverdueWrap.classList.toggle('hidden', overdue === 0);
  }

  function getTodayDateString() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function formatDueBadge(due, status) {
    if (!due) return null;
    const today = getTodayDateString();
    const datePart = due.slice(0, 10);
    const timePart = due.length > 10 ? due.slice(11, 16) : '';
    let cls = 'due-badge';
    if (status !== 'done') {
      if (datePart < today) cls += ' overdue';
      else if (datePart === today) cls += ' today';
    }
    const label = timePart ? `${datePart} ${timePart}` : datePart;
    return { cls, label };
  }

  function renderBoard() {
    updateStatsStrip();

    const firstRects = new Map();
    if (state.hasRenderedOnce) {
      document.querySelectorAll('.task-card[data-task-id]').forEach((el) => {
        firstRects.set(el.dataset.taskId, el.getBoundingClientRect());
      });
    }

    const filtered = getFilteredTasks();
    const activeFilter =
      state.filters.q ||
      state.filters.status !== 'all' ||
      state.filters.priority !== 'all' ||
      state.filters.tag !== 'all' ||
      state.filters.quick !== 'all';

    els.clearFiltersBtn.classList.toggle('hidden', !activeFilter);
    els.taskSummary.textContent = activeFilter
      ? `Showing ${filtered.length} of ${state.tasks.length} tasks`
      : `${state.tasks.length} task${state.tasks.length === 1 ? '' : 's'}`;

    const grouped = { todo: [], doing: [], done: [] };
    for (const task of filtered) {
      const bucket = grouped[task.status] ? task.status : 'todo';
      grouped[bucket].push(task);
    }

    let cardIdx = 0;
    const newCards = [];
    for (const status of ['todo', 'doing', 'done']) {
      const listEl = els.columns[status];
      const items = grouped[status];
      const countEl = els.counts[status];
      countEl.textContent = String(items.length);
      if (state.hasRenderedOnce && state.previousCounts[status] !== items.length) {
        countEl.classList.remove('bump');
        void countEl.offsetWidth;
        countEl.classList.add('bump');
      }
      state.previousCounts[status] = items.length;
      listEl.innerHTML = '';

      // Show/hide columns if status filter is specific
      const columnSection = listEl.closest('.kanban-column');
      if (state.filters.status !== 'all' && state.filters.status !== status) {
        columnSection.classList.add('hidden');
      } else {
        columnSection.classList.remove('hidden');
      }

      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-column';
        empty.textContent = 'No tasks here';
        listEl.appendChild(empty);
        continue;
      }

      for (const task of items) {
        const { wrap, card } = buildTaskCard(task, cardIdx);
        cardIdx += 1;
        listEl.appendChild(wrap);
        newCards.push(card);
      }
    }

    // FLIP transition for moved/sorted cards
    if (firstRects.size > 0) {
      const movedCards = [];
      for (const card of newCards) {
        const prev = firstRects.get(card.dataset.taskId);
        if (!prev) continue;
        const next = card.getBoundingClientRect();
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          card.style.transition = 'none';
          card.style.transform = `translate(${dx}px, ${dy}px)`;
          movedCards.push(card);
        }
      }
      if (movedCards.length > 0) {
        requestAnimationFrame(() => {
          for (const card of movedCards) {
            card.getBoundingClientRect();
            card.style.transition = '';
            card.style.transform = '';
          }
        });
      }
    }

    state.hasRenderedOnce = true;
    state.highlightTaskId = null;
  }

  function formatTimerClock(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function buildTaskCard(task, staggerIndex = 0) {
    const wrap = document.createElement('div');
    wrap.className = 'swipe-wrap';

    const hintBg = document.createElement('div');
    hintBg.className = 'swipe-hint-bg';
    const hintLeft = document.createElement('span');
    const hintRight = document.createElement('span');
    hintBg.appendChild(hintLeft);
    hintBg.appendChild(hintRight);
    wrap.appendChild(hintBg);

    const card = document.createElement('article');
    const prioClass = `prio-${task.priority || 'medium'}`;
    let animClass = '';
    if (!state.hasRenderedOnce) {
      animClass = ' is-entering';
      card.style.setProperty('--stagger', String(staggerIndex));
    } else if (task.id === state.highlightTaskId) {
      animClass = ' is-new';
    }
    const isSpotlight = state.spotlightTaskId === task.id ? ' is-spotlight' : '';
    const isFocusing = state.focusTimer.taskId === task.id ? ' is-focusing' : '';
    card.className = `task-card ${prioClass}${task.status === 'done' ? ' is-done' : ''}${animClass}${isSpotlight}${isFocusing}`;
    card.draggable = true;
    card.dataset.taskId = task.id;

    // Touch swipe gesture for mobile
    const order = ['todo', 'doing', 'done'];
    const statusIdx = order.indexOf(task.status);
    let touchStartX = 0;
    let touchStartY = 0;
    let swiping = false;
    let swipeDx = 0;

    card.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target.closest('button, input, label, select')) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      swiping = false;
      swipeDx = 0;
    }, { passive: true });

    card.addEventListener('touchmove', (e) => {
      if (!touchStartX && !touchStartY) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (!swiping) {
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          swiping = true;
          card.style.transition = 'none';
        } else if (Math.abs(dy) > 14) {
          touchStartX = 0;
          touchStartY = 0;
          return;
        }
      }
      if (swiping) {
        const canRight = statusIdx < order.length - 1;
        const canLeft = statusIdx > 0;
        if ((dx > 0 && !canRight) || (dx < 0 && !canLeft)) {
          swipeDx = dx * 0.22;
        } else {
          swipeDx = Math.max(-130, Math.min(130, dx));
        }
        card.style.transform = `translateX(${swipeDx}px)`;
        wrap.classList.toggle('swiping-right', swipeDx > 24 && canRight);
        wrap.classList.toggle('swiping-left', swipeDx < -24 && canLeft);
        hintLeft.textContent = canRight ? `→ ${order[statusIdx + 1].toUpperCase()}` : '';
        hintRight.textContent = canLeft ? `← ${order[statusIdx - 1].toUpperCase()}` : '';
      }
    }, { passive: true });

    card.addEventListener('touchend', () => {
      if (!swiping) {
        touchStartX = 0;
        touchStartY = 0;
        return;
      }
      const canRight = statusIdx < order.length - 1;
      const canLeft = statusIdx > 0;
      const finalDx = swipeDx;
      swiping = false;
      touchStartX = 0;
      touchStartY = 0;
      swipeDx = 0;
      wrap.classList.remove('swiping-right', 'swiping-left');
      card.style.transition = '';
      card.style.transform = '';

      if (finalDx > 74 && canRight) {
        triggerHaptic();
        updateTaskStatus(task.id, order[statusIdx + 1]);
      } else if (finalDx < -74 && canLeft) {
        triggerHaptic();
        updateTaskStatus(task.id, order[statusIdx - 1]);
      }
    });

    card.addEventListener('dragstart', (e) => {
      state.draggedTaskId = task.id;
      card.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
      }
    });

    card.addEventListener('dragend', () => {
      state.draggedTaskId = null;
      card.classList.remove('dragging');
      document.querySelectorAll('.column-list.drag-over').forEach((el) => {
        el.classList.remove('drag-over');
      });
    });

    // Top row: complete checkbox + title
    const top = document.createElement('div');
    top.className = 'task-top';

    const completeBtn = document.createElement('button');
    completeBtn.type = 'button';
    completeBtn.className = `complete-toggle${task.status === 'done' ? ' checked' : ''}`;
    completeBtn.title = task.status === 'done' ? 'Mark as Todo' : 'Mark as Done';
    completeBtn.setAttribute('aria-label', completeBtn.title);
    completeBtn.textContent = task.status === 'done' ? '✓' : '';
    completeBtn.addEventListener('click', () => {
      const nextStatus = task.status === 'done' ? 'todo' : 'done';
      updateTaskStatus(task.id, nextStatus);
    });

    const titleEl = document.createElement('h3');
    titleEl.className = 'task-title';
    titleEl.textContent = task.title;

    top.appendChild(completeBtn);
    top.appendChild(titleEl);
    card.appendChild(top);

    if (task.description) {
      const descEl = document.createElement('p');
      descEl.className = 'task-desc';
      descEl.textContent = task.description;
      card.appendChild(descEl);
    }

    // Badges row: priority, due date, tags
    const badges = document.createElement('div');
    badges.className = 'task-badges';

    const prioBadge = document.createElement('span');
    prioBadge.className = `badge priority-${task.priority || 'medium'}`;
    prioBadge.textContent = (task.priority || 'medium').toUpperCase();
    badges.appendChild(prioBadge);

    const dueInfo = formatDueBadge(task.due, task.status);
    if (dueInfo) {
      const dueEl = document.createElement('span');
      dueEl.className = `badge ${dueInfo.cls}`;
      dueEl.textContent = `📅 ${dueInfo.label}`;
      badges.appendChild(dueEl);
    }

    if (task.recurrence) {
      const recEl = document.createElement('span');
      recEl.className = 'badge recurrence-badge';
      recEl.textContent = `🔁 ${task.recurrence}`;
      badges.appendChild(recEl);
    }

    for (const tag of task.tags || []) {
      const tagBtn = document.createElement('button');
      tagBtn.type = 'button';
      tagBtn.className = 'badge tag-chip';
      tagBtn.textContent = `#${tag}`;
      tagBtn.title = `Filter by #${tag}`;
      tagBtn.addEventListener('click', () => {
        state.filters.tag = state.filters.tag === tag ? 'all' : tag;
        els.filterTag.value = state.filters.tag;
        renderBoard();
      });
      badges.appendChild(tagBtn);
    }

    card.appendChild(badges);

    // Subtasks checklist if present
    if (Array.isArray(task.subtasks) && task.subtasks.length > 0) {
      const subBox = document.createElement('div');
      subBox.className = 'subtasks-box';

      const doneCount = task.subtasks.filter((s) => s.done).length;
      const pct = Math.round((doneCount / task.subtasks.length) * 100);
      const subHead = document.createElement('div');
      subHead.className = 'subtasks-header';
      subHead.textContent = `Subtasks (${doneCount}/${task.subtasks.length})`;
      subBox.appendChild(subHead);

      const progTrack = document.createElement('div');
      progTrack.className = 'subtask-progress-track';
      const progFill = document.createElement('div');
      progFill.className = 'subtask-progress-fill';
      progFill.style.width = `${pct}%`;
      progTrack.appendChild(progFill);
      subBox.appendChild(progTrack);

      for (const sub of task.subtasks) {
        const row = document.createElement('label');
        row.className = `subtask-item${sub.done ? ' done' : ''}`;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(sub.done);
        cb.addEventListener('change', async () => {
          const updatedSubtasks = task.subtasks.map((s) =>
            s.id === sub.id ? { ...s, done: cb.checked } : s
          );
          await patchTask(task.id, { subtasks: updatedSubtasks });
        });

        const labelText = document.createElement('span');
        labelText.textContent = sub.title;

        row.appendChild(cb);
        row.appendChild(labelText);
        subBox.appendChild(row);
      }

      card.appendChild(subBox);
    }

    // Focus timer bar if active for this card
    if (state.focusTimer.taskId === task.id) {
      const timerBar = document.createElement('div');
      timerBar.className = 'focus-timer-bar';
      const pctLeft = state.focusTimer.remainingSec / state.focusTimer.totalSec;
      const offset = (56.55 * (1 - pctLeft)).toFixed(2);
      timerBar.innerHTML = `
        <div class="focus-timer-left">
          <svg class="focus-ring" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="focus-ring-bg" cx="12" cy="12" r="9"></circle>
            <circle class="focus-ring-fill" cx="12" cy="12" r="9" style="stroke-dashoffset:${offset}"></circle>
          </svg>
          <span class="focus-time-text">${formatTimerClock(state.focusTimer.remainingSec)}</span>
        </div>
      `;

      const ctrls = document.createElement('div');
      ctrls.className = 'focus-timer-controls';

      const pauseBtn = document.createElement('button');
      pauseBtn.type = 'button';
      pauseBtn.className = 'btn btn-ghost btn-sm';
      pauseBtn.textContent = state.focusTimer.running ? 'Pause' : 'Resume';
      pauseBtn.addEventListener('click', () => toggleFocusTimer(task.id));

      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'btn btn-danger-ghost btn-sm';
      stopBtn.textContent = 'Stop';
      stopBtn.addEventListener('click', stopFocusTimer);

      ctrls.appendChild(pauseBtn);
      ctrls.appendChild(stopBtn);
      timerBar.appendChild(ctrls);
      card.appendChild(timerBar);
    }

    // Actions row
    const actions = document.createElement('div');
    actions.className = 'task-actions';

    const moveGroup = document.createElement('div');
    moveGroup.className = 'task-move-group';

    const idx = order.indexOf(task.status);
    if (idx > 0) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'btn btn-ghost btn-sm';
      prevBtn.textContent = '←';
      prevBtn.title = `Move to ${order[idx - 1]}`;
      prevBtn.addEventListener('click', () => updateTaskStatus(task.id, order[idx - 1]));
      moveGroup.appendChild(prevBtn);
    }
    if (idx < order.length - 1) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn btn-ghost btn-sm';
      nextBtn.textContent = '→';
      nextBtn.title = `Move to ${order[idx + 1]}`;
      nextBtn.addEventListener('click', () => updateTaskStatus(task.id, order[idx + 1]));
      moveGroup.appendChild(nextBtn);
    }

    const editGroup = document.createElement('div');
    editGroup.className = 'task-edit-group';

    if (task.status !== 'done') {
      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'btn btn-ghost btn-sm';
      focusBtn.textContent = state.focusTimer.taskId === task.id ? '⏱ Active' : '⏱ 25m';
      focusBtn.title = 'Start 25-minute focus timer';
      focusBtn.addEventListener('click', () => startFocusTimer(task.id));
      editGroup.appendChild(focusBtn);
    }

    const breakdownBtn = document.createElement('button');
    breakdownBtn.type = 'button';
    breakdownBtn.className = 'btn btn-ghost btn-sm';
    breakdownBtn.textContent = '✨ Break down';
    breakdownBtn.title = 'Split into subtasks with AI';
    breakdownBtn.addEventListener('click', () => handleBreakdown(task, breakdownBtn));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => openTaskModal(task));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger-ghost btn-sm';
    deleteBtn.textContent = 'Del';
    deleteBtn.title = 'Delete task';
    deleteBtn.addEventListener('click', () => deleteTask(task.id));

    editGroup.appendChild(breakdownBtn);
    editGroup.appendChild(editBtn);
    editGroup.appendChild(deleteBtn);

    actions.appendChild(moveGroup);
    actions.appendChild(editGroup);
    card.appendChild(actions);

    wrap.appendChild(card);
    return { wrap, card };
  }

  async function patchTask(id, patch) {
    try {
      const raw = await api(`/api/tasks/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(patch)
      });
      const { nextRecurringTask, ...updated } = raw;
      state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
      if (nextRecurringTask) {
        state.tasks.unshift(nextRecurringTask);
        state.highlightTaskId = nextRecurringTask.id;
      }
      cacheTasksLocally(state.tasks);
      populateTagFilter();
      renderBoard();
      if (nextRecurringTask) {
        showToast(`Next ${nextRecurringTask.recurrence} occurrence scheduled!`, 'info');
      }
      return updated;
    } catch (err) {
      showToast(`Update failed: ${err.message}`, 'error');
      return null;
    }
  }

  async function updateTaskStatus(id, status, skipUndo = false) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task || task.status === status) return;
    const prevStatus = task.status;
    const prevEl = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`);
    const updated = await patchTask(id, { status });
    if (updated) {
      triggerHaptic();
      if (status === 'done') {
        if (state.focusTimer.taskId === id) stopFocusTimer();
        const doneCard = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`);
        spawnConfettiBurst(doneCard || prevEl);
      }
      showToast(
        `Moved "${updated.title}" to ${status.toUpperCase()}`,
        'success',
        skipUndo ? null : () => updateTaskStatus(id, prevStatus, true)
      );
    }
  }

  async function deleteTask(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const snapshot = { ...task, tags: [...(task.tags || [])], subtasks: [...(task.subtasks || [])] };
    const cardEl = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`);
    try {
      const apiPromise = api(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (cardEl) {
        cardEl.classList.add('is-deleting');
        await Promise.all([apiPromise, new Promise((r) => setTimeout(r, 175))]);
      } else {
        await apiPromise;
      }
      if (state.focusTimer.taskId === id) stopFocusTimer();
      state.tasks = state.tasks.filter((t) => t.id !== id);
      cacheTasksLocally(state.tasks);
      populateTagFilter();
      renderBoard();
      showToast(`Deleted "${task.title}"`, 'info', async () => {
        const recreated = await api('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(snapshot)
        });
        state.tasks.unshift(recreated);
        state.highlightTaskId = recreated.id;
        cacheTasksLocally(state.tasks);
        populateTagFilter();
        renderBoard();
      });
    } catch (err) {
      if (cardEl) cardEl.classList.remove('is-deleting');
      showToast(`Delete failed: ${err.message}`, 'error');
    }
  }

  // Drag & Drop columns
  function initDragAndDrop() {
    Object.entries(els.columns).forEach(([status, colEl]) => {
      colEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        colEl.classList.add('drag-over');
      });

      colEl.addEventListener('dragleave', (e) => {
        if (!colEl.contains(e.relatedTarget)) {
          colEl.classList.remove('drag-over');
        }
      });

      colEl.addEventListener('drop', (e) => {
        e.preventDefault();
        colEl.classList.remove('drag-over');
        const id =
          (e.dataTransfer && e.dataTransfer.getData('text/plain')) || state.draggedTaskId;
        if (id) updateTaskStatus(id, status);
      });
    });
  }

  // Modal helpers
  function openModal(modalEl) {
    modalEl.classList.remove('closing');
    modalEl.classList.remove('hidden');
  }

  function closeModal(modalEl) {
    if (modalEl.classList.contains('hidden') || modalEl.classList.contains('closing')) return;
    modalEl.classList.add('closing');
    setTimeout(() => {
      modalEl.classList.add('hidden');
      modalEl.classList.remove('closing');
    }, 175);
  }

  function openTaskModal(task = null, presetStatus = 'todo', presetData = null) {
    const source = task || presetData;
    els.taskModalTitle.textContent = task ? 'Edit Task' : 'New Task';
    els.taskIdField.value = task ? task.id : '';
    els.taskTitleField.value = source?.title || '';
    els.taskDescField.value = source?.description || '';
    els.taskStatusField.value = source?.status || presetStatus || 'todo';
    els.taskPriorityField.value = source?.priority || 'medium';

    const due = source?.due || '';
    els.taskDueDateField.value = due ? due.slice(0, 10) : '';
    els.taskDueTimeField.value = due.length > 10 ? due.slice(11, 16) : '';
    if (els.taskRecurrenceField) {
      els.taskRecurrenceField.value = source?.recurrence || '';
    }

    els.taskTagsField.value = Array.isArray(source?.tags) ? source.tags.join(', ') : '';
    state.modalSubtasks = Array.isArray(source?.subtasks)
      ? source.subtasks.map((s) => ({ ...s }))
      : [];
    renderModalSubtasks();
    openModal(els.taskModal);
    setTimeout(() => els.taskTitleField.focus(), 50);
  }

  function renderModalSubtasks() {
    els.modalSubtasksList.innerHTML = '';
    for (let i = 0; i < state.modalSubtasks.length; i += 1) {
      const sub = state.modalSubtasks[i];
      const row = document.createElement('div');
      row.className = 'modal-subtask-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(sub.done);
      cb.addEventListener('change', () => {
        state.modalSubtasks[i].done = cb.checked;
      });

      const span = document.createElement('span');
      span.textContent = sub.title;

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn btn-danger-ghost btn-sm';
      rm.textContent = '✕';
      rm.addEventListener('click', () => {
        state.modalSubtasks.splice(i, 1);
        renderModalSubtasks();
      });

      row.appendChild(cb);
      row.appendChild(span);
      row.appendChild(rm);
      els.modalSubtasksList.appendChild(row);
    }
  }

  function addModalSubtask() {
    const title = els.newSubtaskInput.value.trim();
    if (!title) return;
    state.modalSubtasks.push({
      id: (crypto.randomUUID && crypto.randomUUID()) || `sub-${Date.now()}-${Math.random()}`,
      title,
      done: false
    });
    els.newSubtaskInput.value = '';
    renderModalSubtasks();
  }

  async function saveTaskForm(e) {
    e.preventDefault();
    const id = els.taskIdField.value.trim();
    const dateVal = els.taskDueDateField.value.trim();
    const timeVal = els.taskDueTimeField.value.trim();
    let due = null;
    if (dateVal) {
      due = timeVal ? `${dateVal}T${timeVal}` : dateVal;
    }

    const payload = {
      title: els.taskTitleField.value.trim(),
      description: els.taskDescField.value.trim(),
      status: els.taskStatusField.value,
      priority: els.taskPriorityField.value,
      due,
      recurrence: els.taskRecurrenceField ? els.taskRecurrenceField.value || null : null,
      tags: els.taskTagsField.value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      subtasks: state.modalSubtasks
    };

    try {
      if (id) {
        const raw = await api(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        const { nextRecurringTask, ...updated } = raw;
        state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
        state.highlightTaskId = updated.id;
        if (nextRecurringTask) {
          state.tasks.unshift(nextRecurringTask);
          state.highlightTaskId = nextRecurringTask.id;
        }
        showToast('Task updated.', 'success');
      } else {
        const created = await api('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        state.tasks.unshift(created);
        state.highlightTaskId = created.id;
        showToast('Task added.', 'success');
      }
      cacheTasksLocally(state.tasks);
      populateTagFilter();
      renderBoard();
      closeModal(els.taskModal);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // AI Smart Add
  function setSmartStatus(message, type = 'info') {
    if (!message) {
      els.smartStatus.classList.add('hidden');
      els.smartStatus.textContent = '';
      els.smartStatus.className = 'smart-status hidden';
      return;
    }
    els.smartStatus.textContent = message;
    els.smartStatus.className = `smart-status ${type}`;
  }

  function renderSmartPreview(parsed) {
    els.smartPreview.innerHTML = '';
    els.smartPreview.classList.remove('hidden');

    const head = document.createElement('div');
    head.className = 'smart-preview-head';
    head.innerHTML = '<strong>AI Parsed Preview (validated JSON)</strong><span>Review before saving</span>';

    const details = document.createElement('div');
    const dueTxt = parsed.due || 'None';
    const recTxt = parsed.recurrence ? ` • Repeat: <strong>${parsed.recurrence}</strong>` : '';
    const tagsTxt = parsed.tags?.length ? parsed.tags.map((t) => `#${t}`).join(' ') : 'None';
    details.innerHTML = `
      <div><strong>Title:</strong> <span id="previewTitleVal"></span></div>
      <div class="small muted">Priority: <strong>${parsed.priority}</strong> • Due: <strong>${dueTxt}</strong>${recTxt} • Tags: <strong>${tagsTxt}</strong></div>
    `;
    details.querySelector('#previewTitleVal').textContent = parsed.title;

    const actions = document.createElement('div');
    actions.className = 'smart-preview-actions';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary btn-sm';
    saveBtn.textContent = 'Save Task';
    saveBtn.addEventListener('click', async () => {
      try {
        const created = await api('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({ ...parsed, status: 'todo' })
        });
        state.tasks.unshift(created);
        state.highlightTaskId = created.id;
        populateTagFilter();
        renderBoard();
        els.smartPreview.classList.add('hidden');
        els.smartAddInput.value = '';
        setSmartStatus('Saved task from AI preview.', 'success');
        setTimeout(() => setSmartStatus(''), 2500);
      } catch (err) {
        setSmartStatus(err.message, 'error');
      }
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = 'Edit First';
    editBtn.addEventListener('click', () => {
      els.smartPreview.classList.add('hidden');
      openTaskModal(null, 'todo', parsed);
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost btn-sm';
    cancelBtn.textContent = 'Dismiss';
    cancelBtn.addEventListener('click', () => {
      els.smartPreview.classList.add('hidden');
    });

    actions.appendChild(saveBtn);
    actions.appendChild(editBtn);
    actions.appendChild(cancelBtn);

    els.smartPreview.appendChild(head);
    els.smartPreview.appendChild(details);
    els.smartPreview.appendChild(actions);
  }

  async function handleSmartAdd(e) {
    e.preventDefault();
    const text = els.smartAddInput.value.trim();
    if (!text) return;

    const autoSave = els.smartAutoSave.checked;
    els.smartPreview.classList.add('hidden');
    if (els.smartAddCard) els.smartAddCard.classList.add('is-thinking');
    els.smartAddSubmit.disabled = true;
    els.smartAddSubmit.textContent = 'Parsing…';
    const activeLabel = state.provider === 'gemini' ? 'Gemini' : state.provider === 'ollama' ? 'Ollama' : 'AI';
    setSmartStatus(`Asking ${activeLabel} to parse task…`);

    try {
      const data = await api('/api/ai/parse', {
        method: 'POST',
        body: JSON.stringify({ text, autoSave, provider: state.provider })
      });

      if (data.saved && data.task) {
        state.tasks.unshift(data.task);
        state.highlightTaskId = data.task.id;
        cacheTasksLocally(state.tasks);
        populateTagFilter();
        renderBoard();
        els.smartAddInput.value = '';
        triggerHaptic();
        setSmartStatus(`Added "${data.task.title}" (${data.task.priority}) via ${data.provider || activeLabel}`, 'success');
        setTimeout(() => setSmartStatus(''), 3000);
      } else if (data.parsed) {
        setSmartStatus('');
        renderSmartPreview(data.parsed);
      }
    } catch (err) {
      setSmartStatus(`${err.message} (You can still use "+ New Task" manually.)`, 'error');
      if (err.code === 'OFFLINE' || err.code === 'TIMEOUT' || err.code === 'MODEL_NOT_FOUND' || err.code === 'MISSING_KEY' || err.code === 'INVALID_KEY') {
        showOllamaAlert('AI Smart Add unavailable', err.message, err.code !== 'MODEL_NOT_FOUND');
        checkHealth(false);
      }
    } finally {
      if (els.smartAddCard) els.smartAddCard.classList.remove('is-thinking');
      els.smartAddSubmit.disabled = false;
      els.smartAddSubmit.textContent = 'Smart Add';
    }
  }

  // AI Breakdown
  async function handleBreakdown(task, btn) {
    const origText = btn.textContent;
    const cardEl = btn.closest('.task-card');
    if (cardEl) cardEl.classList.add('is-thinking');
    btn.disabled = true;
    btn.textContent = 'Thinking…';

    try {
      const data = await api('/api/ai/breakdown', {
        method: 'POST',
        body: JSON.stringify({
          taskId: task.id,
          saveToTask: true,
          provider: state.provider
        })
      });
      if (data.task) {
        state.tasks = state.tasks.map((t) => (t.id === task.id ? data.task : t));
        state.highlightTaskId = task.id;
        cacheTasksLocally(state.tasks);
        renderBoard();
        triggerHaptic();
        showToast(`Added ${data.subtasks.length} subtasks to "${task.title}"`, 'success');
      }
    } catch (err) {
      showToast(err.message, 'error');
      if (err.code === 'OFFLINE' || err.code === 'TIMEOUT' || err.code === 'MODEL_NOT_FOUND' || err.code === 'MISSING_KEY') {
        showOllamaAlert('AI Breakdown unavailable', err.message, err.code !== 'MODEL_NOT_FOUND');
      }
    } finally {
      if (cardEl) cardEl.classList.remove('is-thinking');
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  // AI Daily Plan
  async function generateDailyPlan() {
    openModal(els.planModal);
    els.copyPlanBtn.classList.add('hidden');
    els.regeneratePlanBtn.disabled = true;
    els.planBody.innerHTML = `
      <p class="muted">Generating your daily plan… Please wait.</p>
      <div class="plan-skeleton" aria-hidden="true">
        <div class="skeleton-line"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
    `;

    try {
      const data = await api('/api/ai/plan', {
        method: 'POST',
        body: JSON.stringify({ provider: state.provider })
      });
      state.lastPlanText = data.plan || '';
      const focusHtml =
        Array.isArray(data.focus) && data.focus.length > 0
          ? `<div><strong>Top Focus:</strong><ul class="plan-focus-list">${data.focus
              .map((item) => `<li>${escapeHtml(item)}</li>`)
              .join('')}</ul></div>`
          : '';
      const via = data.provider ? ` via ${escapeHtml(data.provider)} (${escapeHtml(data.model || '')})` : '';
      els.planBody.innerHTML = `
        <p class="plan-text">${escapeHtml(data.plan)}</p>
        ${focusHtml}
        <p class="small muted">Based on ${data.taskCount} active task(s)${via}.</p>
      `;
      els.copyPlanBtn.classList.remove('hidden');
    } catch (err) {
      els.planBody.innerHTML = `<div class="smart-status error">${escapeHtml(err.message)}</div>`;
      if (err.code === 'OFFLINE' || err.code === 'TIMEOUT' || err.code === 'MODEL_NOT_FOUND' || err.code === 'MISSING_KEY') {
        showOllamaAlert('Daily Plan unavailable', err.message, err.code !== 'MODEL_NOT_FOUND');
      }
    } finally {
      els.regeneratePlanBtn.disabled = false;
    }
  }

  // AI Next Task Spotlight
  async function pickNextTask() {
    if (!els.nextTaskBtn) return;
    const orig = els.nextTaskBtn.innerHTML;
    els.nextTaskBtn.disabled = true;
    els.nextTaskBtn.textContent = '🎯 Thinking…';
    try {
      const data = await api('/api/ai/next', {
        method: 'POST',
        body: JSON.stringify({ provider: state.provider })
      });
      if (!data.task) {
        showToast(data.reason || 'No open tasks to pick!', 'info');
        return;
      }
      state.spotlightTaskId = data.task.id;
      els.nextSpotlightTitle.textContent = data.task.title;
      els.nextSpotlightReason.textContent = data.reason;
      els.nextSpotlight.classList.remove('hidden');
      renderBoard();
      triggerHaptic();
      const el = document.querySelector(`.task-card[data-task-id="${CSS.escape(data.task.id)}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.nextTaskBtn.disabled = false;
      els.nextTaskBtn.innerHTML = orig;
    }
  }

  // Focus / Pomodoro Timer (25m)
  function playTimerChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.08, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.36);
      });
    } catch {
      // ignore audio errors
    }
  }

  function startFocusTimer(taskId) {
    if (state.focusTimer.intervalId) clearInterval(state.focusTimer.intervalId);
    state.focusTimer = {
      taskId,
      totalSec: 25 * 60,
      remainingSec: 25 * 60,
      running: true,
      intervalId: setInterval(tickFocusTimer, 1000)
    };
    triggerHaptic();
    renderBoard();
    showToast('25-minute focus timer started!', 'info');
  }

  function toggleFocusTimer(taskId) {
    if (state.focusTimer.taskId !== taskId) return;
    if (state.focusTimer.running) {
      clearInterval(state.focusTimer.intervalId);
      state.focusTimer.intervalId = null;
      state.focusTimer.running = false;
    } else {
      state.focusTimer.running = true;
      state.focusTimer.intervalId = setInterval(tickFocusTimer, 1000);
    }
    renderBoard();
  }

  function stopFocusTimer() {
    if (state.focusTimer.intervalId) clearInterval(state.focusTimer.intervalId);
    state.focusTimer = {
      taskId: null,
      totalSec: 25 * 60,
      remainingSec: 25 * 60,
      running: false,
      intervalId: null
    };
    renderBoard();
  }

  function tickFocusTimer() {
    if (!state.focusTimer.running || !state.focusTimer.taskId) return;
    state.focusTimer.remainingSec -= 1;
    const cardEl = document.querySelector(`.task-card[data-task-id="${CSS.escape(state.focusTimer.taskId)}"]`);
    if (state.focusTimer.remainingSec <= 0) {
      const task = state.tasks.find((t) => t.id === state.focusTimer.taskId);
      const title = task ? task.title : 'Focus session';
      stopFocusTimer();
      playTimerChime();
      triggerHaptic();
      spawnConfettiBurst(cardEl);
      showToast(`Focus complete: "${title}"!`, 'success');
      try {
        if (window.AndroidBridge && typeof window.AndroidBridge.notifyTimerDone === 'function') {
          window.AndroidBridge.notifyTimerDone(title);
        }
      } catch {
        // ignore
      }
      return;
    }
    if (cardEl) {
      const timeEl = cardEl.querySelector('.focus-time-text');
      const ringEl = cardEl.querySelector('.focus-ring-fill');
      if (timeEl) timeEl.textContent = formatTimerClock(state.focusTimer.remainingSec);
      if (ringEl) {
        const pctLeft = state.focusTimer.remainingSec / state.focusTimer.totalSec;
        ringEl.style.strokeDashoffset = (56.55 * (1 - pctLeft)).toFixed(2);
      }
    }
  }

  // Archive Done & Archive Modal
  async function archiveDoneTasks() {
    const doneCards = Array.from(els.columns.done.querySelectorAll('.task-card'));
    if (doneCards.length === 0) {
      showToast('No completed tasks to archive.', 'info');
      return;
    }
    doneCards.forEach((c, idx) => {
      setTimeout(() => c.classList.add('is-archiving'), idx * 35);
    });
    await new Promise((r) => setTimeout(r, 240));
    try {
      const res = await api('/api/tasks/archive', { method: 'POST' });
      state.tasks = res.tasks || [];
      cacheTasksLocally(state.tasks);
      populateTagFilter();
      renderBoard();
      triggerHaptic();
      showToast(`Archived ${res.archivedCount} completed task(s)`, 'success');
    } catch (err) {
      renderBoard();
      showToast(`Archive failed: ${err.message}`, 'error');
    }
  }

  async function openArchiveModal() {
    openModal(els.archiveModal);
    els.archiveList.innerHTML = '<p class="muted small">Loading archived tasks…</p>';
    try {
      const items = await api('/api/archive');
      renderArchiveList(items);
    } catch (err) {
      els.archiveList.innerHTML = `<div class="smart-status error">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderArchiveList(items) {
    if (!Array.isArray(items) || items.length === 0) {
      els.archiveList.innerHTML = '<div class="empty-column">No archived tasks yet.</div>';
      return;
    }
    els.archiveList.innerHTML = '';
    items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'archive-item';
      row.style.animationDelay = `${Math.min(idx, 8) * 35}ms`;

      const info = document.createElement('div');
      info.className = 'archive-item-info';
      const title = document.createElement('div');
      title.className = 'archive-item-title';
      title.textContent = item.title;
      const meta = document.createElement('div');
      meta.className = 'small muted';
      meta.textContent = `${(item.priority || 'medium').toUpperCase()}${item.due ? ` • Due ${item.due}` : ''}`;
      info.appendChild(title);
      info.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'archive-item-actions';

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn btn-secondary btn-sm';
      restoreBtn.textContent = 'Restore';
      restoreBtn.addEventListener('click', async () => {
        try {
          const res = await api(`/api/archive/${encodeURIComponent(item.id)}/restore`, {
            method: 'POST'
          });
          if (res.restored) {
            state.tasks.unshift(res.restored);
            state.highlightTaskId = res.restored.id;
            cacheTasksLocally(state.tasks);
            populateTagFilter();
            renderBoard();
          }
          row.remove();
          if (els.archiveList.children.length === 0) renderArchiveList([]);
          showToast(`Restored "${item.title}"`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger-ghost btn-sm';
      delBtn.textContent = 'Del';
      delBtn.addEventListener('click', async () => {
        try {
          await api(`/api/archive/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
          row.remove();
          if (els.archiveList.children.length === 0) renderArchiveList([]);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      actions.appendChild(restoreBtn);
      actions.appendChild(delBtn);
      row.appendChild(info);
      row.appendChild(actions);
      els.archiveList.appendChild(row);
    });
  }

  // Voice Input for Smart Add
  function initVoiceInput() {
    if (!els.voiceAddBtn) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      els.voiceAddBtn.addEventListener('click', () => {
        showToast('Voice dictation is unavailable in this browser/WebView.', 'info');
      });
      return;
    }

    let recognition = null;
    let listening = false;

    els.voiceAddBtn.addEventListener('click', () => {
      if (listening && recognition) {
        recognition.stop();
        return;
      }
      recognition = new SpeechRec();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        listening = true;
        els.voiceAddBtn.classList.add('listening');
        setSmartStatus('Listening… speak your task.');
      };
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          els.smartAddInput.value = transcript;
          els.smartAddInput.focus();
          setSmartStatus('');
        }
      };
      recognition.onerror = (event) => {
        setSmartStatus(`Voice error: ${event.error}`, 'error');
      };
      recognition.onend = () => {
        listening = false;
        els.voiceAddBtn.classList.remove('listening');
      };

      recognition.start();
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Export / Import (.json & .txt)
  function downloadFile(filename, content, mimeType) {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveExportFile === 'function') {
      window.AndroidBridge.saveExportFile(filename, content, mimeType);
      return;
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    const stamp = getTodayDateString();
    downloadFile(
      `tasks-${stamp}.json`,
      `${JSON.stringify(state.tasks, null, 2)}\n`,
      'application/json'
    );
    showToast('Exported tasks as .json', 'success');
  }

  function formatTasksAsTxt(tasks) {
    const groups = {
      todo: tasks.filter((t) => t.status === 'todo'),
      doing: tasks.filter((t) => t.status === 'doing'),
      done: tasks.filter((t) => t.status === 'done')
    };

    const lines = [`# AI To-Do Export (${getTodayDateString()})`, ''];
    for (const [status, list] of Object.entries(groups)) {
      lines.push(`## ${status.toUpperCase()} (${list.length})`);
      if (list.length === 0) {
        lines.push('(none)');
      } else {
        for (const t of list) {
          const mark = t.status === 'done' ? 'x' : ' ';
          const parts = [`- [${mark}] ${t.title}`];
          if (t.priority) parts.push(`!${t.priority}`);
          if (t.due) parts.push(`@${t.due}`);
          if (t.tags?.length) parts.push(t.tags.map((tag) => `#${tag}`).join(' '));
          lines.push(parts.join(' '));
          if (t.description) {
            lines.push(`  Note: ${t.description.replace(/\n/g, ' ')}`);
          }
          for (const sub of t.subtasks || []) {
            lines.push(`  - [${sub.done ? 'x' : ' '}] ${sub.title}`);
          }
        }
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  function exportTxt() {
    const stamp = getTodayDateString();
    downloadFile(`tasks-${stamp}.txt`, formatTasksAsTxt(state.tasks), 'text/plain;charset=utf-8');
    showToast('Exported tasks as .txt', 'success');
  }

  function parseTxtTasks(rawText) {
    const lines = rawText.split(/\r?\n/);
    let currentStatus = 'todo';
    const parsedTasks = [];

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const headingMatch = trimmed.match(/^##\s+(TODO|DOING|DONE)\b/i);
      if (headingMatch) {
        currentStatus = headingMatch[1].toLowerCase();
        continue;
      }
      if (trimmed.startsWith('#') || trimmed === '(none)') continue;

      // Indented subtask line
      if (/^\s{2,}[-*]\s+/.test(rawLine) && parsedTasks.length > 0) {
        const subMatch = trimmed.match(/^[-*]\s+(?:\[([ xX])\]\s*)?(.+)$/);
        if (subMatch) {
          parsedTasks[parsedTasks.length - 1].subtasks.push({
            title: subMatch[2].trim(),
            done: (subMatch[1] || '').toLowerCase() === 'x'
          });
        }
        continue;
      }

      if (/^Note:\s*/i.test(trimmed) && parsedTasks.length > 0) {
        parsedTasks[parsedTasks.length - 1].description = trimmed.replace(/^Note:\s*/i, '').trim();
        continue;
      }

      let line = trimmed.replace(/^[-*]\s+/, '');
      let status = currentStatus;
      const checkMatch = line.match(/^\[([ xX])\]\s*(.+)$/);
      if (checkMatch) {
        status = checkMatch[1].toLowerCase() === 'x' ? 'done' : currentStatus === 'done' ? 'todo' : currentStatus;
        line = checkMatch[2];
      }

      let priority = 'medium';
      line = line.replace(/(?:^|\s)!(low|medium|high)\b/gi, (_, p) => {
        priority = p.toLowerCase();
        return '';
      });

      let due = null;
      line = line.replace(/(?:^|\s)@(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?)\b/g, (_, d) => {
        due = d;
        return '';
      });

      const tags = [];
      line = line.replace(/(?:^|\s)#([a-zA-Z0-9_-]+)/g, (_, tag) => {
        tags.push(tag.toLowerCase());
        return '';
      });

      const title = line.trim();
      if (title) {
        parsedTasks.push({
          title,
          status,
          priority,
          due,
          tags,
          description: '',
          subtasks: []
        });
      }
    }

    return parsedTasks;
  }

  async function runImport() {
    const raw = els.importTextPreview.value.trim();
    if (!raw) {
      els.importFeedback.textContent = 'Select a file or paste JSON/TXT content first.';
      els.importFeedback.className = 'smart-status error';
      return;
    }

    let tasksToImport = null;
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        tasksToImport = Array.isArray(parsed) ? parsed : Array.isArray(parsed.tasks) ? parsed.tasks : null;
      } catch (err) {
        els.importFeedback.textContent = `Invalid JSON: ${err.message}`;
        els.importFeedback.className = 'smart-status error';
        return;
      }
    } else {
      tasksToImport = parseTxtTasks(raw);
    }

    if (!Array.isArray(tasksToImport) || tasksToImport.length === 0) {
      els.importFeedback.textContent = 'No valid tasks found in the input.';
      els.importFeedback.className = 'smart-status error';
      return;
    }

    try {
      const mode = els.importModeSelect.value;
      const result = await api('/api/tasks/import', {
        method: 'POST',
        body: JSON.stringify({ tasks: tasksToImport, mode })
      });
      state.tasks = result.tasks;
      populateTagFilter();
      renderBoard();
      els.importFeedback.textContent = `Imported ${result.importedCount} task(s) (${result.mode}).`;
      els.importFeedback.className = 'smart-status success';
      showToast(`Imported ${result.importedCount} task(s)`, 'success');
    } catch (err) {
      els.importFeedback.textContent = err.message;
      els.importFeedback.className = 'smart-status error';
    }
  }

  function bindEvents() {
    els.themeToggleBtn.addEventListener('click', toggleTheme);
    els.healthBadge.addEventListener('click', openAiSetupModal);
    if (els.aiSetupBtn) els.aiSetupBtn.addEventListener('click', openAiSetupModal);
    els.dismissAlertBtn.addEventListener('click', () => els.ollamaAlert.classList.add('hidden'));

    if (els.googleSignInKeyBtn) {
      els.googleSignInKeyBtn.addEventListener('click', () => {
        const url = 'https://aistudio.google.com/apikey';
        if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
          window.AndroidBridge.openExternalUrl(url);
        } else {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
      });
    }

    if (els.toggleGeminiKeyVisBtn && els.geminiKeyInput) {
      els.toggleGeminiKeyVisBtn.addEventListener('click', () => {
        els.geminiKeyInput.type = els.geminiKeyInput.type === 'password' ? 'text' : 'password';
      });
    }

    if (els.loadGeminiModelsBtn) {
      els.loadGeminiModelsBtn.addEventListener('click', async () => {
        const enteredKey = (els.geminiKeyInput?.value || '').trim() || state.geminiApiKey;
        if (!enteredKey) {
          setAiSetupFeedback('Paste your Gemini API key first to load your available models.', 'error');
          return;
        }
        els.loadGeminiModelsBtn.disabled = true;
        els.loadGeminiModelsBtn.textContent = 'Loading…';
        const prevKey = state.geminiApiKey;
        state.geminiApiKey = enteredKey;
        try {
          const res = await api('/api/ai/gemini/models');
          const models = res.models || [];
          if (models.length === 0) {
            setAiSetupFeedback('Key accepted, but no generateContent models were returned.', 'error');
          } else {
            populateGeminiModelOptions(models, state.geminiModel);
            setAiSetupFeedback(`Loaded ${models.length} model(s) from Google.`, 'success');
          }
        } catch (err) {
          setAiSetupFeedback(err.message, 'error');
        } finally {
          state.geminiApiKey = prevKey;
          els.loadGeminiModelsBtn.disabled = false;
          els.loadGeminiModelsBtn.textContent = 'Load Models';
        }
      });
    }

    if (els.saveGeminiSetupBtn) {
      els.saveGeminiSetupBtn.addEventListener('click', async () => {
        const enteredKey = (els.geminiKeyInput?.value || '').trim();
        let selectedModel = els.geminiModelSelect?.value || 'gemini-3.8-flash';
        if (!enteredKey) {
          setAiSetupFeedback('Please paste your Gemini API key first (or tap Sign in with Google above).', 'error');
          return;
        }
        els.saveGeminiSetupBtn.disabled = true;
        els.saveGeminiSetupBtn.textContent = 'Testing…';
        setAiSetupFeedback('Verifying Gemini API key & loading models…');

        const prevKey = state.geminiApiKey;
        const prevModel = state.geminiModel;
        state.geminiApiKey = enteredKey;
        state.geminiModel = selectedModel;
        try {
          const health = await api('/api/health?provider=gemini');
          if (health.gemini?.reachable && health.gemini?.modelAvailable) {
            const liveModels = health.gemini.availableModels || [];
            if (liveModels.length > 0) {
              selectedModel = health.gemini.recommendedModel || health.gemini.modelConfigured || liveModels[0];
              populateGeminiModelOptions(liveModels, selectedModel);
            }
            persistGeminiConfig(enteredKey, selectedModel);
            state.provider = 'gemini';
            localStorage.setItem('ai-todo-provider', 'gemini');
            localStorage.setItem('ai-todo-onboarded', '1');
            triggerHaptic();
            spawnConfettiBurst(els.saveGeminiSetupBtn);
            setAiSetupFeedback(`Connected to ${selectedModel}!`, 'success');
            await checkHealth(false);
            setTimeout(() => closeModal(els.aiSetupModal), 450);
            showToast(`Gemini (${selectedModel}) enabled!`, 'success');
          } else {
            state.geminiApiKey = prevKey;
            state.geminiModel = prevModel;
            setAiSetupFeedback(health.gemini?.error || 'Could not verify Gemini key.', 'error');
          }
        } catch (err) {
          state.geminiApiKey = prevKey;
          state.geminiModel = prevModel;
          setAiSetupFeedback(err.message, 'error');
        } finally {
          els.saveGeminiSetupBtn.disabled = false;
          els.saveGeminiSetupBtn.textContent = 'Test & Save Gemini';
        }
      });
    }

    if (els.clearGeminiKeyBtn) {
      els.clearGeminiKeyBtn.addEventListener('click', async () => {
        persistGeminiConfig('', els.geminiModelSelect?.value || 'gemini-2.5-flash');
        if (els.geminiKeyInput) els.geminiKeyInput.value = '';
        els.clearGeminiKeyBtn.classList.add('hidden');
        state.provider = 'auto';
        localStorage.setItem('ai-todo-provider', 'auto');
        setAiSetupFeedback('Saved Gemini key cleared.', 'info');
        await checkHealth(false);
      });
    }

    if (els.useOllamaSetupBtn) {
      els.useOllamaSetupBtn.addEventListener('click', async () => {
        state.provider = 'ollama';
        localStorage.setItem('ai-todo-provider', 'ollama');
        localStorage.setItem('ai-todo-onboarded', '1');
        closeModal(els.aiSetupModal);
        await checkHealth(true);
        showToast('Switched AI provider to Local Ollama.', 'info');
      });
    }

    if (els.skipAiSetupBtn) {
      els.skipAiSetupBtn.addEventListener('click', () => {
        localStorage.setItem('ai-todo-onboarded', '1');
        closeModal(els.aiSetupModal);
      });
    }

    els.newTaskBtn.addEventListener('click', () => openTaskModal(null, 'todo'));
    document.querySelectorAll('.quick-col-add').forEach((btn) => {
      btn.addEventListener('click', () => openTaskModal(null, btn.dataset.addStatus || 'todo'));
    });

    els.taskForm.addEventListener('submit', saveTaskForm);
    els.addSubtaskBtn.addEventListener('click', addModalSubtask);
    els.newSubtaskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addModalSubtask();
      }
    });

    els.smartAddForm.addEventListener('submit', handleSmartAdd);

    els.searchInput.addEventListener('input', () => {
      state.filters.q = els.searchInput.value;
      renderBoard();
    });
    els.filterStatus.addEventListener('change', () => {
      state.filters.status = els.filterStatus.value;
      renderBoard();
    });
    els.filterPriority.addEventListener('change', () => {
      state.filters.priority = els.filterPriority.value;
      renderBoard();
    });
    els.filterTag.addEventListener('change', () => {
      state.filters.tag = els.filterTag.value;
      renderBoard();
    });
    els.clearFiltersBtn.addEventListener('click', () => {
      state.filters = { q: '', status: 'all', priority: 'all', tag: 'all', quick: 'all', sort: els.sortSelect ? els.sortSelect.value : 'newest' };
      els.searchInput.value = '';
      els.filterStatus.value = 'all';
      els.filterPriority.value = 'all';
      els.filterTag.value = 'all';
      document.querySelectorAll('.quick-chip').forEach((c) => {
        c.classList.toggle('active', c.dataset.quick === 'all');
      });
      renderBoard();
    });

    if (els.sortSelect) {
      els.sortSelect.addEventListener('change', () => {
        state.filters.sort = els.sortSelect.value;
        renderBoard();
      });
    }

    if (els.quickChips) {
      els.quickChips.querySelectorAll('.quick-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          state.filters.quick = chip.dataset.quick || 'all';
          els.quickChips.querySelectorAll('.quick-chip').forEach((c) => {
            c.classList.toggle('active', c === chip);
          });
          renderBoard();
        });
      });
    }

    if (els.providerSwitch) {
      els.providerSwitch.querySelectorAll('.provider-opt').forEach((opt) => {
        opt.addEventListener('click', () => {
          state.provider = opt.dataset.provider || 'auto';
          localStorage.setItem('ai-todo-provider', state.provider);
          checkHealth(true);
        });
      });
    }

    if (els.nextTaskBtn) els.nextTaskBtn.addEventListener('click', pickNextTask);
    if (els.nextSpotlightStartBtn) {
      els.nextSpotlightStartBtn.addEventListener('click', () => {
        if (state.spotlightTaskId) {
          updateTaskStatus(state.spotlightTaskId, 'doing');
        }
        els.nextSpotlight.classList.add('hidden');
      });
    }
    if (els.nextSpotlightDismissBtn) {
      els.nextSpotlightDismissBtn.addEventListener('click', () => {
        els.nextSpotlight.classList.add('hidden');
        state.spotlightTaskId = null;
        renderBoard();
      });
    }

    if (els.archiveDoneBtn) els.archiveDoneBtn.addEventListener('click', archiveDoneTasks);
    if (els.archiveModalBtn) els.archiveModalBtn.addEventListener('click', openArchiveModal);

    els.dailyPlanBtn.addEventListener('click', generateDailyPlan);
    els.regeneratePlanBtn.addEventListener('click', generateDailyPlan);
    els.copyPlanBtn.addEventListener('click', async () => {
      if (!state.lastPlanText) return;
      try {
        await navigator.clipboard.writeText(state.lastPlanText);
        showToast('Daily plan copied!', 'success');
      } catch {
        showToast('Clipboard copy unavailable here.', 'error');
      }
    });

    els.exportImportBtn.addEventListener('click', () => {
      els.importFeedback.className = 'smart-status hidden';
      openModal(els.ioModal);
    });
    els.exportJsonBtn.addEventListener('click', exportJson);
    els.exportTxtBtn.addEventListener('click', exportTxt);
    els.importFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      els.importTextPreview.value = await file.text();
    });
    els.runImportBtn.addEventListener('click', runImport);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modal = document.getElementById(btn.dataset.closeModal);
        if (modal) closeModal(modal);
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach(closeModal);
      }
    });
  }

  // Bootstrap
  loadBridgeGeminiConfig();
  initTheme();
  bindEvents();
  initVoiceInput();
  initDragAndDrop();
  loadTasks();
  checkHealth(true, true);
})();
