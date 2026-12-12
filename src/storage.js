const fs = require('fs/promises');
const path = require('path');

class TaskStorage {
  constructor(filePath) {
    this.filePath = filePath;
    this.queue = Promise.resolve();
  }

  async ensureFile() {
    try {
      await fs.access(this.filePath);
    } catch {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(this.filePath, '[]\n', 'utf8');
    }
  }

  async readTasks() {
    await this.ensureFile();
    const raw = await fs.readFile(this.filePath, 'utf8');
    if (!raw.trim()) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) {
      throw new Error('tasks.json must contain a JSON array');
    }
    return data;
  }

  async writeTasks(tasks) {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    await fs.writeFile(tmpPath, `${JSON.stringify(tasks, null, 2)}\n`, 'utf8');
    await fs.rename(tmpPath, this.filePath);
  }

  withLock(fn) {
    const next = this.queue.then(() => fn());
    this.queue = next.catch(() => {});
    return next;
  }

  async getAll() {
    return this.withLock(() => this.readTasks());
  }

  async create(task) {
    return this.withLock(async () => {
      const tasks = await this.readTasks();
      tasks.unshift(task);
      await this.writeTasks(tasks);
      return task;
    });
  }

  async update(id, updater) {
    return this.withLock(async () => {
      const tasks = await this.readTasks();
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx === -1) return { notFound: true };

      const result = updater(tasks[idx]);
      if (result.error) return { error: result.error };

      tasks[idx] = result.task;
      await this.writeTasks(tasks);
      return { task: result.task };
    });
  }

  async remove(id) {
    return this.withLock(async () => {
      const tasks = await this.readTasks();
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx === -1) return null;

      const [deleted] = tasks.splice(idx, 1);
      await this.writeTasks(tasks);
      return deleted;
    });
  }

  async replaceOrMerge(incomingTasks, mode = 'merge') {
    return this.withLock(async () => {
      if (mode === 'replace') {
        await this.writeTasks(incomingTasks);
        return incomingTasks;
      }

      const existing = await this.readTasks();
      const byId = new Map(existing.map((t) => [t.id, t]));
      for (const task of incomingTasks) {
        byId.set(task.id, task);
      }
      const merged = Array.from(byId.values());
      await this.writeTasks(merged);
      return merged;
    });
  }

  async removeWhere(predicate) {
    return this.withLock(async () => {
      const tasks = await this.readTasks();
      const removed = [];
      const kept = [];
      for (const t of tasks) {
        if (predicate(t)) removed.push(t);
        else kept.push(t);
      }
      if (removed.length > 0) {
        await this.writeTasks(kept);
      }
      return { removed, kept };
    });
  }

  async prependAll(items) {
    return this.withLock(async () => {
      const existing = await this.readTasks();
      const updated = [...items, ...existing];
      await this.writeTasks(updated);
      return updated;
    });
  }
}

module.exports = { TaskStorage };
