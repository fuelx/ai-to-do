const crypto = require('crypto');

const VALID_STATUSES = new Set(['todo', 'doing', 'done']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
const VALID_RECURRENCES = new Set(['daily', 'weekly', 'monthly']);

function normalizeRecurrence(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (!v || v === 'none' || v === 'null') return null;
  if (VALID_RECURRENCES.has(v)) return v;
  if (v === 'day' || v === 'every day' || v === 'everyday') return 'daily';
  if (v === 'week' || v === 'every week') return 'weekly';
  if (v === 'month' || v === 'every month') return 'monthly';
  return null;
}

function computeNextDueDate(dueStr, recurrence) {
  const rec = normalizeRecurrence(recurrence);
  if (!rec) return null;

  let baseDate;
  let timePart = '';
  if (typeof dueStr === 'string' && dueStr.trim()) {
    const datePart = dueStr.slice(0, 10);
    timePart = dueStr.length > 10 ? dueStr.slice(11, 16) : '';
    const [y, m, d] = datePart.split('-').map(Number);
    baseDate = new Date(y, m - 1, d);
  } else {
    const now = new Date();
    baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  if (Number.isNaN(baseDate.getTime())) return null;

  if (rec === 'daily') {
    baseDate.setDate(baseDate.getDate() + 1);
  } else if (rec === 'weekly') {
    baseDate.setDate(baseDate.getDate() + 7);
  } else if (rec === 'monthly') {
    const origDay = baseDate.getDate();
    baseDate.setMonth(baseDate.getMonth() + 1);
    if (baseDate.getDate() !== origDay) {
      baseDate.setDate(0);
    }
  }

  const pad = (n) => String(n).padStart(2, '0');
  const nextDate = `${baseDate.getFullYear()}-${pad(baseDate.getMonth() + 1)}-${pad(baseDate.getDate())}`;
  return timePart ? `${nextDate}T${timePart}` : nextDate;
}

function normalizePriority(value, fallback = 'medium') {
  if (typeof value !== 'string') return fallback;
  const v = value.trim().toLowerCase();
  if (VALID_PRIORITIES.has(v)) return v;
  if (v === 'urgent' || v === 'critical' || v === 'p1') return 'high';
  if (v === 'normal' || v === 'med' || v === 'p2') return 'medium';
  if (v === 'minor' || v === 'p3') return 'low';
  return fallback;
}

function normalizeStatus(value, fallback = 'todo') {
  if (typeof value !== 'string') return fallback;
  const v = value.trim().toLowerCase();
  if (VALID_STATUSES.has(v)) return v;
  if (v === 'in_progress' || v === 'in-progress' || v === 'progress') return 'doing';
  if (v === 'completed' || v === 'complete') return 'done';
  return fallback;
}

function normalizeDueDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'none') {
    return null;
  }

  // Accept YYYY-MM-DD or YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
  const isoDateMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?$/);
  if (isoDateMatch) {
    const datePart = isoDateMatch[1];
    const timePart = isoDateMatch[2];
    const parsed = new Date(timePart ? `${datePart}T${timePart}:00` : `${datePart}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return null;
    return timePart ? `${datePart}T${timePart}` : datePart;
  }

  // Fallback parse for valid ISO timestamps
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 16);
}

function normalizeTags(value) {
  let list = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === 'string') {
    list = value.split(',');
  } else {
    return [];
  }

  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/^#/, '').toLowerCase().slice(0, 24);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
    if (out.length >= 10) break;
  }
  return out;
}

function normalizeSubtasks(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    if (typeof item === 'string') {
      const title = item.trim().slice(0, 200);
      if (title) {
        out.push({
          id: crypto.randomUUID(),
          title,
          done: false
        });
      }
    } else if (item && typeof item === 'object') {
      const title = typeof item.title === 'string' ? item.title.trim().slice(0, 200) : '';
      if (title) {
        out.push({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          title,
          done: Boolean(item.done)
        });
      }
    }
    if (out.length >= 20) break;
  }
  return out;
}

function validateNewTask(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    return { error: 'Task title is required and must be a non-empty string.' };
  }
  if (title.length > 200) {
    return { error: 'Task title must be 200 characters or fewer.' };
  }

  const description =
    typeof input.description === 'string' ? input.description.trim().slice(0, 2000) : '';

  const status = input.status !== undefined ? normalizeStatus(input.status, null) : 'todo';
  if (!status) {
    return { error: 'Invalid status. Must be one of: todo, doing, done.' };
  }

  const priority =
    input.priority !== undefined ? normalizePriority(input.priority, null) : 'medium';
  if (!priority) {
    return { error: 'Invalid priority. Must be one of: low, medium, high.' };
  }

  const due = normalizeDueDate(input.due);
  if (input.due !== undefined && input.due !== null && input.due !== '' && due === null) {
    return { error: 'Invalid due date format. Use YYYY-MM-DD or YYYY-MM-DDTHH:mm.' };
  }

  const recurrence = normalizeRecurrence(input.recurrence);
  if (input.recurrence !== undefined && input.recurrence !== null && input.recurrence !== '' && input.recurrence !== 'none' && recurrence === null) {
    return { error: 'Invalid recurrence. Must be one of: daily, weekly, monthly.' };
  }

  const now = new Date().toISOString();
  const task = {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : crypto.randomUUID(),
    title,
    description,
    status,
    priority,
    due,
    recurrence,
    tags: normalizeTags(input.tags),
    subtasks: normalizeSubtasks(input.subtasks),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : now,
    updatedAt: now
  };

  return { task };
}

function validateTaskUpdate(existing, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const updated = { ...existing };

  if (patch.title !== undefined) {
    const title = typeof patch.title === 'string' ? patch.title.trim() : '';
    if (!title) {
      return { error: 'Task title must be a non-empty string.' };
    }
    if (title.length > 200) {
      return { error: 'Task title must be 200 characters or fewer.' };
    }
    updated.title = title;
  }

  if (patch.description !== undefined) {
    if (typeof patch.description !== 'string') {
      return { error: 'Description must be a string.' };
    }
    updated.description = patch.description.trim().slice(0, 2000);
  }

  if (patch.status !== undefined) {
    const status = normalizeStatus(patch.status, null);
    if (!status) {
      return { error: 'Invalid status. Must be one of: todo, doing, done.' };
    }
    updated.status = status;
  }

  if (patch.priority !== undefined) {
    const priority = normalizePriority(patch.priority, null);
    if (!priority) {
      return { error: 'Invalid priority. Must be one of: low, medium, high.' };
    }
    updated.priority = priority;
  }

  if (patch.due !== undefined) {
    const due = normalizeDueDate(patch.due);
    if (patch.due !== null && patch.due !== '' && due === null) {
      return { error: 'Invalid due date format. Use YYYY-MM-DD or YYYY-MM-DDTHH:mm.' };
    }
    updated.due = due;
  }

  if (patch.recurrence !== undefined) {
    const rec = normalizeRecurrence(patch.recurrence);
    if (patch.recurrence !== null && patch.recurrence !== '' && patch.recurrence !== 'none' && rec === null) {
      return { error: 'Invalid recurrence. Must be one of: daily, weekly, monthly.' };
    }
    updated.recurrence = rec;
  }

  if (patch.tags !== undefined) {
    updated.tags = normalizeTags(patch.tags);
  }

  if (patch.subtasks !== undefined) {
    if (!Array.isArray(patch.subtasks)) {
      return { error: 'Subtasks must be an array.' };
    }
    updated.subtasks = normalizeSubtasks(patch.subtasks);
  }

  updated.updatedAt = new Date().toISOString();
  return { task: updated };
}

function validateAiParsedTask(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { error: 'AI output is not a JSON object.' };
  }

  const title = typeof rawObj.title === 'string' ? rawObj.title.trim().slice(0, 200) : '';
  if (!title) {
    return { error: 'AI output missing a valid non-empty "title" field.' };
  }

  const priority = normalizePriority(rawObj.priority, 'medium');
  const due = normalizeDueDate(rawObj.due);
  const recurrence = normalizeRecurrence(rawObj.recurrence);
  const tags = normalizeTags(rawObj.tags);
  const description =
    typeof rawObj.description === 'string' ? rawObj.description.trim().slice(0, 500) : '';

  return {
    parsed: {
      title,
      due,
      priority,
      recurrence,
      tags,
      description
    }
  };
}

function validateAiBreakdown(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') {
    return { error: 'AI breakdown output is not a JSON object.' };
  }

  const rawList = Array.isArray(rawObj)
    ? rawObj
    : Array.isArray(rawObj.subtasks)
      ? rawObj.subtasks
      : null;

  if (!rawList || rawList.length === 0) {
    return { error: 'AI output missing a non-empty "subtasks" array.' };
  }

  const subtasks = [];
  for (const item of rawList) {
    let title = '';
    let priority = 'medium';
    if (typeof item === 'string') {
      title = item.trim();
    } else if (item && typeof item === 'object') {
      title = typeof item.title === 'string' ? item.title.trim() : '';
      priority = normalizePriority(item.priority, 'medium');
    }
    if (title) {
      subtasks.push({
        id: crypto.randomUUID(),
        title: title.slice(0, 160),
        priority,
        done: false
      });
    }
    if (subtasks.length >= 8) break;
  }

  if (subtasks.length === 0) {
    return { error: 'AI returned no valid subtask titles.' };
  }

  return { subtasks };
}

function validateAiPlan(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { error: 'AI plan output is not a JSON object.' };
  }

  const plan = typeof rawObj.plan === 'string' ? rawObj.plan.trim() : '';
  if (!plan) {
    return { error: 'AI output missing a non-empty "plan" text field.' };
  }

  const focus = Array.isArray(rawObj.focus)
    ? rawObj.focus
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim().slice(0, 160))
        .slice(0, 5)
    : [];

  return {
    result: {
      plan: plan.slice(0, 2000),
      focus
    }
  };
}

function validateAiNextTask(rawObj, validTaskIds) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { error: 'AI next-task output is not a JSON object.' };
  }

  const taskId = typeof rawObj.taskId === 'string' ? rawObj.taskId.trim() : '';
  if (!taskId || (validTaskIds && !validTaskIds.has(taskId))) {
    return { error: 'AI did not select a valid open task ID.' };
  }

  const reason = typeof rawObj.reason === 'string' ? rawObj.reason.trim().slice(0, 400) : '';
  return {
    result: {
      taskId,
      reason: reason || 'Best next task based on priority and due date.'
    }
  };
}

module.exports = {
  VALID_STATUSES,
  VALID_PRIORITIES,
  VALID_RECURRENCES,
  normalizePriority,
  normalizeStatus,
  normalizeDueDate,
  normalizeRecurrence,
  computeNextDueDate,
  normalizeTags,
  validateNewTask,
  validateTaskUpdate,
  validateAiParsedTask,
  validateAiBreakdown,
  validateAiPlan,
  validateAiNextTask
};
