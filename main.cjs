const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const OpenAI = require('openai').default ?? require('openai');
const { PlanningWorkflow } = require('./build/domain/planning-workflow.js');
const { extractTripRequirements } = require('./build/domain/intent-extractor.js');

let database;
const planningSessions = new Map();

function apiKeyPath() {
  return path.join(app.getPath('userData'), 'openai-api-key');
}

function readApiKey() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is unavailable on this device');
  const filePath = apiKeyPath();
  if (!fs.existsSync(filePath)) return null;
  return safeStorage.decryptString(fs.readFileSync(filePath));
}

function initializeDatabase() {
  database = new DatabaseSync(path.join(app.getPath('userData'), 'planner.sqlite'));
  database.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      color TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  database.exec(`
    CREATE TABLE IF NOT EXISTS planning_sessions (
      id TEXT PRIMARY KEY,
      project_id INTEGER,
      prompt TEXT NOT NULL,
      state TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  ipcMain.handle('projects:list', () => database.prepare('SELECT id, name, color FROM projects ORDER BY created_at, id').all());
  ipcMain.handle('projects:create', (_event, name, color) => {
    const result = database.prepare('INSERT INTO projects (name, color) VALUES (?, ?)').run(name, color);
    return database.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(result.lastInsertRowid);
  });
  ipcMain.handle('projects:rename', (_event, id, name) => {
    database.prepare('UPDATE projects SET name = ? WHERE id = ?').run(name, id);
    return database.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(id);
  });
  ipcMain.handle('projects:update', (_event, id, name, color) => {
    database.prepare('UPDATE projects SET name = ?, color = ? WHERE id = ?').run(name, color, id);
    return database.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(id);
  });
  ipcMain.handle('projects:delete', (_event, id) => {
    database.prepare('DELETE FROM projects WHERE id = ?').run(id);
  });
  ipcMain.handle('llm:has-key', () => Boolean(readApiKey()));
  ipcMain.handle('llm:set-key', (_event, apiKey) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is unavailable on this device');
    if (!apiKey?.trim()) throw new Error('An OpenAI API key is required');
    fs.writeFileSync(apiKeyPath(), safeStorage.encryptString(apiKey.trim()), { mode: 0o600 });
    return true;
  });
  ipcMain.handle('llm:clear-key', () => {
    const filePath = apiKeyPath();
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });

  const savePlanningSession = (snapshot) => {
    database.prepare(`
      INSERT INTO planning_sessions (id, project_id, prompt, state, snapshot_json)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        project_id = excluded.project_id,
        prompt = excluded.prompt,
        state = excluded.state,
        snapshot_json = excluded.snapshot_json,
        updated_at = CURRENT_TIMESTAMP
    `).run(snapshot.id, snapshot.projectId, snapshot.prompt, snapshot.state, JSON.stringify(snapshot));
  };

  const loadPlanningSession = (sessionId) => {
    const row = database.prepare('SELECT snapshot_json FROM planning_sessions WHERE id = ?').get(sessionId);
    if (!row) return null;
    const workflow = PlanningWorkflow.resume(JSON.parse(row.snapshot_json));
    planningSessions.set(sessionId, workflow);
    return workflow;
  };

  ipcMain.handle('planning:list', () => database.prepare(`
    SELECT id, project_id AS projectId, prompt, state, created_at AS createdAt, updated_at AS updatedAt
    FROM planning_sessions
    ORDER BY updated_at DESC
  `).all());

  ipcMain.handle('planning:start', (_event, { projectId, prompt }) => {
    const workflow = PlanningWorkflow.start({ projectId, prompt });
    planningSessions.set(workflow.session.id, workflow);
    const snapshot = workflow.snapshot();
    savePlanningSession(snapshot);
    return snapshot;
  });
  ipcMain.handle('planning:get', (_event, sessionId) => (planningSessions.get(sessionId) ?? loadPlanningSession(sessionId))?.snapshot() ?? null);
  ipcMain.handle('planning:extract-intent', async (_event, sessionId) => {
    const workflow = planningSessions.get(sessionId) ?? loadPlanningSession(sessionId);
    if (!workflow) throw new Error('Unknown planning session');
    const apiKey = readApiKey();
    if (!apiKey) throw new Error('Add an OpenAI API key before extracting intent');
    const requirements = await extractTripRequirements(new OpenAI({ apiKey }), workflow.session.prompt);
    const snapshot = workflow.recordIntent(requirements);
    savePlanningSession(snapshot);
    return requirements;
  });
  ipcMain.handle('planning:advance', (_event, { sessionId, action, payload }) => {
    const workflow = planningSessions.get(sessionId) ?? loadPlanningSession(sessionId);
    if (!workflow) throw new Error('Unknown planning session');
    const actions = {
      confirmRequirements: () => workflow.confirmRequirements(payload),
      generateStrategies: () => workflow.generateStrategies(),
      retrieveCandidates: () => workflow.retrieveCandidates(),
      generateDrafts: () => workflow.generateDrafts(),
      selectCandidate: () => workflow.selectCandidate(...payload),
      validate: () => workflow.validate(),
      finalize: () => workflow.finalize(),
    };
    if (!actions[action]) throw new Error('Unknown planning action');
    const snapshot = actions[action]();
    savePlanningSession(snapshot);
    return snapshot;
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  window.loadFile(path.join(__dirname, 'dist', 'index.html'));
}

app.whenReady().then(() => {
  initializeDatabase();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  database?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
