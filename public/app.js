(() => {
  const state = {
    tasks: [],
    filters: {
      q: '',
      status: 'all',
      priority: 'all',
      tag: 'all'
    },
    health: null,
    modalSubtasks: [],
    draggedTaskId: null,
    lastPlanText: '',
    hasRenderedOnce: false,
    highlightTaskId: null,
    previousCounts: { todo: 0, doing: 0, done: 0 }
  };

  const els = {
    healthBadge: document.getElementById('healthBadge'),
    healthText: document.getElementById('healthText'),
    ollamaAlert: document.getElementById('ollamaAlert'),
    ollamaAlertTitle: document.getElementById('ollamaAlertTitle'),
    ollamaAlertMessage: document.getElementById('ollamaAlertMessage'),
    dismissAlertBtn: document.getElementById('dismissAlertBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIcon: document.getElementById('themeIcon'),
    newTaskBtn: document.getElementById('newTaskBtn'),
    dailyPlanBtn: document.getElementById('dailyPlanBtn'),
    exportImportBtn: document.getElementById('exportImportBtn'),
    smartAddCard: document.querySelector('.smart-add-card'),
    smartAddForm: document.getElementById('smartAddForm'),
    smartAddInput: document.getElementById('smartAddInput'),
    smartAutoSave: document.getElementById('smartAutoSave'),
    smartAddSubmit: document.getElementById('smartAddSubmit'),
    smartStatus: document.getElementById('smartStatus'),
    smartPreview: document.getElementById('smartPreview'),
    searchInput: document.getElementById('searchInput'),
    filterStatus: document.getElementById('filterStatus'),
    filterPriority: document.getElementById('filterPriority'),
    filterTag: document.getElementById('filterTag'),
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
    toastContainer: document.getElementById('toastContainer')
  };

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('toast-leaving');
      setTimeout(() => toast.remove(), 220);
    }, 3200);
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
    const res = await fetch(path, {
      headers: {
        'Content-Type': 'application/json',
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
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    els.themeToggleBtn.classList.remove('spinning');
    void els.themeToggleBtn.offsetWidth;
    els.themeToggleBtn.classList.add('spinning');
    setTimeout(() => els.themeToggleBtn.classList.remove('spinning'), 380);
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // Health & Ollama notice
  async function checkHealth(showBannerOnIssue = true) {
    els.healthBadge.className = 'health-pill health-checking';
    els.healthText.textContent = 'Checking Ollama…';
    try {
      const data = await api('/api/health');
      state.health = data;
      const ol = data.ollama || {};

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
            ol.error || `Run "ollama pull ${ol.modelConfigured}" to enable AI features.`,
            false
          );
        }
      } else {
        els.healthBadge.className = 'health-pill health-offline';
        els.healthText.textContent = 'Ollama Offline';
        if (showBannerOnIssue) {
          showOllamaAlert(
            'Ollama is offline',
            ol.error || 'Start Ollama with "ollama serve". Manual To-Do features still work.',
            true
          );
        }
      }
    } catch (err) {
      els.healthBadge.className = 'health-pill health-offline';
      els.healthText.textContent = 'Server Error';
      if (showBannerOnIssue) {
        showOllamaAlert('Health check failed', err.message, true);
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
      populateTagFilter();
      renderBoard();
    } catch (err) {
      showToast(`Failed to load tasks: ${err.message}`, 'error');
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
    const { q, status, priority, tag } = state.filters;
    const needle = q.trim().toLowerCase();

    return state.tasks.filter((task) => {
      if (status !== 'all' && task.status !== status) return false;
      if (priority !== 'all' && task.priority !== priority) return false;
      if (tag !== 'all' && !(task.tags || []).includes(tag)) return false;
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
      state.filters.tag !== 'all';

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
        const card = buildTaskCard(task, cardIdx);
        cardIdx += 1;
        listEl.appendChild(card);
        newCards.push(card);
      }
    }

    // FLIP transition for moved cards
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

  function buildTaskCard(task, staggerIndex = 0) {
    const card = document.createElement('article');
    const prioClass = `prio-${task.priority || 'medium'}`;
    let animClass = '';
    if (!state.hasRenderedOnce) {
      animClass = ' is-entering';
      card.style.setProperty('--stagger', String(staggerIndex));
    } else if (task.id === state.highlightTaskId) {
      animClass = ' is-new';
    }
    card.className = `task-card ${prioClass}${task.status === 'done' ? ' is-done' : ''}${animClass}`;
    card.draggable = true;
    card.dataset.taskId = task.id;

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

    // Actions row
    const actions = document.createElement('div');
    actions.className = 'task-actions';

    const moveGroup = document.createElement('div');
    moveGroup.className = 'task-move-group';

    const order = ['todo', 'doing', 'done'];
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

    const breakdownBtn = document.createElement('button');
    breakdownBtn.type = 'button';
    breakdownBtn.className = 'btn btn-ghost btn-sm';
    breakdownBtn.textContent = '✨ Break down';
    breakdownBtn.title = 'Split into subtasks using Ollama';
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

    return card;
  }

  async function patchTask(id, patch) {
    try {
      const updated = await api(`/api/tasks/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(patch)
      });
      state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
      populateTagFilter();
      renderBoard();
      return updated;
    } catch (err) {
      showToast(`Update failed: ${err.message}`, 'error');
      return null;
    }
  }

  async function updateTaskStatus(id, status) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task || task.status === status) return;
    const prevEl = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`);
    const updated = await patchTask(id, { status });
    if (updated) {
      if (status === 'done') {
        const doneCard = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`);
        spawnConfettiBurst(doneCard || prevEl);
      }
      showToast(`Moved "${updated.title}" to ${status.toUpperCase()}`, 'success');
    }
  }

  async function deleteTask(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const cardEl = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`);
    try {
      const apiPromise = api(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (cardEl) {
        cardEl.classList.add('is-deleting');
        await Promise.all([apiPromise, new Promise((r) => setTimeout(r, 175))]);
      } else {
        await apiPromise;
      }
      state.tasks = state.tasks.filter((t) => t.id !== id);
      populateTagFilter();
      renderBoard();
      showToast(`Deleted "${task.title}"`, 'info');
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
      tags: els.taskTagsField.value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      subtasks: state.modalSubtasks
    };

    try {
      if (id) {
        const updated = await api(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        state.tasks = state.tasks.map((t) => (t.id === id ? updated : t));
        state.highlightTaskId = updated.id;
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
    const tagsTxt = parsed.tags?.length ? parsed.tags.map((t) => `#${t}`).join(' ') : 'None';
    details.innerHTML = `
      <div><strong>Title:</strong> <span id="previewTitleVal"></span></div>
      <div class="small muted">Priority: <strong>${parsed.priority}</strong> • Due: <strong>${dueTxt}</strong> • Tags: <strong>${tagsTxt}</strong></div>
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
    setSmartStatus('Asking local Ollama model to parse task… (may take a few seconds on ARM64)');

    try {
      const data = await api('/api/ai/parse', {
        method: 'POST',
        body: JSON.stringify({ text, autoSave })
      });

      if (data.saved && data.task) {
        state.tasks.unshift(data.task);
        state.highlightTaskId = data.task.id;
        populateTagFilter();
        renderBoard();
        els.smartAddInput.value = '';
        setSmartStatus(`Added "${data.task.title}" (${data.task.priority})`, 'success');
        setTimeout(() => setSmartStatus(''), 3000);
      } else if (data.parsed) {
        setSmartStatus('');
        renderSmartPreview(data.parsed);
      }
    } catch (err) {
      setSmartStatus(`${err.message} (You can still use "+ New Task" manually.)`, 'error');
      if (err.code === 'OFFLINE' || err.code === 'TIMEOUT' || err.code === 'MODEL_NOT_FOUND') {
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
          saveToTask: true
        })
      });
      if (data.task) {
        state.tasks = state.tasks.map((t) => (t.id === task.id ? data.task : t));
        state.highlightTaskId = task.id;
        renderBoard();
        showToast(`Added ${data.subtasks.length} subtasks to "${task.title}"`, 'success');
      }
    } catch (err) {
      showToast(err.message, 'error');
      if (err.code === 'OFFLINE' || err.code === 'TIMEOUT' || err.code === 'MODEL_NOT_FOUND') {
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
      <p class="muted">Generating your daily plan with Ollama… Please wait.</p>
      <div class="plan-skeleton" aria-hidden="true">
        <div class="skeleton-line"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
    `;

    try {
      const data = await api('/api/ai/plan', {
        method: 'POST',
        body: JSON.stringify({})
      });
      state.lastPlanText = data.plan || '';
      const focusHtml =
        Array.isArray(data.focus) && data.focus.length > 0
          ? `<div><strong>Top Focus:</strong><ul class="plan-focus-list">${data.focus
              .map((item) => `<li>${escapeHtml(item)}</li>`)
              .join('')}</ul></div>`
          : '';
      els.planBody.innerHTML = `
        <p class="plan-text">${escapeHtml(data.plan)}</p>
        ${focusHtml}
        <p class="small muted">Based on ${data.taskCount} active task(s).</p>
      `;
      els.copyPlanBtn.classList.remove('hidden');
    } catch (err) {
      els.planBody.innerHTML = `<div class="smart-status error">${escapeHtml(err.message)}</div>`;
      if (err.code === 'OFFLINE' || err.code === 'TIMEOUT' || err.code === 'MODEL_NOT_FOUND') {
        showOllamaAlert('Daily Plan unavailable', err.message, err.code !== 'MODEL_NOT_FOUND');
      }
    } finally {
      els.regeneratePlanBtn.disabled = false;
    }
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
    els.healthBadge.addEventListener('click', () => checkHealth(true));
    els.dismissAlertBtn.addEventListener('click', () => els.ollamaAlert.classList.add('hidden'));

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
      state.filters = { q: '', status: 'all', priority: 'all', tag: 'all' };
      els.searchInput.value = '';
      els.filterStatus.value = 'all';
      els.filterPriority.value = 'all';
      els.filterTag.value = 'all';
      renderBoard();
    });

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
  initTheme();
  bindEvents();
  initDragAndDrop();
  loadTasks();
  checkHealth(true);
})();
