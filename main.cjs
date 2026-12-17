const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { app, BrowserWindow, ipcMain } = require('electron');
const { PlanningWorkflow } = require('./build/domain/planning-workflow.js');

let database;
const planningSessions = new Map();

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

  ipcMain.handle('planning:start', (_event, { projectId, prompt }) => {
    const workflow = PlanningWorkflow.start({ projectId, prompt });
    planningSessions.set(workflow.session.id, workflow);
    return workflow.snapshot();
  });
  ipcMain.handle('planning:get', (_event, sessionId) => planningSessions.get(sessionId)?.snapshot() ?? null);
  ipcMain.handle('planning:advance', (_event, { sessionId, action, payload }) => {
    const workflow = planningSessions.get(sessionId);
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
    return actions[action]();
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
