const https = require('https');
const http = require('http');

const ONEDRIVE_PARTITION = 'persist:nexus_onedrive';
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

// Cache em memoria de cookies por host (alimentado pela extensao ou por links /:f:/g/... ja resolvidos)
const cachedHostCookies = new Map();

function getElectronModules() {
  try {
    const electron = require('electron');
    if (electron && typeof electron === 'object') {
      return {
        app: electron.app || null,
        BrowserWindow: typeof electron.BrowserWindow === 'function' ? electron.BrowserWindow : null,
        session: electron.session || null
      };
    }
  } catch (e) {}
  return { app: null, BrowserWindow: null, session: null };
}

function safeDecodeURIComponent(str) {
  if (!str || typeof str !== 'string') return '';
  let current = str;
  for (let i = 0; i < 2; i++) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch (e) {
      break;
    }
  }
  return current;
}

/**
 * Verifica universalmente se a URL pertence ao Microsoft OneDrive ou SharePoint
 * Suporta: onedrive.live.com, 1drv.ms, 1drv.com, *.sharepoint.com, *-my.sharepoint.com,
 * sharepoint.cn/.us/.de/-df.com, _layouts/15/onedrive.aspx, stream.aspx, download.aspx, guestaccess.aspx
 */
function isOneDriveUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const trimmed = urlStr.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('sharepoint.com') ||
    lower.includes('sharepoint.cn') ||
    lower.includes('sharepoint.us') ||
    lower.includes('sharepoint.de') ||
    lower.includes('sharepoint-df.com') ||
    lower.includes('onedrive.live.com') ||
    lower.includes('onedrive.aspx') ||
    lower.includes('1drv.ms') ||
    lower.includes('1drv.com') ||
    lower.includes('skydrive.live.com') ||
    lower.includes('api.onedrive.com') ||
    lower.includes('my.microsoftpersonalcontent.com') ||
    lower.includes('onmicrosoft.com')
  ) {
    return true;
  }
  if (lower.includes('/_layouts/15/') && (lower.includes('download.aspx') || lower.includes('stream.aspx') || lower.includes('guestaccess.aspx'))) {
    return true;
  }
  return false;
}

/**
 * Formata bytes para exibição legível
 */
function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes <= 0 || isNaN(bytes)) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Converte string de tamanho (ex: "526 MB", "1,4 GB") para bytes inteiros
 */
function parseSizeStrToBytes(sizeStr) {
  if (typeof sizeStr === 'number' && !isNaN(sizeStr) && sizeStr > 0) return Math.round(sizeStr);
  if (!sizeStr) return 0;
  const str = String(sizeStr).trim();
  if (/^\d+$/.test(str)) return parseInt(str, 10) || 0;
  const m = str.match(/([\d.,]+)\s*(TB|GB|MB|KB|Bytes|B)\b/i);
  if (!m) return 0;
  const val = parseFloat(m[1].replace(',', '.'));
  if (isNaN(val) || val <= 0) return 0;
  const unit = m[2].toUpperCase();
  if (unit === 'KB') return Math.round(val * 1024);
  if (unit === 'MB') return Math.round(val * 1024 * 1024);
  if (unit === 'GB') return Math.round(val * 1024 * 1024 * 1024);
  if (unit === 'TB') return Math.round(val * 1024 * 1024 * 1024 * 1024);
  return Math.round(val);
}

/**
 * Sanitiza nome de pasta ou arquivo
 */
function sanitizeName(str) {
  if (!str) return 'OneDrive_Download';
  return String(str).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
}

/**
 * Extrai metadados estruturados de qualquer URL do Microsoft OneDrive / SharePoint
 */
function parseOneDriveUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    const origin = u.origin;
    const pathname = u.pathname || '/';
    const lowerPath = pathname.toLowerCase();

    let siteBasePath = '';
    const siteMatch = pathname.match(/^(\/(?:personal|sites|teams)\/[^/]+)/i) ||
                      pathname.match(/\/:[a-z]:\/[a-z]\/((?:personal|sites|teams)\/[^/]+)/i);
    if (siteMatch && siteMatch[1]) {
      siteBasePath = siteMatch[1].startsWith('/') ? siteMatch[1] : `/${siteMatch[1]}`;
    }

    const idParam = u.searchParams.get('id') || u.searchParams.get('RootFolder') || u.searchParams.get('SourceUrl') || '';
    const parentParam = u.searchParams.get('parent') || '';
    const gaParam = u.searchParams.get('ga') || '';

    let folderPath = '';
    if (idParam) {
      folderPath = safeDecodeURIComponent(idParam);
    } else if (parentParam) {
      folderPath = safeDecodeURIComponent(parentParam);
    } else {
      folderPath = safeDecodeURIComponent(pathname);
    }

    // Se siteBasePath nao estava no pathname mas esta no inicio do idParam (ex: /personal/user/Documents/...)
    if (!siteBasePath && folderPath) {
      const idSiteMatch = folderPath.match(/^(\/(?:personal|sites|teams)\/[^/]+)/i);
      if (idSiteMatch && idSiteMatch[1]) {
        siteBasePath = idSiteMatch[1];
      }
    }

    // Determina a biblioteca raiz (Documents, Shared Documents, etc.)
    let listRootPath = '';
    if (siteBasePath && folderPath && folderPath.toLowerCase().startsWith(siteBasePath.toLowerCase() + '/')) {
      const rest = folderPath.slice(siteBasePath.length + 1);
      const libName = rest.split('/').filter(Boolean)[0];
      if (libName) {
        listRootPath = `${siteBasePath}/${libName}`;
      }
    }
    if (!listRootPath && siteBasePath) {
      listRootPath = `${siteBasePath}/Documents`;
    }

    let folderName = '';
    const pathSegments = folderPath.split('/').filter(Boolean);
    if (pathSegments.length > 0) {
      const lastSeg = pathSegments[pathSegments.length - 1];
      if (!/^(?:onedrive\.aspx|stream\.aspx|download\.aspx|guestaccess\.aspx|authorize|default\.aspx|authenticate\.aspx)$/i.test(lastSeg)) {
        folderName = lastSeg;
      }
    }

    const isPersonalConsumer = host.includes('onedrive.live.com') || host.includes('1drv.ms') || host.includes('1drv.com') || host.includes('skydrive.live.com');
    const isSharePoint = host.includes('sharepoint.') || host.includes('sharepoint-df.') || lowerPath.includes('/_layouts/15/');
    const isDirectDownloadAspx = lowerPath.includes('/_layouts/15/download.aspx');
    const isStreamAspx = lowerPath.includes('/_layouts/15/stream.aspx');
    const isShareTokenLink = /\/:[a-z]:\//i.test(pathname) || lowerPath.includes('guestaccess.aspx') || host.includes('1drv.ms') || u.searchParams.has('redeem') || u.searchParams.has('e');
    const isGuestSessionView = lowerPath.includes('/_layouts/15/onedrive.aspx') && !isShareTokenLink && (u.searchParams.has('id') || gaParam === '1');

    return {
      host,
      origin,
      siteBasePath,
      personalPath: siteBasePath,
      listRootPath,
      folderPath,
      parentPath: parentParam ? safeDecodeURIComponent(parentParam) : '',
      folderName: sanitizeName(folderName || 'OneDrive_Folder'),
      isPersonalConsumer,
      isSharePoint,
      isDirectDownloadAspx,
      isStreamAspx,
      isShareTokenLink,
      isGuestSessionView,
      hasGaParam: gaParam === '1'
    };
  } catch (err) {
    return {
      host: '',
      origin: '',
      siteBasePath: '',
      personalPath: '',
      listRootPath: '',
      folderPath: '',
      parentPath: '',
      folderName: 'OneDrive_Folder',
      isPersonalConsumer: false,
      isSharePoint: false,
      isDirectDownloadAspx: false,
      isStreamAspx: false,
      isShareTokenLink: false,
      isGuestSessionView: false,
      hasGaParam: false
    };
  }
}

/**
 * Importa cookies do navegador/extensao (FedAuth, rtFa, etc.) para a sessao isolada do OneDrive
 */
async function importOneDriveCookies(targetUrl, cookieHeader) {
  if (!targetUrl || !cookieHeader || typeof cookieHeader !== 'string') return;
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch (e) {
    return;
  }
  const host = parsed.hostname.toLowerCase();
  const pairs = cookieHeader.split(';').map(s => s.trim()).filter(Boolean);
  if (pairs.length === 0) return;

  const existing = cachedHostCookies.get(host) || new Map();
  const { app, session } = getElectronModules();
  const odSession = (app && app.isReady && app.isReady() && session)
    ? session.fromPartition(ONEDRIVE_PARTITION)
    : null;

  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!name) continue;
    existing.set(name, value);
    if (odSession && odSession.cookies) {
      try {
        await odSession.cookies.set({
          url: `${parsed.protocol}//${parsed.host}`,
          name,
          value,
          domain: host,
          path: '/',
          secure: parsed.protocol === 'https:'
        });
      } catch (eSet) {}
    }
  }
  cachedHostCookies.set(host, existing);
}

/**
 * Coleta cookies existentes para o host (memoria + sessao persistente persist:nexus_onedrive + defaultSession)
 */
async function getStoredCookiesForHost(targetUrlOrHost) {
  const jar = new Map();
  let host = '';
  try {
    host = targetUrlOrHost.includes('://') ? new URL(targetUrlOrHost).hostname.toLowerCase() : String(targetUrlOrHost || '').toLowerCase();
  } catch (e) {
    return jar;
  }
  if (!host) return jar;

  const { app, session } = getElectronModules();
  if (app && app.isReady && app.isReady() && session) {
    const sessionsToCheck = [];
    try { sessionsToCheck.push(session.defaultSession); } catch (e) {}
    try { sessionsToCheck.push(session.fromPartition(ONEDRIVE_PARTITION)); } catch (e) {}
    for (const ses of sessionsToCheck) {
      if (!ses || !ses.cookies) continue;
      try {
        const list = await ses.cookies.get({});
        for (const c of list) {
          const dom = String(c.domain || '').replace(/^\./, '').toLowerCase();
          if (dom && (host === dom || host.endsWith('.' + dom))) {
            jar.set(c.name, c.value);
          }
        }
      } catch (e) {}
    }
  }

  const mem = cachedHostCookies.get(host);
  if (mem) {
    for (const [k, v] of mem.entries()) {
      jar.set(k, v);
    }
  }
  return jar;
}

function serializeCookieJar(jar) {
  if (!jar || !(jar instanceof Map) || jar.size === 0) return '';
  return Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

/**
 * Requisicao HTTP/HTTPS resiliente com cookie jar e controle de redirecionamentos
 */
function httpRequestWithJar(targetUrl, opts = {}, cookieJar = new Map(), maxRedirects = 8) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch (e) {
      return reject(new Error(`URL inválida do OneDrive/SharePoint: ${targetUrl}`));
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const cookieStr = serializeCookieJar(cookieJar);
    const bodyStr = opts.body !== undefined && opts.body !== null ? String(opts.body) : null;

    const headers = {
      'User-Agent': DEFAULT_UA,
      'Accept': opts.accept || 'application/json;odata=verbose, text/html, */*',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      ...(cookieStr ? { Cookie: cookieStr } : {}),
      ...(bodyStr !== null ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {}),
      ...(opts.headers || {})
    };

    const req = transport.request(targetUrl, {
      method: opts.method || 'GET',
      rejectUnauthorized: false,
      headers
    }, (res) => {
      if (res.headers['set-cookie']) {
        res.headers['set-cookie'].forEach(sc => {
          const kv = sc.split(';')[0];
          const eq = kv.indexOf('=');
          if (eq > 0) {
            cookieJar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
          }
        });
      }

      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0 && opts.followRedirects !== false) {
        let nextUrl;
        try {
          nextUrl = new URL(res.headers.location, targetUrl).toString();
        } catch (e) {
          nextUrl = res.headers.location;
        }
        res.resume();
        // Se redirecionou para login da Microsoft, nao precisa continuar seguindo redirects de OAuth
        const nextLower = nextUrl.toLowerCase();
        if (nextLower.includes('login.microsoftonline.com') || nextLower.includes('login.live.com')) {
          return resolve({
            statusCode: res.statusCode,
            finalUrl: nextUrl,
            headers: res.headers,
            body: '',
            redirectedToLogin: true,
            cookies: cookieJar
          });
        }
        return httpRequestWithJar(nextUrl, { ...opts, method: 'GET', body: null }, cookieJar, maxRedirects - 1)
          .then(resolve)
          .catch(reject);
      }

      let data = '';
      const maxLen = opts.maxBodyBytes || 2 * 1024 * 1024;
      res.on('data', chunk => {
        if (data.length < maxLen) data += chunk.toString('utf8');
      });
      res.on('end', () => {
        const finalLower = targetUrl.toLowerCase();
        resolve({
          statusCode: res.statusCode,
          finalUrl: targetUrl,
          headers: res.headers,
          body: data,
          redirectedToLogin: finalLower.includes('login.microsoftonline.com') || finalLower.includes('login.live.com'),
          cookies: cookieJar
        });
      });
    });

    req.setTimeout(opts.timeoutMs || 15000, () => {
      try { req.destroy(); } catch (e) {}
      reject(new Error(`Tempo limite esgotado ao acessar ${parsed.hostname}`));
    });
    req.on('error', reject);
    if (bodyStr !== null) req.write(bodyStr);
    req.end();
  });
}

function encodeOneDriveSharingUrl(shareUrl) {
  const b64 = Buffer.from(shareUrl, 'utf8').toString('base64')
    .replace(/=+$/, '')
    .replace(/\//g, '_')
    .replace(/\+/g, '-');
  return `u!${b64}`;
}

/**
 * TIER 1: OneDrive pessoal (1drv.ms / onedrive.live.com) via API oficial api.onedrive.com/v1.0/shares
 */
async function scanConsumerOneDriveViaApi(urlStr) {
  const shareToken = encodeOneDriveSharingUrl(urlStr);
  const apiUrl = `https://api.onedrive.com/v1.0/shares/${shareToken}/driveItem?$expand=children($top=500)`;
  const res = await httpRequestWithJar(apiUrl, { accept: 'application/json', timeoutMs: 12000 }, new Map());
  if (res.statusCode !== 200 || !res.body) return null;

  let rootItem;
  try {
    rootItem = JSON.parse(res.body);
  } catch (e) {
    return null;
  }
  if (!rootItem || rootItem.error) return null;

  const files = [];

  const collectFolderChildren = async (driveId, itemId, currentFolderPath, rootFolderName, depth = 0) => {
    if (depth > 3 || files.length >= 400) return;
    let nextUrl = `https://api.onedrive.com/v1.0/shares/${shareToken}/items/${encodeURIComponent(itemId)}/children?$top=500`;
    while (nextUrl && files.length < 400) {
      const chRes = await httpRequestWithJar(nextUrl, { accept: 'application/json', timeoutMs: 12000 }, new Map());
      if (chRes.statusCode !== 200) break;
      const chJson = JSON.parse(chRes.body);
      const list = Array.isArray(chJson.value) ? chJson.value : [];
      for (const child of list) {
        const cName = sanitizeName(child.name || 'OneDrive_File');
        if (child.folder) {
          await collectFolderChildren(driveId, child.id, `${currentFolderPath}/${cName}`, rootFolderName, depth + 1);
        } else if (child.file || child['@content.downloadUrl']) {
          const sz = parseInt(child.size, 10) || 0;
          const dlUrl = child['@content.downloadUrl'] || '';
          files.push({
            id: `onedrive_${child.id || Date.now()}_${files.length}`,
            fileId: child.id || `od_${files.length}`,
            numericId: child.id || `od_${files.length}`,
            name: cName,
            size: sz,
            sizeFormatted: sz > 0 ? formatBytes(sz) : 'Download Direto',
            relativePath: `${currentFolderPath}/${cName}`,
            folderName: rootFolderName,
            folderPath: currentFolderPath,
            preserveRelativePath: true,
            service: 'Microsoft OneDrive',
            isHttpDirect: true,
            url: dlUrl || urlStr,
            sourceUrl: urlStr,
            originalUrl: urlStr,
            directUrl: dlUrl,
            downloadUrl: dlUrl,
            oneDriveUrl: urlStr,
            oneDriveDirectUrl: dlUrl,
            oneDriveCookie: ''
          });
        }
      }
      nextUrl = chJson['@odata.nextLink'] || null;
    }
  };

  if (rootItem.folder) {
    const rootName = sanitizeName(rootItem.name || 'OneDrive_Folder');
    const children = Array.isArray(rootItem.children) ? rootItem.children : [];
    for (const child of children) {
      const cName = sanitizeName(child.name || 'OneDrive_File');
      if (child.folder) {
        await collectFolderChildren(rootItem.parentReference?.driveId, child.id, `${rootName}/${cName}`, rootName, 1);
      } else {
        const sz = parseInt(child.size, 10) || 0;
        const dlUrl = child['@content.downloadUrl'] || '';
        files.push({
          id: `onedrive_${child.id || Date.now()}_${files.length}`,
          fileId: child.id || `od_${files.length}`,
          numericId: child.id || `od_${files.length}`,
          name: cName,
          size: sz,
          sizeFormatted: sz > 0 ? formatBytes(sz) : 'Download Direto',
          relativePath: `${rootName}/${cName}`,
          folderName: rootName,
          folderPath: rootName,
          preserveRelativePath: true,
          service: 'Microsoft OneDrive',
          isHttpDirect: true,
          url: urlStr,
          sourceUrl: urlStr,
          originalUrl: urlStr,
          directUrl: dlUrl,
          downloadUrl: dlUrl,
          oneDriveUrl: urlStr,
          oneDriveDirectUrl: dlUrl,
          oneDriveCookie: ''
        });
      }
    }
    let nextLink = rootItem['children@odata.nextLink'] || null;
    while (nextLink && files.length < 400) {
      const chRes = await httpRequestWithJar(nextLink, { accept: 'application/json', timeoutMs: 12000 }, new Map());
      if (chRes.statusCode !== 200) break;
      const chJson = JSON.parse(chRes.body);
      for (const child of (chJson.value || [])) {
        const cName = sanitizeName(child.name || 'OneDrive_File');
        if (child.folder) {
          await collectFolderChildren(rootItem.parentReference?.driveId, child.id, `${rootName}/${cName}`, rootName, 1);
        } else {
          const sz = parseInt(child.size, 10) || 0;
          const dlUrl = child['@content.downloadUrl'] || '';
          files.push({
            id: `onedrive_${child.id || Date.now()}_${files.length}`,
            fileId: child.id || `od_${files.length}`,
            numericId: child.id || `od_${files.length}`,
            name: cName,
            size: sz,
            sizeFormatted: sz > 0 ? formatBytes(sz) : 'Download Direto',
            relativePath: `${rootName}/${cName}`,
            folderName: rootName,
            folderPath: rootName,
            preserveRelativePath: true,
            service: 'Microsoft OneDrive',
            isHttpDirect: true,
            url: dlUrl || urlStr,
            sourceUrl: urlStr,
            originalUrl: urlStr,
            directUrl: dlUrl,
            downloadUrl: dlUrl,
            oneDriveUrl: urlStr,
            oneDriveDirectUrl: dlUrl,
            oneDriveCookie: ''
          });
        }
      }
      nextLink = chJson['@odata.nextLink'] || null;
    }
  } else {
    const fName = sanitizeName(rootItem.name || 'OneDrive_File');
    const sz = parseInt(rootItem.size, 10) || 0;
    const dlUrl = rootItem['@content.downloadUrl'] || '';
    files.push({
      id: `onedrive_${rootItem.id || Date.now()}`,
      fileId: rootItem.id || 'od_single',
      numericId: rootItem.id || 'od_single',
      name: fName,
      size: sz,
      sizeFormatted: sz > 0 ? formatBytes(sz) : 'Download Direto',
      relativePath: fName,
      folderName: null,
      isAvulso: true,
      isSingleFile: true,
      service: 'Microsoft OneDrive',
      isHttpDirect: true,
      url: urlStr,
      sourceUrl: urlStr,
      originalUrl: urlStr,
      directUrl: dlUrl,
      downloadUrl: dlUrl,
      oneDriveUrl: urlStr,
      oneDriveDirectUrl: dlUrl,
      oneDriveCookie: ''
    });
  }

  return files.length > 0 ? files : null;
}

/**
 * TIER 2: SharePoint / OneDrive for Business via API nativa RenderListDataAsStream (com paginacao e subpastas)
 */
async function fetchSharePointFolderViaApi(parsedInfo, originalUrl, cookieJar, depth = 0, relativeFolderPrefix = '', rootFolderDisplay = '') {
  if (!parsedInfo || !parsedInfo.origin || !parsedInfo.siteBasePath || !parsedInfo.folderPath) return null;
  if (depth > 3) return [];

  const listRoot = parsedInfo.listRootPath || `${parsedInfo.siteBasePath}/Documents`;
  const targetFolder = parsedInfo.folderPath;
  const rootName = rootFolderDisplay || parsedInfo.folderName || 'OneDrive_Folder';
  const currentPrefix = relativeFolderPrefix || rootName;
  const cookieHeader = serializeCookieJar(cookieJar);

  const collectedFiles = [];
  const subFolders = [];

  let nextQuery = `?@a1=${encodeURIComponent(`'${listRoot}'`)}&RootFolder=${encodeURIComponent(targetFolder)}&TryNewExperienceSingle=TRUE`;
  let pageGuard = 0;

  while (nextQuery && pageGuard < 20 && collectedFiles.length < 500) {
    pageGuard++;
    const endpoint = `${parsedInfo.origin}${parsedInfo.siteBasePath}/_api/web/GetListUsingPath(DecodedUrl=@a1)/RenderListDataAsStream${nextQuery}`;
    const payload = JSON.stringify({
      parameters: {
        RenderOptions: 5707527,
        AddRequiredFields: true,
        AllowMultipleValueFilterForTaxonomyFields: true
      }
    });

    const res = await httpRequestWithJar(endpoint, {
      method: 'POST',
      accept: 'application/json;odata=verbose',
      headers: {
        'Content-Type': 'application/json;odata=verbose',
        'Referer': originalUrl,
        'Origin': parsedInfo.origin
      },
      body: payload,
      followRedirects: false,
      timeoutMs: 15000
    }, cookieJar);

    if (res.statusCode !== 200 || !res.body) {
      if (pageGuard === 1) return null;
      break;
    }

    let data;
    try {
      data = JSON.parse(res.body);
    } catch (e) {
      if (pageGuard === 1) return null;
      break;
    }

    const listData = data.ListData || (data.d && data.d.ListData) || data;
    const rows = Array.isArray(listData.Row) ? listData.Row : [];

    for (const row of rows) {
      const fName = sanitizeName(row.FileLeafRef || row.LinkFilename || '');
      const fRef = row.FileRef || `${targetFolder}/${fName}`;
      const isDir = String(row.FSObjType) === '1';
      if (!fName) continue;

      if (isDir) {
        subFolders.push({
          name: fName,
          path: fRef
        });
      } else {
        const sizeBytes = parseSizeStrToBytes(row.File_x0020_Size || row.FileSizeDisplay || row.SMTotalFileStreamSize || 0);
        const uniqueId = row.UniqueId ? String(row.UniqueId).replace(/[{}]/g, '') : '';
        const dlUrl = `${parsedInfo.origin}${parsedInfo.siteBasePath}/_layouts/15/download.aspx?SourceUrl=${encodeURIComponent(fRef)}`;
        const idHash = uniqueId || Buffer.from(fRef).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);

        collectedFiles.push({
          id: `onedrive_${idHash}`,
          fileId: idHash,
          numericId: uniqueId || idHash,
          name: fName,
          size: sizeBytes,
          sizeFormatted: sizeBytes > 0 ? formatBytes(sizeBytes) : 'Download Direto',
          relativePath: `${currentPrefix}/${fName}`,
          folderName: rootName,
          folderPath: currentPrefix,
          preserveRelativePath: true,
          service: 'Microsoft OneDrive',
          isHttpDirect: true,
          url: dlUrl || originalUrl,
          sourceUrl: originalUrl,
          originalUrl: originalUrl,
          directUrl: dlUrl,
          downloadUrl: dlUrl,
          oneDriveUrl: originalUrl,
          oneDriveDirectUrl: dlUrl,
          oneDriveCookie: cookieHeader,
          cookieHeader: cookieHeader,
          referer: `${parsedInfo.origin}/`
        });
      }
    }

    if (listData.NextHref && typeof listData.NextHref === 'string') {
      const rawNext = listData.NextHref.startsWith('?') ? listData.NextHref.slice(1) : listData.NextHref;
      nextQuery = `?@a1=${encodeURIComponent(`'${listRoot}'`)}&${rawNext}`;
    } else {
      nextQuery = null;
    }
  }

  for (const sf of subFolders) {
    if (collectedFiles.length >= 500) break;
    const subFiles = await fetchSharePointFolderViaApi(
      { ...parsedInfo, folderPath: sf.path, folderName: sf.name },
      originalUrl,
      cookieJar,
      depth + 1,
      `${currentPrefix}/${sf.name}`,
      rootName
    );
    if (Array.isArray(subFiles) && subFiles.length > 0) {
      collectedFiles.push(...subFiles);
    }
  }

  return collectedFiles;
}

/**
 * TIER 3: Scanner Electron isolado e blindado contra crash (persist:nexus_onedrive, sandbox, contextIsolation)
 */
async function scanOneDriveViaIsolatedElectron(urlStr, initialParsed) {
  const { app, BrowserWindow, session } = getElectronModules();
  if (!BrowserWindow || !app || (typeof app.isReady === 'function' && !app.isReady())) {
    throw new Error('Ambiente Electron não disponível para abrir a sessão do OneDrive/SharePoint.');
  }

  const odSession = session ? session.fromPartition(ONEDRIVE_PARTITION) : null;

  return new Promise(async (resolve, reject) => {
    let settled = false;
    let win = null;

    const safeClose = () => {
      try {
        if (win && !win.isDestroyed()) {
          win.removeAllListeners();
          win.destroy();
        }
      } catch (e) {}
      win = null;
    };

    const finishResolve = (val) => {
      if (settled) return;
      settled = true;
      safeClose();
      resolve(val);
    };

    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      safeClose();
      reject(err);
    };

    try {
      win = new BrowserWindow({
        width: 1280,
        height: 900,
        show: false,
        webPreferences: {
          partition: ONEDRIVE_PARTITION,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          backgroundThrottling: false
        }
      });

      win.webContents.setUserAgent(DEFAULT_UA);
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

      win.webContents.on('render-process-gone', (_evt, details) => {
        console.warn('[OneDrive Scanner] Processo de renderizacao encerrado:', details && details.reason);
        finishReject(new Error('O carregador do OneDrive foi interrompido. Tente novamente ou use a Extensão Nexus diretamente na aba do navegador.'));
      });

      win.on('closed', () => {
        win = null;
      });

      // loadURL pode lancar ERR_ABORTED (-3) quando o SharePoint redireciona imediatamente; isso e benigno
      try {
        await win.loadURL(urlStr, { userAgent: DEFAULT_UA });
      } catch (loadErr) {
        const msg = String((loadErr && loadErr.message) || '');
        if (!msg.includes('ERR_ABORTED') && !msg.includes('(-3)')) {
          throw loadErr;
        }
      }

      let attempts = 0;
      let filesFound = [];
      let pageTitle = '';
      let redirectedToLogin = false;
      let apiFilesFromPage = null;

      while (attempts < 12 && !settled && win && !win.isDestroyed()) {
        await new Promise(r => setTimeout(r, 1000));
        if (settled || !win || win.isDestroyed()) break;
        attempts++;

        let currentNavUrl = '';
        try {
          currentNavUrl = win.webContents.getURL() || '';
        } catch (e) {
          break;
        }

        const navLower = currentNavUrl.toLowerCase();
        if (navLower.includes('login.microsoftonline.com') || navLower.includes('login.live.com')) {
          redirectedToLogin = true;
          if (attempts >= 2) break;
          continue;
        }

        let evalResult = null;
        try {
          evalResult = await win.webContents.executeJavaScript(`
            (async () => {
              try {
                const currentUrl = window.location.href;
                const rawTitle = document.title || '';
                const cleanTitle = rawTitle.replace(/\\s*-\\s*(?:OneDrive|SharePoint).*$/i, '').trim();

                // 1. Tenta consultar a API oficial RenderListDataAsStream dentro do contexto autenticado da pagina
                const u = new URL(currentUrl);
                const idParam = u.searchParams.get('id') || u.searchParams.get('RootFolder') || '';
                const siteMatch = u.pathname.match(/^(\\/(?:personal|sites|teams)\\/[^/]+)/i) ||
                                  (idParam ? decodeURIComponent(idParam).match(/^(\\/(?:personal|sites|teams)\\/[^/]+)/i) : null);
                if (siteMatch && idParam) {
                  const siteBase = siteMatch[1];
                  const decodedId = decodeURIComponent(idParam);
                  const rest = decodedId.toLowerCase().startsWith(siteBase.toLowerCase() + '/')
                    ? decodedId.slice(siteBase.length + 1)
                    : '';
                  const libName = rest.split('/').filter(Boolean)[0] || 'Documents';
                  const listRoot = siteBase + '/' + libName;
                  const apiEndpoint = u.origin + siteBase + "/_api/web/GetListUsingPath(DecodedUrl=@a1)/RenderListDataAsStream?@a1=" + encodeURIComponent("'" + listRoot + "'") + "&RootFolder=" + encodeURIComponent(decodedId) + "&TryNewExperienceSingle=TRUE";
                  const resp = await fetch(apiEndpoint, {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                      'Accept': 'application/json;odata=verbose',
                      'Content-Type': 'application/json;odata=verbose'
                    },
                    body: JSON.stringify({ parameters: { RenderOptions: 5707527, AddRequiredFields: true } })
                  });
                  if (resp.ok) {
                    const data = await resp.json();
                    const rows = (data && data.ListData && Array.isArray(data.ListData.Row)) ? data.ListData.Row : [];
                    if (rows.length > 0) {
                      return {
                        title: cleanTitle,
                        currentUrl,
                        apiRows: rows.map(r => ({
                          name: r.FileLeafRef || r.LinkFilename || '',
                          fileRef: r.FileRef || '',
                          size: r.File_x0020_Size || r.FileSizeDisplay || 0,
                          uniqueId: r.UniqueId || '',
                          isFolder: String(r.FSObjType) === '1'
                        }))
                      };
                    }
                  }
                }

                // 2. Fallback: leitura direta das linhas renderizadas no DOM
                const rows = Array.from(document.querySelectorAll('[data-automationid="DetailsRow"], [role="row"]'));
                const parsedFiles = [];
                rows.forEach(r => {
                  const nameEl = r.querySelector('[data-automationid="name"], button[data-automationid="FieldRenderer-name"], a[href], button[data-automationid="name"]');
                  const textContent = (r.innerText || '').trim();
                  const lines = textContent.split('\\n').map(l => l.trim()).filter(Boolean);
                  const fileName = nameEl ? (nameEl.innerText || nameEl.getAttribute('title') || '').trim() : (lines[0] || '');
                  if (!fileName || /^(nome|name|modificado|modified|tamanho|file size)/i.test(fileName)) return;

                  let sizeStr = '';
                  for (const l of lines) {
                    const m = l.match(/\\d+(?:[.,]\\d+)?\\s*(?:TB|GB|MB|KB|Bytes)\\b/i);
                    if (m) { sizeStr = m[0]; break; }
                  }
                  if (fileName && (fileName.includes('.') || sizeStr)) {
                    parsedFiles.push({ name: fileName, sizeStr });
                  }
                });

                return {
                  title: cleanTitle && !/entrar|sign in|redirecting/i.test(cleanTitle) ? cleanTitle : '',
                  files: parsedFiles,
                  currentUrl
                };
              } catch (err) {
                return { error: err.message, files: [] };
              }
            })();
          `);
        } catch (jsErr) {
          // Navegacao em andamento; tenta novamente no proximo tick
          continue;
        }

        if (evalResult && Array.isArray(evalResult.apiRows) && evalResult.apiRows.length > 0) {
          apiFilesFromPage = evalResult.apiRows;
          if (evalResult.title) pageTitle = evalResult.title;
          break;
        }
        if (evalResult && Array.isArray(evalResult.files) && evalResult.files.length > 0) {
          filesFound = evalResult.files;
          if (evalResult.title) pageTitle = evalResult.title;
          break;
        }
      }

      if (settled) return;

      const finalUrl = (win && !win.isDestroyed()) ? (win.webContents.getURL() || urlStr) : urlStr;
      const finalParsed = parseOneDriveUrl(finalUrl);

      // Captura cookies da sessao isolada
      let sessionCookieHeader = '';
      try {
        if (odSession && odSession.cookies) {
          const targetDomain = finalParsed.host || initialParsed.host;
          const allCookies = await odSession.cookies.get({});
          const matched = allCookies.filter(c => {
            const dom = String(c.domain || '').replace(/^\./, '').toLowerCase();
            return dom && targetDomain && (targetDomain === dom || targetDomain.endsWith('.' + dom));
          });
          if (matched.length > 0) {
            sessionCookieHeader = matched.map(c => `${c.name}=${c.value}`).join('; ');
            await importOneDriveCookies(finalUrl, sessionCookieHeader);
          }
        }
      } catch (eCookie) {}

      if (redirectedToLogin && (!apiFilesFromPage || apiFilesFromPage.length === 0) && filesFound.length === 0) {
        const folderHint = initialParsed.folderName && initialParsed.folderName !== 'OneDrive_Folder'
          ? ` ("${initialParsed.folderName}")`
          : '';
        return finishReject(new Error(
          `Este link do OneDrive/SharePoint${folderHint} exige autenticação ou cookie de sessão da pasta (link do tipo onedrive.aspx?id=...&ga=1 sem token público). ` +
          `Abra esta pasta no navegador com a Extensão Nexus ativa para capturar todos os arquivos e a sessão automaticamente, OU cole o link original de compartilhamento (/:f:/g/... ou 1drv.ms/...).`
        ));
      }

      const origin = finalParsed.origin || initialParsed.origin;
      const siteBasePath = finalParsed.siteBasePath || initialParsed.siteBasePath;
      const folderPath = finalParsed.folderPath || initialParsed.folderPath;
      const folderName = sanitizeName(
        (pageTitle && !/^(authorize|redirecting|entrar|sign in)$/i.test(pageTitle))
          ? pageTitle
          : (finalParsed.folderName !== 'OneDrive_Folder' ? finalParsed.folderName : initialParsed.folderName)
      );

      const resultList = [];

      if (Array.isArray(apiFilesFromPage) && apiFilesFromPage.length > 0) {
        apiFilesFromPage.filter(r => !r.isFolder && r.name).forEach((r, idx) => {
          const fName = sanitizeName(r.name);
          const bytes = parseSizeStrToBytes(r.size);
          const fileServerPath = r.fileRef || (folderPath ? `${folderPath}/${fName}` : fName);
          const dlUrl = (origin && siteBasePath && fileServerPath)
            ? `${origin}${siteBasePath}/_layouts/15/download.aspx?SourceUrl=${encodeURIComponent(fileServerPath)}`
            : (urlStr + (urlStr.includes('?') ? '&download=1' : '?download=1'));
          const uid = r.uniqueId ? String(r.uniqueId).replace(/[{}]/g, '') : `od_api_${Date.now()}_${idx}`;
          resultList.push({
            id: `onedrive_${uid}`,
            fileId: uid,
            numericId: uid,
            name: fName,
            size: bytes,
            sizeFormatted: bytes > 0 ? formatBytes(bytes) : 'Download Direto',
            relativePath: `${folderName}/${fName}`,
            folderName: folderName,
            folderPath: folderName,
            preserveRelativePath: true,
            service: 'Microsoft OneDrive',
            isHttpDirect: true,
            url: dlUrl || urlStr,
            sourceUrl: urlStr,
            originalUrl: urlStr,
            directUrl: dlUrl,
            downloadUrl: dlUrl,
            oneDriveUrl: urlStr,
            oneDriveDirectUrl: dlUrl,
            oneDriveCookie: sessionCookieHeader,
            cookieHeader: sessionCookieHeader,
            referer: origin ? `${origin}/` : 'https://sharepoint.com/'
          });
        });
      } else {
        filesFound.forEach((f, idx) => {
          const fName = sanitizeName(f.name);
          const bytes = parseSizeStrToBytes(f.sizeStr);
          let fileDirectUrl = '';
          if (origin && siteBasePath && folderPath) {
            const fileServerPath = `${folderPath}/${fName}`;
            fileDirectUrl = `${origin}${siteBasePath}/_layouts/15/download.aspx?SourceUrl=${encodeURIComponent(fileServerPath)}`;
          } else {
            fileDirectUrl = urlStr + (urlStr.includes('?') ? '&download=1' : '?download=1');
          }
          resultList.push({
            id: `onedrive_file_${Date.now()}_${idx}`,
            fileId: `od_f_${idx}`,
            numericId: `od_f_${idx}`,
            name: fName,
            size: bytes,
            sizeFormatted: bytes > 0 ? formatBytes(bytes) : (f.sizeStr || 'Download Direto'),
            relativePath: `${folderName}/${fName}`,
            folderName: folderName,
            folderPath: folderName,
            preserveRelativePath: true,
            service: 'Microsoft OneDrive',
            isHttpDirect: true,
            url: fileDirectUrl || urlStr,
            sourceUrl: urlStr,
            originalUrl: urlStr,
            directUrl: fileDirectUrl,
            downloadUrl: fileDirectUrl,
            oneDriveUrl: urlStr,
            oneDriveDirectUrl: fileDirectUrl,
            oneDriveCookie: sessionCookieHeader,
            cookieHeader: sessionCookieHeader,
            referer: origin ? `${origin}/` : 'https://sharepoint.com/'
          });
        });
      }

      console.log(`[OneDrive Scanner] Concluido: ${resultList.length} arquivo(s). Pasta: "${folderName}" | Cookies: ${sessionCookieHeader ? 'SIM' : 'NAO'}`);
      finishResolve(resultList);
    } catch (err) {
      console.error('[OneDrive Scanner] Erro capturado com seguranca:', err.message);
      finishReject(err);
    }
  });
}

/**
 * Escaneamento universal de qualquer link do Microsoft OneDrive / SharePoint
 */
async function scanOneDriveLink(urlStr, options = {}) {
  const cleanUrl = String(urlStr || '').trim();
  console.log('[OneDrive Scanner] Iniciando escaneamento universal para:', cleanUrl);

  const initialParsed = parseOneDriveUrl(cleanUrl);
  if (options.cookieHeader) {
    await importOneDriveCookies(cleanUrl, options.cookieHeader);
  }

  // Caso 0: Link direto /_layouts/15/download.aspx?SourceUrl=...
  if (initialParsed.isDirectDownloadAspx) {
    const fName = sanitizeName(initialParsed.folderName || 'OneDrive_File');
    const cookieJar = await getStoredCookiesForHost(cleanUrl);
    const cookieStr = serializeCookieJar(cookieJar);
    return [{
      id: `onedrive_${Buffer.from(cleanUrl).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`,
      fileId: 'od_direct',
      numericId: 'od_direct',
      name: fName,
      size: 0,
      sizeFormatted: 'Download Direto',
      relativePath: fName,
      folderName: null,
      isAvulso: true,
      isSingleFile: true,
      service: 'Microsoft OneDrive',
      isHttpDirect: true,
      url: cleanUrl,
      sourceUrl: cleanUrl,
      originalUrl: cleanUrl,
      directUrl: cleanUrl,
      downloadUrl: cleanUrl,
      oneDriveUrl: cleanUrl,
      oneDriveDirectUrl: cleanUrl,
      oneDriveCookie: cookieStr,
      cookieHeader: cookieStr,
      referer: initialParsed.origin ? `${initialParsed.origin}/` : 'https://sharepoint.com/'
    }];
  }

  // Tier 1: OneDrive pessoal (1drv.ms / onedrive.live.com) via API pura
  if (initialParsed.isPersonalConsumer) {
    try {
      const apiItems = await scanConsumerOneDriveViaApi(cleanUrl);
      if (apiItems && apiItems.length > 0) {
        console.log(`[OneDrive Scanner] Tier 1 (OneDrive API) retornou ${apiItems.length} arquivo(s).`);
        return apiItems;
      }
    } catch (eTier1) {
      console.warn('[OneDrive Scanner] Aviso no Tier 1 (OneDrive API):', eTier1.message);
    }
  }

  // Tier 2: SharePoint / OneDrive for Business via HTTP + RenderListDataAsStream (sem BrowserWindow!)
  if (initialParsed.isSharePoint) {
    try {
      const cookieJar = await getStoredCookiesForHost(cleanUrl);
      let workingParsed = initialParsed;
      let needsHttpProbe = initialParsed.isShareTokenLink || !cookieJar.has('FedAuth');

      if (needsHttpProbe) {
        const probe = await httpRequestWithJar(cleanUrl, {
          method: 'GET',
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          timeoutMs: 12000
        }, cookieJar);

        if (probe.cookies && probe.cookies.size > 0 && probe.cookies.has('FedAuth')) {
          await importOneDriveCookies(probe.finalUrl || cleanUrl, serializeCookieJar(probe.cookies));
        }

        if (probe.redirectedToLogin) {
          // Sem cookie FedAuth e redirecionou direto para login.microsoftonline.com!
          // Nao precisa nem abrir BrowserWindow oculto que trava/crasha — responde de forma clara e instantanea!
          const folderHint = initialParsed.folderName && initialParsed.folderName !== 'OneDrive_Folder'
            ? ` ("${initialParsed.folderName}")`
            : '';
          throw new Error(
            `Esta pasta do OneDrive/SharePoint${folderHint} redirecionou para login da Microsoft porque o link colado (onedrive.aspx?id=...&ga=1) não contém o token público de compartilhamento. ` +
            `Para baixar: (1) abra essa pasta no navegador com a Extensão Nexus ativa (ela captura todos os arquivos e a sessão FedAuth automaticamente), OU (2) cole aqui o link original de compartilhamento (/:f:/g/... ou 1drv.ms/...).`
          );
        }

        if (probe.finalUrl && probe.finalUrl !== cleanUrl && isOneDriveUrl(probe.finalUrl)) {
          workingParsed = parseOneDriveUrl(probe.finalUrl);
        }
      }

      if (workingParsed.origin && workingParsed.siteBasePath && workingParsed.folderPath) {
        const spFiles = await fetchSharePointFolderViaApi(workingParsed, cleanUrl, cookieJar);
        if (spFiles && spFiles.length > 0) {
          console.log(`[OneDrive Scanner] Tier 2 (SharePoint REST API) retornou ${spFiles.length} arquivo(s) da pasta "${workingParsed.folderName}".`);
          return spFiles;
        }
      }
    } catch (eTier2) {
      if (eTier2 && /redirecionou para login|token público|autenticação/i.test(eTier2.message)) {
        throw eTier2;
      }
      console.warn('[OneDrive Scanner] Aviso no Tier 2 (SharePoint REST API):', eTier2.message);
    }
  }

  // Tier 3: Fallback isolado e blindado no Electron
  return await scanOneDriveViaIsolatedElectron(cleanUrl, initialParsed);
}

/**
 * Resolve o link direto de download e cookies para Microsoft OneDrive / SharePoint
 */
async function resolveOneDriveDirectUrl(fsId, oneDriveUrl, directUrl, existingCookie = '') {
  console.log('[OneDrive Resolver] Resolvendo link direto e cookies para OneDrive/SharePoint...');

  const targetReferenceUrl = directUrl || oneDriveUrl || '';
  if (existingCookie && targetReferenceUrl) {
    await importOneDriveCookies(targetReferenceUrl, existingCookie);
  }

  // Se for link @content.downloadUrl do OneDrive pessoal (ja pre-assinado)
  if (directUrl && /microsoftpersonalcontent\.com|public\.bl\.files\.1drv\.com|public\.dm\.files\.1drv\.com|1drv\.com\/download/i.test(directUrl)) {
    return {
      directUrl,
      referer: 'https://onedrive.live.com/',
      cookie: existingCookie || ''
    };
  }

  const parsed = parseOneDriveUrl(oneDriveUrl || directUrl || '');
  const cookieJar = await getStoredCookiesForHost(targetReferenceUrl || 'https://sharepoint.com');
  let hasFedAuth = cookieJar.has('FedAuth') || (existingCookie && existingCookie.includes('FedAuth='));

  // Se FedAuth estiver ausente e tivermos link de compartilhamento, tenta adquirir via HTTP puro (sem abrir BrowserWindow!)
  if (!hasFedAuth && oneDriveUrl && parsed.isShareTokenLink) {
    try {
      const probe = await httpRequestWithJar(oneDriveUrl, { method: 'GET', timeoutMs: 12000 }, cookieJar);
      if (probe.cookies && probe.cookies.has('FedAuth')) {
        await importOneDriveCookies(oneDriveUrl, serializeCookieJar(probe.cookies));
        hasFedAuth = true;
      }
    } catch (eHttpAuth) {}
  }

  const sessionCookieHeader = serializeCookieJar(cookieJar) || existingCookie || '';
  const referer = parsed.origin ? `${parsed.origin}/` : 'https://sharepoint.com/';

  console.log(`[OneDrive Resolver] Cookies prontos (${cookieJar.size}) | FedAuth: ${hasFedAuth ? 'SIM' : 'NAO'}`);

  if (directUrl && typeof directUrl === 'string' && directUrl.startsWith('http')) {
    return {
      directUrl,
      referer,
      cookie: sessionCookieHeader
    };
  }

  if (oneDriveUrl && typeof oneDriveUrl === 'string') {
    if (parsed.isPersonalConsumer) {
      const items = await scanConsumerOneDriveViaApi(oneDriveUrl);
      if (items && items[0] && items[0].directUrl) {
        return {
          directUrl: items[0].directUrl,
          referer: 'https://onedrive.live.com/',
          cookie: sessionCookieHeader
        };
      }
    }
    if (parsed.origin && parsed.siteBasePath && parsed.folderPath) {
      const generated = `${parsed.origin}${parsed.siteBasePath}/_layouts/15/download.aspx?SourceUrl=${encodeURIComponent(parsed.folderPath)}`;
      return {
        directUrl: generated,
        referer,
        cookie: sessionCookieHeader
      };
    }
  }

  throw new Error('Não foi possível gerar o link de download direto do Microsoft OneDrive / SharePoint.');
}

module.exports = {
  isOneDriveUrl,
  parseOneDriveUrl,
  importOneDriveCookies,
  scanOneDriveLink,
  resolveOneDriveDirectUrl
};
