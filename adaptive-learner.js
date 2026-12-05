// Nexus Downloader - Motor de Aprendizado Adaptativo de Sites e Hosters
// Aprende continuamente os portais visitados, padroes de links, seletores, limpeza de titulos,
// novos dominios de hosters, dominios CDN e ranking real de velocidade/sucesso (Direto vs Torbox).

const fs = require('fs');
const path = require('path');

const MEMORY_FILENAME = 'nexus-adaptive-memory.json';

const NEVER_LEARN_AS_HOSTER = new Set([
  'localhost',
  '127.0.0.1',
  'google.com',
  'googleapis.com',
  'gstatic.com',
  'youtube.com',
  'youtu.be',
  'github.com',
  'githubusercontent.com',
  'microsoft.com',
  'live.com',
  'office.com',
  'apple.com',
  'cloudflare.com',
  'challenges.cloudflare.com',
  'torbox.app',
  'discord.com',
  'discordapp.com',
  'reddit.com',
  'redd.it',
  'twitter.com',
  'x.com',
  'facebook.com',
  'instagram.com',
  'tiktok.com',
  'twitch.tv',
  'wikipedia.org',
  'amazon.com',
  'netflix.com',
  'steam.com',
  'steampowered.com',
  'playstation.com',
  'nintendo.com'
]);

const NON_FILE_PATH_WORDS = /^\/(?:login|signin|signup|register|logout|account|profile|settings|faq|help|support|contact|about|terms|tos|privacy|dmca|abuse|copyright|pricing|plans|premium|upgrade|affiliates?|earn|resellers?|news|blog|forum|forums|category|categories|tag|tags|search|page|wp-admin|wp-login|wp-content|wp-includes|assets|static|css|js|img|images|fonts|cdn-cgi|api)(?:\/|$|\?)/i;

let memoryFilePath = null;
let learningEnabledGetter = () => true;
let saveTimer = null;

let memory = {
  schemaVersion: 1,
  version: 1,
  updatedAt: new Date().toISOString(),
  totalAnalyzedDownloads: 0,
  totalCapturesRecorded: 0,
  originSites: {},
  hosters: {},
  resolvedUrls: {}
};

function extractRootDomain(hostnameOrUrl) {
  if (!hostnameOrUrl || typeof hostnameOrUrl !== 'string') return '';
  let host = hostnameOrUrl.trim().toLowerCase();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch (e) {
      return '';
    }
  }
  host = host.replace(/^www\./i, '').replace(/:\d+$/, '');
  if (!host || !host.includes('.')) return '';
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const twoPartTlds = new Set(['co.uk', 'org.uk', 'com.br', 'net.br', 'org.br', 'co.jp', 'com.au', 'co.nz', 'com.mx']);
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (twoPartTlds.has(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

function isBlockedHosterDomain(domain) {
  if (!domain) return true;
  if (NEVER_LEARN_AS_HOSTER.has(domain)) return true;
  for (const blocked of NEVER_LEARN_AS_HOSTER) {
    if (domain === blocked || domain.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

function formatHosterDisplayName(domain, hintName = '') {
  if (hintName && typeof hintName === 'string') {
    const clean = hintName.trim();
    if (clean && !/^(generic|web|extension|directlink|desconhecido|download\s*direto|sites?\s*gen)/i.test(clean)) {
      return clean;
    }
  }
  const base = String(domain || '').split('.')[0] || 'Hoster';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function inferUrlPatternFromSample(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  try {
    const u = new URL(urlStr.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const p = u.pathname || '/';
    const s = u.search || '';
    if (NON_FILE_PATH_WORDS.test(p)) return null;

    // 1. Padrao arquivo direto com extensao conhecida
    if (/\.(?:zip|rar|7z|nsp|xci|nsz|pkg|iso|tar|gz|bz2|xz|apk|dmg|exe|msi|mp4|mkv|avi|\d{3})(?:[?#]|$)/i.test(p)) {
      return 'direct_archive';
    }

    // 2. Padrao prefixo estruturado (/f/CODE, /d/CODE, /v/CODE, /u/CODE, /file/CODE, /download/CODE, /s/CODE, /view/CODE)
    const prefMatch = p.match(/^\/(f|d|v|u|s|dl|file|files|download|view|mirror|folder)\/([a-zA-Z0-9_-]{4,})(?:\/|$)/i);
    if (prefMatch) {
      return `prefix:${prefMatch[1].toLowerCase()}`;
    }

    // 3. Padrao XFileSharing (ex: /56yj14akabd6 ou /pspeys4tgdrt — 10 a 16 alfanumericos com letras e digitos)
    if (/^\/(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{10,16}(?:\/|\.html?)?$/i.test(p)) {
      return 'xfs_code';
    }

    // 4. Padrao slug curto na raiz com letras + digitos ou sufixo de arquivo (6 a 24 chars, ex: /abc123XYZ)
    if (/^\/(?=[a-zA-Z0-9_-]*\d)(?=[a-zA-Z0-9_-]*[a-zA-Z])[a-zA-Z0-9_-]{6,24}(?:\/[^/?#]+\.[a-z0-9]{2,5})?$/i.test(p)) {
      return 'root_code';
    }

    // 5. Padrao query code na raiz (ex: 1fichier.com/?4c1abbgs62felxgajyl0)
    if ((p === '/' || p === '') && /^\?[a-zA-Z0-9_-]{6,40}(?:&|$)/.test(s)) {
      return 'query_code';
    }

    return null;
  } catch (e) {
    return null;
  }
}

function scheduleSave() {
  if (!memoryFilePath) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveMemoryNow();
  }, 1200);
}

function saveMemoryNow() {
  if (!memoryFilePath) return;
  try {
    memory.updatedAt = new Date().toISOString();
    const dir = path.dirname(memoryFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(memoryFilePath, JSON.stringify(memory, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Adaptive Learner] Aviso ao salvar memoria adaptativa:', err.message);
  }
}

function bumpVersion() {
  memory.version = (memory.version || 1) + 1;
  scheduleSave();
}

function ensureHosterEntry(domain, displayName = '') {
  if (!domain || isBlockedHosterDomain(domain)) return null;
  if (!memory.hosters[domain]) {
    memory.hosters[domain] = {
      domain,
      displayName: formatHosterDisplayName(domain, displayName),
      patterns: [],
      cdnDomains: [],
      sampleCount: 0,
      confirmedFileHost: false,
      torboxSuccess: 0,
      torboxFail: 0,
      torboxAvgSpeedMBs: 0,
      torboxRateLimitedAt: 0,
      directSuccess: 0,
      directFail: 0,
      directAvgSpeedMBs: 0,
      mirrorAppearances: 0,
      lastSeenAt: Date.now()
    };
    bumpVersion();
  } else if (displayName && (!memory.hosters[domain].displayName || memory.hosters[domain].displayName.toLowerCase() === domain.split('.')[0])) {
    memory.hosters[domain].displayName = formatHosterDisplayName(domain, displayName);
  }
  memory.hosters[domain].lastSeenAt = Date.now();
  return memory.hosters[domain];
}

function ensureOriginSiteEntry(domain) {
  if (!domain || !domain.includes('.') || domain === 'localhost' || domain === '127.0.0.1') return null;
  if (!memory.originSites[domain]) {
    memory.originSites[domain] = {
      domain,
      captureCount: 0,
      confirmedDownloads: 0,
      hosterCounts: {},
      observedTitleTails: {},
      titleSuffixes: [],
      selectorHints: [],
      lastSeenAt: Date.now()
    };
    bumpVersion();
  }
  memory.originSites[domain].lastSeenAt = Date.now();
  return memory.originSites[domain];
}

function learnHosterUrlSample(urlStr, hintName = '', options = {}) {
  if (!learningEnabledGetter()) return null;
  if (!urlStr || typeof urlStr !== 'string' || !urlStr.startsWith('http')) return null;

  const domain = extractRootDomain(urlStr);
  if (!domain || isBlockedHosterDomain(domain)) return null;

  // Evita classificar um portal de origem (onde o usuario apenas clica em links externos) como hoster de arquivos,
  // a menos que esteja confirmado por espelho MultiUp ou download concluido.
  const existingOrigin = memory.originSites[domain];
  if (existingOrigin && existingOrigin.captureCount >= 2 && !options.confirmedHoster && (!memory.hosters[domain] || !memory.hosters[domain].confirmedFileHost)) {
    return null;
  }

  const pattern = inferUrlPatternFromSample(urlStr);
  if (!pattern && !options.confirmedHoster) return null;

  const entry = ensureHosterEntry(domain, hintName);
  if (!entry) return null;

  entry.sampleCount = (entry.sampleCount || 0) + 1;
  if (options.fromMirrorHub) {
    entry.mirrorAppearances = (entry.mirrorAppearances || 0) + 1;
    entry.confirmedFileHost = true;
  }
  if (options.confirmedHoster) {
    entry.confirmedFileHost = true;
  }
  if (pattern && !entry.patterns.includes(pattern)) {
    entry.patterns.push(pattern);
    if (entry.patterns.length > 8) entry.patterns = entry.patterns.slice(-8);
    bumpVersion();
  } else {
    scheduleSave();
  }
  return entry;
}

function recordCaptureEvent({ itemUrl, originPageUrl, originTitle, selectorHint, service }) {
  if (!learningEnabledGetter()) return;
  memory.totalCapturesRecorded = (memory.totalCapturesRecorded || 0) + 1;

  const hosterDomain = extractRootDomain(itemUrl);
  const originDomain = extractRootDomain(originPageUrl);

  if (itemUrl) {
    learnHosterUrlSample(itemUrl, service || '', {
      confirmedHoster: !!(originDomain && hosterDomain && originDomain !== hosterDomain)
    });
  }

  if (originDomain && originDomain !== hosterDomain) {
    const site = ensureOriginSiteEntry(originDomain);
    if (site) {
      site.captureCount = (site.captureCount || 0) + 1;
      if (hosterDomain) {
        site.hosterCounts[hosterDomain] = (site.hosterCounts[hosterDomain] || 0) + 1;
      }
      if (selectorHint && typeof selectorHint === 'string') {
        const cleanSel = selectorHint.trim().slice(0, 80);
        if (cleanSel && !site.selectorHints.includes(cleanSel)) {
          site.selectorHints.push(cleanSel);
          if (site.selectorHints.length > 10) site.selectorHints = site.selectorHints.slice(-10);
          bumpVersion();
        }
      }
      if (originTitle && typeof originTitle === 'string') {
        const tailMatch = originTitle.trim().match(/\s*([-|–—•:])\s*([^-|–—•:]{2,36})$/);
        if (tailMatch && tailMatch[2]) {
          const candidateSuffix = `${tailMatch[1]} ${tailMatch[2].trim()}`;
          site.observedTitleTails = site.observedTitleTails || {};
          site.observedTitleTails[candidateSuffix] = (site.observedTitleTails[candidateSuffix] || 0) + 1;
          if (site.observedTitleTails[candidateSuffix] >= 2 && !site.titleSuffixes.includes(candidateSuffix)) {
            site.titleSuffixes.push(candidateSuffix);
            if (site.titleSuffixes.length > 6) site.titleSuffixes = site.titleSuffixes.slice(-6);
            bumpVersion();
          }
        }
      }
      scheduleSave();
    }
  }
}

function normalizeUrlCacheKey(urlStr) {
  if (!urlStr || typeof urlStr !== 'string' || !urlStr.startsWith('http')) return '';
  return urlStr.trim().split('#')[0];
}

function lookupResolvedUrlMeta(urlStr) {
  if (!learningEnabledGetter() || !urlStr) return null;
  const key = normalizeUrlCacheKey(urlStr);
  if (!key || !memory.resolvedUrls || !memory.resolvedUrls[key]) return null;
  return memory.resolvedUrls[key];
}

function recordFilenameResolved({ item, resolvedName, resolvedSize = 0 }) {
  if (!learningEnabledGetter() || !item || !resolvedName) return;
  const cleanName = String(resolvedName).trim();
  if (!cleanName) return;

  const srcUrl = normalizeUrlCacheKey(item.originalUrl || item.sourceUrl || item.sendUrl || item.url || '');
  if (srcUrl) {
    memory.resolvedUrls = memory.resolvedUrls || {};
    const prev = memory.resolvedUrls[srcUrl] || {};
    memory.resolvedUrls[srcUrl] = {
      name: cleanName,
      size: resolvedSize > 0 ? resolvedSize : (item.size > 0 ? item.size : (prev.size || 0)),
      updatedAt: Date.now()
    };
    const keys = Object.keys(memory.resolvedUrls);
    if (keys.length > 400) {
      keys
        .sort((a, b) => (memory.resolvedUrls[a].updatedAt || 0) - (memory.resolvedUrls[b].updatedAt || 0))
        .slice(0, keys.length - 400)
        .forEach(k => { delete memory.resolvedUrls[k]; });
    }
  }

  const originDomain = extractRootDomain(item.originPageUrl || item.referer || '');
  const itemDomain = extractRootDomain(srcUrl);
  if (originDomain && originDomain !== itemDomain && memory.originSites[originDomain]) {
    memory.originSites[originDomain].lastResolvedSample = cleanName.slice(0, 120);
  }
  scheduleSave();
}

function updateRollingAverage(oldAvg, countAfterIncrement, newSample) {
  if (!newSample || newSample <= 0 || isNaN(newSample)) return oldAvg || 0;
  if (!oldAvg || oldAvg <= 0 || countAfterIncrement <= 1) return parseFloat(newSample.toFixed(2));
  const weight = Math.min(countAfterIncrement, 10);
  const next = ((oldAvg * (weight - 1)) + newSample) / weight;
  return parseFloat(next.toFixed(2));
}

function recordDownloadOutcome({ item, success, usedTorbox = false, speedMBs = 0, finalDirectUrl = '', isRateLimited = false }) {
  if (!learningEnabledGetter() || !item) return;

  memory.totalAnalyzedDownloads = (memory.totalAnalyzedDownloads || 0) + 1;

  const srcUrl = item.originalUrl || item.sourceUrl || item.sendUrl || item.mediafireUrl || item.bunkrPageUrl || item.url || '';
  const hosterDomain = extractRootDomain(srcUrl);
  const originDomain = extractRootDomain(item.originPageUrl || '');

  if (originDomain && originDomain !== hosterDomain && success) {
    const site = ensureOriginSiteEntry(originDomain);
    if (site) {
      site.confirmedDownloads = (site.confirmedDownloads || 0) + 1;
    }
  }

  if (hosterDomain && !isBlockedHosterDomain(hosterDomain)) {
    const entry = ensureHosterEntry(hosterDomain, item.service || '');
    if (entry) {
      if (success) {
        entry.confirmedFileHost = true;
        learnHosterUrlSample(srcUrl, item.service || '', { confirmedHoster: true });
        if (usedTorbox) {
          entry.torboxSuccess = (entry.torboxSuccess || 0) + 1;
          entry.torboxAvgSpeedMBs = updateRollingAverage(entry.torboxAvgSpeedMBs, entry.torboxSuccess, speedMBs);
          entry.torboxRateLimitedAt = 0;
        } else {
          entry.directSuccess = (entry.directSuccess || 0) + 1;
          entry.directAvgSpeedMBs = updateRollingAverage(entry.directAvgSpeedMBs, entry.directSuccess, speedMBs);
        }

        if (finalDirectUrl && finalDirectUrl.startsWith('http')) {
          const cdnDomain = extractRootDomain(finalDirectUrl);
          if (cdnDomain && cdnDomain !== hosterDomain && cdnDomain !== 'torbox.app' && !cdnDomain.includes('tb-cdn')) {
            if (!entry.cdnDomains.includes(cdnDomain)) {
              entry.cdnDomains.push(cdnDomain);
              if (entry.cdnDomains.length > 8) entry.cdnDomains = entry.cdnDomains.slice(-8);
              bumpVersion();
            }
          }
        }
      } else {
        if (usedTorbox) {
          entry.torboxFail = (entry.torboxFail || 0) + 1;
          if (isRateLimited) {
            entry.torboxRateLimitedAt = Date.now();
          }
        } else {
          entry.directFail = (entry.directFail || 0) + 1;
        }
      }
      scheduleSave();
    }
  }
}

function getLearnedHosterScoreBonus(hostOrUrl, useTorbox = false) {
  if (!learningEnabledGetter() || !hostOrUrl) return 0;
  const domain = extractRootDomain(hostOrUrl);
  if (!domain || !memory.hosters[domain]) return 0;

  const h = memory.hosters[domain];
  let bonus = 0;

  if (useTorbox) {
    // Se atingiu limite diario 429 ou hoster offline no Torbox nas ultimas 2 horas, penaliza fortemente para priorizar outro espelho
    if (h.torboxRateLimitedAt && (Date.now() - h.torboxRateLimitedAt < 2 * 3600 * 1000)) {
      bonus -= 500;
    }
    const ok = h.torboxSuccess || 0;
    const fail = h.torboxFail || 0;
    const total = ok + fail;
    if (total > 0) {
      const rate = ok / total;
      bonus += Math.round((rate - 0.5) * 220);
      if (ok === 0 && fail >= 2) bonus -= 220;
    }
    if (h.torboxAvgSpeedMBs > 0) {
      bonus += Math.min(120, Math.round(h.torboxAvgSpeedMBs * 2.5));
    }
  } else {
    const ok = h.directSuccess || 0;
    const fail = h.directFail || 0;
    const total = ok + fail;
    if (total > 0) {
      const rate = ok / total;
      bonus += Math.round((rate - 0.5) * 220);
      if (ok === 0 && fail >= 2) bonus -= 220;
    }
    if (h.directAvgSpeedMBs > 0) {
      bonus += Math.min(120, Math.round(h.directAvgSpeedMBs * 2.5));
    }
  }

  return Math.max(-600, Math.min(350, bonus));
}

function isLearnedHosterUrl(urlStr) {
  if (!learningEnabledGetter() || !urlStr || typeof urlStr !== 'string') return false;
  const domain = extractRootDomain(urlStr);
  if (!domain || !memory.hosters[domain]) return false;
  const h = memory.hosters[domain];
  if (!h.confirmedFileHost && (h.torboxSuccess || 0) + (h.directSuccess || 0) < 1) return false;

  const samplePattern = inferUrlPatternFromSample(urlStr);
  if (!samplePattern) return false;
  if (h.patterns && h.patterns.length > 0) {
    return h.patterns.includes(samplePattern) || samplePattern === 'direct_archive';
  }
  return true;
}

function getLearnedProfileForExtension() {
  const hostersList = Object.values(memory.hosters)
    .filter(h => h && (h.confirmedFileHost || ((h.torboxSuccess || 0) + (h.directSuccess || 0) > 0)) && Array.isArray(h.patterns) && h.patterns.length > 0)
    .sort((a, b) => ((b.torboxSuccess || 0) + (b.directSuccess || 0) + (b.sampleCount || 0)) - ((a.torboxSuccess || 0) + (a.directSuccess || 0) + (a.sampleCount || 0)))
    .slice(0, 150)
    .map(h => ({
      domain: h.domain,
      displayName: h.displayName || formatHosterDisplayName(h.domain),
      patterns: h.patterns,
      cdnDomains: h.cdnDomains || [],
      torboxScore: (h.torboxSuccess || 0) - (h.torboxFail || 0),
      directScore: (h.directSuccess || 0) - (h.directFail || 0)
    }));

  const originSitesList = Object.values(memory.originSites)
    .filter(s => s && ((s.captureCount || 0) >= 1 || (s.confirmedDownloads || 0) >= 1))
    .sort((a, b) => ((b.confirmedDownloads || 0) * 3 + (b.captureCount || 0)) - ((a.confirmedDownloads || 0) * 3 + (a.captureCount || 0)))
    .slice(0, 100)
    .map(s => ({
      domain: s.domain,
      captureCount: s.captureCount || 0,
      confirmedDownloads: s.confirmedDownloads || 0,
      titleSuffixes: s.titleSuffixes || [],
      selectorHints: s.selectorHints || [],
      topHosters: Object.entries(s.hosterCounts || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([d]) => d)
    }));

  return {
    enabled: learningEnabledGetter(),
    version: memory.version || 1,
    updatedAt: memory.updatedAt,
    stats: getAdaptiveSummaryStats(),
    learnedHosters: hostersList,
    learnedOriginSites: originSitesList
  };
}

function getAdaptiveSummaryStats() {
  const allHosters = Object.values(memory.hosters || {});
  const confirmedHosters = allHosters.filter(h => h && (h.confirmedFileHost || ((h.torboxSuccess || 0) + (h.directSuccess || 0) > 0)));
  const allSites = Object.values(memory.originSites || {});

  const topHosters = confirmedHosters
    .sort((a, b) => ((b.torboxSuccess || 0) + (b.directSuccess || 0) + (b.sampleCount || 0)) - ((a.torboxSuccess || 0) + (a.directSuccess || 0) + (a.sampleCount || 0)))
    .slice(0, 8)
    .map(h => ({
      domain: h.domain,
      displayName: h.displayName || formatHosterDisplayName(h.domain),
      downloads: (h.torboxSuccess || 0) + (h.directSuccess || 0),
      avgSpeedMBs: Math.max(h.torboxAvgSpeedMBs || 0, h.directAvgSpeedMBs || 0)
    }));

  const topOriginSites = allSites
    .sort((a, b) => ((b.confirmedDownloads || 0) * 2 + (b.captureCount || 0)) - ((a.confirmedDownloads || 0) * 2 + (a.captureCount || 0)))
    .slice(0, 8)
    .map(s => ({
      domain: s.domain,
      captures: s.captureCount || 0,
      downloads: s.confirmedDownloads || 0
    }));

  return {
    enabled: learningEnabledGetter(),
    version: memory.version || 1,
    originSitesCount: allSites.length,
    confirmedHostersCount: confirmedHosters.length,
    totalAnalyzedDownloads: memory.totalAnalyzedDownloads || 0,
    totalCapturesRecorded: memory.totalCapturesRecorded || 0,
    topHosters,
    topOriginSites
  };
}

function bootstrapFromTelemetryLogs(telemetryDir) {
  if (!telemetryDir || !fs.existsSync(telemetryDir)) return;
  try {
    const files = fs.readdirSync(telemetryDir)
      .filter(f => f.startsWith('nexus_telemetry_') && f.endsWith('.json'))
      .sort()
      .slice(-10);

    let imported = 0;
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(telemetryDir, file), 'utf-8');
        const records = JSON.parse(raw);
        if (!Array.isArray(records)) continue;
        for (const rec of records) {
          if (!rec || !rec.originalUrl || !String(rec.originalUrl).startsWith('http')) continue;
          const usedTorbox = String(rec.route || '').toLowerCase().includes('torbox');
          const ok = rec.status === 'success';
          recordDownloadOutcome({
            item: {
              originalUrl: rec.originalUrl,
              url: rec.originalUrl,
              service: rec.service || ''
            },
            success: ok,
            usedTorbox,
            speedMBs: rec.avgSpeedMBs || 0
          });
          imported++;
        }
      } catch (eFile) {}
    }
    if (imported > 0) {
      console.log(`[Adaptive Learner] Memoria inicial enriquecida com ${imported} registros historicos de telemetria.`);
      saveMemoryNow();
    }
  } catch (err) {
    console.warn('[Adaptive Learner] Aviso ao importar historico de telemetria:', err.message);
  }
}

function initAdaptiveLearner(userDataPath, options = {}) {
  if (typeof options.isEnabled === 'function') {
    learningEnabledGetter = options.isEnabled;
  }
  memoryFilePath = path.join(userDataPath, MEMORY_FILENAME);

  let loadedExisting = false;
  if (fs.existsSync(memoryFilePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(memoryFilePath, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        memory = {
          ...memory,
          ...parsed,
          originSites: parsed.originSites && typeof parsed.originSites === 'object' ? parsed.originSites : {},
          hosters: parsed.hosters && typeof parsed.hosters === 'object' ? parsed.hosters : {},
          resolvedUrls: parsed.resolvedUrls && typeof parsed.resolvedUrls === 'object' ? parsed.resolvedUrls : {}
        };
        loadedExisting = Object.keys(memory.hosters).length > 0 || Object.keys(memory.originSites).length > 0;
      }
    } catch (err) {
      console.warn('[Adaptive Learner] Arquivo de memoria corrompido, recriando base limpa:', err.message);
    }
  }

  if (!loadedExisting && options.telemetryDir) {
    bootstrapFromTelemetryLogs(options.telemetryDir);
  } else {
    saveMemoryNow();
  }

  console.log(`[Adaptive Learner] Motor de aprendizado ativo (${Object.keys(memory.originSites).length} sites, ${Object.keys(memory.hosters).length} hosters).`);
  return getAdaptiveSummaryStats();
}

function clearAdaptiveMemory() {
  memory = {
    schemaVersion: 1,
    version: (memory.version || 1) + 1,
    updatedAt: new Date().toISOString(),
    totalAnalyzedDownloads: 0,
    totalCapturesRecorded: 0,
    originSites: {},
    hosters: {},
    resolvedUrls: {}
  };
  saveMemoryNow();
  return getAdaptiveSummaryStats();
}

function getLearningVersion() {
  return memory.version || 1;
}

module.exports = {
  initAdaptiveLearner,
  clearAdaptiveMemory,
  learnHosterUrlSample,
  recordCaptureEvent,
  recordFilenameResolved,
  lookupResolvedUrlMeta,
  recordDownloadOutcome,
  getLearnedHosterScoreBonus,
  isLearnedHosterUrl,
  getLearnedProfileForExtension,
  getAdaptiveSummaryStats,
  getLearningVersion,
  extractRootDomain,
  inferUrlPatternFromSample
};
