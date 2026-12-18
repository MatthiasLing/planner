const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { DatabaseSync } = require("node:sqlite");
const { app, BrowserWindow, ipcMain } = require("electron");
const OpenAI = require("openai").default ?? require("openai");
const { PlanningWorkflow } = require("./build/domain/planning-workflow.js");
const {
  extractTripRequirements,
} = require("./build/domain/intent-extractor.js");
const {
  createGooglePlacesProvider,
} = require("./build/domain/google-places.js");
const {
  createLocalTransitProvider,
} = require("./build/domain/local-transit.js");

const execFileAsync = promisify(execFile);
const lmsPath = process.env.LMS_PATH ?? "/Users/matthias/.lmstudio/bin/lms";
const preferredModelKey =
  process.env.LM_STUDIO_MODEL ?? "lmstudio-community/Qwen3.5-2B-MLX-4bit";
const lmStudioBaseUrl = "http://localhost:1235/v1";
let activeModelKey = preferredModelKey;
let database;
let localModelStatus = { state: "checking", message: "Checking local model…" };
const planningSessions = new Map();
const placesProvider = process.env.GOOGLE_PLACES_API_KEY
  ? createGooglePlacesProvider({ apiKey: process.env.GOOGLE_PLACES_API_KEY })
  : undefined;
const routesProvider = createLocalTransitProvider();

function setLocalModelStatus(state, message) {
  localModelStatus = { state, message };
  BrowserWindow.getAllWindows().forEach((window) =>
    window.webContents.send("llm:status", localModelStatus),
  );
}

async function loadLocalModel() {
  setLocalModelStatus(
    "checking",
    "Checking whether the local model is already loaded…",
  );
  try {
    const response = await fetch(`${lmStudioBaseUrl}/models`);
    if (response.ok) {
      const models = (await response.json()).data ?? [];
      const loadedModel = models.find(({ id }) => id && !/embed/i.test(id))?.id;
      if (loadedModel) {
        activeModelKey = loadedModel;
        setLocalModelStatus("ready", `Using loaded model ${loadedModel}.`);
        return;
      }
    }
  } catch (error) {
    console.warn(`Could not inspect loaded LM Studio models: ${error.message}`);
  }

  setLocalModelStatus("loading", `Loading ${preferredModelKey} into memory…`);
  try {
    await execFileAsync(lmsPath, ["load", preferredModelKey], {
      timeout: 120000,
    });
    const response = await fetch(`${lmStudioBaseUrl}/models`);
    if (response.ok) {
      const models = (await response.json()).data ?? [];
      activeModelKey = models.find(({ id }) => id)?.id ?? preferredModelKey;
    } else {
      activeModelKey = preferredModelKey;
    }
    console.log(`Loaded local model ${activeModelKey}`);
    setLocalModelStatus("ready", `Using loaded model ${activeModelKey}.`);
  } catch (error) {
    console.warn(
      `Could not load local model ${preferredModelKey}: ${error.message}`,
    );
    setLocalModelStatus(
      "error",
      `Could not load the local model: ${error.message}`,
    );
  }
}

function initializeDatabase() {
  database = new DatabaseSync(
    path.join(app.getPath("userData"), "planner.sqlite"),
  );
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

  ipcMain.handle("projects:list", () =>
    database
      .prepare("SELECT id, name, color FROM projects ORDER BY created_at, id")
      .all(),
  );
  ipcMain.handle("projects:create", (_event, name, color) => {
    const result = database
      .prepare("INSERT INTO projects (name, color) VALUES (?, ?)")
      .run(name, color);
    return database
      .prepare("SELECT id, name, color FROM projects WHERE id = ?")
      .get(result.lastInsertRowid);
  });
  ipcMain.handle("projects:rename", (_event, id, name) => {
    database.prepare("UPDATE projects SET name = ? WHERE id = ?").run(name, id);
    return database
      .prepare("SELECT id, name, color FROM projects WHERE id = ?")
      .get(id);
  });
  ipcMain.handle("projects:update", (_event, id, name, color) => {
    database
      .prepare("UPDATE projects SET name = ?, color = ? WHERE id = ?")
      .run(name, color, id);
    return database
      .prepare("SELECT id, name, color FROM projects WHERE id = ?")
      .get(id);
  });
  ipcMain.handle("projects:delete", (_event, id) => {
    database.prepare("DELETE FROM projects WHERE id = ?").run(id);
  });
  ipcMain.handle("app:is-dev-mode", () => !app.isPackaged);
  ipcMain.handle("llm:status", () => localModelStatus);
  const savePlanningSession = (snapshot) => {
    database
      .prepare(
        `
      INSERT INTO planning_sessions (id, project_id, prompt, state, snapshot_json)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        project_id = excluded.project_id,
        prompt = excluded.prompt,
        state = excluded.state,
        snapshot_json = excluded.snapshot_json,
        updated_at = CURRENT_TIMESTAMP
    `,
      )
      .run(
        snapshot.id,
        snapshot.projectId,
        snapshot.prompt,
        snapshot.state,
        JSON.stringify(snapshot),
      );
  };

  const loadPlanningSession = (sessionId) => {
    const row = database
      .prepare("SELECT snapshot_json FROM planning_sessions WHERE id = ?")
      .get(sessionId);
    if (!row) return null;
    const workflow = PlanningWorkflow.resume(JSON.parse(row.snapshot_json), {
      places: placesProvider,
      routes: routesProvider,
    });
    planningSessions.set(sessionId, workflow);
    return workflow;
  };

  ipcMain.handle("planning:list", () =>
    database
      .prepare(
        `
    SELECT id, project_id AS projectId, prompt, state, created_at AS createdAt, updated_at AS updatedAt
    FROM planning_sessions
    ORDER BY updated_at DESC
  `,
      )
      .all(),
  );
  ipcMain.handle("planning:delete-all", () => {
    if (app.isPackaged)
      throw new Error(
        "Deleting all sessions is only available in development mode",
      );
    const result = database.prepare("DELETE FROM planning_sessions").run();
    planningSessions.clear();
    return result.changes;
  });

  ipcMain.handle("planning:start", (_event, { projectId, prompt }) => {
    const workflow = new PlanningWorkflow(
      PlanningWorkflow.start({ projectId, prompt }).session,
      placesProvider,
      routesProvider,
    );
    planningSessions.set(workflow.session.id, workflow);
    const snapshot = workflow.snapshot();
    savePlanningSession(snapshot);
    return snapshot;
  });
  ipcMain.handle(
    "planning:get",
    (_event, sessionId) =>
      (
        planningSessions.get(sessionId) ?? loadPlanningSession(sessionId)
      )?.snapshot() ?? null,
  );
  ipcMain.handle("planning:extract-intent", async (_event, sessionId) => {
    const workflow =
      planningSessions.get(sessionId) ?? loadPlanningSession(sessionId);
    if (!workflow) throw new Error("Unknown planning session");
    const requirements = await extractTripRequirements(
      new OpenAI({ apiKey: "lm-studio", baseURL: lmStudioBaseUrl }),
      workflow.session.prompt,
      activeModelKey,
    );
    const snapshot = workflow.recordIntent(requirements);
    savePlanningSession(snapshot);
    return requirements;
  });
  ipcMain.handle(
    "planning:advance",
    async (_event, { sessionId, action, payload }) => {
      const workflow =
        planningSessions.get(sessionId) ?? loadPlanningSession(sessionId);
      if (!workflow) throw new Error("Unknown planning session");
      const actions = {
        confirmRequirements: () => workflow.confirmRequirements(payload),
        generateStrategies: () => workflow.generateStrategies(),
        retrieveCandidates: () => workflow.retrieveCandidates(),
        generateDrafts: () => workflow.generateDrafts(),
        selectCandidate: () => workflow.selectCandidate(...payload),
        validate: () => workflow.validate(),
        finalize: () => workflow.finalize(),
      };
      if (!actions[action]) throw new Error("Unknown planning action");
      const snapshot = await actions[action]();
      savePlanningSession(snapshot);
      return snapshot;
    },
  );
}

function createWindow() {
  const window = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  window.loadFile(path.join(__dirname, "dist", "index.html"));
}

app.whenReady().then(() => {
  initializeDatabase();
  createWindow();
  void loadLocalModel();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("before-quit", () => {
  database?.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
