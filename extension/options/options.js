// Nexus Downloader - Options Script
document.addEventListener('DOMContentLoaded', async () => {
  const inputTorbox = document.getElementById('opt-torbox-key');
  const btnPasteTorbox = document.getElementById('btn-paste-torbox');
  const btnTestTorbox = document.getElementById('btn-test-torbox');
  const torboxStatus = document.getElementById('torbox-status-badge');
  const optTorboxHint = document.getElementById('opt-torbox-hint');
  const optChkExtensionOnly = document.getElementById('opt-chk-extension-only');
  const optEngineTitle = document.getElementById('opt-engine-title');
  const optEngineDesc = document.getElementById('opt-engine-desc');
  const radioEngines = document.querySelectorAll('input[name="downloadEngine"]');
  const optHudEnabled = document.getElementById('opt-hud-enabled');
  const modeCards = document.querySelectorAll('.mode-card');
  const chkTelemetry = document.getElementById('opt-telemetry');
  const btnSave = document.getElementById('btn-save-all');
  const saveStatus = document.getElementById('save-status-text');
  const navBtns = document.querySelectorAll('.nav-btn');
  const tabSections = document.querySelectorAll('.tab-section');

  const optDownloadFolder = document.getElementById('opt-download-folder');
  const optFolderDesc = document.getElementById('opt-folder-desc');
  const optBtnOpenFolder = document.getElementById('opt-btn-open-folder');
  const optAutoCapture = document.getElementById('opt-auto-capture');
  const serviceRoutingList = document.getElementById('service-routing-list');
  const btnRoutingAllTorbox = document.getElementById('btn-routing-all-torbox');
  const btnRoutingAllNexus = document.getElementById('btn-routing-all-nexus');
  const btnRoutingReset = document.getElementById('btn-routing-reset');

  const ROUTING_SERVICES = [
    { key: 'datanodes', name: 'DataNodes', domain: 'datanodes.to', defaultMode: 'torbox_nexus' },
    { key: '1fichier', name: '1Fichier', domain: '1fichier.com', defaultMode: 'torbox_nexus' },
    { key: 'filekeeper', name: 'FileKeeper', domain: 'filekeeper.net', defaultMode: 'torbox_nexus' },
    { key: 'rapidgator', name: 'Rapidgator', domain: 'rapidgator.net / rg.to', defaultMode: 'torbox_nexus' },
    { key: 'mega', name: 'MEGA', domain: 'mega.nz / mega.io', defaultMode: 'torbox_nexus' },
    { key: 'megaup', name: 'MegaUp', domain: 'megaup.net', defaultMode: 'torbox_nexus' },
    { key: 'torrent', name: 'Torrents / Magnet', domain: 'magnet:? / .torrent', defaultMode: 'torbox_nexus' },
    { key: 'mediafire', name: 'MediaFire', domain: 'mediafire.com', defaultMode: 'nexus_only' },
    { key: 'gdrive', name: 'Google Drive', domain: 'drive.google.com', defaultMode: 'nexus_only' },
    { key: 'gofile', name: 'GoFile', domain: 'gofile.io', defaultMode: 'nexus_only' },
    { key: 'bunkr', name: 'Bunkr', domain: 'bunkr.* / balbums', defaultMode: 'nexus_only' },
    { key: 'pixeldrain', name: 'PixelDrain', domain: 'pixeldrain.com', defaultMode: 'nexus_only' },
    { key: 'terabox', name: 'TeraBox', domain: 'terabox / 1024tera', defaultMode: 'nexus_only' },
    { key: 'onedrive', name: 'Microsoft OneDrive', domain: 'onedrive / 1drv.ms', defaultMode: 'nexus_only' },
    { key: 'send', name: 'Send.cm / Send.now', domain: 'send.cm / send.now', defaultMode: 'torbox_nexus' },
    { key: 'vik1ngfile', name: 'Vik1ngFile', domain: 'vik1ngfile.com', defaultMode: 'nexus_only' },
    { key: 'filester', name: 'Filester', domain: 'filester.me / .sh', defaultMode: 'nexus_only' },
    { key: 'fileditch', name: 'FileDitch', domain: 'fileditchfiles.st', defaultMode: 'nexus_only' },
    { key: 'turbo', name: 'Turbo.cr', domain: 'turbo.cr', defaultMode: 'nexus_only' },
    { key: 'drime', name: 'Drime Cloud', domain: 'drime.cloud', defaultMode: 'nexus_only' },
    { key: 'multiup', name: 'MultiUp Mirrors', domain: 'multiup.io / multiup.org', defaultMode: 'torbox_nexus' },
    { key: 'playstation', name: 'PlayStation CDN', domain: '*.dl.playstation.net (.pkg)', defaultMode: 'nexus_only' }
  ];

  let learnedExtraServices = [];

  function isKnownBuiltInDomain(dom) {
    const d = String(dom || '').toLowerCase();
    return ['datanodes', '1fichier', 'filekeeper', 'rapidgator', 'rg.to', 'mega.nz', 'mega.co.nz', 'mega.io', 'megaup', 'mediafire', 'drive.google', 'gofile', 'bunkr', 'balbums', 'pixeldrain', 'terabox', '1024tera', 'onedrive', '1drv.ms', 'sharepoint', 'send.cm', 'send.now', 'sendit.cloud', 'vik1ng', 'viking', 'filester', 'fileditch', 'turbo.cr', 'drime.cloud', 'multiup', 'playstation.net'].some(k => d.includes(k));
  }

  function buildDefaultRoutingModes() {
    const map = {};
    ROUTING_SERVICES.forEach(s => { map[s.key] = s.defaultMode; });
    return map;
  }

  let selectedMode = 'supported';
  let savedTorboxKey = '';
  let savedDownloadFolder = 'Nexus Downloads';
  let bridgeTorboxConfigured = false;
  let serviceRoutingModes = buildDefaultRoutingModes();

  function renderServiceRoutingList() {
    if (!serviceRoutingList) return;
    const allItems = [...ROUTING_SERVICES, ...learnedExtraServices];
    serviceRoutingList.innerHTML = allItems.map(svc => {
      const activeMode = serviceRoutingModes[svc.key] || svc.defaultMode;
      return `
        <div class="service-routing-row" data-service="${svc.key}">
          <div class="service-routing-meta">
            <span class="service-routing-name">${svc.name}</span>
            <span class="service-routing-domain">${svc.domain}</span>
          </div>
          <div class="tri-stage-group" role="radiogroup" aria-label="Roteamento ${svc.name}">
            <button type="button" class="tri-stage-btn ${activeMode === 'torbox_nexus' ? 'active' : ''}" data-service="${svc.key}" data-stage="torbox_nexus" title="Baixa pelo Torbox e depois o Nexus Downloader faz o download">Torbox + Nexus</button>
            <button type="button" class="tri-stage-btn ${activeMode === 'nexus_only' ? 'active' : ''}" data-service="${svc.key}" data-stage="nexus_only" title="Baixa somente pelo Nexus Downloader">Somente Nexus</button>
            <button type="button" class="tri-stage-btn ${activeMode === 'disabled' ? 'active' : ''}" data-service="${svc.key}" data-stage="disabled" title="Não captura arquivos desse site">Não Capturar</button>
          </div>
        </div>
      `;
    }).join('');
  }

  if (serviceRoutingList) {
    serviceRoutingList.addEventListener('click', (e) => {
      const btn = e.target.closest('.tri-stage-btn');
      if (!btn) return;
      const svcKey = btn.getAttribute('data-service');
      const stage = btn.getAttribute('data-stage');
      if (!svcKey || !stage) return;
      serviceRoutingModes[svcKey] = stage;
      const group = btn.closest('.tri-stage-group');
      if (group) {
        group.querySelectorAll('.tri-stage-btn').forEach(b => b.classList.remove('active'));
      }
      btn.classList.add('active');
      chrome.storage.local.set({ serviceRoutingModes });
      chrome.runtime.sendMessage({ action: 'SYNC_TORBOX_SERVICES_TO_DESKTOP', serviceRoutingModes });
    });
  }

  if (btnRoutingAllTorbox) {
    btnRoutingAllTorbox.addEventListener('click', () => {
      ROUTING_SERVICES.forEach(s => { serviceRoutingModes[s.key] = 'torbox_nexus'; });
      renderServiceRoutingList();
      chrome.storage.local.set({ serviceRoutingModes });
      chrome.runtime.sendMessage({ action: 'SYNC_TORBOX_SERVICES_TO_DESKTOP', serviceRoutingModes });
    });
  }

  if (btnRoutingAllNexus) {
    btnRoutingAllNexus.addEventListener('click', () => {
      ROUTING_SERVICES.forEach(s => { serviceRoutingModes[s.key] = 'nexus_only'; });
      renderServiceRoutingList();
      chrome.storage.local.set({ serviceRoutingModes });
      chrome.runtime.sendMessage({ action: 'SYNC_TORBOX_SERVICES_TO_DESKTOP', serviceRoutingModes });
    });
  }

  if (btnRoutingReset) {
    btnRoutingReset.addEventListener('click', () => {
      serviceRoutingModes = buildDefaultRoutingModes();
      renderServiceRoutingList();
      chrome.storage.local.set({ serviceRoutingModes });
      chrome.runtime.sendMessage({ action: 'SYNC_TORBOX_SERVICES_TO_DESKTOP', serviceRoutingModes });
    });
  }

  if (optAutoCapture) {
    optAutoCapture.addEventListener('change', () => {
      chrome.storage.local.set({ autoCaptureEnabled: optAutoCapture.checked });
    });
  }

  function updateEngineAndTorboxUI(isExtensionOnly) {
    const isUsingPortable = !isExtensionOnly;
    if (optEngineTitle) {
      optEngineTitle.innerText = isUsingPortable 
        ? 'Baixar Usando Motor do Nexus Portable PC' 
        : 'Baixar usando motor da Extensão Nexus';
    }
    if (optEngineDesc) {
      optEngineDesc.innerText = isUsingPortable 
        ? 'Arquivos e links enviados diretamente para o Nexus Downloader Portable no seu computador.' 
        : 'Arquivos serão baixado somente usando o motor de busca e download da extensão de navegador do Nexus.';
    }    // O motor é fixado exclusivamente no Nexus Portable PC
    radioEngines.forEach(radio => {
      if (radio.value === 'bridge') {
        radio.checked = true;
      } else {
        radio.checked = false;
        radio.disabled = true;
      }
    });

    if (optChkExtensionOnly) {
      optChkExtensionOnly.checked = true;
      optChkExtensionOnly.disabled = true;
    }

    if (optDownloadFolder) {
      optDownloadFolder.disabled = true;
      optDownloadFolder.readOnly = true;
      optDownloadFolder.value = 'Gerenciado pelo Nexus Portable PC';
      optDownloadFolder.style.opacity = '0.5';
      optDownloadFolder.style.cursor = 'not-allowed';
      if (optFolderDesc) optFolderDesc.textContent = 'Desabilitado no navegador: Os arquivos são salvos diretamente na pasta configurada no Nexus Downloader Portable PC.';
    }

    inputTorbox.disabled = true;
    inputTorbox.readOnly = true;
    inputTorbox.value = '••••••••••••••••••••••••';
    btnPasteTorbox.disabled = true;
    btnTestTorbox.disabled = true;
    if (optTorboxHint) {
      optTorboxHint.style.display = 'block';
      optTorboxHint.textContent = 'Chave sincronizada com o Nexus Portable PC. A edição e colagem ficam desabilitadas (gerencie pela versão desktop).';
    }
    torboxStatus.style.display = 'flex';
    torboxStatus.innerHTML = '<span>●</span> Conectado';
    torboxStatus.style.color = '#34d399';
  }

  // 1. Carregar valores salvos e consultar ponte desktop
  chrome.storage.local.get([
    'torboxApiKey',
    'monitoringMode',
    'telemetryEnabled',
    'hudEnabled',
    'hudState',
    'autoCaptureEnabled',
    'serviceRoutingModes',
    'nexusAdaptiveProfile'
  ], (res) => {
    savedTorboxKey = res.torboxApiKey || '';

    const renderAdaptivePanel = (prof) => {
      const elSummary = document.getElementById('opt-adaptive-summary');
      const elTags = document.getElementById('opt-adaptive-tags');
      if (!prof || prof.enabled === false) {
        learnedExtraServices = [];
        if (elSummary) elSummary.textContent = 'Aprendizado adaptativo desativado ou aguardando conexão com o Nexus Desktop.';
        if (elTags) elTags.innerHTML = '';
        return;
      }
      const sites = Array.isArray(prof.learnedOriginSites) ? prof.learnedOriginSites : [];
      const hosters = Array.isArray(prof.learnedHosters) ? prof.learnedHosters : [];
      learnedExtraServices = hosters
        .filter(h => h && h.domain && !isKnownBuiltInDomain(h.domain))
        .map(h => ({
          key: `learned:${h.domain}`,
          name: `${h.displayName || h.domain} [Aprendido]`,
          domain: h.domain,
          defaultMode: 'torbox_nexus'
        }));
      if (elSummary) {
        elSummary.textContent = `Memória ativa: ${sites.length} site(s) de origem aprendido(s) e ${hosters.length} hoster(s) mapeado(s) em sincronia com o Nexus Desktop.`;
      }
      if (elTags) {
        elTags.innerHTML = '';
        sites.slice(0, 5).forEach(s => {
          const pill = document.createElement('span');
          pill.style.cssText = 'padding:3px 9px; border-radius:999px; font-size:0.74rem; font-weight:700; background:rgba(56,189,248,0.15); border:1px solid rgba(56,189,248,0.4); color:#7dd3fc;';
          pill.textContent = `Site: ${s.domain}`;
          elTags.appendChild(pill);
        });
        hosters.slice(0, 6).forEach(h => {
          const pill = document.createElement('span');
          pill.style.cssText = 'padding:3px 9px; border-radius:999px; font-size:0.74rem; font-weight:700; background:rgba(167,139,250,0.15); border:1px solid rgba(167,139,250,0.4); color:#d8b4fe;';
          pill.textContent = `Hoster: ${h.displayName || h.domain}`;
          elTags.appendChild(pill);
        });
      }
    };
    renderAdaptivePanel(res.nexusAdaptiveProfile || null);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.nexusAdaptiveProfile) {
        renderAdaptivePanel(changes.nexusAdaptiveProfile.newValue);
        renderServiceRoutingList();
      }
      if (area === 'local' && changes.serviceRoutingModes && changes.serviceRoutingModes.newValue) {
        serviceRoutingModes = { ...buildDefaultRoutingModes(), ...changes.serviceRoutingModes.newValue };
        renderServiceRoutingList();
      }
    });

    updateEngineAndTorboxUI(false);
    chrome.storage.local.set({
      downloadEngine: 'bridge',
      downloadOnlyViaExtension: false
    });

    if (res.monitoringMode) {
      selectedMode = res.monitoringMode;
      updateModeCards(selectedMode);
    }
    if (res.telemetryEnabled !== undefined) {
      chkTelemetry.checked = res.telemetryEnabled;
    }
    if (optHudEnabled) {
      optHudEnabled.checked = res.hudState === 'expanded' || res.hudEnabled !== false;
    }
    if (optAutoCapture) {
      optAutoCapture.checked = res.autoCaptureEnabled === true;
    }
    if (res.serviceRoutingModes && typeof res.serviceRoutingModes === 'object') {
      serviceRoutingModes = { ...buildDefaultRoutingModes(), ...res.serviceRoutingModes };
    }
    renderServiceRoutingList();

    // Consulta bridge para obter status do Torbox no portable
    chrome.runtime.sendMessage({ action: 'CHECK_BRIDGE_STATUS' }, (bridgeRes) => {
      bridgeTorboxConfigured = !!(bridgeRes && bridgeRes.data && bridgeRes.data.torboxConfigured) || !!savedTorboxKey;
      updateEngineAndTorboxUI(false);
    });
  });

  // 2. Navegação lateral por abas independentes
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      navBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-section');
      
      tabSections.forEach(sec => sec.classList.remove('active'));
      const targetEl = document.getElementById(targetId);
      if (targetEl) {
        targetEl.classList.add('active');
      }
    });
  });

  // 3. Sincronização entre o Toggle do Motor e os Radios
  if (optChkExtensionOnly) {
    optChkExtensionOnly.addEventListener('change', () => {
      const isUsingPortable = optChkExtensionOnly.checked;
      const isOnly = !isUsingPortable;
      const targetRadio = document.querySelector(`input[name="downloadEngine"][value="${isOnly ? 'browser' : 'bridge'}"]`);
      if (targetRadio) targetRadio.checked = true;
      updateEngineAndTorboxUI(isOnly);
    });
  }

  radioEngines.forEach(radio => {
    radio.addEventListener('change', () => {
      const isOnly = (radio.value === 'browser');
      if (optChkExtensionOnly) {
        optChkExtensionOnly.checked = !isOnly;
      }
      updateEngineAndTorboxUI(isOnly);
    });
  });

  // 4. Colar Chave Torbox
  btnPasteTorbox.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        inputTorbox.value = text.trim();
        updateTorboxStatus(text.trim());
      }
    } catch (e) {
      alert('Cole manualmente a chave com Ctrl+V.');
    }
  });

  inputTorbox.addEventListener('input', () => {
    updateTorboxStatus(inputTorbox.value.trim());
  });

  function updateTorboxStatus(key) {
    if (key && key.length > 10) {
      torboxStatus.style.display = 'flex';
      torboxStatus.innerHTML = '<span>●</span> Configurado';
      torboxStatus.style.color = '#6ee7b7';
    } else {
      torboxStatus.style.display = 'none';
    }
  }

  // 4.1. Testar Chave Torbox
  if (btnTestTorbox) {
    btnTestTorbox.addEventListener('click', async () => {
      const key = inputTorbox.value.trim();
      if (!key) {
        alert('Por favor, insira uma chave de API antes de testar.');
        return;
      }
      btnTestTorbox.innerText = 'Testando...';
      try {
        const res = await fetch('https://api.torbox.app/v1/api/user/me', {
          headers: { 'Authorization': `Bearer ${key}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.success) {
            torboxStatus.style.display = 'flex';
            torboxStatus.innerHTML = '<span>●</span> Conectado com Sucesso!';
            torboxStatus.style.color = '#00f5a0';
            btnTestTorbox.innerText = 'Válida';
          } else {
            torboxStatus.style.display = 'flex';
            torboxStatus.innerHTML = '<span>●</span> Chave Inválida';
            torboxStatus.style.color = '#ef4444';
            btnTestTorbox.innerText = 'Inválida';
          }
        } else {
          torboxStatus.style.display = 'flex';
          torboxStatus.innerHTML = '<span>●</span> Chave Recusada';
          torboxStatus.style.color = '#ef4444';
          btnTestTorbox.innerText = 'Erro';
        }
      } catch (err) {
        torboxStatus.style.display = 'flex';
        torboxStatus.innerHTML = '<span>●</span> Erro de Conexão';
        torboxStatus.style.color = '#f59e0b';
        btnTestTorbox.innerText = 'Offline';
      }
      setTimeout(() => {
        btnTestTorbox.innerText = 'Testar';
      }, 3000);
    });
  }

  // 5. Seleção dos Modos de Monitoramento
  modeCards.forEach(card => {
    card.addEventListener('click', () => {
      selectedMode = card.getAttribute('data-mode');
      updateModeCards(selectedMode);
    });
  });

  function updateModeCards(mode) {
    modeCards.forEach(c => {
      if (c.getAttribute('data-mode') === mode) {
        c.classList.add('active');
      } else {
        c.classList.remove('active');
      }
    });
  }

  if (optBtnOpenFolder) {
    optBtnOpenFolder.addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'OPEN_DOWNLOAD_FOLDER' });
    });
  }

  // 6. Salvar Configurações
  btnSave.addEventListener('click', () => {
    const settingsToSave = {
      downloadEngine: 'bridge',
      downloadOnlyViaExtension: false,
      monitoringMode: selectedMode,
      telemetryEnabled: chkTelemetry.checked,
      hudEnabled: optHudEnabled ? optHudEnabled.checked : true,
      autoCaptureEnabled: optAutoCapture ? optAutoCapture.checked : false,
      serviceRoutingModes: serviceRoutingModes
    };

    chrome.storage.local.set(settingsToSave, () => {
      chrome.runtime.sendMessage({ action: 'SYNC_BRIDGE_STATE' });
      chrome.runtime.sendMessage({ action: 'SYNC_TORBOX_SERVICES_TO_DESKTOP', serviceRoutingModes });
      saveStatus.innerText = 'Configurações salvas com sucesso!';
      setTimeout(() => {
        saveStatus.innerText = '';
      }, 3000);
    });
  });
});
