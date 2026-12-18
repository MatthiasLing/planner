const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("planner", {
  app: {
    isDevMode: () => ipcRenderer.invoke("app:is-dev-mode"),
  },
  llm: {
    getStatus: () => ipcRenderer.invoke("llm:status"),
    onStatus: (callback) => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on("llm:status", listener);
      return () => ipcRenderer.removeListener("llm:status", listener);
    },
  },
  projects: {
    list: () => ipcRenderer.invoke("projects:list"),
    create: (name, color) => ipcRenderer.invoke("projects:create", name, color),
    rename: (id, name) => ipcRenderer.invoke("projects:rename", id, name),
    update: (id, name, color) =>
      ipcRenderer.invoke("projects:update", id, name, color),
    delete: (id) => ipcRenderer.invoke("projects:delete", id),
  },
  planning: {
    list: () => ipcRenderer.invoke("planning:list"),
    deleteAll: () => ipcRenderer.invoke("planning:delete-all"),
    start: (projectId, prompt) =>
      ipcRenderer.invoke("planning:start", { projectId, prompt }),
    advance: (sessionId, action, payload) =>
      ipcRenderer.invoke("planning:advance", { sessionId, action, payload }),
    get: (sessionId) => ipcRenderer.invoke("planning:get", sessionId),
    extractIntent: (sessionId, prompt) =>
      ipcRenderer.invoke("planning:extract-intent", sessionId, prompt),
  },
});
