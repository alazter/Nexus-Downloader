const https = require('https');
const http = require('http');

/**
 * Verifica se a URL ou string é compatível com o Torbox (Magnet Link, Torrent ou Hoster)
 */
function isTorboxUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const lower = urlStr.trim().toLowerCase();
  
  if (lower.startsWith('magnet:?')) return true;
  if (lower.endsWith('.torrent')) return true;
  
  const magnetDomains = ['mgnet.me', 'shortmagnet', 'magnetat', 'torrage', 'btcache', 'itorrents'];
  if (magnetDomains.some(d => lower.includes(d))) return true;

  const cleanHash = lower.replace(/[^a-z0-9]/g, '');
  if (/^[a-f0-9]{40}$/.test(cleanHash) || /^[a-z2-7]{32}$/.test(cleanHash)) return true;

  const hosterDomains = [
    'rapidgator', 'rg.to', '1fichier', 'mega.nz', 'mega.co.nz', 'turbobit', 'ddownload',
    'katfile', 'nitroflare', 'filefactory', 'uptobox', 'drop.download', 'filestore',
    'clicknupload', 'hexupload', 'filedot', 'rosefile', 'fikper', 'send.cm', 'send.now', 'sendit.cloud',
    'datanodes.to', 'filekeeper.net'
  ];

  return hosterDomains.some(d => lower.includes(d));
}

/**
 * Formata bytes para exibição legível
 */
function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Verifica se um nome de torrent/job é um nome genérico de scraper/debrid (ex: Torrentio, Stremio)
 */
function isGenericScraperName(name) {
  if (!name || typeof name !== 'string') return true;
  const n = name.trim().toLowerCase();
  if (n === '' || n === 'torrentio' || n === 'stremio' || n === 'debrid' || n === 'torbox' || n === 'unknown') return true;
  if (/^torrentio\s*\d*(p|k)?$/i.test(n)) return true;
  if (/^stremio\s*\d*(p|k)?$/i.test(n)) return true;
  if (/^debrid\s*\d*(p|k)?$/i.test(n)) return true;
  return false;
}

/**
 * Extrai o nome real do lançamento ignorando nomes genéricos do scraper (Torrentio/Stremio)
 */
function extractRealReleaseName(rawName, magnetUrl, fileList) {
  if (!isGenericScraperName(rawName)) return rawName.trim();

  // 1. Tenta extrair o parâmetro dn= do magnet link
  if (magnetUrl && typeof magnetUrl === 'string') {
    const dnMatch = magnetUrl.match(/[?&]dn=([^&]+)/i);
    if (dnMatch && dnMatch[1]) {
      try {
        const decoded = decodeURIComponent(dnMatch[1].replace(/\+/g, ' ')).trim();
        if (decoded && !isGenericScraperName(decoded)) {
          return decoded;
        }
      } catch (e) {}
    }
  }

  // 2. Tenta extrair o nome do primeiro arquivo relevante na lista de arquivos do torrent
  if (fileList && Array.isArray(fileList) && fileList.length > 0) {
    for (const f of fileList) {
      const fName = f.name ? f.name.split(/[/\\]/).pop() : '';
      if (fName && !isGenericScraperName(fName)) {
        const cleanFname = fName.replace(/\.[a-zA-Z0-9]{2,4}$/, '');
        if (cleanFname && !isGenericScraperName(cleanFname)) {
          return cleanFname.trim();
        }
      }
    }
  }

  return rawName || 'Download';
}

/**
 * Extrai o nome limpo da série/anime removendo numerações de episódios e tags para agrupar em pasta única
 */
function extractCleanShowName(title) {
  if (!title || typeof title !== 'string') return title;

  let s = title.trim();

  // Remove a extensão se presente
  s = s.replace(/\.[a-zA-Z0-9]{2,4}$/i, '');

  // Se começar com grupo de release entre colchetes (ex: [Erai-raws], [SubsPlease]), remove
  s = s.replace(/^\[[^\]]+\]\s*/i, '');

  // Remove colchetes e parênteses informativos do final (ex: [1080p], [Multiple Subtitle], [3F69C3A9], [v0], (1080p))
  s = s.replace(/(\[[^\]]+\]|\([^)]+\))\s*/gi, '');

  // Remove numeração de episódios e sufixos no final
  // Ex: " - 01", " - 12 END", " - 05 v2", " S01E02", " E1085", ".S03E01"
  s = s.replace(/\s*-\s*\d+(\s*END|\s*v\d+)?\s*$/i, '');
  s = s.replace(/[\s._]+[Ss]\d+[Ee]\d+.*$/i, '');
  s = s.replace(/[\s._]+[Ee]\d+.*$/i, '');
  s = s.replace(/\s+-\s+\d+.*$/i, '');

  // Substitui pontos e underscores por espaços se o nome estiver no formato dot-separated
  if (s.includes('.') && !s.includes(' ')) {
    s = s.replace(/\./g, ' ');
  }

  s = s.replace(/[-_\s]+$/, '').replace(/^[-_\s]+/, '').trim();

  return s || title;
}

/**
 * Verifica de forma rigorosa se um item (Torrent ou WebDL) ja esta REALMENTE pronto/cached no Torbox.
 * NUNCA considera pronto apenas por progress=100% ou "uploading", pois o Torbox ainda finaliza o arquivo
 * no armazenamento antes de liberar o link CDN (evita HTTP 500 prematuro).
 */
function isTorboxItemReady(item) {
  if (!item || typeof item !== 'object') return false;
  const stateLower = String(item.download_state || '').toLowerCase().trim();

  if (stateLower.includes('error') || stateLower.includes('failed') || stateLower.includes('cancelled') || stateLower === 'expired') {
    return false;
  }

  // Estados explicitamente ainda em andamento / finalizacao no servidor do Torbox
  const isStillFinalizing =
    stateLower.includes('downloading') ||
    stateLower.includes('queued') ||
    stateLower.includes('meta') ||
    stateLower.includes('checking') ||
    stateLower.includes('processing') ||
    stateLower.includes('uploading') ||
    stateLower.includes('caching') ||
    stateLower.includes('waiting');

  if (item.cached === true && item.download_present !== false) return true;
  if (item.download_finished === true && item.download_present === true) return true;
  if (item.download_finished === true && !isStillFinalizing && item.download_present !== false) return true;

  if (item.download_present === true && !isStillFinalizing && (
    stateLower.includes('cached') ||
    stateLower.includes('completed') ||
    stateLower.includes('download ready') ||
    stateLower === 'ready' ||
    stateLower.includes('seeding')
  )) {
    return true;
  }

  return false;
}

/**
 * Helper HTTP/HTTPS para chamadas à API v1 do Torbox (com timeout de seguranca para nunca travar o polling)
 */
function callTorboxApi(endpoint, method = 'GET', apiKey = '', payload = null, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const fullUrl = `https://api.torbox.app/v1/api${endpoint}`;
    const parsed = new URL(fullUrl);
    let settled = false;

    const headers = {
      'User-Agent': 'NexusDownloader/1.0',
      'Accept': 'application/json'
    };

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    let postData = null;
    if (payload && method === 'POST') {
      if (typeof payload === 'object' && !(payload instanceof URLSearchParams)) {
        headers['Content-Type'] = 'application/json';
        postData = JSON.stringify(payload);
      } else if (payload instanceof URLSearchParams) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        postData = payload.toString();
      }
    }

    const req = https.request(fullUrl, {
      method,
      headers,
      rejectUnauthorized: false
    }, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if (settled) return;
        settled = true;
        try {
          const json = JSON.parse(body);
          resolve({ statusCode: res.statusCode, data: json });
        } catch (e) {
          resolve({ statusCode: res.statusCode, rawBody: body, error: 'JSON_PARSE_ERROR' });
        }
      });
    });

    req.setTimeout(timeoutMs, () => {
      if (settled) return;
      settled = true;
      try { req.destroy(); } catch (e) {}
      reject(new Error(`Timeout (${Math.round(timeoutMs / 1000)}s) na API do Torbox`));
    });

    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    if (postData) req.write(postData);
    req.end();
  });
}

/**
 * Testa a validade de uma API Key do Torbox
 */
async function testTorboxApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') {
    return { success: false, message: 'API Key do Torbox não fornecida.' };
  }

  try {
    const res = await callTorboxApi('/user/me', 'GET', apiKey);
    if (res.statusCode === 200 && res.data && res.data.success) {
      const user = res.data.data || {};
      const planStr = user.plan !== undefined ? `Plano ${user.plan}` : 'Premium';
      const emailStr = user.email ? ` (${user.email})` : '';
      return {
        success: true,
        message: `Conexão efetuada com sucesso! ${planStr}${emailStr}`,
        user
      };
    }
    const detail = (res.data && res.data.detail) ? res.data.detail : 'Chave de API inválida ou não autorizada.';
    return { success: false, message: detail };
  } catch (err) {
    return { success: false, message: `Erro de conexão com o Torbox: ${err.message}` };
  }
}

function sanitizePathSegment(str) {
  if (!str || typeof str !== 'string') return 'Download';
  let decoded = str;
  if (/%[0-9A-Fa-f]{2}/.test(decoded)) {
    try { decoded = decodeURIComponent(decoded); } catch (e) {}
  }
  let cleaned = decoded.replace(/[\r\n\t]/g, ' ').replace(/[\\/:*?"<>|]/g, '_').trim();
  cleaned = cleaned.replace(/\s+/g, ' ');
  return cleaned || 'Download';
}

function extractNameFromMagnet(magnetUrl) {
  if (!magnetUrl || typeof magnetUrl !== 'string') return '';
  try {
    const match = magnetUrl.match(/[?&]dn=([^&\r\n\t]+)/i);
    if (match && match[1]) {
      let raw = match[1].trim();
      try {
        raw = decodeURIComponent(raw.replace(/\+/g, ' ')).trim();
      } catch (e) {}
      if (raw) return sanitizePathSegment(raw);
    }
  } catch (e) {}
  return '';
}

/**
 * Obtém a contagem real-time de jobs ativos na nuvem do Torbox
 * (inclui WebDLs e Torrents ativos, tanto do Nexus quanto externos do painel Torbox)
 */
async function getTorboxActiveCloudJobsCount(apiKey) {
  if (!apiKey || !apiKey.trim()) return 0;
  let activeJobs = 0;
  try {
    const webdlRes = await callTorboxApi('/webdl/mylist?bypass_cache=true', 'GET', apiKey);
    if (webdlRes && webdlRes.data && Array.isArray(webdlRes.data.data)) {
      webdlRes.data.data.forEach(w => {
        if (isTorboxItemReady(w)) return;
        const stateLower = (w.download_state || '').toLowerCase();
        if (w.active === true || stateLower === 'downloading') activeJobs++;
      });
    }
  } catch (e) {}

  try {
    const torrentRes = await callTorboxApi('/torrents/mylist?bypass_cache=true', 'GET', apiKey);
    if (torrentRes && torrentRes.data && Array.isArray(torrentRes.data.data)) {
      torrentRes.data.data.forEach(t => {
        if (isTorboxItemReady(t)) return;
        const stateLower = (t.download_state || '').toLowerCase();
        if (t.active === true || stateLower === 'downloading') activeJobs++;
      });
    }
  } catch (e) {}

  return activeJobs;
}

/**
 * Aguarda inteligentemente a liberação de uma vaga na nuvem do Torbox
 * (respeita o limite do plano de 3 downloads simultâneos no Torbox)
 */
async function waitForTorboxSlot(apiKey, maxSlots = 3, onStatusUpdate = null, abortSignal = null) {
  if (!apiKey || !apiKey.trim()) return;
  const limit = Math.max(1, maxSlots || 3);
  let active = await getTorboxActiveCloudJobsCount(apiKey);

  let checkCount = 0;
  while (active >= limit) {
    if (abortSignal && abortSignal.aborted) break;
    checkCount++;
    console.log(`[Torbox Governor] Vagas esgotadas no Torbox (${active}/${limit} ativos na nuvem). Aguardando liberação... (tentativa ${checkCount})`);
    if (onStatusUpdate && typeof onStatusUpdate === 'function') {
      onStatusUpdate(`Aguardando vaga no Torbox (${active}/${limit} na nuvem)...`, 0);
    }
    await new Promise(r => setTimeout(r, 5000));
    if (abortSignal && abortSignal.aborted) break;
    active = await getTorboxActiveCloudJobsCount(apiKey);
  }
}

/**
 * Escaneia um link (Magnet/Torrent ou Hoster) via API Key do Torbox
 */
async function scanTorboxLink(urlStr, apiKey, onStatusUpdate = null) {
  console.log('[Torbox Scanner] Escaneando via API Key do Torbox:', urlStr);

  if (!apiKey) {
    throw new Error('API Key do Torbox não configurada. Por favor, adicione sua chave em Ajustes.');
  }

  const isMagnet = urlStr.trim().toLowerCase().startsWith('magnet:?') || isTorboxUrl(urlStr);

  if (urlStr.trim().toLowerCase().startsWith('magnet:?') || urlStr.toLowerCase().endsWith('.torrent') || /^[a-fA-F0-9]{40}$/.test(urlStr.trim()) || /^[a-zA-Z2-7]{32}$/.test(urlStr.trim())) {
    // 1. Processa Magnet Link / Torrent
    const payload = new URLSearchParams();
    payload.append('magnet', urlStr.trim());


    console.log('[Torbox Scanner] Adicionando Magnet Link à API do Torbox...');
    const createRes = await callTorboxApi('/torrents/createtorrent', 'POST', apiKey, payload);

    if (createRes.statusCode !== 200 && createRes.statusCode !== 201) {
      const detail = (createRes.data && createRes.data.detail) ? createRes.data.detail : 'Falha ao adicionar torrent no Torbox';
      throw new Error(detail);
    }

    const dnName = extractNameFromMagnet(urlStr);
    const torrentData = createRes.data.data || {};
    const torrentId = torrentData.torrent_id || torrentData.id;

    // Aguarda rápida resposta se os arquivos foram listados (tenta até 4x se a lista de arquivos ainda estiver inicializando)
    let files = [];
    let currentTorrent = torrentData;

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const listRes = await callTorboxApi('/torrents/mylist?bypass_cache=true', 'GET', apiKey);
        let myTorrents = (listRes.data && listRes.data.data) ? listRes.data.data : [];
        currentTorrent = myTorrents.find(t => t.id === torrentId || t.torrent_id === torrentId) || torrentData;
        if (currentTorrent && currentTorrent.files && Array.isArray(currentTorrent.files) && currentTorrent.files.length > 0) {
          files = currentTorrent.files;
          break;
        }
      } catch (e) {}
      if (attempt < 3) await new Promise(r => setTimeout(r, 1200));
    }

    const resultList = [];
    const rawFolderName = (dnName && dnName.length > 2) ? dnName : (currentTorrent.name || torrentData.name || 'Torrent_Download');
    const folderDisplayName = sanitizePathSegment(rawFolderName);

    const rawProg = currentTorrent.progress !== undefined ? currentTorrent.progress : 0;
    const percent = Math.min(100, Math.round(rawProg <= 1 ? rawProg * 100 : rawProg));
    const isFinished = isTorboxItemReady(currentTorrent);
    const isCloudProcessing = !isFinished;
    const cloudStatus = isFinished ? 'Concluído' : `Aguardando Torbox (${percent}%)`;
    const cloudMessage = isFinished ? null : `Aguardando download nos servidores do Torbox (${percent}%)...`;

    if (files.length > 0) {
      files.forEach((f, idx) => {
        let rawName = f.name || f.short_name || `Arquivo_${idx + 1}`;
        let pureFileName = rawName.includes('/') ? rawName.split('/').pop() : rawName;
        pureFileName = sanitizePathSegment(pureFileName);
        const fSize = f.size || 0;
        const relPath = `${folderDisplayName}/${pureFileName}`;
        const fFileId = (f.id !== undefined ? f.id : idx);
        const permalinkUrl = `https://api.torbox.app/v1/api/torrents/requestdl?token=${encodeURIComponent(apiKey)}&torrent_id=${torrentId}&file_id=${fFileId}&redirect=true`;

        resultList.push({
          id: 'torbox_torrent_' + torrentId + '_' + fFileId,
          fileId: 'tb_t_' + torrentId + '_' + fFileId,
          numericId: 'tb_t_' + fFileId,
          name: pureFileName,
          size: fSize,
          sizeFormatted: formatBytes(fSize),
          relativePath: relPath,
          folderName: folderDisplayName,
          isHttpDirect: true,
          torboxType: 'torrent',
          torboxId: torrentId,
          torboxFileId: fFileId,
          isFinished: isFinished,
          isCloudProcessing: isCloudProcessing,
          cloudProgress: isFinished ? 100 : percent,
          cloudStatus: cloudStatus,
          cloudMessage: cloudMessage,
          torboxDownloadUrl: permalinkUrl,
          directUrl: permalinkUrl,
          downloadUrl: permalinkUrl
        });
      });
    } else {
      // Torrent em progresso na nuvem
      const fSize = currentTorrent.size || 0;
      let rawName = currentTorrent.name || folderDisplayName;
      let pureFileName = rawName.includes('/') ? rawName.split('/').pop() : rawName;
      pureFileName = sanitizePathSegment(pureFileName);
      if (!/\.[a-zA-Z0-9]{2,4}$/.test(pureFileName)) {
        pureFileName = pureFileName + '.mkv';
      }
      const permalinkUrl = `https://api.torbox.app/v1/api/torrents/requestdl?token=${encodeURIComponent(apiKey)}&torrent_id=${torrentId}&file_id=0&redirect=true`;

      resultList.push({
        id: 'torbox_torrent_' + torrentId + '_0',
        fileId: 'tb_t_' + torrentId + '_0',
        numericId: 'tb_t_0',
        name: pureFileName,
        size: fSize,
        sizeFormatted: formatBytes(fSize),
        relativePath: `${folderDisplayName}/${pureFileName}`,
        folderName: folderDisplayName,
        isHttpDirect: true,
        torboxType: 'torrent',
        torboxId: torrentId,
        torboxFileId: 0,
        isFinished: isFinished,
        isCloudProcessing: isCloudProcessing,
        cloudProgress: isFinished ? 100 : percent,
        cloudStatus: cloudStatus,
        cloudMessage: cloudMessage,
        torboxDownloadUrl: permalinkUrl,
        directUrl: permalinkUrl,
        downloadUrl: permalinkUrl
      });
    }

    return resultList;
  } else {
    // 2. Processa Hoster Link (Web Download - 1fichier, Rapidgator, Pixeldrain, Mega, etc.)
    const cleanUrlStr = urlStr.trim();
    console.log('[Torbox Scanner] Processando Hoster Link:', cleanUrlStr);

    let existing = null;
    try {
      const listRes = await callTorboxApi('/webdl/mylist?bypass_cache=true', 'GET', apiKey);
      const myWebdls = (listRes.data && listRes.data.data) ? listRes.data.data : [];
      const targetClean = cleanUrlStr.toLowerCase();

      // Procura em primeiro lugar uma WebDL ATIVA do álbum completo (com a matriz de arquivos)
      existing = myWebdls.find(w => {
        if (!w.original_url || w.download_state === 'expired' || w.download_state === 'failed' || w.inactive) return false;
        const wOrig = w.original_url.trim().toLowerCase();
        const matches = wOrig === targetClean || wOrig.includes(targetClean) || targetClean.includes(wOrig);
        return matches && w.files && Array.isArray(w.files) && w.files.length > 1;
      });

      if (!existing) {
        const rgHashMatch = targetClean.match(/(?:rapidgator\.[a-z]+|rg\.to)\/file\/([a-z0-9]{16,40})/i);
        const rgFileHash = rgHashMatch ? rgHashMatch[1].toLowerCase() : null;
        existing = myWebdls.find(w => {
          if (!w.original_url || w.download_state === 'expired' || w.download_state === 'failed' || w.inactive) return false;
          const wOrig = w.original_url.trim().toLowerCase();
          if (rgFileHash && wOrig.includes(rgFileHash)) return true;
          return wOrig === targetClean || wOrig.includes(targetClean) || targetClean.includes(wOrig);
        });
      }
    } catch (e) {
      console.warn('[Torbox Scanner] Não foi possível consultar lista prévia de WebDLs:', e.message);
    }

    let targetWebdl = existing;

    if (!targetWebdl) {
      // 2.2 Se não existir previamente, envia a URL limpa para o Torbox desproteger e baixar a pasta/álbum inteira
      const payload = new URLSearchParams();
      payload.append('link', cleanUrlStr);


      console.log('[Torbox Scanner] Criando Web Download no Torbox para URL limpa:', cleanUrlStr);
      const createRes = await callTorboxApi('/webdl/createwebdownload', 'POST', apiKey, payload);

      if (createRes.statusCode !== 200 && createRes.statusCode !== 201) {
        try {
          const listRes = await callTorboxApi('/webdl/mylist?bypass_cache=true', 'GET', apiKey);
          const myWebdls = (listRes.data && listRes.data.data) ? listRes.data.data : [];
          const targetClean = cleanUrlStr.toLowerCase();
          targetWebdl = myWebdls.find(w => (w.original_url && w.original_url.toLowerCase().includes(targetClean)) || (w.name && targetClean.includes(w.name.toLowerCase())));
        } catch (e) {}

        if (!targetWebdl) {
          const errCode = String((createRes.data && createRes.data.error) || '').toUpperCase();
          const detail = (createRes.data && createRes.data.detail) ? createRes.data.detail : 'Falha ao desproteger link no Torbox';
          const tbErr = new Error(detail);
          if (createRes.statusCode === 429 || errCode.includes('DOWNLOAD_LIMIT') || /limit\s+for\s+|24\s*hours|daily\s+limit/i.test(detail)) {
            tbErr.isTorboxDailyLimit = true;
            tbErr.message = `Limite diário do Torbox atingido: ${detail}`;
          } else if (errCode.includes('ACTIVE_LIMIT') || /active\s+(?:download|limit)|too\s+many\s+active|plan\s+limit/i.test(detail)) {
            tbErr.isTorboxActiveSlotLimit = true;
            tbErr.message = `Sem vaga simultânea no Torbox no momento: ${detail}`;
          } else if (errCode.includes('DISABLED') || errCode.includes('OFFLINE') || /temporarily\s+disabled|hoster\s+is\s+(?:offline|disabled|down)/i.test(detail)) {
            tbErr.isTorboxHosterOffline = true;
            tbErr.message = `Hoster temporariamente desativado no Torbox (verifique https://torbox.app/hosters): ${detail}`;
          }
          throw tbErr;
        }
      } else {
        const webData = createRes.data.data || {};
        targetWebdl = webData;
      }
    }

    const webdlId = targetWebdl.id || targetWebdl.webdownload_id;
    const lowerCleanUrl = cleanUrlStr.toLowerCase();
    const isLikelyMultiFileFolder =
      lowerCleanUrl.includes('mega.nz/folder') ||
      lowerCleanUrl.includes('mega.co.nz/folder') ||
      lowerCleanUrl.includes('mega.io/folder') ||
      lowerCleanUrl.includes('pixeldrain.com/l/') ||
      lowerCleanUrl.includes('1fichier.com/dir/') ||
      lowerCleanUrl.includes('gofile.io/d/') ||
      lowerCleanUrl.includes('bunkr');

    // Para pastas/albuns multi-arquivo, aguarda indexacao da matriz de arquivos;
    // para hosters de arquivo unico (send.now, datanodes, 1fichier, rapidgator, filekeeper), faz no maximo 1 consulta rapida por ID (~200ms) sem bloquear 5s!
    if (webdlId && (!targetWebdl.files || !Array.isArray(targetWebdl.files) || targetWebdl.files.length === 0)) {
      if (isLikelyMultiFileFolder) {
        console.log('[Torbox Scanner] Aguardando indexação da matriz de arquivos da pasta/álbum no Torbox...');
        for (let attempt = 0; attempt < 5; attempt++) {
          await new Promise(r => setTimeout(r, 1000));
          try {
            const singleRes = await callTorboxApi(`/webdl/mylist?id=${encodeURIComponent(webdlId)}&bypass_cache=true`, 'GET', apiKey, null, 8000);
            const found = (singleRes && singleRes.data && singleRes.data.data && !Array.isArray(singleRes.data.data)) ? singleRes.data.data : null;
            if (found) {
              targetWebdl = found;
              if (found.files && Array.isArray(found.files) && found.files.length > 1) {
                console.log(`[Torbox Scanner] Matriz de ${found.files.length} arquivos descompactados da pasta obtida com sucesso!`);
                break;
              }
            }
          } catch (e) {}
        }
      } else if (!targetWebdl.name) {
        try {
          const singleRes = await callTorboxApi(`/webdl/mylist?id=${encodeURIComponent(webdlId)}&bypass_cache=true`, 'GET', apiKey, null, 5000);
          const found = (singleRes && singleRes.data && singleRes.data.data && !Array.isArray(singleRes.data.data)) ? singleRes.data.data : null;
          if (found) targetWebdl = found;
        } catch (e) {}
      }
    }

    return buildWebdlResultList(targetWebdl, apiKey, cleanUrlStr);
  }
}

/**
 * Função auxiliar para montar a lista de resultados de uma WebDL (Arquivos individuais ou Pacote ZIP)
 */
function buildWebdlResultList(webdlItem, apiKey, originalLink = '') {
  const webdlId = webdlItem.id || webdlItem.webdownload_id;
  const rawWebdlName = sanitizePathSegment(webdlItem.name || 'Hoster_Download');
  // Se for arquivo dividido em partes (.zip.001, .part1.rar, .r00), usa o nome base comum como pasta para manter todas as partes juntas
  let folderDisplayName = rawWebdlName;
  const splitVolMatch = rawWebdlName.match(/^(.+?)(?:\.(?:zip|7z|rar|tar|gz|bz2|xz|iso|bin|nsp|xci))?\.\d{3,4}$/i) ||
                        rawWebdlName.match(/^(.+?)\.part\d+\.(?:rar|zip|7z|exe)$/i) ||
                        rawWebdlName.match(/^(.+?)\.[rz]\d{2,3}$/i);
  if (splitVolMatch && splitVolMatch[1] && splitVolMatch[1].trim().length >= 3) {
    folderDisplayName = sanitizePathSegment(splitVolMatch[1].replace(/\.(?:zip|7z|rar|tar|gz|bz2|xz)$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim());
  }
  const resultList = [];

  const rawProg = webdlItem.progress !== undefined ? webdlItem.progress : 0;
  const percent = Math.min(100, Math.round(rawProg <= 1 ? rawProg * 100 : rawProg));
  const isFinished = isTorboxItemReady(webdlItem);
  const isCloudProcessing = !isFinished;
  const cloudStatus = isFinished ? 'Concluído' : `Aguardando Torbox (${percent}%)`;
  const cloudMessage = isFinished ? null : `Aguardando download nos servidores do Torbox (${percent}%)...`;

  // Se a WebDL do Torbox possui múltiplos arquivos descompactados (ex: pasta/álbum Pixeldrain com vídeos .mp4)
  if (webdlItem.files && Array.isArray(webdlItem.files) && webdlItem.files.length > 0) {
    const rawNameStr = String(webdlItem.name || '');
    const rawHasPercentEncoding = /%[0-9a-f]{2}/i.test(rawNameStr);
    const rawPercentStrippedAlphaNum = rawNameStr.replace(/%/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

    webdlItem.files.forEach((f, idx) => {
      let rawName = f.short_name || f.name || `Arquivo_${idx + 1}`;
      let pureFileName = rawName.includes('/') ? rawName.split('/').pop() : rawName;
      pureFileName = sanitizePathSegment(pureFileName);

      // Corrige bug conhecido do Torbox em WebDLs de arquivo unico onde f.short_name remove o caractere '%'
      // de nomes percent-encoded (ex: "Star%20Fox%20%5B..." vira "Star20Fox205B..."), enquanto webdlItem.name preserva o encoding valido
      if (webdlItem.files.length === 1 && rawWebdlName && rawWebdlName !== 'Hoster_Download') {
        const shortAlphaNum = String(f.short_name || f.name || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
        const looksPercentStripped = rawHasPercentEncoding || (rawPercentStrippedAlphaNum && shortAlphaNum && shortAlphaNum === rawPercentStrippedAlphaNum && rawWebdlName !== pureFileName);
        if (looksPercentStripped && /\.[a-z0-9]{2,5}$/i.test(rawWebdlName)) {
          pureFileName = rawWebdlName;
        }
      }

      const fSize = f.size || 0;
      const relPath = `${folderDisplayName}/${pureFileName}`;
      const fFileId = (f.id !== undefined ? f.id : idx);
      const permalinkUrl = `https://api.torbox.app/v1/api/webdl/requestdl?token=${encodeURIComponent(apiKey)}&web_id=${webdlId}&file_id=${fFileId}&redirect=true`;

      resultList.push({
        id: 'torbox_webdl_' + webdlId + '_' + fFileId,
        fileId: 'tb_w_' + webdlId + '_' + fFileId,
        numericId: 'tb_w_' + fFileId,
        name: pureFileName,
        size: fSize,
        sizeFormatted: formatBytes(fSize),
        relativePath: relPath,
        folderName: folderDisplayName,
        isHttpDirect: true,
        torboxType: 'webdl',
        torboxId: webdlId,
        torboxFileId: fFileId,
        isZipDownload: false,
        isFinished: isFinished,
        isCloudProcessing: isCloudProcessing,
        cloudProgress: isFinished ? 100 : percent,
        cloudStatus: cloudStatus,
        cloudMessage: cloudMessage,
        sourceUrl: originalLink || webdlItem.original_url || '',
        originalUrl: originalLink || webdlItem.original_url || '',
        torboxDownloadUrl: permalinkUrl,
        directUrl: permalinkUrl,
        downloadUrl: permalinkUrl
      });
    });
    return resultList;
  }

  // Se for arquivo único ou se o Torbox empacotou como .zip único
  let fileName = rawWebdlName;
  if (!/\.[a-zA-Z0-9]{2,4}$/.test(fileName)) {
    fileName = fileName + '.zip';
  }
  const fileSize = webdlItem.size || 0;
  const webdlPermalink = `https://api.torbox.app/v1/api/webdl/requestdl?token=${encodeURIComponent(apiKey)}&web_id=${webdlId}&zip=true&redirect=true`;

  resultList.push({
    id: 'torbox_webdl_' + webdlId + '_zip',
    fileId: 'tb_w_' + webdlId + '_zip',
    numericId: 'tb_w_zip',
    name: fileName,
    size: fileSize,
    sizeFormatted: formatBytes(fileSize),
    relativePath: `${folderDisplayName}/${fileName}`,
    folderName: folderDisplayName,
    isHttpDirect: true,
    torboxType: 'webdl',
    torboxId: webdlId,
    torboxFileId: 0,
    isZipDownload: true,
    isFinished: isFinished,
    isCloudProcessing: isCloudProcessing,
    cloudProgress: isFinished ? 100 : percent,
    cloudStatus: cloudStatus,
    cloudMessage: cloudMessage,
    sourceUrl: originalLink || webdlItem.original_url || '',
    originalUrl: originalLink || webdlItem.original_url || '',
    torboxDownloadUrl: webdlPermalink,
    directUrl: webdlPermalink,
    downloadUrl: webdlPermalink
  });

  return resultList;
}

/**
 * Resolve o link direto de download do Torbox (solicita temporário via API)
 */
async function resolveTorboxDirectUrl(fileId, apiKey, torboxType = 'torrent', torboxId = 0, torboxFileId = 0, onStatusUpdate = null, isZipDownload = false, abortSignal = null) {
  console.log(`[Torbox Resolver] Resolvendo URL para ${torboxType} (ID: ${torboxId}, FileID: ${torboxFileId}, Zip: ${isZipDownload})...`);

  if (!apiKey) {
    throw new Error('API Key do Torbox ausente.');
  }

  let currentFileId = torboxFileId;
  let effectiveIsZip = !!(isZipDownload || String(fileId).endsWith('_zip'));

  const buildRequestDlEndpoint = (targetFileId, forceUseFileId = false) => {
    const fid = (targetFileId !== undefined && targetFileId !== null) ? targetFileId : 0;
    if (torboxType === 'torrent') {
      return `/torrents/requestdl?token=${encodeURIComponent(apiKey)}&torrent_id=${torboxId}&file_id=${fid}&redirect=false`;
    } else if (!forceUseFileId && effectiveIsZip) {
      return `/webdl/requestdl?token=${encodeURIComponent(apiKey)}&web_id=${torboxId}&zip=true&redirect=false`;
    } else {
      return `/webdl/requestdl?token=${encodeURIComponent(apiKey)}&web_id=${torboxId}&file_id=${fid}&redirect=false`;
    }
  };

  const extractDirectUrlFromResponse = (res) => {
    if (!res || res.statusCode !== 200 || !res.data) return null;
    if (res.data.success === false) return null;
    const isValidCdnUrl = (u) => typeof u === 'string' && u.startsWith('http') && !u.includes('/requestdl?');
    if (isValidCdnUrl(res.data.data)) return res.data.data;
    if (res.data.data && typeof res.data.data === 'object' && isValidCdnUrl(res.data.data.url)) return res.data.data.url;
    if (isValidCdnUrl(res.data.url)) return res.data.url;
    if (isValidCdnUrl(res.data.detail)) return res.data.detail;
    return null;
  };

  const requestDirectOnceDetailed = async (targetFileId) => {
    const tryEndpoint = async (endpoint) => {
      const res = await callTorboxApi(endpoint, 'GET', apiKey, null, 12000);
      const url = extractDirectUrlFromResponse(res);
      if (url) return { url, notReady: false, errorMsg: '' };
      const errCode = String((res && res.data && (res.data.error || res.data.detail)) || '').toLowerCase();
      const notReady = (res && res.statusCode >= 500) ||
        errCode.includes('not_ready') ||
        errCode.includes('not ready') ||
        errCode.includes('still') ||
        errCode.includes('downloading') ||
        errCode.includes('processing') ||
        errCode.includes('queued');
      return { url: null, notReady, errorMsg: errCode };
    };

    try {
      const primary = await tryEndpoint(buildRequestDlEndpoint(targetFileId, false));
      if (primary.url) return primary;
      // Para WebDLs criadas antes da indexacao de files[] (id *_zip), tenta tambem file_id=0 direto
      if (torboxType !== 'torrent' && effectiveIsZip) {
        const alt = await tryEndpoint(buildRequestDlEndpoint(targetFileId, true));
        if (alt.url) return alt;
      }
      return primary;
    } catch (e) {
      return { url: null, notReady: true, errorMsg: e.message || '' };
    }
  };

  const requestDirectOnce = async (targetFileId) => {
    const r = await requestDirectOnceDetailed(targetFileId);
    return r.url;
  };

  const fetchSingleItemStatus = async () => {
    const singleEndpoint = torboxType === 'torrent'
      ? `/torrents/mylist?id=${encodeURIComponent(torboxId)}&bypass_cache=true`
      : `/webdl/mylist?id=${encodeURIComponent(torboxId)}&bypass_cache=true`;
    try {
      const singleRes = await callTorboxApi(singleEndpoint, 'GET', apiKey, null, 12000);
      const rawData = singleRes && singleRes.data ? singleRes.data.data : null;
      if (rawData && !Array.isArray(rawData) && typeof rawData === 'object') {
        return rawData;
      }
      if (Array.isArray(rawData)) {
        const found = rawData.find(i => (String(i.id) === String(torboxId) || String(i.torrent_id) === String(torboxId) || String(i.webdownload_id) === String(torboxId)));
        if (found) return found;
      }
    } catch (eSingle) {
      console.warn(`[Torbox Resolver] Consulta direta por ID ${torboxId} falhou (${eSingle.message}), usando mylist completo...`);
    }

    const listEndpoint = torboxType === 'torrent' ? '/torrents/mylist?bypass_cache=true' : '/webdl/mylist?bypass_cache=true';
    const listRes = await callTorboxApi(listEndpoint, 'GET', apiKey, null, 15000);
    const items = (listRes && listRes.data && Array.isArray(listRes.data.data)) ? listRes.data.data : [];
    return items.find(i => (String(i.id) === String(torboxId) || String(i.torrent_id) === String(torboxId) || String(i.webdownload_id) === String(torboxId))) || null;
  };

  const extractCleanTorboxItemName = (item) => {
    if (!item || typeof item !== 'object') return null;
    const rawNameStr = String(item.name || '').trim();
    const cleanedMain = rawNameStr ? sanitizePathSegment(rawNameStr) : '';
    const isGenericMain = !cleanedMain || /^(hoster_download|download|file|arquivo)(\.zip)?$/i.test(cleanedMain);
    if (Array.isArray(item.files) && item.files.length === 1) {
      const f = item.files[0];
      const fRaw = String(f.short_name || f.name || '').split('/').pop();
      const cleanedF = fRaw ? sanitizePathSegment(fRaw) : '';
      const rawHasPercent = /%[0-9a-f]{2}/i.test(rawNameStr);
      if (!isGenericMain && (rawHasPercent || /\.[a-z0-9]{2,5}$/i.test(cleanedMain))) {
        return cleanedMain;
      }
      if (cleanedF && !/^(hoster_download|download|file|arquivo)(\.zip)?$/i.test(cleanedF)) {
        return cleanedF;
      }
    }
    return !isGenericMain ? cleanedMain : null;
  };

  // 0. Sonda imediata de cache/CDN antes de entrar em espera: se o arquivo ja estiver Cached/Download Ready, baixa na hora!
  if (torboxId) {
    const instantUrl = await requestDirectOnce(currentFileId);
    if (instantUrl) {
      console.log(`[Torbox Resolver] Arquivo ${torboxId} ja esta CACHED/pronto na nuvem! Link CDN obtido instantaneamente.`);
      if (typeof onStatusUpdate === 'function') {
        onStatusUpdate('Concluído no Torbox! Iniciando download local...', 100);
      }
      return { directUrl: instantUrl, referer: 'https://torbox.app/' };
    }
  }

  // Monitora continuamente o progresso na nuvem do Torbox ate obter uma URL CDN REAL (ate ~45 minutos).
  // NUNCA abandona o loop retornando redirect=true antes do CDN estar realmente disponivel!
  const maxPollingAttempts = 900;
  let lastPercent = -1;
  let lastLoggedState = '';
  let stagnantTicks = 0;
  let missingTicks = 0;

  for (let attempt = 0; attempt < maxPollingAttempts; attempt++) {
    if (abortSignal && abortSignal.aborted) {
      throw new Error('Download cancelado');
    }

    try {
      const item = await fetchSingleItemStatus();

      if (item) {
        missingTicks = 0;
        const rawProg = item.progress !== undefined ? item.progress : 0;
        const percent = Math.min(100, Math.round(rawProg <= 1 ? rawProg * 100 : rawProg));
        const stateStr = String(item.download_state || '').toLowerCase();
        const isCloudReady = isTorboxItemReady(item);
        const liveResolvedName = extractCleanTorboxItemName(item);
        const liveResolvedSize = item.size || (Array.isArray(item.files) && item.files.length === 1 ? item.files[0].size : 0) || 0;
        const liveMeta = (liveResolvedName || liveResolvedSize > 0) ? { name: liveResolvedName, size: liveResolvedSize } : null;

        // Assim que o Torbox indexar um arquivo unico em item.files, alterna de zip para o file_id real
        if (Array.isArray(item.files) && item.files.length === 1 && item.files[0].id !== undefined) {
          currentFileId = item.files[0].id;
          effectiveIsZip = false;
        }

        const stateSig = `${stateStr}|${percent}|${!!item.cached}|${!!item.download_finished}|${!!item.download_present}`;
        if (stateSig !== lastLoggedState) {
          lastLoggedState = stateSig;
          console.log(`[Torbox Resolver] Status ID=${torboxId}: state=${item.download_state || 'unknown'} progress=${percent}% cached=${!!item.cached} finished=${!!item.download_finished} present=${!!item.download_present}`);
        }

        if (stateStr.includes('error') || stateStr.includes('failed') || stateStr.includes('cancelled') || stateStr === 'expired') {
          throw new Error(`Download falhou nos servidores do Torbox: ${item.download_state || 'Erro no servidor'}`);
        }

        // Quando a nuvem indicar concluido OU atingir 99-100%, tenta obter o link CDN real imediatamente dentro do proprio loop!
        if (isCloudReady || percent >= 99) {
          if (typeof onStatusUpdate === 'function') {
            const finalizingMsg = isCloudReady
              ? 'Concluído no Torbox! Obtendo link CDN...'
              : `Torbox finalizando no servidor (${percent}%)...`;
            onStatusUpdate(finalizingMsg, isCloudReady ? 99 : Math.min(99, percent), liveMeta);
          }
          const cdnProbe = await requestDirectOnceDetailed(currentFileId);
          if (cdnProbe.url) {
            console.log(`[Torbox Resolver] Item ${torboxId} pronto na nuvem e CDN real confirmado! Iniciando download local...`);
            if (typeof onStatusUpdate === 'function') {
              onStatusUpdate('Concluído no Torbox! Iniciando download local...', 100, liveMeta);
            }
            return {
              directUrl: cdnProbe.url,
              referer: 'https://torbox.app/',
              resolvedName: liveResolvedName,
              resolvedSize: liveResolvedSize
            };
          }
          // Se o Torbox ainda esta finalizando/salvando o arquivo no no CDN, permanece no loop aguardando sem gerar HTTP 500!
          if (attempt % 4 === 0) {
            console.log(`[Torbox Resolver] ID=${torboxId} em ${percent}% (${item.download_state || 'finalizando'}), aguardando liberacao do CDN (${cdnProbe.errorMsg || 'ainda nao pronto'})...`);
          }
        } else {
          if (percent === lastPercent) {
            stagnantTicks++;
          } else {
            lastPercent = percent;
            stagnantTicks = 0;
          }

          const stateLabel = item.download_state ? ` (${item.download_state})` : '';
          const statusText = `Aguardando Torbox na nuvem: ${percent}%${stateLabel}...`;
          if (typeof onStatusUpdate === 'function') {
            onStatusUpdate(statusText, percent, liveMeta);
          }

          // Sonda direta requestdl a cada ~10s ou se o percentual nao mudar por 3 ciclos (captura cache instantaneo mesmo com mylist atrasado)
          if (attempt > 0 && (attempt % 4 === 0 || stagnantTicks >= 3)) {
            stagnantTicks = 0;
            const probe = await requestDirectOnceDetailed(currentFileId);
            if (probe.url) {
              console.log(`[Torbox Resolver] Sonda direta confirmou item ${torboxId} CACHED/pronto apesar de mylist reportar ${percent}%!`);
              if (typeof onStatusUpdate === 'function') {
                onStatusUpdate('Concluído no Torbox! Iniciando download local...', 100, liveMeta);
              }
              return {
                directUrl: probe.url,
                referer: 'https://torbox.app/',
                resolvedName: liveResolvedName,
                resolvedSize: liveResolvedSize
              };
            }
          }
        }
      } else {
        missingTicks++;
        if (typeof onStatusUpdate === 'function') {
          onStatusUpdate('Aguardando Torbox registrar download na nuvem...', 0);
        }
        if (missingTicks % 3 === 0) {
          const probe = await requestDirectOnceDetailed(currentFileId);
          if (probe.url) {
            console.log(`[Torbox Resolver] Sonda direta obteve CDN para ID=${torboxId} antes de aparecer em mylist.`);
            if (typeof onStatusUpdate === 'function') {
              onStatusUpdate('Concluído no Torbox! Iniciando download local...', 100);
            }
            return { directUrl: probe.url, referer: 'https://torbox.app/' };
          }
        }
        if (missingTicks >= 24) {
          throw new Error(`Item não encontrado na conta do Torbox após 60s (ID: ${torboxId}).`);
        }
      }
    } catch (e) {
      if (e.message && (e.message.includes('falhou nos servidores do Torbox') || e.message.includes('Download cancelado') || e.message.includes('Item não encontrado na conta'))) {
        throw e;
      }
      console.warn(`[Torbox Resolver] Checagem de status na nuvem (tentativa ${attempt + 1}):`, e.message);
    }

    const pollDelayMs = attempt < 60 ? 2500 : 4000;
    await new Promise(r => setTimeout(r, pollDelayMs));
  }

  throw new Error(`Torbox não liberou o link CDN dentro do tempo limite de 45 min (ID: ${torboxId}).`);
}

/**
 * Busca todos os torrents e downloads WebDL da conta do usuário no Torbox
 */
async function fetchTorboxUserDownloads(apiKey) {
  if (!apiKey) throw new Error('API Key do Torbox não fornecida.');

  let allFiles = [];

  // Busca Torrents e WebDL em paralelo para velocidade máxima (reduz tempo pela metade)
  let torrentsRes = null;
  let webdlRes = null;
  try {
    const results = await Promise.all([
      callTorboxApi('/torrents/mylist?bypass_cache=true', 'GET', apiKey)
        .then(res => (res.data && res.data.data) ? res : callTorboxApi('/torrents/mylist', 'GET', apiKey))
        .catch(err => { console.warn('[Torbox Fetch] Erro ao buscar lista de torrents:', err.message); return null; }),
      callTorboxApi('/webdl/mylist?bypass_cache=true', 'GET', apiKey)
        .then(res => (res.data && res.data.data) ? res : callTorboxApi('/webdl/mylist', 'GET', apiKey))
        .catch(err => { console.warn('[Torbox Fetch] Erro ao buscar lista de webdl:', err.message); return null; })
    ]);
    torrentsRes = results[0];
    webdlRes = results[1];
  } catch (errParallel) {
    console.warn('[Torbox Fetch] Erro no carregamento paralelo:', errParallel.message);
  }

  // 1. Processa Torrents da conta
  try {
    const torrents = (torrentsRes && torrentsRes.data && torrentsRes.data.data) ? torrentsRes.data.data : [];

    for (const t of torrents) {
      const hashStr = t.hash || '';
      const magnetStr = hashStr ? `magnet:?xt=urn:btih:${hashStr}&dn=${encodeURIComponent(t.name || 'torrent')}` : (t.magnet || '');
      const rawRelName = extractRealReleaseName(t.name || `Torrent_${t.id}`, magnetStr, t.files);
      const folderName = extractCleanShowName(rawRelName);

      const rawProg = t.progress !== undefined ? t.progress : 0;
      const percent = Math.round(rawProg <= 1 ? rawProg * 100 : rawProg);
      const stateLower = (t.download_state || '').toLowerCase();

      const isFinished = isTorboxItemReady(t);
      const isActive = !isFinished && (t.active === true || stateLower === 'downloading');
      const isQueued = !isFinished && !isActive && (stateLower.includes('queued') || stateLower.includes('waiting') || t.queued === true);
      const isInactive = !isFinished && !isActive && !isQueued && (
        t.download_present === false ||
        stateLower === 'expired' ||
        stateLower.includes('failed') ||
        stateLower.includes('stalled') ||
        stateLower.includes('incomplete') ||
        stateLower === 'metadl' ||
        stateLower.includes('error') ||
        stateLower.includes('cancelled')
      );

      let statusText = isFinished ? 'Concluído' : (isQueued ? 'Em Fila' : (isInactive ? (stateLower === 'expired' ? 'Expirado' : (stateLower.includes('stalled') ? 'Stalled (No Seeds)' : 'Inativo')) : `Baixando (${percent}%)`));

      if (t.files && Array.isArray(t.files) && t.files.length > 0) {
        t.files.forEach((f, fIdx) => {
          const fileName = f.name ? f.name.split('/').pop() : `Arquivo_${f.id !== undefined ? f.id : fIdx}`;
          const fileId = f.id !== undefined ? f.id : fIdx;
          const directUrl = `https://api.torbox.app/v1/api/torrents/requestdl?token=${encodeURIComponent(apiKey)}&torrent_id=${t.id}&file_id=${fileId}&redirect=true`;

          allFiles.push({
            id: `torbox_cloud_t_${t.id}_f_${fileId}`,
            name: fileName,
            size: f.size || 0,
            folderName: folderName,
            relativePath: f.name || fileName,
            downloadUrl: directUrl,
            directUrl: directUrl,
            isHttpDirect: true,
            torboxType: 'torrent',
            torboxId: t.id,
            torboxFileId: fileId,
            isActive: isActive,
            isFinished: isFinished,
            isQueued: isQueued,
            isInactive: isInactive,
            downloadPresent: t.download_present !== false,
            progress: percent,
            cloudStatus: statusText,
            cloudState: t.download_state || '',
            hash: hashStr,
            seeds: t.seeds || t.num_seeds || 0,
            peers: t.peers || t.num_peers || 0,
            magnetUrl: magnetStr,
            createdAt: t.created_at || t.added_at || '',
            updatedAt: t.updated_at || '',
            cachedAt: t.cached_at || t.expires_at || '',
            ratio: t.ratio !== undefined ? t.ratio : 0,
            downloadSpeed: t.download_speed || 0,
            uploadSpeed: t.upload_speed || 0
          });
        });
      } else {
        const directUrl = `https://api.torbox.app/v1/api/torrents/requestdl?token=${encodeURIComponent(apiKey)}&torrent_id=${t.id}&file_id=0&redirect=true`;
        allFiles.push({
          id: `torbox_cloud_t_${t.id}`,
          name: folderName,
          size: t.size || 0,
          folderName: folderName,
          relativePath: folderName,
          downloadUrl: directUrl,
          directUrl: directUrl,
          isHttpDirect: true,
          torboxType: 'torrent',
          torboxId: t.id,
          torboxFileId: 0,
          isActive: isActive,
          isFinished: isFinished,
          isQueued: isQueued,
          isInactive: isInactive,
          downloadPresent: t.download_present !== false,
          progress: percent,
          cloudStatus: statusText,
          cloudState: t.download_state || '',
          hash: hashStr,
          seeds: t.seeds || t.num_seeds || 0,
          peers: t.peers || t.num_peers || 0,
          magnetUrl: magnetStr,
          createdAt: t.created_at || t.added_at || '',
          updatedAt: t.updated_at || '',
          cachedAt: t.cached_at || t.expires_at || '',
          ratio: t.ratio !== undefined ? t.ratio : 0,
          downloadSpeed: t.download_speed || 0,
          uploadSpeed: t.upload_speed || 0
        });
      }
    }
  } catch (err) {
    console.warn('[Torbox Fetch] Erro ao buscar lista de torrents:', err.message);
  }

  // 2. Processa WebDL / Hosters da conta
  try {
    const webdls = (webdlRes && webdlRes.data && webdlRes.data.data) ? webdlRes.data.data : [];

    for (const w of webdls) {
      const folderName = w.name || `WebDL_${w.id}`;
      const rawProg = w.progress !== undefined ? w.progress : 0;
      const percent = Math.round(rawProg <= 1 ? rawProg * 100 : rawProg);
      const wStateLower = (w.download_state || '').toLowerCase();

      const isFinished = isTorboxItemReady(w);
      const isActive = !isFinished && (w.active === true || wStateLower === 'downloading');
      const isQueued = !isFinished && !isActive && (wStateLower.includes('queued') || wStateLower.includes('waiting') || w.queued === true);
      const isInactive = !isFinished && !isActive && !isQueued && (
        w.download_present === false ||
        wStateLower === 'expired' ||
        wStateLower.includes('failed') ||
        wStateLower.includes('stalled') ||
        wStateLower.includes('incomplete') ||
        wStateLower === 'metadl' ||
        wStateLower.includes('error') ||
        wStateLower.includes('cancelled')
      );

      let statusText = isFinished ? 'Concluído' : (isQueued ? 'Em Fila' : (isInactive ? (wStateLower === 'expired' ? 'Expirado' : 'Inativo') : `Baixando (${percent}%)`));
      const folderDisplayName = sanitizePathSegment(w.name || `WebDL_${w.id}`);

      if (!w.files || !Array.isArray(w.files) || w.files.length <= 1) {
        let fileName = folderDisplayName;
        if (!/\.[a-zA-Z0-9]{2,4}$/.test(fileName)) {
          fileName = fileName + '.zip';
        }
        const fileSize = w.size || (w.files ? w.files.reduce((acc, f) => acc + (f.size || 0), 0) : 0);
        const directUrl = `https://api.torbox.app/v1/api/webdl/requestdl?token=${encodeURIComponent(apiKey)}&web_id=${w.id}&zip=true&redirect=true`;

        allFiles.push({
          id: `torbox_cloud_w_${w.id}_zip`,
          name: fileName,
          size: fileSize,
          folderName: folderDisplayName,
          relativePath: `${folderDisplayName}/${fileName}`,
          downloadUrl: directUrl,
          directUrl: directUrl,
          isHttpDirect: true,
          torboxType: 'webdl',
          torboxId: w.id,
          torboxFileId: 0,
          isZipDownload: true,
          sourceUrl: w.original_url || '',
          originalUrl: w.original_url || '',
          isActive: isActive,
          isFinished: isFinished,
          isQueued: isQueued,
          isInactive: isInactive,
          downloadPresent: w.download_present !== false,
          progress: percent,
          cloudStatus: statusText,
          createdAt: w.created_at || w.added_at || '',
          updatedAt: w.updated_at || '',
          cachedAt: w.cached_at || '',
          ratio: 0,
          downloadSpeed: w.download_speed || 0,
          uploadSpeed: 0
        });
      } else {
        w.files.forEach((f, idx) => {
          let rawName = f.short_name || f.name || `Arquivo_${idx + 1}`;
          let pureFileName = rawName.includes('/') ? rawName.split('/').pop() : rawName;
          pureFileName = sanitizePathSegment(pureFileName);
          const fSize = f.size || 0;
          const relPath = `${folderDisplayName}/${pureFileName}`;
          const fFileId = (f.id !== undefined ? f.id : idx);
          const directUrl = `https://api.torbox.app/v1/api/webdl/requestdl?token=${encodeURIComponent(apiKey)}&web_id=${w.id}&file_id=${fFileId}&redirect=true`;

          allFiles.push({
            id: `torbox_cloud_w_${w.id}_${fFileId}`,
            name: pureFileName,
            size: fSize,
            folderName: folderDisplayName,
            relativePath: relPath,
            downloadUrl: directUrl,
            directUrl: directUrl,
            isHttpDirect: true,
            torboxType: 'webdl',
            torboxId: w.id,
            torboxFileId: fFileId,
            sourceUrl: w.original_url || '',
            originalUrl: w.original_url || '',
            isActive: isActive,
            isFinished: isFinished,
            isQueued: isQueued,
            isInactive: isInactive,
            downloadPresent: w.download_present !== false,
            progress: percent,
            cloudStatus: statusText,
            createdAt: w.created_at || w.added_at || '',
            updatedAt: w.updated_at || '',
            cachedAt: w.cached_at || '',
            ratio: 0,
            downloadSpeed: w.download_speed || 0,
            uploadSpeed: 0
          });
        });
      }
    }
  } catch (err) {
    console.warn('[Torbox Fetch] Erro ao buscar lista de WebDL:', err.message);
  }

  return allFiles;
}

/**
 * Controla itens na nuvem Torbox (delete, reannounce, start/force_start, pause, resume)
 */
async function controlTorboxItem(id, type = 'torrent', action = 'delete', apiKey = '') {
  if (!apiKey) throw new Error('API Key do Torbox não informada.');
  const endpoint = type === 'webdl' ? '/webdl/controldl' : '/torrents/controldl';
  
  // Trata mapeamento de ações amigáveis para a API do Torbox
  let mappedAction = action;
  if (action === 'force_start') mappedAction = 'start';
  
  const payload = type === 'webdl'
    ? { webdownload_id: parseInt(id, 10) || id, action: mappedAction }
    : { torrent_id: parseInt(id, 10) || id, action: mappedAction };

  console.log(`[Torbox Control] Enviando ação '${mappedAction}' (${action}) para ${type} ID ${id}...`);
  const res = await callTorboxApi(endpoint, 'POST', apiKey, payload);
  if (!res || res.success === false) {
    throw new Error(res && res.detail ? res.detail : `Falha ao executar ação '${action}' no Torbox.`);
  }
  return res;
}

module.exports = {
  isTorboxUrl,
  isTorboxItemReady,
  testTorboxApiKey,
  scanTorboxLink,
  resolveTorboxDirectUrl,
  fetchTorboxUserDownloads,
  getTorboxActiveCloudJobsCount,
  waitForTorboxSlot,
  controlTorboxItem,
  extractRealReleaseName,
  extractCleanShowName
};
