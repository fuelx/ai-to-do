const express = require('express');
const cors = require('cors');
const path = require('path');

const { loadConfig, ROOT_DIR } = require('./src/config');
const { TaskStorage } = require('./src/storage');
const { OllamaClient, OllamaError } = require('./src/ollama');
const { GeminiClient } = require('./src/gemini');
const { AiRouter } = require('./src/ai');
const {
  computeNextDueDate,
  validateNewTask,
  validateTaskUpdate,
  validateAiParsedTask,
  validateAiBreakdown,
  validateAiPlan,
  validateAiNextTask
} = require('./src/validators');

const config = loadConfig();
const storage = new TaskStorage(config.tasksPath);
const archiveStorage = new TaskStorage(config.archivePath);
const ollama = new OllamaClient(config);
const gemini = new GeminiClient(config);
const aiRouter = new AiRouter({ config, ollamaClient: ollama, geminiClient: gemini });

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(ROOT_DIR, 'public')));

function formatLocalContextDate() {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const tomorrowStr = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
  const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  return { dateStr, tomorrowStr, timeStr, weekday };
}

function handleRouteError(res, err) {
  if (err instanceof OllamaError) {
    return res.status(err.status).json({
      error: err.message,
      code: err.code
    });
  }
  console.error('[server] Unexpected error:', err);
  return res.status(500).json({
    error: 'Internal server error.',
    code: 'INTERNAL_ERROR'
  });
}

function getGeminiOverrides(req) {
  const apiKey = req.get('x-gemini-api-key');
  const model = req.get('x-gemini-model');
  return {
    geminiKeyOverride: typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : undefined,
    geminiModelOverride: typeof model === 'string' && model.trim() ? model.trim() : undefined
  };
}

// Health check (checks active AI provider, Gemini config/reachability, and Ollama)
app.get('/api/health', async (req, res) => {
  try {
    const requestedProvider = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const aiHealth = await aiRouter.checkHealth(requestedProvider, getGeminiOverrides(req));
    res.json({
      ok: true,
      server: 'running',
      port: config.port,
      ollamaUrl: config.ollamaUrl,
      aiTimeoutMs: config.aiTimeoutMs,
      ollamaTimeoutMs: config.ollamaTimeoutMs,
      ...aiHealth
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// List available Gemini models for the supplied/configured key
app.get('/api/ai/gemini/models', async (req, res) => {
  try {
    const { geminiKeyOverride } = getGeminiOverrides(req);
    const models = await gemini.listModels(geminiKeyOverride);
    res.json({ models });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// List tasks with optional filters: ?q=...&tag=...&priority=...&status=...
app.get('/api/tasks', async (req, res) => {
  try {
    const tasks = await storage.getAll();
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';
    const priority =
      typeof req.query.priority === 'string' ? req.query.priority.trim().toLowerCase() : '';
    const status =
      typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';

    const filtered = tasks.filter((task) => {
      if (status && status !== 'all' && task.status !== status) return false;
      if (priority && priority !== 'all' && task.priority !== priority) return false;
      if (tag && tag !== 'all' && !(task.tags || []).includes(tag)) return false;
      if (q) {
        const haystack = [
          task.title,
          task.description || '',
          ...(task.tags || []),
          ...(task.subtasks || []).map((s) => s.title)
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    res.json(filtered);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Create a task
app.post('/api/tasks', async (req, res) => {
  try {
    const { task, error } = validateNewTask(req.body);
    if (error) {
      return res.status(400).json({ error, code: 'VALIDATION_ERROR' });
    }
    const created = await storage.create(task);
    res.status(201).json(created);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Bulk import tasks (JSON or parsed TXT converted on client)
app.post('/api/tasks/import', async (req, res) => {
  try {
    const body = req.body;
    if (!body || !Array.isArray(body.tasks)) {
      return res.status(400).json({
        error: 'Request body must include a "tasks" array.',
        code: 'VALIDATION_ERROR'
      });
    }

    const mode = body.mode === 'replace' ? 'replace' : 'merge';
    const validatedTasks = [];
    for (let i = 0; i < body.tasks.length; i += 1) {
      const { task, error } = validateNewTask(body.tasks[i]);
      if (error) {
        return res.status(400).json({
          error: `Invalid task at index ${i}: ${error}`,
          code: 'VALIDATION_ERROR'
        });
      }
      validatedTasks.push(task);
    }

    const saved = await storage.replaceOrMerge(validatedTasks, mode);
    res.status(200).json({
      importedCount: validatedTasks.length,
      totalCount: saved.length,
      mode,
      tasks: saved
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Update a task (auto-spawns next occurrence when completing a recurring task)
app.put('/api/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    let previousStatus = null;
    const result = await storage.update(id, (existing) => {
      previousStatus = existing.status;
      return validateTaskUpdate(existing, req.body);
    });
    if (result.notFound) {
      return res.status(404).json({ error: 'Task not found.', code: 'NOT_FOUND' });
    }
    if (result.error) {
      return res.status(400).json({ error: result.error, code: 'VALIDATION_ERROR' });
    }

    let nextRecurringTask = null;
    if (previousStatus !== 'done' && result.task.status === 'done' && result.task.recurrence) {
      const nextDue = computeNextDueDate(result.task.due, result.task.recurrence);
      const resetSubtasks = (result.task.subtasks || []).map((s) => ({
        title: s.title,
        done: false
      }));
      const nextValidated = validateNewTask({
        title: result.task.title,
        description: result.task.description,
        status: 'todo',
        priority: result.task.priority,
        due: nextDue,
        recurrence: result.task.recurrence,
        tags: result.task.tags,
        subtasks: resetSubtasks
      });
      if (!nextValidated.error) {
        nextRecurringTask = await storage.create(nextValidated.task);
      }
    }

    if (nextRecurringTask) {
      return res.json({ ...result.task, nextRecurringTask });
    }
    return res.json(result.task);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Archive completed tasks
app.post('/api/tasks/archive', async (_req, res) => {
  try {
    const { removed, kept } = await storage.removeWhere((t) => t.status === 'done');
    if (removed.length > 0) {
      const archivedAt = new Date().toISOString();
      const stamped = removed.map((t) => ({ ...t, archivedAt }));
      await archiveStorage.prependAll(stamped);
    }
    res.json({
      archivedCount: removed.length,
      tasks: kept
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/archive', async (_req, res) => {
  try {
    const archived = await archiveStorage.getAll();
    res.json(archived);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/archive/:id/restore', async (req, res) => {
  try {
    const removed = await archiveStorage.remove(req.params.id);
    if (!removed) {
      return res.status(404).json({ error: 'Archived task not found.', code: 'NOT_FOUND' });
    }
    const { archivedAt, ...clean } = removed;
    const validated = validateNewTask({ ...clean, status: 'todo' });
    if (validated.error) {
      return res.status(400).json({ error: validated.error, code: 'VALIDATION_ERROR' });
    }
    const restored = await storage.create(validated.task);
    res.json({ restored });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/archive/:id', async (req, res) => {
  try {
    const deleted = await archiveStorage.remove(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Archived task not found.', code: 'NOT_FOUND' });
    }
    res.json({ deleted });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Delete a task
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const deleted = await storage.remove(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Task not found.', code: 'NOT_FOUND' });
    }
    res.json({ deleted });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// AI: Smart Add (parse natural language sentence into strict JSON task)
app.post('/api/ai/parse', async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({
        error: 'Please enter a task description to parse.',
        code: 'VALIDATION_ERROR'
      });
    }
    if (text.length > 500) {
      return res.status(400).json({
        error: 'Input text must be 500 characters or fewer.',
        code: 'VALIDATION_ERROR'
      });
    }

    const { dateStr, tomorrowStr, timeStr, weekday } = formatLocalContextDate();
    const system = [
      'You are a strict JSON task parser.',
      `Today is ${dateStr} (${weekday}), tomorrow is ${tomorrowStr}, current time is ${timeStr}.`,
      'Extract a concise task object from the user sentence.',
      'Return ONLY a JSON object matching this schema:',
      '{"title": string, "due": string|null, "priority": "low"|"medium"|"high", "recurrence": "daily"|"weekly"|"monthly"|null, "tags": string[]}',
      'Rules:',
      '- "title": short clean action title without the date/time/recurrence phrase.',
      `- "due": convert relative dates using today=${dateStr} and tomorrow=${tomorrowStr} in 24h "YYYY-MM-DDTHH:mm" or "YYYY-MM-DD" format; null if no date/time is mentioned.`,
      '- "priority": "high" for urgent/important/ASAP, "low" for casual/someday, otherwise "medium".',
      '- "recurrence": "daily", "weekly", or "monthly" if user says every day/week/month, otherwise null.',
      '- "tags": 0 to 3 short lowercase single-word tags relevant to the task.',
      `Example: "call mom tomorrow 5pm" -> {"title":"Call mom","due":"${tomorrowStr}T17:00","priority":"medium","recurrence":null,"tags":["family"]}`
    ].join('\n');

    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        due: { type: ['string', 'null'] },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        recurrence: { type: ['string', 'null'] },
        tags: { type: 'array', items: { type: 'string' } }
      },
      required: ['title', 'due', 'priority', 'recurrence', 'tags'],
      additionalProperties: false
    };

    const requestedProvider = typeof req.body?.provider === 'string' ? req.body.provider : undefined;
    const { data: rawAi, provider: usedProvider, model: usedModel } = await aiRouter.generateStrictJson({
      system,
      prompt: `Parse this task: "${text}"`,
      schema,
      provider: requestedProvider,
      ...getGeminiOverrides(req)
    });

    const { parsed, error } = validateAiParsedTask(rawAi);
    if (error) {
      return res.status(502).json({
        error: `AI returned invalid task data: ${error}`,
        code: 'AI_VALIDATION_ERROR'
      });
    }

    const autoSave = Boolean(req.body?.autoSave);
    if (autoSave) {
      const validated = validateNewTask({
        title: parsed.title,
        due: parsed.due,
        priority: parsed.priority,
        recurrence: parsed.recurrence,
        tags: parsed.tags,
        description: parsed.description,
        status: 'todo'
      });
      if (validated.error) {
        return res.status(502).json({
          error: `Parsed task failed validation before saving: ${validated.error}`,
          code: 'AI_VALIDATION_ERROR'
        });
      }
      const created = await storage.create(validated.task);
      return res.status(201).json({
        parsed,
        task: created,
        saved: true,
        provider: usedProvider,
        model: usedModel
      });
    }

    return res.json({ parsed, saved: false, provider: usedProvider, model: usedModel });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// AI: Break down a task into actionable subtasks
app.post('/api/ai/breakdown', async (req, res) => {
  try {
    const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId.trim() : '';
    let title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    let description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    let targetTask = null;
    if (taskId) {
      const tasks = await storage.getAll();
      targetTask = tasks.find((t) => t.id === taskId) || null;
      if (!targetTask) {
        return res.status(404).json({ error: 'Task not found.', code: 'NOT_FOUND' });
      }
      if (!title) title = targetTask.title;
      if (!description) description = targetTask.description || '';
    }

    if (!title) {
      return res.status(400).json({
        error: 'Provide a taskId or non-empty task title to break down.',
        code: 'VALIDATION_ERROR'
      });
    }

    const system = [
      'You are a strict JSON task breakdown assistant.',
      'Split the given task into 3 to 5 concrete, short, actionable subtasks.',
      'Return ONLY a JSON object matching:',
      '{"subtasks": [{"title": string, "priority": "low"|"medium"|"high"}]}'
    ].join('\n');

    const schema = {
      type: 'object',
      properties: {
        subtasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              priority: { type: 'string', enum: ['low', 'medium', 'high'] }
            },
            required: ['title', 'priority'],
            additionalProperties: false
          }
        }
      },
      required: ['subtasks'],
      additionalProperties: false
    };

    const userPrompt = description
      ? `Task: ${title}\nDetails: ${description}`
      : `Task: ${title}`;

    const requestedProvider = typeof req.body?.provider === 'string' ? req.body.provider : undefined;
    const { data: rawAi, provider: usedProvider, model: usedModel } = await aiRouter.generateStrictJson({
      system,
      prompt: userPrompt,
      schema,
      provider: requestedProvider,
      ...getGeminiOverrides(req)
    });

    const { subtasks, error } = validateAiBreakdown(rawAi);
    if (error) {
      return res.status(502).json({
        error: `AI returned invalid subtasks: ${error}`,
        code: 'AI_VALIDATION_ERROR'
      });
    }

    const saveToTask = Boolean(req.body?.saveToTask);
    if (saveToTask && targetTask) {
      const mergedSubtasks = [...(targetTask.subtasks || []), ...subtasks].slice(0, 20);
      const updated = await storage.update(targetTask.id, (existing) =>
        validateTaskUpdate(existing, { subtasks: mergedSubtasks })
      );
      if (updated.error) {
        return res.status(400).json({ error: updated.error, code: 'VALIDATION_ERROR' });
      }
      return res.json({ subtasks, task: updated.task, saved: true, provider: usedProvider, model: usedModel });
    }

    return res.json({ subtasks, saved: false, provider: usedProvider, model: usedModel });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// AI: Daily plan summary of today's / active tasks
app.post('/api/ai/plan', async (req, res) => {
  try {
    const { dateStr, weekday } = formatLocalContextDate();
    const allTasks = await storage.getAll();
    const openTasks = allTasks.filter((t) => t.status !== 'done');

    if (openTasks.length === 0) {
      return res.json({
        plan: 'You have no open tasks right now. Add a task or enjoy a clear day!',
        focus: [],
        taskCount: 0,
        generatedAt: new Date().toISOString()
      });
    }

    const todaysTasks = openTasks.filter(
      (t) =>
        t.status === 'doing' ||
        t.priority === 'high' ||
        (t.due && t.due.slice(0, 10) <= dateStr)
    );
    const relevant = (todaysTasks.length > 0 ? todaysTasks : openTasks).slice(0, 15);

    const taskLines = relevant
      .map((t, i) => {
        const duePart = t.due ? `due ${t.due}` : 'no due date';
        const tagsPart = t.tags?.length ? `tags: ${t.tags.join(',')}` : '';
        return `${i + 1}. [${t.status}/${t.priority}] ${t.title} (${duePart}${tagsPart ? `; ${tagsPart}` : ''})`;
      })
      .join('\n');

    const system = [
      'You are a concise personal productivity planner.',
      `Today is ${dateStr} (${weekday}).`,
      'Use ONLY the tasks listed by the user. Never invent tasks not in the list.',
      'Write a practical 2-4 sentence daily summary in "plan", and list up to 3 exact task titles from the user list in "focus".',
      'Return ONLY a JSON object matching:',
      '{"plan": string, "focus": string[]}'
    ].join('\n');

    const schema = {
      type: 'object',
      properties: {
        plan: { type: 'string' },
        focus: { type: 'array', items: { type: 'string' } }
      },
      required: ['plan', 'focus'],
      additionalProperties: false
    };

    const requestedProvider = typeof req.body?.provider === 'string' ? req.body.provider : undefined;
    const { data: rawAi, provider: usedProvider, model: usedModel } = await aiRouter.generateStrictJson({
      system,
      prompt: `Here are my tasks for today:\n${taskLines}`,
      schema,
      provider: requestedProvider,
      ...getGeminiOverrides(req)
    });

    const { result, error } = validateAiPlan(rawAi);
    if (error) {
      return res.status(502).json({
        error: `AI returned invalid plan data: ${error}`,
        code: 'AI_VALIDATION_ERROR'
      });
    }

    return res.json({
      plan: result.plan,
      focus: result.focus,
      taskCount: relevant.length,
      provider: usedProvider,
      model: usedModel,
      generatedAt: new Date().toISOString()
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// AI: Pick the single best open task to focus on right now
app.post('/api/ai/next', async (req, res) => {
  try {
    const { dateStr, timeStr, weekday } = formatLocalContextDate();
    const allTasks = await storage.getAll();
    const openTasks = allTasks.filter((t) => t.status !== 'done').slice(0, 20);

    if (openTasks.length === 0) {
      return res.json({
        task: null,
        reason: 'All tasks are done! Nothing pending right now.'
      });
    }

    const validIds = new Set(openTasks.map((t) => t.id));
    const lines = openTasks
      .map((t) => {
        const due = t.due || 'none';
        return `- id="${t.id}" | status=${t.status} | priority=${t.priority} | due=${due} | title="${t.title}"`;
      })
      .join('\n');

    const system = [
      'You pick the single best task for the user to work on right now.',
      `Current time: ${dateStr} ${timeStr} (${weekday}).`,
      'Prioritize overdue/due-soon tasks, high priority, and tasks already in "doing".',
      'Return ONLY a JSON object matching: {"taskId": string, "reason": string}',
      'taskId MUST be one of the exact id values from the task list. Keep reason under 25 words.'
    ].join('\n');

    const schema = {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        reason: { type: 'string' }
      },
      required: ['taskId', 'reason'],
      additionalProperties: false
    };

    const requestedProvider = typeof req.body?.provider === 'string' ? req.body.provider : undefined;
    const { data: rawAi, provider: usedProvider, model: usedModel } = await aiRouter.generateStrictJson({
      system,
      prompt: `Pick the best next task from:\n${lines}`,
      schema,
      provider: requestedProvider,
      ...getGeminiOverrides(req)
    });

    const { result, error } = validateAiNextTask(rawAi, validIds);
    if (error) {
      return res.status(502).json({
        error: `AI returned invalid selection: ${error}`,
        code: 'AI_VALIDATION_ERROR'
      });
    }

    const picked = openTasks.find((t) => t.id === result.taskId) || openTasks[0];
    return res.json({
      task: picked,
      reason: result.reason,
      provider: usedProvider,
      model: usedModel
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Fallback for SPA root
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  }
  return res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(config.port, config.host, () => {
    console.log(`[ai-todo] Server listening on http://${config.host}:${config.port}`);
    console.log(`[ai-todo] AI Provider: ${aiRouter.resolveProvider()} (Gemini configured: ${gemini.isConfigured()}, Ollama: ${config.ollamaUrl})`);
  });
}

module.exports = { app, config, storage, archiveStorage, ollama, gemini, aiRouter };
