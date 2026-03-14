/**
 * Preload-скрипт для webview страницы настроек (settings.html).
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browserSettings', {
  get: () => ipcRenderer.invoke('browser-settings:get'),
  update: (settings) => ipcRenderer.invoke('browser-settings:update', settings)
});

contextBridge.exposeInMainWorld('optimization', {
  getInfo: () => ipcRenderer.invoke('optimization:get-info')
});

contextBridge.exposeInMainWorld('adBlock', {
  getState: () => ipcRenderer.invoke('adblock:get-state'),
  setEnabled: (enabled) => ipcRenderer.invoke('adblock:set-enabled', enabled),
  addWhitelist: (domain) => ipcRenderer.invoke('adblock:add-whitelist', domain),
  removeWhitelist: (domain) => ipcRenderer.invoke('adblock:remove-whitelist', domain),
  isWhitelisted: (urlOrHost) => ipcRenderer.invoke('adblock:is-whitelisted', urlOrHost)
});

contextBridge.exposeInMainWorld('updater', {
  getVersion: () => ipcRenderer.invoke('updater:get-version'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  startDownload: () => ipcRenderer.send('updater:start-download'),
  installNow: () => ipcRenderer.send('updater:install-now'),
  onChecking: (callback) => { ipcRenderer.on('updater:checking', () => callback()); },
  onAvailable: (callback) => { ipcRenderer.on('updater:available', (_e, info) => callback(info)); },
  onNotAvailable: (callback) => { ipcRenderer.on('updater:not-available', (_e, info) => callback(info)); },
  onProgress: (callback) => { ipcRenderer.on('updater:progress', (_e, progress) => callback(progress)); },
  onDownloaded: (callback) => { ipcRenderer.on('updater:downloaded', (_e, info) => callback(info)); },
  onError: (callback) => { ipcRenderer.on('updater:error', (_e, msg) => callback(msg)); }
});

contextBridge.exposeInMainWorld('cacheAPI', {
  getSize: () => ipcRenderer.invoke('cache:get-size'),
  clear: (options) => ipcRenderer.invoke('cache:clear', options)
});

contextBridge.exposeInMainWorld('historyAPI', {
  clear: () => ipcRenderer.invoke('history:clear')
});
