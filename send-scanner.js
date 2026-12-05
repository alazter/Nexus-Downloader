const https = require('https');
const http = require('http');

/**
 * Verifica se a URL é do Send (send.now / send.cm / sendit.cloud / userscloud / tusfiles)
 */
function isSendUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const str = urlStr.toLowerCase();
  return (
    str.includes('send.now') ||
    str.includes('send.cm') ||
    str.includes('sendit.cloud') ||
    str.includes('userscloud.com') ||
    str.includes('tusfiles.com') ||
    str.includes('tusfiles.net') ||
    str.includes('usersfiles.com')
  );
}

/**
 * Utilitário HTTP GET resiliente com suporte a redirecionamentos e SSL bypass
 */
function fetchWithRedirects(urlStr, options = {}, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) {
      return reject(new Error('Muitos redirecionamentos ao acessar Send.'));
    }

    let u;
    try {
      u = new URL(urlStr);
    } catch (e) {
      return reject(new Error('URL do Send malformada: ' + urlStr));
    }

    const transport = u.protocol === 'https:' ? https : http;

    const req = transport.get(urlStr, {
      rejectUnauthorized: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': options.json ? 'application/json, text/plain, */*' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
        ...(options.headers || {})
      },
      timeout: 20000
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let redirectUrl = res.headers.location;
        if (redirectUrl.startsWith('/')) {
          redirectUrl = u.origin + redirectUrl;
        }
        return resolve(fetchWithRedirects(redirectUrl, options, maxRedirects - 1));
      }

      if (res.statusCode !== 200) {
        return reject(new Error(`Servidor Send retornou HTTP ${res.statusCode}`));
      }

      let d = '';
      res.on('data', chunk => d += chunk);
      res.on('end', () => {
        if (options.json) {
          try {
            resolve(JSON.parse(d));
          } catch (e) {
            reject(new Error('Resposta inválida (não JSON) do Send: ' + d.slice(0, 100)));
          }
        } else {
          resolve(d);
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Tempo de conexão esgotado ao acessar o Send (Timeout 20s).'));
    });

    req.on('error', (err) => {
      reject(new Error('Falha de rede com Send: ' + err.message));
    });
  });
}

function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function parseSizeBytes(sizeStr) {
  if (!sizeStr) return 0;
  const s = sizeStr.trim();
  const match = s.match(/([\d.]+)\s*(GB|MB|KB|B)/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const unit = match[2].toUpperCase();
  if (unit === 'GB') return Math.round(num * 1024 * 1024 * 1024);
  if (unit === 'MB') return Math.round(num * 1024 * 1024);
  if (unit === 'KB') return Math.round(num * 1024);
  return Math.round(num);
}

function sanitizeFolderName(name) {
  if (!name) return 'Send_Downloads';
  return name.replace(/[\\/:*?"<>|]/g, '_').trim();
}

/**
 * Escaneia uma pasta do Send.now / Send.cm
 */
async function scanSendFolder(folderUrl) {
  console.log('[Send Scanner] Escaneando pasta Send:', folderUrl);
  const html = await fetchWithRedirects(folderUrl);

  // Determina o nome da pasta
  let folderName = 'Send_Downloads';
  const urlParts = folderUrl.split('?')[0].split('/').filter(Boolean);
  const lastPart = urlParts[urlParts.length - 1];
  if (lastPart && lastPart.length > 0) {
    const cleanName = lastPart.replace(/^0+/, '');
    if (cleanName.length > 0) {
      folderName = sanitizeFolderName(cleanName);
    }
  }

  const trMatches = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const files = [];

  trMatches.forEach(tr => {
    const linkMatch = tr.match(/href="(https?:\/\/[^"]+)"/i) || tr.match(/href="([^"]+)"/i);
    if (!linkMatch) return;

    let fullUrl = linkMatch[1];
    if (fullUrl.startsWith('/')) {
      const u = new URL(folderUrl);
      fullUrl = u.origin + fullUrl;
    }

    const fileCode = fullUrl.split('?')[0].split('/').pop();
    if (!fileCode || fileCode === 's' || fileCode === 'upload' || fileCode === 'login' || fileCode === 'about' || fileCode === 'help' || fileCode.startsWith('?')) return;

    // Extrai o nome do arquivo da tag <a> dentro da linha
    let fileName = `Arquivo_${fileCode}`;
    const nameMatch = tr.match(/<a[^>]*class="[^"]*tx-dark[^"]*"[^>]*>([\s\S]*?)<\/a>/i) ||
                      tr.match(/<a[^>]*href="[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    if (nameMatch && nameMatch[1]) {
      fileName = nameMatch[1].replace(/<[^>]+>/g, '').trim();
    }

    // Extrai o tamanho da tag <span class="label ...">
    let sizeStr = '';
    const sizeMatch = tr.match(/<span[^>]*class="[^"]*label[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    if (sizeMatch && sizeMatch[1]) {
      sizeStr = sizeMatch[1].replace(/<[^>]+>/g, '').trim();
    }

    const sizeBytes = parseSizeBytes(sizeStr);

    files.push({
      id: 'send_' + fileCode,
      fileId: 'send_' + fileCode,
      numericId: fileCode,
      name: fileName,
      size: sizeBytes,
      sizeFormatted: formatBytes(sizeBytes),
      relativePath: `${folderName}/${fileName}`,
      folderName: folderName,
      service: 'Send',
      isHttpDirect: true,
      url: fullUrl,
      downloadUrl: fullUrl,
      directUrl: fullUrl,
      sendUrl: fullUrl,
      sourceUrl: fullUrl,
      originalUrl: fullUrl
    });
  });

  return files;
}

function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function extractSendMetadataFromHtml(html) {
  if (!html || typeof html !== 'string') return { fileName: '', sizeBytes: 0, isQuotaExceeded: false };

  const isQuotaExceeded = /bigger\s+than\s+what['’]?s\s+left|left\s+of\s+your\s+[\d.]+\s*[KMGT]?B\s+for\s+the\s+last\s+24\s+hours/i.test(html);

  const fnameInputMatch = html.match(/<input[^>]*name=["']fname["'][^>]*value=["']([^"']+)["']/i);
  const modalTitleMatch = html.match(/<h6[^>]*class=["'][^"']*modal-title[^"']*["'][^>]*>([\s\S]*?)<\/h6>/i);
  const quotaBoldMatch = html.match(/<(?:strong|b)[^>]*>([^<]{4,200})<\/(?:strong|b)>\s*is\s*([\d.]+\s*(?:TB|GB|MB|KB))/i);
  const quotaPlainMatch = html.match(/([A-Za-z0-9][^\n<>]{3,190})\s+is\s+([\d.]+\s*(?:TB|GB|MB|KB))\s+and\s+you\s+have/i);
  const ogTitleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const rawCandidates = [
    fnameInputMatch && fnameInputMatch[1],
    modalTitleMatch && modalTitleMatch[1] ? modalTitleMatch[1].replace(/<[^>]+>/g, '') : '',
    ogTitleMatch && ogTitleMatch[1],
    titleMatch && titleMatch[1] ? titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s*[-|]\s*Send\.(?:cm|now).*$/i, '').replace(/^Download\s+/i, '') : '',
    quotaBoldMatch && quotaBoldMatch[1],
    quotaPlainMatch && quotaPlainMatch[1]
  ];

  let fileName = '';
  for (const raw of rawCandidates) {
    if (!raw) continue;
    const cleaned = decodeHtmlEntities(String(raw))
      .replace(/\s+/g, ' ')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim();
    if (
      cleaned &&
      cleaned.length >= 3 &&
      !/^(?:send\.now|send\.cm|download|free|just a moment|um momento|attention required|this file is bigger|404|403|error)/i.test(cleaned) &&
      !cleaned.endsWith('...')
    ) {
      fileName = cleaned;
      break;
    }
  }

  // Se apenas a versao truncada da pagina de cota estiver disponivel, ainda é muito melhor que send_codigo
  if (!fileName && quotaBoldMatch && quotaBoldMatch[1]) {
    const qClean = decodeHtmlEntities(quotaBoldMatch[1]).replace(/\.\.\.$/, '').replace(/[\\/:*?"<>|]/g, '_').trim();
    if (qClean.length >= 4) fileName = qClean;
  }

  let sizeBytes = 0;
  const sizeStr = (quotaBoldMatch && quotaBoldMatch[2]) || (quotaPlainMatch && quotaPlainMatch[2]) || ((html.match(/(\d+(?:\.\d+)?\s*(?:TB|GB|MB|KB))/i) || [])[1]) || '';
  if (sizeStr) {
    sizeBytes = parseSizeBytes(sizeStr);
  }

  return { fileName, sizeBytes, isQuotaExceeded };
}

async function fetchHtmlWithChromiumFallback(cleanUrl) {
  try {
    return await fetchWithRedirects(cleanUrl);
  } catch (nodeErr) {
    // Fallback via pilha de rede Chromium do Electron (contorna bloqueio TLS 403 em requisicoes Node.js)
    try {
      const electron = require('electron');
      if (electron && electron.app && electron.app.isReady && electron.app.isReady() && electron.session) {
        const ses = electron.session.fromPartition('persist:nexus_hoster_solver');
        if (ses && typeof ses.fetch === 'function') {
          const res = await ses.fetch(cleanUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.9,pt-BR;q=0.8'
            }
          });
          if (res && (res.ok || res.status === 200)) {
            return await res.text();
          }
        }
      }
    } catch (eChromium) {}
    throw nodeErr;
  }
}

/**
 * Escaneia um arquivo individual do Send.now / Send.cm
 */
async function scanSendFile(fileUrl) {
  console.log('[Send Scanner] Escaneando arquivo Send:', fileUrl);
  const cleanUrl = fileUrl.trim();
  let fileCode = '';
  try {
    const u = new URL(cleanUrl);
    const segs = u.pathname.split('/').filter(Boolean);
    if (segs.length >= 2 && /^(d|f)$/i.test(segs[0])) {
      fileCode = segs[1];
    } else if (segs.length >= 1) {
      fileCode = segs[0];
    }
  } catch (e) {}
  if (!fileCode) fileCode = cleanUrl.split('?')[0].split('/').pop() || ('file_' + Date.now());

  let fileName = `send_${fileCode}`;
  let sizeBytes = 0;

  try {
    const html = await fetchHtmlWithChromiumFallback(cleanUrl);
    const meta = extractSendMetadataFromHtml(html);
    if (meta.fileName) {
      fileName = meta.fileName;
    }
    if (meta.sizeBytes > 0) {
      sizeBytes = meta.sizeBytes;
    }
  } catch (e) {
    console.warn('[Send Scanner] Não foi possível obter HTML da página individual:', e.message);
  }

  return [{
    id: 'send_' + fileCode,
    fileId: 'send_' + fileCode,
    numericId: fileCode,
    name: fileName,
    size: sizeBytes,
    sizeFormatted: sizeBytes ? formatBytes(sizeBytes) : 'Calculando...',
    relativePath: fileName,
    folderName: null,
    service: 'Send',
    isHttpDirect: true,
    isAvulso: true,
    isSingleFile: true,
    url: cleanUrl,
    downloadUrl: cleanUrl,
    directUrl: cleanUrl,
    sendUrl: cleanUrl,
    sourceUrl: cleanUrl,
    originalUrl: cleanUrl
  }];
}

/**
 * Resolve a URL direta de um arquivo do Send.
 * REGRA ESTRITA: Se useTorbox === true, NUNCA faz fallback silencioso para o site send.now.
 */
async function resolveSendDirectUrl(fileCode, fileUrl, torboxApiKey, useTorbox = true, onStatusUpdate = null, abortSignal = null) {
  console.log(`[Send Resolver] Resolvendo link do Send: code="${fileCode}" URL="${fileUrl}" (useTorbox=${useTorbox})...`);
  const targetUrl = fileUrl || `https://send.now/${fileCode}`;

  if (useTorbox) {
    if (!torboxApiKey || !String(torboxApiKey).trim()) {
      throw new Error('Chave de API do Torbox ausente. Configure sua API Key em Ajustes para baixar links do Send via Torbox.');
    }
    console.log(`[Send Resolver] Resolvendo exclusivamente via Torbox WebDL API (fallback direto bloqueado por regra)...`);
    const torboxScanner = require('./torbox-scanner');
    const tbRes = await torboxScanner.scanTorboxLink(targetUrl, torboxApiKey);
    if (!tbRes || tbRes.length === 0) {
      throw new Error('O Torbox não retornou dados válidos para este link do Send.');
    }
    const item = tbRes[0];
    const tbType = item.torboxType || 'webdl';
    const tbId = item.torboxId || (item.id ? (item.id.match(/\d+/g) || [0])[0] : 0);
    const tbFileId = item.torboxFileId !== undefined ? item.torboxFileId : 0;
    const isZip = item.isZipDownload || (item.id && String(item.id).endsWith('_zip'));

    console.log(`[Send Resolver] Invocando resolveTorboxDirectUrl para ${tbType} ID ${tbId}...`);
    const tbInfo = await torboxScanner.resolveTorboxDirectUrl(
      item.id,
      torboxApiKey,
      tbType,
      tbId,
      tbFileId,
      onStatusUpdate,
      isZip,
      abortSignal
    );
    if (!tbInfo || !tbInfo.directUrl) {
      throw new Error('O Torbox ainda não disponibilizou o link CDN final para este arquivo do Send.');
    }
    const bestName = (tbInfo.resolvedName && !/^hoster_download/i.test(tbInfo.resolvedName))
      ? tbInfo.resolvedName
      : (item.name && !/^hoster_download/i.test(item.name) ? item.name : null);
    const bestSize = (tbInfo.resolvedSize && tbInfo.resolvedSize > 0) ? tbInfo.resolvedSize : (item.size || 0);
    return {
      directUrl: tbInfo.directUrl,
      referer: tbInfo.referer || 'https://torbox.app/',
      name: bestName,
      size: bestSize,
      isTorbox: true
    };
  }

  return {
    directUrl: targetUrl,
    referer: 'https://send.now/',
    isTorbox: false
  };
}

/**
 * Ponto de entrada do Send Scanner
 */
async function scanSendLink(urlStr) {
  console.log('[Send Scanner] Processando URL:', urlStr);
  const cleanUrl = urlStr.trim();
  if (cleanUrl.includes('/s/')) {
    return await scanSendFolder(cleanUrl);
  } else {
    return await scanSendFile(cleanUrl);
  }
}

module.exports = {
  isSendUrl,
  scanSendLink,
  scanSendFolder,
  scanSendFile,
  resolveSendDirectUrl
};
