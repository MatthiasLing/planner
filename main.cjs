const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { app, BrowserWindow, ipcMain } = require('electron');

let database;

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

  const projectCount = database.prepare('SELECT COUNT(*) AS count FROM projects').get().count;
  if (projectCount === 0) {
    const insert = database.prepare('INSERT INTO projects (name, color) VALUES (?, ?)');
    insert.run('Personal', '#7c6cf2');
    insert.run('Work', '#f59e0b');
  }

  ipcMain.handle('projects:list', () => database.prepare('SELECT id, name, color FROM projects ORDER BY created_at, id').all());
  ipcMain.handle('projects:create', (_event, name, color) => {
    const result = database.prepare('INSERT INTO projects (name, color) VALUES (?, ?)').run(name, color);
    return database.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(result.lastInsertRowid);
  });
  ipcMain.handle('projects:rename', (_event, id, name) => {
    database.prepare('UPDATE projects SET name = ? WHERE id = ?').run(name, id);
    return database.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(id);
  });
  ipcMain.handle('projects:delete', (_event, id) => {
    database.prepare('DELETE FROM projects WHERE id = ?').run(id);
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
