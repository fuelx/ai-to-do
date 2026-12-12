# AI To-Do (Local Kanban + Ollama)

A lightweight, mobile-first local To-Do web application built for Ubuntu in proot on Termux (Android ARM64). Runs with **no database**, **no systemd**, and **no Docker** — just Node.js + Express, a plain `tasks.json` file, and local Ollama AI.

## Project Structure

```text
ai-todo/
├── config.json          # Port, Ollama URL, model name, and timeout settings
├── package.json         # Minimal dependencies: express, cors
├── server.js            # Express API + static file server
├── start.sh             # Launches ollama serve (if needed) and the Node server
├── tasks.json           # Plain JSON file storage for all tasks
├── src/
│   ├── config.js        # Config loader with safe defaults & port >= 1024 check
│   ├── ollama.js        # Ollama HTTP client with AbortController timeouts & JSON extraction
│   ├── storage.js       # Atomic file-backed storage with write queue
│   └── validators.js    # Strict validation for tasks and AI JSON outputs
└── public/
    ├── index.html       # Single-page mobile-first Kanban UI
    ├── styles.css       # Light/dark theme, card design, smooth animations
    └── app.js           # Vanilla JS state, drag-and-drop, AI actions, import/export
```

## Features

- **Task CRUD**: Add, edit, complete, delete, set due date/time, priority (`low`, `medium`, `high`), tags, and subtasks.
- **Kanban Board**: `Todo`, `Doing`, and `Done` columns with HTML5 drag-and-drop plus mobile-friendly `←` / `→` move buttons.
- **Dark / Light Theme**: Toggle persisted in `localStorage` with `prefers-color-scheme` support.
- **Local AI via Ollama (`llama3.2:1b`)**:
  - **Smart Add**: Parse natural language (e.g., `"call mom tomorrow 5pm"`) into strict validated JSON (`title`, `due`, `priority`, `tags`).
  - **Break Down**: Split any task into concrete subtasks saved directly onto the card.
  - **Daily Plan**: Summarize today's / active tasks into a concise plan and top focus list.
- **Search & Filter**: Filter by text query, tag, priority, and status.
- **Export & Import**: Download or import `.json` backups and `.txt` checklists.
- **Resilient Ollama Handling**: Live `/api/health` badge, configurable request timeouts, and clear UI messages when Ollama is slow, offline, or missing the model.

## Configuration (`config.json`)

```json
{
  "port": 3000,
  "host": "0.0.0.0",
  "ollamaUrl": "http://localhost:11434",
  "model": "llama3.2:1b",
  "aiTimeoutMs": 45000,
  "healthTimeoutMs": 3000,
  "tasksFile": "./tasks.json"
}
```

Environment variables `PORT`, `HOST`, `OLLAMA_URL`, `OLLAMA_MODEL`, and `AI_TIMEOUT_MS` override `config.json`.

## Setup & Run Steps

1. **Install dependencies** (inside `ai-todo`):
   ```bash
   cd ~/ai-todo
   npm install
   ```
   *(If `npm` hits a cache rename error in proot on Termux, use `npm install --maxsockets=1` or install with `--no-audit --no-fund`.)*

2. **Pull the AI model** (first time only, requires internet):
   ```bash
   ollama serve &
   ollama pull llama3.2:1b
   ```

3. **Activate all APIs & launch the Android app (single command)**:
   ```bash
   ai-todo
   ```
   *(Or run `/root/ai-todo/activate-app.sh` directly — it starts Ollama if needed, launches the Express server in the background via `setsid`/`nohup`, verifies `/api/health`, `/api/tasks`, and `/`, and automatically opens the **AI To-Do** Android app via `am start --user 0`.)*

   Management subcommands:
   ```bash
   ai-todo status       # Check server, Ollama, and model status
   ai-todo open         # Bring the AI To-Do Android app to the front
   ai-todo --no-launch  # Start APIs without opening the Android app
   ai-todo restart      # Restart the Node API server and reopen the app
   ai-todo stop         # Stop the Node API server (add --all to also stop Ollama)
   ai-todo logs         # Tail server.log and ollama.log
   ai-todo -f           # Run in foreground
   ```
   *(You can still run `./start.sh` if you prefer foreground mode with cleanup on Ctrl+C.)*

## Android Companion App (`android-app/`)

A lightweight native Android WebView wrapper (`com.local.aitodo`) is included in `android-app/` with:
- Native toolbar (`Notify`, `Reload`, `Setup`) and offline retry overlay
- Background task due/overdue notifications (`AlarmManager` polling `/api/tasks` every 15 minutes + `BootReceiver`)
- `AndroidBridge.saveExportFile` so `.json` / `.txt` exports save directly to Android **Downloads**
- File chooser support for importing `.json` / `.txt` backups

### Build & Install the APK

1. **Build and sign the APK** (uses Termux `aapt2`, OpenJDK `javac`, and Android SDK `34` `d8.jar` + `apksigner.jar`):
   ```bash
   cd ~/ai-todo/android-app
   ./build-apk.sh
   ```
   This outputs the signed APK to:
   - `android-app/ai-todo.apk`
   - `android-app/build/ai-todo.apk`
   - `/data/data/com.termux/files/home/storage/downloads/ai-todo.apk` (Android Downloads folder)

2. **Install on Android**:
   - Open your Android **Files / Downloads** app and tap `ai-todo.apk` (or run `termux-open /data/data/com.termux/files/home/storage/downloads/ai-todo.apk` from Termux) and allow installation from unknown sources if prompted.

3. **Connect the App**:
   - Keep `./start.sh` running in Termux/proot.
   - Open **AI To-Do** on Android, grant notification permission when prompted, and tap **Setup** in the top bar if you need to change the server URL (default `http://localhost:3000`), notification lead time (default `60` minutes), or test notifications.

## API Endpoints

- `GET /api/health` — Checks server status, Ollama reachability, and configured model availability
- `GET /api/tasks` — List tasks (supports `?q=`, `?tag=`, `?priority=`, `?status=`)
- `POST /api/tasks` — Create a validated task
- `PUT /api/tasks/:id` — Update a task
- `DELETE /api/tasks/:id` — Delete a task
- `POST /api/tasks/import` — Bulk import validated tasks (`merge` or `replace`)
- `POST /api/ai/parse` — Parse natural language into strict JSON (`{ text, autoSave }`)
- `POST /api/ai/breakdown` — Generate subtasks (`{ taskId, saveToTask }`)
- `POST /api/ai/plan` — Summarize today's open tasks into a daily plan

## Short Test Checklist

- [ ] **Health check**: `GET /api/health` returns `ok: true` and reflects Ollama online/offline & model status.
- [ ] **CRUD**: Create a task with due date, priority, and tags; edit it; toggle complete; delete it; confirm persistence in `tasks.json`.
- [ ] **Kanban & Drag/Drop**: Move cards between `Todo`, `Doing`, and `Done` via drag-and-drop and `←`/`→` buttons.
- [ ] **Search & Filters**: Filter by keyword, tag chip/dropdown, priority, and status; reset filters.
- [ ] **Theme**: Toggle light/dark theme and reload page to confirm persistence.
- [ ] **Export / Import**: Export `.json` and `.txt`; import both back (merge/replace) and verify tasks load cleanly.
- [ ] **AI Actions & Resilience**:
  - Test `/api/ai/parse` (`"call mom tomorrow 5pm"`), `/api/ai/breakdown`, and `/api/ai/plan`.
  - Verify clear timeout/offline UI banner when Ollama is stopped or model is not pulled.
