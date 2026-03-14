/**
 * Preload-скрипт для webview страницы истории (history.html).
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('historyAPI', {
  get: (options) => ipcRenderer.invoke('history:get', options),
  clear: () => ipcRenderer.invoke('history:clear'),
  delete: (timestamp) => ipcRenderer.invoke('history:delete', timestamp)
});

contextBridge.exposeInMainWorld('browserSettings', {
  get: () => ipcRenderer.invoke('browser-settings:get')
});
