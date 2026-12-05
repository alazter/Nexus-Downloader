const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Configurações
  getConfig: () => ipcRenderer.invoke('get-config'),
  setConfig: (config) => ipcRenderer.invoke('set-config', config),
  testTorboxApiKey: (apiKey) => ipcRenderer.invoke('test-torbox-api-key', apiKey),
  getTorboxUserDownloads: () => ipcRenderer.invoke('get-torbox-user-downloads'),
  controlTorboxItem: (id, type, action) => ipcRenderer.invoke('torbox-control-item', { id, type, action }),
  selectDownloadDir: () => ipcRenderer.invoke('select-download-dir'),
  openDownloadsFolder: (itemPath) => ipcRenderer.invoke('open-downloads-folder', itemPath),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getDownloadHistory: () => ipcRenderer.invoke('get-download-history'),
  clearDownloadHistory: () => ipcRenderer.invoke('clear-download-history'),
  openExtensionFolder: () => ipcRenderer.invoke('open-extension-folder'),
  syncTelemetryNow: () => ipcRenderer.invoke('sync-telemetry-now'),
  openTelemetryFolder: () => ipcRenderer.invoke('open-telemetry-folder'),
  getAdaptiveLearningStats: () => ipcRenderer.invoke('get-adaptive-learning-stats'),
  clearAdaptiveLearningMemory: () => ipcRenderer.invoke('clear-adaptive-learning-memory'),
  getBridgeStatus: () => ipcRenderer.invoke('get-bridge-status'),

  // Autenticação
  checkAuth: () => ipcRenderer.invoke('check-auth'),
  saveCredentials: (credsJsonString) => ipcRenderer.invoke('save-credentials', credsJsonString),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),

  // Escaneamento e Fila
  scanLink: (link) => ipcRenderer.invoke('scan-link', link),
  addToQueue: (files) => ipcRenderer.invoke('add-to-queue', files),
  pauseDownload: (fileId) => ipcRenderer.invoke('pause-download', fileId),
  resumeDownload: (fileId) => ipcRenderer.invoke('resume-download', fileId),
  cancelDownload: (fileId) => ipcRenderer.invoke('cancel-download', fileId),
  cancelDownloads: (fileIds) => ipcRenderer.invoke('cancel-downloads', fileIds),
  removeQueueItem: (fileId) => ipcRenderer.invoke('cancel-download', fileId),
  removeQueueItems: (fileIds) => ipcRenderer.invoke('cancel-downloads', fileIds),
  clearCompleted: () => ipcRenderer.invoke('clear-completed'),
  clearQueue: () => ipcRenderer.invoke('clear-queue'),
  pauseAllDownloads: () => ipcRenderer.invoke('pause-all-downloads'),
  resumeAllDownloads: () => ipcRenderer.invoke('resume-all-downloads'),
  restartQueue: () => ipcRenderer.invoke('restart-queue'),

  // Escuta de Eventos
  onQueueUpdated: (callback) => {
    // Remove listeners antigos antes de adicionar um novo para evitar vazamentos
    ipcRenderer.removeAllListeners('queue-updated');
    ipcRenderer.on('queue-updated', (event, queue) => callback(queue));
  },
  onConfigUpdated: (callback) => {
    ipcRenderer.removeAllListeners('config-updated');
    ipcRenderer.on('config-updated', (event, cfg) => callback(cfg));
  },

  // Auto Updater
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  restartAndInstall: () => ipcRenderer.invoke('restart-and-install'),
  onUpdaterStatus: (callback) => {
    ipcRenderer.removeAllListeners('updater-status');
    ipcRenderer.on('updater-status', (event, data) => callback(data));
  }
});
