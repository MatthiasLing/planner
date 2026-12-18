const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('planner', {
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    create: (name, color) => ipcRenderer.invoke('projects:create', name, color),
    rename: (id, name) => ipcRenderer.invoke('projects:rename', id, name),
    update: (id, name, color) => ipcRenderer.invoke('projects:update', id, name, color),
    delete: (id) => ipcRenderer.invoke('projects:delete', id),
  },
  planning: {
    list: () => ipcRenderer.invoke('planning:list'),
    start: (projectId, prompt) => ipcRenderer.invoke('planning:start', { projectId, prompt }),
    advance: (sessionId, action, payload) => ipcRenderer.invoke('planning:advance', { sessionId, action, payload }),
    get: (sessionId) => ipcRenderer.invoke('planning:get', sessionId),
    extractIntent: (sessionId) => ipcRenderer.invoke('planning:extract-intent', sessionId),
  },
  llm: {
    hasKey: () => ipcRenderer.invoke('llm:has-key'),
    setKey: (apiKey) => ipcRenderer.invoke('llm:set-key', apiKey),
    clearKey: () => ipcRenderer.invoke('llm:clear-key'),
  },
});
