// Nexus Downloader Extension - Background Service Worker (Manifest V3)
const BRIDGE_URL = 'http://127.0.0.1:41523';

let activeBrowserDownloads = [];
let lastReportedSpeed = '0.0 MB/s';
let lastBytesTotal = 0;
let lastSpeedCheckTime = Date.now();
let pendingMegaUpDownloads = [];
let megaUpTabs = new Map();
const extensionInitiatedDownloadIds = new Set();
const recentAutoCapturedUrls = new Map();

const DEFAULT_SERVICE_ROUTING_MODES = {
  datanodes: 'torbox_nexus',
  '1fichier': 'torbox_nexus',
  filekeeper: 'torbox_nexus',
  rapidgator: 'torbox_nexus',
  mega: 'torbox_nexus',
  megaup: 'torbox_nexus',
  torrent: 'torbox_nexus',
  mediafire: 'nexus_only',
  gdrive: 'nexus_only',
  gofile: 'nexus_only',
  bunkr: 'nexus_only',
  pixeldrain: 'nexus_only',
  terabox: 'nexus_only',
  onedrive: 'nexus_only',
  send: 'torbox_nexus',
  vik1ngfile: 'nexus_only',
  filester: 'nexus_only',
  fileditch: 'nexus_only',
  turbo: 'nexus_only',
  drime: 'nexus_only',
  multiup: 'torbox_nexus',
  learned_hoster: 'torbox_nexus',
  playstation: 'nexus_only'
};

let cachedLearnedHosters = [];
let cachedLearnedOriginSites = [];
let lastSyncedLearningVersion = 0;
let lastSyncedTorboxServicesVersion = 0;
let isApplyingDesktopTorboxSync = false;

const DESKTOP_TORBOX_SERVICE_KEYS = [
  'gdrive', 'bunkr', 'mediafire', 'terabox', 'vik1ngfile', 'gofile',
  'onedrive', 'torbox', 'drime', 'turbo', 'send', 'pixeldrain',
  'mega', '1fichier', 'rapidgator', 'filester', 'megaup', 'generic',
  'datanodes', 'filekeeper', 'fileditch'
];

function syncTorboxServicesFromDesktop(torboxForServices, version) {
  if (!torboxForServices || typeof torboxForServices !== 'object') return;
  lastSyncedTorboxServicesVersion = version || Date.now();
  chrome.storage.local.get(['serviceRoutingModes'], (res) => {
    const currentModes = {
      ...DEFAULT_SERVICE_ROUTING_MODES,
      ...(res && res.serviceRoutingModes && typeof res.serviceRoutingModes === 'object' ? res.serviceRoutingModes : {})
    };
    let changed = false;
    DESKTOP_TORBOX_SERVICE_KEYS.forEach((k) => {
      if (typeof torboxForServices[k] !== 'boolean') return;
      const extKey = k === 'torbox' ? 'torrent' : k;
      if (currentModes[extKey] === 'disabled') return;
      const nextStage = torboxForServices[k] ? 'torbox_nexus' : 'nexus_only';
      if (currentModes[extKey] !== nextStage) {
        currentModes[extKey] = nextStage;
        changed = true;
      }
    });
    if (changed) {
      isApplyingDesktopTorboxSync = true;
      chrome.storage.local.set({ serviceRoutingModes: currentModes }, () => {
        setTimeout(() => { isApplyingDesktopTorboxSync = false; }, 200);
      });
    }
  });
}

async function pushServiceRoutingModesToDesktop(routingModes) {
  if (!routingModes || typeof routingModes !== 'object') return { success: false };
  const torboxForServices = {};
  DESKTOP_TORBOX_SERVICE_KEYS.forEach((k) => {
    const extKey = k === 'torbox' ? 'torrent' : k;
    const st = routingModes[extKey];
    if (st === 'torbox_nexus') torboxForServices[k] = true;
    else if (st === 'nexus_only') torboxForServices[k] = false;
  });
  if (Object.keys(torboxForServices).length === 0) return { success: false };
  try {
    const res = await fetch(`${BRIDGE_URL}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ torboxForServices })
    });
    return { success: !!res.ok };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

const LEARNED_NON_FILE_WORDS = /^\/(?:login|signin|signup|register|logout|account|profile|settings|faq|help|support|contact|about|terms|tos|privacy|dmca|abuse|copyright|pricing|plans|premium|upgrade|affiliates?|earn|resellers?|news|blog|forum|forums|category|categories|tag|tags|search|page|wp-admin|wp-login|wp-content|wp-includes|assets|static|css|js|img|images|fonts|cdn-cgi|api)(?:\/|$|\?)/i;

function extractRootDomainBg(urlOrHost) {
  if (!urlOrHost || typeof urlOrHost !== 'string') return '';
  let host = urlOrHost.trim().toLowerCase();
  if (host.includes('://')) {
    try { host = new URL(host).hostname.toLowerCase(); } catch (e) { return ''; }
  }
  host = host.replace(/^www\./i, '').replace(/:\d+$/, '');
  if (!host || !host.includes('.')) return '';
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const twoPart = new Set(['co.uk', 'org.uk', 'com.br', 'net.br', 'org.br', 'co.jp', 'com.au', 'com.nz', 'com.mx']);
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (twoPart.has(lastTwo) && parts.length >= 3) return `${parts[parts.length - 3]}.${lastTwo}`;
  return lastTwo;
}

function classifyUrlPatternBg(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const p = u.pathname || '/';
    const s = u.search || '';
    if (LEARNED_NON_FILE_WORDS.test(p)) return null;
    if (/\.(?:zip|rar|7z|nsp|xci|nsz|pkg|iso|tar|gz|bz2|xz|apk|dmg|exe|msi|mp4|mkv|avi|\d{3})(?:[?#]|$)/i.test(p)) return 'direct_archive';
    const pref = p.match(/^\/(f|d|v|u|s|dl|file|files|download|view|mirror|folder)\/([a-zA-Z0-9_-]{4,})(?:\/|$)/i);
    if (pref) return `prefix:${pref[1].toLowerCase()}`;
    if (/^\/(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{10,16}(?:\/|\.html?)?$/i.test(p)) return 'xfs_code';
    if (/^\/(?=[a-zA-Z0-9_-]*\d)(?=[a-zA-Z0-9_-]*[a-zA-Z])[a-zA-Z0-9_-]{6,24}(?:\/[^/?#]+\.[a-z0-9]{2,5})?$/i.test(p)) return 'root_code';
    if ((p === '/' || p === '') && /^\?[a-zA-Z0-9_-]{6,40}(?:&|$)/.test(s)) return 'query_code';
    return null;
  } catch (e) {
    return null;
  }
}

function matchLearnedHosterBg(urlStr) {
  if (!urlStr || !cachedLearnedHosters.length) return null;
  const domain = extractRootDomainBg(urlStr);
  if (!domain) return null;
  const found = cachedLearnedHosters.find(h => h && h.domain === domain);
  if (!found) return null;
  const pat = classifyUrlPatternBg(urlStr);
  if (!pat) return null;
  if (Array.isArray(found.patterns) && found.patterns.length > 0) {
    if (!found.patterns.includes(pat) && pat !== 'direct_archive') return null;
  }
  return found;
}

async function syncLearnedProfileFromBridge(targetVersion = 0) {
  try {
    const res = await fetch(`${BRIDGE_URL}/api/learning/profile`);
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.success) {
      cachedLearnedHosters = Array.isArray(data.learnedHosters) ? data.learnedHosters : [];
      cachedLearnedOriginSites = Array.isArray(data.learnedOriginSites) ? data.learnedOriginSites : [];
      lastSyncedLearningVersion = data.version || targetVersion || 1;
      chrome.storage.local.set({
        nexusAdaptiveProfile: {
          enabled: data.enabled !== false,
          version: lastSyncedLearningVersion,
          learnedHosters: cachedLearnedHosters,
          learnedOriginSites: cachedLearnedOriginSites,
          updatedAt: Date.now()
        }
      });
    }
  } catch (e) {}
}

chrome.storage.local.get(['nexusAdaptiveProfile'], (res) => {
  if (res && res.nexusAdaptiveProfile) {
    cachedLearnedHosters = Array.isArray(res.nexusAdaptiveProfile.learnedHosters) ? res.nexusAdaptiveProfile.learnedHosters : [];
    cachedLearnedOriginSites = Array.isArray(res.nexusAdaptiveProfile.learnedOriginSites) ? res.nexusAdaptiveProfile.learnedOriginSites : [];
    lastSyncedLearningVersion = res.nexusAdaptiveProfile.version || 0;
  }
});

function resolveCanonicalServiceKey(item, fallbackUrl = '') {
  const svc = String((item && item.service) || '').toLowerCase();
  const u = String((item && (item.url || item.sourceUrl || item.directUrl || item.downloadUrl)) || fallbackUrl || '').toLowerCase();
  if (svc.includes('datanodes') || u.includes('datanodes.to') || u.includes('datanodes.')) return 'datanodes';
  if (svc.includes('1fichier') || u.includes('1fichier.com')) return '1fichier';
  if (svc.includes('filekeeper') || u.includes('filekeeper.net') || u.includes('filekeeper.')) return 'filekeeper';
  if (svc.includes('rapidgator') || u.includes('rapidgator') || u.includes('rg.to')) return 'rapidgator';
  if (svc === 'mega' || u.includes('mega.nz') || u.includes('mega.co.nz') || u.includes('mega.io')) return 'mega';
  if (svc.includes('megaup') || u.includes('megaup.net')) return 'megaup';
  if (svc.includes('torrent') || svc.includes('torbox') || u.startsWith('magnet:?') || u.includes('.torrent')) return 'torrent';
  if (svc.includes('mediafire') || u.includes('mediafire.com')) return 'mediafire';
  if (svc.includes('google drive') || svc === 'gdrive' || u.includes('drive.google.com') || u.includes('docs.google.com')) return 'gdrive';
  if (svc.includes('gofile') || u.includes('gofile.io')) return 'gofile';
  if (svc.includes('bunkr') || u.includes('bunkr') || u.includes('balbums')) return 'bunkr';
  if (svc.includes('pixeldrain') || u.includes('pixeldrain.com')) return 'pixeldrain';
  if (svc.includes('terabox') || u.includes('terabox') || u.includes('1024tera') || u.includes('freeterabox') || u.includes('gibibox') || u.includes('4funbox')) return 'terabox';
  if (svc.includes('onedrive') || u.includes('onedrive') || u.includes('1drv.ms') || u.includes('sharepoint')) return 'onedrive';
  if (svc === 'send' || u.includes('send.cm') || u.includes('send.now') || u.includes('sendit.cloud')) return 'send';
  if (svc.includes('vik1ng') || svc.includes('viking') || u.includes('vik1ngfile') || u.includes('vik1ngf1le') || u.includes('vikingfile')) return 'vik1ngfile';
  if (svc.includes('filester') || u.includes('filester.') || u.includes('fsc2.cdn.cr')) return 'filester';
  if (svc.includes('fileditch') || u.includes('fileditch') || u.includes('blehpooffileditchvids')) return 'fileditch';
  if (svc.includes('turbo') || u.includes('turbo.cr') || u.includes('turbocdn')) return 'turbo';
  if (svc.includes('drime') || u.includes('drime.cloud')) return 'drime';
  if (svc.includes('multiup') || u.includes('multiup.io') || u.includes('multiup.org')) return 'multiup';
  if (svc.includes('playstation') || u.includes('dl.playstation.net') || /\.pkg(?:[?#]|$)/i.test(u)) return 'playstation';
  const learnedMatch = matchLearnedHosterBg(u);
  if (learnedMatch && learnedMatch.domain) return `learned:${learnedMatch.domain}`;
  return 'generic';
}

// Inicialização padrão de configurações
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get([
    'monitoringMode',
    'downloadEngine',
    'torboxApiKey',
    'telemetryEnabled',
    'hudHiddenTabs',
    'hudState'
  ], (res) => {
    const defaults = {};
    if (!res.monitoringMode) defaults.monitoringMode = 'supported'; // 'disabled' | 'supported' | 'supported_torbox' | 'universal'
    if (!res.downloadEngine) defaults.downloadEngine = 'bridge'; // 'bridge' | 'browser'
    if (res.torboxApiKey === undefined) defaults.torboxApiKey = '';
    if (res.telemetryEnabled === undefined) defaults.telemetryEnabled = true;
    if (!res.hudHiddenTabs) defaults.hudHiddenTabs = {};
    if (!res.hudState) defaults.hudState = 'compact'; // 'compact' | 'expanded'

    if (Object.keys(defaults).length > 0) {
      chrome.storage.local.set(defaults);
    }
  });

  // Criar menu de contexto
  chrome.contextMenus.create({
    id: 'nexus-download-link',
    title: 'Baixar com Nexus Downloader',
    contexts: ['link', 'image', 'video', 'audio']
  });
  // Inicia sincronização de estado com o Bridge Server do desktop
  syncBridgeConnectionState();
});

// Listener de alterações em configurações para refletir status de conexão instantaneamente
chrome.storage.onChanged.addListener((changes) => {
  if (changes.downloadEngine || changes.downloadOnlyViaExtension || changes.monitoringMode) {
    syncBridgeConnectionState();
  }
  if (changes.serviceRoutingModes && !isApplyingDesktopTorboxSync && changes.serviceRoutingModes.newValue) {
    pushServiceRoutingModesToDesktop(changes.serviceRoutingModes.newValue);
  }
});

// Heartbeat periódico (a cada 8 segundos) enquanto a ponte desktop estiver ativa
setInterval(() => {
  syncBridgeConnectionState().then((res) => {
    if (res && res.success) {
      checkBridgeStatus();
    }
  });
}, 8000);

async function syncBridgeConnectionState() {
  try {
    const storage = await chrome.storage.local.get(['downloadEngine', 'downloadOnlyViaExtension', 'monitoringMode']);
    const isBridge = storage.downloadOnlyViaExtension !== true && storage.downloadEngine !== 'browser' && storage.monitoringMode !== 'disabled';
    let desktopReachable = false;
    try {
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${BRIDGE_URL}/api/bridge/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connected: isBridge }),
        signal: controller.signal
      });
      clearTimeout(tId);
      desktopReachable = !!res.ok;
    } catch (eNet) {
      desktopReachable = false;
    }
    chrome.storage.local.set({
      bridgeDesktopOnline: desktopReachable,
      bridgeDesktopOnlineAt: Date.now()
    });
    return { success: desktopReachable, isBridge };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// Listener do menu de contexto
chrome.contextMenus.onClicked.addListener((info, tab) => {
  const targetUrl = info.linkUrl || info.srcUrl || info.pageUrl;
  if (!targetUrl) return;

  const item = {
    url: targetUrl,
    filename: getFilenameFromUrl(targetUrl),
    service: 'DirectLink',
    type: getFileType(targetUrl)
  };

  dispatchDownload([item], tab ? tab.id : null);
});

// Mensageria interna (Content Scripts <-> Popup <-> Background)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'SYNC_BRIDGE_STATE') {
    syncBridgeConnectionState().then(sendResponse);
    return true;
  }

  if (message.action === 'SYNC_TORBOX_SERVICES_TO_DESKTOP') {
    pushServiceRoutingModesToDesktop(message.serviceRoutingModes).then(sendResponse);
    return true;
  }

  if (message.action === 'REPORT_HANDOFF_QUOTA_BLOCK') {
    fetch(`${BRIDGE_URL}/api/handoff/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message.payload || {})
    })
      .then(r => r.json())
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (message.action === 'CHECK_BRIDGE_STATUS') {
    checkBridgeStatus().then(sendResponse);
    return true;
  }

  if (message.action === 'SCAN_PAGE_URL') {
    scanPageViaBridge(message.url).then(sendResponse);
    return true;
  }

  if (message.action === 'START_DOWNLOAD') {
    const targetTabId = message.tabId || (sender && sender.tab ? sender.tab.id : null);
    dispatchDownload(message.items, targetTabId)
      .then(result => sendResponse(result));
    return true;
  }

  if (message.action === 'AUTO_CAPTURE_ITEMS') {
    const targetTabId = message.tabId || (sender && sender.tab ? sender.tab.id : null);
    handleAutoCaptureItems(message.items, targetTabId)
      .then(result => sendResponse(result));
    return true;
  }

  if (message.action === 'PAUSE_DOWNLOADS') {
    pauseDownloads(message.ids).then(sendResponse);
    return true;
  }

  if (message.action === 'RESUME_DOWNLOADS') {
    resumeDownloads(message.ids).then(sendResponse);
    return true;
  }

  if (message.action === 'RESTART_DOWNLOADS') {
    const targetTabId = message.tabId || (sender && sender.tab ? sender.tab.id : null);
    restartDownloads(message.items, targetTabId).then(sendResponse);
    return true;
  }

  if (message.action === 'OPEN_DOWNLOAD_FOLDER') {
    openDownloadFolder().then(sendResponse);
    return true;
  }

  if (message.action === 'GET_ACTIVE_DOWNLOAD_PROGRESS') {
    getDownloadProgress().then(sendResponse);
    return true;
  }

  if (message.action === 'CLEAR_COMPLETED_DOWNLOADS') {
    clearCompletedDownloads().then(sendResponse);
    return true;
  }

  if (message.action === 'CANCEL_ACTIVE_DOWNLOADS') {
    cancelActiveDownloads(message.ids).then(sendResponse);
    return true;
  }
});

// Varredura de links completos através do bridge do desktop
async function scanPageViaBridge(url) {
  if (!url) return { success: false, files: [] };
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);
    const res = await fetch(`${BRIDGE_URL}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      return data;
    }
  } catch (err) {
    console.warn('[Background] Scan via bridge indisponível:', err.message);
  }
  return { success: false, files: [] };
}

// Função para checar conexão com o Nexus Desktop
async function checkBridgeStatus() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${BRIDGE_URL}/api/status`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      const statePatch = {
        bridgeDesktopOnline: true,
        bridgeDesktopOnlineAt: Date.now()
      };
      if (data && data.torboxConfigured !== undefined) {
        statePatch.bridgeTorboxConfigured = !!data.torboxConfigured;
        statePatch.bridgeTorboxKeyMasked = data.torboxKeyMasked || '';
      }
      if (data && data.torboxForServices && typeof data.torboxForServices === 'object') {
        const srvVersion = data.torboxServicesVersion || 1;
        if (lastSyncedTorboxServicesVersion === 0 || srvVersion !== lastSyncedTorboxServicesVersion) {
          syncTorboxServicesFromDesktop(data.torboxForServices, srvVersion);
        }
      }
      if (data && data.learningVersion && (data.learningVersion !== lastSyncedLearningVersion || cachedLearnedHosters.length === 0)) {
        syncLearnedProfileFromBridge(data.learningVersion);
      }
      chrome.storage.local.set(statePatch);
      return { connected: true, data };
    }
  } catch (e) {
    // Desktop bridge offline
  }
  chrome.storage.local.set({
    bridgeDesktopOnline: false,
    bridgeDesktopOnlineAt: Date.now()
  });
  return { connected: false, data: null };
}

async function attachOneDriveCookiesIfNeeded(items) {
  if (!Array.isArray(items) || items.length === 0) return items;
  if (!chrome.cookies || typeof chrome.cookies.getAll !== 'function') return items;

  const cookieCacheByOrigin = new Map();
  const out = [];
  for (const item of items) {
    const rawUrl = item.oneDriveDirectUrl || item.directUrl || item.oneDriveUrl || item.url || item.sourceUrl || '';
    const isOd = resolveCanonicalServiceKey(item, rawUrl) === 'onedrive' ||
      /sharepoint\.|onedrive\.live\.com|1drv\.ms|onedrive\.aspx/i.test(rawUrl);
    if (!isOd || !rawUrl.startsWith('http') || (item.cookieHeader && item.cookieHeader.includes('FedAuth='))) {
      out.push(item);
      continue;
    }
    try {
      const u = new URL(rawUrl);
      let ckHeader = cookieCacheByOrigin.get(u.origin);
      if (ckHeader === undefined) {
        const list = await new Promise(res => chrome.cookies.getAll({ url: u.origin }, res));
        ckHeader = Array.isArray(list) && list.length > 0
          ? list.map(c => `${c.name}=${c.value}`).join('; ')
          : '';
        cookieCacheByOrigin.set(u.origin, ckHeader);
      }
      if (ckHeader) {
        out.push({
          ...item,
          cookieHeader: item.cookieHeader || ckHeader,
          oneDriveCookie: item.oneDriveCookie || ckHeader
        });
        continue;
      }
    } catch (e) {}
    out.push(item);
  }
  return out;
}

// Captura e download automático: atua SOMENTE quando o Nexus Desktop estiver aberto no PC
async function handleAutoCaptureItems(items, tabId, options = {}) {
  if (!Array.isArray(items) || items.length === 0) return { success: false, skipped: true };

  const storage = await chrome.storage.local.get([
    'autoCaptureEnabled',
    'serviceRoutingModes',
    'monitoringMode',
    'telemetryEnabled'
  ]);

  if (storage.autoCaptureEnabled !== true || storage.monitoringMode === 'disabled') {
    return { success: false, skipped: true, reason: 'disabled' };
  }

  // Regra obrigatoria: se o Nexus Desktop nao estiver aberto/conectado, NAO captura nem baixa automaticamente
  if (!options.preverifiedBridge) {
    const bridgeCheck = await checkBridgeStatus();
    if (!bridgeCheck || !bridgeCheck.connected) {
      return { success: false, offline: true, skipped: true };
    }
  }

  const routingModes = {
    ...DEFAULT_SERVICE_ROUTING_MODES,
    ...(storage.serviceRoutingModes && typeof storage.serviceRoutingModes === 'object' ? storage.serviceRoutingModes : {})
  };

  const now = Date.now();
  for (const [k, ts] of recentAutoCapturedUrls.entries()) {
    if (now - ts > 15 * 1000) recentAutoCapturedUrls.delete(k);
  }

  const eligibleItems = [];
  for (const rawItem of items) {
    const itemUrl = rawItem.oneDriveDirectUrl || rawItem.directUrl || rawItem.downloadUrl || rawItem.url || rawItem.sourceUrl || '';
    if (!itemUrl) continue;
    const svcKey = resolveCanonicalServiceKey(rawItem, itemUrl);

    // Captura automatica atua ESTRITAMENTE em sites suportados + DataNodes (nunca sites externos genericos como iloveimg.com)
    if (!svcKey || svcKey === 'generic') continue;

    const stage = routingModes[svcKey] || (String(svcKey).startsWith('learned:') ? 'torbox_nexus' : 'nexus_only');

    // Estagio 3: nao captura arquivos desse site
    if (stage === 'disabled') continue;

    const dedupeKey = `${svcKey}::${rawItem.id || itemUrl}`;
    if (recentAutoCapturedUrls.has(dedupeKey)) continue;
    recentAutoCapturedUrls.set(dedupeKey, now);

    eligibleItems.push({
      ...rawItem,
      routingMode: stage,
      autoCaptured: true
    });
  }

  if (eligibleItems.length === 0) {
    return { success: false, skipped: true, reason: 'filtered_or_duplicate' };
  }

  try {
    const itemsWithCookies = await attachOneDriveCookiesIfNeeded(eligibleItems);
    const response = await fetch(`${BRIDGE_URL}/api/queue/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: itemsWithCookies,
        sourceTabId: tabId,
        telemetryEnabled: storage.telemetryEnabled,
        autoStart: true
      })
    });

    if (response.ok) {
      const resJson = await response.json();
      if (tabId) {
        chrome.tabs.sendMessage(tabId, {
          action: 'DOWNLOAD_STARTED',
          itemsCount: eligibleItems.length,
          engine: 'bridge',
          autoCaptured: true,
          items: eligibleItems.map((it, idx) => ({
            id: it.id || idx,
            name: it.filename || it.name || 'arquivo',
            status: 'downloading',
            progress: 0,
            speed: '',
            size: it.size || 0,
            service: it.service || 'Web',
            type: it.type || '.Arquivo',
            routingMode: it.routingMode
          }))
        }).catch(() => {});
        startBridgePolling(tabId, eligibleItems);
      }
      return { success: true, count: eligibleItems.length, items: eligibleItems, data: resJson };
    }
  } catch (err) {
    console.warn('[Background AutoCapture] Erro ao enviar lote automatico para o Nexus Desktop:', err.message);
  }
  return { success: false, error: 'Falha ao enviar para o Nexus Desktop' };
}

// Disparo de Download (Bridge Desktop vs Motor do Navegador)
async function dispatchDownload(items, tabId) {
  if (!items || !items.length) return { success: false, error: 'Nenhum item' };

  const storage = await chrome.storage.local.get(['downloadEngine', 'downloadOnlyViaExtension', 'torboxApiKey', 'telemetryEnabled', 'serviceRoutingModes']);
  const isOnlyExtension = storage.downloadOnlyViaExtension === true;
  const engine = isOnlyExtension ? 'browser' : (storage.downloadEngine || 'bridge');
  const routingModes = {
    ...DEFAULT_SERVICE_ROUTING_MODES,
    ...(storage.serviceRoutingModes && typeof storage.serviceRoutingModes === 'object' ? storage.serviceRoutingModes : {})
  };

  const enrichedItems = items.map(it => {
    if (it.routingMode) return it;
    const svcKey = resolveCanonicalServiceKey(it, it.url || it.sourceUrl || it.directUrl || '');
    const stage = routingModes[svcKey];
    if (stage === 'torbox_nexus' || stage === 'nexus_only') {
      return { ...it, routingMode: stage };
    }
    return it;
  });

  // Modo 1: Enviar para o Desktop via Bridge Server se engine === 'bridge'
  if (engine === 'bridge') {
    try {
      const bridgeCheck = await checkBridgeStatus();
      if (bridgeCheck.connected) {
        const itemsWithCookies = await attachOneDriveCookiesIfNeeded(enrichedItems);
        const response = await fetch(`${BRIDGE_URL}/api/queue/add`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: itemsWithCookies,
            sourceTabId: tabId,
            telemetryEnabled: storage.telemetryEnabled
          })
        });

        if (response.ok) {
          const resJson = await response.json();
          // Notificar tab para atualizar o HUD
          if (tabId) {
            chrome.tabs.sendMessage(tabId, {
              action: 'DOWNLOAD_STARTED',
              itemsCount: items.length,
              engine: 'bridge',
              items: items.map((it, idx) => ({
                id: it.id || idx,
                name: it.filename || it.name || 'arquivo',
                status: 'downloading',
                progress: 0,
                speed: '',
                size: it.size || 0,
                service: it.service || 'Web',
                type: it.type || '.Arquivo'
              }))
            }).catch(() => {});
            startBridgePolling(tabId, items);
          }
          return { success: true, engine: 'bridge', data: resJson };
        } else {
          console.warn('[Background] Falha ao enviar para o Bridge Desktop (status ' + response.status + ')');
        }
      } else {
        // Bridge offline quando o modo Portable está selecionado
        if (tabId) {
          chrome.tabs.sendMessage(tabId, {
            action: 'DESKTOP_BRIDGE_OFFLINE',
            message: 'O Nexus Portable PC precisa estar aberto no Windows para realizar os downloads via Portable.'
          }).catch(() => {});
        }
        return { success: false, error: 'Nexus Portable PC offline. Abra o aplicativo para baixar.' };
      }
    } catch (err) {
      console.warn('Falha de conexão com o Nexus Portable PC:', err);
      if (tabId) {
        chrome.tabs.sendMessage(tabId, {
          action: 'DESKTOP_BRIDGE_OFFLINE',
          message: 'Não foi possível conectar ao Nexus Portable PC. Verifique se o aplicativo está aberto no Windows.'
        }).catch(() => {});
      }
      return { success: false, error: err.message };
    }
  }

  // Modo 2: Motor Nativo do Navegador (Extensão)
  return await startBrowserDownload(items, tabId);
}

// Polling ativo no Bridge Desktop para notificar a aba sobre o progresso de cada arquivo
function startBridgePolling(tabId, batchItemsList) {
  const batchTotal = Array.isArray(batchItemsList) ? batchItemsList.length : (Number(batchItemsList) || 1);
  const batchIds = new Set((Array.isArray(batchItemsList) ? batchItemsList : []).map(i => String(i.id)));
  const batchNames = new Set((Array.isArray(batchItemsList) ? batchItemsList : []).map(i => String(i.filename || i.name || '').toLowerCase().trim()));
  const batchUrls = new Set((Array.isArray(batchItemsList) ? batchItemsList : []).map(i => i.url || i.directUrl || i.sourceUrl).filter(Boolean));
  let maxCompleted = 0;

  const bridgePollInterval = setInterval(async () => {
    try {
      const res = await fetch(`${BRIDGE_URL}/api/status`);
      if (!res.ok) return;
      const statusData = await res.json();
      if (!statusData || !statusData.success) return;

      const queueItems = statusData.items || [];
      const matchedBatchItems = queueItems.filter(i => 
        batchIds.has(String(i.id)) || 
        (i.name && batchNames.has(String(i.name).toLowerCase().trim())) ||
        (i.url && batchUrls.has(String(i.url))) ||
        (i.sourceUrl && batchUrls.has(String(i.sourceUrl)))
      );

      let completed = matchedBatchItems.length > 0 
        ? matchedBatchItems.filter(i => i.status === 'completed').length 
        : (statusData.downloading === 0 && statusData.pending === 0 && statusData.completed > 0 ? batchTotal : 0);

      maxCompleted = Math.max(maxCompleted, completed);
      completed = Math.min(batchTotal, maxCompleted);

      const total = batchTotal;
      const isCompleted = total > 0 && completed >= total;
      const speed = statusData.speedFormatted || `${(statusData.speedMBs || 0).toFixed(1)} MB/s`;

      chrome.tabs.sendMessage(tabId, {
        action: 'DOWNLOAD_PROGRESS',
        completed,
        total,
        speed,
        speedFormatted: speed,
        isCompleted,
        items: queueItems
      }).catch(() => {
        clearInterval(bridgePollInterval);
      });

      if (isCompleted) {
        clearInterval(bridgePollInterval);
      }
    } catch (e) {
      // Bridge temporariamente indisponível
    }
  }, 800);
}

function sanitizeDownloadFilename(filename) {
  if (!filename) return undefined;
  let clean = filename.replace(/[<>:"/\\|?*]/g, '_').trim();
  if (!clean || clean === '.') clean = 'download';
  return clean;
}

function isWebpageUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();

    // 1. Terminações explícitas de documento HTML
    if (pathname.endsWith('.html') || pathname.endsWith('.htm') || pathname.endsWith('.php') || pathname.endsWith('.asp') || pathname.endsWith('.aspx')) {
      return true;
    }

    // 2. Bunkr: rotas de páginas HTML de visualização do site (álbum, vídeo, arquivo, download, embed)
    if (host.includes('bunkr') || host.includes('bunkrr') || host.includes('balbums')) {
      if (!host.startsWith('media-files') && !host.startsWith('cdn') && !host.startsWith('stream')) {
        if (pathname.startsWith('/v/') || pathname.startsWith('/a/') || pathname.startsWith('/d/') || pathname.startsWith('/i/') || pathname.startsWith('/f/') || pathname.startsWith('/e/')) {
          return true;
        }
      }
    }

    // 3. MediaFire: páginas de pasta ou visualização
    if (host.includes('mediafire.com')) {
      if (!host.startsWith('download') && (
        pathname.includes('/file/') ||
        pathname.includes('/file_premium/') ||
        pathname.includes('/download/') ||
        pathname.includes('/view/') ||
        pathname.includes('/listen/') ||
        pathname.includes('/watch/') ||
        pathname.includes('/folder/') ||
        (parsed.search && parsed.search.length > 1)
      )) {
        return true;
      }
    }

    // 4. GoFile: páginas de pasta web
    if (host.includes('gofile.io')) {
      if (pathname.startsWith('/d/')) {
        return true;
      }
    }

    // 5. TeraBox: páginas de compartilhamento
    if (host.includes('terabox') || host.includes('1024tera') || host.includes('4funbox') || host.includes('gibibox')) {
      if (pathname.startsWith('/s/') || pathname.startsWith('/sharing/')) {
        return true;
      }
    }

    // 6. Google Drive: páginas de visualizador ou pastas
    if (host.includes('drive.google.com')) {
      if (pathname.includes('/view') || pathname.includes('/preview') || pathname.includes('/folders/') || pathname.includes('/open')) {
        return true;
      }
    }

    // 7. Vik1ngFile / VikingFile: rotas de páginas HTML de visualização do site
    if (host.includes('vik1ngfile') || host.includes('vikingfile')) {
      if (pathname.startsWith('/f/') || pathname.startsWith('/file/') || pathname === '/' || pathname === '') {
        return true;
      }
    }

    // 8. MegaUp: página do artigo / upload (não é arquivo binário direto)
    if (host === 'megaup.net' || host === 'www.megaup.net') {
      return true;
    }
  } catch (e) {
    return false;
  }
  return false;
}

/**
 * Resolve o link direto de download assinado para arquivos do Bunkr
 * Portado diretamente da lógica de busca e resolução do Nexus Desktop (bunkr-scanner.js)
 */
async function resolveBunkrDirectUrl(item) {
  try {
    const rawUrl = item.downloadUrl || item.directUrl || item.url || '';
    let fileSlug = item.bunkrSlug || item.fileSlug || item.slug || '';
    if (!fileSlug && rawUrl) {
      const m = rawUrl.match(/\/(?:f|v|i|d)\/([a-zA-Z0-9_-]+)/i);
      if (m && m[1]) fileSlug = m[1];
    }
    if (!fileSlug && item.numericId) fileSlug = String(item.numericId);
    if (!fileSlug) return null;

    // Determina o domínio base
    let baseDomain = 'https://bunkr.cr';
    const domainMatch = rawUrl.match(/(https?:\/\/[^/]+)/i);
    if (domainMatch && domainMatch[1]) {
      baseDomain = domainMatch[1];
    }

    let baseUrl = null;
    let originalName = null;
    let dataFileId = null;

    // 1. Tentar ler o HTML da página do arquivo (/f/slug ou URL fornecida)
    const pageCandidates = [
      `${baseDomain}/f/${fileSlug}`,
      rawUrl,
      `https://bunkr.cr/f/${fileSlug}`,
      `https://bunkr.ph/f/${fileSlug}`
    ];

    for (const testPage of pageCandidates) {
      if (!testPage || !testPage.startsWith('http')) continue;
      try {
        const ctrl = new AbortController();
        const tId = setTimeout(() => ctrl.abort(), 4000);
        const resp = await fetch(testPage, {
          signal: ctrl.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Referer': 'https://dl.bunkrr.cr/'
          }
        });
        clearTimeout(tId);

        if (resp.ok) {
          const html = await resp.text();
          if (html.includes('Resource not found') || html.includes('404 Not Found')) {
            continue;
          }

          // Extrair nome original
          const titleMatch = html.match(/<h1[^>]*>(.*?)<\/h1>/i) || html.match(/<title>(.*?)<\/title>/i);
          if (titleMatch && titleMatch[1]) {
            let cleanTitle = titleMatch[1].replace(/Download /i, '').replace(/ - Bunkr.*/i, '').trim();
            if (cleanTitle && cleanTitle !== 'Bunkr' && cleanTitle.length > 2) {
              originalName = cleanTitle;
            }
          }

          // Extrair jsCDN
          const jsCdnMatch = html.match(/var\s+jsCDN\s*=\s*["']([^"']+)["']/i);
          if (jsCdnMatch && jsCdnMatch[1]) {
            baseUrl = jsCdnMatch[1].replace(/\\\/|\\/g, '/');
          }

          // Extrair data-file-id ou data-id
          const idMatch = html.match(/data-file-id=["']([^"']+)["']/i) ||
                          html.match(/data-id=["'](\d+)["']/i) ||
                          html.match(/href="https:\/\/dl\.bunkr\.[^/]+\/file\/(\d+)"/i);
          if (idMatch && idMatch[1]) {
            dataFileId = idMatch[1];
          }

          // Extrair link direto se presente no HTML
          if (!baseUrl) {
            const directHrefMatch = html.match(/href=["'](https?:\/\/[^"']*(?:cdn|media|storage|get)\.[^"']+)["']/i) ||
                                   html.match(/src=["'](https?:\/\/[^"']*(?:cdn|media|storage)\.[^"']+)["']/i);
            if (directHrefMatch && directHrefMatch[1]) {
              baseUrl = directHrefMatch[1];
            }
          }

          if (baseUrl) break;
        }
      } catch (ePage) {}
    }

    // 2. Se baseUrl não foi achada no HTML, consultar API POST _001_v2 (BunkrDownloader 1.3.0)
    if (!baseUrl) {
      const targetId = dataFileId || item.numericId || fileSlug;
      const apiEndpoints = [
        'https://dl.bunkr.cr/api/_001_v2',
        'https://dl.bunkr.ph/api/_001_v2',
        'https://dl.bunkrr.cr/api/_001_v2'
      ];

      for (const apiEndpoint of apiEndpoints) {
        try {
          const ctrl = new AbortController();
          const tId = setTimeout(() => ctrl.abort(), 4500);
          const postResp = await fetch(apiEndpoint, {
            method: 'POST',
            signal: ctrl.signal,
            headers: {
              'Content-Type': 'application/json',
              'Referer': 'https://dl.bunkrr.cr/'
            },
            body: JSON.stringify({ id: targetId })
          });
          clearTimeout(tId);

          if (postResp.ok) {
            const meta = await postResp.json();
            if (meta && meta.mediafiles && meta.path) {
              const cleanMediaHost = meta.mediafiles.endsWith('/') ? meta.mediafiles.slice(0, -1) : meta.mediafiles;
              const cleanPath = meta.path.startsWith('/') ? meta.path : '/' + meta.path;
              baseUrl = `${cleanMediaHost}${cleanPath}`;
              if (meta.original) originalName = meta.original;
              break;
            }
          }
        } catch (ePost) {}
      }
    }

    if (!baseUrl) {
      console.warn('[Background Bunkr] Não foi possível obter URL base do CDN para:', fileSlug);
      return null;
    }

    // Se a baseUrl já possuir tokens assinados
    try {
      const testP = new URL(baseUrl);
      if (testP.searchParams.has('token') && testP.searchParams.has('ex')) {
        if (originalName) {
          item.filename = originalName;
          item.name = originalName;
        }
        return baseUrl;
      }
    } catch (e) {}

    // 3. Extrair slug da mídia e assinar via glb-apisign API (BunkrDownloader 1.3.0)
    try {
      const p = new URL(baseUrl);
      const mediaSlug = p.pathname.split('/').pop();
      const mediaPath = `/storage/media/${mediaSlug}`;

      const signUrl = `https://glb-apisign.cdn.cr/sign?path=${encodeURIComponent(mediaPath)}`;
      const signCtrl = new AbortController();
      const sTimeout = setTimeout(() => signCtrl.abort(), 4000);
      const signResp = await fetch(signUrl, { signal: signCtrl.signal });
      clearTimeout(sTimeout);

      if (signResp.ok) {
        const signData = await signResp.json();
        const finalUrl = new URL(baseUrl);
        if (signData && signData.token) {
          finalUrl.searchParams.set('token', signData.token);
          finalUrl.searchParams.set('ex', signData.ex);
        }
        if (originalName) {
          finalUrl.searchParams.set('n', originalName);
          item.filename = originalName;
          item.name = originalName;
        }
        return finalUrl.toString();
      }
    } catch (eSign) {
      console.warn('[Background Bunkr] Assinatura glb-apisign falhou, utilizando baseUrl:', eSign);
    }

    if (originalName) {
      item.filename = originalName;
      item.name = originalName;
    }
    return baseUrl;
  } catch (err) {
    console.error('[Background Bunkr] Erro na resolução:', err);
    return null;
  }
}

/**
 * Resolve a URL direta do MediaFire
 * Portado diretamente da versão Portable Desktop (mediafire-scanner.js)
 */
async function resolveMediaFireDirectUrl(item) {
  try {
    const rawUrl = item.mediafireUrl || item.url || item.downloadUrl || item.directUrl || '';
    if (!rawUrl.includes('mediafire.com')) return null;

    if (/^https?:\/\/download\d*\.mediafire\.com\//i.test(rawUrl)) {
      return rawUrl;
    }

    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), 10000);
    const resp = await fetch(rawUrl, {
      signal: ctrl.signal,
      credentials: 'include',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });
    clearTimeout(tId);

    if (resp.ok) {
      const html = await resp.text();

      // Extrair nome real do arquivo
      const nameMatch = html.match(/class="filename">([^<]+)<\/div>/i) ||
                        html.match(/<div[^>]*class=["'][^"']*dl-btn-label[^"']*["'][^>]*title=["']([^"']+)["']/i) ||
                        html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
      if (nameMatch && nameMatch[1]) {
        const cleanName = nameMatch[1].trim();
        if (cleanName) {
          item.filename = cleanName;
          item.name = cleanName;
        }
      }

      // Extrair tamanho se disponível
      const sizeMatch = html.match(/<span>\(([^)]+)\)<\/span>/i) || html.match(/id="downloadButton"[^>]*>\s*Download\s*\(([^)]+)\)/i);
      if (sizeMatch && sizeMatch[1]) {
        const sizeStr = sizeMatch[1].trim();
        let sizeBytes = 0;
        if (sizeStr.includes('MB')) sizeBytes = parseFloat(sizeStr) * 1024 * 1024;
        else if (sizeStr.includes('GB')) sizeBytes = parseFloat(sizeStr) * 1024 * 1024 * 1024;
        else if (sizeStr.includes('KB')) sizeBytes = parseFloat(sizeStr) * 1024;
        if (sizeBytes > 0) {
          item.size = Math.round(sizeBytes);
          item.sizeFormatted = formatBytes(Math.round(sizeBytes));
        }
      }

      // 1. Prioridade: data-scrambled-url (Base64)
      const scrambledMatch = html.match(/data-scrambled-url=["']([A-Za-z0-9+/=_-]+)["']/i);
      if (scrambledMatch && scrambledMatch[1]) {
        try {
          const decoded = atob(scrambledMatch[1].trim()).trim();
          if (decoded.startsWith('http') && !decoded.includes('/file/') && !decoded.includes('/folder/')) {
            return decoded;
          }
        } catch (e) {}
      }

      // 2. Link CDN direto ou href em #downloadButton / .popsok
      const cdnMatch = html.match(/(https?:\/\/download\d*\.mediafire\.com\/[^"'\s<>]+)/i);
      if (cdnMatch && cdnMatch[1]) {
        return cdnMatch[1].replace(/&amp;/g, '&');
      }

      const anchorTags = html.match(/<a\b[^>]*>/gi) || [];
      for (const tag of anchorTags) {
        if (/id=["']downloadButton["']/i.test(tag) || /aria-label=["']Download file["']/i.test(tag) || /\bpopsok\b/i.test(tag)) {
          const hrefM = tag.match(/href=["'](https?:\/\/[^"']+)["']/i);
          if (hrefM && hrefM[1] && !hrefM[1].includes('/file/') && !hrefM[1].includes('#')) {
            return hrefM[1].replace(/&amp;/g, '&');
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Background MediaFire] Erro ao resolver MediaFire:', err);
  }
  return null;
}

/**
 * Resolve a URL direta de download do Vik1ngFile / VikingFile
 * Portado diretamente de vikingfile-scanner.js
 */
async function resolveVikingFileDirectUrl(item) {
  try {
    const rawUrl = item.downloadUrl || item.directUrl || item.url || '';
    if (!rawUrl.includes('vik1ngfile') && !rawUrl.includes('vikingfile') && item.service !== 'Vik1ngFile') {
      return null;
    }

    if (item.directUrl && !isWebpageUrl(item.directUrl) && item.directUrl.startsWith('http') && !item.directUrl.includes('/f/')) {
      return item.directUrl;
    }

    // Normalizar vik1ngfile.site para vikingfile.com para evitar redirecionamento 301
    let targetPageUrl = rawUrl.replace('vik1ngfile.site', 'vikingfile.com');

    // 1. Requisicao GET para seguir redirecionamento e capturar dados do HTML
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), 6000);
    const getResp = await fetch(targetPageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal: ctrl.signal
    });
    clearTimeout(tId);

    let finalPageUrl = getResp.url || targetPageUrl;
    let html = '';
    if (getResp.ok) {
      html = await getResp.text();
      const nameMatch = html.match(/<h2[^>]*id=["']filename["'][^>]*>([^<]+)<\/h2>/i) ||
                        html.match(/<title>([^<]+)<\/title>/i);
      const sizeMatch = html.match(/<p[^>]*id=["']size["'][^>]*>([^<]+)<\/p>/i) ||
                        html.match(/id=["']size["'][^>]*>([^<]+)</i);

      if (nameMatch && nameMatch[1]) {
        let clean = nameMatch[1].replace(/[-_] ViKiNG FiLE.*/i, '').replace(/[-_] Vik1ngFile.*/i, '').trim();
        if (clean) {
          item.filename = clean;
          item.name = clean;
        }
      }
      if (sizeMatch && sizeMatch[1]) {
        const sm = sizeMatch[1].trim();
        const m = sm.match(/([\d.,]+)\s*([KMGT]?B)/i);
        if (m) {
          const num = parseFloat(m[1].replace(',', '.'));
          const unit = m[2].toUpperCase();
          const mult = unit === 'GB' ? 1073741824 : unit === 'MB' ? 1048576 : unit === 'KB' ? 1024 : 1;
          item.size = Math.round(num * mult);
          item.sizeFormatted = sm;
        }
      }
    }

    // 2. Requisitar POST na URL final para obter o JSON com link direto (metodo oficial do site)
    try {
      const postCtrl = new AbortController();
      const ptId = setTimeout(() => postCtrl.abort(), 6000);
      const postResp = await fetch(finalPageUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Requested-With': 'XMLHttpRequest',
          'Referer': finalPageUrl
        },
        body: '',
        signal: postCtrl.signal
      });
      clearTimeout(ptId);

      if (postResp.ok) {
        const text = await postResp.text();
        try {
          const data = JSON.parse(text);
          if (data && data.link) {
            if (data.name) {
              item.filename = data.name;
              item.name = data.name;
            }
            if (data.size) {
              item.size = data.size;
              item.sizeFormatted = formatBytes(data.size);
            }
            return data.link;
          }
        } catch (eJson) {}
      }
    } catch (ePost) {}

    // 3. Fallback: procurar por link de download direto no proprio HTML retornado (apenas /d/, nunca fast-download)
    if (html) {
      const dlLinkMatch = html.match(/id=["']download-link["'][^>]*href=["'](https?:\/\/[^"']*\/d\/[^"']+)["']/i) ||
                          html.match(/href=["'](https?:\/\/[^"']*\/d\/[^"']+)["']/i);
      if (dlLinkMatch && dlLinkMatch[1]) {
        const candidate = dlLinkMatch[1].trim();
        return candidate;
      }
    }
  } catch (err) {
    console.warn('[Background Vik1ngFile] Erro ao resolver link:', err);
  }
  return null;
}

/**
 * Resolve e pré-extrai a URL final de download do MegaUp (download.megaup.net/?url=...)
 * a partir do script inline da página inicial, sem esperar o countdown de 5 segundos.
 */
async function resolveMegaUpDirectUrl(item) {
  try {
    const rawUrl = item.downloadUrl || item.directUrl || item.url || '';
    if (!rawUrl.includes('megaup.net') && item.service !== 'MegaUp') return null;

    if (rawUrl.includes('download.megaup.net/?url=')) {
      return rawUrl;
    }
    if (item.directUrl && item.directUrl.includes('download.megaup.net/?url=')) {
      return item.directUrl;
    }

    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(rawUrl, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });
    clearTimeout(tId);

    if (resp.ok) {
      const html = await resp.text();
      const m = html.match(/https?:\/\/download\.megaup\.net\/\?url=[^\s"'<>]+/i);
      if (m && m[0]) {
        const directUrl = m[0].replace(/&amp;/g, '&');
        item.directUrl = directUrl;
        item.downloadUrl = directUrl;

        const nameMatch = html.match(/<th[^>]*class=["']responsiveInfoTable["'][^>]*><strong>([^<]+)<\/strong>/i) ||
                          html.match(/<title>([^<]+)<\/title>/i);
        if (nameMatch && nameMatch[1]) {
          const cleanName = nameMatch[1].replace(/[-_] MegaUp.*/i, '').trim();
          if (cleanName) {
            item.filename = cleanName;
            item.name = cleanName;
          }
        }
        return directUrl;
      }
    }
  } catch (err) {
    console.warn('[Background MegaUp] Erro ao pre-extrair URL final:', err);
  }
  return null;
}

async function resolveGoogleDriveDirectUrl(item) {
  const rawUrl = item.downloadUrl || item.directUrl || item.url || '';
  let fileId = item.gdriveFileId || item.fileId || '';
  if (!fileId && item.id && String(item.id).startsWith('gdrive_')) {
    fileId = String(item.id).replace(/^gdrive_/, '');
  }
  if (!fileId && rawUrl) {
    const m = rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/i) || rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{10,})/i);
    if (m && m[1]) fileId = m[1];
  }
  if (!fileId) return null;

  let candidate = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
  if (item.resourceKey) {
    candidate += `&resourcekey=${encodeURIComponent(item.resourceKey)}`;
  }

  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 10000);
    const resp = await fetch(candidate, {
      method: 'GET',
      headers: { 'Range': 'bytes=0-0' },
      signal: ctrl.signal
    });
    clearTimeout(tid);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const cd = (resp.headers.get('content-disposition') || '').toLowerCase();
    if (ct.includes('text/html') && !cd.includes('attachment')) {
      const html = await resp.text();
      const formMatch = html.match(/<form[^>]+action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i);
      if (formMatch) {
        let actionUrl = formMatch[1].replace(/&amp;/g, '&');
        if (actionUrl.startsWith('/')) actionUrl = 'https://drive.usercontent.google.com' + actionUrl;
        const params = new URLSearchParams();
        const inpRegex = /<input[^>]+>/gi;
        let m;
        while ((m = inpRegex.exec(formMatch[2])) !== null) {
          const n = m[0].match(/name=["']([^"']+)["']/i);
          const v = m[0].match(/value=["']([^"']*)["']/i);
          if (n && n[1]) params.append(n[1], (v ? v[1] : '').replace(/&amp;/g, '&'));
        }
        return actionUrl + (actionUrl.includes('?') ? '&' : '?') + params.toString();
      }
    }
    return resp.url || candidate;
  } catch (e) {}
  return candidate;
}

// Resolução client-side / background de links diretos de download (MediaFire, Bunkr, Vik1ngFile, MegaUp, Google Drive, etc.)
async function resolveDirectDownloadUrl(item) {
  if (item.directUrl && !isWebpageUrl(item.directUrl)) return item.directUrl;
  if (item.downloadUrl && !isWebpageUrl(item.downloadUrl)) return item.downloadUrl;
  const rawUrl = item.downloadUrl || item.directUrl || item.url;
  if (!rawUrl) return null;

  // 0. Google Drive
  if (item.gdriveFileId || (item.id && String(item.id).startsWith('gdrive_')) || item.service === 'Google Drive' || rawUrl.includes('drive.google.com') || rawUrl.includes('drive.usercontent.google.com')) {
    const gdResolved = await resolveGoogleDriveDirectUrl(item);
    if (gdResolved && !isWebpageUrl(gdResolved)) {
      return gdResolved;
    }
  }

  // 1. Tentar resolver via bridge do desktop se estiver disponível
  try {
    const scanRes = await scanPageViaBridge(rawUrl);
    if (scanRes && scanRes.success && scanRes.files && scanRes.files.length > 0) {
      const match = scanRes.files[0];
      const resolved = match.directUrl || match.downloadUrl || match.url;
      if (resolved && !isWebpageUrl(resolved)) {
        if (match.name) {
          item.filename = match.name;
          item.name = match.name;
        }
        if (match.size) item.size = match.size;
        return resolved;
      }
    }
  } catch (e) {}

  // 2. Bunkr direct media resolver (com algoritmo completo da versão portable)
  if (rawUrl.includes('bunkr.') || rawUrl.includes('bunkrr.') || rawUrl.includes('balbums.') || item.service === 'Bunkr') {
    const bunkrResolved = await resolveBunkrDirectUrl(item);
    if (bunkrResolved && !isWebpageUrl(bunkrResolved)) {
      return bunkrResolved;
    }
  }

  // 3. MediaFire direct resolver (com algoritmo completo da versão portable)
  if (rawUrl.includes('mediafire.com') || item.service === 'MediaFire') {
    const mfResolved = await resolveMediaFireDirectUrl(item);
    if (mfResolved && !isWebpageUrl(mfResolved)) {
      return mfResolved;
    }
  }

  // 4. Vik1ngFile direct resolver
  if (rawUrl.includes('vik1ngfile') || rawUrl.includes('vikingfile') || item.service === 'Vik1ngFile') {
    const vkResolved = await resolveVikingFileDirectUrl(item);
    if (vkResolved && !isWebpageUrl(vkResolved)) {
      return vkResolved;
    }
  }

  // 5. MegaUp direct resolver
  if (rawUrl.includes('megaup.net') || item.service === 'MegaUp') {
    const megaResolved = await resolveMegaUpDirectUrl(item);
    if (megaResolved) {
      return megaResolved;
    }
  }

  // 6. Se já for uma URL direta de arquivo binário (não página web), retorna direto
  if (!isWebpageUrl(rawUrl)) {
    return rawUrl;
  }

  // 7. Se a URL ainda for uma página HTML não resolvida, NUNCA chamar o download nativo
  console.warn('[Background] URL é uma página web intermediária não resolvida, evitando download de .html:', rawUrl);
  return null;
}

// Motor de Download Standalone no Navegador
async function startBrowserDownload(items, tabId) {
  let startedCount = 0;
  const downloadIds = [];
  activeBrowserDownloads = [];
  lastBytesTotal = 0;
  lastSpeedCheckTime = Date.now();
  lastReportedSpeed = '0.0 MB/s';

  const storage = await chrome.storage.local.get(['downloadFolder']);
  const folder = (storage.downloadFolder || 'Nexus Downloads').replace(/^[/\\]+|[/\\]+$/g, '').trim();

  // Notificar imediatamente a aba que os downloads estão iniciando
  if (tabId) {
    chrome.tabs.sendMessage(tabId, {
      action: 'DOWNLOAD_STARTED',
      itemsCount: items.length,
      engine: 'browser',
      items: items.map((it, idx) => ({
        id: it.id || idx,
        name: sanitizeDownloadFilename(it.filename || it.name) || 'arquivo',
        status: 'downloading',
        progress: 0,
        speed: 'Iniciando...',
        size: it.size || 0,
        sizeFormatted: it.sizeFormatted || (it.size ? formatBytes(it.size) : ''),
        service: it.service || 'Navegador',
        type: it.type || '.Arquivo'
      }))
    }).catch(() => {});
  }

  for (const item of items) {
    // Tratamento especial para MegaUp (Cloudflare Managed Challenge / Turnstile)
    const isMegaUpItem = (item.service === 'MegaUp') ||
                         (item.url && (item.url.includes('megaup.net') || item.url.includes('megaupdownup.org'))) ||
                         (item.downloadUrl && (item.downloadUrl.includes('megaup.net') || item.downloadUrl.includes('megaupdownup.org'))) ||
                         (item.directUrl && (item.directUrl.includes('megaup.net') || item.directUrl.includes('megaupdownup.org')));

    if (isMegaUpItem) {
      let resolvedMegaUrl = await resolveMegaUpDirectUrl(item);
      const targetMegaUrl = resolvedMegaUrl || item.directUrl || item.downloadUrl || item.url;
      let cleanName = sanitizeDownloadFilename(item.filename || item.name) || 'arquivo.rar';
      console.log('[Background] Iniciando download MegaUp via aba interativa (Cloudflare Turnstile):', targetMegaUrl);

      pendingMegaUpDownloads.push({
        item,
        tabId,
        targetFilename: folder ? `${folder}/${cleanName}` : cleanName,
        cleanName,
        timestamp: Date.now()
      });

      let alreadyOnDownloadPage = false;
      let callerTab = null;
      if (tabId) {
        try {
          callerTab = await chrome.tabs.get(tabId);
          if (callerTab && callerTab.url && callerTab.url.includes('download.megaup.net')) {
            alreadyOnDownloadPage = true;
          }
        } catch (e) {}
      }

      if (alreadyOnDownloadPage) {
        chrome.tabs.sendMessage(tabId, { action: 'TRIGGER_MEGAUP_DOWNLOAD' }).catch(() => {});
      } else {
        // Se o usuário está na aba do megaup.net, navega diretamente na mesma aba para a página de download (sem popups)
        if (tabId && callerTab && callerTab.url && (callerTab.url.includes('megaup.net') || callerTab.url.includes('megaupdownup.org'))) {
          megaUpTabs.set(tabId, {
            originalTabId: tabId,
            item,
            timestamp: Date.now()
          });
          chrome.tabs.update(tabId, { url: targetMegaUrl });
        } else {
          chrome.tabs.create({ url: targetMegaUrl, active: true }, (newTab) => {
            if (newTab && newTab.id) {
              megaUpTabs.set(newTab.id, {
                originalTabId: tabId,
                item,
                timestamp: Date.now()
              });
              setTimeout(() => {
                if (megaUpTabs.has(newTab.id)) {
                  megaUpTabs.delete(newTab.id);
                  try { chrome.tabs.remove(newTab.id); } catch (e) {}
                }
              }, 120000);
            }
          });
        }
      }

      startedCount++;
      continue;
    }

    let downloadUrl = await resolveDirectDownloadUrl(item);
    if (!downloadUrl || isWebpageUrl(downloadUrl)) {
      // Se for Vik1ngFile, tentar resolver explicitamente antes de desistir
      if (item.service === 'Vik1ngFile' || (item.url && (item.url.includes('vik1ngfile') || item.url.includes('vikingfile')))) {
        const retryVk = await resolveVikingFileDirectUrl(item);
        if (retryVk && !isWebpageUrl(retryVk)) {
          downloadUrl = retryVk;
        }
      }
    }

    if (!downloadUrl || isWebpageUrl(downloadUrl)) {
      activeBrowserDownloads.push({
        id: `unres_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        url: item.url || '',
        directUrl: '',
        name: sanitizeDownloadFilename(item.filename || item.name) || 'arquivo',
        status: 'failed',
        error: 'Stream direto não resolvido (evitou salvar .html)',
        progress: 0,
        speed: '',
        size: item.size || 0,
        sizeFormatted: item.sizeFormatted || '',
        service: item.service || 'Navegador',
        type: item.type || '.Arquivo'
      });
      continue;
    }

    // Pre-flight anti-HTML: verificar se o servidor responde com text/html
    let isHtmlResponse = false;
    try {
      const preflightCtrl = new AbortController();
      const preTimeout = setTimeout(() => preflightCtrl.abort(), 2500);
      const headResp = await fetch(downloadUrl, {
        method: 'HEAD',
        signal: preflightCtrl.signal,
        headers: { 'Range': 'bytes=0-0' }
      });
      clearTimeout(preTimeout);
      const ct = (headResp.headers.get('content-type') || '').toLowerCase();
      const cd = (headResp.headers.get('content-disposition') || '').toLowerCase();
      if (ct.includes('text/html') && !cd.includes('attachment') && !downloadUrl.includes('megaup.net')) {
        isHtmlResponse = true;
      }
    } catch (eHead) {}

    if (isHtmlResponse) {
      console.warn('[Background Pre-flight] Bloqueado download de página HTML:', downloadUrl);
      activeBrowserDownloads.push({
        id: `html_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        url: item.url || '',
        directUrl: downloadUrl,
        name: sanitizeDownloadFilename(item.filename || item.name) || 'arquivo',
        status: 'failed',
        error: 'Servidor retornou página HTML ao invés de mídia binária',
        progress: 0,
        speed: '',
        size: item.size || 0,
        sizeFormatted: item.sizeFormatted || '',
        service: item.service || 'Navegador',
        type: item.type || '.Arquivo'
      });
      continue;
    }

    try {
      let cleanName = sanitizeDownloadFilename(item.filename || item.name);
      if (cleanName.toLowerCase().endsWith('.html') || cleanName.toLowerCase().endsWith('.htm')) {
        cleanName = cleanName.replace(/\.html?$/i, '.mp4');
      }
      let relDir = '';
      if ((item.preserveRelativePath || item.service === 'Google Drive') && item.relativePath && (item.relativePath.includes('/') || item.relativePath.includes('\\'))) {
        const parts = item.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
        if (parts.length > 1) {
          relDir = parts.slice(0, -1).map(s => sanitizeDownloadFilename(s)).filter(Boolean).join('/');
        }
      }
      const basePrefix = folder ? (relDir ? `${folder}/${relDir}` : folder) : relDir;
      const targetFilename = basePrefix ? `${basePrefix}/${cleanName}` : cleanName;

      const dlOptions = {
        url: downloadUrl,
        filename: targetFilename,
        conflictAction: 'uniquify',
        saveAs: false
      };
      if (item.service === 'MegaUp' || downloadUrl.includes('megaup.net')) {
        dlOptions.headers = [{ name: 'Referer', value: item.url || 'https://megaup.net/' }];
      } else if (item.service === 'Vik1ngFile' || downloadUrl.includes('vik1ngfile') || downloadUrl.includes('vikingfile')) {
        dlOptions.headers = [{ name: 'Referer', value: item.url || 'https://vikingfile.com/' }];
      }

      const downloadId = await new Promise((resolve, reject) => {
        chrome.downloads.download(dlOptions, (id) => {
          if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
          else {
            if (id !== undefined && id !== null) extensionInitiatedDownloadIds.add(id);
            resolve(id);
          }
        });
      });

      downloadIds.push(downloadId);
      activeBrowserDownloads.push({
        id: downloadId,
        url: item.url || downloadUrl,
        directUrl: downloadUrl,
        name: cleanName || item.filename || item.name || 'download',
        status: 'downloading',
        progress: 0,
        speed: '',
        size: item.size || 0,
        sizeFormatted: item.sizeFormatted || (item.size ? formatBytes(item.size) : ''),
        service: item.service || 'Navegador',
        type: item.type || '.Arquivo'
      });
      startedCount++;

      // Pequena pausa (120ms) entre disparos para não acionar throttle de popups do navegador
      if (items.length > 1) {
        await new Promise(r => setTimeout(r, 120));
      }
    } catch (e) {
      console.error('Erro ao baixar item no navegador:', e);
    }
  }

  // Notificar imediatamente a aba sobre todos os itens no gerenciador
  if (tabId) {
    chrome.tabs.sendMessage(tabId, {
      action: 'DOWNLOAD_STARTED',
      itemsCount: items.length,
      engine: 'browser',
      items: activeBrowserDownloads
    }).catch(() => {});
  }

  // Monitorar downloads ativos do navegador e reportar para a aba
  if (downloadIds.length > 0 && tabId) {
    trackBrowserDownloads(downloadIds, tabId, items.length);
  } else if (tabId) {
    chrome.tabs.sendMessage(tabId, {
      action: 'DOWNLOAD_PROGRESS',
      completed: 0,
      total: items.length,
      speed: '0.0 MB/s',
      speedFormatted: '0.0 MB/s',
      isCompleted: false,
      items: activeBrowserDownloads
    }).catch(() => {});
  }

  return { success: startedCount > 0, engine: 'browser', count: startedCount };
}

// Monitoramento dos downloads em andamento no navegador para atualizar o HUD
function trackBrowserDownloads(ids, tabId, totalItems) {
  const checkInterval = setInterval(async () => {
    try {
      let completed = 0;
      let inProgress = 0;
      let totalBytesReceived = 0;

      for (const item of activeBrowserDownloads) {
        const [d] = await chrome.downloads.search({ id: item.id });
        if (!d) continue;

        if (d.state === 'complete') {
          completed++;
          item.status = 'completed';
          item.progress = 100;
          if (d.totalBytes > 0) {
            item.size = d.totalBytes;
            item.sizeFormatted = formatBytes(d.totalBytes);
          }
        } else if (d.paused) {
          item.status = 'paused';
          if (d.totalBytes > 0) {
            item.progress = Math.min(99, Math.round((d.bytesReceived / d.totalBytes) * 100));
            item.size = d.totalBytes;
            item.sizeFormatted = formatBytes(d.totalBytes);
          }
        } else if (d.state === 'in_progress') {
          inProgress++;
          totalBytesReceived += d.bytesReceived || 0;
          item.status = 'downloading';
          if (d.totalBytes > 0) {
            item.progress = Math.min(99, Math.round((d.bytesReceived / d.totalBytes) * 100));
            item.size = d.totalBytes;
            item.sizeFormatted = formatBytes(d.totalBytes);
          }
        } else if (d.state === 'interrupted') {
          item.status = 'failed';
        }
      }

      // Cálculo de velocidade dinâmica
      const now = Date.now();
      const timeDiffSec = (now - lastSpeedCheckTime) / 1000;
      if (timeDiffSec >= 0.8) {
        const bytesDiff = Math.max(0, totalBytesReceived - lastBytesTotal);
        const speedMBs = (bytesDiff / timeDiffSec) / (1024 * 1024);
        lastReportedSpeed = `${speedMBs.toFixed(1)} MB/s`;
        lastBytesTotal = totalBytesReceived;
        lastSpeedCheckTime = now;
      }

      // Atualizar velocidade nos itens individuais
      for (const item of activeBrowserDownloads) {
        if (item.status === 'downloading') {
          item.speed = lastReportedSpeed;
        } else if (item.status === 'completed' || item.status === 'paused') {
          item.speed = '';
        }
      }

      if (inProgress > 0) {
        chrome.tabs.sendMessage(tabId, {
          action: 'DOWNLOAD_PROGRESS',
          completed,
          total: totalItems,
          bytesReceived: totalBytesReceived,
          speed: lastReportedSpeed,
          speedFormatted: lastReportedSpeed,
          isCompleted: false,
          items: activeBrowserDownloads
        }).catch(() => {});
      } else {
        clearInterval(checkInterval);
        lastReportedSpeed = '0.0 MB/s';
        chrome.tabs.sendMessage(tabId, {
          action: 'DOWNLOAD_PROGRESS',
          completed,
          total: totalItems,
          speed: '0.0 MB/s',
          speedFormatted: '0.0 MB/s',
          isCompleted: (completed > 0 && completed >= totalItems),
          items: activeBrowserDownloads
        }).catch(() => {});
      }
    } catch (err) {
      clearInterval(checkInterval);
    }
  }, 800);
}

function isSupportedAutoCaptureTabUrl(href) {
  if (!href || typeof href !== 'string' || !href.startsWith('http')) return false;
  try {
    const u = new URL(href);
    const h = u.hostname.toLowerCase();
    const p = u.pathname || '';
    const isXfsFileCode = (pathStr) => /^\/(?:d\/|f\/)?(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{10,16}(?:\/|$)/i.test(pathStr);
    if ((h.includes('send.now') || h.includes('send.cm') || h.includes('sendit.cloud')) && isXfsFileCode(p)) return true;
    if (h.includes('datanodes.to') && isXfsFileCode(p)) return true;
    if (h.includes('filekeeper.net') && isXfsFileCode(p)) return true;
    if (h.includes('1fichier.com') && u.search.length > 4) return true;
    if ((h.includes('rapidgator.') || h === 'rg.to') && /\/file\/[a-z0-9]+/i.test(p)) return true;
    if (h.includes('megaup.net') && /^\/[a-z0-9_-]{4,}/i.test(p) && !/^\/(login|register|account|faq|terms|privacy|contact|support)\b/i.test(p)) return true;
    if (h.includes('mediafire.com') && /\/(file|file_premium|download)\//i.test(p)) return true;
    if (h.includes('pixeldrain.com') && /\/u\//i.test(p)) return true;
    if ((h.includes('vik1ngfile') || h.includes('vik1ngf1le') || h.includes('vikingfile')) && /\/(f|d)\//i.test(p)) return true;
    if (h.includes('filester.') && /\/d\//i.test(p)) return true;
    if ((h.includes('multiup.io') || h.includes('multiup.org')) && /\/(?:(?:fr|en)\/)?(?:(?:mirror|download|project)\/)?[a-f0-9]{32}/i.test(p)) return true;
    if (matchLearnedHosterBg(urlStr)) return true;
  } catch (e) {}
  return false;
}

const autoClosingTabIds = new Set();
const processingAutoCaptureTabs = new Set();

// Captura instantanea em abas abertas via target="_blank", redirecionamento ou JS (ex: send.now, datanodes, 1fichier)
// Fecha a aba redundante automaticamente apos enviar ao Nexus Desktop (somente quando o Nexus estiver aberto e nao for handoff manual)
async function tryAutoCaptureTab(tabId, candidateUrl, openerTabId = null) {
  if (!tabId || !candidateUrl || !isSupportedAutoCaptureTabUrl(candidateUrl)) return;
  if (autoClosingTabIds.has(tabId) || processingAutoCaptureTabs.has(tabId)) return;

  processingAutoCaptureTabs.add(tabId);
  setTimeout(() => processingAutoCaptureTabs.delete(tabId), 4000);

  try {
    const storage = await chrome.storage.local.get(['autoCaptureEnabled', 'serviceRoutingModes', 'monitoringMode']);
    if (storage.autoCaptureEnabled !== true || storage.monitoringMode === 'disabled') return;

    const svcKey = resolveCanonicalServiceKey(null, candidateUrl);
    if (!svcKey || svcKey === 'generic') return;

    const routingModes = {
      ...DEFAULT_SERVICE_ROUTING_MODES,
      ...(storage.serviceRoutingModes && typeof storage.serviceRoutingModes === 'object' ? storage.serviceRoutingModes : {})
    };
    const stage = routingModes[svcKey] || (String(svcKey).startsWith('learned:') ? 'torbox_nexus' : 'nexus_only');
    if (stage === 'disabled') return;

    // Confirma ao vivo se o Nexus Desktop esta aberto e checa handoffs em paralelo (minima latencia)
    const [bridgeCheck, handoffData] = await Promise.all([
      checkBridgeStatus(),
      fetch(`${BRIDGE_URL}/api/handoff/pending`).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    if (!bridgeCheck || !bridgeCheck.connected) return;

    // Nunca fecha abas abertas pelo proprio Nexus para verificacao manual (handoff pendente)
    const handoffs = (handoffData && Array.isArray(handoffData.handoffs)) ? handoffData.handoffs : [];
    const urlLower = candidateUrl.toLowerCase();
    const isHandoffTab = handoffs.some(h => {
      const root = String(h.host || '').toLowerCase().split('.').slice(-2).join('.');
      return root && root.length >= 4 && urlLower.includes(root);
    });
    if (isHandoffTab) return;

    // Remove fragmento (#qr etc.) da URL e gera nome inicial limpo (sem "?codigo&af=..." e sem ".html" de links Rapidgator)
    const cleanUrl = candidateUrl.split('#')[0];
    let shortCode = '';
    let exactUrlFileName = '';
    try {
      const parsedU = new URL(cleanUrl);
      if (svcKey === '1fichier' && parsedU.search) {
        shortCode = parsedU.search.replace(/^\?/, '').split('&')[0].replace(/[^a-zA-Z0-9_-]/g, '');
      } else if (svcKey === 'rapidgator') {
        const rgM = parsedU.pathname.match(/\/file\/([a-zA-Z0-9]{6,40})(?:\/([^/?#]+))?/i);
        if (rgM) {
          shortCode = rgM[1].toLowerCase();
          if (rgM[2]) {
            try { exactUrlFileName = decodeURIComponent(rgM[2]); } catch (e) { exactUrlFileName = rgM[2]; }
            exactUrlFileName = exactUrlFileName.replace(/\.html?$/i, '').trim();
          }
        }
      } else {
        shortCode = (parsedU.pathname.split('/').filter(Boolean).pop() || '').replace(/[^a-zA-Z0-9._-]/g, '');
      }
    } catch (eU) {}
    const learnedMeta = String(svcKey).startsWith('learned:') ? matchLearnedHosterBg(cleanUrl) : null;
    const svcDisplay = svcKey === 'send'
      ? 'Send'
      : (svcKey === 'datanodes'
        ? 'DataNodes'
        : (svcKey === '1fichier'
          ? '1Fichier'
          : (svcKey === 'rapidgator'
            ? 'Rapidgator'
            : (learnedMeta && learnedMeta.displayName ? learnedMeta.displayName : svcKey))));

    let openerCleanTitle = '';
    let openerRawUrl = '';
    let openerRawTitle = '';
    try {
      const tabInfoEarly = await chrome.tabs.get(tabId).catch(() => null);
      const earlyOpenerId = openerTabId || (tabInfoEarly && tabInfoEarly.openerTabId) || null;
      if (earlyOpenerId) {
        const openerTab = await chrome.tabs.get(earlyOpenerId).catch(() => null);
        if (openerTab) {
          openerRawUrl = openerTab.url || '';
          openerRawTitle = openerTab.title || '';
        }
        if (openerTab && openerTab.title) {
          let baseOpenerTitle = String(openerTab.title);
          const openerRoot = extractRootDomainBg(openerRawUrl);
          const learnedSite = openerRoot ? cachedLearnedOriginSites.find(s => s && s.domain === openerRoot) : null;
          if (learnedSite && Array.isArray(learnedSite.titleSuffixes)) {
            for (const sfx of learnedSite.titleSuffixes) {
              if (sfx && baseOpenerTitle.toLowerCase().endsWith(sfx.toLowerCase())) {
                baseOpenerTitle = baseOpenerTitle.slice(0, baseOpenerTitle.length - sfx.length).trim();
              }
            }
          }
          openerCleanTitle = baseOpenerTitle
            .replace(/\s*[\|\-–—]\s*(nswvault|nxbrew|ziperto|nsw2u|switch|rom|download|free|direct|links?|1fichier|rapidgator|send\.now|send\.cm|datanodes).*$/i, '')
            .replace(/[\\/:*?"<>|]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 85);
        }
      }
    } catch (eOp) {}

    const initialName = (exactUrlFileName && /\.[a-z0-9]{2,5}$/i.test(exactUrlFileName))
      ? exactUrlFileName
      : (openerCleanTitle
        ? `${openerCleanTitle} (${shortCode || Date.now()})`
        : `${svcDisplay}_${shortCode || Date.now()}`);

    const item = {
      url: cleanUrl,
      sourceUrl: cleanUrl,
      originalUrl: cleanUrl,
      directUrl: cleanUrl,
      downloadUrl: cleanUrl,
      originPageUrl: openerRawUrl || null,
      originPageTitle: openerRawTitle || null,
      filename: initialName,
      folderName: openerCleanTitle || null,
      service: svcDisplay,
      type: '.Arquivo',
      routingMode: stage
    };

    const capRes = await handleAutoCaptureItems([item], tabId, { preverifiedBridge: true });
    const alreadyCapturedRecently = capRes && capRes.reason === 'filtered_or_duplicate';
    if ((capRes && capRes.success) || alreadyCapturedRecently) {
      // Fecha a aba redundante apenas se houver mais de 1 aba aberta na janela
      try {
        const tabInfo = await chrome.tabs.get(tabId).catch(() => null);
        const resolvedOpenerId = openerTabId || (tabInfo && tabInfo.openerTabId) || null;
        if (tabInfo && tabInfo.windowId !== undefined) {
          const winTabs = await chrome.tabs.query({ windowId: tabInfo.windowId });
          if (winTabs && winTabs.length > 1) {
            autoClosingTabIds.add(tabId);
            setTimeout(() => autoClosingTabIds.delete(tabId), 5000);
            chrome.tabs.remove(tabId, () => {
              if (chrome.runtime.lastError) {}
            });
          }
        }
        // Notifica a aba de origem com toast discreto confirmando a captura
        if (resolvedOpenerId && capRes && capRes.success) {
          chrome.tabs.sendMessage(resolvedOpenerId, {
            action: 'SHOW_AUTO_CAPTURE_TOAST',
            count: 1,
            stage,
            sampleName: item.filename
          }).catch(() => {});
        }
      } catch (eRm) {}
    }
  } catch (err) {}
}

if (chrome.webNavigation && chrome.webNavigation.onBeforeNavigate) {
  chrome.webNavigation.onBeforeNavigate.addListener((details) => {
    if (!details || details.frameId !== 0 || !details.tabId || !details.url) return;
    if (isSupportedAutoCaptureTabUrl(details.url)) {
      tryAutoCaptureTab(details.tabId, details.url, null);
    }
  });
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!tab || !tab.id) return;
  const candidateUrl = tab.pendingUrl || tab.url || '';
  if (candidateUrl && isSupportedAutoCaptureTabUrl(candidateUrl)) {
    tryAutoCaptureTab(tab.id, candidateUrl, tab.openerTabId || null);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const candidateUrl = changeInfo.url || (tab && (tab.pendingUrl || tab.url)) || '';
  if (!candidateUrl || !isSupportedAutoCaptureTabUrl(candidateUrl)) return;
  if (changeInfo.url || changeInfo.status === 'loading' || changeInfo.status === 'complete') {
    tryAutoCaptureTab(tabId, candidateUrl, tab ? tab.openerTabId : null);
  }
});

// Listener para capturar downloads iniciados no navegador (ex: DataNodes, sites com verificacao, MegaUp)
chrome.downloads.onCreated.addListener((downloadItem) => {
  console.log('[Background onCreated] Download nativo detectado:', downloadItem.id, downloadItem.url, downloadItem.filename);

  const dlUrl = downloadItem.finalUrl || downloadItem.url || '';
  if (dlUrl && dlUrl.startsWith('http') && !extensionInitiatedDownloadIds.has(downloadItem.id)) {
    (async () => {
      try {
        const hRes = await fetch(`${BRIDGE_URL}/api/handoff/pending`);
        if (!hRes.ok) return;
        const hData = await hRes.json();
        const handoffs = (hData && Array.isArray(hData.handoffs)) ? hData.handoffs : [];

        // Envia sinal de aprendizado adaptativo quando o navegador inicia download de arquivo real a partir de um hoster
        if (downloadItem.referrer && downloadItem.referrer.startsWith('http') && (downloadItem.totalBytes > 102400 || /\.(?:zip|rar|7z|nsp|xci|nsz|pkg|iso|mp4|mkv|exe|msi|\d{3})(?:[?#]|$)/i.test(dlUrl))) {
          fetch(`${BRIDGE_URL}/api/learning/event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'browser_download',
              referrer: downloadItem.referrer,
              finalDirectUrl: dlUrl,
              success: true
            })
          }).catch(() => {});
        }

        if (handoffs.length === 0) return;

        const refLower = String(downloadItem.referrer || '').toLowerCase();
        const urlLower = dlUrl.toLowerCase();
        let activeTabUrl = '';
        try {
          const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          if (tabs && tabs[0] && tabs[0].url) activeTabUrl = tabs[0].url.toLowerCase();
        } catch (eTab) {}

        // Correspondencia estrita por dominio do handoff pendente (nunca interceptar downloads de outros sites como iloveimg.com)
        const matchedHandoff = handoffs.find(h => {
          const hHost = String(h.host || '').toLowerCase();
          if (!hHost) return false;
          const root = hHost.split('.').slice(-2).join('.');
          if (!root || root.length < 4) return false;
          return (refLower && refLower.includes(root)) ||
                 (urlLower && urlLower.includes(root)) ||
                 (activeTabUrl && activeTabUrl.includes(root));
        }) || null;

        if (!matchedHandoff) return;

        // Pausa o download nativo do navegador enquanto transfere para o Nexus Desktop
        try { await new Promise(r => chrome.downloads.pause(downloadItem.id, r)); } catch (eP) {}

        let cookieHeader = '';
        try {
          if (chrome.cookies && typeof chrome.cookies.getAll === 'function') {
            const cookieMap = new Map();
            const c1 = await chrome.cookies.getAll({ url: dlUrl }).catch(() => []);
            for (const c of (c1 || [])) cookieMap.set(c.name, c.value);
            if (downloadItem.referrer && downloadItem.referrer.startsWith('http')) {
              const c2 = await chrome.cookies.getAll({ url: downloadItem.referrer }).catch(() => []);
              for (const c of (c2 || [])) {
                if (!cookieMap.has(c.name)) cookieMap.set(c.name, c.value);
              }
            }
            cookieHeader = Array.from(cookieMap.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
          }
        } catch (eCk) {}

        let rawFilename = downloadItem.filename || '';
        if (!rawFilename) {
          try {
            const searched = await new Promise(r => chrome.downloads.search({ id: downloadItem.id }, r));
            if (searched && searched[0] && searched[0].filename) rawFilename = searched[0].filename;
          } catch (eS) {}
        }
        const baseFilename = rawFilename ? rawFilename.split(/[/\\]/).pop() : getFilenameFromUrl(dlUrl);
        const cleanName = sanitizeDownloadFilename(baseFilename) || '';

        const completeRes = await fetch(`${BRIDGE_URL}/api/handoff/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            handoffId: matchedHandoff.id,
            directUrl: dlUrl,
            filename: cleanName,
            totalBytes: downloadItem.totalBytes > 0 ? downloadItem.totalBytes : 0,
            referrer: downloadItem.referrer || activeTabUrl || matchedHandoff.targetUrl || '',
            cookieHeader,
            userAgent: navigator.userAgent || ''
          })
        });

        if (completeRes.ok) {
          const cData = await completeRes.json();
          if (cData && cData.matched) {
            console.log('[Background Handoff] Download transferido para o Nexus Desktop:', cleanName || dlUrl);
            chrome.downloads.cancel(downloadItem.id, () => {
              chrome.downloads.erase({ id: downloadItem.id }, () => {});
            });
            return;
          }
        }

        try { chrome.downloads.resume(downloadItem.id, () => {}); } catch (eR) {}
      } catch (err) {
        try { chrome.downloads.resume(downloadItem.id, () => {}); } catch (eR) {}
      }
    })();
  }

  const isMegaUp = (downloadItem.url && (downloadItem.url.includes('megaup.net') || downloadItem.url.includes('megaupdownup.org'))) ||
                   (downloadItem.referrer && (downloadItem.referrer.includes('megaup.net') || downloadItem.referrer.includes('megaupdownup.org'))) ||
                   pendingMegaUpDownloads.length > 0;

  if (isMegaUp && pendingMegaUpDownloads.length > 0) {
    const pending = pendingMegaUpDownloads.shift();
    const item = pending.item;
    const tabId = pending.tabId;

    for (const [tId, tInfo] of megaUpTabs.entries()) {
      megaUpTabs.delete(tId);
      if (tId !== tabId && tId !== (tInfo ? tInfo.originalTabId : null)) {
        try { chrome.tabs.remove(tId); } catch (e) {}
      }
    }

    const cleanName = sanitizeDownloadFilename(downloadItem.filename || item.filename || item.name) || 'arquivo.rar';

    chrome.storage.local.get(['downloadEngine', 'downloadOnlyViaExtension'], (st) => {
      const isOnlyExt = st.downloadOnlyViaExtension === true;
      const curEngine = isOnlyExt ? 'browser' : (st.downloadEngine || 'bridge');
      if (curEngine === 'bridge') {
        chrome.downloads.cancel(downloadItem.id, () => {
          chrome.downloads.erase({ id: downloadItem.id }, () => {});
        });
        const bridgeItem = {
          id: `megaup_${Date.now()}`,
          name: cleanName,
          filename: cleanName,
          url: item.url || downloadItem.url,
          directUrl: downloadItem.url,
          downloadUrl: downloadItem.url,
          size: downloadItem.totalBytes || item.size || 0,
          sizeFormatted: downloadItem.totalBytes > 0 ? formatBytes(downloadItem.totalBytes) : (item.sizeFormatted || ''),
          service: 'MegaUp',
          isHttpDirect: true,
          type: getFileType(cleanName)
        };
        fetch(`${BRIDGE_URL}/api/queue/add`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: [bridgeItem], sourceTabId: tabId })
        }).then(() => {
          if (tabId) {
            chrome.tabs.sendMessage(tabId, {
              action: 'DOWNLOAD_STARTED',
              itemsCount: 1,
              engine: 'bridge',
              items: [bridgeItem]
            }).catch(() => {});
            startBridgePolling(tabId, [bridgeItem]);
          }
        }).catch(() => {});
        return;
      }

      activeBrowserDownloads.push({
        id: downloadItem.id,
        url: item.url || downloadItem.url,
        directUrl: downloadItem.url,
        name: cleanName,
        status: 'downloading',
        progress: 0,
        speed: '',
        size: downloadItem.totalBytes || item.size || 0,
        sizeFormatted: downloadItem.totalBytes > 0 ? formatBytes(downloadItem.totalBytes) : (item.sizeFormatted || ''),
        service: 'MegaUp',
        type: getFileType(cleanName)
      });

      if (tabId) {
        chrome.tabs.sendMessage(tabId, {
          action: 'DOWNLOAD_STARTED',
          itemsCount: 1,
          engine: 'browser',
          items: activeBrowserDownloads
        }).catch(() => {});

        trackBrowserDownloads([downloadItem.id], tabId, 1);
      }
    });
  } else if (isMegaUp && pendingMegaUpDownloads.length === 0) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs && tabs[0];
      const targetTabId = (activeTab && activeTab.url && (activeTab.url.includes('megaup.net') || activeTab.url.includes('megaupdownup.org'))) ? activeTab.id : null;
      if (targetTabId) {
        const cleanName = sanitizeDownloadFilename(downloadItem.filename) || 'arquivo.rar';
        activeBrowserDownloads.push({
          id: downloadItem.id,
          url: downloadItem.url,
          directUrl: downloadItem.url,
          name: cleanName,
          status: 'downloading',
          progress: 0,
          speed: '',
          size: downloadItem.totalBytes || 0,
          sizeFormatted: downloadItem.totalBytes > 0 ? formatBytes(downloadItem.totalBytes) : '',
          service: 'MegaUp',
          type: getFileType(cleanName)
        });
        chrome.tabs.sendMessage(targetTabId, {
          action: 'DOWNLOAD_STARTED',
          itemsCount: 1,
          engine: 'browser',
          items: activeBrowserDownloads
        }).catch(() => {});
        trackBrowserDownloads([downloadItem.id], targetTabId, 1);
      }
    });
  }
});

// Pausar downloads do navegador
async function pauseDownloads(ids) {
  let targetIds = ids;
  if (!targetIds || !targetIds.length) {
    targetIds = activeBrowserDownloads.filter(i => i.status === 'downloading').map(i => i.id);
  }
  for (const id of targetIds) {
    try {
      await new Promise(res => chrome.downloads.pause(Number(id), res));
      const item = activeBrowserDownloads.find(i => String(i.id) === String(id));
      if (item) item.status = 'paused';
    } catch (e) {}
  }
  return { success: true, items: activeBrowserDownloads };
}

// Retomar downloads do navegador
async function resumeDownloads(ids) {
  let targetIds = ids;
  if (!targetIds || !targetIds.length) {
    targetIds = activeBrowserDownloads.filter(i => i.status === 'paused').map(i => i.id);
  }
  for (const id of targetIds) {
    try {
      await new Promise(res => chrome.downloads.resume(Number(id), res));
      const item = activeBrowserDownloads.find(i => String(i.id) === String(id));
      if (item) item.status = 'downloading';
    } catch (e) {}
  }
  return { success: true, items: activeBrowserDownloads };
}

// Reiniciar downloads
async function restartDownloads(items, tabId) {
  return await dispatchDownload(items, tabId);
}

// Abrir pasta de downloads
async function openDownloadFolder() {
  const storage = await chrome.storage.local.get(['downloadOnlyViaExtension', 'downloadEngine']);
  const isExtensionOnly = storage.downloadOnlyViaExtension === true || storage.downloadEngine === 'browser';

  if (!isExtensionOnly) {
    try {
      const res = await fetch(`${BRIDGE_URL}/api/open-download-dir`, { method: 'POST' });
      if (res.ok) return { success: true };
    } catch (e) {}
  }

  // No navegador, abre a pasta nativa do Windows Explorer ou página de downloads
  try {
    if (chrome.downloads && typeof chrome.downloads.showDefaultFolder === 'function') {
      chrome.downloads.showDefaultFolder();
      return { success: true };
    }
  } catch (e) {}

  chrome.tabs.create({ url: 'chrome://downloads' });
  return { success: true };
}

// Polling de status para abas com HUD ativo
async function getDownloadProgress() {
  const storage = await chrome.storage.local.get(['downloadOnlyViaExtension', 'downloadEngine']);
  const isExtensionOnly = storage.downloadOnlyViaExtension === true || storage.downloadEngine === 'browser';

  if (!isExtensionOnly) {
    try {
      const res = await fetch(`${BRIDGE_URL}/api/status`);
      if (res.ok) {
        const data = await res.json();
        return { connected: true, data };
      }
    } catch (e) {}
  }

  const completed = activeBrowserDownloads.filter(i => i.status === 'completed').length;
  const downloading = activeBrowserDownloads.filter(i => i.status === 'downloading').length;
  const isFinished = activeBrowserDownloads.length > 0 && downloading === 0;

  return {
    connected: false,
    total: activeBrowserDownloads.length,
    completed,
    downloading,
    speedFormatted: lastReportedSpeed,
    isCompleted: isFinished,
    items: activeBrowserDownloads
  };
}

// Limpar lista de concluídos - ESTRITAMENTE LOCAL NA EXTENSÃO (NÃO APAGA DO PORTABLE)
async function clearCompletedDownloads() {
  activeBrowserDownloads = activeBrowserDownloads.filter(item => item.status !== 'completed' && item.status !== 'failed');
  return { success: true, remaining: activeBrowserDownloads };
}

// Cancelar downloads do navegador - ESTRITAMENTE LOCAL NA EXTENSÃO
async function cancelActiveDownloads(ids) {
  let targetItems = activeBrowserDownloads.filter(i => i.status === 'downloading' || i.status === 'paused');
  if (ids && ids.length) {
    const set = new Set(ids.map(String));
    targetItems = targetItems.filter(i => set.has(String(i.id)));
  }
  for (const item of targetItems) {
    try {
      await new Promise(resolve => chrome.downloads.cancel(Number(item.id), resolve));
    } catch (e) {}
    item.status = 'failed';
  }

  lastReportedSpeed = '0.0 MB/s';
  return { success: true, items: activeBrowserDownloads };
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Utilitários de Nomes e Tipos
function getFilenameFromUrl(url) {
  try {
    const cleanUrl = url.split('?')[0];
    const parts = cleanUrl.split('/');
    return decodeURIComponent(parts[parts.length - 1]) || 'download';
  } catch (e) {
    return 'download';
  }
}

function getFileType(url) {
  const lower = url.toLowerCase();
  if (lower.match(/\.(mp4|mkv|avi|mov|wmv|webm|flv|m4v)/)) return '.Vídeo';
  if (lower.match(/\.rar/)) return '.Rar';
  if (lower.match(/\.zip/)) return '.Zip';
  if (lower.match(/\.7z/)) return '.7z';
  if (lower.match(/\.pkg(?:[?#]|$)/)) return '.Pkg';
  if (lower.match(/\.(tar|gz|bz2|xz|iso)/)) return '.Arquivo';
  if (lower.match(/\.(jpg|jpeg|png|gif|webp|bmp|svg)/)) return '.Foto';
  if (lower.match(/\.(torrent|magnet)/)) return '.Torrents';
  if (lower.match(/\.(mp3|wav|flac|aac|ogg|m4a)/)) return '.Áudio';
  return '.Arquivo';
}
