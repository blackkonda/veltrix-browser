const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

contextBridge.exposeInMainWorld('appPaths', {
  settingsPreloadUrl: pathToFileURL(path.join(__dirname, 'settings-preload.js')).toString(),
  historyPreloadUrl: pathToFileURL(path.join(__dirname, 'history-preload.js')).toString()
});

contextBridge.exposeInMainWorld('desktopWindow', {
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  toggleFullScreen: () => ipcRenderer.send('window:toggle-fullscreen'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  isFullScreen: () => ipcRenderer.invoke('window:is-fullscreen'),
  onMaximizedChanged: (callback) => {
    ipcRenderer.on('window:maximized-changed', (_event, value) => callback(value));
  },
  onHtmlFullscreenChanged: (callback) => {
    ipcRenderer.on('window:html-fullscreen-changed', (_event, value) => callback(value));
  },
  onOpenInNewTab: (callback) => {
    ipcRenderer.on('webview:new-window', (_event, url) => callback(url));
  }
});

contextBridge.exposeInMainWorld('adBlock', {
  getState: () => ipcRenderer.invoke('adblock:get-state'),
  setEnabled: (enabled) => ipcRenderer.invoke('adblock:set-enabled', enabled),
  addWhitelist: (domain) => ipcRenderer.invoke('adblock:add-whitelist', domain),
  removeWhitelist: (domain) => ipcRenderer.invoke('adblock:remove-whitelist', domain),
  isWhitelisted: (urlOrHost) => ipcRenderer.invoke('adblock:is-whitelisted', urlOrHost),
  onChanged: (callback) => {
    ipcRenderer.on('window:adblock-state-changed', (_event, snapshot) => callback(snapshot));
  }
});

contextBridge.exposeInMainWorld('browserSettings', {
  get: () => ipcRenderer.invoke('browser-settings:get'),
  update: (settings) => ipcRenderer.invoke('browser-settings:update', settings),
  onChanged: (callback) => {
    ipcRenderer.on('window:browser-settings-changed', (_event, snapshot) => callback(snapshot));
  }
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

contextBridge.exposeInMainWorld('nativeBridge', {
  writeClipboard: (text) => ipcRenderer.send('ctx:write-clipboard', text),
  readClipboard: () => ipcRenderer.invoke('ctx:read-clipboard'),
  downloadUrl: (url, webContentsId) => ipcRenderer.send('ctx:download-url', url, webContentsId),
  openDevTools: (webContentsId) => ipcRenderer.send('ctx:open-devtools', webContentsId)
});

contextBridge.exposeInMainWorld('sessionTabs', {
  save: (tabs) => ipcRenderer.invoke('session:save-tabs', tabs),
  get: () => ipcRenderer.invoke('session:get-tabs')
});

contextBridge.exposeInMainWorld('historyAPI', {
  add: (entry) => ipcRenderer.invoke('history:add', entry),
  get: (options) => ipcRenderer.invoke('history:get', options),
  clear: () => ipcRenderer.invoke('history:clear'),
  delete: (timestamp) => ipcRenderer.invoke('history:delete', timestamp)
});

contextBridge.exposeInMainWorld('cacheAPI', {
  getSize: () => ipcRenderer.invoke('cache:get-size'),
  clear: (options) => ipcRenderer.invoke('cache:clear', options)
});
