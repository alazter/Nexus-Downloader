const { app, BrowserWindow, ipcMain, shell, dialog, Notification, powerSaveBlocker, Menu, Tray, nativeImage, screen } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const url = require('url');
const { google } = require('googleapis');
const child_process = require('child_process');
const crypto = require('crypto');
const { isBunkrUrl, scanBunkrLink, resolveBunkrDirectUrl } = require('./bunkr-scanner');
const { isMediaFireUrl, parseMediaFireUrl, scanMediaFireLink, resolveMediaFireDirectUrl } = require('./mediafire-scanner');
const { isTeraBoxUrl, scanTeraBoxLink, resolveTeraBoxDirectUrl } = require('./terabox-scanner');
const { isOneDriveUrl, importOneDriveCookies, scanOneDriveLink, resolveOneDriveDirectUrl } = require('./onedrive-scanner');
const { isTorboxUrl, scanTorboxLink, resolveTorboxDirectUrl, testTorboxApiKey, fetchTorboxUserDownloads, getTorboxActiveCloudJobsCount, waitForTorboxSlot, controlTorboxItem, extractRealReleaseName, extractCleanShowName } = require('./torbox-scanner');
const { isDrimeUrl, scanDrimeLink } = require('./drime-scanner');
const { isTurboUrl, scanTurboLink, resolveTurboDirectUrl } = require('./turbo-scanner');
const { scanGenericLink, scanPixelDrain, scan1FichierDirectory, parsePlayStationCdnInfo } = require('./generic-scanner');
const { isSendUrl, scanSendLink, resolveSendDirectUrl } = require('./send-scanner');
const { isVikingFileUrl, scanVikingFileLink, resolveVikingFileDirectUrl } = require('./vikingfile-scanner');
const { isGoFileUrl, scanGoFileLink, resolveGoFileDirectUrl, getGoFileAccountToken } = require('./gofile-scanner');
const { isMegaFolderUrl, scanMegaFolderLink, resolveMegaFileDirectUrl } = require('./mega-scanner');
const { isFilesterUrl, scanFilesterLink, resolveFilesterDirectUrl } = require('./filester-scanner');
const { isMegaUpUrl, scanMegaUpLink, resolveMegaUpDirectUrl } = require('./megaup-scanner');
const { isFileditchUrl, scanFileditchLink, resolveFileditchDirectUrl } = require('./fileditch-scanner');
const { isDataNodesUrl, scanDataNodesLink } = require('./datanodes-scanner');
const { isFileKeeperUrl, scanFileKeeperLink, resolveFileKeeperDirectUrl } = require('./filekeeper-scanner');
const { isGoogleDriveUrl, extractDriveId, scanPublicGoogleDriveFolder, scanPublicGoogleDriveFile, resolveGoogleDriveDirectUrl } = require('./gdrive-scanner');
const { startBridgeServer, getBridgeActivity } = require('./bridge-server');
const { initTelemetry, getTelemetryLogsDir, recordDownloadSuccess, recordDownloadFailure, syncWithGoogleDrive } = require('./telemetry-manager');
const {
  initAdaptiveLearner,
  clearAdaptiveMemory,
  learnHosterUrlSample,
  recordCaptureEvent,
  recordFilenameResolved,
  lookupResolvedUrlMeta,
  recordDownloadOutcome,
  getLearnedHosterScoreBonus,
  getLearnedProfileForExtension,
  getAdaptiveSummaryStats,
  getLearningVersion
} = require('./adaptive-learner');

// Desativa o congelamento de processos/rede do Chromium em segundo plano quando os monitores desligam
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

// Ativação do Quad9 DNS over HTTPS (DoH) com bloqueio automático global de malware e phishing
app.commandLine.appendSwitch('enable-features', 'DnsOverHttps');
app.commandLine.appendSwitch('dns-over-https-templates', 'https://dns.quad9.net/dns-query');


// Captura exceções não tratadas (ex: socket drops como ECONNRESET) para evitar janelas de erro nativas do sistema
process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception Intercepted]:', err.message || err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection Intercepted]:', reason);
});

// Agente HTTPS customizado com Keep-Alive ativado para reutilização extrema de conexões TCP/TLS
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 128,          // Permite até 128 sockets paralelos
  keepAliveMsecs: 30000,    // Mantém as conexões ativas por 30 segundos
  freeSocketTimeout: 30000, // Timeout de sockets ociosos
  timeout: 60000            // Timeout de conexão geral
});

// Tabela em memória de subdomínios Bunkr marcados como off-line/sem resposta (adaptado do BunkrDownloader 1.3.0)
const offlineBunkrSubdomains = new Set();

// Blocker de suspensão de energia do sistema operacional
let activePowerSaveBlockerId = null;

function startPowerSaveBlocker() {
  if (activePowerSaveBlockerId === null) {
    activePowerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    console.log('Power save blocker iniciado. Impedindo suspensao do sistema durante os downloads...');
  }
}

function stopPowerSaveBlocker() {
  if (activePowerSaveBlockerId !== null) {
    powerSaveBlocker.stop(activePowerSaveBlockerId);
    activePowerSaveBlockerId = null;
    console.log('Power save blocker parado. Sistema livre para suspender.');
  }
}

// Inicialização de caminhos de configuração
const USER_DATA_PATH = app.getPath('userData');
const CONFIG_FILE = path.join(USER_DATA_PATH, 'config.json');
const CREDENTIALS_FILE = path.join(USER_DATA_PATH, 'credentials.json');
const TOKEN_FILE = path.join(USER_DATA_PATH, 'token.json');
const QUEUE_FILE = path.join(USER_DATA_PATH, 'queue.json');

// Estado Global da Aplicação
let mainWindow = null;
let oauthServer = null;
let driveService = null;
let oauth2Client = null;

// Configurações Padrão
let config = {
  downloadPath: path.join(app.getPath('downloads'), 'GoogleDriveDownloads'),
  maxConcurrent: 1,
  notificationsEnabled: true,
  enableMultilinkAuditAlerts: true,
  showStartDownloadPopup: true,
  minimizeToTray: false,
  extensionMonitoringMode: 'supported',
  telemetryEnabled: true,
  adaptiveLearningEnabled: true,
  downloadMode: 'single', // Legado
  torboxApiKey: '',
  torboxEnabled: false,
  windowState: {
    width: 1080,
    height: 720,
    x: undefined,
    y: undefined,
    isMaximized: false
  },
  downloadModes: {
    gdrive: 'single',
    bunkr: 'multi',
    mediafire: 'multi',
    terabox: 'multi',
    vik1ngfile: 'multi',
    gofile: 'single',
    onedrive: 'single',
    torbox: 'multi',
    drime: 'multi',
    turbo: 'multi',
    send: 'multi',
    pixeldrain: 'multi',
    mega: 'multi',
    '1fichier': 'multi',
    rapidgator: 'multi',
    filester: 'multi',
    megaup: 'multi',
    generic: 'multi',
    datanodes: 'multi',
    filekeeper: 'multi',
    fileditch: 'multi'
  },
  torboxForServices: {
    gdrive: false,
    bunkr: false,
    mediafire: false,
    terabox: false,
    vik1ngfile: true,
    gofile: true,
    onedrive: false,
    torbox: true,
    drime: false,
    turbo: false,
    send: true,
    pixeldrain: true,
    mega: true,
    '1fichier': true,
    rapidgator: true,
    filester: true,
    megaup: false,
    generic: true,
    datanodes: true,
    filekeeper: true,
    fileditch: true
  },
  serviceMaxConcurrent: {
    gdrive: 1,
    bunkr: 1,
    mediafire: 1,
    terabox: 1,
    vik1ngfile: 1,
    drime: 1,
    turbo: 1,
    send: 1,
    pixeldrain: 1,
    gofile: 1,
    onedrive: 1,
    torbox: 3,
    mega: 1,
    '1fichier': 1,
    rapidgator: 1,
    filester: 1,
    megaup: 1,
    generic: 1,
    playstation: 3,
    datanodes: 1,
    filekeeper: 1,
    fileditch: 1
  }
};

function getDownloadMode(service) {
  if (config.downloadModes && config.downloadModes[service]) {
    return config.downloadModes[service];
  }
  return config.downloadMode || 'single';
}

function isTorboxEnabledForService(service) {
  if (!config.torboxEnabled || !config.torboxApiKey || config.torboxApiKey.trim().length === 0) {
    return false;
  }
  if (!service || typeof service !== 'string') return false;
  let s = service.toLowerCase().trim();
  if (s === 'vik1ng' || s === 'vikingfile') s = 'vik1ngfile';
  if (s === 'onedrive' || s === 'sharepoint' || s === '1drv.ms') s = 'onedrive';
  if (s === 'send.now' || s === 'send.cm') s = 'send';
  if (s === 'rapidgator' || s === 'rg.to') s = 'rapidgator';
  if (s === 'turbo.cr' || s === 'turbo.pw') s = 'turbo';
  if (s === 'mega' || s === 'mega.nz' || s === 'mega.io') s = 'mega';
  if (s === 'datanodes' || s === 'datanodes.to') s = 'datanodes';
  if (s === 'filekeeper' || s === 'filekeeper.net') s = 'filekeeper';
  if (s === 'generic' || s === 'generico' || s === 'sites genericos') s = 'generic';

  if (config.torboxForServices && typeof config.torboxForServices[s] === 'boolean') {
    return config.torboxForServices[s];
  }
  return false;
}

function shouldUseTorboxForItem(queueItem, serviceKey) {
  if (!config.torboxEnabled || !config.torboxApiKey || config.torboxApiKey.trim().length === 0) return false;
  // Se o usuario desabilitou explicitamente este servico na extensao (estagio 3), nao usa Torbox
  if (queueItem && queueItem.routingMode === 'disabled') return false;
  // Prioriza a chave ON/OFF do servico em Ajustes -> "Forcar Resolucao via Torbox por Servico" do Nexus Desktop
  if (serviceKey && typeof serviceKey === 'string') {
    let s = serviceKey.toLowerCase().trim();
    if (s === 'vik1ng' || s === 'vikingfile' || s === 'vik1ngf1le') s = 'vik1ngfile';
    if (s === 'onedrive' || s === 'sharepoint' || s === '1drv.ms') s = 'onedrive';
    if (s === 'send.now' || s === 'send.cm') s = 'send';
    if (s === 'rapidgator' || s === 'rg.to') s = 'rapidgator';
    if (s === 'turbo.cr' || s === 'turbo.pw') s = 'turbo';
    if (s === 'mega' || s === 'mega.nz' || s === 'mega.io') s = 'mega';
    if (s === 'datanodes' || s === 'datanodes.to') s = 'datanodes';
    if (s === 'filekeeper' || s === 'filekeeper.net') s = 'filekeeper';
    if (s === 'generic' || s === 'generico' || s === 'sites genericos') s = 'generic';
    if (config.torboxForServices && typeof config.torboxForServices[s] === 'boolean') {
      return config.torboxForServices[s];
    }
  }
  if (queueItem && queueItem.routingMode === 'torbox_nexus') return true;
  if (queueItem && queueItem.routingMode === 'nexus_only') return false;
  return isTorboxEnabledForService(serviceKey);
}

// Carregar configurações salvas
if (fs.existsSync(CONFIG_FILE)) {
  try {
    const loaded = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    config = {
      ...config,
      ...loaded,
      downloadModes: {
        ...config.downloadModes,
        ...(loaded.downloadModes || {})
      },
      torboxForServices: {
        ...config.torboxForServices,
        ...(loaded.torboxForServices || {})
      },
      serviceMaxConcurrent: {
        ...config.serviceMaxConcurrent,
        ...(loaded.serviceMaxConcurrent || {})
      }
    };
  } catch (err) {
    console.error('Erro ao ler config.json:', err);
  }
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getExtensionFromMime(mimeType) {
  if (!mimeType || typeof mimeType !== 'string') return '';
  const cleanMime = mimeType.toLowerCase().split(';')[0].trim();
  const mimeMap = {
    'video/mp4': '.mp4',
    'video/x-matroska': '.mkv',
    'video/quicktime': '.mov',
    'video/x-msvideo': '.avi',
    'video/webm': '.webm',
    'video/x-flv': '.flv',
    'video/3gpp': '.3gp',
    'video/mpeg': '.mpeg',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/flac': '.flac',
    'audio/wav': '.wav',
    'audio/ogg': '.ogg',
    'audio/aac': '.aac',
    'application/x-rar-compressed': '.rar',
    'application/vnd.rar': '.rar',
    'application/x-rar': '.rar',
    'application/rar': '.rar',
    'application/zip': '.zip',
    'application/x-zip-compressed': '.zip',
    'application/x-7z-compressed': '.7z',
    'application/x-tar': '.tar',
    'application/gzip': '.gz',
    'application/x-gzip': '.gz',
    'application/x-bzip2': '.bz2',
    'application/x-iso9660-image': '.iso',
    'application/x-diskcopy': '.dmg',
    'application/x-apple-diskimage': '.dmg',
    'application/pdf': '.pdf',
    'application/epub+zip': '.epub',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/bmp': '.bmp',
    'application/vnd.android.package-archive': '.apk',
    'application/vnd.apple.installer+xml': '.pkg',
    'application/x-msdownload': '.exe'
  };
  return mimeMap[cleanMime] || '';
}

function parseFilenameFromContentDisposition(dispHeader) {
  if (!dispHeader || typeof dispHeader !== 'string') return '';
  const utf8Match = dispHeader.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/["']/g, '')).trim();
    } catch (e) {
      return utf8Match[1].replace(/["']/g, '').trim();
    }
  }
  const standardMatch = dispHeader.match(/filename\s*=\s*(?:"([^"]+)"|([^;\r\n]+))/i);
  if (standardMatch) {
    const raw = standardMatch[1] || standardMatch[2] || '';
    try {
      return decodeURIComponent(raw.replace(/["']/g, '')).trim();
    } catch (e) {
      return raw.replace(/["']/g, '').trim();
    }
  }
  return '';
}

// Criar pasta de download padrão se não existir
if (!fs.existsSync(config.downloadPath)) {
  fs.mkdirSync(config.downloadPath, { recursive: true });
}

// Gerenciador de Fila de Downloads
let downloadQueue = [];
let activeDownloads = new Map(); // fileId -> { request, writeStream, abortController, startTime, lastBytes, speedSamples }

function saveConfig() {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

function saveQueue() {
  try {
    const serialized = downloadQueue.map(item => ({
      id: item.id,
      fileId: item.fileId || null,
      numericId: item.numericId || null,
      isHttpDirect: item.isHttpDirect || (item.id && (item.id.startsWith('psn_') || item.id.startsWith('send_') || item.id.startsWith('drime_') || item.id.startsWith('turbo_') || item.id.startsWith('terabox_') || item.id.startsWith('mediafire_') || item.id.startsWith('bunkr_') || item.id.startsWith('onedrive_') || item.id.startsWith('torbox_') || item.id.startsWith('gdrive_'))),
      sendUrl: (item.sendUrl && isSendUrl(item.sendUrl)) ? item.sendUrl : (isSendUrl(item.url) ? item.url : null),
      url: item.url || item.downloadUrl || item.directUrl || null,
      directUrl: (item.id && item.id.startsWith('bunkr_')) ? null : (item.directUrl || item.url || item.downloadUrl || null),
      downloadUrl: (item.id && item.id.startsWith('bunkr_')) ? null : (item.downloadUrl || item.directUrl || item.url || null),
      mediafireUrl: item.mediafireUrl || null,
      gdriveFileId: item.gdriveFileId || null,
      resourceKey: item.resourceKey || null,
      preserveRelativePath: !!item.preserveRelativePath,
      needsBrowserFallback: !!item.needsBrowserFallback,
      routingMode: item.routingMode || null,
      service: item.service || null,
      torboxType: item.torboxType || null,
      torboxId: item.torboxId || 0,
      torboxFileId: (item.torboxFileId !== undefined && item.torboxFileId !== null) ? item.torboxFileId : 0,
      isTorbox: !!item.isTorbox,
      isZipDownload: !!item.isZipDownload,
      isPlaceholderName: item.isPlaceholderName !== undefined ? !!item.isPlaceholderName : undefined,
      originalUrl: item.originalUrl || item.sourceUrl || item.url || null,
      originPageUrl: item.originPageUrl || null,
      originPageTitle: item.originPageTitle || null,
      alternateMirrors: Array.isArray(item.alternateMirrors) ? item.alternateMirrors : null,
      multiUpUrl: item.multiUpUrl || null,
      teraboxUrl: item.teraboxUrl || null,
      teraboxDlink: item.teraboxDlink || null,
      teraboxCookie: item.teraboxCookie || null,
      teraboxPath: item.teraboxPath || null,
      teraboxShareId: item.teraboxShareId || null,
      teraboxUk: item.teraboxUk || null,
      teraboxFsId: item.teraboxFsId || null,
      teraboxThumbs: item.teraboxThumbs || null,
      teraboxDlinkTime: item.teraboxDlinkTime || null,
      oneDriveUrl: item.oneDriveUrl || null,
      oneDriveDirectUrl: item.oneDriveDirectUrl || null,
      oneDriveCookie: item.oneDriveCookie || null,
      cookieHeader: item.cookieHeader || null,
      name: item.name,
      size: item.size,
      relativePath: item.relativePath,
      folderName: item.folderName || 'Downloads',
      batchId: item.batchId || null,
      source: item.source || (item.isWeb ? 'extension' : 'portable'),
      origin: item.origin || item.source || (item.isWeb ? 'extension' : 'portable'),
      isWeb: !!(item.isWeb || item.source === 'extension' || item.source === 'web' || (item.id && String(item.id).startsWith('ext_'))),
      status: item.status === 'downloading' ? 'pending' : item.status,
      completedAt: item.completedAt || null,
      addedAt: item.addedAt || null,
      progress: item.status === 'completed' ? 100 : (item.status === 'downloading' ? 0 : (item.progress || 0)),
      downloadedBytes: item.status === 'completed' ? item.size : (item.status === 'downloading' ? 0 : (item.downloadedBytes || 0)),
      error: item.error || null
    }));
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(serialized, null, 2), 'utf-8');
  } catch (err) {
    console.error('Erro ao salvar queue.json:', err);
  }
}

function loadQueue() {
  if (fs.existsSync(QUEUE_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf-8'));
      if (Array.isArray(data)) {
        downloadQueue = data.map(item => {
          let directUrl = item.directUrl || item.url || item.downloadUrl || '';
          let referer = item.referer || null;

          if (item.id && item.id.startsWith('drime_') && !directUrl) {
            const parts = item.id.split('_');
            if (parts.length >= 3) {
              const hash = parts[1];
              const childId = parts[2];
              directUrl = `https://app.drime.cloud/api/v1/shareable-links/${hash}/download?entry_id=${childId}`;
              referer = referer || `https://app.drime.cloud/drive/s/${hash}`;
            }
          }

          let cleanSendUrl = (item.sendUrl && isSendUrl(item.sendUrl)) ? item.sendUrl : (isSendUrl(item.url) ? item.url : null);
          if (item.id && item.id.startsWith('bunkr_')) {
            cleanSendUrl = null;
            if (directUrl && (directUrl.includes('/f/') || directUrl.includes('/v/') || directUrl.includes('/i/') || directUrl.includes('/d/') || directUrl.includes('bunkr.'))) {
              directUrl = '';
            }
          }

          const isInvalidUrlErr = (item.error || '').includes('Invalid URL');
          const isTransientTimeoutErr = (item.error || '').includes('ETIMEDOUT') || (item.error || '').includes('Tempo limite de conexão');
          const isBunkrPageOrOffErr = (item.error || '').includes('marcado como off-line') || (item.error || '').includes('página HTML em vez do arquivo');
          const shouldResetError = isInvalidUrlErr || isTransientTimeoutErr || (item.id && item.id.startsWith('bunkr_') && isBunkrPageOrOffErr);

          return {
            ...item,
            sendUrl: cleanSendUrl,
            url: item.url || null,
            directUrl: directUrl || null,
            referer: referer || item.referer || null,
            folderName: item.folderName || 'Downloads',
            status: (item.status === 'downloading' || item.status === 'paused' || item.status === 'failed' || shouldResetError) ? 'pending' : item.status,
            error: shouldResetError ? null : item.error,
            speed: 0,
            eta: 0
          };
        });
        console.log(`Fila persistida carregada com ${downloadQueue.length} itens.`);
        downloadQueue.forEach(qItem => {
          if (qItem.status === 'pending') {
            scheduleTorboxPreSubmit(qItem);
          }
        });
        processQueue();
      }
    } catch (err) {
      console.error('Erro ao carregar queue.json:', err);
    }
  }
}

// Criação da janela do Electron
function clampWindowBoundsToWorkArea(rawBounds, strictFullFit = true) {
  try {
    const displays = screen.getAllDisplays();
    const primary = screen.getPrimaryDisplay();
    let targetDisplay = primary;

    if (typeof rawBounds.x === 'number' && typeof rawBounds.y === 'number') {
      const centerX = rawBounds.x + (rawBounds.width || 1080) / 2;
      const centerY = rawBounds.y + (rawBounds.height || 720) / 2;
      const matched = displays.find(d => {
        const wa = d.workArea;
        return centerX >= wa.x && centerX <= wa.x + wa.width &&
               centerY >= wa.y && centerY <= wa.y + wa.height;
      });
      if (matched) targetDisplay = matched;
    }

    const wa = targetDisplay.workArea;
    const width = Math.min(Math.max(rawBounds.width || 1080, 980), wa.width);
    const height = Math.min(Math.max(rawBounds.height || 720, 680), wa.height);

    let x = typeof rawBounds.x === 'number' ? rawBounds.x : Math.round(wa.x + (wa.width - width) / 2);
    let y = typeof rawBounds.y === 'number' ? rawBounds.y : Math.round(wa.y + (wa.height - height) / 2);

    // Nunca permite que a barra de titulo fique acima do topo do monitor (y < wa.y)
    if (strictFullFit) {
      x = Math.max(wa.x, Math.min(x, wa.x + wa.width - width));
      y = Math.max(wa.y, Math.min(y, wa.y + wa.height - height));
    } else {
      x = Math.max(wa.x - Math.floor(width * 0.4), Math.min(x, wa.x + wa.width - 200));
      y = Math.max(wa.y, Math.min(y, wa.y + wa.height - 120));
    }

    return { width, height, x, y };
  } catch (e) {
    return { width: 1080, height: 720 };
  }
}

function centerMainWindowOnScreen() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    const wa = screen.getPrimaryDisplay().workArea;
    const cur = mainWindow.getBounds();
    const width = Math.min(Math.max(cur.width || 1080, 980), wa.width);
    const height = Math.min(Math.max(cur.height || 720, 680), wa.height);
    const x = Math.round(wa.x + (wa.width - width) / 2);
    const y = Math.round(wa.y + (wa.height - height) / 2);
    mainWindow.setBounds({ x, y, width, height });
    mainWindow.show();
    mainWindow.focus();
  } catch (e) {}
}

function createWindow() {
  const winState = config.windowState || { width: 1080, height: 720, isMaximized: false };
  const safeBounds = clampWindowBoundsToWorkArea(winState, true);

  const winOptions = {
    width: safeBounds.width,
    height: safeBounds.height,
    minWidth: 980,
    minHeight: 680,
    frame: true,
    show: true,
    titleBarStyle: 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false // Impede redução de velocidade da rede/timers quando o monitor apaga
    },
    icon: path.join(__dirname, 'renderer', 'icon.png')
  };

  if (typeof safeBounds.x === 'number' && typeof safeBounds.y === 'number') {
    winOptions.x = safeBounds.x;
    winOptions.y = safeBounds.y;
  }

  mainWindow = new BrowserWindow(winOptions);

  if (winState.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.show();
  mainWindow.focus();

  let saveStateTimeout = null;
  const saveWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
    clearTimeout(saveStateTimeout);
    saveStateTimeout = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
      const isMaximized = mainWindow.isMaximized();
      const rawBounds = mainWindow.getNormalBounds ? mainWindow.getNormalBounds() : mainWindow.getBounds();
      const clamped = clampWindowBoundsToWorkArea(rawBounds, false);
      config.windowState = {
        width: clamped.width,
        height: clamped.height,
        x: clamped.x,
        y: clamped.y,
        isMaximized: isMaximized
      };
      try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
      } catch (e) {}
    }, 500);
  };

  const keepWindowVisibleOnDisplayChange = () => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized() || mainWindow.isMaximized()) return;
    try {
      const cur = mainWindow.getBounds();
      const safe = clampWindowBoundsToWorkArea(cur, true);
      if (safe.x !== cur.x || safe.y !== cur.y || safe.width !== cur.width || safe.height !== cur.height) {
        mainWindow.setBounds(safe);
      }
    } catch (e) {}
  };

  screen.on('display-removed', keepWindowVisibleOnDisplayChange);
  screen.on('display-metrics-changed', keepWindowVisibleOnDisplayChange);

  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);
  mainWindow.on('maximize', saveWindowState);
  mainWindow.on('unmaximize', saveWindowState);

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission === 'notifications') {
      callback(true);
    } else {
      callback(false);
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    updateQueueUI();
    setTimeout(() => {
      checkUpdatesAutomaticallyOnStartup().catch(err => console.error('[AutoUpdater] Erro no startup check:', err));
    }, 1500);
  });

  mainWindow.on('close', (event) => {
    if (!isAppQuitting && config.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
      if (config.notificationsEnabled) {
        try {
          new Notification({
            title: 'Nexus Downloader',
            body: 'O Nexus continuará rodando em segundo plano na bandeja do sistema.'
          }).show();
        } catch (e) {}
      }
      return false;
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

let appTray = null;
let isAppQuitting = false;

function createTray() {
  if (appTray) return;

  let iconPath = path.join(__dirname, 'renderer', 'icon.png');
  if (!fs.existsSync(iconPath)) {
    iconPath = path.join(__dirname, 'renderer', 'assets', 'torbox_box_logo.png');
  }

  try {
    const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    appTray = new Tray(trayIcon);
    appTray.setToolTip('Nexus Downloader');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Abrir Nexus Downloader',
        click: () => {
          if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            const cur = mainWindow.getBounds();
            const safe = clampWindowBoundsToWorkArea(cur, true);
            if (!mainWindow.isMaximized() && (cur.y < safe.y || cur.x !== safe.x)) {
              mainWindow.setBounds(safe);
            }
            mainWindow.show();
            mainWindow.focus();
          }
        }
      },
      {
        label: 'Centralizar Janela na Tela',
        click: () => {
          centerMainWindowOnScreen();
        }
      },
      { type: 'separator' },
      {
        label: 'Sair do Nexus',
        click: () => {
          isAppQuitting = true;
          app.quit();
        }
      }
    ]);

    appTray.setContextMenu(contextMenu);

    const restoreWindow = () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    };

    appTray.on('click', restoreWindow);
    appTray.on('double-click', restoreWindow);
  } catch (err) {
    console.warn('[Tray] Erro ao criar ícone na bandeja do sistema:', err.message);
  }
}

// Configuração do Auto-Updater
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

function setupAutoUpdater() {
  autoUpdater.on('checking-for-update', () => {
    console.log('[AutoUpdater] Verificando atualizações...');
    if (mainWindow) mainWindow.webContents.send('updater-status', { status: 'checking', msg: 'Verificando atualizações...' });
  });

  autoUpdater.on('update-available', (info) => {
    console.log('[AutoUpdater] Nova atualização encontrada:', info.version);
    if (mainWindow) mainWindow.webContents.send('updater-status', { status: 'available', version: info.version, msg: `Nova versão v${info.version} disponível!` });
  });

  autoUpdater.on('update-not-available', () => {
    console.log('[AutoUpdater] Nenhuma atualização disponível.');
    if (mainWindow) mainWindow.webContents.send('updater-status', { status: 'not-available', msg: 'O sistema já está atualizado.' });
  });

  autoUpdater.on('error', (err) => {
    console.error('[AutoUpdater] Erro:', err);
    if (mainWindow) mainWindow.webContents.send('updater-status', { status: 'error', msg: 'Erro ao verificar atualização.' });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    if (mainWindow) {
      const bytesPerSecond = progressObj.bytesPerSecond || 0;
      const mbps = ((bytesPerSecond * 8) / (1024 * 1024)).toFixed(2);
      mainWindow.webContents.send('updater-status', {
        status: 'downloading',
        percent: progressObj.percent.toFixed(1),
        transferred: progressObj.transferred || 0,
        total: progressObj.total || 0,
        bytesPerSecond: bytesPerSecond,
        mbps: mbps
      });
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    console.log('[AutoUpdater] Atualização baixada e pronta para instalar.');
    if (mainWindow) {
      mainWindow.webContents.send('updater-status', {
        status: 'downloaded',
        version: info.version,
        msg: `Versão v${info.version} pronta! Reinicie para instalar.`
      });
    }
  });
}

async function checkUpdatesAutomaticallyOnStartup() {
  console.log('[AutoUpdater] Iniciando verificação automática de atualizações no startup (GitHub API + electron-updater)...');
  const currentVersion = app.getVersion();

  try {
    const release = await fetchLatestGitHubRelease();
    if (release) {
      cachedLatestRelease = release;
      const remoteVersion = release.tag_name || release.name || currentVersion;
      const updateAvailable = isNewerVersion(remoteVersion, currentVersion);

      console.log(`[AutoUpdater] Startup Check: Versão local=v${currentVersion}, Remota=v${remoteVersion.replace(/^v/i, '')}, Disponível=${updateAvailable}`);

      if (updateAvailable) {
        if (Notification.isSupported()) {
          try {
            new Notification({
              title: 'Nexus Downloader',
              body: `Nova versão v${remoteVersion.replace(/^v/i, '')} disponível! Clique para abrir e atualizar.`,
              icon: path.join(__dirname, 'renderer', 'icon.png')
            }).show();
          } catch (e) {}
        }

        const payload = {
          status: 'available',
          updateAvailable: true,
          currentVersion,
          version: remoteVersion.replace(/^v/i, ''),
          title: release.name || `Nova Versão v${remoteVersion.replace(/^v/i, '')} Disponível`,
          body: release.body || 'Melhorias de desempenho e correções gerais de estabilidade.',
          publishedAt: release.published_at,
          assets: release.assets || [],
          msg: `Nova versão v${remoteVersion.replace(/^v/i, '')} disponível!`
        };

        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('updater-status', payload);
        }
        return;
      }
    }
  } catch (err) {
    console.warn('[AutoUpdater] Startup Check via GitHub Releases falhou:', err.message);
  }

  // Fallback para electron-updater se GitHub API não detectar
  try {
    const result = await autoUpdater.checkForUpdates();
    if (result && result.updateInfo && isNewerVersion(result.updateInfo.version, currentVersion)) {
      console.log('[AutoUpdater] Startup Check via electron-updater: Atualização encontrada:', result.updateInfo.version);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater-status', {
          status: 'available',
          version: result.updateInfo.version,
          msg: `Nova versão v${result.updateInfo.version} disponível!`
        });
      }
    }
  } catch (err) {
    console.warn('[AutoUpdater] Startup Check via electron-updater falhou:', err.message);
  }
}

function ensureWindowsShortcutsUpdated() {
  if (process.platform !== 'win32') return;
  const currentExePath = process.execPath;
  if (currentExePath.toLowerCase().includes('electron.exe')) return;

  const tempDir = app.getPath('temp');
  const psScriptPath = path.join(tempDir, 'nexus_update_shortcuts_startup.ps1');

  const psScriptContent = `$currentExe = "${currentExePath.replace(/\\/g, '\\\\')}"
$wsh = New-Object -ComObject WScript.Shell

$desktopPath = [System.Environment]::GetFolderPath('Desktop')
$commonDesktop = [System.Environment]::GetFolderPath('CommonDesktopDirectory')
$startMenuPath = [System.Environment]::GetFolderPath('StartMenu')
$programsPath = [System.Environment]::GetFolderPath('Programs')
$commonProgramsPath = [System.Environment]::GetFolderPath('CommonPrograms')

$targetDirs = @($desktopPath, $commonDesktop, $startMenuPath, $programsPath, $commonProgramsPath)

foreach ($dir in $targetDirs) {
  if ($dir -and (Test-Path $dir)) {
    Get-ChildItem -Path $dir -Filter "*Nexus*.lnk" -ErrorAction SilentlyContinue | ForEach-Object {
      try {
        $sc = $wsh.CreateShortcut($_.FullName)
        if ($sc.TargetPath -ne $currentExe) {
          $sc.TargetPath = $currentExe
          $sc.WorkingDirectory = [System.IO.Path]::GetDirectoryName($currentExe)
          $sc.IconLocation = "$currentExe,0"
          $sc.Save()
        }
      } catch {}
    }
  }
}
`;

  try {
    fs.writeFileSync(psScriptPath, psScriptContent, 'utf8');
    const child = child_process.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScriptPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
  } catch (e) {
    console.warn('[Shortcuts Manager] Erro ao verificar atalhos do Windows no startup:', e.message);
  }
}

// Inicializa a janela quando o app estiver pronto
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  createTray();
  loadQueue();
  ensureWindowsShortcutsUpdated();

  // Tenta inicializar o cliente do Google com credenciais existentes
  initGoogleClient();

  // Inicializa a Telemetria e o Bridge Server local para a Extensão
  try {
    initTelemetry('C:\\Users\\alazt\\Documents\\GitHub\\Projetos\\Telemetria\\Nexus Downloader');
    initAdaptiveLearner(USER_DATA_PATH, {
      isEnabled: () => config.adaptiveLearningEnabled !== false,
      telemetryDir: getTelemetryLogsDir()
    });
    startBridgeServer({
      getQueue: () => downloadQueue,
      scanUrl: async (targetUrl) => {
        try {
          console.log(`[Bridge Server] Requisitada varredura desktop para URL: ${targetUrl}`);
          const results = await scanSingleUrl(targetUrl);
          return results || [];
        } catch (err) {
          console.warn(`[Bridge Server] Erro ao varrer link ${targetUrl}:`, err.message);
          throw err;
        }
      },
      addItemsToQueue: async (items, telemetryEnabled) => {
        try {
          const expandedFiles = [];
          for (const item of items) {
            const itemUrl = item.url || item.sourceUrl || item.directUrl || '';
            try {
              const cachedUrlMeta = lookupResolvedUrlMeta(itemUrl);
              if (cachedUrlMeta) {
                const curCandidate = String(item.filename || item.name || '').trim();
                if (cachedUrlMeta.name && (!curCandidate || isPlaceholderFilename(curCandidate))) {
                  item.filename = cachedUrlMeta.name;
                  item.name = cachedUrlMeta.name;
                }
                if (cachedUrlMeta.size > 0 && !item.size) {
                  item.size = cachedUrlMeta.size;
                }
              }
            } catch (eCacheLookup) {}
            try {
              recordCaptureEvent({
                itemUrl,
                originPageUrl: item.originPageUrl || item.pageUrl || item.referer || '',
                originTitle: item.originPageTitle || item.albumTitle || '',
                selectorHint: item.selectorHint || '',
                service: item.service || detectHosterNameFromUrl(itemUrl)
              });
            } catch (eCapTop) {}

            // Se for OneDrive/SharePoint com cookies da extensao, importa imediatamente na sessao isolada
            const isOneDriveItemPre = itemUrl && (isOneDriveUrl(itemUrl) || item.service === 'Microsoft OneDrive' || item.service === 'onedrive');
            if (isOneDriveItemPre && (item.cookieHeader || item.oneDriveCookie)) {
              try {
                await importOneDriveCookies(itemUrl, item.cookieHeader || item.oneDriveCookie);
              } catch (eOdCk) {}
            }

            // Se for uma pasta ou álbum que agrupa múltiplos arquivos, expande via scanner nativo
            const isAlbumOrFolder = itemUrl && (
              (isBunkrUrl(itemUrl) && itemUrl.includes('/a/')) ||
              (isMediaFireUrl(itemUrl) && itemUrl.includes('/folder/')) ||
              (isGoFileUrl(itemUrl) && itemUrl.includes('/d/') && !item.fileId && !item.id?.startsWith('gofile_')) ||
              (isTeraBoxUrl(itemUrl) && (itemUrl.includes('/s/') || itemUrl.includes('/sharing/')) && !item.teraboxDlink) ||
              (isSendUrl(itemUrl) && itemUrl.includes('/s/')) ||
              (isOneDriveItemPre && !item.oneDriveDirectUrl && !(item.directUrl && String(item.directUrl).toLowerCase().includes('download.aspx')) && !(item.id && String(item.id).startsWith('onedrive_'))) ||
              (itemUrl.includes('drive.google.com') && itemUrl.includes('/folders/') && !item.gdriveFileId && !item.fileId && !(item.id && String(item.id).startsWith('gdrive_')))
            );

            if (isAlbumOrFolder) {
              try {
                console.log(`[Bridge Server] Expandindo pasta/álbum do provedor: ${itemUrl}`);
                const scanned = await scanSingleUrl(itemUrl);
                if (scanned && scanned.length > 0) {
                  scanned.forEach(s => {
                    s.source = 'extension';
                    s.origin = 'extension';
                    s.isWeb = true;
                    if (item.routingMode) s.routingMode = item.routingMode;
                  });
                  expandedFiles.push(...scanned);
                  continue;
                }
              } catch (scanErr) {
                console.warn(`[Bridge Server] Aviso ao expandir URL via scanner: ${scanErr.message}`);
              }
            }

            // Arquivo avulso ou link direto da extensão
            const rawItemUrl = item.url || item.sourceUrl || item.directUrl || '';
            const isBunkr = (item.id && String(item.id).startsWith('bunkr_')) || isBunkrUrl(rawItemUrl) || item.service === 'Bunkr';
            const isFilester = (item.id && String(item.id).startsWith('filester_')) || isFilesterUrl(rawItemUrl) || item.service === 'Filester' || item.service === 'filester';
            const isMegaUp = (item.id && String(item.id).startsWith('megaup_')) || rawItemUrl.includes('megaup.net') || item.service === 'MegaUp' || item.service === 'megaup';
            const isViking = (item.id && (String(item.id).startsWith('vik1ng_') || String(item.id).startsWith('viking_'))) || isVikingFileUrl(rawItemUrl) || item.service === 'Vik1ngFile' || item.service === 'vikingfile';
            const isFileditch = (item.id && String(item.id).startsWith('fileditch_')) || isFileditchUrl(rawItemUrl) || item.service === 'FileDitch' || item.service === 'fileditch';

            const isGdrive = (item.id && String(item.id).startsWith('gdrive_')) || !!item.gdriveFileId || isGoogleDriveUrl(rawItemUrl) || item.service === 'Google Drive' || item.service === 'gdrive';
            const isMediaFire = (item.id && String(item.id).startsWith('mediafire_')) || isMediaFireUrl(rawItemUrl) || isMediaFireUrl(item.mediafireUrl) || item.service === 'MediaFire' || item.service === 'mediafire';
            const isDataNodes = (item.id && String(item.id).startsWith('datanodes_')) || isDataNodesUrl(rawItemUrl) || item.service === 'DataNodes' || item.service === 'datanodes';
            const isFileKeeper = (item.id && String(item.id).startsWith('filekeeper_')) || isFileKeeperUrl(rawItemUrl) || item.service === 'FileKeeper' || item.service === 'filekeeper';
            const is1Fichier = (item.id && (String(item.id).startsWith('1fichier_') || String(item.id).startsWith('onefichier_'))) || rawItemUrl.toLowerCase().includes('1fichier.com') || item.service === '1Fichier' || item.service === '1fichier';
            const isRapidgator = (item.id && String(item.id).startsWith('rapidgator_')) || rawItemUrl.toLowerCase().includes('rapidgator') || rawItemUrl.toLowerCase().includes('rg.to') || item.service === 'Rapidgator' || item.service === 'rapidgator';
            const isMultiUp = (item.id && String(item.id).startsWith('multiup_')) || rawItemUrl.toLowerCase().includes('multiup.io') || rawItemUrl.toLowerCase().includes('multiup.org') || item.service === 'MultiUp' || item.service === 'multiup';
            const isSendItem = (item.id && String(item.id).startsWith('send_')) || isSendUrl(rawItemUrl) || item.service === 'Send' || item.service === 'send';
            const isOneDriveItem = (item.id && String(item.id).startsWith('onedrive_')) || isOneDriveUrl(rawItemUrl) || isOneDriveUrl(item.oneDriveUrl) || item.service === 'Microsoft OneDrive' || item.service === 'onedrive';
            const psnInfo = parsePlayStationCdnInfo(rawItemUrl, item.filename || item.name || '');
            const isPlayStation = (item.id && String(item.id).startsWith('psn_')) || !!psnInfo || item.service === 'PlayStation' || item.service === 'playstation';

            // Resolve links de espelhos MultiUp.io / MultiUp.org automaticamente para o melhor hoster valido + lista de espelhos de failover
            if (isMultiUp && rawItemUrl) {
              try {
                const muFiles = await scanMultiUpLink(rawItemUrl);
                if (muFiles && muFiles.length > 0) {
                  muFiles.forEach(mf => {
                    mf.source = 'extension';
                    mf.origin = 'extension';
                    mf.isWeb = true;
                    mf.originPageUrl = item.originPageUrl || item.pageUrl || null;
                    mf.originPageTitle = item.originPageTitle || item.albumTitle || null;
                  });
                  expandedFiles.push(...muFiles);
                  continue;
                }
              } catch (eMu) {
                console.warn(`[Bridge Server] Aviso ao resolver MultiUp (${rawItemUrl}):`, eMu.message);
              }
            }

            // Links Send.now / Send.cm com roteamento Torbox -> Nexus:
            // Enfileira IMEDIATAMENTE (<50ms) sem bloquear a UI por 7 segundos; o worker resolve no Torbox e atualiza nome/tamanho ao vivo!
            if (isSendItem && rawItemUrl && isSendUrl(rawItemUrl)) {
              const wantTorboxSend = shouldUseTorboxForItem(item, 'send');
              if (wantTorboxSend && config.torboxApiKey && config.torboxApiKey.trim().length > 0 && !rawItemUrl.includes('/s/')) {
                const sendCodeMatch = rawItemUrl.match(/\/(?:d\/|f\/)?([a-zA-Z0-9_-]{4,})(?:[/?#]|$)/i);
                const sendCode = (sendCodeMatch && sendCodeMatch[1]) || crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12);
                const rawName = String(item.filename || item.name || '').replace(/^.*[/\\]/, '').trim();
                const isRawPureCodePlaceholder = !rawName || /^(?:send(?:\.cm|\.now)?|download|arquivo|file|click\s*here|free\s*download)(?:[._\-\s]|$)/i.test(rawName);
                const displayName = isRawPureCodePlaceholder ? `Send_${sendCode}` : rawName;
                expandedFiles.push({
                  id: `send_${sendCode}`,
                  fileId: `send_${sendCode}`,
                  numericId: sendCode,
                  name: displayName,
                  folderName: item.folderName || null,
                  isPlaceholderName: isPlaceholderFilename(displayName),
                  url: rawItemUrl,
                  sendUrl: rawItemUrl,
                  sourceUrl: rawItemUrl,
                  originalUrl: rawItemUrl,
                  originPageUrl: item.originPageUrl || item.pageUrl || null,
                  originPageTitle: item.originPageTitle || item.albumTitle || null,
                  directUrl: '',
                  downloadUrl: '',
                  size: item.size || 0,
                  sizeFormatted: item.sizeFormatted || '',
                  service: 'Send',
                  type: item.type || '.Arquivo',
                  routingMode: 'torbox_nexus',
                  isTorbox: true,
                  isCloudProcessing: true,
                  cloudProgress: 0,
                  cloudStatus: 'Enviando para o Torbox...',
                  cloudMessage: 'Enviando link para o Torbox...',
                  source: 'extension',
                  origin: 'extension',
                  isWeb: true,
                  isHttpDirect: true
                });
                continue;
              }

              const curSendNm = String(item.filename || item.name || '').trim();
              if (!curSendNm || isPlaceholderFilename(curSendNm) || !item.size) {
                try {
                  const sendScanned = await scanSendLink(rawItemUrl);
                  if (sendScanned && sendScanned.length > 0) {
                    sendScanned.forEach(sf => {
                      sf.source = 'extension';
                      sf.origin = 'extension';
                      sf.isWeb = true;
                      sf.originPageUrl = item.originPageUrl || item.pageUrl || null;
                      sf.originPageTitle = item.originPageTitle || item.albumTitle || null;
                      if (item.routingMode) sf.routingMode = item.routingMode;
                      // NUNCA sobrescreve um nome contextual da extensao por um placeholder "send_codigo"
                      if (isPlaceholderFilename(sf.name) && curSendNm && !/^send_/i.test(curSendNm)) {
                        sf.name = curSendNm;
                        sf.isPlaceholderName = isPlaceholderFilename(curSendNm);
                      }
                      if (item.folderName && (!sf.folderName || sf.folderName === 'Downloads')) {
                        sf.folderName = item.folderName;
                      }
                      const splitGrp = extractSplitBaseGroupName(sf.name);
                      if (splitGrp) {
                        sf.folderName = splitGrp;
                        sf.relativePath = `${sanitizePathSegment(splitGrp)}/${sanitizePathSegment(sf.name)}`;
                        sf.preserveRelativePath = true;
                        sf.isAvulso = false;
                        sf.isSingleFile = false;
                      } else if (sf.folderName) {
                        sf.relativePath = `${sanitizePathSegment(sf.folderName)}/${sanitizePathSegment(sf.name)}`;
                      }
                    });
                    expandedFiles.push(...sendScanned);
                    continue;
                  }
                } catch (sendScanErr) {
                  console.warn(`[Bridge Server] Aviso ao enriquecer Send ${rawItemUrl}:`, sendScanErr.message);
                }
              }
            }

            // Ignora paginas intermediarias /download do DataNodes sem codigo de arquivo real
            if (isDataNodes && rawItemUrl && /^https?:\/\/(?:www\.)?datanodes\.to\/download(?:[/?#]|$)/i.test(rawItemUrl)) {
              console.log(`[Bridge Server] Ignorando URL intermediaria sem codigo do DataNodes: ${rawItemUrl}`);
              continue;
            }

            // Enriquece metadados reais de links DataNodes capturados pela extensao antes de enfileirar
            // Se roteado para Torbox -> Nexus, enfileira IMEDIATAMENTE (<50ms) sem bloquear a interface
            if (isDataNodes && rawItemUrl && rawItemUrl.includes('datanodes.to/') && !rawItemUrl.endsWith('/download')) {
              const wantTorboxDn = shouldUseTorboxForItem(item, 'datanodes');
              if (wantTorboxDn && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
                const dnMatch = rawItemUrl.match(/datanodes\.to\/([a-zA-Z0-9_-]+)/i);
                const dnCode = (dnMatch && dnMatch[1] && dnMatch[1] !== 'download')
                  ? dnMatch[1]
                  : crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12);
                const rawName = String(item.filename || item.name || '').replace(/^.*[/\\]/, '').trim();
                const isRawPureDnPlaceholder = !rawName || /^(?:datanodes|download|arquivo|file|click\s*here|free\s*download)(?:[._\-\s]|$)/i.test(rawName);
                const dnDisplayName = isRawPureDnPlaceholder ? `DataNodes_${dnCode}` : rawName;
                expandedFiles.push({
                  id: `datanodes_${dnCode}`,
                  fileId: dnCode,
                  numericId: dnCode,
                  name: dnDisplayName,
                  folderName: item.folderName || null,
                  isPlaceholderName: isPlaceholderFilename(dnDisplayName),
                  url: rawItemUrl,
                  sourceUrl: rawItemUrl,
                  originalUrl: rawItemUrl,
                  originPageUrl: item.originPageUrl || item.pageUrl || null,
                  originPageTitle: item.originPageTitle || item.albumTitle || null,
                  directUrl: '',
                  downloadUrl: '',
                  size: item.size || 0,
                  sizeFormatted: item.sizeFormatted || '',
                  service: 'DataNodes',
                  type: item.type || '.Arquivo',
                  routingMode: 'torbox_nexus',
                  isTorbox: true,
                  isCloudProcessing: true,
                  cloudProgress: 0,
                  cloudStatus: 'Enviando para o Torbox...',
                  cloudMessage: 'Enviando link para o Torbox...',
                  source: 'extension',
                  origin: 'extension',
                  isWeb: true,
                  isHttpDirect: true
                });
                continue;
              }
              const curNm = String(item.filename || item.name || '').trim();
              if (!curNm || /^(datanodes|download|arquivo|free\s*download|click\s*here)/i.test(curNm) || !item.size) {
                let dnScanned = null;
                for (let dnTry = 0; dnTry < 2; dnTry++) {
                  try {
                    dnScanned = await scanDataNodesLink(rawItemUrl);
                    if (dnScanned && dnScanned.length > 0 && dnScanned[0].name && !/^(datanodes_|download)/i.test(dnScanned[0].name)) {
                      break;
                    }
                  } catch (dnScanErr) {
                    console.warn(`[Bridge Server] Aviso ao enriquecer DataNodes (tentativa ${dnTry + 1}) ${rawItemUrl}:`, dnScanErr.message);
                  }
                  if (dnTry === 0) await new Promise(r => setTimeout(r, 600));
                }
                if (dnScanned && dnScanned.length > 0) {
                  const dnFirst = dnScanned[0];
                  dnFirst.source = 'extension';
                  dnFirst.origin = 'extension';
                  dnFirst.isWeb = true;
                  if (item.routingMode) dnFirst.routingMode = item.routingMode;
                  const splitGrp = extractSplitBaseGroupName(dnFirst.name);
                  if (splitGrp) {
                    dnFirst.folderName = splitGrp;
                    dnFirst.relativePath = `${sanitizePathSegment(splitGrp)}/${sanitizePathSegment(dnFirst.name)}`;
                    dnFirst.preserveRelativePath = true;
                    dnFirst.isAvulso = false;
                    dnFirst.isSingleFile = false;
                  }
                  expandedFiles.push(dnFirst);
                  continue;
                }
              }
            }

            let itemId = item.id;
            let fileId = item.fileId || null;
            let resolvedNumericId = item.numericId || null;

            if (isBunkr) {
              const bunkrMatch = rawItemUrl.match(/\/(?:f|v|i|d)\/([a-zA-Z0-9_-]+)/i);
              fileId = item.bunkrSlug || item.fileId || (bunkrMatch ? bunkrMatch[1] : null);
              if (!itemId && fileId) itemId = `bunkr_${fileId}`;
              const cleanBunkrNm = String(item.filename || item.name || '')
                .replace(/\s*(?:-|\|)\s*Bunkr.*$/i, '')
                .replace(/^Download\s+/i, '')
                .trim();
              if (cleanBunkrNm) {
                item.filename = cleanBunkrNm;
                item.name = cleanBunkrNm;
              }
              if (item.folderName && /\s*(?:-|\|)\s*Bunkr/i.test(String(item.folderName))) {
                item.folderName = null;
              }
              if (fileId && rawItemUrl && (!item.size || item.size < 16384 || !resolvedNumericId || !cleanBunkrNm || isPlaceholderFilename(cleanBunkrNm))) {
                try {
                  const bkScanned = await scanBunkrLink(rawItemUrl);
                  if (bkScanned && bkScanned[0]) {
                    const bkFirst = bkScanned[0];
                    if (bkFirst.name && !isPlaceholderFilename(bkFirst.name)) {
                      item.filename = bkFirst.name;
                      item.name = bkFirst.name;
                    }
                    if (bkFirst.size && bkFirst.size > (item.size || 0)) {
                      item.size = bkFirst.size;
                      item.sizeFormatted = bkFirst.sizeFormatted || formatBytes(bkFirst.size);
                    }
                    if (bkFirst.numericId && !resolvedNumericId) {
                      resolvedNumericId = bkFirst.numericId;
                    }
                  }
                } catch (eBkEnrich) {
                  console.warn(`[Bridge Server] Aviso ao enriquecer Bunkr ${rawItemUrl}:`, eBkEnrich.message);
                }
              }
            } else if (isMediaFire) {
              const mfParsed = parseMediaFireUrl(item.mediafireUrl || rawItemUrl);
              const mfKey = resolvedNumericId || (mfParsed && mfParsed.key) || null;
              if (mfKey) {
                resolvedNumericId = mfKey;
                fileId = fileId || `mf_${mfKey}`;
                if (!itemId || itemId === 'mf-current' || !String(itemId).startsWith('mediafire_')) {
                  itemId = `mediafire_${mfKey}`;
                }
              }
            } else if (isGdrive) {
              const gParsed = extractDriveId(rawItemUrl) || extractDriveId(item.directUrl || '') || extractDriveId(item.downloadUrl || '');
              fileId = item.gdriveFileId || item.fileId || (gParsed && !gParsed.isFolder ? gParsed.id : null);
              if (!itemId && fileId) itemId = `gdrive_${fileId}`;
            } else if (isFilester) {
              const fsMatch = rawItemUrl.match(/\/d\/([a-zA-Z0-9_-]+)/i);
              fileId = item.fileId || (fsMatch ? fsMatch[1] : null);
              if (!itemId && fileId) itemId = `filester_${fileId}`;
            } else if (isMegaUp) {
              if (!itemId) itemId = `megaup_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
            } else if (isViking) {
              const vkMatch = rawItemUrl.match(/\/(?:f|d)\/([a-zA-Z0-9_-]+)/i);
              fileId = item.fileId || (vkMatch ? vkMatch[1] : null);
              if (!itemId && fileId) itemId = `vik1ng_${fileId}`;
              else if (!itemId) itemId = `vik1ng_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
            } else if (isFileditch) {
              const fdMatch = crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 16);
              fileId = item.fileId || fdMatch;
              if (!itemId && fileId) itemId = `fileditch_${fileId}`;
              else if (!itemId) itemId = `fileditch_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
            } else if (isDataNodes) {
              const dnMatch = rawItemUrl.match(/datanodes\.to\/([a-zA-Z0-9_-]+)/i);
              const dnCode = (dnMatch && dnMatch[1] !== 'download') ? dnMatch[1] : null;
              fileId = item.fileId || dnCode || crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12);
              if (!itemId || itemId === 'datanodes_download') itemId = `datanodes_${fileId}`;
            } else if (isFileKeeper) {
              const fkMatch = rawItemUrl.match(/filekeeper\.net\/([a-zA-Z0-9_-]+)/i);
              fileId = item.fileId || (fkMatch ? fkMatch[1] : crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12));
              if (!itemId) itemId = `filekeeper_${fileId}`;
            } else if (is1Fichier) {
              const f1CodeM = String(rawItemUrl).match(/1fichier\.com\/\?([a-zA-Z0-9_-]{6,40})/i);
              const f1Code = (f1CodeM && f1CodeM[1]) || crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12);
              fileId = item.fileId || f1Code;
              resolvedNumericId = resolvedNumericId || f1Code;
              if (!itemId) itemId = `1fichier_${fileId}`;
              const curF1Nm = String(item.filename || item.name || '').trim();
              if (!curF1Nm || isPlaceholderFilename(curF1Nm) || !item.size) {
                try {
                  const f1Scanned = await scan1FichierLink(rawItemUrl);
                  if (f1Scanned && f1Scanned[0]) {
                    if (f1Scanned[0].name && !isPlaceholderFilename(f1Scanned[0].name)) {
                      item.filename = f1Scanned[0].name;
                      item.name = f1Scanned[0].name;
                      item.folderName = item.folderName || f1Scanned[0].folderName;
                      item.relativePath = f1Scanned[0].relativePath;
                      item.preserveRelativePath = f1Scanned[0].preserveRelativePath;
                    }
                    if (f1Scanned[0].size > 0 && !item.size) {
                      item.size = f1Scanned[0].size;
                      item.sizeFormatted = f1Scanned[0].sizeFormatted;
                    }
                  }
                } catch (eF1) {}
              }
            } else if (isRapidgator) {
              const rgInfo = parseRapidgatorUrlInfo(rawItemUrl);
              const rgCode = (rgInfo && rgInfo.code) || crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12);
              fileId = item.fileId || rgCode;
              resolvedNumericId = resolvedNumericId || rgCode;
              if (!itemId) itemId = `rapidgator_${fileId}`;
              // Remove sufixo .html de links Rapidgator (ex: Hyrule_WAoI(...).nup.zip.001.html -> Hyrule_WAoI(...).nup.zip.001)
              const curCandidateNm = String(item.filename || item.name || '').replace(/\.html?$/i, '').trim();
              if (rgInfo && rgInfo.fileName && (!curCandidateNm || isPlaceholderFilename(curCandidateNm))) {
                item.filename = rgInfo.fileName;
                item.name = rgInfo.fileName;
              } else if (curCandidateNm) {
                item.filename = curCandidateNm;
                item.name = curCandidateNm;
              }
              const rgSplitGrp = extractSplitBaseGroupName(item.filename || item.name || '');
              if (rgSplitGrp && !item.folderName) {
                item.folderName = sanitizePathSegment(rgSplitGrp);
                item.relativePath = `${item.folderName}/${sanitizePathSegment(item.filename || item.name)}`;
                item.preserveRelativePath = true;
              }
            } else if (isSendItem) {
              const sendMatch = rawItemUrl.match(/\/(?:d\/|f\/)?([a-zA-Z0-9_-]{4,})(?:[/?#]|$)/i);
              const sendCode = (sendMatch && sendMatch[1]) || crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 12);
              fileId = item.fileId || `send_${sendCode}`;
              resolvedNumericId = resolvedNumericId || sendCode;
              if (!itemId) itemId = `send_${sendCode}`;
            } else if (isOneDriveItem) {
              const odHash = crypto.createHash('sha256').update(String(item.oneDriveDirectUrl || item.directUrl || rawItemUrl || item.name || Date.now())).digest('hex').slice(0, 16);
              fileId = item.fileId || `od_${odHash}`;
              resolvedNumericId = resolvedNumericId || fileId;
              if (!itemId) itemId = `onedrive_${odHash}`;
            } else if (isPlayStation) {
              const psHash = crypto.createHash('sha256').update(String(rawItemUrl)).digest('hex').slice(0, 16);
              fileId = item.fileId || `psn_${psHash}`;
              if (!itemId) itemId = `psn_${psHash}`;
            }

            if (!itemId) {
              itemId = `ext_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
            }

            let resolvedService = item.service;
            if (!resolvedService || resolvedService === 'Extension' || resolvedService === 'Web' || resolvedService === 'DirectLink') {
              if (isBunkr) resolvedService = 'Bunkr';
              else if (isGdrive) resolvedService = 'Google Drive';
              else if (isDataNodes) resolvedService = 'DataNodes';
              else if (isFileKeeper) resolvedService = 'FileKeeper';
              else if (is1Fichier) resolvedService = '1Fichier';
              else if (isRapidgator) resolvedService = 'Rapidgator';
              else if (isSendItem) resolvedService = 'Send';
              else if (isOneDriveItem) resolvedService = 'Microsoft OneDrive';
              else if (isPlayStation) resolvedService = 'PlayStation';
              else if (isFilester) resolvedService = 'Filester';
              else if (isMegaUp) resolvedService = 'MegaUp';
              else if (isViking) resolvedService = 'Vik1ngFile';
              else if (isMediaFireUrl(rawItemUrl)) resolvedService = 'MediaFire';
              else if (isGoFileUrl(rawItemUrl)) resolvedService = 'GoFile';
              else resolvedService = 'generic';
            }

            const itemBaseName = item.filename || item.name || 'download';
            const commonBatchId = item.batchId || (items.length > 1 ? `ext_batch_${Date.now()}` : null);
            const commonFolder = item.folderName || (psnInfo ? psnInfo.folderName : null) || (isMegaUp ? 'MegaUp' : (isFilester ? 'Filester' : (isViking ? 'Vik1ngFile' : (item.albumTitle || item.albumName || null))));
            const computedRelPath = item.relativePath || (psnInfo ? `${psnInfo.folderName}/${itemBaseName}` : null);
            const hasNestedRelPath = !!(computedRelPath && (computedRelPath.includes('/') || computedRelPath.includes('\\')));

            const resolvedMfUrl = item.mediafireUrl || (isMediaFireUrl(rawItemUrl) ? rawItemUrl : null);
            const hasDirectMfCdn = item.directUrl && /^https?:\/\/download\d*\.mediafire\.com\//i.test(item.directUrl);

            expandedFiles.push({
              id: itemId,
              fileId: fileId,
              gdriveFileId: item.gdriveFileId || (isGdrive ? fileId : null),
              resourceKey: item.resourceKey || null,
              numericId: resolvedNumericId,
              name: itemBaseName,
              url: item.url || rawItemUrl,
              directUrl: isMediaFire ? (hasDirectMfCdn ? item.directUrl : '') : (item.directUrl || item.url || rawItemUrl),
              sourceUrl: item.sourceUrl || item.url || rawItemUrl,
              originalUrl: item.originalUrl || item.sourceUrl || item.url || rawItemUrl,
              originPageUrl: item.originPageUrl || item.pageUrl || null,
              originPageTitle: item.originPageTitle || item.albumTitle || null,
              downloadUrl: isMediaFire ? (hasDirectMfCdn ? item.directUrl : '') : (item.downloadUrl || item.directUrl || item.url || rawItemUrl),
              bunkrPageUrl: isBunkr ? (item.url || item.sourceUrl || rawItemUrl) : null,
              mediafireUrl: resolvedMfUrl,
              oneDriveUrl: isOneDriveItem ? (item.oneDriveUrl || item.originPageUrl || item.sourceUrl || item.url || rawItemUrl) : null,
              oneDriveDirectUrl: isOneDriveItem ? (item.oneDriveDirectUrl || item.directUrl || item.downloadUrl || null) : null,
              oneDriveCookie: isOneDriveItem ? (item.oneDriveCookie || item.cookieHeader || null) : null,
              size: item.size || 0,
              sizeFormatted: item.sizeFormatted || '',
              service: resolvedService,
              type: item.type || (isPlayStation ? '.Pkg' : '.Arquivo'),
              folderName: commonFolder,
              folderPath: item.folderPath || null,
              relativePath: computedRelPath,
              preserveRelativePath: item.preserveRelativePath !== undefined ? !!item.preserveRelativePath : ((isGdrive || isPlayStation) && hasNestedRelPath),
              batchId: commonBatchId,
              source: 'extension',
              origin: 'extension',
              isWeb: true,
              referer: isPlayStation ? '' : (item.referer || item.sourceUrl || (isGdrive ? 'https://drive.google.com/' : (isFilester ? 'https://filester.sh/' : (isMegaUp ? (item.url || 'https://megaup.net/') : (isViking ? 'https://vikingfile.com/' : null))))),
              cookieHeader: item.cookieHeader || null,
              megaFolderId: item.megaFolderId || null,
              megaNodeId: item.megaNodeId || null,
              megaFileKeyHex: item.megaFileKeyHex || null,
              headers: item.headers || null,
              routingMode: item.routingMode || null,
              isHttpDirect: item.isHttpDirect !== undefined ? item.isHttpDirect : true
            });
          }

          if (expandedFiles.length > 0) {
            console.log(`[Bridge Server] Adicionando ${expandedFiles.length} arquivos à fila de download`);
            addFilesToQueue(expandedFiles);
          }
        } catch (err) {
          console.error('[Bridge Server] Erro em addItemsToQueue:', err);
        }
      },
      clearCompleted: () => {
        downloadQueue = downloadQueue.filter(item => item.status !== 'completed' && item.status !== 'failed');
        saveQueue();
        updateQueueUI();
      },
      cancelAll: () => {
        downloadQueue.forEach(item => {
          if (item.status === 'downloading' || item.status === 'pending') {
            item.status = 'paused';
          }
        });
        for (const [fileId, active] of activeDownloads.entries()) {
          if (active && active.abortController) {
            active.abortController.abort();
          }
        }
        activeDownloads.clear();
        stopPowerSaveBlocker();
        updateQueueUI();
      },
      getConfig: () => config,
      setConfig: (newCfg) => {
        if (!newCfg || typeof newCfg !== 'object') return;
        const hasTorboxSvcUpdate = !!(newCfg.torboxForServices && typeof newCfg.torboxForServices === 'object');
        config = {
          ...config,
          ...newCfg,
          downloadModes: {
            ...config.downloadModes,
            ...(newCfg.downloadModes || {})
          },
          torboxForServices: {
            ...config.torboxForServices,
            ...(newCfg.torboxForServices || {})
          },
          serviceMaxConcurrent: {
            ...config.serviceMaxConcurrent,
            ...(newCfg.serviceMaxConcurrent || {})
          }
        };
        if (hasTorboxSvcUpdate) {
          config.torboxServicesUpdatedAt = Date.now();
        }
        saveConfig();
        if (hasTorboxSvcUpdate) {
          downloadQueue.forEach(item => {
            if (item.status === 'pending') {
              const sKey = getItemServiceKey(item);
              if (shouldUseTorboxForItem(item, sKey)) {
                item.routingMode = 'torbox_nexus';
                if (!item.torboxId) scheduleTorboxPreSubmit(item);
              } else {
                item.routingMode = 'nexus_only';
                item.isTorbox = false;
                delete item.torboxType;
                delete item.torboxId;
                delete item.torboxFileId;
                item.isCloudProcessing = false;
                delete item.cloudMessage;
                delete item.cloudProgress;
                delete item.cloudStatus;
              }
            }
          });
          updateQueueUI();
          processQueue();
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('config-updated', config);
        }
      },
      getSpeedStats: () => {
        let totalSpeedBytes = 0;
        let activeCount = 0;
        activeDownloads.forEach(act => {
          if (act && act.queueItem && act.queueItem.speed) {
            totalSpeedBytes += act.queueItem.speed;
            activeCount++;
          }
        });
        return {
          speedMBs: parseFloat((totalSpeedBytes / (1024 * 1024)).toFixed(2)),
          activeCount
        };
      },
      getPendingHandoffs: () => {
        const now = Date.now();
        const active = [];
        for (const [id, entry] of pendingBrowserHandoffs.entries()) {
          if (now - entry.createdAt > 10 * 60 * 1000) {
            pendingBrowserHandoffs.delete(id);
            continue;
          }
          active.push({
            id: entry.id,
            targetUrl: entry.targetUrl,
            host: entry.host,
            name: entry.name,
            createdAt: entry.createdAt
          });
        }
        return active;
      },
      completeBrowserHandoff: (payload) => {
        if (!payload || !payload.directUrl || !String(payload.directUrl).startsWith('http')) {
          return false;
        }
        let targetEntry = null;
        if (payload.handoffId && pendingBrowserHandoffs.has(payload.handoffId)) {
          targetEntry = pendingBrowserHandoffs.get(payload.handoffId);
        }
        if (!targetEntry) {
          const refLower = String(payload.referrer || '').toLowerCase();
          const urlLower = String(payload.directUrl || '').toLowerCase();
          for (const entry of pendingBrowserHandoffs.values()) {
            const root = String(entry.host || '').split('.').slice(-2).join('.');
            if (root && root.length >= 4 && ((refLower && refLower.includes(root)) || (urlLower && urlLower.includes(root)))) {
              targetEntry = entry;
              break;
            }
          }
        }
        if (!targetEntry) return false;

        pendingBrowserHandoffs.delete(targetEntry.id);
        targetEntry.resolveHandoff(payload);
        return true;
      },
      failBrowserHandoff: (payload) => {
        if (!payload || typeof payload !== 'object') return false;
        let targetEntry = null;
        if (payload.handoffId && pendingBrowserHandoffs.has(payload.handoffId)) {
          targetEntry = pendingBrowserHandoffs.get(payload.handoffId);
        }
        if (!targetEntry) {
          const urlLower = String(payload.url || '').toLowerCase();
          const hostLower = String(payload.host || '').toLowerCase();
          for (const entry of pendingBrowserHandoffs.values()) {
            const entryUrlLower = String(entry.targetUrl || '').toLowerCase();
            const root = String(entry.host || '').split('.').slice(-2).join('.');
            if (urlLower && entryUrlLower && (urlLower === entryUrlLower || urlLower.includes(entryUrlLower) || entryUrlLower.includes(urlLower))) {
              targetEntry = entry;
              break;
            }
            if (root && root.length >= 4 && ((hostLower && hostLower.includes(root)) || (urlLower && urlLower.includes(root)))) {
              targetEntry = entry;
              break;
            }
          }
        }
        if (!targetEntry || typeof targetEntry.failHandoff !== 'function') return false;
        pendingBrowserHandoffs.delete(targetEntry.id);
        targetEntry.failHandoff(payload);
        return true;
      },
      getLearningProfile: () => getLearnedProfileForExtension(),
      getLearningVersion: () => getLearningVersion(),
      recordLearningEvent: (payload) => {
        if (!payload || typeof payload !== 'object') return;
        if (payload.type === 'capture') {
          recordCaptureEvent({
            itemUrl: payload.itemUrl || '',
            originPageUrl: payload.originPageUrl || '',
            originTitle: payload.originTitle || '',
            selectorHint: payload.selectorHint || '',
            service: payload.service || ''
          });
        } else if (payload.type === 'browser_download') {
          recordDownloadOutcome({
            item: {
              originalUrl: payload.referrer || payload.itemUrl || '',
              url: payload.referrer || payload.itemUrl || '',
              originPageUrl: payload.originPageUrl || '',
              service: payload.service || ''
            },
            success: payload.success !== false,
            usedTorbox: false,
            speedMBs: payload.speedMBs || 0,
            finalDirectUrl: payload.finalDirectUrl || ''
          });
        }
      }
    });
  } catch (err) {
    console.error('[Bridge / Telemetry] Erro ao inicializar:', err);
  }

  // Configura e verifica atualizações automaticamente
  setupAutoUpdater();
  setTimeout(() => {
    checkUpdatesAutomaticallyOnStartup().catch(err => console.error('[AutoUpdater] Erro no startup check:', err));
  }, 3000);

  // Re-verifica periodicamente a cada 4 horas enquanto o app estiver em execução
  setInterval(() => {
    checkUpdatesAutomaticallyOnStartup().catch(err => console.error('[AutoUpdater] Erro no periodic check:', err));
  }, 4 * 60 * 60 * 1000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isAppQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ==========================================
// Módulo de Autenticação Google OAuth 2.0
// ==========================================
function initGoogleClient() {
  if (!fs.existsSync(CREDENTIALS_FILE)) {
    return;
  }

  try {
    const creds = JSON.parse(fs.readFileSync(CREDENTIALS_FILE, 'utf-8'));
    const key = creds.installed || creds.web;
    if (!key) return;

    oauth2Client = new google.auth.OAuth2(
      key.client_id,
      key.client_secret,
      'http://127.0.0.1:5832/oauth2callback'
    );

    if (fs.existsSync(TOKEN_FILE)) {
      const token = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf-8'));
      oauth2Client.setCredentials(token);
      driveService = google.drive({ version: 'v3', auth: oauth2Client });
    }
  } catch (err) {
    console.error('Erro ao inicializar Google Client:', err);
  }
}

// Iniciar servidor local para capturar o código de autenticação
function startLocalOAuthServer(resolve, reject) {
  if (oauthServer) {
    oauthServer.close();
  }

  oauthServer = http.createServer(async (req, res) => {
    const reqUrl = url.parse(req.url, true);
    if (reqUrl.pathname === '/oauth2callback') {
      const code = reqUrl.query.code;
      if (code) {
        try {
          const { tokens } = await oauth2Client.getToken(code);
          oauth2Client.setCredentials(tokens);
          fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2), 'utf-8');
          driveService = google.drive({ version: 'v3', auth: oauth2Client });

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h1>Autenticação concluída com sucesso!</h1><p>Você pode fechar esta aba do navegador e voltar para o aplicativo.</p>');

          oauthServer.close(() => {
            oauthServer = null;
          });
          resolve(true);
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<h1>Erro na autenticação</h1><p>Consulte o log do console para detalhes.</p>');
          reject(err);
        }
      } else {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h1>Código de autorização inválido</h1>');
      }
    }
  });

  oauthServer.on('error', (err) => {
    console.error('Erro no servidor OAuth local:', err);
    oauthServer.close();
    oauthServer = null;
    reject(new Error('Falha ao iniciar servidor local na porta 5832: ' + err.message));
  });

  oauthServer.listen(5832, '127.0.0.1', () => {
    console.log('OAuth server rodando na porta 5832');
  });
}

// ==========================================
// Módulo de Gerenciamento do Google Drive
// ==========================================
// Escaneamento Recursivo de Pasta no Google Drive (API OAuth)
async function scanGoogleDriveFolder(folderId, relativePath = '', rootFolderId = null) {
  if (!driveService) throw new Error('Google Drive não está conectado.');
  const originRootId = rootFolderId || folderId;

  let filesList = [];
  let pageToken = null;

  do {
    const response = await driveService.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, size)',
      pageSize: 100,
      pageToken: pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });

    const files = response.data.files || [];
    for (const file of files) {
      const normalizedParent = relativePath ? relativePath.replace(/\\/g, '/') : '';
      const currentRelativePath = normalizedParent ? `${normalizedParent}/${file.name}` : file.name;
      if (file.mimeType === 'application/vnd.google-apps.folder') {
        const subFiles = await scanGoogleDriveFolder(file.id, currentRelativePath, originRootId);
        filesList = filesList.concat(subFiles);
      } else {
        const rootFolderName = currentRelativePath.split('/')[0] || 'Pasta_Google_Drive';
        filesList.push({
          id: file.id,
          fileId: file.id,
          gdriveFileId: file.id,
          name: file.name,
          size: parseInt(file.size || '0'),
          mimeType: file.mimeType,
          relativePath: currentRelativePath,
          folderPath: normalizedParent || rootFolderName,
          folderName: rootFolderName,
          preserveRelativePath: true,
          service: 'Google Drive',
          url: `https://drive.google.com/file/d/${file.id}/view`,
          sourceUrl: `https://drive.google.com/drive/folders/${originRootId}`
        });
      }
    }
    pageToken = response.data.nextPageToken;
  } while (pageToken);

  return filesList;
}

async function getFileInfo(fileId) {
  if (!driveService) throw new Error('Google Drive não está conectado.');
  const response = await driveService.files.get({
    fileId: fileId,
    fields: 'id, name, mimeType, size',
    supportsAllDrives: true
  });
  const file = response.data;
  return {
    id: file.id,
    fileId: file.id,
    gdriveFileId: file.id,
    name: file.name,
    size: parseInt(file.size || '0'),
    mimeType: file.mimeType,
    relativePath: file.name,
    service: 'Google Drive',
    url: `https://drive.google.com/file/d/${file.id}/view`
  };
}

// ==========================================
// Loop e Gerenciador de Download
// ==========================================
function updateQueueUI() {
  saveQueue();
  if (mainWindow) {
    // Retorna a fila sem objetos complexos internos para evitar travamentos de IPC
    const serializedQueue = downloadQueue.map(item => ({
      id: item.id,
      name: item.name,
      size: item.size,
      relativePath: item.relativePath,
      folderName: item.folderName || (item.relativePath ? item.relativePath.split(/[/\\]/)[0] : 'Downloads'),
      service: item.service || null,
      gdriveFileId: item.gdriveFileId || null,
      batchId: item.batchId || null,
      source: item.source || (item.isWeb ? 'extension' : 'portable'),
      origin: item.origin || item.source || (item.isWeb ? 'extension' : 'portable'),
      isWeb: !!(item.isWeb || item.source === 'extension' || item.source === 'web' || (item.id && String(item.id).startsWith('ext_'))),
      status: item.status,
      progress: item.progress,
      downloadedBytes: item.downloadedBytes,
      speed: item.speed,
      eta: item.eta,
      error: item.error,
      completedAt: item.completedAt || null,
      isCloudProcessing: !!item.isCloudProcessing,
      isFinished: !!item.isFinished,
      cloudStatus: item.cloudStatus || null,
      cloudMessage: item.cloudMessage,
      cloudProgress: item.cloudProgress,
      torboxType: item.torboxType,
      torboxId: item.torboxId,
      torboxFileId: item.torboxFileId,
      routingMode: item.routingMode || null,
      sendUrl: (item.sendUrl && isSendUrl(item.sendUrl)) ? item.sendUrl : (isSendUrl(item.url) ? item.url : null),
      url: item.url || item.downloadUrl || item.directUrl || null,
      directUrl: (item.id && item.id.startsWith('bunkr_')) ? null : (item.directUrl || item.url || item.downloadUrl || null),
      numericId: item.numericId || null,
      fileId: item.fileId || null,
      isHttpDirect: item.isHttpDirect || (item.id && (item.id.startsWith('psn_') || item.id.startsWith('mega_') || item.id.startsWith('filester_') || item.id.startsWith('megaup_') || item.id.startsWith('generic_') || item.id.startsWith('onefichier_') || item.id.startsWith('gofile_') || item.id.startsWith('vik1ng_') || item.id.startsWith('send_') || item.id.startsWith('drime_') || item.id.startsWith('turbo_') || item.id.startsWith('terabox_') || item.id.startsWith('mediafire_') || item.id.startsWith('bunkr_') || item.id.startsWith('onedrive_') || item.id.startsWith('torbox_') || item.id.startsWith('gdrive_')))
    }));
    mainWindow.webContents.send('queue-updated', serializedQueue);
  }
}

function getItemServiceKey(item) {
  if (!item) return 'gdrive';
  const id = String(item.id || '').toLowerCase();
  const url = String(item.url || item.bunkrPageUrl || item.sourceUrl || item.downloadUrl || item.originalUrl || item.teraboxUrl || item.mediafireUrl || item.oneDriveUrl || item.sendUrl || '').toLowerCase();

  // 1. Identifica primeiro o serviço REAL de origem (hoster) por URL ou prefixo de ID
  if (id.startsWith('gdrive_') || url.includes('drive.google.com') || url.includes('drive.usercontent.google.com') || url.includes('docs.google.com') || item.service === 'gdrive' || item.service === 'Google Drive' || item.gdriveFileId) return 'gdrive';
  if (id.startsWith('bunkr_') || url.includes('bunkr') || url.includes('balbums')) return 'bunkr';
  if (id.startsWith('mediafire_') || url.includes('mediafire')) return 'mediafire';
  if (id.startsWith('terabox_') || url.includes('terabox') || url.includes('1024tera') || url.includes('freeterabox')) return 'terabox';
  if (id.startsWith('pixeldrain_') || url.includes('pixeldrain')) return 'pixeldrain';
  if (id.startsWith('gofile_') || url.includes('gofile')) return 'gofile';
  if (id.startsWith('vik1ng_') || id.startsWith('vik1ngfile_') || url.includes('vik1ngfile') || url.includes('vikingfile') || url.includes('vik1ngf1le')) return 'vik1ngfile';
  if (id.startsWith('drime_') || url.includes('drime')) return 'drime';
  if (id.startsWith('turbo_') || url.includes('turbo.cr') || url.includes('turbo.pw')) return 'turbo';
  if (id.startsWith('send_') || url.includes('send.now') || url.includes('send.cm')) return 'send';
  if (id.startsWith('onedrive_') || url.includes('onedrive') || url.includes('1drv.ms') || url.includes('sharepoint')) return 'onedrive';
  if (id.startsWith('mega_') || url.includes('mega.nz') || url.includes('mega.co.nz') || url.includes('mega.io')) return 'mega';
  if (id.startsWith('1fichier_') || id.startsWith('onefichier_') || url.includes('1fichier')) return '1fichier';
  if (id.startsWith('rapidgator_') || url.includes('rapidgator') || url.includes('rg.to')) return 'rapidgator';
  if (id.startsWith('filester_') || url.includes('filester') || item.service === 'filester' || item.service === 'Filester') return 'filester';
  if (id.startsWith('megaup_') || url.includes('megaup.net') || item.service === 'megaup' || item.service === 'MegaUp') return 'megaup';
  if (id.startsWith('fileditch_') || url.includes('fileditch') || url.includes('blehpooffileditchvids') || item.service === 'fileditch' || item.service === 'FileDitch') return 'fileditch';
  if (id.startsWith('datanodes_') || url.includes('datanodes') || item.service === 'datanodes' || item.service === 'DataNodes') return 'datanodes';
  if (id.startsWith('filekeeper_') || url.includes('filekeeper') || item.service === 'filekeeper' || item.service === 'FileKeeper') return 'filekeeper';
  if (id.startsWith('psn_') || url.includes('dl.playstation.net') || url.includes('playstation.net') || item.service === 'playstation' || item.service === 'PlayStation') return 'playstation';
  if (id.startsWith('generic_') || id.startsWith('scraper_') || item.service === 'generic' || (item.folderName && item.folderName.includes('Sites Genéricos'))) return 'generic';

  // 2. Se for Torrent nativo, Magnet link ou item puro da nuvem Torbox
  if (id.startsWith('torbox_') || item.torboxId || item.torboxType || url.startsWith('magnet:') || url.includes('api.torbox.app')) return 'torbox';

  if (item.service === 'gdrive' || (!id.includes('_') && (id.length === 33 || id.length === 19))) return 'gdrive';

  return 'generic';
}

function isTorboxCloudPendingItem(item) {
  if (!item || item.status === 'completed') return false;
  const sKey = getItemServiceKey(item);
  const isTbAllowed = shouldUseTorboxForItem(item, sKey);
  if (!isTbAllowed) return false;

  const isTorbox = (item.id && (item.id.startsWith('torbox_') || item.torboxId || item.torboxType)) || item.routingMode === 'torbox_nexus';
  if (isTorbox && (item.downloadedBytes || 0) === 0) {
    if (item.isCloudProcessing || item.isCloudDownloading) return true;
    if (item.cloudMessage && !item.cloudMessage.toLowerCase().includes('concluído')) return true;
    if (item.cloudProgress !== undefined && item.cloudProgress < 100) return true;
    if (item.cloudStatus && (item.cloudStatus.includes('Fila') || item.cloudStatus.includes('Baixando') || item.cloudStatus.includes('Processando') || item.cloudStatus.includes('Aguardando') || item.cloudStatus.includes('Enviando'))) return true;
    if (!item.isFinished && item.status !== 'downloading') return true;
  }
  return false;
}

async function processQueue() {
  const allDownloading = downloadQueue.filter(i => i.status === 'downloading');
  if (allDownloading.length > 0) {
    startPowerSaveBlocker();
  }

  const globalMax = Math.max(parseInt(config.maxConcurrent, 10) || 3, 1);
  let activeLocalCount = allDownloading.filter(i => !isTorboxCloudPendingItem(i)).length;

  if (activeLocalCount >= globalMax) return;

  const getEffectivePoolKey = (item) => {
    const sKey = getItemServiceKey(item);
    return (shouldUseTorboxForItem(item, sKey) && config.torboxApiKey && config.torboxApiKey.trim().length > 0) ? 'torbox' : sKey;
  };

  const activeCountsByService = {};
  allDownloading.forEach(i => {
    if (!isTorboxCloudPendingItem(i)) {
      const poolKey = getEffectivePoolKey(i);
      activeCountsByService[poolKey] = (activeCountsByService[poolKey] || 0) + 1;
    }
  });

  while (activeLocalCount < globalMax) {
    const nextItem = downloadQueue.find(item => {
      if (item.status !== 'pending') return false;
      const poolKey = getEffectivePoolKey(item);
      const activeForService = activeCountsByService[poolKey] || 0;
      const userLimitRaw = (config.serviceMaxConcurrent && config.serviceMaxConcurrent[poolKey] !== undefined)
        ? parseInt(config.serviceMaxConcurrent[poolKey], 10)
        : (poolKey === 'torbox' ? 3 : 1);
      let maxAllowedForService = Math.max(isNaN(userLimitRaw) ? 1 : userLimitRaw, 1);
      if (poolKey === 'generic') {
        maxAllowedForService = Math.min(maxAllowedForService, 3);
      }

      if (activeForService >= maxAllowedForService) {
        return false;
      }
      return true;
    });

    if (!nextItem) break;

    nextItem.status = 'downloading';
    nextItem.downloadedBytes = 0;
    nextItem.progress = 0;
    nextItem.speed = 0;
    nextItem.eta = 0;
    
    const poolKey = getEffectivePoolKey(nextItem);
    activeCountsByService[poolKey] = (activeCountsByService[poolKey] || 0) + 1;
    activeLocalCount++;
    updateQueueUI();

    let startTimeoutTimer = setTimeout(() => {
      const isMegaUp = nextItem.service === 'MegaUp' || nextItem.service === 'megaup' || (nextItem.id && String(nextItem.id).startsWith('megaup_'));
      if (isMegaUp) return; // MegaUp gerencia internamente seu timeout de 180s com resolucao interativa de Turnstile

      if (nextItem.status === 'downloading' && (nextItem.downloadedBytes || 0) === 0 && !isTorboxCloudPendingItem(nextItem) && !nextItem.isCloudProcessing && !nextItem.cloudMessage) {
        console.warn(`[Queue Guard 60s] Item "${nextItem.name}" não iniciou a transferência em 60s. Abortando e avançando para o próximo...`);
        const downloadData = activeDownloads.get(nextItem.id);
        if (downloadData && downloadData.abortController) {
          try { downloadData.abortController.abort(); } catch (e) {}
        }
      }
    }, 60000);

    downloadFile(nextItem)
      .then(() => {
        clearTimeout(startTimeoutTimer);
        const finishedSpeedMBs = nextItem.speed > 0 ? parseFloat((nextItem.speed / (1024 * 1024)).toFixed(2)) : 0;
        nextItem.status = 'completed';
        nextItem.completedAt = Date.now();
        nextItem.progress = 100;
        nextItem.speed = 0;
        nextItem.eta = 0;
        saveCompletedDownloadToHistory(nextItem);
        try {
          const durationSec = nextItem.addedAt ? Math.max(1, (nextItem.completedAt - nextItem.addedAt) / 1000) : 0;
          const avgMBs = finishedSpeedMBs > 0
            ? finishedSpeedMBs
            : (durationSec > 0 && nextItem.size > 0 ? parseFloat((nextItem.size / (1024 * 1024 * durationSec)).toFixed(2)) : 0);
          recordDownloadOutcome({
            item: nextItem,
            success: true,
            usedTorbox: !!(nextItem.isTorbox || nextItem.torboxId || nextItem.torboxType),
            speedMBs: avgMBs,
            finalDirectUrl: nextItem.directUrl || ''
          });
        } catch (eLearnOk) {}
        if (config.telemetryEnabled !== false) {
          try {
            recordDownloadSuccess(nextItem);
            if (driveService) syncWithGoogleDrive(driveService).catch(() => {});
          } catch (e) {}
        }
        activeDownloads.delete(nextItem.id);
        updateQueueUI();
        processQueue();
      })
      .catch((err) => {
        clearTimeout(startTimeoutTimer);
        console.error(`[ERROR] Download falhou para "${nextItem.name}":`, err);
        const sKey = getItemServiceKey(nextItem);
        const isTorboxAllowed = shouldUseTorboxForItem(nextItem, sKey);
        if (isTorboxAllowed && nextItem.useTorboxFallback && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          console.log(`[Stagnation Handler] Alternando "${nextItem.name}" para o Torbox após 10 min a 0 KB/s...`);
          nextItem.status = 'pending';
          nextItem.error = null;
          updateQueueUI();
          activeDownloads.delete(nextItem.id);
          setTimeout(() => { processQueue(); }, 1000);
          return;
        }
        if (nextItem.status !== 'paused') {
          const errMsgStr = String((err && err.message) || '');
          const isTorboxItem = !!(nextItem.torboxId || nextItem.torboxType || nextItem.isTorbox || nextItem.routingMode === 'torbox_nexus' || (nextItem.id && String(nextItem.id).startsWith('torbox_')));
          const isTransientHttp5xx = /HTTP\s*5\d\d|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|ainda não disponibilizou/i.test(errMsgStr);
          const isUserAbort = /cancelado|pausado/i.test(errMsgStr);

          // Auto-retry inteligente para erros transitorios (ex: CDN Torbox retornando 500/502/503 durante finalizacao)
          if (isTorboxItem && isTransientHttp5xx && !isUserAbort && (nextItem._torboxRetryCount || 0) < 4) {
            nextItem._torboxRetryCount = (nextItem._torboxRetryCount || 0) + 1;
            const retryDelayMs = nextItem._torboxRetryCount * 5000;
            console.log(`[Torbox Auto-Retry] Erro transitorio ("${errMsgStr}") em "${nextItem.name}". Reagendando tentativa ${nextItem._torboxRetryCount}/4 em ${retryDelayMs / 1000}s...`);
            nextItem.status = 'pending';
            nextItem.error = null;
            nextItem.isCloudProcessing = true;
            nextItem.cloudMessage = `Aguardando servidor Torbox (tentativa ${nextItem._torboxRetryCount}/4)...`;
            activeDownloads.delete(nextItem.id);
            updateQueueUI();
            setTimeout(() => { processQueue(); }, retryDelayMs);
            return;
          }

          // Registra falha/limitacao no aprendizado adaptativo antes do failover (para rebaixar automaticamente espelhos lentos ou bloqueados)
          if (!isUserAbort) {
            try {
              const isRateLimitErr = !!(err && (err.isTorboxDailyLimit || err.isTorboxHosterOffline)) || /429|limite\s+di[aá]rio|temporariamente\s+indispon[ií]vel/i.test(errMsgStr);
              recordDownloadOutcome({
                item: nextItem,
                success: false,
                usedTorbox: isTorboxItem,
                isRateLimited: isRateLimitErr
              });
            } catch (eLearnFail) {}
          }

          // Failover automatico de espelhos (MultiUp.io): se o espelho atual falhar e houver espelhos alternativos validos, troca automaticamente para o proximo hoster!
          if (!isUserAbort && Array.isArray(nextItem.alternateMirrors) && nextItem.alternateMirrors.length > 0) {
            const nextMirrorUrl = nextItem.alternateMirrors.shift();
            const newHostName = detectHosterNameFromUrl(nextMirrorUrl) || 'Mirror';
            console.log(`[MultiUp Failover] Espelho falhou para "${nextItem.name}" (${errMsgStr}). Alternando automaticamente para ${newHostName}: ${nextMirrorUrl} (${nextItem.alternateMirrors.length} restantes)...`);
            nextItem.url = nextMirrorUrl;
            nextItem.sourceUrl = nextMirrorUrl;
            nextItem.originalUrl = nextMirrorUrl;
            nextItem.directUrl = nextMirrorUrl;
            nextItem.downloadUrl = nextMirrorUrl;
            nextItem.service = newHostName;
            delete nextItem.torboxType;
            delete nextItem.torboxId;
            delete nextItem.torboxFileId;
            delete nextItem.isZipDownload;
            nextItem._torboxRetryCount = 0;
            const nextSvcKey = getItemServiceKey({ url: nextMirrorUrl });
            const nextUsesTorbox = isTorboxEnabledForService(nextSvcKey);
            nextItem.isTorbox = nextUsesTorbox;
            nextItem.routingMode = nextUsesTorbox ? 'torbox_nexus' : 'nexus_only';
            nextItem.status = 'pending';
            nextItem.error = null;
            nextItem.isCloudProcessing = false;
            nextItem.cloudMessage = `Alternando espelho para ${newHostName}...`;
            activeDownloads.delete(nextItem.id);
            scheduleTorboxPreSubmit(nextItem);
            updateQueueUI();
            setTimeout(() => { processQueue(); }, 1000);
            return;
          }

          nextItem.status = 'failed';
          nextItem.error = errMsgStr || 'Falha no download.';
          nextItem.isCloudProcessing = false;
          delete nextItem.cloudMessage;
          delete nextItem.cloudProgress;
          delete nextItem.cloudStatus;
          if (config.telemetryEnabled !== false) {
            try {
              recordDownloadFailure(nextItem, err);
              if (driveService) syncWithGoogleDrive(driveService).catch(() => {});
            } catch (e) {}
          }
          updateQueueUI();
        }
        activeDownloads.delete(nextItem.id);
        setTimeout(() => { processQueue(); }, 1000);
      });
  }

  if (activeLocalCount === 0) {
    const activeAndPending = downloadQueue.filter(i => i.status === 'downloading' || i.status === 'pending').length;
    if (activeAndPending === 0) {
      stopPowerSaveBlocker();
      if (downloadQueue.length > 0) {
        const completedCount = downloadQueue.filter(i => i.status === 'completed').length;
        if (completedCount > 0 && config.notificationsEnabled && app.isReady() && Notification.isSupported()) {
          try {
            new Notification({
              title: 'Downloads Concluídos',
              body: `Todos os ${completedCount} downloads foram finalizados com sucesso!`
            }).show();
          } catch (e) {}
        }
      }
    }
  }
}

// ==========================================
// Pre-submissao em segundo plano no Torbox (envia e identifica nome/tamanho/pasta de TODOS os itens pendentes imediatamente, mesmo com os slots locais ocupados)
// ==========================================
const torboxPreSubmitQueue = [];
let torboxPreSubmitRunning = 0;
const MAX_TORBOX_PRESUBMIT_CONCURRENT = 2;

function propagateResolvedGroupToPageSiblings(sourceItem, groupFolder) {
  if (!sourceItem || !groupFolder || !sourceItem.originPageUrl) return;
  const safeGroup = sanitizePathSegment(groupFolder);
  if (!safeGroup) return;
  downloadQueue.forEach(sib => {
    if (!sib || sib.id === sourceItem.id) return;
    if (sib.status !== 'pending' && sib.status !== 'downloading') return;
    if (sib.originPageUrl !== sourceItem.originPageUrl) return;
    if (sib.isPlaceholderName || isPlaceholderFilename(sib.name)) {
      sib.folderName = safeGroup;
      sib.relativePath = `${safeGroup}/${sanitizePathSegment(sib.name)}`;
      sib.preserveRelativePath = true;
    }
  });
}

function applyTorboxMetadataToQueueItem(queueItem, newName, newSize) {
  if (!queueItem) return false;
  let changed = false;
  const cleanNewName = newName ? sanitizePathSegment(String(newName).replace(/^.*[/\\]/, '').trim()) : '';
  if (cleanNewName && !isPlaceholderFilename(cleanNewName) && (queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name))) {
    queueItem.name = cleanNewName;
    queueItem.isPlaceholderName = false;
    const splitGrp = extractSplitBaseGroupName(cleanNewName);
    if (splitGrp) {
      queueItem.folderName = sanitizePathSegment(splitGrp);
      queueItem.relativePath = `${queueItem.folderName}/${cleanNewName}`;
      queueItem.preserveRelativePath = true;
      propagateResolvedGroupToPageSiblings(queueItem, queueItem.folderName);
    } else {
      const cleanFolder = extractCleanShowName(cleanNewName);
      const safeFolder = cleanFolder ? sanitizePathSegment(cleanFolder) : null;
      queueItem.folderName = safeFolder;
      queueItem.relativePath = safeFolder ? `${safeFolder}/${cleanNewName}` : cleanNewName;
    }
    try { recordFilenameResolved({ item: queueItem, resolvedName: cleanNewName, resolvedSize: newSize || queueItem.size || 0 }); } catch (eFn) {}
    changed = true;
  }
  if (newSize && newSize > 0 && (!queueItem.size || queueItem.size === 0)) {
    queueItem.size = newSize;
    queueItem.sizeFormatted = formatBytes(newSize);
    changed = true;
  }
  return changed;
}

function scheduleTorboxPreSubmit(queueItem) {
  if (!queueItem || queueItem.status === 'completed' || queueItem.status === 'failed' || queueItem.status === 'paused') return;
  if (!config.torboxApiKey || !config.torboxApiKey.trim()) return;
  if (queueItem.torboxId && !queueItem.isPlaceholderName && !isPlaceholderFilename(queueItem.name)) return;
  if (queueItem._torboxPreSubmitScheduled || queueItem._torboxPreSubmitPromise) return;

  const sKey = getItemServiceKey(queueItem);
  if (!shouldUseTorboxForItem(queueItem, sKey)) return;

  const targetUrl = queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
  if (!targetUrl || (!targetUrl.startsWith('http') && !targetUrl.startsWith('magnet:'))) return;
  if (sKey === 'torbox' && queueItem.torboxId) return;

  queueItem._torboxPreSubmitScheduled = true;
  queueItem.isTorbox = true;
  let resolvePromise;
  queueItem._torboxPreSubmitPromise = new Promise(res => { resolvePromise = res; });

  torboxPreSubmitQueue.push({ queueItem, targetUrl, resolvePromise });
  pumpTorboxPreSubmitQueue();
}

function pumpTorboxPreSubmitQueue() {
  while (torboxPreSubmitRunning < MAX_TORBOX_PRESUBMIT_CONCURRENT && torboxPreSubmitQueue.length > 0) {
    const job = torboxPreSubmitQueue.shift();
    if (!job || !job.queueItem) continue;
    const { queueItem, targetUrl, resolvePromise } = job;

    if (queueItem.status === 'completed' || queueItem.status === 'paused' || queueItem.status === 'failed' || queueItem.torboxId) {
      queueItem._torboxPreSubmitScheduled = false;
      resolvePromise();
      continue;
    }

    torboxPreSubmitRunning++;
    (async () => {
      try {
        console.log(`[Torbox Pre-Submit] Enviando e obtendo metadados no Torbox para "${queueItem.name}" (${targetUrl})...`);
        if (queueItem.status === 'pending') {
          queueItem.isCloudProcessing = true;
          queueItem.cloudMessage = 'Enviando link para o Torbox...';
          updateQueueUI();
        }
        const tbFiles = await scanTorboxLink(targetUrl, config.torboxApiKey);
        if (tbFiles && tbFiles.length > 0 && (tbFiles[0].torboxId || tbFiles[0].directUrl)) {
          const tbItem = tbFiles[0];
          queueItem.torboxType = tbItem.torboxType || 'webdl';
          queueItem.torboxId = tbItem.torboxId || 0;
          queueItem.torboxFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
          queueItem.isZipDownload = !!(tbItem.isZipDownload || (tbItem.id && String(tbItem.id).endsWith('_zip')));
          queueItem.isTorbox = true;
          queueItem.isFinished = !!tbItem.isFinished;
          queueItem.cloudProgress = tbItem.cloudProgress !== undefined ? tbItem.cloudProgress : (tbItem.isFinished ? 100 : 0);

          applyTorboxMetadataToQueueItem(queueItem, tbItem.name, tbItem.size);

          if (tbItem.isFinished) {
            queueItem.isCloudProcessing = false;
            delete queueItem.cloudMessage;
            delete queueItem.cloudStatus;
          } else {
            queueItem.isCloudProcessing = true;
            queueItem.cloudMessage = tbItem.cloudMessage || `Aguardando Torbox na nuvem (${queueItem.cloudProgress || 0}%)...`;
          }
          console.log(`[Torbox Pre-Submit] Metadados resolvidos: "${queueItem.name}" (ID: ${queueItem.torboxId}, Ready: ${queueItem.isFinished}, Size: ${queueItem.size || 0})`);
          updateQueueUI();
        }
      } catch (err) {
        console.warn(`[Torbox Pre-Submit] Aviso para "${queueItem.name}":`, err.message);
        if (err && (err.isTorboxDailyLimit || err.isTorboxHosterOffline)) {
          queueItem.isCloudProcessing = false;
          delete queueItem.cloudMessage;
          delete queueItem.cloudProgress;
          delete queueItem.cloudStatus;
          queueItem.status = 'failed';
          queueItem.error = err.message;
          updateQueueUI();
        } else if (err && err.isTorboxActiveSlotLimit) {
          queueItem.isCloudProcessing = true;
          queueItem.cloudMessage = 'Aguardando vaga na fila do Torbox...';
          updateQueueUI();
        }
      } finally {
        queueItem._torboxPreSubmitScheduled = false;
        delete queueItem._torboxPreSubmitPromise;
        torboxPreSubmitRunning = Math.max(0, torboxPreSubmitRunning - 1);
        resolvePromise();
        pumpTorboxPreSubmitQueue();
      }
    })();
  }
}

// Watchdog periodico da fila: garante que itens pendentes (incluindo downloads do Torbox recem-concluidos) iniciem automaticamente
setInterval(() => {
  try {
    if (downloadQueue.some(item => item.status === 'pending')) {
      downloadQueue.forEach(item => {
        if (item.status === 'pending' && !item.torboxId) {
          scheduleTorboxPreSubmit(item);
        }
      });
      processQueue();
    }
  } catch (e) {}
}, 15000);

function isPlaceholderFilename(name) {
  const clean = String(name || '').trim();
  if (!clean) return true;
  if (/\.html?$/i.test(clean)) return true;
  if (/^(?:download|arquivo|file|generic|hoster_download|free\s*download|click\s*here|send(?:\.cm|\.now)?|datanodes|filekeeper|1fichier|onefichier|rapidgator|megaup|turbo|torbox)(?:[._\-\s/].*)?$/i.test(clean)) {
    // Excecao: se for um nome real que comeca com a palavra "Send" seguido de espaco + nome real com extensao valida (ex: "Send Help.zip"), nao e placeholder
    if (!/^(?:send|file|download)\s+[a-z0-9].*\.(?:zip|rar|7z|iso|nsp|xci|pkg|mp4|mkv|avi|pdf|exe|msi|tar|gz|bin|\d{3,4})$/i.test(clean)) {
      return true;
    }
  }
  if (/\.bin$/i.test(clean)) return true;
  // Exige extensao real de 2 a 5 caracteres alfanumericos (ignora falsas extensoes como ".now_cgyz9trgg6a3")
  if (!/\.[a-z0-9]{2,5}$/i.test(clean)) return true;
  return false;
}

function scan1FichierLink(urlStr) {
  return new Promise((resolve) => {
    const cleanInput = String(urlStr || '').trim().split('#')[0];
    const codeMatch = cleanInput.match(/1fichier\.com\/\?([a-zA-Z0-9_-]{6,40})/i);
    const f1Code = codeMatch ? codeMatch[1] : crypto.createHash('sha256').update(cleanInput).digest('hex').slice(0, 12);
    // Remove "&af=..." ao consultar o HTML para evitar a pagina intermediaria de cookie AF do 1Fichier
    const fetchUrl = codeMatch ? `https://1fichier.com/?${f1Code}` : cleanInput;
    let resolvedName = '';
    let resolvedSize = 0;

    const buildResult = () => {
      const finalName = resolvedName || `1Fichier_${f1Code}`;
      const splitGrp = extractSplitBaseGroupName(finalName);
      const folderName = splitGrp ? sanitizePathSegment(splitGrp) : (extractCleanShowName(finalName) || '1Fichier');
      return [{
        id: `1fichier_${f1Code}`,
        fileId: f1Code,
        numericId: f1Code,
        name: finalName,
        size: resolvedSize,
        sizeFormatted: resolvedSize > 0 ? formatBytes(resolvedSize) : '',
        folderName,
        relativePath: `${folderName}/${finalName}`,
        preserveRelativePath: !!splitGrp,
        url: cleanInput,
        sourceUrl: cleanInput,
        originalUrl: cleanInput,
        directUrl: cleanInput,
        downloadUrl: cleanInput,
        service: '1Fichier',
        type: path.extname(finalName) || '.Arquivo',
        isHttpDirect: true,
        isPlaceholderName: isPlaceholderFilename(finalName)
      }];
    };

    try {
      const req = https.get(fetchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        timeout: 6500
      }, (res) => {
        let html = '';
        res.on('data', chunk => {
          if (html.length < 48000) html += chunk.toString('utf8');
        });
        res.on('end', () => {
          const tierNameM = html.match(/<span\s+class="tier-name">\s*([^<]+)\s*<\/span>/i) ||
                            html.match(/(?:Filename|Nom du fichier)\s*<\/td>\s*<td[^>]*>\s*([^<]+)\s*<\/td>/i);
          if (tierNameM && tierNameM[1]) {
            resolvedName = sanitizePathSegment(tierNameM[1].trim());
          }
          const tierSizeM = html.match(/<span\s+class="tier-feat">\s*([\d.,]+)\s*([KMGT]?o|[KMGT]?B)\s*<\/span>/i) ||
                            html.match(/(?:Size|Taille)\s*<\/td>\s*<td[^>]*>\s*([\d.,]+)\s*([KMGT]?o|[KMGT]?B)/i);
          if (tierSizeM && tierSizeM[1] && tierSizeM[2]) {
            const num = parseFloat(tierSizeM[1].replace(',', '.'));
            const unit = tierSizeM[2].toUpperCase().replace('O', 'B');
            const mult = unit === 'TB' ? 1099511627776 : unit === 'GB' ? 1073741824 : unit === 'MB' ? 1048576 : unit === 'KB' ? 1024 : 1;
            if (!isNaN(num) && num > 0) resolvedSize = Math.round(num * mult);
          }
          resolve(buildResult());
        });
        res.on('error', () => resolve(buildResult()));
      });
      req.on('timeout', () => {
        try { req.destroy(); } catch (e) {}
        resolve(buildResult());
      });
      req.on('error', () => resolve(buildResult()));
    } catch (e) {
      resolve(buildResult());
    }
  });
}

function parseMultiUpUrlInfo(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  try {
    const u = new URL(urlStr.trim());
    const h = u.hostname.toLowerCase();
    if (!h.includes('multiup.io') && !h.includes('multiup.org')) return null;
    const m = u.pathname.match(/\/(?:(?:fr|en)\/)?(?:(mirror|download|project)\/)?([a-f0-9]{32})(?:\/([^/?#]+))?/i);
    if (!m) return null;
    const kind = (m[1] || 'mirror').toLowerCase();
    const hash = m[2].toLowerCase();
    let urlFileName = '';
    if (m[3]) {
      try { urlFileName = decodeURIComponent(m[3]).trim(); } catch (e) { urlFileName = m[3].trim(); }
    }
    return {
      isMultiUp: true,
      isProject: kind === 'project',
      hash,
      fileName: urlFileName ? sanitizePathSegment(urlFileName) : '',
      mirrorUrl: `https://multiup.io/en/mirror/${hash}`
    };
  } catch (e) {
    return null;
  }
}

function scoreMultiUpMirrorCandidate(mirror) {
  const host = String(mirror.nameHost || mirror.url || '').toLowerCase();
  const validityBonus = mirror.validity === 'valid' ? 1000 : (mirror.validity === 'unknown' ? 400 : 0);
  let hostScore = 50;
  if (host.includes('1fichier')) hostScore = 300;
  else if (host.includes('pixeldrain')) hostScore = 290;
  else if (host.includes('datanodes')) hostScore = 280;
  else if (host.includes('gofile')) hostScore = 270;
  else if (host.includes('vikingfile') || host.includes('vik1ngfile') || host.includes('vik1ngf1le')) hostScore = 260;
  else if (host.includes('mediafire')) hostScore = 250;
  else if (host.includes('mega.nz') || host.includes('mega.co.nz')) hostScore = 240;
  else if (host.includes('megaup')) hostScore = 230;
  else if (host.includes('filekeeper')) hostScore = 220;
  else if (host.includes('send.now') || host.includes('send.cm')) hostScore = 210;
  else if (host.includes('rapidgator') || host.includes('rg.to')) hostScore = 200;
  else if (host.includes('fileditch') || host.includes('filester')) hostScore = 180;

  const mirrorSvcKey = getItemServiceKey({ url: mirror.url || host });
  const willUseTorbox = isTorboxEnabledForService(mirrorSvcKey);
  const learnedBonus = getLearnedHosterScoreBonus(mirror.url || host, willUseTorbox);
  return validityBonus + hostScore + learnedBonus;
}

function scanMultiUpLink(urlStr) {
  return new Promise((resolve, reject) => {
    const muInfo = parseMultiUpUrlInfo(urlStr);
    if (!muInfo) {
      return reject(new Error('URL do MultiUp inválida.'));
    }

    const req = https.get(muInfo.mirrorUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      timeout: 10000
    }, (res) => {
      let html = '';
      res.on('data', chunk => {
        if (html.length < 180000) html += chunk.toString('utf8');
      });
      res.on('end', () => {
        let resolvedName = muInfo.fileName || '';
        let resolvedSize = 0;

        // Ex: <meta name="description" content="Mirror list HYAOI_NUP.part1.rar (9.00 GB) on gofile.io ...">
        const descM = html.match(/<meta\s+name="description"\s+content="[^"]*?(?:Mirror\s+list|Liste\s+d'h[^"]*)\s+([^\s"]+)\s+\(([\d.,]+)\s*([KMGT]?B)\)/i);
        if (descM) {
          if (!resolvedName && descM[1]) resolvedName = sanitizePathSegment(descM[1].trim());
          if (descM[2] && descM[3]) {
            const num = parseFloat(descM[2].replace(',', '.'));
            const unit = descM[3].toUpperCase();
            const mult = unit === 'TB' ? 1099511627776 : unit === 'GB' ? 1073741824 : unit === 'MB' ? 1048576 : unit === 'KB' ? 1024 : 1;
            if (!isNaN(num) && num > 0) resolvedSize = Math.round(num * mult);
          }
        }
        if (!resolvedName) {
          const titleM = html.match(/<title>\s*(?:Mirror\s+list|Liste\s+d'h[^<]*?)\s+(.+?)\s+-\s+/i);
          if (titleM && titleM[1]) resolvedName = sanitizePathSegment(titleM[1].trim());
        }
        const finalName = resolvedName || `MultiUp_${muInfo.hash.slice(0, 10)}`;
        const splitGrp = extractSplitBaseGroupName(finalName);
        const folderName = splitGrp ? sanitizePathSegment(splitGrp) : (extractCleanShowName(finalName) || 'MultiUp');

        // Extrai todas as tags <a ... class="... host ..." ...>
        const mirrors = [];
        const seenLinks = new Set();
        const anchorRegex = /<a\b[^>]*\bclass="[^"]*\bhost\b[^"]*"[^>]*>/gi;
        let aMatch;
        while ((aMatch = anchorRegex.exec(html)) !== null) {
          const tag = aMatch[0];
          const linkM = tag.match(/\blink="(https?:\/\/[^"]+)"/i) || tag.match(/\bhref="(https?:\/\/[^"]+)"/i);
          if (!linkM || !linkM[1]) continue;
          const mUrl = linkM[1].trim();
          if (mUrl.includes('/download-fast/') || seenLinks.has(mUrl)) continue;
          seenLinks.add(mUrl);
          const hostM = tag.match(/\bnameHost="([^"]+)"/i);
          const valM = tag.match(/\bvalidity="([^"]+)"/i);
          mirrors.push({
            url: mUrl,
            nameHost: hostM ? hostM[1].trim() : '',
            validity: valM ? valM[1].trim().toLowerCase() : 'unknown'
          });
        }

        const usableMirrors = mirrors.filter(m => m.validity !== 'invalid');
        usableMirrors.forEach(m => {
          try { learnHosterUrlSample(m.url, m.nameHost || '', { fromMirrorHub: true, confirmedHoster: true }); } catch (eM) {}
        });
        const pool = usableMirrors.length > 0 ? usableMirrors : mirrors;
        pool.sort((a, b) => scoreMultiUpMirrorCandidate(b) - scoreMultiUpMirrorCandidate(a));

        if (pool.length === 0) {
          return reject(new Error('Nenhum espelho externo válido encontrado na página do MultiUp.'));
        }

        const primary = pool[0];
        const alternates = pool.slice(1).map(m => m.url);
        const primarySvcKey = getItemServiceKey({ url: primary.url });
        const wantTb = shouldUseTorboxForItem({ url: primary.url, routingMode: isTorboxEnabledForService(primarySvcKey) ? 'torbox_nexus' : 'nexus_only' }, primarySvcKey);

        console.log(`[MultiUp Scanner] Arquivo "${finalName}" (${formatBytes(resolvedSize)}) -> ${pool.length} espelhos válidos. Principal: ${primary.url} (+${alternates.length} backups)`);

        resolve([{
          id: `multiup_${muInfo.hash}`,
          fileId: muInfo.hash,
          numericId: muInfo.hash,
          name: finalName,
          size: resolvedSize,
          sizeFormatted: resolvedSize > 0 ? formatBytes(resolvedSize) : '',
          folderName,
          relativePath: `${folderName}/${finalName}`,
          preserveRelativePath: !!splitGrp,
          url: primary.url,
          sourceUrl: primary.url,
          originalUrl: primary.url,
          directUrl: primary.url,
          downloadUrl: primary.url,
          multiUpUrl: urlStr,
          alternateMirrors: alternates,
          service: detectHosterNameFromUrl(primary.url) || primary.nameHost || 'MultiUp',
          routingMode: wantTb ? 'torbox_nexus' : 'nexus_only',
          type: path.extname(finalName) || '.Arquivo',
          isHttpDirect: true,
          isPlaceholderName: isPlaceholderFilename(finalName)
        }]);
      });
      res.on('error', err => reject(err));
    });
    req.on('timeout', () => {
      try { req.destroy(); } catch (e) {}
      reject(new Error('Tempo limite excedido ao consultar espelhos no MultiUp.io'));
    });
    req.on('error', err => reject(err));
  });
}

function parseRapidgatorUrlInfo(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  try {
    const u = new URL(urlStr.trim());
    const h = u.hostname.toLowerCase();
    if (!h.includes('rapidgator.') && h !== 'rg.to') return null;
    const m = u.pathname.match(/\/(file|folder)\/([a-zA-Z0-9]{6,40})(?:\/([^/?#]+))?/i);
    if (!m) return null;
    const kind = m[1].toLowerCase();
    const code = m[2].toLowerCase();
    let rawFileName = '';
    if (m[3]) {
      try {
        rawFileName = decodeURIComponent(m[3]);
      } catch (eD) {
        rawFileName = m[3];
      }
      rawFileName = rawFileName.replace(/\.html?$/i, '').trim();
    }
    return {
      isRapidgator: true,
      isFolder: kind === 'folder',
      code,
      fileName: rawFileName ? sanitizePathSegment(rawFileName) : '',
      canonicalUrl: urlStr.trim().split('#')[0]
    };
  } catch (e) {
    return null;
  }
}

function scanRapidgatorLink(urlStr) {
  return new Promise((resolve) => {
    const rgInfo = parseRapidgatorUrlInfo(urlStr);
    const rgCode = (rgInfo && rgInfo.code) || crypto.createHash('sha256').update(String(urlStr)).digest('hex').slice(0, 12);
    let resolvedName = (rgInfo && rgInfo.fileName) || '';
    let resolvedSize = 0;

    const buildResult = () => {
      const finalName = resolvedName || `Rapidgator_${rgCode}`;
      const splitGrp = extractSplitBaseGroupName(finalName);
      const folderName = splitGrp ? sanitizePathSegment(splitGrp) : (extractCleanShowName(finalName) || 'Rapidgator');
      return [{
        id: `rapidgator_${rgCode}`,
        fileId: rgCode,
        numericId: rgCode,
        name: finalName,
        size: resolvedSize,
        sizeFormatted: resolvedSize > 0 ? formatBytes(resolvedSize) : '',
        folderName,
        relativePath: `${folderName}/${finalName}`,
        preserveRelativePath: !!splitGrp,
        url: urlStr,
        sourceUrl: urlStr,
        originalUrl: urlStr,
        directUrl: urlStr,
        downloadUrl: urlStr,
        service: 'Rapidgator',
        type: path.extname(finalName) || '.Arquivo',
        isHttpDirect: true,
        isPlaceholderName: isPlaceholderFilename(finalName)
      }];
    };

    try {
      const req = https.get(urlStr, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        timeout: 6500
      }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          req.destroy();
          const redirectedInfo = parseRapidgatorUrlInfo(res.headers.location);
          if (redirectedInfo && redirectedInfo.fileName && !resolvedName) {
            resolvedName = redirectedInfo.fileName;
          }
          return resolve(buildResult());
        }
        let html = '';
        res.on('data', chunk => {
          if (html.length < 48000) html += chunk.toString('utf8');
        });
        res.on('end', () => {
          if (!resolvedName) {
            const titleM = html.match(/<title>\s*Download\s+file\s+([^<]+)<\/title>/i) ||
                           html.match(/<meta\s+name="description"\s+content="Download\s+(.+?)\s+fast\s+and\s+secure"/i);
            if (titleM && titleM[1]) {
              resolvedName = sanitizePathSegment(titleM[1].replace(/\.html?$/i, '').trim());
            }
          }
          const sizeM = html.match(/File\s+size:\s*<\/?[^>]*>\s*<strong>\s*([\d.,]+)\s*([KMGT]?B)\s*<\/strong>/i) ||
                        html.match(/File\s+size:\s*<strong>\s*([\d.,]+)\s*([KMGT]?B)\s*<\/strong>/i);
          if (sizeM && sizeM[1] && sizeM[2]) {
            const num = parseFloat(sizeM[1].replace(',', '.'));
            const unit = sizeM[2].toUpperCase();
            const mult = unit === 'TB' ? 1099511627776 : unit === 'GB' ? 1073741824 : unit === 'MB' ? 1048576 : unit === 'KB' ? 1024 : 1;
            if (!isNaN(num) && num > 0) resolvedSize = Math.round(num * mult);
          }
          resolve(buildResult());
        });
        res.on('error', () => resolve(buildResult()));
      });
      req.on('timeout', () => {
        try { req.destroy(); } catch (e) {}
        resolve(buildResult());
      });
      req.on('error', () => resolve(buildResult()));
    } catch (e) {
      resolve(buildResult());
    }
  });
}

function sanitizePathSegment(segment) {
  if (!segment || typeof segment !== 'string') return 'Download';
  let clean = segment.replace(/[\r\n\t]/g, ' ').replace(/[\\/:*?"<>|]/g, '_').trim();
  // Neutralizar sequências de Directory Traversal
  if (clean === '.' || clean === '..' || clean.startsWith('..')) {
    clean = clean.replace(/\./g, '_');
  }
  return clean || 'Download';
}

function extractSplitBaseGroupName(name) {
  if (!name || typeof name !== 'string') return null;
  const clean = name.trim();
  let m = clean.match(/^(.+?)(?:\.(?:zip|7z|rar|tar|gz|bz2|xz|iso|bin|nsp|xci))?\.\d{3,4}$/i);
  if (m && m[1] && m[1].trim().length >= 3) {
    return m[1].replace(/\.(?:zip|7z|rar|tar|gz|bz2|xz)$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }
  m = clean.match(/^(.+?)\.part\d+\.(?:rar|zip|7z|exe)$/i);
  if (m && m[1] && m[1].trim().length >= 3) {
    return m[1].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }
  m = clean.match(/^(.+?)\.[rz]\d{2,3}$/i);
  if (m && m[1] && m[1].trim().length >= 3) {
    return m[1].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }
  m = clean.match(/^(.+?)_\d{1,3}\.pkg$/i);
  if (m && m[1] && m[1].trim().length >= 3) {
    return m[1].trim();
  }
  m = clean.match(/^(.+?)[\s._-]+(?:\(?\s*(?:part|parte|disc|cd)\s*\d+\s*\)?)\.[a-z0-9]{2,5}$/i);
  if (m && m[1] && m[1].trim().length >= 3) {
    return m[1].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return null;
}

function sanitizeLocalPath(relPath) {
  if (!relPath || typeof relPath !== 'string') return 'Download';
  const parts = relPath.split(/[/\\]+/);
  const cleanParts = parts.map(p => {
    let clean = p.replace(/[\r\n\t]/g, ' ').replace(/[\\/:*?"<>|]/g, '_').trim();
    // Neutralizar sequências de Directory Traversal
    if (clean === '.' || clean === '..' || clean.startsWith('..')) {
      clean = clean.replace(/\./g, '_');
    }
    return clean;
  }).filter(Boolean);
  return cleanParts.join(path.sep) || 'Download';
}

function getSafeDownloadPath(baseDir, relativePath) {
  const safeBase = path.resolve(baseDir || config.downloadPath);
  const cleanRel = sanitizeLocalPath(relativePath);
  const resolved = path.resolve(safeBase, cleanRel);
  // Verificação matemática estrita: o arquivo deve estar obrigatoriamente contido dentro do diretório base
  if (!resolved.startsWith(safeBase)) {
    console.warn('[Security Shield] Tentativa de Path Traversal bloqueada:', relativePath);
    return path.join(safeBase, path.basename(cleanRel));
  }
  return resolved;
}

function downloadMegaUpViaElectron(queueItem, abortController, localFilePath, resolve, reject) {
  if (shouldUseTorboxForItem(queueItem, getItemServiceKey(queueItem))) {
    return reject(new Error('Rota Torbox obrigatória ativa para este serviço: abertura direta do site bloqueada conforme suas configurações.'));
  }
  queueItem.isTorbox = false;
  delete queueItem.torboxType;
  delete queueItem.torboxId;
  delete queueItem.torboxFileId;
  updateQueueUI();
  let downloadStarted = false;
  let activeDownloadItem = null;
  let isCleanedUp = false;
  let pollChallengeInterval = null;

  const { session } = require('electron');
  const solverSession = session.fromPartition('persist:nexus_hoster_solver');
  const cleanChromeUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  try {
    solverSession.setUserAgent(cleanChromeUA);
  } catch (eUa) {}

  // 1. Escudo de seguranca de rede: bloqueia YouTube, redes de anuncios, rastreadores e mineradores de cripto
  const BLOCKED_DOMAINS_SUBSTR = [
    'youtube.com', 'googlevideo.com', 'ytimg.com', 'youtu.be',
    'doubleclick.net', 'adservice.google', 'googleads',
    'adsterra', 'popads', 'exoclick', 'propellerads',
    'trafficjunky', 'bet365', 'onclickmega', 'coinhive',
    'monerominer', 'crypto-loot', 'cpmstar', 'yadro.ru',
    'marketgid', 'mgid', 'taboola', 'outbrain', 'adnxs',
    'scorecardresearch', 'zedo', 'revcontent', 'infolinks',
    'chitika', 'bidvertiser', 'yllix', 'clickadu', 'hilltopads',
    'admaven', 'popcash', 'richpush', 'evadav', 'adxad',
    'ero-advertising', 'syndication.exdynsrv.com', 'histats.com',
    'onclickpredictiv.com', 'wigetmedia.com', 'adk2x.com'
  ];

  if (!solverSession.__hasNexusAdFilter) {
    solverSession.__hasNexusAdFilter = true;
    try {
      solverSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
        try {
          const lowerUrl = details.url.toLowerCase();
          if (BLOCKED_DOMAINS_SUBSTR.some(domain => lowerUrl.includes(domain))) {
            return callback({ cancel: true });
          }
        } catch (err) {}
        callback({ cancel: false });
      });
    } catch (eReq) {}
  }

  // 2. Negar qualquer pedido de permissao sensivel (camera, mic, notificacoes, clipboard)
  try {
    solverSession.setPermissionRequestHandler((webContents, permission, callback) => {
      callback(false);
    });
  } catch (ePerm) {}

  const win = new BrowserWindow({
    width: 680,
    height: 720,
    show: false,
    title: 'Nexus Downloader - MegaUp',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: false,
      sandbox: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
      partition: 'persist:nexus_hoster_solver'
    }
  });

  win.webContents.setUserAgent(cleanChromeUA);

  win.webContents.on('did-start-navigation', () => {
    win.webContents.executeJavaScript(`
      try {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        window.chrome = window.chrome || { runtime: {} };
      } catch (e) {}
    `).catch(() => {});
  });

  // 3. Bloqueio de popups externas e captura de popup de download para a janela principal
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      const host = u.hostname.toLowerCase();
      if (host.includes('megaup') || host.includes('megaupdownup') || url.includes('/download?') || url.includes('download.megaup.net')) {
        console.log('[MegaUp Electron Engine] Disparando download direto da URL capturada:', url.slice(0, 60));
        win.webContents.downloadURL(url);
        return { action: 'deny' };
      }
    } catch (e) {}
    console.log('[Security Shield] Bloqueada tentativa de popup externa:', url);
    return { action: 'deny' };
  });

  // 4. Bloqueio de redirecionamentos para redes de anuncios
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const lower = targetUrl.toLowerCase();
      if (BLOCKED_DOMAINS_SUBSTR.some(domain => lower.includes(domain))) {
        console.warn('[Security Shield] Redirecionamento nao autorizado cancelado:', targetUrl);
        event.preventDefault();
      }
    } catch (e) {}
  });

  // 5. Injetar CSS defensivo para eliminar banners de anuncios, video players e iframes nao essenciais
  win.webContents.on('dom-ready', () => {
    win.webContents.insertCSS(`
      iframe:not([src*="cloudflare"]):not([src*="turnstile"]):not([id*="cf"]),
      video,
      audio,
      embed,
      object,
      .ad, .ads, .advertisement, [id*="google_ads"], [id*="banner"], [class*="banner"],
      div[style*="z-index: 2147483647"]:not([class*="cf"]):not([class*="turnstile"]) {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
        height: 0 !important;
        width: 0 !important;
      }
    `).catch(() => {});
  });

  const cleanup = () => {
    if (isCleanedUp) return;
    isCleanedUp = true;
    if (pollChallengeInterval) clearInterval(pollChallengeInterval);
    solverSession.removeListener('will-download', onWillDownload);
    if (!win.isDestroyed()) {
      try { win.close(); } catch (e) {}
    }
  };

  const onWillDownload = (event, item, webContents) => {
    if (webContents && webContents.id !== win.webContents.id) return;

    // 6. Protecao contra drive-by downloads de executaveis e scripts maliciosos
    const detectedFilename = item.getFilename() || '';
    const lowerName = detectedFilename.toLowerCase();
    const dangerousExts = ['.exe', '.bat', '.cmd', '.scr', '.vbs', '.js', '.wsf', '.msi', '.ps1', '.hta'];
    if (dangerousExts.some(ext => lowerName.endsWith(ext))) {
      const reqName = (queueItem.name || '').toLowerCase();
      if (!reqName || !dangerousExts.some(ext => reqName.endsWith(ext))) {
        console.warn('[Security Shield] Download executavel drive-by bloqueado sumariamente:', detectedFilename);
        event.preventDefault();
        cleanup();
        reject(new Error(`Download suspeito bloqueado por segurança: ${detectedFilename}`));
        return;
      }
    }

    downloadStarted = true;
    activeDownloadItem = item;

    console.log('[MegaUp Electron Engine] will-download interceptado para:', item.getFilename(), `(${item.getTotalBytes()} bytes)`);

    if (detectedFilename && detectedFilename.includes('.') && !detectedFilename.toLowerCase().endsWith('.html')) {
      if (!queueItem.name || queueItem.name === 'download' || queueItem.name === 'arquivo' || queueItem.name.toLowerCase().endsWith('.html')) {
        queueItem.name = detectedFilename;
      }
    }

    item.setSavePath(localFilePath);

    if (!win.isDestroyed()) {
      try { win.hide(); } catch (e) {}
    }

    let lastTime = Date.now();
    let lastBytes = 0;

    item.on('updated', (evt, state) => {
      if (state === 'progressing') {
        const received = item.getReceivedBytes();
        const total = item.getTotalBytes();
        queueItem.downloadedBytes = received;
        if (total > 0) {
          queueItem.size = total;
          queueItem.sizeFormatted = formatBytes(total);
          queueItem.progress = Math.min(100, Math.floor((received / total) * 100));
        }
        const now = Date.now();
        const diffTime = (now - lastTime) / 1000;
        if (diffTime >= 0.5) {
          queueItem.speed = Math.max(0, (received - lastBytes) / diffTime);
          if (queueItem.speed > 0 && queueItem.size > queueItem.downloadedBytes) {
            queueItem.eta = Math.max(0, Math.ceil((queueItem.size - queueItem.downloadedBytes) / queueItem.speed));
          }
          lastTime = now;
          lastBytes = received;
        }
        updateQueueUI();
      }
    });

    item.once('done', (evt, state) => {
      cleanup();
      if (state === 'completed') {
        queueItem.progress = 100;
        queueItem.downloadedBytes = queueItem.size || item.getReceivedBytes();
        queueItem.speed = 0;
        queueItem.eta = 0;
        console.log('[MegaUp Electron Engine] Download concluido com sucesso:', localFilePath);
        updateQueueUI();
        resolve();
      } else {
        console.warn('[MegaUp Electron Engine] Download finalizado com estado:', state);
        if (state === 'cancelled') {
          reject(new Error('Download cancelado'));
        } else {
          reject(new Error(`Download MegaUp interrompido (${state})`));
        }
      }
    });
  };

  solverSession.on('will-download', onWillDownload);

  win.on('closed', () => {
    if (!downloadStarted && !isCleanedUp) {
      cleanup();
      reject(new Error('Janela de download do MegaUp fechada antes do download iniciar'));
    }
  });

  if (abortController && abortController.signal) {
    abortController.signal.addEventListener('abort', () => {
      cleanup();
      if (activeDownloadItem) {
        try { activeDownloadItem.cancel(); } catch (e) {}
      }
      reject(new Error('Download cancelado'));
    });
  }

  // Pré-extração silenciosa da URL final de download (download.megaup.net) para evitar carregar a página do artigo (com vídeo do YouTube e banners)
  let targetDlUrl = (queueItem.downloadUrl && queueItem.downloadUrl.includes('download.megaup.net')) 
    ? queueItem.downloadUrl 
    : (queueItem.directUrl && queueItem.directUrl.includes('download.megaup.net') ? queueItem.directUrl : null);

  let hasNavigatedToDlPage = false;
  let clickedDownload = false;
  let isTickRunning = false;
  const startTime = Date.now();

  const startEngine = async () => {
    const targetReferer = (queueItem.referer && !queueItem.referer.includes('download.megaup.net'))
      ? queueItem.referer
      : (queueItem.url && !queueItem.url.includes('download.megaup.net') ? queueItem.url : 'https://megaup.net/');

    if (!targetDlUrl && targetReferer && isMegaUpUrl(targetReferer)) {
      try {
        console.log('[MegaUp Electron Engine] Extraindo link da página final via HTTP silencioso (zero vídeos)...');
        const scanned = await scanMegaUpLink(targetReferer);
        if (scanned && scanned[0] && scanned[0].downloadUrl && scanned[0].downloadUrl.includes('download.megaup.net')) {
          targetDlUrl = scanned[0].downloadUrl;
          queueItem.downloadUrl = targetDlUrl;
          queueItem.directUrl = targetDlUrl;
          if (scanned[0].name && (!queueItem.name || queueItem.name === 'download' || queueItem.name === 'arquivo')) {
            queueItem.name = scanned[0].name;
          }
        }
      } catch (eScan) {
        console.warn('[MegaUp Electron Engine] Não foi possível pré-extrair download.megaup.net via HTTP:', eScan.message);
      }
    }

    const initialUrl = targetDlUrl || queueItem.url || queueItem.downloadUrl || queueItem.directUrl;
    hasNavigatedToDlPage = !!(targetDlUrl && initialUrl.includes('download.megaup.net'));
    console.log('[MegaUp Electron Engine] Carregando URL inicial limpa no Chromium:', initialUrl.slice(0, 70));

    win.loadURL(initialUrl, { httpReferrer: targetReferer }).catch(e => {
      console.warn('[MegaUp Electron Engine] Erro ao carregar URL inicial:', e.message);
    });
  };

  startEngine().catch(e => console.warn('[MegaUp Electron Engine] Erro no startEngine:', e.message));

  pollChallengeInterval = setInterval(async () => {
    if (downloadStarted || win.isDestroyed() || isTickRunning) return;
    isTickRunning = true;

    try {
      const currentUrl = win.webContents.getURL() || '';
      const title = (win.webContents.getTitle() || '').toLowerCase();

      // 1. Se estiver na pagina principal do megaup.net e ainda nao navegou para o link de download
      if (!currentUrl.includes('download.megaup.net') && !hasNavigatedToDlPage) {
        const href = await win.webContents.executeJavaScript(`
          (() => {
            const btn = document.querySelector('a[href*="download.megaup.net"]');
            if (btn && btn.href) return btn.href;
            const m = (document.body ? document.body.innerHTML : '').match(/href=['"](https?:\\/\\/download\\.megaup\\.net\\/\\?url=[^'"]+)['"]/i);
            return m ? m[1] : null;
          })()
        `).catch(() => null);

        if (href) {
          hasNavigatedToDlPage = true;
          console.log('[MegaUp Electron Engine] Navegando para download.megaup.net:', href.slice(0, 60));
          await win.loadURL(href, { httpReferrer: currentUrl }).catch(() => {});
          return;
        }
      }

      // 2. Deteccao de desafio Cloudflare Turnstile / Managed Challenge
      const pageState = await win.webContents.executeJavaScript(`
        (() => {
          const cf = document.querySelector('.cf-turnstile, #challenge-running, #challenge-stage, iframe[src*="cloudflare"], #cf-wrapper');
          const bodyTxt = document.body ? document.body.innerText : '';
          const isCf = !!cf || bodyTxt.includes('Cloudflare') || bodyTxt.includes('não é um bot') || bodyTxt.includes('verificação de segurança') || bodyTxt.includes('security check');

          const allButtons = Array.from(document.querySelectorAll('a, button, input[type="submit"]'));
          const btn = allButtons.find(el => {
            const txt = (el.innerText || el.textContent || el.value || '').trim().toUpperCase();
            return txt.includes('DOWNLOAD') || (el.classList.contains('btn') && txt.includes('DOWNLOAD'));
          }) || document.getElementById('btndownload');

          const isHidden = btn ? (btn.offsetWidth === 0 && btn.offsetHeight === 0 && document.visibilityState === 'visible') : true;
          const isDisabled = btn ? (btn.classList.contains('disabled') || btn.disabled || btn.getAttribute('disabled') !== null) : true;

          return {
            isCf: isCf,
            hasBtn: !!btn,
            btnText: btn ? (btn.innerText || btn.textContent || btn.value || '').trim() : null,
            isDisabled: isDisabled,
            isHidden: isHidden
          };
        })()
      `).catch(() => null);

      const hasWorkingBtn = pageState && pageState.hasBtn;
      const isChallenge = !hasWorkingBtn && (
        (pageState && pageState.isCf) ||
        title.includes('just a moment') ||
        title.includes('momento') ||
        title.includes('cloudflare') ||
        title.includes('security check')
      );

      if (isChallenge) {
        if (!downloadStarted && !win.isDestroyed() && !win.isVisible()) {
          console.log('[MegaUp Electron Engine] Exibindo janela para verificacao do Cloudflare...');
          win.center();
          win.show();
          win.focus();
        }
        return;
      }

      // 3. Se estiver na pagina final de download (download.megaup.net), monitorar e clicar no botao DOWNLOAD NOW
      if (currentUrl.includes('download.megaup.net') && pageState && pageState.hasBtn) {
        if (!pageState.isDisabled && !clickedDownload) {
          clickedDownload = true;
          console.log('[MegaUp Electron Engine] Botao Download Now habilitado! Disparando clique automatico...');
          await win.webContents.executeJavaScript(`
            (() => {
              const allButtons = Array.from(document.querySelectorAll('a, button, input[type="submit"]'));
              const btn = allButtons.find(el => {
                const txt = (el.innerText || el.textContent || el.value || '').trim().toUpperCase();
                return txt.includes('DOWNLOAD') || (el.classList.contains('btn') && txt.includes('DOWNLOAD'));
              }) || document.getElementById('btndownload');
              if (btn) {
                btn.removeAttribute('target');
                btn.setAttribute('target', '_self');
                const clickEvt = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
                btn.dispatchEvent(clickEvt);
                if (typeof btn.click === 'function') btn.click();
                if (btn.href && btn.href.startsWith('http') && !btn.href.startsWith('javascript:')) {
                  window.location.href = btn.href;
                }
              }
            })()
          `).catch(() => {});
        } else {
          console.log('[MegaUp Electron Engine] Aguardando contador do MegaUp:', pageState.btnText || 'carregando...');
        }
      }

      if (Date.now() - startTime > 180000) {
        clearInterval(pollChallengeInterval);
        cleanup();
        reject(new Error('Tempo limite excedido na verificacao do MegaUp (180s)'));
      }
    } catch (e) {
      console.warn('[MegaUp Electron Engine] Erro no ciclo de download:', e.message);
    } finally {
      isTickRunning = false;
    }
  }, 1000);
}

const pendingBrowserHandoffs = new Map();

function downloadViaExternalBrowserHandoff(queueItem, abortController, localFilePath, rawTargetUrl, targetHost, resolve, reject) {
  if (shouldUseTorboxForItem(queueItem, getItemServiceKey(queueItem))) {
    return reject(new Error('Rota Torbox obrigatória ativa para este serviço: abertura direta do site no navegador bloqueada conforme suas configurações.'));
  }
  let settled = false;
  let handoffTimeout = null;

  const cleanupHandoff = () => {
    if (handoffTimeout) {
      clearTimeout(handoffTimeout);
      handoffTimeout = null;
    }
    pendingBrowserHandoffs.delete(queueItem.id);
  };

  const resolveHandoff = (payload) => {
    if (settled) return;
    settled = true;
    cleanupHandoff();

    console.log(`[External Browser Handoff] URL CDN recebida do navegador real para "${queueItem.name}":`, String(payload.directUrl).slice(0, 90));

    queueItem.directUrl = payload.directUrl;
    queueItem.downloadUrl = payload.directUrl;
    if (payload.referrer) queueItem.referer = payload.referrer;
    if (payload.cookieHeader) queueItem.cookieHeader = payload.cookieHeader;
    if (payload.userAgent) {
      queueItem.headers = {
        ...(queueItem.headers || {}),
        'User-Agent': payload.userAgent
      };
    }
    if (payload.totalBytes && payload.totalBytes > 0) {
      queueItem.size = payload.totalBytes;
      queueItem.sizeFormatted = formatBytes(payload.totalBytes);
    }

    const safeName = payload.filename ? sanitizePathSegment(payload.filename) : '';
    const curIsPlaceholder = !!queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name) || (queueItem.name || '').toLowerCase().endsWith('.html');

    if (safeName && /\.[a-z0-9]{2,5}$/i.test(safeName) && !safeName.toLowerCase().endsWith('.html') && curIsPlaceholder) {
      queueItem.name = safeName;
      queueItem.isPlaceholderName = false;
      const splitGrp = extractSplitBaseGroupName(safeName);
      if (splitGrp) {
        queueItem.folderName = sanitizePathSegment(splitGrp);
        queueItem.relativePath = `${queueItem.folderName}/${safeName}`;
        queueItem.preserveRelativePath = true;
      } else if (queueItem.relativePath && (queueItem.relativePath.includes('/') || queueItem.relativePath.includes('\\'))) {
        const relParts = queueItem.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
        relParts[relParts.length - 1] = safeName;
        queueItem.relativePath = relParts.join('/');
      } else {
        queueItem.relativePath = safeName;
      }
    }

    queueItem._handoffResolved = true;
    queueItem.needsBrowserFallback = false;
    delete queueItem.cloudMessage;
    updateQueueUI();

    downloadBunkrFile(queueItem).then(resolve).catch(reject);
  };

  const failHandoff = (payload) => {
    if (settled) return;
    settled = true;
    cleanupHandoff();
    if (payload && payload.filename) {
      const safeNm = sanitizePathSegment(String(payload.filename).replace(/\.\.\.$/, '').trim());
      if (safeNm && safeNm.length >= 4 && (queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name))) {
        queueItem.name = safeNm;
        queueItem.isPlaceholderName = isPlaceholderFilename(safeNm);
        const splitGrp = extractSplitBaseGroupName(safeNm);
        if (splitGrp) {
          queueItem.folderName = sanitizePathSegment(splitGrp);
          queueItem.relativePath = `${queueItem.folderName}/${safeNm}`;
        } else {
          queueItem.relativePath = safeNm;
        }
      }
    }
    if (payload && payload.totalBytes && payload.totalBytes > 0 && (!queueItem.size || queueItem.size === 0)) {
      queueItem.size = payload.totalBytes;
      queueItem.sizeFormatted = formatBytes(payload.totalBytes);
    }
    delete queueItem.cloudMessage;
    updateQueueUI();
    reject(new Error((payload && payload.error) || 'Download direto bloqueado por limite gratuito do provedor.'));
  };

  pendingBrowserHandoffs.set(queueItem.id, {
    id: queueItem.id,
    targetUrl: rawTargetUrl,
    host: targetHost,
    name: queueItem.name,
    createdAt: Date.now(),
    resolveHandoff,
    failHandoff
  });

  if (abortController && abortController.signal) {
    abortController.signal.addEventListener('abort', () => {
      if (settled) return;
      settled = true;
      cleanupHandoff();
      delete queueItem.cloudMessage;
      reject(new Error('Download cancelado'));
    }, { once: true });
  }

  handoffTimeout = setTimeout(() => {
    if (settled) return;
    settled = true;
    cleanupHandoff();
    delete queueItem.cloudMessage;
    reject(new Error('Tempo limite aguardando o inicio do download no navegador externo (5 min)'));
  }, 300000);

  queueItem.cloudMessage = `Aberto no seu navegador (${targetHost || 'web'}). Conclua a verificacao e clique em Download...`;
  updateQueueUI();

  console.log(`[External Browser Handoff] Abrindo ${rawTargetUrl} no navegador padrao do sistema (extensao conectada)...`);
  shell.openExternal(rawTargetUrl).catch(err => {
    if (settled) return;
    settled = true;
    cleanupHandoff();
    delete queueItem.cloudMessage;
    reject(new Error(`Nao foi possivel abrir o navegador padrao: ${err.message}`));
  });
}

function downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, options = {}) {
  if (shouldUseTorboxForItem(queueItem, getItemServiceKey(queueItem))) {
    return reject(new Error('Rota Torbox obrigatória ativa para este serviço: abertura direta do site bloqueada conforme suas configurações.'));
  }
  queueItem.isTorbox = false;
  delete queueItem.torboxType;
  delete queueItem.torboxId;
  delete queueItem.torboxFileId;
  updateQueueUI();
  const mode = options.mode || 'universal';
  let downloadStarted = false;
  let activeDownloadItem = null;
  let isCleanedUp = false;
  let pollChallengeInterval = null;

  let rawTargetUrl = options.targetUrl || queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
  if (mode === 'datanodes' && !rawTargetUrl.startsWith('http')) {
    rawTargetUrl = `https://datanodes.to/${(queueItem.id || '').replace(/^datanodes_/, '')}`;
  }
  if (!rawTargetUrl || !rawTargetUrl.startsWith('http')) {
    return reject(new Error('URL invalida para abertura no navegador integrado'));
  }

  let targetHost = '';
  try {
    targetHost = new URL(rawTargetUrl).hostname.toLowerCase();
  } catch (eHost) {}

  // Se a extensao do Nexus estiver conectada no navegador real (Chrome/Edge), abre no navegador padrao do usuario:
  // evita loops de verificacao Cloudflare Turnstile do Electron embutido e captura o link CDN automaticamente via bridge.
  const bridgeState = getBridgeActivity();
  if (bridgeState && bridgeState.isConnected && !options.forceEmbeddedWindow) {
    return downloadViaExternalBrowserHandoff(queueItem, abortController, localFilePath, rawTargetUrl, targetHost, resolve, reject);
  }

  const { session } = require('electron');
  const partitionName = mode === 'datanodes' ? 'persist:nexus_datanodes_browser' : 'persist:nexus_universal_browser';
  const solverSession = session.fromPartition(partitionName);

  const BLOCKED_POPUP_DOMAINS = [
    'doubleclick.net', 'adservice.google', 'googleads',
    'adsterra', 'popads', 'exoclick', 'propellerads',
    'trafficjunky', 'bet365', 'onclickmega', 'coinhive',
    'monerominer', 'crypto-loot', 'cpmstar', 'yadro.ru',
    'marketgid', 'mgid', 'taboola', 'outbrain', 'adnxs',
    'scorecardresearch', 'zedo', 'revcontent', 'infolinks',
    'chitika', 'bidvertiser', 'yllix', 'clickadu', 'hilltopads',
    'admaven', 'popcash', 'richpush', 'evadav', 'adxad',
    'ero-advertising', 'syndication.exdynsrv.com', 'histats.com',
    'onclickpredictiv.com', 'wigetmedia.com', 'adk2x.com'
  ];

  try {
    solverSession.setPermissionRequestHandler((webContents, permission, callback) => {
      callback(false);
    });
  } catch (ePerm) {}

  const logPrefix = mode === 'datanodes' ? '[DataNodes Browser Engine]' : '[Universal Browser Engine]';

  const win = new BrowserWindow({
    width: 960,
    height: 760,
    show: false,
    title: `Nexus Downloader - Aguardando Download (${targetHost || 'Navegador'})`,
    autoHideMenuBar: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
      partition: partitionName
    }
  });

  try {
    const winMenu = Menu.buildFromTemplate([
      {
        label: 'Abrir no Navegador Padrao (Chrome/Edge)',
        click: () => {
          const curUrl = (!win.isDestroyed() && win.webContents.getURL()) || rawTargetUrl;
          const handoffUrl = (curUrl && curUrl.startsWith('http')) ? curUrl : rawTargetUrl;
          downloadStarted = true;
          cleanup();
          downloadViaExternalBrowserHandoff(queueItem, abortController, localFilePath, handoffUrl, targetHost, resolve, reject);
        }
      },
      {
        label: 'Recarregar Pagina',
        click: () => {
          if (!win.isDestroyed()) win.webContents.reload();
        }
      }
    ]);
    win.setMenu(winMenu);
  } catch (eMenu) {}

  const revealWindow = (reasonMsg) => {
    if (downloadStarted || win.isDestroyed()) return;
    if (reasonMsg) {
      queueItem.cloudMessage = reasonMsg;
      updateQueueUI();
    }
    try {
      win.setTitle(`Nexus Downloader - Conclua a verificacao ou clique em Download (${targetHost || 'Site'})`);
    } catch (eTitle) {}
    if (!win.isVisible()) {
      console.log(`${logPrefix} Exibindo janela interativa para o usuario (${reasonMsg || targetHost})...`);
      win.center();
      win.show();
      win.focus();
    }
  };

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const lower = String(url || '').toLowerCase();
      if (!lower.startsWith('http')) return { action: 'deny' };
      if (BLOCKED_POPUP_DOMAINS.some(d => lower.includes(d))) {
        console.log(`${logPrefix} Bloqueado popup de anuncio:`, url.slice(0, 80));
        return { action: 'deny' };
      }
      const u = new URL(url);
      const host = u.hostname.toLowerCase();
      const baseRoot = targetHost.split('.').slice(-2).join('.');
      const isSameRoot = baseRoot && host.endsWith(baseRoot);
      const looksLikeDownload = /\.(zip|rar|7z|tar|gz|bz2|xz|mp4|mkv|avi|mov|webm|iso|pkg|nsp|xci|pdf|apk|dmg|deb|rpm|exe|msi|bin|\d{3})(?:[?#]|$)/i.test(u.pathname) ||
        lower.includes('/download') || lower.includes('/dl/') || lower.includes('cdn') || lower.includes('storage');

      if (isSameRoot || looksLikeDownload) {
        console.log(`${logPrefix} Abrindo destino de download na mesma janela:`, url.slice(0, 90));
        win.loadURL(url, { httpReferrer: win.webContents.getURL() || rawTargetUrl }).catch(() => {});
        return { action: 'deny' };
      }
    } catch (e) {}
    console.log(`${logPrefix} Bloqueada janela externa nao relacionada:`, String(url || '').slice(0, 80));
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const lower = String(targetUrl || '').toLowerCase();
      if (BLOCKED_POPUP_DOMAINS.some(d => lower.includes(d))) {
        console.warn(`${logPrefix} Redirecionamento de anuncio cancelado:`, targetUrl.slice(0, 80));
        event.preventDefault();
      }
    } catch (e) {}
  });

  const cleanup = () => {
    if (isCleanedUp) return;
    isCleanedUp = true;
    if (pollChallengeInterval) clearInterval(pollChallengeInterval);
    solverSession.removeListener('will-download', onWillDownload);
    if (!win.isDestroyed()) {
      try { win.close(); } catch (e) {}
    }
  };

  const onWillDownload = (event, item, webContents) => {
    if (webContents && webContents.id !== win.webContents.id) return;

    const detectedFilename = item.getFilename() || '';
    const lowerName = detectedFilename.toLowerCase();

    // Ignora downloads acidentais de paginas HTML (ex: clicar em link que baixa .html)
    const reqNameLower = (queueItem.name || '').toLowerCase();
    if ((lowerName.endsWith('.html') || lowerName.endsWith('.htm')) && !reqNameLower.endsWith('.html') && !reqNameLower.endsWith('.htm')) {
      console.warn(`${logPrefix} Ignorando download acidental de pagina HTML:`, detectedFilename);
      event.preventDefault();
      return;
    }

    // Protecao contra scripts/executaveis drive-by inesperados
    const alwaysBlockedExts = ['.bat', '.cmd', '.scr', '.vbs', '.js', '.wsf', '.ps1', '.hta'];
    const execExts = ['.exe', '.msi'];
    const reqExt = path.extname(reqNameLower);
    const reqHasNonExecExt = reqExt && !execExts.includes(reqExt) && !alwaysBlockedExts.includes(reqExt) && reqExt !== '.bin' && reqExt !== '.html';

    if (alwaysBlockedExts.some(ext => lowerName.endsWith(ext)) && !alwaysBlockedExts.includes(reqExt)) {
      console.warn(`${logPrefix} Download de script bloqueado por seguranca:`, detectedFilename);
      event.preventDefault();
      return;
    }
    if (execExts.some(ext => lowerName.endsWith(ext)) && reqHasNonExecExt) {
      console.warn(`${logPrefix} Download executavel inesperado bloqueado (esperado ${reqExt}):`, detectedFilename);
      event.preventDefault();
      return;
    }

    downloadStarted = true;
    activeDownloadItem = item;
    if (pollChallengeInterval) {
      clearInterval(pollChallengeInterval);
      pollChallengeInterval = null;
    }

    console.log(`${logPrefix} will-download interceptado: "${detectedFilename}" (${item.getTotalBytes()} bytes)`);

    // Atualiza nome real, extensao e caminho final de salvamento caso o nome inicial fosse generico ou sem extensao
    let finalSavePath = localFilePath;
    const safeDetectedName = detectedFilename ? sanitizePathSegment(detectedFilename) : '';
    const curExt = path.extname(queueItem.name || '');
    const curIsPlaceholder = !queueItem.name ||
      /^(download|arquivo|file|generic|datanodes_|filekeeper_|sites?\s*gen)/i.test(queueItem.name) ||
      reqNameLower.endsWith('.html') ||
      reqNameLower.endsWith('.bin') ||
      !curExt;

    if (safeDetectedName && path.extname(safeDetectedName) && !safeDetectedName.toLowerCase().endsWith('.html')) {
      if (curIsPlaceholder) {
        queueItem.name = safeDetectedName;
        if (queueItem.relativePath && (queueItem.relativePath.includes('/') || queueItem.relativePath.includes('\\'))) {
          const relParts = queueItem.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
          relParts[relParts.length - 1] = safeDetectedName;
          queueItem.relativePath = relParts.join('/');
        } else {
          queueItem.relativePath = safeDetectedName;
        }
        finalSavePath = path.join(path.dirname(localFilePath), safeDetectedName);
      }
    }

    try {
      const saveDir = path.dirname(finalSavePath);
      if (!fs.existsSync(saveDir)) {
        fs.mkdirSync(saveDir, { recursive: true });
      }
    } catch (eDir) {}

    item.setSavePath(finalSavePath);
    delete queueItem.cloudMessage;
    updateQueueUI();

    if (!win.isDestroyed()) {
      try { win.hide(); } catch (e) {}
    }

    let lastTime = Date.now();
    let lastBytes = 0;

    item.on('updated', (evt, state) => {
      if (state === 'progressing') {
        const received = item.getReceivedBytes();
        const total = item.getTotalBytes();
        queueItem.downloadedBytes = received;
        if (total > 0) {
          queueItem.size = total;
          queueItem.sizeFormatted = formatBytes(total);
          queueItem.progress = Math.min(100, Math.floor((received / total) * 100));
        }
        const now = Date.now();
        const diffTime = (now - lastTime) / 1000;
        if (diffTime >= 0.5) {
          queueItem.speed = Math.max(0, (received - lastBytes) / diffTime);
          if (queueItem.speed > 0 && queueItem.size > queueItem.downloadedBytes) {
            queueItem.eta = Math.max(0, Math.ceil((queueItem.size - queueItem.downloadedBytes) / queueItem.speed));
          }
          lastTime = now;
          lastBytes = received;
        }
        updateQueueUI();
      }
    });

    item.once('done', (evt, state) => {
      cleanup();
      delete queueItem.cloudMessage;
      if (state === 'completed') {
        queueItem.progress = 100;
        queueItem.downloadedBytes = queueItem.size || item.getReceivedBytes();
        queueItem.speed = 0;
        queueItem.eta = 0;
        console.log(`${logPrefix} Download concluido com sucesso:`, finalSavePath);
        updateQueueUI();
        resolve();
      } else {
        console.warn(`${logPrefix} Download finalizado com estado:`, state);
        if (state === 'cancelled') {
          reject(new Error('Download cancelado'));
        } else {
          reject(new Error(`Download interrompido pelo navegador (${state})`));
        }
      }
    });
  };

  solverSession.on('will-download', onWillDownload);

  win.on('closed', () => {
    delete queueItem.cloudMessage;
    if (!downloadStarted && !isCleanedUp) {
      cleanup();
      reject(new Error('Janela do navegador fechada antes do download iniciar'));
    }
  });

  if (abortController && abortController.signal) {
    abortController.signal.addEventListener('abort', () => {
      delete queueItem.cloudMessage;
      cleanup();
      if (activeDownloadItem) {
        try { activeDownloadItem.cancel(); } catch (e) {}
      }
      reject(new Error('Download cancelado'));
    });
  }

  console.log(`${logPrefix} Carregando URL no navegador integrado:`, rawTargetUrl.slice(0, 90));
  queueItem.cloudMessage = 'Carregando pagina de download no navegador integrado...';
  updateQueueUI();

  const loadOpts = mode === 'datanodes' ? { httpReferrer: 'https://datanodes.to/' } : {};
  win.loadURL(rawTargetUrl, loadOpts).catch(e => {
    if (!downloadStarted) {
      console.warn(`${logPrefix} Aviso ao carregar URL inicial:`, e.message);
    }
  });

  let clickedStep1 = false;
  let lastAutoClickAt = 0;
  let isTickRunning = false;
  const startTime = Date.now();

  pollChallengeInterval = setInterval(async () => {
    if (downloadStarted || win.isDestroyed() || isTickRunning) return;
    isTickRunning = true;

    try {
      const elapsed = Date.now() - startTime;
      const pageInfo = await win.webContents.executeJavaScript(`
        (() => {
          const title = (document.title || '').toLowerCase();
          const bodyText = (document.body ? document.body.innerText : '').slice(0, 2000).toLowerCase();
          const btnStep1 = document.getElementById('method_free') || document.querySelector('button[name="method_free"]');
          const dlCountdown = document.querySelector('download-countdown');
          const cfTurnstile = document.querySelector('.cf-turnstile, iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"], iframe[src*="hcaptcha"], iframe[src*="recaptcha"], .g-recaptcha, .h-captcha');
          const isChallengePage = !!cfTurnstile || title.includes('just a moment') || title.includes('um momento') || title.includes('attention required') || bodyText.includes('verify you are human') || bodyText.includes('verifique se voce e humano');

          const isVisible = (el) => {
            if (!el) return false;
            const st = window.getComputedStyle(el);
            return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && el.offsetParent !== null;
          };

          // Verifica se Turnstile tem token preenchido (quando presente)
          const turnstileInput = document.querySelector('input[name="cf-turnstile-response"]');
          const turnstilePending = !!cfTurnstile && (!turnstileInput || !turnstileInput.value || turnstileInput.value.trim().length === 0);

          // Procura botao final real de download no DataNodes (inclusive dentro de download-countdown)
          let readyDownloadBtn = false;
          const candidates = Array.from(document.querySelectorAll('#downloadbtn, a.btn-download, button.btn-download, input[name="download2"], download-countdown button, download-countdown a'));
          for (const el of candidates) {
            const txt = (el.innerText || el.value || '').trim().toLowerCase();
            const isDisabled = el.disabled || el.getAttribute('disabled') !== null || el.getAttribute('aria-disabled') === 'true';
            if (!isDisabled && isVisible(el) && (el.id === 'downloadbtn' || txt.includes('download') || txt.includes('continue'))) {
              if (!txt.includes('premium') && !txt.includes('upgrade') && !txt.includes('register') && !txt.includes('login')) {
                readyDownloadBtn = true;
                break;
              }
            }
          }

          return {
            url: window.location.href,
            hasStep1: !!btnStep1,
            step1Ready: !!(btnStep1 && !btnStep1.disabled && isVisible(btnStep1)),
            hasCountdownComp: !!dlCountdown,
            isChallengePage,
            turnstilePending,
            readyDownloadBtn,
            isSendQuotaBlocked: bodyText.includes("bigger than what's left") || bodyText.includes('bigger than what’s left') || (bodyText.includes('left of your') && bodyText.includes('last 24 hours')),
            detectedQuotaTitle: (document.title || '').replace(/\s*[-|]\s*send\.(?:now|cm).*$/i, '').replace(/^download\s+/i, '').trim()
          };
        })()
      `).catch(() => null);

      if (pageInfo && pageInfo.isSendQuotaBlocked) {
        if (pageInfo.detectedQuotaTitle && !/^(this file is bigger|send\.now|send\.cm|download)/i.test(pageInfo.detectedQuotaTitle) && (queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name))) {
          queueItem.name = sanitizePathSegment(pageInfo.detectedQuotaTitle);
          queueItem.isPlaceholderName = isPlaceholderFilename(queueItem.name);
        }
        clearInterval(pollChallengeInterval);
        delete queueItem.cloudMessage;
        cleanup();
        updateQueueUI();
        return reject(new Error('Limite gratuito de 10 GB/24h do Send.now atingido neste IP. Ative o Send no Torbox em Ajustes para baixar pelo Torbox.'));
      }

      if (pageInfo) {
        if (mode === 'datanodes') {
          // Step 1: Aguarda o proprio script da pagina habilitar #method_free (nao forca botao desabilitado para nao disparar anti-bot)
          if (pageInfo.hasStep1 && pageInfo.step1Ready && !clickedStep1) {
            console.log(`${logPrefix} Step 1 pronto (#method_free habilitado). Disparando clique...`);
            clickedStep1 = true;
            await win.webContents.executeJavaScript(`
              (() => {
                const btn = document.getElementById('method_free') || document.querySelector('button[name="method_free"]');
                if (btn && !btn.disabled) btn.click();
              })()
            `).catch(() => {});
          }

          // Step 2 ou Captcha: exibe a janela imediatamente para o usuario completar Turnstile / clicar em Download
          if (pageInfo.hasCountdownComp || pageInfo.isChallengePage || elapsed > 10000) {
            revealWindow('Conclua a verificacao ou clique em Download na janela aberta (DataNodes)');
          }

          // Se Turnstile ja estiver concluido e houver botao final pronto, tenta acionar o download automaticamente
          if (pageInfo.hasCountdownComp && pageInfo.readyDownloadBtn && !pageInfo.turnstilePending && (Date.now() - lastAutoClickAt > 4000)) {
            lastAutoClickAt = Date.now();
            console.log(`${logPrefix} Botao final habilitado apos verificacao. Acionando download...`);
            await win.webContents.executeJavaScript(`
              (() => {
                const isVisible = (el) => {
                  if (!el) return false;
                  const st = window.getComputedStyle(el);
                  return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && el.offsetParent !== null;
                };
                const candidates = Array.from(document.querySelectorAll('#downloadbtn, a.btn-download, button.btn-download, input[name="download2"], download-countdown button, download-countdown a'));
                for (const el of candidates) {
                  const txt = (el.innerText || el.value || '').trim().toLowerCase();
                  const isDisabled = el.disabled || el.getAttribute('disabled') !== null || el.getAttribute('aria-disabled') === 'true';
                  if (!isDisabled && isVisible(el) && (el.id === 'downloadbtn' || txt.includes('download') || txt.includes('continue'))) {
                    if (!txt.includes('premium') && !txt.includes('upgrade') && !txt.includes('register') && !txt.includes('login')) {
                      el.click();
                      return true;
                    }
                  }
                }
                return false;
              })()
            `).catch(() => {});
          }
        } else {
          // Modo Universal para qualquer site sem scraper dedicado:
          // Se detectar verificacao/captcha ou se passar 4s sem iniciar download automatico, exibe a janela para o usuario clicar em Download
          if (pageInfo.isChallengePage || elapsed >= 4000) {
            revealWindow(`Clique no botao Download na janela aberta (${targetHost || 'site'})`);
          }
        }
      } else if (elapsed >= 5000) {
        revealWindow(`Clique no botao Download na janela aberta (${targetHost || 'site'})`);
      }

      if (elapsed > 300000) {
        clearInterval(pollChallengeInterval);
        delete queueItem.cloudMessage;
        cleanup();
        reject(new Error(`Tempo limite excedido aguardando inicio do download no navegador (5 min)`));
      }
    } catch (e) {
      console.warn(`${logPrefix} Erro no monitoramento:`, e.message);
    } finally {
      isTickRunning = false;
    }
  }, 1000);
}

function downloadDataNodesViaElectron(queueItem, abortController, localFilePath, resolve, reject) {
  return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'datanodes' });
}

function downloadBunkrFile(queueItem) {
  return new Promise(async (resolve, reject) => {
    let isAborted = false;
    queueItem._triedBrowserFallback = false;
    const abortController = new AbortController();
    let currentReqs = [];
    let progressInterval = null;
    let megaDecipher = null;

    const cleanupAndAbort = () => {
      isAborted = true;
      if (progressInterval) clearInterval(progressInterval);
      queueItem.speed = 0;
      queueItem.eta = 0;
      currentReqs.forEach(req => {
        try { req.destroy(); } catch (e) {}
      });
      currentReqs = [];
      updateQueueUI();
    };

    abortController.signal.addEventListener('abort', cleanupAndAbort, { once: true });

    activeDownloads.set(queueItem.id, {
      abortController,
      queueItem
    });

    let localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath || queueItem.name));
    const localDir = path.dirname(localFilePath);

    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }

    try {
      if (isAborted || abortController.signal.aborted) {
        cleanupAndAbort();
        return reject(new Error('Download pausado/cancelado pelo usuário'));
      }

      // Se a pre-submissao em segundo plano ao Torbox ja esta em andamento, aguarda sua conclusao (evita duplicar chamadas a API)
      if (queueItem._torboxPreSubmitPromise) {
        try {
          await queueItem._torboxPreSubmitPromise;
        } catch (ePre) {}
        if (queueItem.status === 'failed' && queueItem.error) {
          return reject(new Error(queueItem.error));
        }
        if (queueItem.relativePath) {
          localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
          const preDir = path.dirname(localFilePath);
          if (!fs.existsSync(preDir)) fs.mkdirSync(preDir, { recursive: true });
        }
      }

      let directUrl = '';
      let referer = 'https://bunkr.cr/';
      let cookieHeader = '';

      if (queueItem._handoffResolved && queueItem.directUrl && String(queueItem.directUrl).startsWith('http')) {
        directUrl = queueItem.directUrl;
        referer = queueItem.referer || '';
        cookieHeader = queueItem.cookieHeader || '';
        queueItem._handoffResolved = false;
        console.log(`[External Browser Handoff] Usando URL direta capturada pelo navegador para "${queueItem.name}"...`);
      } else if (
        shouldUseTorboxForItem(queueItem, getItemServiceKey(queueItem)) &&
        config.torboxApiKey && config.torboxApiKey.trim().length > 0 &&
        !(queueItem.id && String(queueItem.id).startsWith('torbox_')) &&
        !queueItem.torboxType
      ) {
        const tbTargetUrl = queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
        if (tbTargetUrl && (tbTargetUrl.startsWith('http') || tbTargetUrl.startsWith('magnet:'))) {
          try {
            console.log(`[Extension Routing: Torbox -> Nexus] Enviando "${queueItem.name}" para o Torbox antes do download local: ${tbTargetUrl}`);
            queueItem.cloudMessage = 'Enviando link para o Torbox...';
            queueItem.isCloudProcessing = true;
            updateQueueUI();

            const tbFiles = await scanTorboxLink(tbTargetUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0 && (tbFiles[0].directUrl || tbFiles[0].torboxId)) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const isZip = tbItem.isZipDownload || (tbItem.id && String(tbItem.id).endsWith('_zip'));
              queueItem.torboxType = tbType;
              queueItem.torboxId = tbId;
              queueItem.torboxFileId = tbFileId;
              queueItem.isTorbox = true;

              const applyResolvedTorboxMeta = (newName, newSize) => {
                const cleanNewName = newName ? sanitizePathSegment(String(newName).replace(/^.*[/\\]/, '').trim()) : '';
                if (cleanNewName && !isPlaceholderFilename(cleanNewName) && (queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name))) {
                  queueItem.name = cleanNewName;
                  queueItem.isPlaceholderName = false;
                  const splitGrp = extractSplitBaseGroupName(queueItem.name);
                  if (splitGrp) {
                    queueItem.folderName = sanitizePathSegment(splitGrp);
                    queueItem.relativePath = `${queueItem.folderName}/${queueItem.name}`;
                    queueItem.preserveRelativePath = true;
                  } else {
                    const cleanFolder = extractCleanShowName(queueItem.name);
                    const safeFolder = cleanFolder ? sanitizePathSegment(cleanFolder) : null;
                    queueItem.folderName = safeFolder;
                    queueItem.relativePath = safeFolder ? `${safeFolder}/${queueItem.name}` : queueItem.name;
                  }
                  localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                  const updDir = path.dirname(localFilePath);
                  if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                }
                if (newSize && newSize > 0 && (!queueItem.size || queueItem.size === 0)) {
                  queueItem.size = newSize;
                  queueItem.sizeFormatted = formatBytes(newSize);
                }
              };
              applyResolvedTorboxMeta(tbItem.name, tbItem.size);
              updateQueueUI();

              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent, liveMeta) => {
                  if (liveMeta) applyResolvedTorboxMeta(liveMeta.name, liveMeta.size);
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  if (percent >= 100) {
                    queueItem.isCloudProcessing = false;
                    queueItem.isFinished = true;
                    delete queueItem.cloudMessage;
                    delete queueItem.cloudStatus;
                  }
                  updateQueueUI();
                },
                isZip,
                abortController.signal
              );
              if (tbInfo && tbInfo.directUrl) {
                applyResolvedTorboxMeta(tbInfo.resolvedName, tbInfo.resolvedSize);
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isCloudProcessing = false;
                queueItem.isFinished = true;
                queueItem.cloudProgress = 100;
                delete queueItem.cloudMessage;
                delete queueItem.cloudStatus;
                updateQueueUI();
              }
            }
            if (!directUrl) {
              throw new Error('O Torbox não retornou um link CDN pronto para este arquivo. Download direto no hoster bloqueado pelas suas configurações.');
            }
          } catch (tbRouteErr) {
            queueItem.isCloudProcessing = false;
            delete queueItem.cloudMessage;
            updateQueueUI();
            if (tbRouteErr && tbRouteErr.message && /cancelado|pausado/i.test(tbRouteErr.message)) {
              throw tbRouteErr;
            }
            if (tbRouteErr && (tbRouteErr.isTorboxDailyLimit || tbRouteErr.isTorboxHosterOffline)) {
              console.warn(`[Extension Routing: Torbox -> Nexus] ${tbRouteErr.message}`);
              throw tbRouteErr;
            }
            if (tbRouteErr && tbRouteErr.isTorboxActiveSlotLimit) {
              console.log(`[Extension Routing: Torbox -> Nexus] ${tbRouteErr.message} — reagendando na fila Torbox...`);
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${tbRouteErr.message})`);
            }
            console.warn(`[Extension Routing: Torbox -> Nexus] Torbox falhou para "${queueItem.name}" (${tbRouteErr.message}). Fallback direto bloqueado por regra.`);
            throw tbRouteErr;
          }
        } else {
          throw new Error('URL de origem inválida para envio obrigatório ao Torbox. Download direto bloqueado.');
        }
      }

      if (directUrl) {
        // URL direta ja resolvida pelo Handoff ou pelo Roteamento Torbox -> Nexus da extensao
      } else if ((queueItem.id && queueItem.id.startsWith('terabox_')) || queueItem.service === 'terabox' || isTeraBoxUrl(queueItem.url || queueItem.sourceUrl || queueItem.downloadUrl)) {
        console.log(`[TeraBox Worker] Resolvendo link direto de alta velocidade para "${queueItem.name}"...`);
        const tbUrl = queueItem.teraboxUrl || queueItem.sourceUrl || queueItem.url || queueItem.originalUrl;
        const tbFsId = queueItem.teraboxFsId || queueItem.numericId;
        const dlinkAge = queueItem.teraboxDlinkTime ? (Date.now() - queueItem.teraboxDlinkTime) : 0;
        const tbInfo = await resolveTeraBoxDirectUrl(
          tbFsId,
          tbUrl,
          queueItem.teraboxDlink,
          queueItem.teraboxPath,
          queueItem.teraboxShareId,
          queueItem.teraboxUk,
          queueItem.teraboxThumbs,
          dlinkAge
        );
        directUrl = tbInfo.directUrl;
        referer = tbInfo.referer || 'https://teraboxdl.site/';
        cookieHeader = tbInfo.cookie || '';
        queueItem.directUrl = directUrl;
        queueItem.downloadUrl = directUrl;
      } else if (
        !(queueItem.id && String(queueItem.id).startsWith('torbox_')) && !queueItem.torboxType && (
          (queueItem.id && queueItem.id.startsWith('mediafire_')) ||
          queueItem.service === 'MediaFire' ||
          queueItem.service === 'mediafire' ||
          isMediaFireUrl(queueItem.mediafireUrl || queueItem.url || queueItem.sourceUrl)
        )
      ) {
        console.log(`[MediaFire Worker] Resolvendo link direto CDN para "${queueItem.name}"...`);
        const mfKey = queueItem.numericId || (String(queueItem.id || '').startsWith('mediafire_') ? String(queueItem.id).replace('mediafire_', '') : null);
        const mfTargetUrl = queueItem.mediafireUrl || (isMediaFireUrl(queueItem.url) ? queueItem.url : null) || (isMediaFireUrl(queueItem.sourceUrl) ? queueItem.sourceUrl : null);
        const mfInfo = await resolveMediaFireDirectUrl(mfKey, mfTargetUrl);
        directUrl = mfInfo.directUrl;
        referer = mfInfo.referer || 'https://www.mediafire.com/';
        cookieHeader = mfInfo.cookieHeader || '';
        if (mfInfo.fileName && (!queueItem.name || /^(arquivo|download|arquivo_mediafire)/i.test(queueItem.name))) {
          queueItem.name = sanitizePathSegment(mfInfo.fileName);
        }
        if (mfInfo.size && (!queueItem.size || queueItem.size === 0)) {
          queueItem.size = mfInfo.size;
          queueItem.sizeFormatted = formatBytes(mfInfo.size);
        }
      } else if (
        (queueItem.id && String(queueItem.id).startsWith('onedrive_')) ||
        isOneDriveUrl(queueItem.oneDriveUrl) ||
        isOneDriveUrl(queueItem.oneDriveDirectUrl) ||
        isOneDriveUrl(queueItem.url) ||
        isOneDriveUrl(queueItem.sourceUrl)
      ) {
        console.log(`[OneDrive Worker] Resolvendo link direto para "${queueItem.name}"...`);
        const odPageUrl = queueItem.oneDriveUrl || queueItem.sourceUrl || queueItem.url || queueItem.originalUrl || '';
        const odDirectCandidate = queueItem.oneDriveDirectUrl || ((queueItem.directUrl && String(queueItem.directUrl).toLowerCase().includes('download.aspx')) ? queueItem.directUrl : '');
        const odInfo = await resolveOneDriveDirectUrl(
          queueItem.numericId,
          odPageUrl,
          odDirectCandidate,
          queueItem.oneDriveCookie || queueItem.cookieHeader || ''
        );
        directUrl = odInfo.directUrl;
        referer = odInfo.referer || 'https://sharepoint.com/';
        cookieHeader = odInfo.cookie || queueItem.oneDriveCookie || queueItem.cookieHeader || '';
      } else if (queueItem.id && (queueItem.id.startsWith('torbox_') || queueItem.torboxType)) {
        const underlyingService = getItemServiceKey(queueItem);
        const canUseTorbox = shouldUseTorboxForItem(queueItem, underlyingService);

        if (!canUseTorbox) {
          console.log(`[Torbox Guard] Integração Torbox para serviço "${underlyingService}" está DESLIGADA. Forçando resolução 100% NATIVA fora do Torbox para "${queueItem.name}"...`);
          delete queueItem.torboxType;
          delete queueItem.torboxId;
          delete queueItem.torboxFileId;
          delete queueItem.cloudMessage;
          delete queueItem.cloudProgress;
          delete queueItem.cloudStatus;
          queueItem.isCloudProcessing = false;

          if (underlyingService === 'bunkr') {
            console.log(`[Bunkr Worker] Resolvendo URL direta e cookies para "${queueItem.name}" nativamente pelo Nexus...`);
            const bunkrUrl = queueItem.bunkrPageUrl || queueItem.sourceUrl || queueItem.url || queueItem.originalUrl || (queueItem.fileId ? `https://bunkr.ph/f/${queueItem.fileId}` : '');
            const bunkrInfo = await resolveBunkrDirectUrl(queueItem.numericId, queueItem.fileId, bunkrUrl);
            directUrl = bunkrInfo.directUrl || bunkrInfo;
            referer = bunkrInfo.referer || 'https://dl.bunkrr.cr/';
            cookieHeader = bunkrInfo.cookieHeader || '';
          } else if (underlyingService === 'pixeldrain') {
            console.log(`[PixelDrain Worker] Resolvendo download nativo para "${queueItem.name}"...`);
            const targetUrl = queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
            const extractedId = queueItem.fileId || (targetUrl.match(/\/(?:u|file)\/([a-zA-Z0-9_-]+)/i) || [])[1];
            directUrl = extractedId ? `https://pixeldrain.com/api/file/${extractedId}` : (queueItem.directUrl || queueItem.downloadUrl);
            referer = 'https://pixeldrain.com/';
          } else if (underlyingService === 'mediafire') {
            console.log(`[MediaFire Worker] Resolvendo link direto CDN nativo para "${queueItem.name}"...`);
            const mfUrl = queueItem.mediafireUrl || (isMediaFireUrl(queueItem.sourceUrl) ? queueItem.sourceUrl : null) || (isMediaFireUrl(queueItem.url) ? queueItem.url : null);
            const mfKey = queueItem.numericId || (String(queueItem.id || '').startsWith('mediafire_') ? String(queueItem.id).replace('mediafire_', '') : null);
            const mfInfo = await resolveMediaFireDirectUrl(mfKey, mfUrl);
            directUrl = mfInfo.directUrl;
            referer = mfInfo.referer || 'https://www.mediafire.com/';
            cookieHeader = mfInfo.cookieHeader || '';
          } else if (underlyingService === 'terabox') {
            console.log(`[TeraBox Worker] Resolvendo link direto nativo para "${queueItem.name}"...`);
            const tbUrl = queueItem.teraboxUrl || queueItem.sourceUrl || queueItem.url || queueItem.originalUrl;
            const tbFsId = queueItem.teraboxFsId || queueItem.numericId;
            const dlinkAge = queueItem.teraboxDlinkTime ? (Date.now() - queueItem.teraboxDlinkTime) : 0;
            const tbInfo = await resolveTeraBoxDirectUrl(
              tbFsId,
              tbUrl,
              queueItem.teraboxDlink,
              queueItem.teraboxPath,
              queueItem.teraboxShareId,
              queueItem.teraboxUk,
              queueItem.teraboxThumbs,
              dlinkAge
            );
            directUrl = tbInfo.directUrl;
            referer = tbInfo.referer || 'https://teraboxdl.site/';
            cookieHeader = tbInfo.cookie || '';
            queueItem.directUrl = directUrl;
            queueItem.downloadUrl = directUrl;
          } else if (underlyingService === 'vik1ngfile') {
            console.log(`[Vik1ngFile Worker] Resolvendo URL direta nativa para "${queueItem.name}"...`);
            const vkUrl = queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
            const vkInfo = await resolveVikingFileDirectUrl(vkUrl);
            directUrl = vkInfo.directUrl || vkUrl;
            referer = vkUrl || 'https://vik1ngfile.site/';
          } else if (underlyingService === 'gofile') {
            console.log(`[GoFile Worker] Resolvendo URL direta nativa para "${queueItem.name}"...`);
            const targetPageUrl = queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
            const gfInfo = await resolveGoFileDirectUrl(queueItem.fileId, queueItem.directUrl || queueItem.downloadUrl, queueItem.gofileToken);
            directUrl = gfInfo.directUrl;
            cookieHeader = gfInfo.cookieHeader || '';
            referer = gfInfo.referer || targetPageUrl || 'https://gofile.io/';
            queueItem.directUrl = directUrl;
            queueItem.downloadUrl = directUrl;
          } else if (underlyingService === 'send') {
            console.log(`[Send Worker] Resolvendo URL direta nativa para "${queueItem.name}"...`);
            const sendInfo = await resolveSendDirectUrl(queueItem.numericId, queueItem.sendUrl || queueItem.url, null, false);
            directUrl = sendInfo ? sendInfo.directUrl : (queueItem.url || directUrl);
            referer = sendInfo ? sendInfo.referer : 'https://send.now/';
          } else if (underlyingService === 'drime') {
            directUrl = queueItem.url || queueItem.directUrl || queueItem.downloadUrl || '';
            referer = 'https://app.drime.cloud/';
          } else if (underlyingService === 'turbo') {
            const turboInfo = await resolveTurboDirectUrl(queueItem.turboFileId);
            directUrl = turboInfo ? turboInfo.directUrl : (queueItem.url || directUrl);
            referer = 'https://turbo.cr/';
          } else if (underlyingService === 'datanodes') {
            return downloadDataNodesViaElectron(queueItem, abortController, localFilePath, resolve, reject);
          } else if (underlyingService === 'megaup') {
            return downloadMegaUpViaElectron(queueItem, abortController, localFilePath, resolve, reject);
          } else if (underlyingService === 'torbox') {
            throw new Error('A integração com o Torbox está DESLIGADA nas configurações. Ative a integração para baixar Torrents/Magnets.');
          } else {
            directUrl = queueItem.directUrl || queueItem.downloadUrl || queueItem.url || '';
            referer = queueItem.referer || referer;
          }
        } else {
          console.log(`[Torbox Worker] Verificando progresso na nuvem e resolvendo CDN para "${queueItem.name}"...`);
          const tbType = queueItem.torboxType || ((queueItem.id && queueItem.id.includes('_webdl_')) ? 'webdl' : 'torrent');
          const tbId = queueItem.torboxId || (queueItem.id ? (queueItem.id.match(/\d+/g) || [0])[0] : 0);
          const tbFileId = queueItem.torboxFileId !== undefined ? queueItem.torboxFileId : 0;

          const isZip = queueItem.isZipDownload || (queueItem.id && String(queueItem.id).endsWith('_zip'));
          queueItem.isCloudProcessing = true;
          queueItem.cloudMessage = queueItem.cloudMessage || 'Verificando status na nuvem do Torbox...';
          updateQueueUI();

          try {
            const tbInfo = await resolveTorboxDirectUrl(
              queueItem.fileId || queueItem.id,
              config.torboxApiKey,
              tbType,
              tbId,
              tbFileId,
              (statusMsg, percent, liveMeta) => {
                if (liveMeta && applyTorboxMetadataToQueueItem(queueItem, liveMeta.name, liveMeta.size)) {
                  localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                  const updDir = path.dirname(localFilePath);
                  if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                }
                queueItem.cloudProgress = percent;
                queueItem.cloudMessage = statusMsg;
                if (percent >= 100) {
                  queueItem.isCloudProcessing = false;
                  queueItem.isFinished = true;
                  delete queueItem.cloudMessage;
                  delete queueItem.cloudStatus;
                }
                updateQueueUI();
              },
              isZip,
              abortController.signal
            );
            if (tbInfo && tbInfo.directUrl) {
              if (applyTorboxMetadataToQueueItem(queueItem, tbInfo.resolvedName, tbInfo.resolvedSize)) {
                localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                const updDir = path.dirname(localFilePath);
                if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
              }
              directUrl = tbInfo.directUrl;
              referer = tbInfo.referer || 'https://torbox.app/';
              queueItem.isCloudProcessing = false;
              queueItem.isFinished = true;
              queueItem.cloudProgress = 100;
              delete queueItem.cloudMessage;
              delete queueItem.cloudStatus;
              updateQueueUI();
            }
          } catch (e) {
            queueItem.isCloudProcessing = false;
            delete queueItem.cloudMessage;
            updateQueueUI();
            console.warn(`[Torbox Worker] Resolução primária falhou para "${queueItem.name}":`, e.message);
            if (e.message && (e.message.includes('falhou nos servidores do Torbox') || e.message.includes('Download cancelado') || e.message.includes('tempo limite'))) {
              throw e;
            }
          }

          // NUNCA faz fallback para redirect=true (causa HTTP 500 se o CDN nao liberou); falha limpa ativa o Torbox Auto-Retry
          if (!directUrl) {
            throw new Error(`Torbox ainda não disponibilizou o link direto de "${queueItem.name}".`);
          }
        }
      } else if (queueItem.id && queueItem.id.startsWith('drime_')) {
        console.log(`[Drime Worker] Preparando URL direta para "${queueItem.name}"...`);
        directUrl = queueItem.url || queueItem.directUrl || queueItem.downloadUrl || '';
        if (!directUrl && queueItem.id) {
          const parts = queueItem.id.split('_');
          if (parts.length >= 3) {
            const hash = parts[1];
            const childId = parts[2];
            const childHash = Buffer.from(`${childId}|`).toString('base64');
            directUrl = `https://app.drime.cloud/api/v1/file-entries/download/${childHash}`;
            if (!referer || referer === 'https://bunkr.cr/') {
              referer = `https://app.drime.cloud/drive/s/${hash}`;
            }
          }
        }
        referer = queueItem.referer || referer || 'https://app.drime.cloud/';
        cookieHeader = queueItem.cookieHeader || '';
      } else if (queueItem.id && (queueItem.id.startsWith('turbo_') || queueItem.turboFileId)) {
        console.log(`[Turbo Worker] Resolvendo URL direta assinada para "${queueItem.name}"...`);
        const turboInfo = await resolveTurboDirectUrl(queueItem.turboFileId);
        directUrl = turboInfo ? turboInfo.directUrl : (queueItem.url || directUrl);
        referer = 'https://turbo.cr/';
      } else if (queueItem.id && (queueItem.id.startsWith('pixeldrain_') || (queueItem.downloadUrl && queueItem.downloadUrl.includes('pixeldrain.com')))) {
        console.log(`[PixelDrain Worker] Preparando download para "${queueItem.name}"...`);
        const targetPageUrl = queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || (queueItem.fileId ? `https://pixeldrain.com/u/${queueItem.fileId}` : '');
        const useTorbox = shouldUseTorboxForItem(queueItem, 'pixeldrain');
        
        if (useTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          try {
            console.log(`[PixelDrain Worker] Desprotegendo via Torbox API: ${targetPageUrl}`);
            const tbFiles = await scanTorboxLink(targetPageUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0 && (tbFiles[0].directUrl || tbFiles[0].torboxId)) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent) => {
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  updateQueueUI();
                }
              );
              directUrl = tbInfo.directUrl;
              referer = tbInfo.referer || 'https://torbox.app/';
              queueItem.isTorbox = true;
            }
          } catch (e) {
            if (e && e.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${e.message})`);
            }
            throw e;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para PixelDrain: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }

        if (!directUrl) {
          const extractedId = queueItem.fileId || (queueItem.downloadUrl ? (queueItem.downloadUrl.match(/\/u\/([a-zA-Z0-9_-]+)/i) || [])[1] : null);
          directUrl = (extractedId ? `https://pixeldrain.com/api/file/${extractedId}` : queueItem.directUrl) || queueItem.downloadUrl;
          referer = 'https://pixeldrain.com/';
        }
      } else if (queueItem.id && (queueItem.id.startsWith('vik1ng_') || isVikingFileUrl(queueItem.url))) {
        console.log(`[Vik1ngFile Worker] Resolvendo URL direta de alta velocidade para "${queueItem.name}"...`);
        const targetPageUrl = queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
        const useTorbox = shouldUseTorboxForItem(queueItem, 'vik1ngfile');
        
        if (useTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          try {
            console.log(`[Vik1ngFile Worker] Desprotegendo via Torbox API: ${targetPageUrl}`);
            const tbFiles = await scanTorboxLink(targetPageUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0 && tbFiles[0].directUrl) {
              directUrl = tbFiles[0].directUrl;
              referer = 'https://torbox.app/';
              queueItem.isTorbox = true;
            }
          } catch (e) {
            if (e && e.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${e.message})`);
            }
            throw e;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para Vik1ngFile: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }
        
        if (!directUrl) {
          const vkInfo = await resolveVikingFileDirectUrl(targetPageUrl);
          directUrl = vkInfo.directUrl || queueItem.url || targetPageUrl;
          referer = targetPageUrl || 'https://vik1ngfile.site/';
        }
      } else if (queueItem.id && (queueItem.id.startsWith('gofile_') || isGoFileUrl(queueItem.url))) {
        console.log(`[GoFile Worker] Resolvendo URL direta de alta velocidade para "${queueItem.name}"...`);
        const targetPageUrl = queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
        const useTorbox = shouldUseTorboxForItem(queueItem, 'gofile');
        
        if (useTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          try {
            console.log(`[GoFile Worker] Desprotegendo via Torbox API: ${targetPageUrl}`);
            const tbFiles = await scanTorboxLink(targetPageUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0) {
              const matched = tbFiles.find(f => f.name === queueItem.name || f.fileId === queueItem.fileId) || tbFiles[0];
              if (matched && matched.directUrl) {
                directUrl = matched.directUrl;
                referer = 'https://torbox.app/';
                queueItem.isTorbox = true;
              }
            }
          } catch (e) {
            if (e && e.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${e.message})`);
            }
            throw e;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para GoFile: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }
        
        if (!directUrl || directUrl.includes('gofile.io/d/')) {
          try {
            const gfInfo = await resolveGoFileDirectUrl(queueItem.fileId, queueItem.directUrl || queueItem.downloadUrl, queueItem.gofileToken);
            directUrl = gfInfo.directUrl;
            cookieHeader = gfInfo.cookieHeader || '';
            referer = gfInfo.referer || targetPageUrl || 'https://gofile.io/';
            queueItem.directUrl = directUrl;
            queueItem.downloadUrl = directUrl;
          } catch (eGofile) {
            console.warn('[GoFile Worker] Resolução nativa do GoFile falhou:', eGofile.message);
            throw eGofile;
          }
        }

        if (!directUrl || directUrl.includes('gofile.io/d/')) {
          throw new Error('Não foi possível obter o link direto de download do GoFile. Verifique sua conexão ou tente novamente.');
        }

        cookieHeader = cookieHeader || (queueItem.gofileToken ? `accountToken=${queueItem.gofileToken}` : '');
        referer = referer || targetPageUrl || 'https://gofile.io/';
      } else if (queueItem.id && (queueItem.id.startsWith('send_') || isSendUrl(queueItem.sendUrl || queueItem.url))) {
        console.log(`[Send Worker] Resolvendo URL direta do Send para "${queueItem.name}"...`);
        const fileCode = queueItem.numericId || (queueItem.sendUrl ? queueItem.sendUrl.split('/').pop() : '');
        const useTorbox = shouldUseTorboxForItem(queueItem, 'send');
        if (useTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          queueItem.isTorbox = true;
          updateQueueUI();
        }
        const sendInfo = await resolveSendDirectUrl(
          fileCode,
          queueItem.sendUrl || queueItem.url || queueItem.directUrl,
          config.torboxApiKey,
          useTorbox,
          (statusMsg, percent, liveMeta) => {
            if (liveMeta && applyTorboxMetadataToQueueItem(queueItem, liveMeta.name, liveMeta.size)) {
              localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
              const updDir = path.dirname(localFilePath);
              if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
            }
            queueItem.cloudProgress = percent;
            queueItem.cloudMessage = statusMsg;
            if (percent >= 100) {
              queueItem.isCloudProcessing = false;
              queueItem.isFinished = true;
              delete queueItem.cloudMessage;
              delete queueItem.cloudStatus;
            }
            updateQueueUI();
          },
          abortController.signal
        );
        if (sendInfo && sendInfo.isTorbox) {
          queueItem.isTorbox = true;
          queueItem.isCloudProcessing = false;
          queueItem.isFinished = true;
          delete queueItem.cloudMessage;
          delete queueItem.cloudStatus;
          if (applyTorboxMetadataToQueueItem(queueItem, sendInfo.name, sendInfo.size)) {
            localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
            const updDir = path.dirname(localFilePath);
            if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
          }
          updateQueueUI();
        }
        directUrl = sendInfo ? sendInfo.directUrl : (queueItem.url || queueItem.downloadUrl || directUrl);
        referer = sendInfo ? sendInfo.referer : 'https://send.now/';
        if (useTorbox && (!directUrl || isSendUrl(directUrl))) {
          throw new Error('Rota Torbox obrigatória ativa para Send: o Torbox não retornou um link CDN pronto. Download direto em send.now bloqueado.');
        }
      } else if ((queueItem.id && queueItem.id.startsWith('bunkr_')) || isBunkrUrl(queueItem.url || queueItem.bunkrPageUrl || queueItem.sourceUrl || queueItem.downloadUrl) || queueItem.service === 'Bunkr') {
        // Bunkr realiza download 100% NATIVO e de alta velocidade por padrão
        // Se a chave Torbox do Bunkr estiver LIGADA (torboxForServices.bunkr = true), tenta desproteger via Torbox
        // Se a chave estiver DESLIGADA, o Torbox é 100% ignorado e roda exclusivamente nativo pelo Nexus
        const isBunkrTorboxAllowed = shouldUseTorboxForItem(queueItem, 'bunkr');
        if (isBunkrTorboxAllowed && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          console.log(`[Bunkr Worker] Desprotegendo via Torbox API: "${queueItem.name}"...`);
          try {
            const targetUrl = queueItem.bunkrPageUrl || (queueItem.fileId ? `https://bunkr.ph/f/${queueItem.fileId}` : (queueItem.sourceUrl || queueItem.url));
            const tbFiles = await scanTorboxLink(targetUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0 && (tbFiles[0].directUrl || tbFiles[0].torboxId)) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent) => {
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  updateQueueUI();
                }
              );
              directUrl = tbInfo.directUrl;
              referer = tbInfo.referer || 'https://torbox.app/';
              queueItem.isTorbox = true;
            }
          } catch (errStag) {
            if (errStag && errStag.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${errStag.message})`);
            }
            throw errStag;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para Bunkr: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }

        if (!directUrl) {
          console.log(`[Bunkr Worker] Resolvendo URL direta e cookies para "${queueItem.name}" nativamente pelo Nexus...`);
          const bunkrInfo = await resolveBunkrDirectUrl(
            queueItem.numericId,
            queueItem.fileId,
            queueItem.bunkrPageUrl || (queueItem.fileId ? `https://bunkr.ph/f/${queueItem.fileId}` : (queueItem.sourceUrl || queueItem.url))
          );
          directUrl = bunkrInfo.directUrl || bunkrInfo;
          referer = bunkrInfo.referer || 'https://dl.bunkrr.cr/';
          cookieHeader = bunkrInfo.cookieHeader || '';
          if (bunkrInfo.name && (!queueItem.name || queueItem.name === 'download' || queueItem.name === 'arquivo')) {
            queueItem.name = bunkrInfo.name;
          }
        }
      } else if (queueItem.id && (queueItem.id.startsWith('filester_') || isFilesterUrl(queueItem.url || queueItem.downloadUrl))) {
        console.log(`[Filester Worker] Resolvendo link direto de alta velocidade para "${queueItem.name}"...`);
        const fsInfo = await resolveFilesterDirectUrl(queueItem.url || queueItem.directUrl || queueItem.downloadUrl);
        directUrl = fsInfo.directUrl;
        referer = fsInfo.referer || 'https://filester.si/';
      } else if (queueItem.id && (queueItem.id.startsWith('fileditch_') || isFileditchUrl(queueItem.url || queueItem.directUrl || queueItem.downloadUrl))) {
        console.log(`[FileDitch Worker] Resolvendo link direto de alta velocidade para "${queueItem.name}"...`);
        const fdInfo = await resolveFileditchDirectUrl(queueItem.directUrl || queueItem.downloadUrl || queueItem.url);
        directUrl = fdInfo.directUrl;
        referer = fdInfo.referer || 'https://fileditchfiles.st/';
      } else if (queueItem.id && (queueItem.id.startsWith('mega_') || queueItem.megaFolderId)) {
        console.log(`[Mega Worker] Resolvendo stream para "${queueItem.name}"...`);
        const isTorbox = shouldUseTorboxForItem(queueItem, 'mega');
        if (isTorbox) {
          console.log(`[Mega Worker] Resolvendo via Torbox Debrid para "${queueItem.name}"...`);
          queueItem.cloudMessage = 'Enviando para Torbox Debrid...';
          updateQueueUI();
          try {
            const tbFiles = await scanTorboxLink(queueItem.url || queueItem.downloadUrl || queueItem.directUrl || queueItem.sourceUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent) => {
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  updateQueueUI();
                }
              );
              if (tbInfo && tbInfo.directUrl) {
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isTorbox = true;
              }
            }
          } catch (tbErr) {
            if (tbErr && tbErr.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${tbErr.message})`);
            }
            throw tbErr;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para MEGA: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }
        if (!directUrl) {
          const folderId = queueItem.megaFolderId;
          const nodeId = queueItem.megaNodeId || queueItem.megaFileHandle || queueItem.numericId;
          const keyHex = queueItem.megaFileKeyHex || queueItem.megaNodeKeyHex;
          const megaInfo = await resolveMegaFileDirectUrl(folderId, nodeId, keyHex);
          directUrl = megaInfo.directDownloadUrl || megaInfo.streamUrl;
          referer = 'https://mega.nz/';
          if (megaInfo.aesKey && megaInfo.iv) {
            megaDecipher = crypto.createDecipheriv('aes-128-ctr', megaInfo.aesKey, megaInfo.iv);
          } else if (megaInfo.aesKeyHex && megaInfo.ivHex) {
            megaDecipher = crypto.createDecipheriv('aes-128-ctr', Buffer.from(megaInfo.aesKeyHex, 'hex'), Buffer.from(megaInfo.ivHex, 'hex'));
          }
        }
      } else if (queueItem.id && (queueItem.id.startsWith('filekeeper_') || isFileKeeperUrl(queueItem.url) || isFileKeeperUrl(queueItem.downloadUrl) || isFileKeeperUrl(queueItem.sourceUrl) || isFileKeeperUrl(queueItem.originalUrl))) {
        console.log(`[FileKeeper Worker] Resolvendo URL direta para "${queueItem.name}"...`);
        let targetPageUrl = queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || '';
        if (!targetPageUrl || (!targetPageUrl.includes('filekeeper.net') && !targetPageUrl.includes('filekeeper.'))) {
          const rawCode = (queueItem.id || '').replace(/^filekeeper_/, '') || (queueItem.numericId || '');
          if (rawCode && rawCode.length >= 3) {
            targetPageUrl = `https://filekeeper.net/${rawCode}`;
          } else if (queueItem.downloadUrl && (queueItem.downloadUrl.includes('filekeeper.net') || queueItem.downloadUrl.includes('filekeeper.'))) {
            targetPageUrl = queueItem.downloadUrl;
          }
        }

        const useTorbox = shouldUseTorboxForItem(queueItem, 'filekeeper');
        if (useTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0 && targetPageUrl) {
          try {
            console.log(`[FileKeeper Worker] Desprotegendo via Torbox API: ${targetPageUrl}`);
            const tbFiles = await scanTorboxLink(targetPageUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0 && (tbFiles[0].directUrl || tbFiles[0].torboxId)) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent) => {
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  updateQueueUI();
                }
              );
              if (tbInfo && tbInfo.directUrl && !tbInfo.directUrl.includes('api.torbox.app/v1/api/webdl/requestdl?token=')) {
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isTorbox = true;
                const dnPlaceholder = !queueItem.name || /^(download|arquivo|file|datanodes|free\s*download)/i.test(queueItem.name) || !path.extname(queueItem.name);
                if (tbItem.name && dnPlaceholder) {
                  queueItem.name = sanitizePathSegment(tbItem.name);
                  const splitGrp = extractSplitBaseGroupName(queueItem.name);
                  if (splitGrp) {
                    queueItem.folderName = sanitizePathSegment(splitGrp);
                    queueItem.relativePath = `${queueItem.folderName}/${queueItem.name}`;
                  }
                }
                if (tbItem.size && tbItem.size > 0 && (!queueItem.size || queueItem.size === 0)) {
                  queueItem.size = tbItem.size;
                  queueItem.sizeFormatted = tbItem.sizeFormatted || formatBytes(tbItem.size);
                }
              }
            }
          } catch (e) {
            if (e && e.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${e.message})`);
            }
            throw e;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para FileKeeper: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }

        if (!directUrl && targetPageUrl) {
          try {
            console.log(`[FileKeeper Worker] Obtendo URL direta CDN assinada para "${queueItem.name}"...`);
            const fkRes = await resolveFileKeeperDirectUrl(targetPageUrl);
            if (fkRes && fkRes.directUrl) {
              directUrl = fkRes.directUrl;
              referer = 'https://filekeeper.net/';
              if (fkRes.fileName && (!queueItem.name || queueItem.name === 'arquivo' || queueItem.name === 'download')) {
                queueItem.name = fkRes.fileName;
              }
            }
          } catch (fkErr) {
            console.warn('[FileKeeper Worker] Falha ao re-resolver FileKeeper via HTTP:', fkErr.message);
            if (queueItem.directUrl && queueItem.directUrl.startsWith('http') && !queueItem.directUrl.includes('filekeeper.net/')) {
              directUrl = queueItem.directUrl;
              referer = 'https://filekeeper.net/';
            } else {
              console.log(`[FileKeeper Worker] Roteando para motor navegador integrado: "${queueItem.name}"`);
              return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'universal', targetUrl: targetPageUrl });
            }
          }
        }
      } else if (queueItem.id && (queueItem.id.startsWith('datanodes_') || isDataNodesUrl(queueItem.url) || isDataNodesUrl(queueItem.downloadUrl) || isDataNodesUrl(queueItem.sourceUrl) || isDataNodesUrl(queueItem.originalUrl))) {
        console.log(`[DataNodes Worker] Resolvendo download para "${queueItem.name}"...`);
        let targetPageUrl = queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || '';
        if (!targetPageUrl || (!targetPageUrl.includes('datanodes.to') && !targetPageUrl.includes('datanodes.'))) {
          const rawCode = (queueItem.id || '').replace(/^datanodes_/, '') || (queueItem.numericId || '');
          if (rawCode && rawCode.length >= 3) {
            targetPageUrl = `https://datanodes.to/${rawCode}`;
          } else if (queueItem.downloadUrl && (queueItem.downloadUrl.includes('datanodes.to') || queueItem.downloadUrl.includes('datanodes.'))) {
            targetPageUrl = queueItem.downloadUrl;
          }
        }

        const useTorbox = shouldUseTorboxForItem(queueItem, 'datanodes');
        if (useTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0 && targetPageUrl) {
          try {
            console.log(`[DataNodes Worker] Desprotegendo via Torbox API: ${targetPageUrl}`);
            queueItem.isCloudProcessing = true;
            queueItem.cloudMessage = 'Enviando DataNodes para o Torbox...';
            updateQueueUI();
            const tbFiles = await scanTorboxLink(targetPageUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0 && (tbFiles[0].directUrl || tbFiles[0].torboxId)) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const isZip = tbItem.isZipDownload || (tbItem.id && String(tbItem.id).endsWith('_zip'));
              queueItem.torboxType = tbType;
              queueItem.torboxId = tbId;
              queueItem.torboxFileId = tbFileId;
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent, liveMeta) => {
                  if (liveMeta && applyTorboxMetadataToQueueItem(queueItem, liveMeta.name, liveMeta.size)) {
                    localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                    const updDir = path.dirname(localFilePath);
                    if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                  }
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  if (percent >= 100) {
                    queueItem.isCloudProcessing = false;
                    queueItem.isFinished = true;
                    delete queueItem.cloudMessage;
                    delete queueItem.cloudStatus;
                  }
                  updateQueueUI();
                },
                isZip,
                abortController.signal
              );
              if (tbInfo && tbInfo.directUrl && !tbInfo.directUrl.includes('api.torbox.app/v1/api/webdl/requestdl?token=')) {
                if (applyTorboxMetadataToQueueItem(queueItem, tbInfo.resolvedName || tbItem.name, tbInfo.resolvedSize || tbItem.size)) {
                  localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                  const updDir = path.dirname(localFilePath);
                  if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                }
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isTorbox = true;
                queueItem.isCloudProcessing = false;
                queueItem.isFinished = true;
                queueItem.cloudProgress = 100;
                delete queueItem.cloudMessage;
                delete queueItem.cloudStatus;
                updateQueueUI();
              }
            }
          } catch (e) {
            queueItem.isCloudProcessing = false;
            delete queueItem.cloudMessage;
            updateQueueUI();
            if (e && e.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${e.message})`);
            }
            throw e;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para DataNodes: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }

        if (!directUrl) {
          if (queueItem.directUrl && queueItem.directUrl.startsWith('http') && !queueItem.directUrl.includes('datanodes.to/')) {
            directUrl = queueItem.directUrl;
            referer = 'https://datanodes.to/';
          } else {
            console.log(`[DataNodes Worker] Roteando download para o motor Electron Session / Turnstile Solver: "${queueItem.name}"`);
            return downloadDataNodesViaElectron(queueItem, abortController, localFilePath, resolve, reject);
          }
        }
      } else if (queueItem.id && (queueItem.id.startsWith('onefichier_') || queueItem.id.startsWith('1fichier_') || (queueItem.url && queueItem.url.includes('1fichier.com')))) {
        const isTorbox = shouldUseTorboxForItem(queueItem, '1fichier');
        if (isTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          console.log(`[1Fichier Worker] Resolvendo link via Torbox Cloud Debrid para "${queueItem.name}"...`);
          queueItem.isCloudProcessing = true;
          queueItem.cloudMessage = 'Enviando 1Fichier para o Torbox...';
          updateQueueUI();
          try {
            const tbFiles = await scanTorboxLink(queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || queueItem.directUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const isZip = tbItem.isZipDownload || (tbItem.id && String(tbItem.id).endsWith('_zip'));
              queueItem.torboxType = tbType;
              queueItem.torboxId = tbId;
              queueItem.torboxFileId = tbFileId;
              const applyF1Meta = (nm, sz) => {
                const cleanNm = nm ? sanitizePathSegment(String(nm).replace(/^.*[/\\]/, '').trim()) : '';
                if (cleanNm && !isPlaceholderFilename(cleanNm) && (queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name))) {
                  queueItem.name = cleanNm;
                  queueItem.isPlaceholderName = false;
                  const splitGrp = extractSplitBaseGroupName(cleanNm);
                  if (splitGrp) {
                    queueItem.folderName = sanitizePathSegment(splitGrp);
                    queueItem.relativePath = `${queueItem.folderName}/${cleanNm}`;
                    queueItem.preserveRelativePath = true;
                  } else {
                    queueItem.relativePath = queueItem.folderName ? `${sanitizePathSegment(queueItem.folderName)}/${cleanNm}` : cleanNm;
                  }
                  localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                  const updDir = path.dirname(localFilePath);
                  if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                }
                if (sz && sz > 0 && (!queueItem.size || queueItem.size === 0)) {
                  queueItem.size = sz;
                  queueItem.sizeFormatted = formatBytes(sz);
                }
              };
              applyF1Meta(tbItem.name, tbItem.size);
              updateQueueUI();
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent, liveMeta) => {
                  if (liveMeta) applyF1Meta(liveMeta.name, liveMeta.size);
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  if (percent >= 100) {
                    queueItem.isCloudProcessing = false;
                    queueItem.isFinished = true;
                    delete queueItem.cloudMessage;
                    delete queueItem.cloudStatus;
                  }
                  updateQueueUI();
                },
                isZip,
                abortController.signal
              );
              if (tbInfo && tbInfo.directUrl) {
                applyF1Meta(tbInfo.resolvedName, tbInfo.resolvedSize);
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isCloudProcessing = false;
                queueItem.isFinished = true;
                queueItem.cloudProgress = 100;
                delete queueItem.cloudMessage;
                delete queueItem.cloudStatus;
                updateQueueUI();
              }
            }
          } catch (tbErr) {
            queueItem.isCloudProcessing = false;
            delete queueItem.cloudMessage;
            updateQueueUI();
            if (tbErr && (tbErr.isTorboxDailyLimit || (tbErr.message && /cancelado|pausado/i.test(tbErr.message)))) {
              throw tbErr;
            }
            if (tbErr && tbErr.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${tbErr.message})`);
            }
            console.warn('[1Fichier Worker] Falha ao resolver no Torbox (fallback direto bloqueado):', tbErr.message);
            throw tbErr;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para 1Fichier: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }
        if (!directUrl) {
          const rawF1Url = queueItem.directUrl || queueItem.downloadUrl || queueItem.url || '';
          const f1CodeM = String(rawF1Url).match(/1fichier\.com\/\?([a-zA-Z0-9_-]{6,40})/i);
          directUrl = f1CodeM ? `https://1fichier.com/?${f1CodeM[1]}` : rawF1Url;
          referer = queueItem.referer || 'https://1fichier.com/';
        }
      } else if (queueItem.id && (queueItem.id.startsWith('rapidgator_') || (queueItem.url && (queueItem.url.includes('rapidgator') || queueItem.url.includes('rg.to'))))) {
        const isTorbox = shouldUseTorboxForItem(queueItem, 'rapidgator');
        const targetRgUrl = queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || queueItem.directUrl || '';
        if (isTorbox && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
          console.log(`[RapidGator Worker] Resolvendo link via Torbox Cloud Debrid para "${queueItem.name}"...`);
          queueItem.isCloudProcessing = true;
          queueItem.cloudMessage = 'Enviando Rapidgator para o Torbox...';
          updateQueueUI();
          try {
            const tbFiles = await scanTorboxLink(targetRgUrl, config.torboxApiKey);
            if (tbFiles && tbFiles.length > 0) {
              const tbItem = tbFiles[0];
              const tbType = tbItem.torboxType || 'webdl';
              const tbId = tbItem.torboxId || 0;
              const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
              const isZip = tbItem.isZipDownload || (tbItem.id && String(tbItem.id).endsWith('_zip'));
              queueItem.torboxType = tbType;
              queueItem.torboxId = tbId;
              queueItem.torboxFileId = tbFileId;
              if (applyTorboxMetadataToQueueItem(queueItem, tbItem.name, tbItem.size)) {
                localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                const updDir = path.dirname(localFilePath);
                if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
              }
              updateQueueUI();
              const tbInfo = await resolveTorboxDirectUrl(
                tbItem.fileId || tbItem.id,
                config.torboxApiKey,
                tbType,
                tbId,
                tbFileId,
                (statusMsg, percent, liveMeta) => {
                  if (liveMeta && applyTorboxMetadataToQueueItem(queueItem, liveMeta.name, liveMeta.size)) {
                    localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                    const updDir = path.dirname(localFilePath);
                    if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                  }
                  queueItem.cloudProgress = percent;
                  queueItem.cloudMessage = statusMsg;
                  if (percent >= 100) {
                    queueItem.isCloudProcessing = false;
                    queueItem.isFinished = true;
                    delete queueItem.cloudMessage;
                    delete queueItem.cloudStatus;
                  }
                  updateQueueUI();
                },
                isZip,
                abortController.signal
              );
              if (tbInfo && tbInfo.directUrl) {
                if (applyTorboxMetadataToQueueItem(queueItem, tbInfo.resolvedName, tbInfo.resolvedSize)) {
                  localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
                  const updDir = path.dirname(localFilePath);
                  if (!fs.existsSync(updDir)) fs.mkdirSync(updDir, { recursive: true });
                }
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isCloudProcessing = false;
                queueItem.isFinished = true;
                queueItem.cloudProgress = 100;
                delete queueItem.cloudMessage;
                delete queueItem.cloudStatus;
                updateQueueUI();
              }
            }
          } catch (tbErr) {
            queueItem.isCloudProcessing = false;
            delete queueItem.cloudMessage;
            updateQueueUI();
            if (tbErr && (tbErr.isTorboxDailyLimit || tbErr.isTorboxHosterOffline || (tbErr.message && /cancelado|pausado/i.test(tbErr.message)))) {
              throw tbErr;
            }
            if (tbErr && tbErr.isTorboxActiveSlotLimit) {
              throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${tbErr.message})`);
            }
            console.warn('[RapidGator Worker] Falha ao resolver no Torbox (fallback direto bloqueado):', tbErr.message);
            throw tbErr;
          }
          if (!directUrl) {
            throw new Error('Rota Torbox obrigatória ativa para Rapidgator: o Torbox não retornou o link CDN. Download direto bloqueado.');
          }
        }
        if (!directUrl) {
          directUrl = targetRgUrl || queueItem.directUrl || queueItem.downloadUrl || queueItem.url || '';
          referer = queueItem.referer || 'https://rapidgator.net/';
        }
      } else if (
        (queueItem.id && queueItem.id.startsWith('megaup_')) ||
        (queueItem.service && String(queueItem.service).toLowerCase() === 'megaup') ||
        (queueItem.url && queueItem.url.includes('megaup.net')) ||
        (queueItem.downloadUrl && queueItem.downloadUrl.includes('megaup.net')) ||
        (queueItem.directUrl && queueItem.directUrl.includes('megaup.net'))
      ) {
        if (queueItem.isHttpDirect && queueItem.directUrl && !queueItem.directUrl.includes('megaup.net') && !queueItem.directUrl.includes('megaupdownup.org') && queueItem.directUrl.startsWith('http')) {
          directUrl = queueItem.directUrl;
          referer = queueItem.referer || 'https://megaup.net/';
        } else {
          const isTorbox = shouldUseTorboxForItem(queueItem, 'megaup');
          if (isTorbox) {
            try {
              console.log(`[MegaUp Worker] Tentando resolução via Torbox Debrid para "${queueItem.name}"...`);
              const tbFiles = await scanTorboxLink(queueItem.url || queueItem.downloadUrl || queueItem.directUrl, config.torboxApiKey);
              if (tbFiles && tbFiles.length > 0) {
                const tbItem = tbFiles[0];
                const tbType = tbItem.torboxType || 'webdl';
                const tbId = tbItem.torboxId || 0;
                const tbFileId = tbItem.torboxFileId !== undefined ? tbItem.torboxFileId : 0;
                const tbInfo = await resolveTorboxDirectUrl(
                  tbItem.fileId || tbItem.id,
                  config.torboxApiKey,
                  tbType,
                  tbId,
                  tbFileId,
                  (statusMsg, percent) => {
                    queueItem.cloudProgress = percent;
                    queueItem.cloudMessage = statusMsg;
                    updateQueueUI();
                  }
                );
                directUrl = tbInfo.directUrl;
                referer = tbInfo.referer || 'https://torbox.app/';
                queueItem.isTorbox = true;
              }
            } catch (e) {
              if (e && e.isTorboxActiveSlotLimit) {
                throw new Error(`HTTP 503 Torbox sem vaga ativa no momento (${e.message})`);
              }
              throw e;
            }
            if (!directUrl) {
              throw new Error('Rota Torbox obrigatória ativa para MegaUp: o Torbox não retornou o link CDN. Download direto bloqueado.');
            }
          }
          if (!directUrl) {
            console.log(`[MegaUp Worker] Roteando download para o motor Electron Session / Cloudflare Solver: "${queueItem.name}"`);
            return downloadMegaUpViaElectron(queueItem, abortController, localFilePath, resolve, reject);
          }
        }
      } else if (
        (queueItem.id && String(queueItem.id).startsWith('gdrive_')) ||
        queueItem.gdriveFileId ||
        isGoogleDriveUrl(queueItem.url || queueItem.downloadUrl || queueItem.directUrl)
      ) {
        const gParsed = extractDriveId(queueItem.url || queueItem.downloadUrl || queueItem.directUrl || '');
        const gFileId = queueItem.gdriveFileId || queueItem.fileId || (gParsed && !gParsed.isFolder ? gParsed.id : String(queueItem.id || '').replace(/^gdrive_/, ''));
        if (gFileId) {
          console.log(`[Google Drive Public Worker] Resolvendo stream direto para "${queueItem.name}" (ID: ${gFileId})...`);
          try {
            const gdInfo = await resolveGoogleDriveDirectUrl(gFileId, queueItem.resourceKey, queueItem.directUrl || queueItem.downloadUrl);
            directUrl = gdInfo.directUrl;
            referer = gdInfo.referer || 'https://drive.google.com/';
            if (gdInfo.cookieHeader) cookieHeader = gdInfo.cookieHeader;
            if (gdInfo.size && (!queueItem.size || queueItem.size === 0)) {
              queueItem.size = gdInfo.size;
              queueItem.sizeFormatted = formatBytes(gdInfo.size);
            }
            if (gdInfo.fileName && (!queueItem.name || /^arquivo_/i.test(queueItem.name) || !path.extname(queueItem.name))) {
              queueItem.name = sanitizePathSegment(gdInfo.fileName);
            }
          } catch (gdErr) {
            if (driveService && (gdErr.isQuotaError || (gdErr.message && (gdErr.message.includes('401') || gdErr.message.includes('403') || gdErr.message.includes('privado'))))) {
              console.log(`[Google Drive Public Worker] Delegando "${queueItem.name}" para API OAuth conectada...`);
              queueItem.id = gFileId;
              queueItem.isHttpDirect = false;
              queueItem.downloadUrl = null;
              queueItem.directUrl = null;
              return downloadFile(queueItem).then(resolve).catch(reject);
            }
            throw gdErr;
          }
        } else {
          directUrl = queueItem.directUrl || queueItem.downloadUrl || queueItem.url || '';
          referer = queueItem.referer || 'https://drive.google.com/';
        }
      } else {
        directUrl = queueItem.directUrl || queueItem.downloadUrl || queueItem.url || '';
        referer = queueItem.referer || referer;
        if (queueItem.cookieHeader && !cookieHeader) {
          cookieHeader = queueItem.cookieHeader;
        }
      }

      console.log(`[HTTP Direct Worker] URL direta obtida com sucesso:`, directUrl);

      // URL direta pronta: define com precisao absoluta se este arquivo foi processado pelo Torbox ou baixado diretamente
      if (directUrl && String(directUrl).startsWith('http')) {
        const lowerDirect = String(directUrl).toLowerCase();
        if (lowerDirect.includes('tb-cdn') || lowerDirect.includes('torbox.app')) {
          queueItem.isTorbox = true;
        } else {
          queueItem.isTorbox = false;
          delete queueItem.torboxType;
          delete queueItem.torboxId;
          delete queueItem.torboxFileId;
        }
        queueItem.isCloudProcessing = false;
        queueItem.isFinished = true;
        if (queueItem.cloudProgress !== undefined) queueItem.cloudProgress = 100;
        delete queueItem.cloudMessage;
        delete queueItem.cloudStatus;
        updateQueueUI();
      }

      if (abortController.signal.aborted) {
        return reject(new Error('Download cancelado'));
      }

      const service = getItemServiceKey(queueItem);

      if ((!directUrl || !String(directUrl).startsWith('http')) && service !== 'torbox' && service !== 'mega' && service !== 'gdrive' && !megaDecipher) {
        const fallbackPageUrl = queueItem.originalUrl || queueItem.sourceUrl || queueItem.url || queueItem.downloadUrl || '';
        if (fallbackPageUrl && fallbackPageUrl.startsWith('http') && !queueItem._triedBrowserFallback) {
          queueItem._triedBrowserFallback = true;
          console.log(`[Universal Browser Engine] URL direta nao obtida para "${queueItem.name}". Abrindo navegador integrado para "${fallbackPageUrl}"...`);
          return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'universal', targetUrl: fallbackPageUrl });
        }
      }

      let parsedUrl = new URL(directUrl);
      let transport = parsedUrl.protocol === 'https:' ? https : http;

      const userAgentToUse = (service === 'bunkr')
        ? 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0'
        : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

      const refererToUse = (service === 'bunkr')
        ? (referer || 'https://dl.bunkrr.cr/')
        : (service === 'terabox' ? (referer || 'https://teraboxdl.site/') : (service === 'playstation' ? '' : referer));

      const reqHeaders = {
        'User-Agent': userAgentToUse,
        ...(refererToUse ? { 'Referer': refererToUse } : {}),
        ...(queueItem.headers || {})
      };
      if (cookieHeader && String(cookieHeader).trim()) {
        reqHeaders['Cookie'] = String(cookieHeader).trim();
      }

      const reqOptions = {
        rejectUnauthorized: false,
        headers: reqHeaders
      };
      const isMainBunkrDomain = (h) => !h || h === 'bunkr.cr' || h === 'bunkr.ph' || h === 'bunkr.is' || h === 'bunkr.su' || h === 'bunkr.site' || h === 'bunkr.pk' || h === 'balbums.st' || h.startsWith('dl.bunkr');
      if (service === 'bunkr' && parsedUrl && parsedUrl.hostname.includes('bunkr') && !isMainBunkrDomain(parsedUrl.hostname) && offlineBunkrSubdomains.has(parsedUrl.hostname)) {
        return reject(new Error(`Servidor CDN ${parsedUrl.hostname} marcado como off-line/bloqueado no provedor. Ignorado instantaneamente.`));
      }

      // Pré-Flight para obter URL CDN final real e tamanho autoritativo dos cabeçalhos (suporta até 5 redirecionamentos HTTP 3xx)
      let supportsRangeHeader = true;
      let pfLastResult = null;

      if (queueItem.needsBrowserFallback && service !== 'torbox' && service !== 'mega' && service !== 'gdrive' && !megaDecipher && !queueItem._triedBrowserFallback) {
        queueItem._triedBrowserFallback = true;
        console.log(`[Universal Browser Engine] Item marcado como pagina interativa. Abrindo navegador integrado para "${queueItem.name}"...`);
        return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'universal' });
      }

      try {
        let probeUrl = directUrl;
        let probeRedirects = 0;

        while (probeRedirects < 5) {
          const probeParsed = new URL(probeUrl);
          const probeTransport = probeParsed.protocol === 'https:' ? https : http;

          const pfResult = await new Promise((resPf) => {
            const pfReq = probeTransport.request(probeUrl, {
              method: 'GET',
              headers: {
                ...reqOptions.headers,
                'Range': 'bytes=0-0'
              },
              rejectUnauthorized: false
            }, res => {
              const statusCode = res.statusCode;
              const location = res.headers.location;
              let realSize = 0;

              if (res.headers['content-range']) {
                const match = res.headers['content-range'].match(/\/(\d+)$/);
                if (match) realSize = parseInt(match[1], 10);
              }
              if (!realSize && res.headers['content-length'] && statusCode === 200) {
                realSize = parseInt(res.headers['content-length'], 10);
              }

              const isRangeOk = (statusCode === 206 || res.headers['accept-ranges'] === 'bytes');
              const contentDisposition = res.headers['content-disposition'] || '';
              const contentType = res.headers['content-type'] || '';

              pfReq.destroy();
              resPf({ statusCode, location, realSize, isRangeOk, contentDisposition, contentType });
            });

            pfReq.setTimeout(15000, () => {
              try { pfReq.destroy(); } catch (e) {}
              resPf({ statusCode: 500 });
            });

            pfReq.on('error', (err) => {
              if (err && (err.code === 'EPROTO' || (err.message && err.message.includes('WRONG_VERSION_NUMBER'))) && probeUrl.startsWith('https:')) {
                console.warn('[HTTP Direct Worker] SSL/TLS EPROTO detectado no pré-flight (WRONG_VERSION_NUMBER). Revertendo URL para HTTP puro...');
                probeUrl = probeUrl.replace(/^https:/i, 'http:');
                directUrl = directUrl.replace(/^https:/i, 'http:');
                parsedUrl = new URL(directUrl);
                transport = http;
                resPf({ statusCode: 307, location: probeUrl, realSize: 0, isRangeOk: false });
              } else {
                resPf({ statusCode: 500 });
              }
            });
            pfReq.end();
          });

          if (pfResult.location && pfResult.statusCode >= 300 && pfResult.statusCode < 400) {
            let nextUrl = pfResult.location;
            if (nextUrl.startsWith('/')) {
              const u = new URL(probeUrl);
              nextUrl = `${u.protocol}//${u.host}${nextUrl}`;
            }
            const nextLower = nextUrl.toLowerCase();
            if (nextLower.includes('malwarebytes') || (nextLower.includes('block.') && nextLower.includes('cat='))) {
              const blockedHost = parsedUrl ? parsedUrl.hostname : 'CDN';
              const hostParts = blockedHost.split('.').filter(Boolean);
              const wildcardHost = hostParts.length >= 2 ? `*.${hostParts.slice(-2).join('.')}` : blockedHost;
              return reject(new Error(`Download bloqueado pelo antivírus/firewall local (Malwarebytes) ao acessar ${blockedHost}. Adicione uma exceção para ${wildcardHost} na Proteção Web do Malwarebytes.`));
            }
            probeUrl = nextUrl;
            directUrl = nextUrl;
            parsedUrl = new URL(directUrl);
            transport = parsedUrl.protocol === 'https:' ? https : http;
            probeRedirects++;
          } else {
            const pfIsHtmlPage = !!(pfResult.contentType && pfResult.contentType.toLowerCase().includes('text/html'));
            const pfIsOkBinary = (pfResult.statusCode === 200 || pfResult.statusCode === 206) && !pfIsHtmlPage;
            if (pfResult.realSize > 0 && pfIsOkBinary) {
              console.log(`[HTTP Direct Worker] Tamanho autoritativo retornado pelo CDN: ${pfResult.realSize} bytes (anterior: ${queueItem.size})`);
              queueItem.size = pfResult.realSize;
              queueItem.sizeFormatted = formatBytes(pfResult.realSize);
            } else if (pfIsHtmlPage) {
              console.warn(`[HTTP Direct Worker] Pré-flight recebeu página HTML (${pfResult.realSize || 0} bytes) em vez de binário — preservando tamanho original (${queueItem.size || 0} bytes).`);
            }

            let serverFileName = '';
            if (pfResult.contentDisposition) {
              serverFileName = parseFilenameFromContentDisposition(pfResult.contentDisposition);
            }
            let serverMimeType = pfResult.contentType || '';

            const isGenericCurrentName = !!queueItem.isPlaceholderName || isPlaceholderFilename(queueItem.name);

            if (serverFileName && !isPlaceholderFilename(serverFileName) && isGenericCurrentName) {
              queueItem.name = sanitizePathSegment(serverFileName);
              queueItem.isPlaceholderName = false;
              const splitGrp = extractSplitBaseGroupName(queueItem.name);
              if (splitGrp) {
                queueItem.folderName = sanitizePathSegment(splitGrp);
                queueItem.relativePath = `${queueItem.folderName}/${queueItem.name}`;
                queueItem.preserveRelativePath = true;
              } else {
                const cleanFolder = extractCleanShowName(queueItem.name);
                const safeFolder = cleanFolder ? sanitizePathSegment(cleanFolder) : null;
                queueItem.folderName = safeFolder;
                queueItem.relativePath = safeFolder ? `${safeFolder}/${queueItem.name}` : queueItem.name;
              }
              localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
              const pfUpdDir = path.dirname(localFilePath);
              if (!fs.existsSync(pfUpdDir)) fs.mkdirSync(pfUpdDir, { recursive: true });
              updateQueueUI();
            }

            if (!path.extname(queueItem.name)) {
              const mimeExt = getExtensionFromMime(serverMimeType);
              if (mimeExt) {
                queueItem.name = `${queueItem.name}${mimeExt}`;
              } else {
                try {
                  const uExt = path.extname(new URL(directUrl).pathname);
                  if (uExt && uExt.length <= 6 && uExt.length >= 2) {
                    queueItem.name = `${queueItem.name}${uExt}`;
                  }
                } catch (e) {}
              }
            }

            const pfSplitGroup = extractSplitBaseGroupName(queueItem.name);
            const curFolderIsSplitOrGeneric = !queueItem.folderName ||
              queueItem.folderName === 'Downloads' ||
              /^(download(\s*now)?|avulso|sites?\s*gen|datanodes|filekeeper|1fichier)/i.test(queueItem.folderName) ||
              !!extractSplitBaseGroupName(queueItem.folderName);

            if (pfSplitGroup && (!queueItem.preserveRelativePath || curFolderIsSplitOrGeneric)) {
              const safeSplitFolder = sanitizePathSegment(pfSplitGroup);
              queueItem.folderName = safeSplitFolder;
              queueItem.relativePath = `${safeSplitFolder}/${queueItem.name}`;
            } else if (queueItem.preserveRelativePath && queueItem.relativePath && (queueItem.relativePath.includes('/') || queueItem.relativePath.includes('\\'))) {
              const dirPart = queueItem.relativePath.replace(/\\/g, '/').split('/').slice(0, -1).map(s => sanitizePathSegment(s)).filter(Boolean).join('/');
              queueItem.relativePath = dirPart ? `${dirPart}/${queueItem.name}` : queueItem.name;
            } else if (queueItem.folderName && queueItem.folderName !== 'Downloads' && !queueItem.folderName.toLowerCase().includes('avulso')) {
              queueItem.relativePath = `${sanitizePathSegment(queueItem.folderName)}/${queueItem.name}`;
            } else {
              queueItem.relativePath = queueItem.name;
            }
            localFilePath = path.join(config.downloadPath, sanitizeLocalPath(queueItem.relativePath));
            const newLocalDir = path.dirname(localFilePath);
            if (!fs.existsSync(newLocalDir)) {
              fs.mkdirSync(newLocalDir, { recursive: true });
            }
            updateQueueUI();
            supportsRangeHeader = pfResult.isRangeOk;
            pfLastResult = pfResult;
            break;
          }
        }
      } catch (e) {
        console.warn('[HTTP Direct Worker] Erro no pré-flight de cabeçalhos:', e.message);
      }

      const mustStayTorbox = shouldUseTorboxForItem(queueItem, service);
      const isUniversalFallbackEligible = !mustStayTorbox && service !== 'torbox' && service !== 'mega' && service !== 'gdrive' && !megaDecipher && !queueItem._triedBrowserFallback;
      const preflightIsWebPageOrBlocked = pfLastResult && (
        (pfLastResult.contentType && pfLastResult.contentType.toLowerCase().includes('text/html')) ||
        [401, 403, 405, 429, 503].includes(pfLastResult.statusCode)
      );
      if (isUniversalFallbackEligible && preflightIsWebPageOrBlocked) {
        queueItem._triedBrowserFallback = true;
        console.log(`[Universal Browser Engine] Pre-flight detectou pagina HTML ou protecao (HTTP ${pfLastResult.statusCode}, ${pfLastResult.contentType || 'n/a'}). Abrindo navegador integrado para "${queueItem.name}"...`);
        return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'universal' });
      }

      const mode = getDownloadMode(service);
      const isTorboxCdn = !!(queueItem.isTorbox || queueItem.torboxId || queueItem.routingMode === 'torbox_nexus' || (directUrl && String(directUrl).includes('tb-cdn')));
      // Para Torbox CDN e arquivos grandes (>250 MB), usa stream sequencial continuo (offset 0) para evitar que o NTFS trave o pool libuv preenchendo zeros em offsets de multiplos GB em HDs mecanicos (ex: drive T:)
      const isMultiMode = !megaDecipher && !isTorboxCdn && (service !== 'terabox' && service !== 'onedrive' && service !== 'mega' && service !== 'torbox') && mode === 'multi' && (queueItem.size > 5 * 1024 * 1024 && queueItem.size <= 250 * 1024 * 1024) && supportsRangeHeader;

      let lastTime = Date.now();
      let lastBytes = 0;
      let stagnantStartTime = null;

      progressInterval = setInterval(() => {
        if (isAborted) return;
        const now = Date.now();
        const timeDiff = (now - lastTime) / 1000;
        if (timeDiff > 0.5) {
          const bytesDiff = queueItem.downloadedBytes - lastBytes;
          queueItem.speed = bytesDiff / timeDiff;
          lastTime = now;
          lastBytes = queueItem.downloadedBytes;

          if (queueItem.downloadedBytes > 0) {
            delete queueItem.cloudMessage;
            delete queueItem.cloudProgress;
          }

          if (queueItem.size > 0 && queueItem.speed > 0) {
            const remainingBytes = queueItem.size - queueItem.downloadedBytes;
            queueItem.eta = Math.max(0, Math.ceil(remainingBytes / queueItem.speed));
            queueItem.progress = Math.min(100, Math.floor((queueItem.downloadedBytes / queueItem.size) * 100));
          }

          // Monitora estagnação: Aborta e avança a fila após 60 segundos (1 minuto) a 0 KB/s
          if (queueItem.speed === 0) {
            if (!stagnantStartTime) {
              stagnantStartTime = now;
            } else if (now - stagnantStartTime >= 60 * 1000) { // 1 minuto (60.000 ms) estagnado
              console.warn(`[Stagnation Guard] Download de "${queueItem.name}" parado a 0 KB/s por 1 minuto. Avançando a fila...`);
              const sKeyStag = getItemServiceKey(queueItem);
              const alreadyUsingTorbox = !!(queueItem.isTorbox || queueItem.torboxId || (directUrl && String(directUrl).includes('tb-cdn')));
              if (!alreadyUsingTorbox && shouldUseTorboxForItem(queueItem, sKeyStag) && config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
                console.log(`[Stagnation Guard] Alternando "${queueItem.name}" para o Torbox após 1 min a 0 KB/s...`);
                queueItem.useTorboxFallback = true;
                queueItem.cloudMessage = 'Download estagnado por 1min (0 KB/s). Alternando para o Torbox...';
                updateQueueUI();
                cleanupAndAbort();
                return reject(new Error('Download estagnado por 1 minuto a 0 KB/s. Alternando para o Torbox...'));
              } else {
                cleanupAndAbort();
                return reject(new Error('ETIMEDOUT: Download estagnado a 0 KB/s por 1 minuto consecutivo.'));
              }
            }
          } else {
            stagnantStartTime = null;
          }

          updateQueueUI();
        }
      }, 500);

      // Conexão Única criada sob demanda (buffer sequencial de 4 MB para escrita fluida em HDs de alta capacidade)
      let singleWriteStream = null;
      const startSingleDownload = (targetUrl, currentReqOptions, redirectCount = 0) => {
        if (!singleWriteStream || singleWriteStream.destroyed) {
          singleWriteStream = fs.createWriteStream(localFilePath, { highWaterMark: 4 * 1024 * 1024 });
        }
        const writeStream = singleWriteStream;

        if (redirectCount > 10) {
          clearInterval(progressInterval);
          writeStream.destroy();
          return reject(new Error('Muitos redirecionamentos HTTP no download'));
        }

        const targetParsed = new URL(targetUrl);
        const targetTransport = targetParsed.protocol === 'https:' ? https : http;

        const req = targetTransport.get(targetUrl, currentReqOptions, res => {
          const cleanupFileOnFailure = () => {
            if (fs.existsSync(localFilePath)) {
              try { fs.unlinkSync(localFilePath); } catch (e) {}
            }
          };

          // Trata redirecionamentos HTTP 301, 302, 303, 307, 308
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            let nextUrl = res.headers.location;
            if (nextUrl.startsWith('/')) {
              nextUrl = `${targetParsed.protocol}//${targetParsed.host}${nextUrl}`;
            }
            console.log(`[HTTP Direct Worker] Redirecionando (${res.statusCode}) para: ${nextUrl}`);

            if (nextUrl.toLowerCase().includes('malwarebytes') || (nextUrl.toLowerCase().includes('block') && nextUrl.toLowerCase().includes('cat='))) {
              clearInterval(progressInterval);
              writeStream.destroy();
              cleanupFileOnFailure();
              const blockedHost = targetParsed ? targetParsed.hostname : 'CDN';
              const hostParts = blockedHost.split('.').filter(Boolean);
              const wildcardHost = hostParts.length >= 2 ? `*.${hostParts.slice(-2).join('.')}` : blockedHost;
              return reject(new Error(`Download bloqueado pelo antivírus/firewall local (Malwarebytes) ao acessar ${blockedHost}. Adicione uma exceção para ${wildcardHost} ou desative a Proteção Web.`));
            }

            let updatedCookie = currentReqOptions.headers['Cookie'] || '';
            if (res.headers['set-cookie']) {
              const newCookies = res.headers['set-cookie'].map(c => c.split(';')[0]).join('; ');
              updatedCookie = updatedCookie ? `${updatedCookie}; ${newCookies}` : newCookies;
            }

            const nextOptions = {
              ...currentReqOptions,
              headers: {
                ...currentReqOptions.headers,
                'Cookie': updatedCookie,
                'Referer': targetUrl
              }
            };

            return startSingleDownload(nextUrl, nextOptions, redirectCount + 1);
          }

          if (res.statusCode !== 200 && res.statusCode !== 206) {
            clearInterval(progressInterval);
            writeStream.destroy();
            cleanupFileOnFailure();
            if ([401, 403, 405, 429, 503].includes(res.statusCode) && !mustStayTorbox && service !== 'torbox' && service !== 'mega' && service !== 'gdrive' && !megaDecipher && !queueItem._triedBrowserFallback && !isAborted) {
              queueItem._triedBrowserFallback = true;
              console.log(`[Universal Browser Engine] Stream retornou HTTP ${res.statusCode}. Migrando automaticamente para o navegador integrado...`);
              return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'universal' });
            }
            return reject(new Error(`Servidor retornou HTTP ${res.statusCode}`));
          }

          if (res.headers['content-type'] && res.headers['content-type'].includes('text/html')) {
            clearInterval(progressInterval);
            writeStream.destroy();
            cleanupFileOnFailure();
            if (!mustStayTorbox && service !== 'torbox' && service !== 'mega' && service !== 'gdrive' && !megaDecipher && !queueItem._triedBrowserFallback && !isAborted) {
              queueItem._triedBrowserFallback = true;
              console.log(`[Universal Browser Engine] Stream retornou HTML em vez de binario. Migrando automaticamente para o navegador integrado...`);
              return downloadUniversalViaElectron(queueItem, abortController, localFilePath, resolve, reject, { mode: 'universal' });
            }
            return reject(new Error('Servidor ou antivírus retornou página HTML em vez do arquivo binário.'));
          }

          const totalLength = parseInt(res.headers['content-length'], 10);
          if (totalLength && totalLength > 0 && (!queueItem.size || queueItem.size === 0)) {
            queueItem.size = totalLength;
            queueItem.sizeFormatted = formatBytes(totalLength);
          }

          // Cabecalhos HTTP recebidos com sucesso: desativa o timeout de socket de conexao inicial e delega o monitoramento ao stallWatchdog (60s)
          try { req.setTimeout(0); } catch (e) {}

          let lastDataReceivedTime = Date.now();
          const stallWatchdog = setInterval(() => {
            if (isAborted) {
              clearInterval(stallWatchdog);
              return;
            }
            const timeSinceLastData = Date.now() - lastDataReceivedTime;
            if (timeSinceLastData > 60000) {
              console.warn(`[HTTP Direct Worker] Download estagnado (${Math.round(timeSinceLastData / 1000)}s sem transferência de dados). Destruindo conexão travada...`);
              clearInterval(stallWatchdog);
              try { req.destroy(new Error('ETIMEDOUT: Conexão estagnada sem dados nos últimos 60 segundos')); } catch (e) {}
            }
          }, 3000);

          res.on('data', chunk => {
            if (isAborted) return;
            lastDataReceivedTime = Date.now();
            queueItem.downloadedBytes += chunk.length;
          });

          if (megaDecipher) {
            res.pipe(megaDecipher).pipe(writeStream);
          } else {
            res.pipe(writeStream);
          }

          writeStream.on('finish', () => {
            clearInterval(stallWatchdog);
            clearInterval(progressInterval);
            if (isAborted) {
              cleanupFileOnFailure();
              reject(new Error('Download cancelado pelo usuário'));
            } else if (queueItem.size > 0 && queueItem.downloadedBytes < Math.floor(queueItem.size * 0.95)) {
              cleanupFileOnFailure();
              reject(new Error(`Download bloqueado pelo antivírus (Malwarebytes): baixou apenas ${formatBytes(queueItem.downloadedBytes)} de ${formatBytes(queueItem.size)}. Adicione *.tb-cdn.cx às exceções do Malwarebytes.`));
            } else {
              resolve();
            }
          });

          writeStream.on('error', err => {
            clearInterval(stallWatchdog);
            clearInterval(progressInterval);
            reject(err);
          });
        });

        currentReqs.push(req);
        const onAbort = () => {
          try { req.destroy(); } catch (e) {}
          try { writeStream.destroy(); } catch (e) {}
        };
        abortController.signal.addEventListener('abort', onAbort, { once: true });

        req.setTimeout(30000, () => {
          console.warn('[HTTP Direct Worker] Socket timeout (30s sem dados de resposta do CDN). Destruindo requisição pendente...');
          try { req.destroy(new Error('ETIMEDOUT: Tempo limite de conexão esgotado (Servidor CDN sem resposta)')); } catch (e) {}
        });

        req.on('socket', socket => {
          socket.on('error', err => {
            console.warn('[Socket Warning]: Network socket error:', err.message);
          });
        });

        req.on('error', err => {
          const isMainBunkrDomain = (h) => !h || h === 'bunkr.cr' || h === 'bunkr.ph' || h === 'bunkr.is' || h === 'bunkr.su' || h === 'bunkr.site' || h === 'bunkr.pk' || h === 'balbums.st' || h.startsWith('dl.bunkr');
          if (service === 'bunkr' && parsedUrl && parsedUrl.hostname.includes('bunkr') && !isMainBunkrDomain(parsedUrl.hostname) && err && (err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED' || (err.message && err.message.includes('Tempo limite')))) {
            console.warn(`[Bunkr Worker] Marcando subdomínio CDN ${parsedUrl.hostname} como off-line em memória (BunkrDownloader 1.3.0)...`);
            offlineBunkrSubdomains.add(parsedUrl.hostname);
          }
          if (err && (err.code === 'EPROTO' || (err.message && err.message.includes('WRONG_VERSION_NUMBER'))) && targetUrl.startsWith('https:')) {
            console.warn('[HTTP Direct Worker] SSL/TLS EPROTO detectado no stream (WRONG_VERSION_NUMBER). Revertendo URL para HTTP puro...');
            const httpUrl = targetUrl.replace(/^https:/i, 'http:');
            return startSingleDownload(httpUrl, currentReqOptions, redirectCount);
          }
          clearInterval(progressInterval);
          if (writeStream && !writeStream.destroyed) writeStream.destroy();
          reject(err);
        });
      };

      // Multiconexão Otimizada (sem fs.truncateSync bloqueante de 6 GB e com destruicao segura de handles antes do fallback)
      if (isMultiMode && queueItem.size > 0) {
        const isTorboxCdn = !!(queueItem.isTorbox || queueItem.torboxId || (directUrl && String(directUrl).includes('tb-cdn')));
        const numSegments = isTorboxCdn ? 2 : 4;
        console.log(`[HTTP Direct Worker] Iniciando multiconexão (${numSegments} conexões) para ${service}: "${queueItem.name}"`);
        const totalSize = queueItem.size;
        const segmentSize = Math.floor(totalSize / numSegments);

        // Cria arquivo vazio instantaneamente sem travar a main thread zerando 6 GB no disco
        fs.writeFileSync(localFilePath, '');

        let segmentsProgress = new Array(numSegments).fill(0);
        const segmentPromises = [];
        const activeSegReqs = [];
        const activeSegStreams = [];
        let multiFailed = false;

        const destroyAllSegments = () => {
          multiFailed = true;
          activeSegReqs.forEach(r => { try { r.destroy(); } catch (e) {} });
          activeSegStreams.forEach(s => { try { s.destroy(); } catch (e) {} });
          activeSegReqs.length = 0;
          activeSegStreams.length = 0;
        };

        for (let i = 0; i < numSegments; i++) {
          const start = i * segmentSize;
          const end = (i === numSegments - 1) ? totalSize - 1 : (start + segmentSize - 1);
          const segmentIndex = i;

          const p = new Promise((resSeg, rejSeg) => {
            const failSeg = (err) => {
              destroyAllSegments();
              rejSeg(err);
            };
            const segOptions = {
              ...reqOptions,
              headers: {
                ...reqOptions.headers,
                'Range': `bytes=${start}-${end}`
              }
            };

            const downloadSegmentWithRedirects = (segUrl, segOpts, redCount = 0) => {
              if (multiFailed || isAborted) return resSeg();
              if (redCount > 5) return failSeg(new Error('Muitos redirecionamentos no segmento'));
              const segParsed = new URL(segUrl);
              const segTransport = segParsed.protocol === 'https:' ? https : http;

              const req = segTransport.get(segUrl, segOpts, res => {
                if (multiFailed || isAborted) {
                  try { req.destroy(); } catch (e) {}
                  return resSeg();
                }
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                  let nxt = res.headers.location;
                  if (nxt.startsWith('/')) {
                    nxt = `${segParsed.protocol}//${segParsed.host}${nxt}`;
                  }
                  req.destroy();
                  return downloadSegmentWithRedirects(nxt, segOpts, redCount + 1);
                }

                if (res.statusCode !== 200 && res.statusCode !== 206) {
                  try { req.destroy(); } catch (e) {}
                  return failSeg(new Error(`Servidor retornou HTTP ${res.statusCode}`));
                }
                if (res.headers['content-type'] && res.headers['content-type'].toLowerCase().includes('text/html')) {
                  try { req.destroy(); } catch (e) {}
                  return failSeg(new Error('Servidor retornou HTML no segmento em vez de binario'));
                }

                const segWriteStream = fs.createWriteStream(localFilePath, {
                  flags: 'r+',
                  start: start,
                  highWaterMark: 1024 * 1024
                });
                activeSegStreams.push(segWriteStream);

                res.on('data', chunk => {
                  if (isAborted || multiFailed) return;
                  segmentsProgress[segmentIndex] += chunk.length;
                  queueItem.downloadedBytes = segmentsProgress.reduce((a, b) => a + b, 0);
                });

                res.pipe(segWriteStream);

                segWriteStream.on('finish', () => {
                  try { segWriteStream.close(); } catch (e) {}
                  resSeg();
                });

                segWriteStream.on('error', failSeg);
                res.on('error', failSeg);
              });

              activeSegReqs.push(req);
              currentReqs.push(req);

              req.setTimeout(30000, () => {
                try { req.destroy(); } catch (e) {}
                failSeg(new Error('Timeout de conexão com servidor CDN'));
              });

              req.on('error', (eReq) => {
                if (multiFailed || isAborted) return resSeg();
                failSeg(eReq);
              });
              return req;
            };

            downloadSegmentWithRedirects(directUrl, segOptions);
          });

          segmentPromises.push(p);
        }

        try {
          await Promise.all(segmentPromises);
          if (isAborted) {
            clearInterval(progressInterval);
            return reject(new Error('Download cancelado pelo usuário'));
          }
          clearInterval(progressInterval);
          return resolve();
        } catch (err) {
          destroyAllSegments();
          if (isAborted) {
            clearInterval(progressInterval);
            return reject(new Error('Download cancelado pelo usuário'));
          }
          console.warn(`[HTTP Direct Worker] Multiconexão falhou (${err.message}). Migrando para conexão única de segurança...`);
          // Aguarda 200ms para o Windows liberar os handles dos segmentos antes de reabrir o arquivo em modo unico
          await new Promise(r => setTimeout(r, 200));
          try { fs.writeFileSync(localFilePath, ''); } catch (e) {}
          queueItem.downloadedBytes = 0;
          lastBytes = 0;
          stagnantStartTime = null;
          return startSingleDownload(directUrl, reqOptions, 0);
        }
      }

      // Conexão Única (Single stream)
      console.log(`[HTTP Direct Worker] Iniciando conexão única para ${service}: "${queueItem.name}"`);
      return startSingleDownload(directUrl, reqOptions, 0);
    } catch (err) {
      reject(err);
    }
  });
}

function downloadFile(queueItem) {
  const id = (queueItem && queueItem.id) || '';
  const isGoogleDrive = !queueItem.isHttpDirect && !queueItem.downloadUrl && (id.length === 33 || id.length === 19 || (!id.includes('_') && !id.startsWith('psn') && !id.startsWith('send') && !id.startsWith('drime') && !id.startsWith('turbo') && !id.startsWith('torbox') && !id.startsWith('gofile') && !id.startsWith('onedrive') && !id.startsWith('terabox') && !id.startsWith('mediafire') && !id.startsWith('bunkr') && !id.startsWith('megaup') && !id.startsWith('generic') && !id.startsWith('scraper')));

  if (!isGoogleDrive || queueItem.downloadUrl || queueItem.isHttpDirect || queueItem.sendUrl || !driveService) {
    if (isGoogleDrive && !driveService && !queueItem.gdriveFileId) {
      queueItem.gdriveFileId = id;
    }
    return downloadBunkrFile(queueItem);
  }

  return new Promise(async (resolve, reject) => {
    if (!driveService) {
      return reject(new Error('Google Drive desconectado'));
    }
    queueItem.isTorbox = false;
    delete queueItem.torboxType;
    delete queueItem.torboxId;
    delete queueItem.torboxFileId;

    const localFilePath = path.join(config.downloadPath, queueItem.relativePath);
    const localDir = path.dirname(localFilePath);

    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }

    let progressInterval = null;
    let tempFileId = null;
    let activeStreams = [];
    let isAborted = false;

    // Abort controller principal da fila
    const mainAbortController = new AbortController();

    activeDownloads.set(queueItem.id, {
      abortController: mainAbortController,
      startTime: Date.now(),
      lastBytes: 0,
      speedSamples: []
    });

    const cleanupTempFile = async () => {
      if (tempFileId) {
        try {
          await driveService.files.delete({
            fileId: tempFileId,
            supportsAllDrives: true
          });
          console.log(`Copia temporaria de cota excedida deletada do Drive: ${tempFileId}`);
        } catch (e) {
          console.error(`Erro ao deletar copia temporaria ${tempFileId}:`, e.message);
        }
      }
    };

    const cleanupStreams = () => {
      isAborted = true;
      activeStreams.forEach(s => {
        try {
          s.abortController.abort();
          if (s.writeStream) {
            s.writeStream.destroy();
          }
        } catch (e) {}
      });
      activeStreams = [];
    };

    // Motor de Download (Conexão Única ou Multiconexão Otimizada)
    const downloadSegmented = async (fileId, totalSize) => {
      let numSegments = 1;
      const isMultiMode = getDownloadMode('gdrive') === 'multi';

      if (isMultiMode && totalSize > 10 * 1024 * 1024) {
        numSegments = 4; // Máximo de 4 conexões paralelas para acelerar sem estourar rate-limit do Google
      }

      if (numSegments > 1) {
        console.log(`Iniciando download de "${queueItem.name}" (${formatBytes(totalSize)}) usando ${numSegments} conexoes simultaneas (Modo Rapido).`);
      } else {
        console.log(`Iniciando download de "${queueItem.name}" (${formatBytes(totalSize)}) usando Conexao Unica (Modo Seguro - Anti-Bloqueio).`);
      }

      // Cria e pré-aloca o arquivo local se for multiconexão
      if (numSegments > 1 && totalSize > 0) {
        fs.writeFileSync(localFilePath, '');
        fs.truncateSync(localFilePath, totalSize);
      } else {
        fs.writeFileSync(localFilePath, '');
      }

      const segmentSize = (numSegments > 1 && totalSize > 0) ? Math.floor(totalSize / numSegments) : totalSize;
      const segmentPromises = [];
      
      // Controla o progresso de cada parte individualmente
      queueItem.downloadedBytes = 0;
      let segmentsProgress = new Array(numSegments).fill(0);

      for (let i = 0; i < numSegments; i++) {
        if (isAborted) break;

        const start = i * segmentSize;
        const end = (i === numSegments - 1) ? totalSize - 1 : (start + segmentSize - 1);
        const segmentIndex = i;

        const segmentAbort = new AbortController();
        const streamInfo = {
          abortController: segmentAbort,
          writeStream: null
        };
        activeStreams.push(streamInfo);

        const promise = (async () => {
          let retries = 3;
          while (retries > 0) {
            try {
              if (isAborted) return;

              const requestHeaders = {};
              if (numSegments > 1 && totalSize > 0) {
                requestHeaders.Range = `bytes=${start + segmentsProgress[segmentIndex]}-${end}`;
              }

              const response = await driveService.files.get(
                { fileId: fileId, alt: 'media', supportsAllDrives: true },
                {
                  headers: requestHeaders,
                  responseType: 'stream',
                  signal: segmentAbort.signal,
                  httpsAgent: httpsAgent // Reutiliza conexões via Keep-Alive
                }
              );

              // Opções de escrita em disco
              const writeOptions = { highWaterMark: 1024 * 1024 }; // 1MB buffer de escrita
              if (numSegments > 1 && totalSize > 0) {
                writeOptions.flags = 'r+';
                writeOptions.start = start + segmentsProgress[segmentIndex];
              }

              const writeStream = fs.createWriteStream(localFilePath, writeOptions);
              streamInfo.writeStream = writeStream;

              response.data.on('data', (chunk) => {
                segmentsProgress[segmentIndex] += chunk.length;
                queueItem.downloadedBytes = segmentsProgress.reduce((a, b) => a + b, 0);
                if (totalSize > 0) {
                  queueItem.progress = Math.min(100, Math.round((queueItem.downloadedBytes / totalSize) * 100));
                }
              });

              await new Promise((res, rej) => {
                response.data.pipe(writeStream);
                writeStream.on('finish', () => {
                  writeStream.close();
                  res();
                });
                writeStream.on('error', (e) => {
                  writeStream.close();
                  rej(e);
                });
                response.data.on('error', (e) => {
                  writeStream.destroy();
                  rej(e);
                });
              });

              break; // Sucesso, sai do loop de tentativas para este segmento
            } catch (err) {
              const errMsg = err.message || '';
              const isQuotaError = errMsg.includes('downloadQuotaExceeded') || 
                                   (err.response && err.response.data && JSON.stringify(err.response.data).includes('downloadQuotaExceeded'));
              
              if (isQuotaError) {
                // Se for erro de cota, nao adianta retentar. Lança o erro imediatamente para ativar o contorno de cópia.
                throw err;
              }

              retries--;
              if (segmentAbort.signal.aborted || isAborted) {
                throw new Error('Cancelado');
              }
              if (retries === 0) {
                throw err;
              }
              console.warn(`[WARN] Tentativa falhou no segmento ${segmentIndex} para "${queueItem.name}". Restam ${retries} retentativas. Erro: ${err.message}`);
              await new Promise(r => setTimeout(r, 1500)); // Espera 1.5s antes de tentar novamente
            }
          }
        })();

        segmentPromises.push(promise);
      }

      await Promise.all(segmentPromises);
    };

    try {
      let fileToDownloadId = queueItem.id;
      let fileSize = queueItem.size;

      // Se o tamanho do arquivo não estiver disponível na fila, busca metadados
      if (fileSize === 0) {
        const metadata = await driveService.files.get(
          {
            fileId: fileToDownloadId,
            fields: 'size',
            supportsAllDrives: true
          },
          {
            httpsAgent: httpsAgent
          }
        );
        fileSize = parseInt(metadata.data.size || '0');
        queueItem.size = fileSize;
      }

      // Monitoramento e atualização periódica de velocidade da Fila
      progressInterval = setInterval(() => {
        const downloadInfo = activeDownloads.get(queueItem.id);
        if (!downloadInfo) return;

        const now = Date.now();
        const currentBytes = queueItem.downloadedBytes;
        const bytesDiff = currentBytes - downloadInfo.lastBytes;

        downloadInfo.lastBytes = currentBytes;
        
        let instantSpeed = bytesDiff;
        downloadInfo.speedSamples.push(instantSpeed);
        if (downloadInfo.speedSamples.length > 5) {
          downloadInfo.speedSamples.shift();
        }
        const avgSpeed = downloadInfo.speedSamples.reduce((a, b) => a + b, 0) / downloadInfo.speedSamples.length;
        queueItem.speed = avgSpeed;

        if (avgSpeed > 0 && queueItem.size > 0) {
          queueItem.eta = Math.round((queueItem.size - queueItem.downloadedBytes) / avgSpeed);
        } else {
          queueItem.eta = 0;
        }

        updateQueueUI();
      }, 1000);

      // Ouvinte para o sinalizador de abortamento global (Pause/Cancel)
      mainAbortController.signal.addEventListener('abort', () => {
        cleanupStreams();
      });

      try {
        await downloadSegmented(fileToDownloadId, fileSize);
      } catch (err) {
        const errMsg = err.message || '';
        const isQuotaError = errMsg.includes('downloadQuotaExceeded') || 
                             (err.response && err.response.data && JSON.stringify(err.response.data).includes('downloadQuotaExceeded')) ||
                             errMsg.includes('403');
        if (isQuotaError) {
          console.log(`[INFO] Erro de cota detectado. Criando copia temporaria de contorno...`);
          
          let copyResponse;
          let copyRetries = 3;
          while (copyRetries > 0) {
            try {
              copyResponse = await driveService.files.copy(
                {
                  fileId: queueItem.id,
                  supportsAllDrives: true,
                  requestBody: {
                    name: `GDD_TEMP_${Date.now()}_${queueItem.name}`
                  }
                },
                {
                  httpsAgent: httpsAgent
                }
              );
              break; // Sucesso, sai do loop de retentativas
            } catch (copyErr) {
              copyRetries--;
              if (copyRetries === 0) {
                throw copyErr; // Se esgotou todas, relança a falha
              }
              console.warn(`[WARN] Falha ao criar copia temporaria (Restam ${copyRetries} tentativas). Erro: ${copyErr.message}`);
              await new Promise(r => setTimeout(r, 2000)); // Espera 2s antes do retry
            }
          }

          tempFileId = copyResponse.data.id;
          fileToDownloadId = tempFileId;
          console.log(`[INFO] Copia de contorno criada com ID: ${tempFileId}. Reiniciando download segmentado...`);

          if (isAborted) {
            await cleanupTempFile();
            throw new Error('Cancelado');
          }

          await downloadSegmented(fileToDownloadId, fileSize);
        } else {
          throw err;
        }
      }

      clearInterval(progressInterval);
      await cleanupTempFile();
      resolve();

    } catch (err) {
      clearInterval(progressInterval);
      cleanupStreams();
      if (fs.existsSync(localFilePath) && queueItem.status !== 'paused') {
        try { fs.unlinkSync(localFilePath); } catch (e) {}
      }
      await cleanupTempFile();

      if (err.message && (err.message.includes('invalid_grant') || err.message.includes('Invalid Credentials'))) {
        console.warn('[AUTH] Token do Google Drive expirou (invalid_grant). Removendo token.json invalido...');
        if (fs.existsSync(TOKEN_FILE)) {
          try { fs.unlinkSync(TOKEN_FILE); } catch (e) {}
        }
        driveService = null;
        reject(new Error('Sessão do Google expirada (invalid_grant). Vá em Ajustes, clique em Desconectar e conecte sua Conta Google novamente.'));
        return;
      }

      reject(err);
    }
  });
}

// ==========================================
// Handlers IPC (Comunicação com a UI)
// ==========================================

// Configurações
ipcMain.handle('get-config', () => {
  return config;
});

ipcMain.handle('set-config', (event, newConfig) => {
  const hasTorboxSvcUpdate = !!(newConfig && newConfig.torboxForServices && typeof newConfig.torboxForServices === 'object');
  config = {
    ...config,
    ...newConfig,
    downloadModes: {
      ...config.downloadModes,
      ...(newConfig.downloadModes || {})
    },
    torboxForServices: {
      ...config.torboxForServices,
      ...(newConfig.torboxForServices || {})
    },
    serviceMaxConcurrent: {
      ...config.serviceMaxConcurrent,
      ...(newConfig.serviceMaxConcurrent || {})
    }
  };
  if (hasTorboxSvcUpdate) {
    config.torboxServicesUpdatedAt = Date.now();
  }
  saveConfig();
  downloadQueue.forEach(item => {
    if (item.status === 'pending') {
      const sKey = getItemServiceKey(item);
      if (shouldUseTorboxForItem(item, sKey)) {
        item.routingMode = 'torbox_nexus';
        if (!item.torboxId) scheduleTorboxPreSubmit(item);
      } else {
        item.routingMode = 'nexus_only';
        item.isTorbox = false;
        delete item.torboxType;
        delete item.torboxId;
        delete item.torboxFileId;
        item.isCloudProcessing = false;
        delete item.cloudMessage;
        delete item.cloudProgress;
        delete item.cloudStatus;
      }
    }
  });
  updateQueueUI();
  processQueue();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('config-updated', config);
  }
  return config;
});

ipcMain.handle('select-download-dir', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    defaultPath: config.downloadPath
  });

  if (!result.canceled && result.filePaths.length > 0) {
    config.downloadPath = result.filePaths[0];
    saveConfig();
    return config.downloadPath;
  }
  return null;
});

// Handlers da Extensão e Telemetria
function resolveExtensionFolderForUser() {
  const devExtensionPath = path.join(__dirname, 'extension');
  if (!app.isPackaged) {
    return devExtensionPath;
  }

  const bundledExtensionPath = path.join(process.resourcesPath, 'extension');
  const sourcePath = fs.existsSync(bundledExtensionPath) ? bundledExtensionPath : devExtensionPath;
  const persistentTargetPath = path.join(app.getPath('userData'), 'Nexus-Downloader-Extension');

  if (fs.existsSync(sourcePath)) {
    fs.mkdirSync(persistentTargetPath, { recursive: true });
    fs.cpSync(sourcePath, persistentTargetPath, { recursive: true, force: true });
    return persistentTargetPath;
  }
  return sourcePath;
}

ipcMain.handle('open-extension-folder', async () => {
  try {
    const extensionPath = resolveExtensionFolderForUser();
    const openError = await shell.openPath(extensionPath);
    if (openError) {
      return { success: false, error: openError, path: extensionPath };
    }
    return { success: true, path: extensionPath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('sync-telemetry-now', async () => {
  try {
    const result = await syncWithGoogleDrive(driveService);
    return result;
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('open-telemetry-folder', async () => {
  try {
    const folder = getTelemetryLogsDir();
    if (!fs.existsSync(folder)) {
      fs.mkdirSync(folder, { recursive: true });
    }
    await shell.openPath(folder);
    return { success: true, path: folder };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-adaptive-learning-stats', async () => {
  try {
    return { success: true, stats: getAdaptiveSummaryStats() };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('clear-adaptive-learning-memory', async () => {
  try {
    const stats = clearAdaptiveMemory();
    return { success: true, stats };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Autenticação Google
ipcMain.handle('check-auth', () => {
  const hasCreds = fs.existsSync(CREDENTIALS_FILE);
  const hasToken = fs.existsSync(TOKEN_FILE);
  let email = null;

  if (hasToken && driveService) {
    // Opcional: buscar email do usuário
    // Por simplicidade, assumimos verdadeiro se tiver token válido
  }

  return {
    hasCreds,
    hasToken,
    connected: hasToken && driveService !== null
  };
});

ipcMain.handle('save-credentials', (event, credsJsonString) => {
  try {
    JSON.parse(credsJsonString); // Valida se é JSON válido
    fs.writeFileSync(CREDENTIALS_FILE, credsJsonString, 'utf-8');
    initGoogleClient();
    return { success: true };
  } catch (err) {
    return { success: false, error: 'JSON inválido' };
  }
});

ipcMain.handle('login', () => {
  return new Promise((resolve, reject) => {
    if (!oauth2Client) {
      return reject(new Error('Credenciais da API não encontradas. Configure o credentials.json primeiro.'));
    }

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/drive'],
      prompt: 'consent'
    });

    startLocalOAuthServer(resolve, reject);
    shell.openExternal(authUrl).catch(err => {
      console.error('Erro ao abrir link externo:', err);
      reject(new Error('Nao foi possivel abrir o navegador: ' + err.message));
    });
  });
});

ipcMain.handle('logout', () => {
  try {
    if (fs.existsSync(TOKEN_FILE)) {
      fs.unlinkSync(TOKEN_FILE);
    }
    driveService = null;
    oauth2Client = null;
    initGoogleClient(); // Tenta re-inicializar apenas cliente limpo
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function detectHosterNameFromUrl(url) {
  if (!url || typeof url !== 'string') return 'Desconhecido';
  const u = url.toLowerCase();
  if (u.includes('bunkr')) return 'Bunkr';
  if (u.includes('drime.cloud')) return 'Drime Cloud';
  if (u.includes('turbo.cr') || u.includes('turbocdn')) return 'Turbo.cr';
  if (u.includes('vik1ngfile') || u.includes('vik1ngf1le') || u.includes('vikingfile')) return 'Vik1ngFile';
  if (u.includes('pixeldrain')) return 'PixelDrain';
  if (u.includes('mega.nz') || u.includes('mega.co.nz')) return 'MEGA';
  if (u.includes('terabox') || u.includes('1024tera') || u.includes('gibibox') || u.includes('freeterabox')) return 'TeraBox';
  if (u.includes('mediafire')) return 'MediaFire';
  if (u.includes('gofile.io')) return 'GoFile';
  if (u.includes('send.cm') || u.includes('send.now') || u.includes('sendit.cloud')) return 'Send';
  if (u.includes('datanodes')) return 'DataNodes';
  if (u.includes('1fichier')) return '1Fichier';
  if (u.includes('rapidgator') || u.includes('rg.to')) return 'Rapidgator';
  if (u.includes('multiup.io') || u.includes('multiup.org')) return 'MultiUp';
  if (u.includes('megaup')) return 'MegaUp';
  if (u.includes('filekeeper')) return 'FileKeeper';
  if (u.includes('fileditch')) return 'FileDitch';
  if (u.includes('filester')) return 'Filester';
  if (u.includes('onedrive') || u.includes('sharepoint') || u.includes('1drv.ms') || u.includes('1drv.com')) return 'Microsoft OneDrive';
  if (u.includes('drive.google')) return 'Google Drive';
  if (u.includes('dl.playstation.net') || u.includes('playstation.net')) return 'PlayStation';
  if (u.startsWith('magnet:') || u.endsWith('.torrent')) return 'Torrent';
  
  try {
    const parsed = new URL(url.startsWith('http') ? url : 'https://' + url);
    const domainParts = parsed.hostname.replace(/^www\./i, '').split('.');
    if (domainParts.length >= 2) {
      const name = domainParts[domainParts.length - 2];
      if (name && name.length > 2) return name.charAt(0).toUpperCase() + name.slice(1);
    }
  } catch (e) {}
  return 'Download Direto';
}

async function scanTorboxWithFastTimeout(link, apiKey, timeoutMs = 12000) {
  if (!config.torboxEnabled || !apiKey || typeof apiKey !== 'string' || apiKey.trim().length === 0) return null;
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`Torbox scan timeout (${timeoutMs / 1000}s)`)), timeoutMs);
  });

  try {
    const res = await Promise.race([
      scanTorboxLink(link, apiKey),
      timeoutPromise
    ]);
    clearTimeout(timeoutId);
    return res;
  } catch (err) {
    clearTimeout(timeoutId);
    return null;
  }
}

function isPixelDrainUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const u = urlStr.toLowerCase();
  return u.includes('pixeldrain.com/u/') || u.includes('pixeldrain.com/l/') || u.includes('pixeldrain.com/api/file/');
}

async function scanPixelDrainLink(link) {
  const cleanLink = link.split('#')[0].trim();
  const pdFiles = await scanPixelDrain(cleanLink);
  if (pdFiles && pdFiles.length > 0) return pdFiles;
  throw new Error('Não foi possível obter informações do arquivo no PixelDrain.');
}

async function scanSingleUrl(link) {
  // -0.3. Pastas do Mega (lista nós individuais para escolha do usuário)
  if (isMegaFolderUrl(link)) {
    if (isTorboxEnabledForService('mega')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    console.log(`[Main] Detectada pasta do MEGA. Listando arquivos individuais nativamente...`);
    return await scanMegaFolderLink(link);
  }

  // -0.2. Links do Filester (API direta)
  if (isFilesterUrl(link)) {
    if (isTorboxEnabledForService('filester')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanFilesterLink(link);
  }

  // -0.18. Links do DataNodes
  if (isDataNodesUrl(link)) {
    if (isTorboxEnabledForService('datanodes')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanDataNodesLink(link);
  }

  // -0.17. Links do FileKeeper
  if (isFileKeeperUrl(link)) {
    if (isTorboxEnabledForService('filekeeper')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanFileKeeperLink(link);
  }

  // -0.16. Links do FileDitch (fileditchfiles.st)
  if (isFileditchUrl(link)) {
    return await scanFileditchLink(link);
  }

  // -0.15. Links do MegaUp (Scanner Oficial Dedicado)
  if (isMegaUpUrl(link)) {
    if (isTorboxEnabledForService('megaup')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanMegaUpLink(link);
  }

  // -0.1. Diretórios do 1Fichier
  if (link.includes('1fichier.com/dir/')) {
    console.log(`[Main] Detectado diretório 1Fichier. Extraindo arquivos individuais...`);
    return await scan1FichierDirectory(link);
  }

  // 0. Links do PixelDrain
  if (isPixelDrainUrl(link)) {
    if (isTorboxEnabledForService('pixeldrain')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanPixelDrainLink(link);
  }

  // 0.05. Links do TeraBox
  if (isTeraBoxUrl(link)) {
    if (isTorboxEnabledForService('terabox')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanTeraBoxLink(link);
  }

  // 0.1. Links do MediaFire
  if (isMediaFireUrl(link)) {
    if (isTorboxEnabledForService('mediafire')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanMediaFireLink(link);
  }

  // 0.15. Links do Send
  if (isSendUrl(link)) {
    if (isTorboxEnabledForService('send')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanSendLink(link);
  }

  // 0.16. Links do GoFile
  if (isGoFileUrl(link)) {
    if (isTorboxEnabledForService('gofile')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanGoFileLink(link);
  }

  // 0.2. Links do Microsoft OneDrive / SharePoint
  if (isOneDriveUrl(link)) {
    if (isTorboxEnabledForService('onedrive')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanOneDriveLink(link);
  }

  // 0.21. Links do Drime Cloud
  if (isDrimeUrl(link)) {
    if (isTorboxEnabledForService('drime')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanDrimeLink(link);
  }

  // 0.22. Links do Turbo.cr
  if (isTurboUrl(link)) {
    if (isTorboxEnabledForService('turbo')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanTurboLink(link);
  }

  // 0.23. Links do Vik1ngFile
  if (isVikingFileUrl(link)) {
    if (isTorboxEnabledForService('vik1ngfile')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanVikingFileLink(link);
  }

  // 0.3. Links do Bunkr
  if (isBunkrUrl(link)) {
    if (isTorboxEnabledForService('bunkr')) {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    }
    return await scanBunkrLink(link);
  }

  // 0.4. Links do Google Drive
  const driveInfo = extractDriveId(link);
  if (driveInfo) {
    if (driveInfo.isFolder) {
      if (driveService) {
        try {
          let folderName = 'Pasta_Google_Drive';
          try {
            const metadata = await driveService.files.get({ fileId: driveInfo.id, fields: 'name', supportsAllDrives: true }, { httpsAgent });
            folderName = metadata.data.name || folderName;
          } catch (e) {}
          const apiFiles = await scanGoogleDriveFolder(driveInfo.id, folderName, driveInfo.id);
          if (apiFiles && apiFiles.length > 0) return apiFiles;
        } catch (apiErr) {
          console.warn('[Google Drive Scanner] Falha na API OAuth, tentando modo público:', apiErr.message);
        }
      }
      return await scanPublicGoogleDriveFolder(driveInfo.id, driveInfo.resourceKey);
    } else {
      if (isTorboxEnabledForService('gdrive')) {
        const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
        if (tbFiles && tbFiles.length > 0) return tbFiles;
      }
      if (driveService) {
        try {
          const file = await getFileInfo(driveInfo.id);
          file.folderName = null;
          file.isAvulso = true;
          file.isSingleFile = true;
          file.service = 'Google Drive';
          return [file];
        } catch (apiErr) {
          console.warn('[Google Drive Scanner] Falha no arquivo via OAuth, tentando modo público:', apiErr.message);
        }
      }
      return await scanPublicGoogleDriveFile(driveInfo.id, driveInfo.resourceKey);
    }
  }

  // 0.5. Magnet Links / Arquivos .torrent
  const isPureMagnetOrTorrent = link.trim().toLowerCase().startsWith('magnet:?') || link.toLowerCase().endsWith('.torrent') || /^[a-fA-F0-9]{40}$/.test(link.trim());
  if (isPureMagnetOrTorrent) {
    if (!config.torboxEnabled) {
      throw new Error('A integração com o Torbox está DESLIGADA nas configurações. Ative a integração com o Torbox em Ajustes para escanear e baixar Torrents.');
    }
    if (config.torboxApiKey && config.torboxApiKey.trim().length > 0) {
      return await scanTorboxLink(link, config.torboxApiKey);
    } else {
      throw new Error('Para escanear e baixar Magnet Links / Torrents, por favor insira sua API Key do Torbox em Ajustes.');
    }
  }

  // 0.6. Links de espelhos MultiUp.io / MultiUp.org
  if (link.toLowerCase().includes('multiup.io/') || link.toLowerCase().includes('multiup.org/')) {
    return await scanMultiUpLink(link);
  }

  // 1. Links de Hoster / Torbox
  const domainMatch = link.match(/https?:\/\/(?:www\.)?([^\/]+)/i);
  const domainStr = domainMatch ? domainMatch[1].toLowerCase() : '';
  let hosterKey = 'generic';
  if (domainStr.includes('bunkr') || domainStr.includes('balbums')) hosterKey = 'bunkr';
  else if (domainStr.includes('mediafire')) hosterKey = 'mediafire';
  else if (domainStr.includes('terabox') || domainStr.includes('1024tera') || domainStr.includes('freeterabox')) hosterKey = 'terabox';
  else if (domainStr.includes('drime')) hosterKey = 'drime';
  else if (domainStr.includes('turbo')) hosterKey = 'turbo';
  else if (domainStr.includes('send.now') || domainStr.includes('send.cm')) hosterKey = 'send';
  else if (domainStr.includes('pixeldrain')) hosterKey = 'pixeldrain';
  else if (domainStr.includes('mega.') || domainStr.includes('mega.nz') || domainStr.includes('mega.co.nz') || domainStr.includes('mega.io')) hosterKey = 'mega';
  else if (domainStr.includes('rapidgator') || domainStr.includes('rg.to')) hosterKey = 'rapidgator';
  else if (domainStr.includes('1fichier')) hosterKey = '1fichier';
  else if (domainStr.includes('filester')) hosterKey = 'filester';
  else if (domainStr.includes('megaup')) hosterKey = 'megaup';
  else if (domainStr.includes('datanodes')) hosterKey = 'datanodes';
  else if (domainStr.includes('filekeeper')) hosterKey = 'filekeeper';
  else if (domainStr.includes('vik1ng') || domainStr.includes('viking')) hosterKey = 'vik1ngfile';

  if (hosterKey !== 'generic' && isTorboxEnabledForService(hosterKey)) {
    try {
      const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
      if (tbFiles && tbFiles.length > 0) return tbFiles;
    } catch (eTbScan) {
      if (hosterKey === 'rapidgator') {
        console.warn(`[Main] Torbox indisponivel para Rapidgator (${eTbScan.message}), extraindo metadados diretos da pagina Rapidgator...`);
        return await scanRapidgatorLink(link);
      }
      if (hosterKey === '1fichier') {
        console.warn(`[Main] Torbox indisponivel para 1Fichier (${eTbScan.message}), extraindo metadados diretos da pagina 1Fichier...`);
        return await scan1FichierLink(link);
      }
      if (hosterKey === 'datanodes') {
        console.warn(`[Main] Torbox indisponivel para DataNodes (${eTbScan.message}), extraindo metadados diretos da pagina DataNodes...`);
        return await scanDataNodesLink(link);
      }
      throw eTbScan;
    }
  }

  if (hosterKey === 'rapidgator') {
    return await scanRapidgatorLink(link);
  }
  if (hosterKey === '1fichier') {
    return await scan1FichierLink(link);
  }
  if (hosterKey === 'datanodes') {
    return await scanDataNodesLink(link);
  }

  // Se for generic e Torbox estiver ativado para generic:
  if (isTorboxEnabledForService('generic')) {
    console.log(`[Main] Tentando desproteger link genérico via Torbox: ${link}`);
    const tbFiles = await scanTorboxWithFastTimeout(link, config.torboxApiKey, 12000);
    if (tbFiles && tbFiles.length > 0) {
      return tbFiles.map(f => ({
        ...f,
        service: f.service && f.service !== 'torbox' && f.service !== 'generic' ? f.service : 'generic',
        folderName: f.folderName || 'Sites Genéricos'
      }));
    }
  }

  // 2. Fallback Universal: Motor Genérico
  const genFiles = await scanGenericLink(link, config.torboxApiKey);
  return genFiles.map(f => ({
    ...f,
    service: f.service || 'generic',
    folderName: f.folderName || 'Sites Genéricos'
  }));
}

// Escaneamento de links (suporta múltiplos links do Google Drive, Bunkr e Provedores)
ipcMain.handle('scan-link', async (event, inputLinks) => {
  if (!inputLinks || typeof inputLinks !== 'string') {
    throw new Error('Por favor, forneça pelo menos um link válido.');
  }

  const rawSegments = inputLinks.split(/(?=https?:\/\/|magnet:\?)/gi);
  const inputLines = [];
  rawSegments.forEach(seg => {
    seg.split(/\r?\n/).forEach(l => {
      const trimmed = l.trim();
      if (trimmed) inputLines.push(trimmed);
    });
  });
  const lines = [];

  for (let rawLine of inputLines) {
    rawLine = rawLine.trim();
    if (rawLine.toLowerCase().startsWith('magnet:?')) {
      lines.push(rawLine);
      continue;
    }

    const magnetMatch = rawLine.match(/(magnet:\?[^\r\n"<>]+)/i);
    if (magnetMatch) {
      lines.push(magnetMatch[1].trim());
      continue;
    }

    const httpMatch = rawLine.match(/(https?:\/\/[^\s"'<>]+)/i);
    if (httpMatch) {
      lines.push(httpMatch[1]);
      continue;
    }

    const cleanHash = rawLine.replace(/[^a-zA-Z0-9]/g, '');
    if (/^[a-fA-F0-9]{40}$/.test(cleanHash) || /^[a-zA-Z2-7]{32}$/.test(cleanHash)) {
      lines.push(`magnet:?xt=urn:btih:${cleanHash}`);
      continue;
    }
  }

  if (lines.length === 0) {
    throw new Error('Nenhum link válido (URL ou Magnet Link) encontrado no texto colado.');
  }

  let aggregatedFiles = [];
  const summaryResults = [];

  const canBatchConcurrently = lines.length > 1 && lines.every(l => !!parsePlayStationCdnInfo(l));
  if (canBatchConcurrently) {
    const batchResults = new Array(lines.length);
    const maxConcurrency = Math.min(6, lines.length);
    let cursor = 0;

    async function worker() {
      while (cursor < lines.length) {
        const idx = cursor++;
        const link = lines[idx];
        const hosterName = detectHosterNameFromUrl(link);
        try {
          const linkFiles = await scanSingleUrl(link);
          if (linkFiles && linkFiles.length > 0) {
            linkFiles.forEach(f => {
              if (!f.sourceUrl) f.sourceUrl = link;
              if (!f.url) f.url = link;
            });
            batchResults[idx] = {
              files: linkFiles,
              summary: {
                url: link,
                status: 'success',
                filesFound: linkFiles.length,
                hoster: hosterName
              }
            };
          } else {
            batchResults[idx] = {
              files: [],
              summary: {
                url: link,
                status: 'error',
                error: 'Nenhum arquivo disponível encontrado neste link.',
                hoster: hosterName
              }
            };
          }
        } catch (err) {
          batchResults[idx] = {
            files: [],
            summary: {
              url: link,
              status: 'error',
              error: err.message || 'Falha ao acessar o link.',
              hoster: hosterName
            }
          };
        }
      }
    }

    await Promise.all(Array.from({ length: maxConcurrency }, () => worker()));
    for (const r of batchResults) {
      if (!r) continue;
      if (r.files && r.files.length > 0) aggregatedFiles = aggregatedFiles.concat(r.files);
      if (r.summary) summaryResults.push(r.summary);
    }
  } else {
    for (const link of lines) {
      const hosterName = detectHosterNameFromUrl(link);
      try {
        const linkFiles = await scanSingleUrl(link);
        if (linkFiles && linkFiles.length > 0) {
          linkFiles.forEach(f => {
            if (!f.sourceUrl) f.sourceUrl = link;
            if (!f.url) f.url = link;
          });
          aggregatedFiles = aggregatedFiles.concat(linkFiles);
          summaryResults.push({
            url: link,
            status: 'success',
            filesFound: linkFiles.length,
            hoster: hosterName
          });
        } else {
          summaryResults.push({
            url: link,
            status: 'error',
            error: 'Nenhum arquivo disponível encontrado neste link.',
            hoster: hosterName
          });
        }
      } catch (err) {
        summaryResults.push({
          url: link,
          status: 'error',
          error: err.message || 'Falha ao acessar o link.',
          hoster: hosterName
        });
      }
    }
  }

  if (aggregatedFiles.length === 0) {
    const firstErr = summaryResults.find(r => r.status === 'error' && r.error);
    throw new Error((firstErr && firstErr.error) || 'Nenhum arquivo disponível encontrado nos links informados.');
  }

  // Regra Universal para Serviços com Atribuição de Arquivos Avulsos:
  // bunkr, pixeldrain, vik1ngfile, gdrive, generic
  const avulsoServices = ['bunkr', 'pixeldrain', 'vik1ngfile', 'gdrive', 'generic'];
  const avulsoNames = {
    bunkr: 'Arquivos Avulsos Bunkr',
    pixeldrain: 'Arquivos Avulsos PixelDrain',
    vik1ngfile: 'Arquivos Avulsos Vik1ngFile',
    gdrive: 'Arquivos Avulsos Google Drive',
    generic: 'Arquivos Avulsos'
  };

  const serviceAvulsosMap = new Map();
  aggregatedFiles.forEach(f => {
    const sKey = getItemServiceKey(f);
    const isAvulsoCandidate = f.isAvulso || f.isSingleFile || !f.folderName || (typeof f.folderName === 'string' && f.folderName.toLowerCase().includes('avulso'));
    if (avulsoServices.includes(sKey) && isAvulsoCandidate) {
      if (!serviceAvulsosMap.has(sKey)) serviceAvulsosMap.set(sKey, []);
      serviceAvulsosMap.get(sKey).push(f);
    }
  });

  serviceAvulsosMap.forEach((filesList, sKey) => {
    // Se o usuário inseriu múltiplos links (lines.length > 1) E há múltiplos arquivos avulsos desse serviço:
    if (lines.length > 1 && filesList.length > 1) {
      const batchId = `${sKey}_batch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const folderTitle = avulsoNames[sKey] || 'Arquivos Avulsos';
      filesList.forEach(f => {
        f.folderName = folderTitle;
        f.batchId = batchId;
        f.batchTimestamp = Date.now();
        f.relativePath = `${folderTitle}/${f.name}`;
      });
    } else {
      // Link individual único: card independente com o próprio nome limpo do arquivo
      filesList.forEach(f => {
        f.folderName = null;
        f.batchId = null;
        f.relativePath = f.name;
      });
    }
  });

  const successCount = summaryResults.filter(r => r.status === 'success').length;
  const errorCount = summaryResults.filter(r => r.status === 'error').length;

  return {
    files: aggregatedFiles,
    summary: {
      totalLinks: lines.length,
      successCount: successCount,
      errorCount: errorCount,
      results: summaryResults
    }
  };
});

// Ações da Fila
function addFilesToQueue(files) {
  if (!Array.isArray(files) || files.length === 0) return 0;

  files.forEach(file => {
    // Remove qualquer versão antiga existente do mesmo ID (ex: falhado, concluído, etc) para garantir um início limpo
    const existingIndex = downloadQueue.findIndex(item => item.id === file.id);
    if (existingIndex !== -1) {
      const oldItem = downloadQueue[existingIndex];
      if (oldItem.status === 'downloading') {
        const active = activeDownloads.get(file.id);
        if (active) {
          try { active.abortController.abort(); } catch (e) {}
        }
        activeDownloads.delete(file.id);
      }
      downloadQueue.splice(existingIndex, 1);
    }
    const itemSourceUrl = file.bunkrPageUrl || file.sourceUrl || file.originUrl || file.albumUrl || file.pageUrl || file.teraboxUrl || file.mediafireUrl || file.oneDriveUrl || file.url || file.directUrl || file.link || null;

    let pureFileName = String(file.name || 'Arquivo').trim();
    if (pureFileName.includes('/')) pureFileName = pureFileName.split('/').pop().trim();
    if (pureFileName.includes('\\')) pureFileName = pureFileName.split('\\').pop().trim();

    let folderName;
    let finalRelativePath;
    const isPreserveTree = !!(file.preserveRelativePath && file.relativePath && (file.relativePath.includes('/') || file.relativePath.includes('\\')));
    const splitBaseGroup = extractSplitBaseGroupName(pureFileName);

    if (isPreserveTree) {
      const normalizedSegs = file.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
      const dirSegs = normalizedSegs.slice(0, -1).map(s => sanitizePathSegment(s)).filter(Boolean);
      const safeFile = sanitizePathSegment(pureFileName);
      pureFileName = safeFile;
      folderName = dirSegs[0] || (file.folderName ? sanitizePathSegment(file.folderName) : 'Pasta_Google_Drive');
      finalRelativePath = dirSegs.length > 0 ? `${dirSegs.join('/')}/${pureFileName}` : pureFileName;
    } else if (splitBaseGroup) {
      // Arquivos divididos em partes (.001/.002, .part1.rar, .r00, _0.pkg) sempre compartilham a mesma pasta limpa
      const safeFile = sanitizePathSegment(pureFileName);
      const safeFolder = sanitizePathSegment(splitBaseGroup);
      pureFileName = safeFile;
      folderName = safeFolder;
      finalRelativePath = `${safeFolder}/${safeFile}`;
    } else {
      let rawFolderName = file.folderName || (file.relativePath && (file.relativePath.includes('/') || file.relativePath.includes('\\')) ? file.relativePath.split(/[/\\]/)[0] : file.name);
      
      // Extrai o nome real se o nome da pasta for genérico (Torrentio/Stremio)
      rawFolderName = extractRealReleaseName(rawFolderName, itemSourceUrl || file.magnetUrl, [file]);
      
      // Extrai o nome limpo da série/show para agrupar episódios em uma única pasta
      folderName = extractCleanShowName(rawFolderName);

      if (!file.batchId && (!folderName || folderName === 'Downloads' || folderName.toLowerCase().includes('avulso'))) {
        folderName = extractCleanShowName(file.name || 'Downloads');
      }

      let folderSegment = sanitizePathSegment(folderName);
      const extIdx = folderSegment.lastIndexOf('.');
      if (extIdx > 0 && extIdx > folderSegment.length - 6) {
        folderSegment = folderSegment.substring(0, extIdx);
      }

      let pureNameWithoutExt = pureFileName;
      const pExtIdx = pureNameWithoutExt.lastIndexOf('.');
      if (pExtIdx > 0 && pExtIdx > pureNameWithoutExt.length - 6) {
        pureNameWithoutExt = pureNameWithoutExt.substring(0, pExtIdx);
      }

      finalRelativePath = `${folderSegment}/${pureFileName}`;
      if (!file.batchId && (file.isSingleFile || file.isAvulso || !file.folderName || file.folderName === 'Downloads' || file.folderName.toLowerCase().includes('avulso'))) {
        if (folderSegment.toLowerCase() === pureNameWithoutExt.toLowerCase() || folderSegment.toLowerCase() === pureFileName.toLowerCase() || folderSegment.toLowerCase() === 'downloads') {
          finalRelativePath = pureFileName;
          folderName = null;
        }
      }
    }

    const isBunkr = (file.id && file.id.startsWith('bunkr_')) || isBunkrUrl(file.url || file.bunkrPageUrl || itemSourceUrl);
    const isSend = (file.id && file.id.startsWith('send_')) || isSendUrl(file.sendUrl || file.url);
    const cleanSendUrl = (file.sendUrl && isSendUrl(file.sendUrl)) ? file.sendUrl : (isSendUrl(file.url) ? file.url : null);
    const extractedFileId = file.fileId || (file.id && String(file.id).startsWith('bunkr_') ? file.id.replace('bunkr_', '') : (itemSourceUrl ? (itemSourceUrl.match(/\/(?:f|v|i|d)\/([a-zA-Z0-9_-]+)/i) || [])[1] : null));

    const pushedItem = {
      id: file.id || `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      fileId: extractedFileId,
      gdriveFileId: file.gdriveFileId || null,
      resourceKey: file.resourceKey || null,
      preserveRelativePath: isPreserveTree || !!file.preserveRelativePath,
      needsBrowserFallback: !!file.needsBrowserFallback,
      routingMode: file.routingMode || null,
      service: file.service || null,
      numericId: file.numericId || null,
      bunkrPageUrl: file.bunkrPageUrl || (isBunkr ? (file.url || itemSourceUrl) : null),
      isHttpDirect: file.isHttpDirect || (file.id && (file.id.startsWith('psn_') || file.id.startsWith('send_') || file.id.startsWith('drime_') || file.id.startsWith('turbo_') || file.id.startsWith('terabox_') || file.id.startsWith('mediafire_') || file.id.startsWith('bunkr_') || file.id.startsWith('onedrive_') || file.id.startsWith('torbox_') || file.id.startsWith('gofile_') || file.id.startsWith('gdrive_'))),
      sendUrl: cleanSendUrl,
      mediafireUrl: file.mediafireUrl || (isMediaFireUrl(file.url || itemSourceUrl) ? (file.url || itemSourceUrl) : null),
      teraboxUrl: file.teraboxUrl || (isTeraBoxUrl(file.url || itemSourceUrl) ? (file.url || itemSourceUrl) : null),
      teraboxDlink: file.teraboxDlink || file.directUrl || null,
      teraboxCookie: file.teraboxCookie || null,
      teraboxPath: file.teraboxPath || null,
      teraboxShareId: file.teraboxShareId || null,
      teraboxUk: file.teraboxUk || null,
      teraboxFsId: file.teraboxFsId || file.numericId || null,
      teraboxThumbs: file.teraboxThumbs || null,
      teraboxDlinkTime: file.teraboxDlinkTime || Date.now(),
      oneDriveUrl: file.oneDriveUrl || (isOneDriveUrl(itemSourceUrl) ? itemSourceUrl : null),
      oneDriveDirectUrl: file.oneDriveDirectUrl || (isOneDriveUrl(file.directUrl) && String(file.directUrl).toLowerCase().includes('download.aspx') ? file.directUrl : null),
      oneDriveCookie: file.oneDriveCookie || (isOneDriveUrl(itemSourceUrl) ? (file.cookieHeader || null) : null),
      torboxType: file.torboxType || null,
      torboxId: file.torboxId || 0,
      torboxFileId: (file.torboxFileId !== undefined && file.torboxFileId !== null) ? file.torboxFileId : 0,
      torboxDownloadUrl: file.torboxDownloadUrl || null,
      isTorbox: !!(file.isTorbox || file.torboxType || (file.torboxId && file.torboxId > 0) || (file.id && String(file.id).startsWith('torbox_'))),
      isZipDownload: !!file.isZipDownload,
      isFinished: !!file.isFinished,
      isCloudProcessing: !!file.isCloudProcessing,
      cloudProgress: file.cloudProgress !== undefined ? file.cloudProgress : undefined,
      cloudStatus: file.cloudStatus || null,
      cloudMessage: file.cloudMessage || null,
      originalUrl: file.originalUrl || itemSourceUrl || null,
      originPageUrl: file.originPageUrl || file.pageUrl || null,
      originPageTitle: file.originPageTitle || file.albumTitle || null,
      sourceUrl: itemSourceUrl,
      url: file.url || itemSourceUrl || null,
      directUrl: isBunkr ? '' : (file.directUrl || (isSend ? '' : file.url) || file.downloadUrl || file.torboxDownloadUrl || null),
      downloadUrl: isBunkr ? '' : (file.downloadUrl || file.directUrl || (isSend ? '' : file.url) || null),
      referer: file.referer || null,
      cookieHeader: file.cookieHeader || null,
      name: pureFileName,
      isPlaceholderName: file.isPlaceholderName !== undefined ? !!file.isPlaceholderName : isPlaceholderFilename(pureFileName),
      alternateMirrors: Array.isArray(file.alternateMirrors) ? file.alternateMirrors : null,
      multiUpUrl: file.multiUpUrl || null,
      size: file.size,
      relativePath: finalRelativePath,
      folderName: folderName,
      batchId: file.batchId || null,
      source: file.source || (file.isWeb ? 'extension' : 'portable'),
      origin: file.origin || file.source || (file.isWeb ? 'extension' : 'portable'),
      isWeb: !!(file.isWeb || file.source === 'extension' || file.source === 'web' || (file.id && String(file.id).startsWith('ext_'))),
      status: 'pending',
      progress: 0,
      downloadedBytes: 0,
      speed: 0,
      eta: 0,
      error: null,
      addedAt: file.addedAt || Date.now()
    };
    downloadQueue.push(pushedItem);
    // Dispara pre-submissao imediata no Torbox em segundo plano (resolve nome, tamanho, pasta e inicia cache mesmo para itens aguardando slot local)
    scheduleTorboxPreSubmit(pushedItem);
    // Enriquece metadados reais (nome, tamanho e pasta) via HTTP GET leve em segundo plano para Rapidgator, 1Fichier e DataNodes
    const pUrl = pushedItem.originalUrl || pushedItem.url || '';
    if ((!pushedItem.size || pushedItem.isPlaceholderName) && pUrl) {
      if (String(pushedItem.id).startsWith('rapidgator_') || /rapidgator\.|rg\.to/i.test(pUrl)) {
        scanRapidgatorLink(pUrl).then(rgList => {
          if (rgList && rgList[0] && applyTorboxMetadataToQueueItem(pushedItem, rgList[0].name, rgList[0].size)) updateQueueUI();
        }).catch(() => {});
      } else if (String(pushedItem.id).startsWith('1fichier_') || String(pushedItem.id).startsWith('onefichier_') || /1fichier\.com/i.test(pUrl)) {
        scan1FichierLink(pUrl).then(f1List => {
          if (f1List && f1List[0] && applyTorboxMetadataToQueueItem(pushedItem, f1List[0].name, f1List[0].size)) updateQueueUI();
        }).catch(() => {});
      } else if (String(pushedItem.id).startsWith('datanodes_') || /datanodes\.to/i.test(pUrl)) {
        scanDataNodesLink(pUrl).then(dnList => {
          if (dnList && dnList[0] && applyTorboxMetadataToQueueItem(pushedItem, dnList[0].name, dnList[0].size)) updateQueueUI();
        }).catch(() => {});
      }
    }
  });

  updateQueueUI();
  processQueue();
  return downloadQueue.length;
}

ipcMain.handle('add-to-queue', (event, files) => {
  return addFilesToQueue(files);
});

ipcMain.handle('test-torbox-api-key', async (event, apiKey) => {
  try {
    const result = await testTorboxApiKey(apiKey);
    return result;
  } catch (err) {
    return { success: false, message: err.message };
  }
});

ipcMain.handle('get-torbox-user-downloads', async () => {
  try {
    if (!config.torboxApiKey) {
      throw new Error('API Key do Torbox não configurada. Por favor acesse os Ajustes para informar sua chave.');
    }
    const files = await fetchTorboxUserDownloads(config.torboxApiKey);
    return { success: true, files };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('torbox-control-item', async (event, { id, type, action }) => {
  try {
    if (!config.torboxApiKey) {
      throw new Error('API Key do Torbox não configurada em Ajustes.');
    }
    const result = await controlTorboxItem(id, type, action, config.torboxApiKey);
    return { success: true, result };
  } catch (err) {
    return { success: false, error: err.message };
  }
});



ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('get-bridge-status', () => {
  if (config && config.extensionMonitoringMode === 'disabled') {
    return { isRunning: true, isConnected: false, lastActivityTime: 0 };
  }
  return getBridgeActivity();
});

ipcMain.handle('open-external-url', async (event, url) => {
  if (url && typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'))) {
    await shell.openExternal(url);
  }
});

ipcMain.handle('pause-download', (event, fileId) => {
  const item = downloadQueue.find(i => i.id === fileId);
  if (item && item.status === 'downloading') {
    item.status = 'paused';
    const active = activeDownloads.get(fileId);
    if (active) {
      active.abortController.abort();
    }
    activeDownloads.delete(fileId);
    updateQueueUI();
    processQueue();
  }
});

ipcMain.handle('resume-download', (event, fileId) => {
  const item = downloadQueue.find(i => i.id === fileId);
  if (item && item.status !== 'completed') {
    item.status = 'pending';
    item.error = null;
    item.progress = (item.size > 0 && item.downloadedBytes) ? Math.min(100, Math.floor((item.downloadedBytes / item.size) * 100)) : (item.progress || 0);
    updateQueueUI();
    processQueue();
  }
});

/**
 * Limpa arquivos parciais/incompletos (.part) e pastas de álbuns não concluídos do disco
 */
async function cleanupIncompleteItemDiskData(item) {
  if (!item || item.status === 'completed') return;

  try {
    const relPath = item.relativePath || item.name;
    const cleanRelPath = sanitizeLocalPath(relPath);
    const localFilePath = path.join(config.downloadPath, cleanRelPath);
    const parentDir = path.dirname(localFilePath);

    // 1. Apaga arquivo local incompleto se existir (com retry para liberar handles no Windows)
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!fs.existsSync(localFilePath)) break;
      try {
        fs.unlinkSync(localFilePath);
        console.log(`[Disk Cleanup] Arquivo incompleto removido do disco: ${localFilePath}`);
        break;
      } catch (e) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    // 2. Apaga arquivos temporários de partes (.part, .tmp)
    if (fs.existsSync(parentDir)) {
      const baseName = path.basename(localFilePath);
      const dirFiles = fs.readdirSync(parentDir);
      for (const f of dirFiles) {
        if (f.startsWith(baseName) && (f.includes('.part') || f.includes('.tmp'))) {
          const pFile = path.join(parentDir, f);
          for (let a = 0; a < 5; a++) {
            if (!fs.existsSync(pFile)) break;
            try { fs.unlinkSync(pFile); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); }
          }
        }
      }
    }

    // 3. Se o item pertencia a uma subpasta/pasta de álbum (ex: "gio/video.mp4" ou "Drime_Downloads")
    if (parentDir && parentDir !== config.downloadPath && parentDir.startsWith(config.downloadPath)) {
      if (fs.existsSync(parentDir)) {
        const remainingInDir = fs.readdirSync(parentDir);
        // Verifica se resta algum arquivo com status 'completed' na fila associado a esta pasta
        const hasCompletedInQueue = downloadQueue.some(qItem => {
          if (qItem.status !== 'completed') return false;
          const qPath = path.join(config.downloadPath, sanitizeLocalPath(qItem.relativePath || qItem.name));
          return qPath.startsWith(parentDir);
        });

        if (!hasCompletedInQueue || remainingInDir.length === 0) {
          for (let a = 0; a < 5; a++) {
            if (!fs.existsSync(parentDir)) break;
            try {
              fs.rmSync(parentDir, { recursive: true, force: true });
              console.log(`[Disk Cleanup] Pasta de álbum/subpasta incompleta removida do disco: ${parentDir}`);
              break;
            } catch (e) {
              await new Promise(r => setTimeout(r, 100));
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Disk Cleanup Warning] Erro ao limpar pasta/arquivo incompleto:', err.message);
  }
}

ipcMain.handle('cancel-download', async (event, fileId) => {
  const itemIndex = downloadQueue.findIndex(i => i.id === fileId);
  if (itemIndex !== -1) {
    const item = downloadQueue[itemIndex];
    if (item.status === 'downloading') {
      const active = activeDownloads.get(fileId);
      if (active) {
        active.abortController.abort();
      }
      activeDownloads.delete(fileId);
    }
    
    // Limpa arquivos incompletos e pastas de álbuns incompletos do disco
    await cleanupIncompleteItemDiskData(item);

    downloadQueue.splice(itemIndex, 1);
    updateQueueUI();
    processQueue();
  }
});

ipcMain.handle('cancel-downloads', async (event, fileIds) => {
  if (!Array.isArray(fileIds) || fileIds.length === 0) return;
  const idSet = new Set(fileIds);

  const itemsToCancel = downloadQueue.filter(item => idSet.has(item.id));
  downloadQueue = downloadQueue.filter(item => !idSet.has(item.id));

  for (const item of itemsToCancel) {
    if (item.status === 'downloading') {
      const active = activeDownloads.get(item.id);
      if (active) {
        active.abortController.abort();
      }
      activeDownloads.delete(item.id);
    }
    await cleanupIncompleteItemDiskData(item);
  }

  updateQueueUI();
  processQueue();
});

function saveCompletedDownloadToHistory(item) {
  if (!item || !item.name) return;
  config.downloadHistory = config.downloadHistory || [];

  const existsIndex = config.downloadHistory.findIndex(h => h.id === item.id || (h.name === item.name && h.size === item.size));
  if (existsIndex !== -1) {
    config.downloadHistory.splice(existsIndex, 1);
  }

  const rawSourceUrl = item.sourceUrl || item.originUrl || item.albumUrl || item.pageUrl || item.teraboxUrl || item.mediafireUrl || item.oneDriveUrl || item.url || item.directUrl || item.link || '';
  const rawDirectUrl = item.url || item.downloadUrl || item.directUrl || rawSourceUrl;

  const isExt = item.isWeb || item.source === 'extension' || item.source === 'web' || item.origin === 'extension' || (item.id && String(item.id).startsWith('ext_'));

  const historyEntry = {
    id: item.id || ('hist_' + Date.now()),
    name: item.name,
    size: item.size || 0,
    sizeFormatted: item.sizeFormatted || formatBytes(item.size || 0),
    folderName: item.folderName || 'Downloads',
    service: item.service || null,
    isTorbox: !!(item.isTorbox || item.torboxType || (item.torboxId && item.torboxId > 0) || (item.id && String(item.id).startsWith('torbox_'))),
    torboxType: item.torboxType || null,
    url: rawDirectUrl,
    sourceUrl: rawSourceUrl,
    source: isExt ? 'extension' : (item.source || 'portable'),
    origin: isExt ? 'extension' : (item.origin || 'portable'),
    isWeb: !!isExt,
    timestamp: Date.now()
  };

  config.downloadHistory.unshift(historyEntry);
  if (config.downloadHistory.length > 500) {
    config.downloadHistory = config.downloadHistory.slice(0, 500);
  }
  saveConfig();
}

ipcMain.handle('get-download-history', () => {
  if (Array.isArray(config.downloadHistory)) {
    config.downloadHistory.forEach(item => {
      if (item && (item.source === 'web' || item.origin === 'web' || item.isWeb || (item.id && String(item.id).startsWith('ext_')))) {
        item.source = 'extension';
        item.origin = 'extension';
        item.isWeb = true;
      }
    });
  }
  return config.downloadHistory || [];
});

ipcMain.handle('clear-download-history', () => {
  config.downloadHistory = [];
  saveConfig();
  return true;
});

ipcMain.handle('clear-completed', () => {
  downloadQueue = downloadQueue.filter(item => item.status !== 'completed' && item.status !== 'failed');
  updateQueueUI();
});

ipcMain.handle('clear-queue', async () => {
  // Aborta downloads ativos
  for (const [fileId, active] of activeDownloads.entries()) {
    active.abortController.abort();
  }
  activeDownloads.clear();

  const currentItems = [...downloadQueue];
  downloadQueue = [];

  // Limpa todos os arquivos e pastas de álbuns incompletos do disco
  for (const item of currentItems) {
    await cleanupIncompleteItemDiskData(item);
  }

  stopPowerSaveBlocker(); // Desliga o blocker ao limpar a fila
  updateQueueUI();
});

ipcMain.handle('pause-all-downloads', () => {
  downloadQueue.forEach(item => {
    if (item.status === 'downloading' || item.status === 'pending') {
      item.status = 'paused';
    }
  });
  for (const [fileId, active] of activeDownloads.entries()) {
    active.abortController.abort();
  }
  activeDownloads.clear();
  stopPowerSaveBlocker();
  updateQueueUI();
});

ipcMain.handle('resume-all-downloads', () => {
  downloadQueue.forEach(item => {
    if (item.status !== 'completed') {
      item.status = 'pending';
      item.error = null;
    }
  });
  updateQueueUI();
  processQueue();
});

ipcMain.handle('restart-queue', () => {
  downloadQueue.forEach(item => {
    if (item.status !== 'completed') {
      item.status = 'pending';
      item.progress = 0;
      item.downloadedBytes = 0;
      item.error = null;
    }
  });

  updateQueueUI();
  processQueue();
});

ipcMain.handle('open-downloads-folder', (event, itemPath) => {
  if (itemPath && typeof itemPath === 'string') {
    const fullPath = path.isAbsolute(itemPath) ? itemPath : path.join(config.downloadPath, itemPath);
    if (fs.existsSync(fullPath)) {
      shell.showItemInFolder(fullPath);
      return;
    }
  }
  shell.openPath(config.downloadPath);
});

// ==========================================
// ARQUITETURA DO SISTEMA DE ATUALIZAÇÃO (GITHUB RELEASES API + AUTO-UPDATER)
// ==========================================
let cachedLatestRelease = null;
let downloadedInstallerPath = null;

function parseSemVer(v) {
  if (!v) return [0, 0, 0];
  const cleaned = String(v).trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map(n => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

function isNewerVersion(remoteVer, currentVer) {
  const [rMajor, rMinor, rPatch] = parseSemVer(remoteVer);
  const [cMajor, cMinor, cPatch] = parseSemVer(currentVer);

  if (rMajor > cMajor) return true;
  if (rMajor < cMajor) return false;
  if (rMinor > cMinor) return true;
  if (rMinor < cMinor) return false;
  return rPatch > cPatch;
}

async function fetchLatestGitHubRelease() {
  return new Promise((resolve) => {
    const options = {
      hostname: 'api.github.com',
      path: '/repos/alazter/nexus-downloader/releases',
      method: 'GET',
      headers: {
        'User-Agent': 'Nexus-Downloader-App',
        'Accept': 'application/vnd.github.v3+json'
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          if (res.statusCode === 200) {
            const releases = JSON.parse(body);
            if (Array.isArray(releases) && releases.length > 0) {
              const latest = releases.find(r => !r.draft) || releases[0];
              resolve(latest);
              return;
            }
          }
          resolve(null);
        } catch (e) {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

// IPC Handlers para Auto-Updater
ipcMain.handle('check-for-updates', async () => {
  const currentVersion = app.getVersion();

  try {
    const release = await fetchLatestGitHubRelease();
    if (release) {
      cachedLatestRelease = release;
      const remoteVersion = release.tag_name || release.name || currentVersion;
      const updateAvailable = isNewerVersion(remoteVersion, currentVersion);

      if (updateAvailable && Notification.isSupported()) {
        try {
          new Notification({
            title: 'Nexus Downloader',
            body: `Nova versão ${remoteVersion} disponível para download!`,
            icon: path.join(__dirname, 'renderer', 'icon.png')
          }).show();
        } catch (e) {}
      }

      const payload = {
        success: true,
        updateAvailable,
        currentVersion,
        version: remoteVersion,
        title: release.name || `Nexus ${remoteVersion}`,
        body: release.body || 'Melhorias de desempenho e correções gerais de estabilidade.',
        publishedAt: release.published_at,
        assets: release.assets || []
      };

      if (mainWindow) {
        mainWindow.webContents.send('updater-status', {
          status: updateAvailable ? 'available' : 'not-available',
          ...payload
        });
      }

      return payload;
    }
  } catch (err) {
    console.error('[AutoUpdater] Erro ao consultar GitHub Releases API:', err.message);
  }

  // Fallback para electron-updater
  try {
    const result = await autoUpdater.checkForUpdates();
    return { success: true, updateInfo: result ? result.updateInfo : null };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('download-update', async () => {
  try {
    if (cachedLatestRelease && cachedLatestRelease.assets && cachedLatestRelease.assets.length > 0) {
      const assets = cachedLatestRelease.assets;
      const isPortable = !!process.env.PORTABLE_EXECUTABLE_DIR || app.getPath('exe').toLowerCase().includes('portable');

      let targetAsset = null;
      if (isPortable) {
        targetAsset = assets.find(a => a.name.toLowerCase().includes('portable') && a.name.endsWith('.exe'));
      }
      if (!targetAsset) {
        targetAsset = assets.find(a => a.name.toLowerCase().includes('setup') && a.name.endsWith('.exe'));
      }
      if (!targetAsset) {
        targetAsset = assets.find(a => a.name.endsWith('.exe'));
      }

      if (targetAsset && targetAsset.browser_download_url) {
        const downloadUrl = targetAsset.browser_download_url;
        const destDir = path.join(app.getPath('temp'), 'NexusDownloaderUpdates');
        if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

        const destPath = path.join(destDir, targetAsset.name);
        downloadedInstallerPath = destPath;

        // Stream download via https
        await new Promise((resolve, reject) => {
          const fileStream = fs.createWriteStream(destPath);
          let downloadedBytes = 0;
          const totalBytes = targetAsset.size || 0;
          const startTime = Date.now();

          const downloadReq = (urlStr) => {
            https.get(urlStr, { headers: { 'User-Agent': 'Nexus-Downloader-App' } }, (res) => {
              if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                downloadReq(res.headers.location);
                return;
              }

              if (res.statusCode !== 200) {
                reject(new Error(`HTTP Error ${res.statusCode}`));
                return;
              }

              res.on('data', (chunk) => {
                downloadedBytes += chunk.length;
                fileStream.write(chunk);

                const elapsedSec = (Date.now() - startTime) / 1000 || 0.1;
                const bytesPerSec = downloadedBytes / elapsedSec;
                const mbps = ((bytesPerSec * 8) / (1024 * 1024)).toFixed(2);
                const percent = totalBytes > 0 ? ((downloadedBytes / totalBytes) * 100).toFixed(1) : 0;

                if (mainWindow) {
                  mainWindow.webContents.send('updater-status', {
                    status: 'downloading',
                    percent,
                    transferred: downloadedBytes,
                    total: totalBytes,
                    bytesPerSecond: bytesPerSec,
                    mbps
                  });
                }
              });

              res.on('end', () => {
                fileStream.end();
                resolve();
              });

              res.on('error', (err) => {
                fileStream.destroy();
                reject(err);
              });
            }).on('error', reject);
          };

          downloadReq(downloadUrl);
        });

        if (mainWindow) {
          mainWindow.webContents.send('updater-status', {
            status: 'downloaded',
            version: cachedLatestRelease.tag_name,
            exePath: downloadedInstallerPath,
            msg: 'Atualização baixada e pronta para instalar!'
          });
        }

        return { success: true, exePath: downloadedInstallerPath };
      }
    }

    await autoUpdater.downloadUpdate();
    return { success: true };
  } catch (err) {
    console.error('[AutoUpdater] Erro no download da atualização:', err.message);
    try {
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (e) {
      return { success: false, error: err.message };
    }
  }
});

function executeUpgradeAndReplaceExecutable(newInstallerPath) {
  const currentExePath = process.execPath;
  const desktopDir = app.getPath('desktop');
  const tempDir = app.getPath('temp');
  const batScriptPath = path.join(tempDir, 'nexus_update_replace.bat');
  const psScriptPath = path.join(tempDir, 'nexus_update_shortcut.ps1');

  console.log(`[AutoUpdater] Iniciando substituição do executável antigo pelo novo:`);
  console.log(`[AutoUpdater] Executável Atual: ${currentExePath}`);
  console.log(`[AutoUpdater] Novo Executável: ${newInstallerPath}`);
  console.log(`[AutoUpdater] Área de Trabalho: ${desktopDir}`);

  const isSetup = path.basename(newInstallerPath).toLowerCase().includes('setup');

  if (isSetup) {
    try {
      app.releaseSingleInstanceLock();
      const child = child_process.spawn(newInstallerPath, ['/S'], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
      setTimeout(() => { app.quit(); }, 800);
      return;
    } catch (e) {
      console.error('[AutoUpdater] Erro ao executar o Setup NSIS:', e);
      shell.openPath(newInstallerPath);
      setTimeout(() => { app.quit(); }, 800);
      return;
    }
  }

  // Para executáveis portáteis: substituição direta do arquivo antigo + atalhos no Desktop e Menu Iniciar
  const psScriptContent = `$currentExe = "${currentExePath.replace(/\\/g, '\\\\')}"
$wsh = New-Object -ComObject WScript.Shell

$desktopPath = [System.Environment]::GetFolderPath('Desktop')
$commonDesktop = [System.Environment]::GetFolderPath('CommonDesktopDirectory')
$startMenuPath = [System.Environment]::GetFolderPath('StartMenu')
$programsPath = [System.Environment]::GetFolderPath('Programs')
$commonProgramsPath = [System.Environment]::GetFolderPath('CommonPrograms')

$targetDirs = @($desktopPath, $commonDesktop, $startMenuPath, $programsPath, $commonProgramsPath)

foreach ($dir in $targetDirs) {
  if ($dir -and (Test-Path $dir)) {
    try {
      $shortcut = $wsh.CreateShortcut("$dir\\Nexus Downloader.lnk")
      $shortcut.TargetPath = $currentExe
      $shortcut.WorkingDirectory = [System.IO.Path]::GetDirectoryName($currentExe)
      $shortcut.IconLocation = "$currentExe,0"
      $shortcut.Description = "Nexus Downloader"
      $shortcut.Save()
    } catch {}

    Get-ChildItem -Path $dir -Filter "*Nexus*.lnk" -ErrorAction SilentlyContinue | ForEach-Object {
      try {
        $sc = $wsh.CreateShortcut($_.FullName)
        $sc.TargetPath = $currentExe
        $sc.WorkingDirectory = [System.IO.Path]::GetDirectoryName($currentExe)
        $sc.IconLocation = "$currentExe,0"
        $sc.Save()
      } catch {}
    }
  }
}
`;

  try {
    fs.writeFileSync(psScriptPath, psScriptContent, 'utf8');
  } catch (err) {
    console.error('[AutoUpdater] Erro ao criar script PS de atalhos:', err);
  }

  const batScriptContent = `@echo off
chcp 65001 >nul
timeout /t 2 /nobreak >nul
taskkill /F /PID ${process.pid} >nul 2>&1
timeout /t 2 /nobreak >nul

set RETRIES=0
:retry_copy
set /a RETRIES+=1
copy /Y "${newInstallerPath}" "${currentExePath}" >nul 2>&1
if errorlevel 1 (
  if %RETRIES% LSS 15 (
    timeout /t 1 /nobreak >nul
    goto retry_copy
  )
)

:: Executa o script PowerShell para garantir que o atalho da área de trabalho esteja 100% atualizado
powershell -NoProfile -ExecutionPolicy Bypass -File "${psScriptPath}" >nul 2>&1

:: Limpa arquivos temporários do updater
del /F /Q "${newInstallerPath}" >nul 2>&1
del /F /Q "${psScriptPath}" >nul 2>&1

:: Relança a aplicação a partir do executável atualizado
start "" "${currentExePath}"
del /F /Q "%~f0" >nul 2>&1
exit
`;

  try {
    fs.writeFileSync(batScriptPath, batScriptContent, 'utf8');
    app.releaseSingleInstanceLock();

    const subProcess = child_process.spawn('cmd.exe', ['/c', batScriptPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    subProcess.unref();

    setTimeout(() => {
      app.quit();
    }, 500);
  } catch (err) {
    console.error('[AutoUpdater] Erro ao disparar script de substituição:', err);
    shell.openPath(newInstallerPath);
    setTimeout(() => { app.quit(); }, 500);
  }
}

ipcMain.handle('restart-and-install', () => {
  if (downloadedInstallerPath && fs.existsSync(downloadedInstallerPath)) {
    try {
      executeUpgradeAndReplaceExecutable(downloadedInstallerPath);
      return;
    } catch (e) {
      console.error('[AutoUpdater] Erro ao abrir executável atualizado:', e);
    }
  }
  autoUpdater.quitAndInstall();
});
