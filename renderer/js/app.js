// Elementos do DOM
const navItems = document.querySelectorAll('.nav-item');
const tabContents = document.querySelectorAll('.tab-content');

// Status Auth Sidebar
const authIndicator = document.getElementById('auth-indicator');
const authStatusText = document.getElementById('auth-status-text');
const authSidebarBtn = document.getElementById('auth-sidebar-btn');

// Scanner Elements
const inputDriveLink = document.getElementById('drive-link');
const btnPaste = document.getElementById('btn-paste');
const btnScan = document.getElementById('btn-scan');
const scanSpinner = document.getElementById('scan-spinner');
const scanEmptyState = document.getElementById('scan-empty-state');
const resultsContainer = document.getElementById('results-container');
const selectAllFiles = document.getElementById('select-all-files');
const selectedCountText = document.getElementById('selected-count');
const btnAddSelected = document.getElementById('btn-add-selected');
const resultsList = document.getElementById('results-list');

// Queue Elements
const activeDownloadPanel = document.getElementById('active-download-panel');
const activeFilename = document.getElementById('active-filename');
const activeProgressText = document.getElementById('active-progress-text');
const activeSpeedText = document.getElementById('active-speed-text');
const activeEtaText = document.getElementById('active-eta-text');
const activeBytesText = document.getElementById('active-bytes-text');
const activeProgressBar = document.getElementById('active-progress-bar');
const btnActivePause = document.getElementById('btn-active-pause');
const btnActiveCancel = document.getElementById('btn-active-cancel');
const queueTotalCount = document.getElementById('queue-total-count');
const queueItemsList = document.getElementById('queue-items-list');
const queueEmptyState = document.getElementById('queue-empty-state');
const queueBadge = document.getElementById('queue-badge');

const btnOpenDir = document.getElementById('btn-open-dir');
const btnClearCompleted = document.getElementById('btn-clear-completed');
const btnClearAll = document.getElementById('btn-clear-all');
const btnResumeAll = document.getElementById('btn-resume-all');
const btnPauseAll = document.getElementById('btn-pause-all');
const btnRestartAll = document.getElementById('btn-restart-all');

// Settings Elements
const settingDownloadPath = document.getElementById('setting-download-path');
const btnChangePath = document.getElementById('btn-change-path');
const settingConcurrency = document.getElementById('setting-concurrency');
const settingDownloadMode = document.getElementById('setting-download-mode');
const settingNotifications = document.getElementById('setting-notifications');

const settingsAuthDisconnected = document.getElementById('settings-auth-disconnected');
const settingsAuthConnected = document.getElementById('settings-auth-connected');
const credentialsDropzone = document.getElementById('credentials-dropzone');
const credentialsFileInput = document.getElementById('credentials-file-input');
const btnGoogleLogin = document.getElementById('btn-google-login');
const btnGoogleLogout = document.getElementById('btn-google-logout');
const credentialsError = document.getElementById('credentials-error');
const credentialsSuccess = document.getElementById('credentials-success');

const btnToggleWizard = document.getElementById('btn-toggle-wizard');
const wizardContent = document.getElementById('wizard-content');
const accordionContainer = document.querySelector('.accordion');

// Estado local dos arquivos escaneados
let scannedFiles = [];


// ==========================================
// Sistema Personalizado de Caixa de Diálogo (Modal Dark-Glass)
// ==========================================
function showCustomAlert(message, title = 'Nexus Downloader') {
  return new Promise((resolve) => {
    const overlay = document.getElementById('custom-modal-overlay');
    const titleEl = document.getElementById('custom-modal-title');
    const msgEl = document.getElementById('custom-modal-message');
    const cancelBtn = document.getElementById('custom-modal-cancel-btn');
    const okBtn = document.getElementById('custom-modal-ok-btn');

    if (!overlay) {
      alert(message);
      return resolve(true);
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    cancelBtn.style.display = 'none';
    okBtn.textContent = 'OK';
    overlay.style.display = 'flex';

    const handleOk = () => {
      okBtn.removeEventListener('click', handleOk);
      overlay.style.display = 'none';
      resolve(true);
    };

    okBtn.addEventListener('click', handleOk);
  });
}

function showCustomConfirm(message, title = 'Nexus Downloader') {
  return new Promise((resolve) => {
    const overlay = document.getElementById('custom-modal-overlay');
    const titleEl = document.getElementById('custom-modal-title');
    const msgEl = document.getElementById('custom-modal-message');
    const cancelBtn = document.getElementById('custom-modal-cancel-btn');
    const okBtn = document.getElementById('custom-modal-ok-btn');

    if (!overlay) {
      const res = confirm(message);
      return resolve(res);
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    cancelBtn.style.display = 'inline-block';
    cancelBtn.textContent = 'Cancelar';
    okBtn.textContent = 'Confirmar';
    overlay.style.display = 'flex';

    const handleOk = () => {
      cleanup();
      resolve(true);
    };

    const handleCancel = () => {
      cleanup();
      resolve(false);
    };

    const cleanup = () => {
      okBtn.removeEventListener('click', handleOk);
      cancelBtn.removeEventListener('click', handleCancel);
      overlay.style.display = 'none';
    };

    okBtn.addEventListener('click', handleOk);
    cancelBtn.addEventListener('click', handleCancel);
  });
}
// ==========================================
// Formatação Auxiliar
// ==========================================
function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function formatETA(seconds) {
  if (!seconds || seconds === Infinity) return '--:--:--';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [
    h.toString().padStart(2, '0'),
    m.toString().padStart(2, '0'),
    s.toString().padStart(2, '0')
  ].join(':');
}

// ==========================================
// Navegação por Abas
// ==========================================
navItems.forEach(item => {
  item.addEventListener('click', () => {
    const tabId = item.getAttribute('data-tab');
    console.log('[Tab Switch] Switching to tab:', tabId);
    
    navItems.forEach(nav => nav.classList.remove('active'));

    document.querySelectorAll('.tab-content').forEach(tab => {
      tab.classList.remove('active');
      tab.style.display = 'none';
    });

    document.querySelectorAll('.top-tab-content').forEach(el => {
      el.classList.remove('active');
      el.style.display = 'none';
    });

    item.classList.add('active');

    const targetTab = document.getElementById(`${tabId}-tab`);
    if (targetTab) {
      targetTab.classList.add('active');
      targetTab.style.display = 'flex';
      console.log(`[Tab Switch] ${tabId}-tab rect:`, targetTab.getBoundingClientRect());
    }

    const topContent = document.getElementById(`${tabId}-top-content`);
    if (topContent) {
      topContent.classList.add('active');
      topContent.style.display = 'block';
    }

    if (tabId === 'torbox') {
      loadTorboxDownloads();
      if (typeof startTorboxLivePolling === 'function') startTorboxLivePolling();
    } else {
      if (typeof stopTorboxLivePolling === 'function') stopTorboxLivePolling();
    }
  });
});

function switchTab(tabId) {
  const item = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
  if (item) {
    item.click();
  }
}

// ==========================================
// Status de Autenticação & Rodapé Duplo
// ==========================================
let currentFooterServiceIndex = 0;
let currentDisplayedService = 'gdrive';
let footerCycleInterval = null;

async function updateFooterStatus() {
  try {
    const auth = await window.api.checkAuth();
    const config = await window.api.getConfig();

    const gdriveConnected = !!(auth && auth.connected);
    const torboxConnected = !!(config && config.torboxApiKey && config.torboxApiKey.trim().length > 0 && config.torboxEnabled);

    // 1. Indicador do Google Drive
    const gdriveIndicator = document.getElementById('auth-indicator');
    const gdriveText = document.getElementById('auth-status-text');

    if (gdriveIndicator && gdriveText) {
      if (gdriveConnected) {
        gdriveIndicator.className = 'status-indicator connected';
        gdriveIndicator.style.background = '#4ade80';
        gdriveIndicator.style.boxShadow = '0 0 6px rgba(74, 222, 128, 0.6)';
        gdriveText.textContent = 'Google API Conectada';
        gdriveText.style.color = '#4ade80';
      } else {
        gdriveIndicator.className = 'status-indicator disconnected';
        gdriveIndicator.style.background = '#f87171';
        gdriveIndicator.style.boxShadow = 'none';
        gdriveText.textContent = 'Google API Desconectada';
        gdriveText.style.color = '#94a3b8';
      }
    }

    // 2. Indicador do Torbox
    const torboxIndicator = document.getElementById('torbox-status-indicator');
    const torboxText = document.getElementById('torbox-status-text');

    if (torboxIndicator && torboxText) {
      if (torboxConnected) {
        torboxIndicator.className = 'status-indicator connected';
        torboxIndicator.style.background = '#a78bfa';
        torboxIndicator.style.boxShadow = '0 0 6px rgba(167, 139, 250, 0.6)';
        torboxText.textContent = 'Torbox API Conectada';
        torboxText.style.color = '#a78bfa';
      } else {
        torboxIndicator.className = 'status-indicator disconnected';
        torboxIndicator.style.background = '#f87171';
        torboxIndicator.style.boxShadow = 'none';
        torboxText.textContent = 'Torbox API Desconectada';
        torboxText.style.color = '#94a3b8';
      }
    }

    // 3. Indicador da Extensão do Navegador (Bridge)
    const browserIndicator = document.getElementById('browser-status-indicator');
    const browserText = document.getElementById('browser-status-text');

    if (browserIndicator && browserText && window.api && window.api.getBridgeStatus) {
      const bridgeStatus = await window.api.getBridgeStatus();
      if (bridgeStatus && bridgeStatus.isConnected) {
        browserIndicator.className = 'status-indicator connected';
        browserIndicator.style.background = '#00f2fe';
        browserIndicator.style.boxShadow = '0 0 8px rgba(0, 242, 254, 0.7)';
        browserText.textContent = 'Navegador Conectado';
        browserText.style.color = '#38bdf8';
      } else {
        browserIndicator.className = 'status-indicator disconnected';
        browserIndicator.style.background = '#f87171';
        browserIndicator.style.boxShadow = 'none';
        browserText.textContent = 'Navegador Desconectado';
        browserText.style.color = '#94a3b8';
      }
    }
  } catch (err) {
    console.error('Erro ao atualizar status do rodapé:', err);
  }
}

function startFooterStatusCycle() {
  if (footerCycleInterval) clearInterval(footerCycleInterval);
  updateFooterStatus();
  footerCycleInterval = setInterval(updateFooterStatus, 5000);
}

async function checkAuthStatus() {
  try {
    const auth = await window.api.checkAuth();
    
    if (auth.connected) {
      settingsAuthDisconnected.style.display = 'none';
      settingsAuthConnected.style.display = 'block';
    } else {
      settingsAuthDisconnected.style.display = 'block';
      settingsAuthConnected.style.display = 'none';
      btnGoogleLogin.disabled = false;
    }
    updateFooterStatus();
  } catch (err) {
    console.error('Erro ao verificar status de autenticação:', err);
  }
}

// Eventos de clique nos badges do rodapé -> Navega diretamente aos Ajustes
const gdriveBadge = document.getElementById('gdrive-status-badge');
if (gdriveBadge) {
  gdriveBadge.style.cursor = 'pointer';
  gdriveBadge.addEventListener('click', () => {
    switchTab('settings');
    setTimeout(() => {
      const targetCard = document.getElementById('card-gdrive-settings');
      if (targetCard) targetCard.scrollIntoView({ behavior: 'smooth' });
    }, 150);
  });
}

const torboxBadge = document.getElementById('torbox-status-badge');
if (torboxBadge) {
  torboxBadge.style.cursor = 'pointer';
  torboxBadge.addEventListener('click', () => {
    switchTab('settings');
    setTimeout(() => {
      const targetCard = document.getElementById('card-torbox-settings');
      if (targetCard) targetCard.scrollIntoView({ behavior: 'smooth' });
    }, 150);
  });
}

const btnCheckVersion = document.getElementById('btn-check-version');
const updateNotice = document.getElementById('update-notice');

if (btnCheckVersion) {
  btnCheckVersion.addEventListener('click', async () => {
    const icon = btnCheckVersion.querySelector('.version-refresh-icon');
    if (icon) icon.classList.add('spinning');

    const currentVer = (window.api && window.api.getAppVersion) ? (await window.api.getAppVersion()) : '1.2.0';

    try {
      const res = await window.api.checkForUpdates();
      if (icon) icon.classList.remove('spinning');

      if (res && res.success && res.updateInfo && res.updateInfo.version) {
        if (updateNotice) {
          updateNotice.textContent = 'Nova versão disponível';
          updateNotice.style.display = 'block';
        }
        await showCustomAlert(`Uma nova versão (v${res.updateInfo.version}) foi encontrada e está sendo baixada automaticamente!`, 'Atualização Disponível');
      } else {
        if (updateNotice) updateNotice.style.display = 'none';
        await showCustomAlert(`Seu Nexus Downloader já está atualizado na versão mais recente (v${currentVer})!`, 'Verificação de Atualização');
      }
    } catch (err) {
      if (icon) icon.classList.remove('spinning');
      if (updateNotice) updateNotice.style.display = 'none';
      await showCustomAlert(`Seu Nexus Downloader já está atualizado na versão mais recente (v${currentVer})!`, 'Verificação de Atualização');
    }
  });
}

// Escuta automática de eventos do Auto-Updater (Arquitetura em 5 Camadas)
if (window.api && window.api.onUpdaterStatus) {
  const updaterModal = document.getElementById('updater-modal-overlay');
  const modalTitle = document.getElementById('updater-modal-title');
  const modalSubtitle = document.getElementById('updater-modal-subtitle');
  const changelogCard = document.getElementById('updater-changelog-card');
  const releaseTag = document.getElementById('updater-release-tag');
  const releaseDate = document.getElementById('updater-release-date');
  const changelogBody = document.getElementById('updater-changelog-body');
  const progressContainer = document.getElementById('updater-progress-container');
  const progressBar = document.getElementById('updater-progress-bar');
  const percentText = document.getElementById('updater-progress-percent');
  const metaRow = document.getElementById('updater-meta-row');
  const sizeText = document.getElementById('updater-size-text');
  const speedText = document.getElementById('updater-speed-text');
  const modalFooter = document.getElementById('updater-modal-footer');
  const btnUpdateNow = document.getElementById('btn-update-now');
  const btnUpdateIgnore = document.getElementById('btn-update-ignore');

  if (btnUpdateIgnore) {
    btnUpdateIgnore.addEventListener('click', () => {
      if (updaterModal) updaterModal.style.display = 'none';
    });
  }

  if (btnUpdateNow) {
    btnUpdateNow.addEventListener('click', async () => {
      if (btnUpdateNow.dataset.mode === 'install') {
        window.api.restartAndInstall();
        return;
      }

      if (changelogCard) changelogCard.style.display = 'none';
      if (modalFooter) modalFooter.style.display = 'none';
      if (progressContainer) progressContainer.style.display = 'flex';
      if (metaRow) metaRow.style.display = 'flex';
      if (modalSubtitle) modalSubtitle.textContent = 'Baixando nova versão do software. O Nexus será reiniciado automaticamente ao concluir.';

      try {
        await window.api.downloadUpdate();
      } catch (err) {
        console.error('Erro ao iniciar download da atualização:', err);
      }
    });
  }

  window.api.onUpdaterStatus(async (data) => {
    if (!data) return;

    if (data.status === 'available' || data.updateAvailable) {
      if (updateNotice) {
        updateNotice.textContent = `Nova v${data.version || ''} disponível`;
        updateNotice.style.display = 'block';
      }

      if (modalTitle) modalTitle.textContent = data.title || `Nova Versão v${data.version || ''} Disponível`;
      if (modalSubtitle) modalSubtitle.textContent = 'Uma nova versão do Nexus Downloader está disponível com melhorias e correções.';
      if (releaseTag) releaseTag.textContent = data.version ? `v${data.version.replace(/^v/i, '')}` : 'vNova';
      if (releaseDate) releaseDate.textContent = data.publishedAt ? new Date(data.publishedAt).toLocaleDateString('pt-BR') : 'GitHub Releases';
      if (changelogBody) changelogBody.textContent = data.body || 'Melhorias de desempenho e correções gerais de estabilidade.';

      if (changelogCard) changelogCard.style.display = 'block';
      if (progressContainer) progressContainer.style.display = 'none';
      if (metaRow) metaRow.style.display = 'none';
      if (modalFooter) {
        modalFooter.style.display = 'flex';
        if (btnUpdateNow) {
          btnUpdateNow.textContent = 'Atualizar Agora';
          btnUpdateNow.dataset.mode = 'download';
        }
        if (btnUpdateIgnore) btnUpdateIgnore.style.display = 'inline-flex';
      }
      if (updaterModal) updaterModal.style.display = 'flex';

    } else if (data.status === 'downloading') {
      if (updateNotice) {
        updateNotice.textContent = `Baixando atualização: ${data.percent || 0}%...`;
        updateNotice.style.display = 'block';
      }

      if (updaterModal) updaterModal.style.display = 'flex';
      if (changelogCard) changelogCard.style.display = 'none';
      if (modalFooter) modalFooter.style.display = 'none';
      if (progressContainer) progressContainer.style.display = 'flex';
      if (metaRow) metaRow.style.display = 'flex';

      if (progressBar) progressBar.style.width = `${data.percent || 0}%`;
      if (percentText) percentText.textContent = `${data.percent || 0}%`;
      if (sizeText) sizeText.textContent = `${formatBytes(data.transferred || 0)} / ${formatBytes(data.total || 0)}`;
      if (speedText) speedText.textContent = `${data.mbps || '0.00'} Mbps`;

    } else if (data.status === 'downloaded') {
      if (updateNotice) {
        updateNotice.textContent = 'Versão pronta para instalar';
        updateNotice.style.display = 'block';
      }

      if (modalTitle) modalTitle.textContent = 'Atualização Concluída';
      if (modalSubtitle) modalSubtitle.textContent = 'O download foi concluído com sucesso! Clique em Reiniciar e Instalar para aplicar a nova versão.';
      if (progressBar) progressBar.style.width = '100%';
      if (percentText) percentText.textContent = '100%';

      if (modalFooter) {
        modalFooter.style.display = 'flex';
        if (btnUpdateNow) {
          btnUpdateNow.textContent = 'Reiniciar e Instalar';
          btnUpdateNow.dataset.mode = 'install';
        }
        if (btnUpdateIgnore) btnUpdateIgnore.style.display = 'none';
      }
      if (updaterModal) updaterModal.style.display = 'flex';

    } else if (data.status === 'error') {
      if (updaterModal && progressContainer && progressContainer.style.display === 'none') {
        updaterModal.style.display = 'none';
      }
    }
  });
}
// Configuração do drag & drop do credentials.json
credentialsDropzone.addEventListener('click', () => {
  credentialsFileInput.click();
});

credentialsDropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  credentialsDropzone.classList.add('dragover');
});

credentialsDropzone.addEventListener('dragleave', () => {
  credentialsDropzone.classList.remove('dragover');
});

credentialsDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  credentialsDropzone.classList.remove('dragover');
  
  if (e.dataTransfer.files.length > 0) {
    handleCredentialsFile(e.dataTransfer.files[0]);
  }
});

credentialsFileInput.addEventListener('change', () => {
  if (credentialsFileInput.files.length > 0) {
    handleCredentialsFile(credentialsFileInput.files[0]);
  }
});

function handleCredentialsFile(file) {
  if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
    showToast(credentialsError, 'Por favor, selecione um arquivo JSON válido.');
    return;
  }

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const content = e.target.result;
      const res = await window.api.saveCredentials(content);
      if (res.success) {
        showToast(credentialsSuccess, 'Arquivo credentials.json carregado com sucesso!');
        checkAuthStatus();
      } else {
        showToast(credentialsError, 'Erro ao validar o JSON do arquivo de credenciais.');
      }
    } catch (err) {
      showToast(credentialsError, 'Erro ao ler arquivo.');
    }
  };
  reader.readAsText(file);
}

function showToast(element, message) {
  element.textContent = message;
  element.style.display = 'block';
  setTimeout(() => {
    element.style.display = 'none';
  }, 4000);
}

// Botões de login / logout
btnGoogleLogin.addEventListener('click', async () => {
  const auth = await window.api.checkAuth();
  if (!auth.hasCreds) {
    showToast(credentialsError, 'Por favor, adicione seu arquivo credentials.json acima antes de conectar.');
    // Rola a tela até a zona de upload para chamar atenção do usuário
    credentialsDropzone.scrollIntoView({ behavior: 'smooth' });
    return;
  }

  try {
    btnGoogleLogin.disabled = true;
    btnGoogleLogin.textContent = 'Aguardando Login no Navegador...';
    await window.api.login();
    checkAuthStatus();
  } catch (err) {
    await showCustomAlert('Erro no login: ' + err.message, 'Erro de Conexão');
  } finally {
    btnGoogleLogin.textContent = 'Conectar Conta Google';
    btnGoogleLogin.disabled = false;
  }
});

btnGoogleLogout.addEventListener('click', async () => {
  if (await showCustomConfirm('Deseja realmente desconectar sua conta Google?', 'Desconectar Conta')) {
    await window.api.logout();
    checkAuthStatus();
  }
});

if (authSidebarBtn) {
  authSidebarBtn.addEventListener('click', () => {
    const isConnected = authIndicator.classList.contains('connected');
    if (isConnected) {
      btnGoogleLogout.click();
    } else {
      switchTab('settings');
    }
  });
}

// Accordion do guia de credenciais
btnToggleWizard.addEventListener('click', () => {
  accordionContainer.classList.toggle('open');
  if (accordionContainer.classList.contains('open')) {
    wizardContent.style.maxHeight = wizardContent.scrollHeight + "px";
  } else {
    wizardContent.style.maxHeight = 0;
  }
});

// ==========================================
// Configurações do App
// ==========================================
async function loadConfig() {
  const config = await window.api.getConfig();
  settingDownloadPath.value = config.downloadPath;
  settingConcurrency.value = config.maxConcurrent.toString();
  if (settingDownloadMode) {
    settingDownloadMode.value = config.downloadMode || 'single';
  }

  const modes = config.downloadModes || {};
  const allSupportedServices = ['gdrive', 'bunkr', 'mediafire', 'terabox', 'vik1ngfile', 'gofile', 'onedrive', 'torbox', 'drime', 'turbo', 'send', 'pixeldrain', 'mega', '1fichier', 'rapidgator', 'filester', 'megaup', 'generic', 'datanodes', 'filekeeper', 'fileditch'];
  allSupportedServices.forEach(svc => {
    const el = document.getElementById(`setting-mode-${svc}`);
    if (el) {
      el.value = modes[svc] || (svc === 'gdrive' || svc === 'onedrive' ? 'single' : 'multi');
    }
  });

  const settingTorboxKey = document.getElementById('setting-torbox-api-key');
  const settingTorboxEnabled = document.getElementById('setting-torbox-enabled');
  if (settingTorboxKey) settingTorboxKey.value = config.torboxApiKey || '';
  if (settingTorboxEnabled) settingTorboxEnabled.checked = !!config.torboxEnabled;

  const torboxServices = config.torboxForServices || {
    gdrive: false, bunkr: false, mediafire: false, terabox: false, vik1ngfile: true, gofile: true, onedrive: false, torbox: true, drime: false, turbo: false, send: true, pixeldrain: true, mega: true, '1fichier': true, rapidgator: true, filester: true, megaup: false, generic: true, datanodes: true, filekeeper: true, fileditch: true
  };
  allSupportedServices.forEach(svc => {
    const chk = document.getElementById(`setting-torbox-service-${svc}`);
    if (chk) {
      chk.checked = torboxServices[svc] !== undefined ? !!torboxServices[svc] : (svc === 'send' || svc === 'torbox' || svc === 'gofile' || svc === 'vik1ngfile' || svc === 'pixeldrain' || svc === 'mega' || svc === '1fichier' || svc === 'rapidgator' || svc === 'filester' || svc === 'generic' || svc === 'datanodes' || svc === 'filekeeper' || svc === 'fileditch');
    }
  });

  settingNotifications.checked = config.notificationsEnabled;

  const settingMinimizeToTray = document.getElementById('setting-minimize-to-tray');
  if (settingMinimizeToTray) {
    settingMinimizeToTray.checked = !!config.minimizeToTray;
  }

  const settingShowStartDownloadPopup = document.getElementById('setting-show-start-download-popup');
  if (settingShowStartDownloadPopup) {
    settingShowStartDownloadPopup.checked = config.showStartDownloadPopup !== false;
  }

  const settingEnableMultilinkAudit = document.getElementById('setting-enable-multilink-audit');
  if (settingEnableMultilinkAudit) {
    settingEnableMultilinkAudit.checked = config.enableMultilinkAuditAlerts !== false;
  }

  const settingExtensionMode = document.getElementById('setting-extension-mode');
  if (settingExtensionMode) {
    settingExtensionMode.value = config.extensionMonitoringMode || 'supported';
  }

  const settingTelemetryEnabled = document.getElementById('setting-telemetry-enabled');
  if (settingTelemetryEnabled) {
    settingTelemetryEnabled.checked = config.telemetryEnabled !== false;
  }

  const settingAdaptiveLearningEnabled = document.getElementById('setting-adaptive-learning-enabled');
  if (settingAdaptiveLearningEnabled) {
    settingAdaptiveLearningEnabled.checked = config.adaptiveLearningEnabled !== false;
  }
  refreshAdaptiveLearningUI();

  const serviceMaxObj = config.serviceMaxConcurrent || {};
  allSupportedServices.forEach(svc => {
    const sel = document.getElementById(`setting-service-max-${svc}`);
    if (sel) {
      sel.value = (serviceMaxObj[svc] !== undefined ? serviceMaxObj[svc] : (svc === 'torbox' ? 3 : 1)).toString();
    }
  });

  updateServiceCounters();
}

function updateServiceCounters() {
  const elConcurrency = document.getElementById('count-service-concurrency');
  const elModes = document.getElementById('count-service-modes');
  const elTorbox = document.getElementById('count-torbox-services');

  const countConcurrency = document.querySelectorAll('select[id^="setting-service-max-"]').length;
  const countModes = document.querySelectorAll('select[id^="setting-mode-"]').length;
  const countTorbox = document.querySelectorAll('input[id^="setting-torbox-service-"]').length;

  if (elConcurrency && countConcurrency > 0) elConcurrency.textContent = `${countConcurrency} Serviços`;
  if (elModes && countModes > 0) elModes.textContent = `${countModes} Serviços`;
  if (elTorbox && countTorbox > 0) elTorbox.textContent = `${countTorbox} Serviços`;
}

const allSupportedServicesList = ['gdrive', 'bunkr', 'mediafire', 'terabox', 'vik1ngfile', 'gofile', 'onedrive', 'torbox', 'drime', 'turbo', 'send', 'pixeldrain', 'mega', '1fichier', 'rapidgator', 'filester', 'megaup', 'generic', 'datanodes', 'filekeeper', 'fileditch'];

allSupportedServicesList.forEach(svc => {
  const sel = document.getElementById(`setting-service-max-${svc}`);
  if (sel) {
    sel.addEventListener('change', async () => {
      const config = await window.api.getConfig();
      const serviceMaxConcurrent = config.serviceMaxConcurrent || {};
      serviceMaxConcurrent[svc] = parseInt(sel.value, 10) || 1;
      await window.api.setConfig({ serviceMaxConcurrent });
    });
  }
});

allSupportedServicesList.forEach(service => {
  const el = document.getElementById(`setting-mode-${service}`);
  if (el) {
    el.addEventListener('change', async () => {
      const config = await window.api.getConfig();
      const modes = config.downloadModes || {};
      modes[service] = el.value;
      await window.api.setConfig({ downloadModes: modes });
    });
  }
});

allSupportedServicesList.forEach(svc => {
  const chk = document.getElementById(`setting-torbox-service-${svc}`);
  if (chk) {
    chk.addEventListener('change', async () => {
      const config = await window.api.getConfig();
      const currentServices = config.torboxForServices || {};
      currentServices[svc] = chk.checked;
      await window.api.setConfig({ torboxForServices: currentServices });
    });
  }
});

const settingTorboxKey = document.getElementById('setting-torbox-api-key');
const settingTorboxEnabled = document.getElementById('setting-torbox-enabled');
const btnTestTorboxKey = document.getElementById('btn-test-torbox-key');
const torboxKeyStatus = document.getElementById('torbox-key-status');
const btnToggleTorboxKey = document.getElementById('btn-toggle-torbox-key');
const iconEyeShow = document.getElementById('icon-eye-show');
const iconEyeHide = document.getElementById('icon-eye-hide');

if (btnToggleTorboxKey && settingTorboxKey) {
  btnToggleTorboxKey.addEventListener('click', () => {
    const isPassword = settingTorboxKey.type === 'password';
    settingTorboxKey.type = isPassword ? 'text' : 'password';
    if (iconEyeShow && iconEyeHide) {
      iconEyeShow.style.display = isPassword ? 'none' : 'block';
      iconEyeHide.style.display = isPassword ? 'block' : 'none';
    }
  });
}

if (settingTorboxKey) {
  settingTorboxKey.addEventListener('change', async () => {
    await window.api.setConfig({ torboxApiKey: settingTorboxKey.value.trim() });
  });
}

if (settingTorboxEnabled) {
  settingTorboxEnabled.addEventListener('change', async () => {
    await window.api.setConfig({ torboxEnabled: settingTorboxEnabled.checked });
  });
}

if (btnTestTorboxKey) {
  btnTestTorboxKey.addEventListener('click', async () => {
    const key = settingTorboxKey ? settingTorboxKey.value.trim() : '';
    if (!key) {
      if (torboxKeyStatus) {
        torboxKeyStatus.style.display = 'block';
        torboxKeyStatus.style.color = '#ef4444';
        torboxKeyStatus.textContent = 'Por favor, insira uma API Key antes de testar.';
      }
      return;
    }

    btnTestTorboxKey.disabled = true;
    btnTestTorboxKey.textContent = 'Testando...';
    if (torboxKeyStatus) torboxKeyStatus.style.display = 'none';

    try {
      const res = await window.api.testTorboxApiKey(key);
      if (torboxKeyStatus) {
        torboxKeyStatus.style.display = 'block';
        if (res.success) {
          torboxKeyStatus.style.color = '#10b981';
          torboxKeyStatus.textContent = res.message;
          await window.api.setConfig({ torboxApiKey: key, torboxEnabled: true });
          if (settingTorboxEnabled) settingTorboxEnabled.checked = true;
        } else {
          torboxKeyStatus.style.color = '#ef4444';
          torboxKeyStatus.textContent = res.message || 'Falha na conexão.';
        }
      }
    } catch (e) {
      if (torboxKeyStatus) {
        torboxKeyStatus.style.display = 'block';
        torboxKeyStatus.style.color = '#ef4444';
        torboxKeyStatus.textContent = 'Erro ao validar a chave.';
      }
    } finally {
      btnTestTorboxKey.disabled = false;
      btnTestTorboxKey.textContent = 'Validar Conexão';
    }
  });
}

btnChangePath.addEventListener('click', async () => {
  const newPath = await window.api.selectDownloadDir();
  if (newPath) {
    settingDownloadPath.value = newPath;
  }
});

settingConcurrency.addEventListener('change', async () => {
  const val = parseInt(settingConcurrency.value);
  await window.api.setConfig({ maxConcurrent: val });
});

if (settingDownloadMode) {
  settingDownloadMode.addEventListener('change', async () => {
    const val = settingDownloadMode.value;
    await window.api.setConfig({ downloadMode: val });
  });
}

settingNotifications.addEventListener('change', async () => {
  const checked = settingNotifications.checked;
  await window.api.setConfig({ notificationsEnabled: checked });
});

const settingMinimizeToTray = document.getElementById('setting-minimize-to-tray');
if (settingMinimizeToTray) {
  settingMinimizeToTray.addEventListener('change', async () => {
    await window.api.setConfig({ minimizeToTray: settingMinimizeToTray.checked });
  });
}

const settingShowStartDownloadPopup = document.getElementById('setting-show-start-download-popup');
if (settingShowStartDownloadPopup) {
  settingShowStartDownloadPopup.addEventListener('change', async () => {
    await window.api.setConfig({ showStartDownloadPopup: settingShowStartDownloadPopup.checked });
  });
}

// Extensão para Navegador (Chrome / Brave / Edge)
const btnInstallExtension = document.getElementById('btn-install-extension');
if (btnInstallExtension) {
  btnInstallExtension.addEventListener('click', async () => {
    try {
      if (window.api && window.api.openExtensionFolder) {
        await window.api.openExtensionFolder();
      }
      await showCustomAlert(
        'A pasta da extensão foi aberta no seu Explorador de Arquivos!\n\n' +
        'Como carregar no Chrome, Brave, Edge ou Opera:\n' +
        '1. Abra o navegador e acesse: chrome://extensions (ou edge://extensions / brave://extensions)\n' +
        '2. Ative a chave "Modo do desenvolvedor" no canto superior direito.\n' +
        '3. Clique no botão "Carregar sem compactação" (Load unpacked).\n' +
        '4. Selecione a pasta da extensão que acabou de ser aberta.\n\n' +
        'Pronto! O Nexus Downloader já estará conectado ao seu navegador.',
        'Extensão Nexus Downloader'
      );
    } catch (err) {
      console.error('Erro ao abrir pasta da extensão:', err);
      await showCustomAlert('Não foi possível abrir a pasta da extensão: ' + err.message, 'Erro na Instalação');
    }
  });
}

const settingExtensionMode = document.getElementById('setting-extension-mode');
if (settingExtensionMode) {
  settingExtensionMode.addEventListener('change', async () => {
    await window.api.setConfig({ extensionMonitoringMode: settingExtensionMode.value });
    if (typeof updateFooterStatus === 'function') {
      updateFooterStatus();
    }
  });
}

// Telemetria Analítica & Logs Locais
const settingTelemetryEnabled = document.getElementById('setting-telemetry-enabled');
if (settingTelemetryEnabled) {
  settingTelemetryEnabled.addEventListener('change', async () => {
    await window.api.setConfig({ telemetryEnabled: settingTelemetryEnabled.checked });
  });
}

const btnOpenTelemetryFolder = document.getElementById('btn-open-telemetry-folder');
if (btnOpenTelemetryFolder) {
  btnOpenTelemetryFolder.addEventListener('click', async () => {
    try {
      if (window.api && window.api.openTelemetryFolder) {
        await window.api.openTelemetryFolder();
      }
    } catch (err) {
      console.error('Erro ao abrir pasta de telemetria:', err);
      await showCustomAlert('Não foi possível abrir a pasta de telemetria: ' + err.message, 'Erro');
    }
  });
}

const btnSyncTelemetryNow = document.getElementById('btn-sync-telemetry-now');
const telemetrySyncStatus = document.getElementById('telemetry-sync-status');
if (btnSyncTelemetryNow) {
  btnSyncTelemetryNow.addEventListener('click', async () => {
    if (telemetrySyncStatus) {
      telemetrySyncStatus.style.color = '#38bdf8';
      telemetrySyncStatus.textContent = 'Sincronizando logs com a pasta "Nexus Downloader Logs" no Google Drive...';
    }
    btnSyncTelemetryNow.disabled = true;
    try {
      if (window.api && window.api.syncTelemetryNow) {
        const result = await window.api.syncTelemetryNow();
        if (result && result.success) {
          if (telemetrySyncStatus) {
            telemetrySyncStatus.style.color = '#4ade80';
            telemetrySyncStatus.textContent = `Sincronizado com sucesso! (${result.fileCount || 0} arquivo(s) atualizados no Google Drive)`;
          }
        } else {
          if (telemetrySyncStatus) {
            telemetrySyncStatus.style.color = '#fb7185';
            telemetrySyncStatus.textContent = result && result.error ? result.error : 'Conta Google não conectada ou sem permissão';
          }
        }
      }
    } catch (err) {
      if (telemetrySyncStatus) {
        telemetrySyncStatus.style.color = '#fb7185';
        telemetrySyncStatus.textContent = 'Erro ao sincronizar: ' + err.message;
      }
    } finally {
      btnSyncTelemetryNow.disabled = false;
    }
  });
}

// Aprendizado Adaptativo Inteligente (Sites & Hosters)
async function refreshAdaptiveLearningUI() {
  if (!window.api || !window.api.getAdaptiveLearningStats) return;
  try {
    const res = await window.api.getAdaptiveLearningStats();
    if (!res || !res.success || !res.stats) return;
    const st = res.stats;
    const elSites = document.getElementById('adaptive-sites-count');
    const elHosters = document.getElementById('adaptive-hosters-count');
    const elDownloads = document.getElementById('adaptive-downloads-count');
    const elTags = document.getElementById('adaptive-top-tags');

    if (elSites) elSites.textContent = String(st.originSitesCount || 0);
    if (elHosters) elHosters.textContent = String(st.confirmedHostersCount || 0);
    if (elDownloads) elDownloads.textContent = String(st.totalAnalyzedDownloads || 0);

    if (elTags) {
      elTags.innerHTML = '';
      const sitePills = (st.topOriginSites || []).slice(0, 4).map(s => ({
        label: `Site: ${s.domain} (${s.captures || s.downloads || 0})`,
        border: 'rgba(56, 189, 248, 0.4)',
        bg: 'rgba(56, 189, 248, 0.14)',
        color: '#7dd3fc'
      }));
      const hosterPills = (st.topHosters || []).slice(0, 6).map(h => ({
        label: `Hoster: ${h.displayName || h.domain}${h.avgSpeedMBs > 0 ? ` (${h.avgSpeedMBs} MB/s)` : ''}`,
        border: 'rgba(167, 139, 250, 0.4)',
        bg: 'rgba(167, 139, 250, 0.14)',
        color: '#d8b4fe'
      }));
      [...sitePills, ...hosterPills].forEach(pill => {
        const span = document.createElement('span');
        span.style.cssText = `padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: ${pill.bg}; border: 1px solid ${pill.border}; color: ${pill.color};`;
        span.textContent = pill.label;
        elTags.appendChild(span);
      });
    }
  } catch (e) {}
}

const settingAdaptiveLearningEnabled = document.getElementById('setting-adaptive-learning-enabled');
if (settingAdaptiveLearningEnabled) {
  settingAdaptiveLearningEnabled.addEventListener('change', async () => {
    await window.api.setConfig({ adaptiveLearningEnabled: settingAdaptiveLearningEnabled.checked });
    refreshAdaptiveLearningUI();
  });
}

const btnRefreshAdaptiveStats = document.getElementById('btn-refresh-adaptive-stats');
if (btnRefreshAdaptiveStats) {
  btnRefreshAdaptiveStats.addEventListener('click', () => {
    refreshAdaptiveLearningUI();
  });
}

const btnClearAdaptiveMemory = document.getElementById('btn-clear-adaptive-memory');
const adaptiveLearningStatus = document.getElementById('adaptive-learning-status');
if (btnClearAdaptiveMemory) {
  btnClearAdaptiveMemory.addEventListener('click', async () => {
    if (!(await showCustomConfirm('Deseja limpar toda a memória de sites e hosters aprendidos até agora?', 'Limpar Memória Aprendida'))) {
      return;
    }
    try {
      const res = await window.api.clearAdaptiveLearningMemory();
      if (res && res.success) {
        await refreshAdaptiveLearningUI();
        if (adaptiveLearningStatus) {
          adaptiveLearningStatus.style.color = '#4ade80';
          adaptiveLearningStatus.textContent = 'Memória reiniciada com sucesso.';
          setTimeout(() => { adaptiveLearningStatus.textContent = ''; }, 4000);
        }
      }
    } catch (err) {
      if (adaptiveLearningStatus) {
        adaptiveLearningStatus.style.color = '#fb7185';
        adaptiveLearningStatus.textContent = 'Erro ao limpar memória: ' + err.message;
      }
    }
  });
}

// ==========================================
// Scanner de Links do Drive
// ==========================================
function formatUrlsText(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  let normalized = rawText.replace(/(https?:\/\/[^\s"'<>]+?)(https?:\/\/)/gi, '$1\n$2');
  const matches = normalized.match(/(https?:\/\/[^\s"'<>]+)/gi) || [];
  const cleanUrls = matches
    .map(u => u.trim().replace(/[,;]+$/, ''))
    .filter(u => u.length > 0);
  return [...new Set(cleanUrls)].join('\n');
}

function autoResizeTextarea(el) {
  if (!el) return;
  if (!el.value || el.value.trim().length === 0) {
    el.style.height = '44px';
    return;
  }
  el.style.height = '44px';
  const newHeight = Math.min(Math.max(el.scrollHeight, 44), 260);
  el.style.height = `${newHeight}px`;
}

btnPaste.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    const formatted = formatUrlsText(text);
    inputDriveLink.value = formatted || text;
    autoResizeTextarea(inputDriveLink);
  } catch (err) {
    console.error('Falha ao ler área de transferência:', err);
  }
});

if (inputDriveLink) {
  inputDriveLink.addEventListener('input', () => autoResizeTextarea(inputDriveLink));
  inputDriveLink.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const val = inputDriveLink.value.trim();
      if (val.length > 0) {
        e.preventDefault();
        btnScan.click();
      }
    }
  });
  inputDriveLink.addEventListener('paste', (e) => {
    e.preventDefault();
    const pastedData = (e.clipboardData || window.clipboardData).getData('text');
    const formatted = formatUrlsText(pastedData);

    const start = inputDriveLink.selectionStart;
    const end = inputDriveLink.selectionEnd;
    const val = inputDriveLink.value;

    const before = val.substring(0, start);
    const after = val.substring(end);

    const prefix = (before && !before.endsWith('\n')) ? '\n' : '';
    const suffix = (after && !after.startsWith('\n')) ? '\n' : '';

    const insertText = formatted || pastedData;
    inputDriveLink.value = before + prefix + insertText + suffix + after;
    inputDriveLink.selectionStart = inputDriveLink.selectionEnd = before.length + prefix.length + insertText.length;
    autoResizeTextarea(inputDriveLink);
  });
}

btnScan.addEventListener('click', async () => {
  const url = inputDriveLink.value.trim();
  if (!url) {
    await showCustomAlert('Por favor, cole um link do Google Drive, Bunkr, MediaFire, TeraBox, Microsoft OneDrive ou Torbox (Torrents/Debrid) para escanear.', 'Link Inválido');
    return;
  }

  // Prepara animação
  btnScan.disabled = true;
  scanSpinner.style.display = 'block';
  btnScan.querySelector('.btn-text').textContent = 'Escaneando...';
  
  scanEmptyState.style.display = 'none';
  if (btnAddSelected) btnAddSelected.style.display = 'none';

  try {
    const res = await window.api.scanLink(url);
    const files = Array.isArray(res) ? res : (res && res.files ? res.files : []);
    const summary = res && res.summary ? res.summary : null;

    if (!files || files.length === 0) {
      await showCustomAlert('Nenhum arquivo encontrado no link fornecido.', 'Escaneamento Concluído');
      if (scannedFiles.length === 0) scanEmptyState.style.display = 'flex';
      if (btnAddSelected) btnAddSelected.style.display = 'none';
      return;
    }

    files.forEach(nf => {
      if (!scannedFiles.some(existing => existing.id === nf.id)) {
        scannedFiles.push(nf);
      }
    });

    if (inputDriveLink) {
      inputDriveLink.value = '';
      autoResizeTextarea(inputDriveLink);
    }
    renderResults();
    renderMultilinkAuditSummary(summary);
  } catch (err) {
    let cleanErrorMsg = (err && err.message ? err.message : 'Erro ao escanear o link.')
      .replace(/^Error invoking remote method '[^']+':\s*/i, '')
      .replace(/^Error:\s*/i, '');
    await showCustomAlert(cleanErrorMsg, 'Aviso no Escaneamento');
    if (scannedFiles.length === 0) scanEmptyState.style.display = 'flex';
    if (btnAddSelected) btnAddSelected.style.display = 'none';
  } finally {
    btnScan.disabled = false;
    scanSpinner.style.display = 'none';
    btnScan.querySelector('.btn-text').textContent = 'Escanear Links';
  }
});

const btnClearScanned = document.getElementById('btn-clear-scanned');
if (btnClearScanned) {
  btnClearScanned.addEventListener('click', () => {
    scannedFiles = [];
    accumulatedMultilinkSummary = null;
    lastMultilinkSummary = null;
    if (scanAuditSummaryBar) scanAuditSummaryBar.style.display = 'none';
    if (resultsGroupsContainer) resultsGroupsContainer.innerHTML = '';
    if (resultsList) resultsList.innerHTML = '';
    resultsContainer.style.display = 'none';
    if (btnAddSelected) btnAddSelected.style.display = 'none';
    scanEmptyState.style.display = 'flex';
  });
}

const resultsGroupsContainer = document.getElementById('results-groups-container');
const resultsTableWrapperSingle = document.getElementById('results-table-wrapper-single');

function updateGroupCheckboxState(groupCb, tbody) {
  const itemCbs = tbody.querySelectorAll('.file-checkbox');
  let checkedCount = 0;
  itemCbs.forEach(c => { if (c.checked) checkedCount++; });

  if (checkedCount === 0) {
    groupCb.checked = false;
    groupCb.indeterminate = false;
  } else if (checkedCount === itemCbs.length) {
    groupCb.checked = true;
    groupCb.indeterminate = false;
  } else {
    groupCb.checked = false;
    groupCb.indeterminate = true;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderResults() {
  if (resultsGroupsContainer) resultsGroupsContainer.innerHTML = '';
  if (resultsList) resultsList.innerHTML = '';
  resultsContainer.style.display = 'flex';
  scanEmptyState.style.display = 'none';
  
  selectAllFiles.checked = true;

  if (!scannedFiles || scannedFiles.length === 0) {
    if (btnAddSelected) btnAddSelected.style.display = 'none';
    updateSelectionSummary();
    return;
  }

  // Helper para extrair o nome base comum de arquivos divididos em partes (.zip.001, .7z.002, .part1.rar, .r00, _0.pkg)
  function extractSplitBaseGroupNameUI(name) {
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

  // Agrupa arquivos por Serviço e caminho de subpasta/diretório (unificando partes do mesmo arquivo)
  const groupsMap = new Map();
  scannedFiles.forEach((file, index) => {
    const splitBase = extractSplitBaseGroupNameUI(file.name || file.folderName);
    let rawGroupName = splitBase || file.folderName || 'Downloads';
    if (!splitBase && !file.folderName && file.relativePath && file.relativePath.includes('/')) {
      const parts = file.relativePath.split('/').filter(Boolean);
      const cleanParts = parts.filter((part, idx) => idx === 0 || part !== parts[idx - 1]);
      rawGroupName = cleanParts.length > 1 ? cleanParts.slice(0, -1).join(' / ') : cleanParts[0];
    }

    const sTag = getServiceTag(file);
    const serviceName = sTag ? (sTag.hoster ? `${sTag.text} ${sTag.hoster}` : sTag.text) : 'Google Drive';
    let groupKey;
    if (splitBase) {
      const normSplit = splitBase.toLowerCase().replace(/[_\s]+/g, ' ').trim();
      groupKey = `split:::${normSplit}`;
    } else {
      const isGenericGroup = !rawGroupName || rawGroupName === 'Downloads' || rawGroupName.toLowerCase().includes('avulso') || rawGroupName.toLowerCase().includes('genérico');
      const batchSuffix = (isGenericGroup && file.batchId) ? `:::${file.batchId}` : '';
      groupKey = `${serviceName}:::${rawGroupName.toLowerCase().replace(/[_\s]+/g, ' ').trim()}${batchSuffix}`;
    }

    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, { groupName: rawGroupName, groupItems: [] });
    }
    groupsMap.get(groupKey).groupItems.push({ file, index });
  });

  const isMultiGroup = groupsMap.size >= 1;

  if (isMultiGroup && resultsGroupsContainer) {
    if (resultsTableWrapperSingle) resultsTableWrapperSingle.style.display = 'none';
    resultsGroupsContainer.style.display = 'flex';

    groupsMap.forEach(({ groupName, groupItems }) => {
      const hasSubfolderDepth = groupItems.some(({ file }) => {
        const rel = String(file.relativePath || '').replace(/\\/g, '/');
        const parts = rel.split('/').filter(Boolean);
        return parts.length >= 3;
      });

      const buildFolderTree = (items) => {
        const root = { name: groupName, children: new Map(), files: [], totalFiles: 0, totalSize: 0 };
        items.forEach(({ file, index }) => {
          const rel = String(file.relativePath || file.folderPath || file.name || '').replace(/\\/g, '/');
          const parts = rel.split('/').filter(Boolean);
          const dirParts = parts.length > 1 ? parts.slice(0, -1) : [groupName];
          const trimmedParts = (dirParts[0] === groupName) ? dirParts.slice(1) : dirParts;

          let cursor = root;
          cursor.totalFiles += 1;
          cursor.totalSize += (file.size || 0);

          for (const seg of trimmedParts) {
            if (!cursor.children.has(seg)) {
              cursor.children.set(seg, { name: seg, children: new Map(), files: [], totalFiles: 0, totalSize: 0 });
            }
            cursor = cursor.children.get(seg);
            cursor.totalFiles += 1;
            cursor.totalSize += (file.size || 0);
          }
          cursor.files.push({ file, index });
        });
        return root;
      };

      const renderFolderNodeCard = (node, depth = 0, isTreeMode = false) => {
        const card = document.createElement('div');
        card.className = 'folder-group-card' + (depth > 0 ? ' is-subfolder' : '');
        if (isTreeMode && depth >= 1 && (node.children.size > 0 || node.files.length > 0)) {
          card.classList.add('collapsed');
        }

        const header = document.createElement('div');
        header.className = 'folder-group-header';

        const titleGroup = document.createElement('div');
        titleGroup.className = 'folder-group-title-group';

        const groupCb = document.createElement('input');
        groupCb.type = 'checkbox';
        groupCb.className = 'folder-group-checkbox';
        groupCb.checked = true;

        const folderIcon = document.createElement('div');
        folderIcon.className = 'queue-folder-icon';
        folderIcon.style.marginRight = '2px';
        folderIcon.innerHTML = `
          <svg viewBox="0 0 24 24" width="${depth > 0 ? 17 : 20}" height="${depth > 0 ? 17 : 20}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
          </svg>
        `;

        titleGroup.appendChild(groupCb);
        titleGroup.appendChild(folderIcon);

        if (depth === 0) {
          const sampleFile = groupItems[0].file;
          const serviceTag = getServiceTag(sampleFile);
          const folderTag = getFolderTypeTag(groupItems.map(gi => gi.file), node.name);
          const tagsGroup = buildTagsGroupElement(serviceTag, folderTag, false, getOriginTag(sampleFile));
          titleGroup.appendChild(tagsGroup);
        }

        const nameSpan = document.createElement('span');
        nameSpan.className = 'folder-group-name';
        nameSpan.textContent = node.name;
        titleGroup.appendChild(nameSpan);

        const metaDiv = document.createElement('div');
        metaDiv.className = 'folder-group-meta';

        const subCountLabel = node.children.size > 0 ? `${node.children.size} pasta(s) • ` : '';
        const badge = document.createElement('span');
        badge.className = 'badge-cyan folder-group-badge';
        badge.textContent = `${subCountLabel}${node.totalFiles} arquivo(s) • ${node.totalSize > 0 ? formatBytes(node.totalSize) : 'Tamanho no Download'}`;

        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'folder-group-toggle';
        toggleBtn.title = 'Expandir / Recolher';
        toggleBtn.innerHTML = `
          <svg class="folder-group-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        `;

        metaDiv.appendChild(badge);
        metaDiv.appendChild(toggleBtn);
        header.appendChild(titleGroup);
        header.appendChild(metaDiv);

        const body = document.createElement('div');
        body.className = 'folder-group-body';

        if (node.children.size > 0) {
          const childrenContainer = document.createElement('div');
          childrenContainer.className = 'folder-tree-children';
          const sortedChildren = Array.from(node.children.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
          sortedChildren.forEach(childNode => {
            childrenContainer.appendChild(renderFolderNodeCard(childNode, depth + 1, isTreeMode));
          });
          body.appendChild(childrenContainer);
        }

        if (node.files.length > 0) {
          const tableWrapper = document.createElement('div');
          tableWrapper.className = 'results-table-wrapper';

          const table = document.createElement('table');
          table.className = 'results-table';
          table.innerHTML = `
            <thead>
              <tr>
                <th width="40"></th>
                <th>Nome do Arquivo</th>
                <th>Caminho Relativo</th>
                <th width="120">Tamanho</th>
              </tr>
            </thead>
          `;

          const tbody = document.createElement('tbody');
          node.files.forEach(({ file, index }) => {
            const row = document.createElement('tr');

            const tdCheck = document.createElement('td');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = true;
            cb.dataset.index = index;
            cb.className = 'file-checkbox';
            cb.addEventListener('change', () => {
              updateSelectionSummary();
            });
            tdCheck.appendChild(cb);

            const tdName = document.createElement('td');
            tdName.className = 'text-truncate';
            const sTag = getServiceTag(file);
            const fTag = getFileTypeTag(file);
            tdName.innerHTML = `${renderServiceTagHTML(sTag, true, getOriginTag(file))}<span style="background: ${fTag.bg}; color: ${fTag.color}; border: 1px solid ${fTag.border}; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 10px; margin-right: 6px; display: inline-block; vertical-align: middle;">${fTag.text}</span>${escapeHtml(file.name)}`;
            tdName.title = file.name;

            const tdPath = document.createElement('td');
            tdPath.className = 'text-truncate';
            tdPath.textContent = file.relativePath || file.name;
            tdPath.title = file.relativePath || file.name;

            const tdSize = document.createElement('td');
            tdSize.textContent = file.size > 0 ? formatBytes(file.size) : (file.sizeFormatted && file.sizeFormatted !== '0 Bytes' && file.sizeFormatted !== '0 B' ? file.sizeFormatted : 'Tamanho no Download');

            row.appendChild(tdCheck);
            row.appendChild(tdName);
            row.appendChild(tdPath);
            row.appendChild(tdSize);

            tbody.appendChild(row);
          });

          table.appendChild(tbody);
          tableWrapper.appendChild(table);
          body.appendChild(tableWrapper);
        }

        card.appendChild(header);
        card.appendChild(body);

        groupCb.addEventListener('click', (e) => {
          e.stopPropagation();
        });

        groupCb.addEventListener('change', (e) => {
          e.stopPropagation();
          const checked = groupCb.checked;
          card.querySelectorAll('.file-checkbox').forEach(c => {
            c.checked = checked;
          });
          card.querySelectorAll('.folder-group-checkbox').forEach(c => {
            c.checked = checked;
            c.indeterminate = false;
          });
          updateSelectionSummary();
        });

        header.addEventListener('click', (e) => {
          e.stopPropagation();
          if (e.target === groupCb || e.target.type === 'checkbox' || (e.target.classList && e.target.classList.contains('folder-group-checkbox'))) return;
          card.classList.toggle('collapsed');
        });

        return card;
      };

      if (hasSubfolderDepth) {
        const treeRoot = buildFolderTree(groupItems);
        resultsGroupsContainer.appendChild(renderFolderNodeCard(treeRoot, 0, true));
      } else {
        const flatNode = {
          name: groupName,
          children: new Map(),
          files: groupItems,
          totalFiles: groupItems.length,
          totalSize: groupItems.reduce((acc, item) => acc + (item.file.size || 0), 0)
        };
        resultsGroupsContainer.appendChild(renderFolderNodeCard(flatNode, 0, false));
      }
    });
  } else {
    // Exibição simples
    if (resultsGroupsContainer) resultsGroupsContainer.style.display = 'none';
    if (resultsTableWrapperSingle) resultsTableWrapperSingle.style.display = 'block';

    scannedFiles.forEach((file, index) => {
      const row = document.createElement('tr');
      
      const tdCheck = document.createElement('td');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      checkbox.dataset.index = index;
      checkbox.className = 'file-checkbox';
      checkbox.addEventListener('change', updateSelectionSummary);
      tdCheck.appendChild(checkbox);
      
      const tdName = document.createElement('td');
      tdName.className = 'text-truncate';
      const sTag = getServiceTag(file);
      const fTag = getFileTypeTag(file);
      tdName.innerHTML = `${renderServiceTagHTML(sTag, true, getOriginTag(file))}<span style="background: ${fTag.bg}; color: ${fTag.color}; border: 1px solid ${fTag.border}; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 10px; margin-right: 6px; display: inline-block; vertical-align: middle;">${fTag.text}</span>${file.name}`;
      tdName.title = file.name;
      
      const tdPath = document.createElement('td');
      tdPath.className = 'text-truncate';
      tdPath.textContent = file.relativePath || file.name;
      tdPath.title = file.relativePath || file.name;
      
      const tdSize = document.createElement('td');
      tdSize.textContent = file.size > 0 ? formatBytes(file.size) : (file.sizeFormatted && file.sizeFormatted !== '0 Bytes' && file.sizeFormatted !== '0 B' ? file.sizeFormatted : 'Tamanho no Download');
      
      row.appendChild(tdCheck);
      row.appendChild(tdName);
      row.appendChild(tdPath);
      row.appendChild(tdSize);
      
      resultsList.appendChild(row);
    });
  }

  updateSelectionSummary();
  if (scannedFiles.length > 0) {
    btnAddSelected.style.display = 'inline-flex';
  }
}

selectAllFiles.addEventListener('change', () => {
  const allFileCbs = document.querySelectorAll('.file-checkbox');
  const allGroupCbs = document.querySelectorAll('.folder-group-checkbox');
  
  allFileCbs.forEach(cb => cb.checked = selectAllFiles.checked);
  allGroupCbs.forEach(cb => {
    cb.checked = selectAllFiles.checked;
    cb.indeterminate = false;
  });

  updateSelectionSummary();
});

function updateSelectionSummary() {
  const container = resultsContainer || document;
  const allFileCbs = container.querySelectorAll('.file-checkbox');
  let selectedCount = 0;
  let selectedSize = 0;
  
  allFileCbs.forEach(cb => {
    if (cb.checked) {
      selectedCount++;
      const index = parseInt(cb.dataset.index, 10);
      if (!isNaN(index) && scannedFiles[index]) {
        selectedSize += scannedFiles[index].size;
      }
    }
  });

  if (selectedCountText) {
    selectedCountText.textContent = `${selectedCount} arquivos selecionados (${selectedSize > 0 ? formatBytes(selectedSize) : 'Tamanho no Download'})`;
  }

  if (btnAddSelected) {
    btnAddSelected.disabled = (selectedCount === 0);
    if (scannedFiles && scannedFiles.length > 0) {
      btnAddSelected.style.display = 'inline-flex';
    }
  }

  if (allFileCbs.length > 0) {
    if (selectedCount === 0) {
      selectAllFiles.checked = false;
      selectAllFiles.indeterminate = false;
    } else if (selectedCount === allFileCbs.length) {
      selectAllFiles.checked = true;
      selectAllFiles.indeterminate = false;
    } else {
      selectAllFiles.checked = false;
      selectAllFiles.indeterminate = true;
    }
  }

  if (resultsGroupsContainer) {
    const cards = resultsGroupsContainer.querySelectorAll('.folder-group-card');
    cards.forEach(card => {
      const gCb = card.querySelector(':scope > .folder-group-header .folder-group-checkbox');
      const itemCbs = card.querySelectorAll('.file-checkbox');
      if (gCb && itemCbs.length > 0) {
        let checkedInCard = 0;
        itemCbs.forEach(c => { if (c.checked) checkedInCard++; });
        if (checkedInCard === 0) {
          gCb.checked = false;
          gCb.indeterminate = false;
        } else if (checkedInCard === itemCbs.length) {
          gCb.checked = true;
          gCb.indeterminate = false;
        } else {
          gCb.checked = false;
          gCb.indeterminate = true;
        }
      }
    });
  }
}

btnAddSelected.addEventListener('click', async () => {
  const container = resultsContainer || document;
  const allFileCbs = container.querySelectorAll('.file-checkbox');
  const selectedFiles = [];
  
  allFileCbs.forEach(cb => {
    if (cb.checked) {
      const index = parseInt(cb.dataset.index, 10);
      if (!isNaN(index) && scannedFiles[index]) {
        selectedFiles.push(scannedFiles[index]);
      }
    }
  });

  if (allFileCbs.length === 0 && selectedFiles.length === 0 && scannedFiles && scannedFiles.length > 0) {
    console.log('[Scanner UI] Fallback acionado: adicionando todos os scannedFiles à fila');
    selectedFiles.push(...scannedFiles);
  }

  if (selectedFiles.length > 0) {
    try {
      const countAdded = selectedFiles.length;
      const queueLength = await window.api.addToQueue(selectedFiles);
      const appConfig = await window.api.getConfig();
      if (appConfig.showStartDownloadPopup !== false && appConfig.enableMultilinkAuditAlerts !== false) {
        await showCustomAlert(`Todos os ${countAdded} arquivo(s) selecionado(s) foram inseridos na Fila de Downloads sem erros.`, 'Fila de Downloads');
      }
      switchQueueSubtab('active');
      switchTab('queue');
      
      // Reset scanner
      if (inputDriveLink) inputDriveLink.value = '';
      if (resultsContainer) resultsContainer.style.display = 'none';
      if (scanEmptyState) scanEmptyState.style.display = 'flex';
      if (btnAddSelected) btnAddSelected.style.display = 'none';
      if (resultsList) resultsList.innerHTML = '';
      if (resultsGroupsContainer) resultsGroupsContainer.innerHTML = '';
      scannedFiles = [];
      accumulatedMultilinkSummary = null;
      lastMultilinkSummary = null;
      if (scanAuditSummaryBar) scanAuditSummaryBar.style.display = 'none';
    } catch (err) {
      console.error('[Scanner UI] Erro ao adicionar arquivos à fila:', err);
      await showCustomAlert('Erro ao adicionar arquivos à fila: ' + err.message, 'Erro na Fila');
    }
  } else {
    await showCustomAlert('Nenhum arquivo selecionado para iniciar o download.', 'Escanear Links');
  }
});

// ==========================================
// Monitor e Gerenciador da Fila
// ==========================================
if (window.api && window.api.onQueueUpdated) {
  window.api.onQueueUpdated((queue) => {
    renderQueue(queue);
  });
}

// Estado local de pastas recolhidas/expandidas no accordion da fila
const collapsedFolders = new Set();
const expandedFolders = new Set();
const selectedQueueItemIds = new Set();
const sectionCollapseState = {
  active: false,
  torbox: false,
  completed: false
};

function toggleSectionCollapse(sectionName) {
  const isCurrentlyCollapsed = !!sectionCollapseState[sectionName];
  sectionCollapseState[sectionName] = !isCurrentlyCollapsed;

  if (!sectionCollapseState[sectionName]) {
    collapsedFolders.clear();
  } else {
    expandedFolders.clear();
  }

  updateSectionCollapseButtonsUI(sectionName);
  if (lastQueueData) {
    renderQueue(lastQueueData);
  }
}

function updateSectionCollapseButtonsUI(sectionName) {
  const btn = document.getElementById(`btn-collapse-${sectionName}-sec`);
  if (!btn) return;

  const isCollapsed = !!sectionCollapseState[sectionName];
  const textSpan = btn.querySelector('span');
  const svgElem = btn.querySelector('svg');

  if (textSpan) {
    textSpan.textContent = isCollapsed ? 'Expandir Pastas' : 'Recolher Pastas';
  }
  if (svgElem) {
    svgElem.innerHTML = isCollapsed
      ? '<polyline points="6 9 12 15 18 9"></polyline>'
      : '<polyline points="18 15 12 9 6 15"></polyline>';
  }
}

function getFileTypeTag(item) {
  const name = (item && item.name ? item.name : '').toLowerCase();

  const videoExts = ['.mkv', '.mp4', '.avi', '.webm', '.mov', '.flv', '.wmv', '.m4v', '.ts', '.m2ts', '.3gp', '.iso'];
  if (videoExts.some(ext => name.endsWith(ext))) {
    return { text: '.Vídeo', bg: 'rgba(6, 182, 212, 0.18)', color: '#38bdf8', border: 'rgba(6, 182, 212, 0.4)' };
  }

  if (name.endsWith('.zip') || name.endsWith('.7z') || name.endsWith('.tar') || name.endsWith('.gz') || name.endsWith('.bz2') || /\.(?:zip|7z|tar|gz|bz2|xz)\.\d{3,4}$/i.test(name)) {
    return { text: '.Zip', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.4)' };
  }

  if (name.endsWith('.rar') || /\.(?:r\d{2,3}|part\d+\.rar|rar\.\d{3,4})$/i.test(name)) {
    return { text: '.Rar', bg: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.4)' };
  }

  if (/\.\d{3,4}$/.test(name)) {
    return { text: '.Parte', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.4)' };
  }

  if (name.endsWith('.pkg')) {
    return { text: '.Pkg', bg: 'rgba(0, 112, 209, 0.18)', color: '#38bdf8', border: 'rgba(0, 112, 209, 0.45)' };
  }

  if (name.endsWith('.torrent') || (item && item.torboxType === 'torrent' && !name.includes('.'))) {
    return { text: '.Torrents', bg: 'rgba(139, 92, 246, 0.18)', color: '#a78bfa', border: 'rgba(139, 92, 246, 0.4)' };
  }

  return { text: 'Outros', bg: 'rgba(100, 116, 139, 0.18)', color: '#94a3b8', border: 'rgba(100, 116, 139, 0.4)' };
}

function getFolderTypeTag(folderItems, folderName) {
  const fName = (folderName || '').toLowerCase();
  const videoExts = ['.mkv', '.mp4', '.avi', '.webm', '.mov', '.flv', '.wmv', '.m4v', '.ts', '.m2ts', '.3gp', '.iso'];
  const zipExts = ['.zip', '.7z', '.tar', '.gz', '.bz2', '.xz'];

  // 1. Arquivos comprimidos RAR (inclui .part1.rar, .r00, etc.)
  if (folderItems.some(i => (i.name || '').toLowerCase().endsWith('.rar') || /\.(r\d{2}|part\d+\.rar)$/i.test(i.name || '')) || fName.endsWith('.rar')) {
    return { text: '.Rar', bg: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.4)' };
  }

  // 2. Arquivos comprimidos ZIP / 7Z / volumes divididos (.zip.001, .7z.001, etc.)
  if (folderItems.some(i => {
    const nm = (i.name || '').toLowerCase();
    return zipExts.some(ext => nm.endsWith(ext)) || /\.(?:zip|7z|tar|gz|bz2|xz)\.\d{3,4}$/i.test(nm);
  }) || zipExts.some(ext => fName.endsWith(ext))) {
    return { text: '.Zip', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.4)' };
  }

  // 3. Pacotes PlayStation (.pkg)
  if (folderItems.some(i => (i.name || '').toLowerCase().endsWith('.pkg')) || fName.endsWith('.pkg')) {
    return { text: '.Pkg', bg: 'rgba(0, 112, 209, 0.18)', color: '#38bdf8', border: 'rgba(0, 112, 209, 0.45)' };
  }

  // 4. Vídeo
  if (folderItems.some(i => videoExts.some(ext => (i.name || '').toLowerCase().endsWith(ext))) || videoExts.some(ext => fName.endsWith(ext))) {
    return { text: '.Vídeo', bg: 'rgba(6, 182, 212, 0.18)', color: '#38bdf8', border: 'rgba(6, 182, 212, 0.4)' };
  }

  // 4. Torrent (quando não há extensão específica de compactação ou vídeo identificada)
  if (folderItems.some(i => i.torboxType === 'torrent' || (i.id && String(i.id).startsWith('torbox_torrent_')))) {
    return { text: '.Torrents', bg: 'rgba(139, 92, 246, 0.18)', color: '#a78bfa', border: 'rgba(139, 92, 246, 0.4)' };
  }

  return { text: 'Outros', bg: 'rgba(100, 116, 139, 0.18)', color: '#94a3b8', border: 'rgba(100, 116, 139, 0.4)' };
}

function formatTorboxStorageInfo(groupItems) {
  if (!groupItems || groupItems.length === 0) return '';

  const refItem = groupItems.find(f => f.createdAt || f.cachedAt || f.updatedAt) || groupItems[0];
  const dateVal = refItem.createdAt || refItem.updatedAt || refItem.cachedAt;
  if (!dateVal) return '';

  const itemDate = new Date(dateVal);
  if (isNaN(itemDate.getTime())) return '';

  const day = String(itemDate.getDate()).padStart(2, '0');
  const month = String(itemDate.getMonth() + 1).padStart(2, '0');
  const year = itemDate.getFullYear();
  const dateFormatted = `${day}/${month}/${year}`;

  const isFinished = groupItems.every(f => f.isFinished);
  const isInactive = groupItems.some(f => f.isInactive);

  let actionPrefix = 'Baixado';
  if (isInactive) {
    actionPrefix = 'Inativo';
  } else if (!isFinished) {
    actionPrefix = 'Adicionado';
  }

  const now = Date.now();
  const diffMs = Math.max(0, now - itemDate.getTime());
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  let relativeTimeStr = '';
  if (diffMin < 1) {
    relativeTimeStr = 'poucos minutos';
  } else if (diffHours < 1) {
    relativeTimeStr = `${diffMin} Minuto${diffMin > 1 ? 's' : ''}`;
  } else if (diffHours < 24) {
    relativeTimeStr = `${diffHours} Hora${diffHours > 1 ? 's' : ''}`;
  } else if (diffDays < 7) {
    relativeTimeStr = `${diffDays} Dia${diffDays > 1 ? 's' : ''}`;
  } else if (diffDays < 30) {
    const weeks = Math.max(1, Math.round(diffDays / 7));
    relativeTimeStr = `${weeks} Semana${weeks > 1 ? 's' : ''}`;
  } else if (diffDays < 365) {
    const months = Math.max(1, Math.round(diffDays / 30.4375));
    relativeTimeStr = `${months} ${months > 1 ? 'Meses' : 'Mês'}`;
  } else {
    const years = Math.max(1, Math.round(diffDays / 365.25));
    relativeTimeStr = `${years} Ano${years > 1 ? 's' : ''}`;
  }

  const isCached = !!(refItem.cachedAt || refItem.cloudState === 'cached' || isFinished);
  const cachedPart = isCached ? ' (cached)' : '';

  if (isFinished) {
    return `${actionPrefix} ${dateFormatted}, Armazenado no Torbox${cachedPart} há ${relativeTimeStr}.`;
  } else if (isInactive) {
    return `${actionPrefix} ${dateFormatted}, Inativo no Torbox há ${relativeTimeStr}.`;
  } else {
    return `${actionPrefix} ${dateFormatted}, Baixando no Torbox há ${relativeTimeStr}.`;
  }
}

function detectTorboxHoster(file) {
  if (!file) return null;
  const str = (
    (file.sourceUrl || '') + ' ' + 
    (file.originalUrl || '') + ' ' + 
    (file.originalLink || '') + ' ' + 
    (file.downloadUrl || '') + ' ' + 
    (file.directUrl || '') + ' ' + 
    (file.url || '') + ' ' +
    (file.folderName || '') + ' ' + 
    (file.name || '')
  ).toLowerCase();
  
  if (str.includes('vik1ngfile') || str.includes('vikingfile')) return 'Vik1ngFile';
  if (str.includes('pixeldrain') || str.includes('pixeldrain.com')) return 'PixelDrain';
  if (str.includes('1fichier') || str.includes('1fichier.com')) return '1Fichier';
  if (str.includes('rapidgator') || str.includes('rapidgator.net') || str.includes('rg.to')) return 'Rapidgator';
  if (str.includes('mega.nz') || str.includes('mega.co.nz')) return 'MEGA';
  if (str.includes('mediafire') || str.includes('mediafire.com')) return 'MediaFire';
  if (str.includes('ddownload') || str.includes('ddownload.com')) return 'DDownload';
  if (str.includes('katfile') || str.includes('katfile.com') || str.includes('katfile.cloud')) return 'KatFile';
  if (str.includes('turbobit') || str.includes('turbobit.net') || str.includes('turbo.to')) return 'Turbobit';
  if (str.includes('nitroflare') || str.includes('nitroflare.com') || str.includes('nitro.download')) return 'Nitroflare';
  if (str.includes('uptobox') || str.includes('uptobox.com') || str.includes('uptostream')) return 'Uptobox';
  if (str.includes('gofile') || str.includes('gofile.io')) return 'GoFile';
  if (str.includes('filefactory') || str.includes('filefactory.com')) return 'FileFactory';
  if (str.includes('sendspace') || str.includes('sendspace.com')) return 'SendSpace';
  if (str.includes('megaup') || str.includes('megaup.net')) return 'MegaUp';
  if (str.includes('filester') || str.includes('filester.sh') || str.includes('filester.me')) return 'Filester';
  if (str.includes('sites genéricos') || str.includes('sites genericos') || (file && file.service === 'generic')) return 'Sites Genéricos';
  if (str.includes('drop.download') || str.includes('dropapk')) return 'DropDownload';
  if (str.includes('terabox') || str.includes('1024tera') || str.includes('gibibox') || str.includes('freeterabox')) return 'TeraBox';
  if (str.includes('send.cm') || str.includes('send.now') || str.includes('sendit.cloud') || str.includes('userscloud') || str.includes('tusfiles') || str.includes('usersfiles')) return 'Send';
  if (str.includes('swisstransfer')) return 'SwissTransfer';
  if (str.includes('nexusmods')) return 'NexusMods';
  if (str.includes('mixdrop')) return 'Mixdrop';
  if (str.includes('uploady')) return 'Uploady';
  if (str.includes('cyberdrop')) return 'Cyberdrop';
  if (str.includes('catbox')) return 'Catbox';
  if (str.includes('darkibox')) return 'Darkibox';
  if (str.includes('filespace')) return 'FileSpace';
  if (str.includes('hubcloud')) return 'HubCloud';
  if (str.includes('drive.google') || str.includes('googledrive')) return 'Google Drive';
  if (str.includes('bunkr') || str.includes('balbums')) return 'Bunkr';
  if (str.includes('onedrive') || str.includes('sharepoint')) return 'OneDrive';
  if (str.includes('workupload')) return 'Workupload';
  if (str.includes('krakenfiles')) return 'Krakenfiles';
  if (str.includes('clicknupload')) return 'ClicknUpload';
  if (str.includes('streamtape')) return 'Streamtape';
  if (str.includes('filedot')) return 'Filedot';
  if (str.includes('filemoon')) return 'Filemoon';
  if (str.includes('doodstream') || str.includes('dood.')) return 'DoodStream';
  if (str.includes('voe.sx')) return 'Voe';
  if (str.includes('downmedialink')) return 'DownMediaLink';
  if (str.includes('fshare.vn')) return 'Fshare';
  if (str.includes('wupfile')) return 'Wupfile';
  if (str.includes('userload')) return 'Userload';
  if (str.includes('bowfile')) return 'Bowfile';
  if (str.includes('fastclick')) return 'FastClick';
  if (str.includes('uploadgig')) return 'Uploadgig';
  if (str.includes('hexupload')) return 'Hexupload';
  if (str.includes('filerio')) return 'Filerio';
  if (str.includes('drime.cloud')) return 'Drime Cloud';
  if (str.includes('turbo.cr') || str.includes('turbocdn')) return 'Turbo.cr';
  if (str.includes('e-hentai')) return 'E-Hentai';
  if (str.includes('eporner')) return 'EPorner';
  if (str.includes('fansly')) return 'Fansly';
  if (str.includes('gelbooru')) return 'Gelbooru';
  if (str.includes('hitomi')) return 'Hitomi';
  if (str.includes('koofr')) return 'Koofr';
  if (str.includes('mangadex')) return 'Mangadex';
  if (str.includes('webtoon')) return 'Webtoon';
  if (str.includes('hubdrive')) return 'HubDrive';
  if (str.includes('driveseed')) return 'DriveSeed';
  if (str.includes('datavaults')) return 'DataVaults';
  if (str.includes('transfernow')) return 'TransferNow';
  if (str.includes('t.me') || str.includes('telegram')) return 'Telegram';
  if (str.includes('discord')) return 'Discord';

  // Fallback de extração dinâmica de domínio para QUALQUER site/hoster não catalogado
  const candidateUrls = [file.sourceUrl, file.originalUrl, file.originalLink, file.downloadUrl, file.directUrl, file.url, file.id];
  for (const rawUrl of candidateUrls) {
    if (!rawUrl || typeof rawUrl !== 'string') continue;
    try {
      const uStr = rawUrl.startsWith('http') ? rawUrl : 'https://' + rawUrl;
      const parsed = new URL(uStr);
      const domainParts = parsed.hostname.replace(/^www\./i, '').split('.');
      if (domainParts.length >= 2) {
        const hName = domainParts[domainParts.length - 2];
        if (hName && hName.length > 2 && hName !== 'tb-cdn' && hName !== 'torbox' && hName !== 'localhost' && hName !== '127') {
          return hName.charAt(0).toUpperCase() + hName.slice(1);
        }
      }
    } catch (e) {}
  }

  return null;
}

function getOriginTag(file) {
  if (!file) return { text: 'Portable', bg: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.35)' };
  const src = String(file.source || file.origin || '').toLowerCase();
  const idStr = String(file.id || '').toLowerCase();
  const isExt = src === 'extension' || src === 'web' || src === 'browser' || file.isWeb || idStr.startsWith('ext_');
  if (isExt) {
    return { text: 'Extensão Nexus', bg: 'rgba(56, 189, 248, 0.18)', color: '#38bdf8', border: 'rgba(56, 189, 248, 0.45)' };
  }
  return { text: 'Portable', bg: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.35)' };
}

function buildTagsGroupElement(serviceTag, folderTag, isTableRow = false, originTag = null) {
  const container = document.createElement('span');
  container.className = 'unified-tags-group';
  const pad = isTableRow ? '2px 6px' : '2px 7px';
  const fontSize = isTableRow ? '10px' : '11px';
  const height = isTableRow ? '18px' : '20px';
  const gap = '5px';
  const marginR = isTableRow ? '6px' : '8px';

  container.style.cssText = `display: inline-flex; align-items: center; gap: ${gap}; margin-right: ${marginR}; flex-shrink: 0; vertical-align: middle;`;

  if (originTag && originTag.text) {
    const oTag = document.createElement('span');
    oTag.style.cssText = `background: ${originTag.bg}; color: ${originTag.color}; border: 1px solid ${originTag.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; display: inline-flex; align-items: center; justify-content: center; height: ${height}; box-sizing: border-box; flex-shrink: 0; white-space: nowrap; line-height: 1; margin: 0;`;
    oTag.textContent = originTag.text;
    container.appendChild(oTag);
  }

  if (serviceTag) {
    const tag1 = document.createElement('span');
    tag1.style.cssText = `background: ${serviceTag.bg}; color: ${serviceTag.color}; border: 1px solid ${serviceTag.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; display: inline-flex; align-items: center; justify-content: center; height: ${height}; box-sizing: border-box; flex-shrink: 0; white-space: nowrap; line-height: 1; margin: 0;`;
    tag1.textContent = serviceTag.text;
    container.appendChild(tag1);

    if (serviceTag.hosterTag) {
      const ht = serviceTag.hosterTag;
      const tag2 = document.createElement('span');
      tag2.style.cssText = `background: ${ht.bg}; color: ${ht.color}; border: 1px solid ${ht.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; display: inline-flex; align-items: center; justify-content: center; height: ${height}; box-sizing: border-box; flex-shrink: 0; white-space: nowrap; line-height: 1; margin: 0;`;
      tag2.textContent = ht.text;
      container.appendChild(tag2);
    }
  }

  if (folderTag && folderTag.text) {
    const tag3 = document.createElement('span');
    tag3.style.cssText = `background: ${folderTag.bg}; color: ${folderTag.color}; border: 1px solid ${folderTag.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; display: inline-flex; align-items: center; justify-content: center; height: ${height}; box-sizing: border-box; flex-shrink: 0; white-space: nowrap; line-height: 1; margin: 0;`;
    tag3.textContent = folderTag.text;
    container.appendChild(tag3);
  }

  return container;
}

function renderServiceTagHTML(sTag, isTableRow = false, originTag = null) {
  if (!sTag && !originTag) return '';
  const pad = isTableRow ? '2px 6px' : '2px 7px';
  const fontSize = isTableRow ? '10px' : '11px';
  let html = '';
  if (originTag && originTag.text) {
    html += `<span style="background: ${originTag.bg}; color: ${originTag.color}; border: 1px solid ${originTag.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; margin-right: 6px; display: inline-block; vertical-align: middle; flex-shrink: 0; white-space: nowrap;">${originTag.text}</span>`;
  }
  if (sTag) {
    html += `<span style="background: ${sTag.bg}; color: ${sTag.color}; border: 1px solid ${sTag.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; margin-right: 6px; display: inline-block; vertical-align: middle; flex-shrink: 0; white-space: nowrap;">${sTag.text}</span>`;
    if (sTag.hosterTag) {
      const ht = sTag.hosterTag;
      html += `<span style="background: ${ht.bg}; color: ${ht.color}; border: 1px solid ${ht.border}; font-weight: 700; padding: ${pad}; border-radius: 4px; font-size: ${fontSize}; margin-right: 6px; display: inline-block; vertical-align: middle; flex-shrink: 0; white-space: nowrap;">${ht.text}</span>`;
    }
  }
  return html;
}

function isItemProcessedByTorbox(file) {
  if (!file) return false;
  if (file.isTorbox === false) return false;
  const id = String(file.id || '');
  const svc = String(file.service || '').toLowerCase();
  const dUrl = String(file.directUrl || file.downloadUrl || file.url || '').toLowerCase();
  return !!(
    file.isTorbox === true ||
    id.startsWith('torbox_') ||
    file.torboxType ||
    (file.torboxId && Number(file.torboxId) > 0) ||
    svc === 'torbox' ||
    dUrl.includes('tb-cdn') ||
    dUrl.includes('api.torbox.app')
  );
}

function getRawHosterTag(file) {
  if (!file) return { text: 'Download Direto', bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' };

  const id = String(file.id || '');
  const service = String((file && file.service) || '');
  const serviceLower = service.toLowerCase();
  // Prioriza URLs originais do hoster (antes de eventual substituicao de url/directUrl por tb-cdn)
  const origUrl = String((file && (file.originalUrl || file.sourceUrl || file.sendUrl || file.mediafireUrl || file.teraboxUrl || file.bunkrPageUrl || file.oneDriveUrl || file.url || file.downloadUrl || file.directUrl || '')) || '').toLowerCase();

  if (id.startsWith('gdrive_') || service === 'Google Drive' || origUrl.includes('drive.google.com') || origUrl.includes('docs.google.com')) {
    return { text: 'Google Drive', bg: 'rgba(34, 197, 94, 0.18)', color: '#4ade80', border: 'rgba(34, 197, 94, 0.4)' };
  }
  if (id.startsWith('filester_') || serviceLower === 'filester' || origUrl.includes('filester.sh') || origUrl.includes('filester.me') || origUrl.includes('fsc2.cdn.cr')) {
    return { text: 'Filester', bg: 'rgba(56, 189, 248, 0.18)', color: '#38bdf8', border: 'rgba(56, 189, 248, 0.4)' };
  }
  if (id.startsWith('megaup_') || serviceLower === 'megaup' || origUrl.includes('megaup.net')) {
    return { text: 'MegaUp', bg: 'rgba(168, 85, 247, 0.18)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.4)' };
  }
  if (id.startsWith('bunkr_') || service === 'Bunkr' || origUrl.includes('bunkr') || origUrl.includes('balbums') || (origUrl.includes('.cdn.cr') && !origUrl.includes('fsc2.cdn.cr'))) {
    return { text: 'Bunkr', bg: 'rgba(99, 102, 241, 0.18)', color: '#818cf8', border: 'rgba(99, 102, 241, 0.4)' };
  }
  if (id.startsWith('terabox_') || service === 'TeraBox' || origUrl.includes('terabox') || origUrl.includes('1024tera') || origUrl.includes('freeterabox') || origUrl.includes('gibibox') || origUrl.includes('4funbox')) {
    return { text: 'TeraBox', bg: 'rgba(255, 170, 0, 0.18)', color: '#ffb703', border: 'rgba(255, 170, 0, 0.4)' };
  }
  if (id.startsWith('mediafire_') || service === 'MediaFire' || origUrl.includes('mediafire.com')) {
    return { text: 'MediaFire', bg: 'rgba(6, 182, 212, 0.18)', color: '#38bdf8', border: 'rgba(6, 182, 212, 0.4)' };
  }
  if (id.startsWith('onedrive_') || service === 'Microsoft OneDrive' || origUrl.includes('onedrive') || origUrl.includes('1drv.ms') || origUrl.includes('sharepoint')) {
    return { text: 'Microsoft OneDrive', bg: 'rgba(255, 255, 255, 0.18)', color: '#ffffff', border: 'rgba(255, 255, 255, 0.4)' };
  }
  if (id.startsWith('send_') || service === 'Send' || origUrl.includes('send.now') || origUrl.includes('send.cm') || origUrl.includes('sendit.cloud')) {
    return { text: 'Send', bg: 'rgba(236, 72, 153, 0.18)', color: '#f472b6', border: 'rgba(236, 72, 153, 0.4)' };
  }
  if (id.startsWith('pixeldrain_') || service === 'PixelDrain' || origUrl.includes('pixeldrain.com')) {
    return { text: 'PixelDrain', bg: 'rgba(249, 115, 22, 0.18)', color: '#fb923c', border: 'rgba(249, 115, 22, 0.4)' };
  }
  if (id.startsWith('drime_') || service === 'Drime Cloud' || origUrl.includes('drime.cloud')) {
    return { text: 'Drime Cloud', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.4)' };
  }
  if (id.startsWith('turbo_') || service === 'Turbo.cr' || origUrl.includes('turbo.cr') || origUrl.includes('turbocdn.st')) {
    return { text: 'Turbo.cr', bg: 'rgba(244, 63, 94, 0.18)', color: '#fb7185', border: 'rgba(244, 63, 94, 0.4)' };
  }
  if (id.startsWith('vik1ng_') || service === 'Vik1ngFile' || origUrl.includes('vik1ngfile') || origUrl.includes('vik1ngf1le') || origUrl.includes('vikingfile')) {
    return { text: 'Vik1ngFile', bg: 'rgba(168, 85, 247, 0.18)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.4)' };
  }
  if (id.startsWith('gofile_') || service === 'GoFile' || origUrl.includes('gofile.io') || origUrl.includes('gofile')) {
    return { text: 'GoFile', bg: 'rgba(59, 130, 246, 0.18)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.4)' };
  }
  if (id.startsWith('mega_') || serviceLower === 'mega' || origUrl.includes('mega.nz') || origUrl.includes('mega.co.nz') || origUrl.includes('mega.io')) {
    return { text: 'MEGA', bg: 'rgba(239, 68, 68, 0.18)', color: '#f87171', border: 'rgba(239, 68, 68, 0.4)' };
  }
  if (id.startsWith('psn_') || serviceLower === 'playstation' || origUrl.includes('dl.playstation.net') || origUrl.includes('playstation.net')) {
    return { text: 'PlayStation', bg: 'rgba(0, 112, 209, 0.22)', color: '#60a5fa', border: 'rgba(0, 112, 209, 0.5)' };
  }
  if (id.startsWith('1fichier_') || id.startsWith('onefichier_') || serviceLower === '1fichier' || origUrl.includes('1fichier.com')) {
    return { text: '1Fichier', bg: 'rgba(99, 102, 241, 0.18)', color: '#818cf8', border: 'rgba(99, 102, 241, 0.4)' };
  }
  if (id.startsWith('rapidgator_') || serviceLower === 'rapidgator' || origUrl.includes('rapidgator.net') || origUrl.includes('rg.to')) {
    return { text: 'RapidGator', bg: 'rgba(234, 88, 12, 0.18)', color: '#fb923c', border: 'rgba(234, 88, 12, 0.4)' };
  }
  if (id.startsWith('datanodes_') || serviceLower === 'datanodes' || origUrl.includes('datanodes.to') || origUrl.includes('datanodes.')) {
    return { text: 'DataNodes', bg: 'rgba(59, 130, 246, 0.18)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.4)' };
  }
  if (id.startsWith('filekeeper_') || serviceLower === 'filekeeper' || origUrl.includes('filekeeper.net') || origUrl.includes('filekeeper.')) {
    return { text: 'FileKeeper', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.4)' };
  }
  if (id.startsWith('fileditch_') || serviceLower === 'fileditch' || origUrl.includes('fileditch')) {
    return { text: 'FileDitch', bg: 'rgba(244, 63, 94, 0.18)', color: '#fb7185', border: 'rgba(244, 63, 94, 0.4)' };
  }
  if ((file && file.torboxType === 'torrent') || service === 'Torrent' || id.includes('torrent') || !!(file && file.hash) || origUrl.startsWith('magnet:') || origUrl.endsWith('.torrent')) {
    return { text: 'Torrent', bg: 'rgba(234, 179, 8, 0.18)', color: '#facc15', border: 'rgba(234, 179, 8, 0.4)' };
  }
  if (id.startsWith('generic_') || id.startsWith('scraper_') || service === 'generic' || service === 'Sites Genéricos' || (file && file.folderName && file.folderName.includes('Sites Genéricos'))) {
    return { text: 'Sites Genéricos', bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' };
  }

  // Se o servico vier como 'torbox', tenta extrair o hoster original pela URL
  const detectedFromTb = detectTorboxHoster(file);
  if (detectedFromTb && detectedFromTb.toLowerCase() !== 'torbox') {
    return { text: detectedFromTb, bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' };
  }

  let hostName = (service && serviceLower !== 'torbox' && service !== 'Google Drive') ? service : '';
  if (!hostName) {
    try {
      if (origUrl && origUrl.startsWith('http')) {
        const parsed = new URL(origUrl);
        const host = parsed.hostname.replace(/^www\./i, '');
        const parts = host.split('.');
        if (parts.length >= 2) {
          const domainName = parts[parts.length - 2];
          if (domainName && domainName.length > 2 && domainName !== 'tb-cdn' && domainName !== 'torbox') {
            hostName = domainName.charAt(0).toUpperCase() + domainName.slice(1);
          }
        }
      }
    } catch (e) {}
  }

  if (!hostName) return null;
  return { text: hostName, bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' };
}

function getServiceTag(file) {
  if (!file) return { text: 'Download Direto', bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' };

  const hosterTag = getRawHosterTag(file);
  const usedTorbox = isItemProcessedByTorbox(file);

  if (usedTorbox) {
    const result = {
      text: 'Torbox',
      bg: 'rgba(139, 92, 246, 0.18)',
      color: '#a78bfa',
      border: 'rgba(139, 92, 246, 0.4)'
    };
    if (hosterTag && hosterTag.text && hosterTag.text.toLowerCase() !== 'torbox') {
      result.hoster = hosterTag.text;
      result.hosterTag = hosterTag;
    }
    return result;
  }

  return hosterTag || { text: 'Download Direto', bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' };
}

function getItemSortRank(item) {
  if (!item) return 4;
  if (item.status === 'downloading') return 1;
  if (item.status === 'pending') return 2;
  if (item.status === 'paused') return 3;
  return 4;
}

function getFolderSortRank(folderItems) {
  if (!folderItems || folderItems.length === 0) return 4;
  if (folderItems.some(i => i.status === 'downloading')) return 1;
  if (folderItems.some(i => i.status === 'pending')) return 2;
  if (folderItems.some(i => i.status === 'paused')) return 3;
  return 4;
}

function renderQueue(queue) {
  // 1. Filtrar downloads ativos
  const activeDownloads = queue.filter(item => item.status === 'downloading');
  const pendingAndActive = queue.filter(item => item.status === 'pending' || item.status === 'downloading').length;

  // Atualiza badge na barra lateral
  if (pendingAndActive > 0) {
    if (queueBadge.textContent !== pendingAndActive.toString()) {
      queueBadge.textContent = pendingAndActive.toString();
    }
    queueBadge.style.display = 'inline-block';
  } else {
    queueBadge.style.display = 'none';
  }
  window._updateQueueUIForTest = (q) => {
    renderQueue(q);
  };

  // Renderiza card ativo no topo (100% Livre de Piscar / Sem repaints desnecessários)
  if (activeDownloads.length > 0 && activeDownloadPanel) {
    const active = activeDownloads[0]; // Exibe o primeiro ativo no card principal
    
    if (activeDownloadPanel.style.display !== 'flex') {
      activeDownloadPanel.style.display = 'flex';
    }
    
    // Atualiza título e tags SOMENTE quando o item ativo muda de arquivo (sem re-parse de HTML em loop)
    if (activeDownloadPanel.dataset.activeItemId !== active.id) {
      activeDownloadPanel.dataset.activeItemId = active.id;
      const pureFileName = (active.name || '').includes('/') ? active.name.split('/').pop() : active.name;
      const sTag = getServiceTag(active);
      const tag = getFileTypeTag(active);
      const spanServiceTags = renderServiceTagHTML(sTag, false, getOriginTag(active));
      const spanFileTag = `<span style="background: ${tag.bg}; color: ${tag.color}; border: 1px solid ${tag.border}; font-weight: 700; padding: 2px 7px; border-radius: 4px; font-size: 11px; margin-right: 8px; display: inline-block; vertical-align: middle;">${tag.text}</span>`;
      if (activeFilename) {
        activeFilename.innerHTML = `${spanServiceTags}${spanFileTag}${escapeHtml(pureFileName)}`;
        activeFilename.title = pureFileName;
      }
      if (btnActivePause) btnActivePause.onclick = () => window.api.pauseDownload(active.id);
      if (btnActiveCancel) {
        btnActiveCancel.onclick = async () => {
          if (await showCustomConfirm(`Cancelar o download do arquivo "${active.name}"?`, 'Cancelar Download')) {
            window.api.cancelDownload(active.id);
          }
        };
      }
    }

    if (active && torboxCloudFiles && torboxCloudFiles.length > 0) {
      const matchingCloudItem = torboxCloudFiles.find(f => 
        String(f.id) === String(active.id) ||
        (f.torboxId && (String(f.torboxId) === String(active.torboxId) || String(f.torboxId) === String(active.numericId)))
      );
      if (matchingCloudItem && !matchingCloudItem.isFinished && matchingCloudItem.progress !== undefined && matchingCloudItem.progress < 100) {
        active.cloudProgress = matchingCloudItem.progress;
        active.cloudMessage = `Torbox baixando no servidor (${matchingCloudItem.progress}%)...`;
      }
    }

    const isTorboxActive = active && (String(active.id).startsWith('torbox_') || active.torboxType || active.torboxId || active.service === 'torbox');
    if (isTorboxActive && (active.downloadedBytes === 0 || active.downloadedBytes === undefined) && (active.cloudProgress === undefined && !active.cloudMessage)) {
      active.cloudProgress = active.progress || 0;
      active.cloudMessage = `Torbox baixando no servidor (${active.cloudProgress}%)...`;
    }

    const activeBadgeEl = document.getElementById('active-badge-element');
    const activeCloudNotice = document.getElementById('active-cloud-notice-container');

    if (isTorboxActive && (active.cloudMessage || active.cloudProgress !== undefined)) {
      const cProg = active.cloudProgress !== undefined ? active.cloudProgress : (active.progress || 0);
      
      if (activeBadgeEl && activeBadgeEl.dataset.state !== 'cloud') {
        activeBadgeEl.dataset.state = 'cloud';
        activeBadgeEl.innerHTML = '<img src="assets/torbox_box_logo.png" width="14" height="14" style="vertical-align: middle; margin-right: 4px;"> AGUARDANDO TORBOX';
        activeBadgeEl.classList.add('cloud-waiting');
      }

      if (activeCloudNotice && activeCloudNotice.style.display !== 'flex') {
        activeCloudNotice.style.display = 'flex';
        activeCloudNotice.innerHTML = `
          <span class="notice-icon" style="display: flex; align-items: center;"><img src="assets/torbox_box_logo.png" width="22" height="22" style="filter: drop-shadow(0 0 6px rgba(167,139,250,0.6));"></span>
          <div class="notice-body">
            <div class="notice-title">Aguardando download nos servidores do Torbox (${cProg}%)</div>
            <div class="notice-desc">O arquivo está sendo baixado no servidor Torbox. O download local no Nexus iniciará automaticamente assim que o Torbox finalizar.</div>
          </div>
        `;
      }
      if (activeProgressText) activeProgressText.textContent = `Torbox ${cProg}%`;
      if (activeProgressBar) activeProgressBar.style.width = `${cProg}%`;
      if (activeSpeedText) activeSpeedText.textContent = 'Servidor Torbox Processando';
      if (activeEtaText) activeEtaText.textContent = 'Aguardando Conclusão';
    } else {
      if (activeBadgeEl && activeBadgeEl.dataset.state !== 'local') {
        activeBadgeEl.dataset.state = 'local';
        activeBadgeEl.textContent = 'BAIXANDO AGORA';
        activeBadgeEl.classList.remove('cloud-waiting');
      }
      if (activeCloudNotice && activeCloudNotice.style.display !== 'none') {
        activeCloudNotice.style.display = 'none';
      }
      if (activeProgressText) activeProgressText.textContent = `${active.progress || 0}%`;
      if (activeProgressBar) activeProgressBar.style.width = `${active.progress || 0}%`;
      if (activeSpeedText) activeSpeedText.textContent = `${formatBytes(active.speed)}/s`;
      if (activeEtaText) activeEtaText.textContent = formatETA(active.eta);
    }
    if (activeBytesText) activeBytesText.textContent = `${formatBytes(active.downloadedBytes)} / ${formatBytes(active.size)}`;
  } else if (activeDownloadPanel) {
    if (activeDownloadPanel.style.display !== 'none') {
      activeDownloadPanel.style.display = 'none';
    }
    activeDownloadPanel.dataset.activeItemId = '';
  }

  // 2. Renderiza lista da fila (Reconciliação In-Place para EVITAR PISCAR no hover)
  if (queueTotalCount.textContent !== queue.length.toString()) {
    queueTotalCount.textContent = queue.length.toString();
  }

  const emptyStateElem = document.getElementById('queue-empty-state');
  if (queue.length === 0) {
    queueItemsList.innerHTML = '';
    if (emptyStateElem) emptyStateElem.style.display = 'flex';
    return;
  }

  if (emptyStateElem) emptyStateElem.style.display = 'none';

  const extractSplitBaseForQueue = (name) => {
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
  };

  // Agrupa arquivos por nome base de partes divididas (independente de atraso/batchId ou troca de tag DataNodes->Torbox) ou por pasta
  const folderMap = new Map();
  queue.forEach(item => {
    const sTag = getServiceTag(item);
    const serviceName = sTag ? (sTag.hoster ? `${sTag.text} ${sTag.hoster}` : sTag.text) : 'Google Drive';
    const splitBase = extractSplitBaseForQueue(item.name) || extractSplitBaseForQueue(item.folderName);

    let rawFolder = splitBase || item.folderName || 'Downloads';
    let groupKey;

    if (splitBase) {
      const normSplit = splitBase.toLowerCase().replace(/[_\s]+/g, ' ').trim();
      groupKey = `split:::${normSplit}`;
    } else {
      const normFolder = rawFolder.toLowerCase().replace(/[_\s]+/g, ' ').trim();
      const isGenericFolder = !rawFolder || rawFolder === 'Downloads' || normFolder.includes('avulso') || normFolder.includes('genérico') || normFolder.includes('generico');
      const batchSuffix = (isGenericFolder && item.batchId) ? `:::${item.batchId}` : '';
      groupKey = isGenericFolder ? `${serviceName}:::${normFolder}${batchSuffix}` : `folder:::${normFolder}`;
    }

    if (!folderMap.has(groupKey)) {
      folderMap.set(groupKey, { serviceName, folderName: rawFolder, items: [] });
    }
    folderMap.get(groupKey).items.push(item);
  });

  // Ordena partes divididas numericamente (.001, .002, .003...) dentro do mesmo grupo
  folderMap.forEach((group, key) => {
    if (key.startsWith('split:::') && group.items.length > 1) {
      group.items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' }));
    }
  });

  // Helper para identificar se um item está aguardando/processando exclusivamente na nuvem Torbox antes de baixar no PC
  const isTorboxPendingItem = (item) => {
    if (!item || item.status === 'completed' || item.status === 'failed' || item.status === 'paused') return false;
    const isTb = !!(item.torboxType || item.torboxId || (item.id && String(item.id).startsWith('torbox_')) || item.service === 'torbox' || item.routingMode === 'torbox_nexus');
    if (!isTb) return false;

    // Se o item já está sendo transferido/baixado localmente no PC (sem pendência na nuvem), vai para Em Andamento
    if (item.status === 'downloading' && !item.isCloudProcessing && !item.cloudMessage) return false;

    // Se estiver explicitamente processando/gerando link na nuvem do Torbox
    if (item.isCloudProcessing || item.isCloudDownloading) return true;
    if (item.cloudMessage && !item.cloudMessage.toLowerCase().includes('concluído')) return true;
    if (item.cloudProgress !== undefined && item.cloudProgress < 100) return true;
    if (item.cloudStatus && (item.cloudStatus.includes('Fila') || item.cloudStatus.includes('Baixando') || item.cloudStatus.includes('Processando') || item.cloudStatus.includes('Aguardando') || item.cloudStatus.includes('Enviando'))) return true;
    if (item.isFinished === false) return true;
    if ((item.torboxType || (item.id && String(item.id).startsWith('torbox_'))) && item.cloudMessage) return true;

    return false;
  };

  // Garante a existência dos três containers de seção na fila
  let activeSection = queueItemsList.querySelector('#queue-active-section');
  if (!activeSection) {
    activeSection = document.createElement('div');
    activeSection.id = 'queue-active-section';
    activeSection.innerHTML = `
      <div class="queue-section-header">
        <div class="queue-section-title">
          <span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: -2px; margin-right: 6px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>Em Progresso e Fila Ativa</span>
          <span class="queue-section-count" id="queue-active-count">0</span>
        </div>
        <button class="btn btn-outline btn-sm" id="btn-collapse-active-sec" title="Recolher/Expandir pastas em progresso" style="display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; font-size: 12px; border-radius: 6px;">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="18 15 12 9 6 15"></polyline>
          </svg>
          <span>Recolher Pastas</span>
        </button>
      </div>
      <div class="queue-section-body" id="queue-active-body"></div>
    `;
    queueItemsList.appendChild(activeSection);

    const btnCollapseActive = activeSection.querySelector('#btn-collapse-active-sec');
    if (btnCollapseActive) {
      btnCollapseActive.onclick = () => toggleSectionCollapse('active');
    }
  }

  let torboxSection = queueItemsList.querySelector('#queue-torbox-section');
  if (!torboxSection) {
    torboxSection = document.createElement('div');
    torboxSection.id = 'queue-torbox-section';
    torboxSection.innerHTML = `
      <div class="queue-section-header" style="border-left-color: #a78bfa;">
        <div class="queue-section-title">
          <span><img src="assets/torbox_box_logo.png" width="18" height="18" style="vertical-align: middle; margin-right: 6px; filter: drop-shadow(0 0 4px rgba(167,139,250,0.5));"> Aguardando / Processando no Torbox</span>
          <span class="queue-section-count" id="queue-torbox-count" style="background: rgba(167, 139, 250, 0.2); color: #a78bfa;">0</span>
        </div>
        <button class="btn btn-outline btn-sm" id="btn-collapse-torbox-sec" title="Recolher/Expandir pastas no Torbox" style="display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; font-size: 12px; border-radius: 6px; border-color: rgba(167,139,250,0.3); color: #a78bfa;">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="18 15 12 9 6 15"></polyline>
          </svg>
          <span>Recolher Pastas</span>
        </button>
      </div>
      <div class="queue-section-body" id="queue-torbox-body"></div>
    `;
    queueItemsList.appendChild(torboxSection);

    const btnCollapseTorbox = torboxSection.querySelector('#btn-collapse-torbox-sec');
    if (btnCollapseTorbox) {
      btnCollapseTorbox.onclick = () => toggleSectionCollapse('torbox');
    }
  }

  let completedSection = queueItemsList.querySelector('#queue-completed-section');
  if (!completedSection) {
    completedSection = document.createElement('div');
    completedSection.id = 'queue-completed-section';
    completedSection.innerHTML = `
      <div class="queue-section-header completed-header">
        <div class="queue-section-title">
          <span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: -2px; margin-right: 6px;"><polyline points="20 6 9 17 4 12"/></svg>Downloads Concluídos</span>
          <span class="queue-section-count" id="queue-completed-count">0</span>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <button class="btn btn-outline btn-sm" id="btn-collapse-completed-sec" title="Recolher/Expandir pastas concluídas" style="display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; font-size: 12px; border-radius: 6px;">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="18 15 12 9 6 15"></polyline>
            </svg>
            <span>Recolher Pastas</span>
          </button>
          <button class="btn btn-outline-success btn-sm" id="btn-clear-completed-sec" title="Limpar downloads concluídos" style="display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; font-size: 12px; border-radius: 6px;">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span>Limpar Concluídos</span>
          </button>
        </div>
      </div>
      <div class="queue-section-body" id="queue-completed-body"></div>
    `;
    queueItemsList.appendChild(completedSection);

    const btnClearCompletedSec = completedSection.querySelector('#btn-clear-completed-sec');
    if (btnClearCompletedSec) {
      btnClearCompletedSec.onclick = () => window.api.clearCompleted();
    }
    const btnCollapseCompletedSec = completedSection.querySelector('#btn-collapse-completed-sec');
    if (btnCollapseCompletedSec) {
      btnCollapseCompletedSec.onclick = () => toggleSectionCollapse('completed');
    }
  }

  const activeBody = activeSection.querySelector('#queue-active-body');
  const torboxBody = torboxSection.querySelector('#queue-torbox-body');
  const completedBody = completedSection.querySelector('#queue-completed-body');

  // Separa diretórios entre ativos, aguardando Torbox e concluídos
  const activeEntries = [];
  const torboxEntries = [];
  const completedEntries = [];

  folderMap.forEach(({ serviceName, folderName, items: folderItems }, groupKey) => {
    const completedCount = folderItems.filter(f => f.status === 'completed').length;
    const isFolderAllCompleted = completedCount === folderItems.length;

    if (isFolderAllCompleted) {
      completedEntries.push([groupKey, folderName, folderItems]);
    } else {
      const nonCompleted = folderItems.filter(f => f.status !== 'completed');
      const hasLocalDownloading = nonCompleted.some(f => f.status === 'downloading' && !isTorboxPendingItem(f));
      const hasTorboxPending = nonCompleted.some(f => isTorboxPendingItem(f));

      if (hasTorboxPending && !hasLocalDownloading) {
        torboxEntries.push([groupKey, folderName, folderItems]);
      } else {
        activeEntries.push([groupKey, folderName, folderItems]);
      }
    }
  });

  activeEntries.sort((a, b) => {
    const rankA = getFolderSortRank(a[2]);
    const rankB = getFolderSortRank(b[2]);
    if (rankA !== rankB) return rankA - rankB;
    return a[1].localeCompare(b[1]);
  });

  torboxEntries.sort((a, b) => a[1].localeCompare(b[1]));

  const getCompletedTime = (item) => {
    if (!item) return 0;
    const candidates = [
      item.completedAt,
      item.completedTime,
      item.finishedAt,
      item.addedAt,
      item.timestamp,
      item.createdAt
    ];

    for (const val of candidates) {
      if (val !== undefined && val !== null && val !== '') {
        if (typeof val === 'number' && !isNaN(val) && val > 0) {
          return val < 10000000000 ? val * 1000 : val;
        }
        if (typeof val === 'string') {
          const parsed = Date.parse(val);
          if (!isNaN(parsed) && parsed > 0) return parsed;
          const num = Number(val);
          if (!isNaN(num) && num > 0) {
            return num < 10000000000 ? num * 1000 : num;
          }
        }
      }
    }
    return 0;
  };

  const getFileSize = (item) => Number(item.size || item.fileSize || 0);

  // Exibe/oculta o seletor de filtro interno da aba Concluídos
  const completedFilterContainer = document.getElementById('completed-filter-container');
  if (completedFilterContainer) {
    completedFilterContainer.style.display = currentQueueSubtab === 'completed' ? 'flex' : 'none';
  }

  // Ordena itens internos e pastas da aba Concluídos de acordo com o filtro selecionado
  completedEntries.forEach(entry => {
    entry[2].sort((a, b) => {
      if (currentCompletedSortMode === 'recent_desc') {
        return getCompletedTime(b) - getCompletedTime(a);
      } else if (currentCompletedSortMode === 'recent_asc') {
        return getCompletedTime(a) - getCompletedTime(b);
      } else if (currentCompletedSortMode === 'name_asc') {
        return (a.name || '').localeCompare(b.name || '');
      } else if (currentCompletedSortMode === 'name_desc') {
        return (b.name || '').localeCompare(a.name || '');
      } else if (currentCompletedSortMode === 'size_desc') {
        return getFileSize(b) - getFileSize(a);
      }
      return getCompletedTime(b) - getCompletedTime(a);
    });
  });

  completedEntries.sort((a, b) => {
    if (currentCompletedSortMode === 'recent_desc') {
      const maxA = Math.max(...a[2].map(item => getCompletedTime(item)), 0);
      const maxB = Math.max(...b[2].map(item => getCompletedTime(item)), 0);
      if (maxA !== maxB) return maxB - maxA;
      return a[1].localeCompare(b[1]);
    } else if (currentCompletedSortMode === 'recent_asc') {
      const minA = Math.min(...a[2].map(item => getCompletedTime(item)), Infinity);
      const minB = Math.min(...b[2].map(item => getCompletedTime(item)), Infinity);
      if (minA !== minB) return minA - minB;
      return a[1].localeCompare(b[1]);
    } else if (currentCompletedSortMode === 'name_asc') {
      return a[1].localeCompare(b[1]);
    } else if (currentCompletedSortMode === 'name_desc') {
      return b[1].localeCompare(a[1]);
    } else if (currentCompletedSortMode === 'size_desc') {
      const totalA = a[2].reduce((sum, item) => sum + getFileSize(item), 0);
      const totalB = b[2].reduce((sum, item) => sum + getFileSize(item), 0);
      return totalB - totalA;
    }
    const maxA = Math.max(...a[2].map(item => getCompletedTime(item)), 0);
    const maxB = Math.max(...b[2].map(item => getCompletedTime(item)), 0);
    return maxB - maxA;
  });

  lastQueueData = queue;

  // Atualiza Badges das 3 Sub-Abas com acendimento dinâmico quando count >= 1
  const activeItemsCount = queue.filter(item => item.status !== 'completed' && !isTorboxPendingItem(item)).length;
  const torboxItemsCount = queue.filter(item => item.status !== 'completed' && isTorboxPendingItem(item)).length;
  const completedItemsCount = queue.filter(item => item.status === 'completed').length;

  const badgeSubtabActive = document.getElementById('badge-subtab-active');
  const badgeSubtabTorbox = document.getElementById('badge-subtab-torbox');
  const badgeSubtabCompleted = document.getElementById('badge-subtab-completed');

  const updateSubtabBadgeStyle = (badgeEl, count, activeBg, activeBorder, activeShadow) => {
    if (!badgeEl) return;
    badgeEl.textContent = count.toString();
    if (count > 0) {
      badgeEl.style.background = activeBg;
      badgeEl.style.color = '#ffffff';
      badgeEl.style.border = activeBorder;
      badgeEl.style.boxShadow = activeShadow;
      badgeEl.style.opacity = '1';
    } else {
      badgeEl.style.background = 'rgba(255, 255, 255, 0.08)';
      badgeEl.style.color = '#94a3b8';
      badgeEl.style.border = '1px solid rgba(255, 255, 255, 0.12)';
      badgeEl.style.boxShadow = 'none';
      badgeEl.style.opacity = '0.7';
    }
  };

  updateSubtabBadgeStyle(badgeSubtabActive, activeItemsCount, '#3b82f6', '1px solid rgba(59, 130, 246, 0.6)', '0 0 8px rgba(59, 130, 246, 0.5)');
  updateSubtabBadgeStyle(badgeSubtabTorbox, torboxItemsCount, 'linear-gradient(135deg, #f59e0b, #d97706)', '1px solid rgba(245, 158, 11, 0.6)', '0 0 10px rgba(245, 158, 11, 0.5)');
  updateSubtabBadgeStyle(badgeSubtabCompleted, completedItemsCount, '#10b981', '1px solid rgba(16, 185, 129, 0.6)', '0 0 8px rgba(16, 185, 129, 0.4)');

  // Controla visibilidade das seções baseando-se na sub-aba ativa (currentQueueSubtab)
  const subtabEmptyState = document.getElementById('queue-empty-state');
  const queueEmptyTitle = document.getElementById('queue-empty-title');
  const queueEmptyDesc = document.getElementById('queue-empty-desc');

  if (currentQueueSubtab === 'active') {
    activeSection.style.display = activeEntries.length > 0 ? 'block' : 'none';
    torboxSection.style.display = 'none';
    completedSection.style.display = 'none';
    const activeCountSpan = activeSection.querySelector('#queue-active-count');
    if (activeCountSpan) activeCountSpan.textContent = activeEntries.length.toString();

    if (activeEntries.length === 0) {
      if (subtabEmptyState) subtabEmptyState.style.display = 'flex';
      if (queueEmptyTitle) queueEmptyTitle.textContent = 'Nenhum download em andamento';
      if (queueEmptyDesc) queueEmptyDesc.textContent = 'Adicione links de arquivos ou álbuns para iniciar o download.';
    } else {
      if (subtabEmptyState) subtabEmptyState.style.display = 'none';
    }
  } else if (currentQueueSubtab === 'torbox') {
    activeSection.style.display = 'none';
    torboxSection.style.display = torboxEntries.length > 0 ? 'block' : 'none';
    completedSection.style.display = 'none';
    const torboxCountSpan = torboxSection.querySelector('#queue-torbox-count');
    if (torboxCountSpan) torboxCountSpan.textContent = torboxEntries.length.toString();

    if (torboxEntries.length === 0) {
      if (subtabEmptyState) subtabEmptyState.style.display = 'flex';
      if (queueEmptyTitle) queueEmptyTitle.textContent = 'Nenhum download aguardando no Torbox';
      if (queueEmptyDesc) queueEmptyDesc.textContent = 'Os arquivos em processamento nos servidores do Torbox aparecerão nesta aba.';
    } else {
      if (subtabEmptyState) subtabEmptyState.style.display = 'none';
    }
  } else {
    activeSection.style.display = 'none';
    torboxSection.style.display = 'none';
    completedSection.style.display = completedEntries.length > 0 ? 'block' : 'none';
    const completedCountSpan = completedSection.querySelector('#queue-completed-count');
    if (completedCountSpan) completedCountSpan.textContent = completedEntries.length.toString();

    if (completedEntries.length > 0) {
      if (subtabEmptyState) subtabEmptyState.style.display = 'none';
    } else {
      if (subtabEmptyState) subtabEmptyState.style.display = 'flex';
      if (queueEmptyTitle) queueEmptyTitle.textContent = 'Nenhum download concluído ainda';
      if (queueEmptyDesc) queueEmptyDesc.textContent = 'Os arquivos finalizados com sucesso aparecerão nesta aba.';
    }
  }

  // Função interna auxiliar para renderizar os cartões em cada container de seção
  const renderEntriesToContainer = (entries, container, sectionName = 'active') => {
    // Remove cartões de pasta que não estão mais presentes em 'entries'
    const validKeys = new Set(entries.map(([key]) => key));
    Array.from(container.querySelectorAll('.queue-folder-card')).forEach(card => {
      const cardKey = card.dataset.groupKey || card.dataset.folderName;
      if (!validKeys.has(cardKey)) {
        card.remove();
      }
    });

    entries.forEach(([groupKey, folderName, folderItems]) => {
      folderItems.sort((a, b) => getItemSortRank(a) - getItemSortRank(b));
      const totalFiles = folderItems.length;
      const completedFiles = folderItems.filter(f => f.status === 'completed').length;
      const folderTotalBytes = folderItems.reduce((sum, f) => sum + (f.size || 0), 0);
      const folderDownloadedBytes = folderItems.reduce((sum, f) => {
        if (f.status === 'completed') return sum + (f.size || 0);
        return sum + (f.downloadedBytes || 0);
      }, 0);

      const folderPercent = folderTotalBytes > 0 
        ? Math.min(100, Math.round((folderDownloadedBytes / folderTotalBytes) * 100))
        : (completedFiles === totalFiles ? 100 : 0);

      const hasActiveOrPausedItem = folderItems.some(f => f.status === 'downloading' || f.status === 'paused' || f.status === 'pending');

      let isCollapsed = false;
      const isSecCollapsed = sectionName && !!sectionCollapseState[sectionName];

      if (isSecCollapsed || collapsedFolders.has(groupKey) || collapsedFolders.has(folderName)) {
        if (expandedFolders.has(groupKey) || expandedFolders.has(folderName)) {
          isCollapsed = false;
        } else {
          isCollapsed = true;
        }
      } else if (expandedFolders.has(groupKey) || expandedFolders.has(folderName)) {
        isCollapsed = false;
      } else {
        isCollapsed = folderPercent === 100 || !hasActiveOrPausedItem;
      }

      let folderCard = container.querySelector(`.queue-folder-card[data-group-key="${CSS.escape(groupKey)}"]`);

      if (!folderCard) {
        folderCard = document.createElement('div');
        folderCard.className = `queue-folder-card ${isCollapsed ? 'collapsed' : ''}`;
        folderCard.dataset.groupKey = groupKey;
        folderCard.dataset.folderName = folderName;

        const folderHeader = document.createElement('div');
        folderHeader.className = 'queue-folder-header';

        const titleRow = document.createElement('div');
        titleRow.className = 'queue-folder-title-row';
        const sampleFile = folderItems.find(f => isItemProcessedByTorbox(f)) || folderItems[0];
        const serviceTag = getServiceTag(sampleFile);
        const folderTag = getFolderTypeTag(folderItems, folderName);
        const titleGroup = document.createElement('div');
        titleGroup.className = 'queue-folder-title-group';
        titleGroup.innerHTML = `
          <input type="checkbox" class="queue-folder-checkbox" style="margin-right: 8px; cursor: pointer;" title="Selecionar todos da pasta">
          <div class="queue-folder-icon">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            </svg>
          </div>
          <span class="queue-folder-tags-slot" style="display: inline-flex; align-items: center;">${renderServiceTagHTML(serviceTag, false, getOriginTag(sampleFile))}</span>
          <span class="queue-folder-ext-tag" style="background: ${folderTag.bg}; color: ${folderTag.color}; border: 1px solid ${folderTag.border}; font-weight: 700; padding: 2px 7px; border-radius: 4px; font-size: 11px; margin-right: 8px; display: inline-block; vertical-align: middle; flex-shrink: 0; white-space: nowrap;">${folderTag.text}</span>
          <span class="queue-folder-name" title="${escapeHtml(folderName)}">${escapeHtml(folderName)}</span>
        `;

        const badgeGroup = document.createElement('div');
        badgeGroup.className = 'queue-folder-badge-group';
        badgeGroup.innerHTML = `
          <span class="queue-folder-badge">${completedFiles}/${totalFiles} concluídos (${formatBytes(folderDownloadedBytes)} / ${formatBytes(folderTotalBytes)})</span>
          <div class="queue-folder-status-chips" style="display: inline-flex; align-items: center; gap: 4px; margin: 0 4px;"></div>
          <span class="queue-folder-percent">${folderPercent}%</span>
          <button class="btn-icon btn-folder-copy-link" data-group-key="${groupKey}" title="Copiar link original do álbum" style="margin-left: 6px; margin-right: 2px; padding: 4px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color: #60a5fa; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          </button>
          <button class="btn-icon btn-folder-open-dir" data-group-key="${groupKey}" title="Mostrar na pasta de downloads" style="margin-right: 6px; padding: 4px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color: #94a3b8; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
          </button>
          <svg class="queue-folder-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        `;

        titleRow.appendChild(titleGroup);
        titleRow.appendChild(badgeGroup);

        const progressTrack = document.createElement('div');
        progressTrack.className = 'queue-folder-progress-track';
        progressTrack.innerHTML = `<div class="queue-folder-progress-fill" style="width: ${folderPercent}%"></div>`;

        folderHeader.appendChild(titleRow);
        folderHeader.appendChild(progressTrack);

        folderHeader.onclick = (e) => {
          if (e.target.tagName === 'INPUT' || e.target.closest('button')) return;
          const willBeCollapsed = !folderCard.classList.contains('collapsed');
          if (willBeCollapsed) {
            expandedFolders.delete(groupKey);
            collapsedFolders.add(groupKey);
            folderCard.classList.add('collapsed');
          } else {
            collapsedFolders.delete(groupKey);
            expandedFolders.add(groupKey);
            folderCard.classList.remove('collapsed');
          }
        };

        const folderItemsContainer = document.createElement('div');
        folderItemsContainer.className = 'queue-folder-items';

        folderCard.appendChild(folderHeader);
        folderCard.appendChild(folderItemsContainer);
      }

      const btnFolderCopyLink = folderCard.querySelector('.btn-folder-copy-link');
      if (btnFolderCopyLink) {
        btnFolderCopyLink.onclick = (e) => {
          e.stopPropagation();
          const sampleFile = folderItems[0];
          const rawUrl = sampleFile ? (sampleFile.bunkrAlbumUrl || sampleFile.albumUrl || sampleFile.bunkrPageUrl || sampleFile.sourceUrl || sampleFile.originUrl || sampleFile.url || sampleFile.directUrl || '') : '';
          if (rawUrl) {
            if (window.api && window.api.openExternalUrl) {
              window.api.openExternalUrl(rawUrl);
            }
            navigator.clipboard.writeText(rawUrl).then(() => {
              const origTitle = btnFolderCopyLink.title;
              btnFolderCopyLink.title = 'Link copiado e aberto no navegador!';
              btnFolderCopyLink.style.color = '#10b981';
              setTimeout(() => {
                btnFolderCopyLink.title = origTitle;
                btnFolderCopyLink.style.color = '#60a5fa';
              }, 2000);
            }).catch(() => {
              if (window.api && window.api.openExternalUrl) {
                window.api.openExternalUrl(rawUrl);
              }
            });
          }
        };
      }

      const btnFolderOpenDir = folderCard.querySelector('.btn-folder-open-dir');
      if (btnFolderOpenDir) {
        btnFolderOpenDir.onclick = (e) => {
          e.stopPropagation();
          const sampleFile = folderItems[0];
          const pathTarget = sampleFile ? (sampleFile.relativePath || sampleFile.folderName || sampleFile.name) : folderName;
          window.api.openDownloadsFolder(pathTarget);
        };
      }

      // Atualiza listener e estado da caixa de seleção do cabeçalho da pasta
      const folderChk = folderCard.querySelector('.queue-folder-checkbox');
      if (folderChk) {
        const allSelected = folderItems.length > 0 && folderItems.every(f => selectedQueueItemIds.has(f.id));
        folderChk.checked = allSelected;
        folderChk.onclick = (e) => {
          e.stopPropagation();
          const isChecked = folderChk.checked;
          folderItems.forEach(f => {
            if (isChecked) selectedQueueItemIds.add(f.id);
            else selectedQueueItemIds.delete(f.id);
          });
          const itemCbs = folderCard.querySelectorAll('.queue-item-checkbox');
          itemCbs.forEach(cb => cb.checked = isChecked);
        };
      }



      // Reposiciona no container correto da seção
      container.appendChild(folderCard);

      // Sincroniza dinamicamente as tags do cabeçalho da pasta (ex: inclui Torbox somente quando processado pelo Torbox, e remove se baixado direto)
      const folderTagsSlot = folderCard.querySelector('.queue-folder-tags-slot');
      if (folderTagsSlot) {
        const liveSample = folderItems.find(f => isItemProcessedByTorbox(f)) || folderItems[0];
        const liveSvcTag = getServiceTag(liveSample);
        const nextFolderTagsHtml = renderServiceTagHTML(liveSvcTag, false, getOriginTag(liveSample));
        if (folderTagsSlot.innerHTML !== nextFolderTagsHtml) {
          folderTagsSlot.innerHTML = nextFolderTagsHtml;
        }
      }
      const folderExtTagEl = folderCard.querySelector('.queue-folder-ext-tag');
      if (folderExtTagEl) {
        const liveFolderTag = getFolderTypeTag(folderItems, folderName);
        if (folderExtTagEl.textContent !== liveFolderTag.text) {
          folderExtTagEl.textContent = liveFolderTag.text;
          folderExtTagEl.style.background = liveFolderTag.bg;
          folderExtTagEl.style.color = liveFolderTag.color;
          folderExtTagEl.style.border = `1px solid ${liveFolderTag.border}`;
        }
      }
      const folderNameEl = folderCard.querySelector('.queue-folder-name');
      if (folderNameEl && folderNameEl.textContent !== folderName) {
        folderNameEl.textContent = folderName;
        folderNameEl.title = folderName;
      }

      // Atualiza textos e progresso do cabeçalho sem recriar o DOM (sem piscar)
      const badgeSpan = folderCard.querySelector('.queue-folder-badge');
      const percentSpan = folderCard.querySelector('.queue-folder-percent');
      const progressFill = folderCard.querySelector('.queue-folder-progress-fill');

      // Garante que itens do Torbox REALMENTE em fase de aguardo na nuvem exibam cloudMessage/cloudProgress
      folderItems.forEach(f => {
        const isTb = f && (String(f.id || '').startsWith('torbox_') || f.torboxType || f.torboxId || f.routingMode === 'torbox_nexus');
        if (isTb && f.isCloudProcessing && !f.isFinished && f.status === 'downloading' && (f.downloadedBytes === 0 || f.downloadedBytes === undefined)) {
          if (f.cloudProgress === undefined) f.cloudProgress = f.progress || 0;
          if (!f.cloudMessage) f.cloudMessage = `Torbox baixando no servidor (${f.cloudProgress}%)...`;
        }
      });

      const cloudDownloadingItem = folderItems.find(f => {
        if (!f || (f.status !== 'downloading' && f.status !== 'pending')) return false;
        const isTb = String(f.id || '').startsWith('torbox_') || f.torboxType || f.torboxId || f.service === 'torbox' || f.routingMode === 'torbox_nexus';
        return isTb && (f.downloadedBytes || 0) === 0 && (f.isCloudProcessing || f.cloudMessage || isTorboxPendingItem(f));
      });
      if (cloudDownloadingItem) {
        const cProg = cloudDownloadingItem.cloudProgress !== undefined ? cloudDownloadingItem.cloudProgress : (cloudDownloadingItem.progress || 0);
        const cLabel = cloudDownloadingItem.cloudMessage || `Torbox (${cProg}%) • Aguardando término no servidor`;
        if (badgeSpan) {
          badgeSpan.innerHTML = `<img src="assets/torbox_box_logo.png" width="14" height="14" style="vertical-align: middle; margin-right: 4px;"> ${escapeHtml(cLabel)}`;
          badgeSpan.style.background = 'rgba(245, 158, 11, 0.18)';
          badgeSpan.style.color = '#fbbf24';
          badgeSpan.style.border = '1px solid rgba(245, 158, 11, 0.5)';
          badgeSpan.style.padding = '3px 10px';
          badgeSpan.style.borderRadius = '20px';
          badgeSpan.style.fontWeight = '700';
        }
      } else {
        if (badgeSpan) {
          badgeSpan.textContent = `${completedFiles}/${totalFiles} concluídos (${formatBytes(folderDownloadedBytes)} / ${formatBytes(folderTotalBytes)})`;
          badgeSpan.style.background = '';
          badgeSpan.style.color = '';
          badgeSpan.style.border = '';
          badgeSpan.style.padding = '';
          badgeSpan.style.borderRadius = '';
          badgeSpan.style.fontWeight = '';
        }
      }
      if (percentSpan) percentSpan.textContent = `${folderPercent}%`;
      if (progressFill) progressFill.style.width = `${folderPercent}%`;

      // Atualiza os chips de status no cabeçalho da pasta sem recriar o DOM (ex: baixando, pausados, com erro, aguardando)
      let statusChipsContainer = folderCard.querySelector('.queue-folder-status-chips');
      if (!statusChipsContainer) {
        const badgeGroupEl = folderCard.querySelector('.queue-folder-badge-group');
        if (badgeGroupEl) {
          statusChipsContainer = document.createElement('div');
          statusChipsContainer.className = 'queue-folder-status-chips';
          statusChipsContainer.style.display = 'inline-flex';
          statusChipsContainer.style.alignItems = 'center';
          statusChipsContainer.style.gap = '4px';
          statusChipsContainer.style.margin = '0 4px';
          if (percentSpan) {
            badgeGroupEl.insertBefore(statusChipsContainer, percentSpan);
          } else {
            badgeGroupEl.appendChild(statusChipsContainer);
          }
        }
      }

      if (statusChipsContainer) {
        const downloadingCount = folderItems.filter(f => f.status === 'downloading').length;
        const pausedCount = folderItems.filter(f => f.status === 'paused').length;
        const errorCount = folderItems.filter(f => f.status === 'error' || f.status === 'failed').length;
        const pendingCount = folderItems.filter(f => !f.status || f.status === 'pending' || f.status === 'queued' || f.status === 'waiting').length;

        let chipsHTML = '';
        if (downloadingCount > 0) {
          chipsHTML += `<span class="folder-status-chip chip-downloading" title="${downloadingCount} arquivo(s) baixando" style="background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.35); font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 12px; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> ${downloadingCount} baixando</span>`;
        }
        if (pausedCount > 0) {
          chipsHTML += `<span class="folder-status-chip chip-paused" title="${pausedCount} arquivo(s) pausados" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35); font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 12px; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;"><svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> ${pausedCount} pausado${pausedCount > 1 ? 's' : ''}</span>`;
        }
        if (errorCount > 0) {
          chipsHTML += `<span class="folder-status-chip chip-error" title="${errorCount} arquivo(s) com erro" style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 12px; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> ${errorCount} com erro</span>`;
        }
        if (pendingCount > 0 && (downloadingCount > 0 || pausedCount > 0 || errorCount > 0)) {
          chipsHTML += `<span class="folder-status-chip chip-pending" title="${pendingCount} arquivo(s) aguardando" style="background: rgba(148, 163, 184, 0.15); color: #94a3b8; border: 1px solid rgba(148, 163, 184, 0.3); font-size: 0.72rem; font-weight: 600; padding: 2px 7px; border-radius: 12px; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> ${pendingCount} aguardando</span>`;
        }
        statusChipsContainer.innerHTML = chipsHTML;
      }

      // Reconcilia e atualiza a lista de itens/arquivos dentro do card da pasta
      const itemsContainer = folderCard.querySelector('.queue-folder-items');
      const existingItemRows = Array.from(itemsContainer.querySelectorAll('.queue-item-row'));
      const activeItemIds = new Set(folderItems.map(f => f.id));

      existingItemRows.forEach(row => {
        if (!activeItemIds.has(row.dataset.itemId)) {
          row.remove();
        }
      });

      folderItems.forEach(item => {
        let itemRow = itemsContainer.querySelector(`.queue-item-row[data-item-id="${CSS.escape(item.id)}"]`);
        const sTag = getServiceTag(item);
        const itemTag = getFileTypeTag(item);
        const pureFileName = (item.name || '').includes('/') ? item.name.split('/').pop() : item.name;

        if (!itemRow) {
          itemRow = document.createElement('div');
          itemRow.className = 'queue-item-row';
          itemRow.dataset.itemId = item.id;
        }

        let statusText = '';
        let statusClass = '';
        let showProgress = false;

        if (item.status === 'downloading') {
          const isTbItem = item && (String(item.id).startsWith('torbox_') || item.torboxType || item.torboxId || item.service === 'torbox' || item.routingMode === 'torbox_nexus');
          const isWaitingCloud = isTbItem && !item.isFinished && (item.isCloudProcessing || item.cloudMessage);
          if (isWaitingCloud) {
            const cProg = item.cloudProgress !== undefined ? item.cloudProgress : (item.progress || 0);
            statusText = item.cloudMessage || `Torbox baixando no servidor (${cProg}%)... Aguardando término para iniciar local`;
            statusClass = 'status-downloading';
            showProgress = true;
          } else {
            statusText = `Baixando (${item.progress || 0}%) • ${formatBytes(item.speed)}/s • ETA ${formatETA(item.eta)}`;
            statusClass = 'status-downloading';
            showProgress = true;
          }
        } else if (item.status === 'pending' || !item.status) {
          const isTbItem = item && (String(item.id).startsWith('torbox_') || item.torboxType || item.torboxId || item.service === 'torbox' || item.routingMode === 'torbox_nexus');
          if (isTbItem && !item.isFinished && (item.isCloudProcessing || item.cloudMessage || item.isFinished === false)) {
            const cProg = item.cloudProgress !== undefined ? item.cloudProgress : (item.progress || 0);
            statusText = item.cloudMessage || `Torbox baixando no servidor (${cProg}%)... Aguardando término para iniciar local`;
            statusClass = 'status-downloading';
            showProgress = true;
          } else {
            statusText = 'Aguardando início...';
            statusClass = 'status-pending';
          }
        } else if (item.status === 'paused') {
          statusText = `Pausado (${item.progress || 0}%)`;
          statusClass = 'status-paused';
          showProgress = true;
        } else if (item.status === 'completed') {
          statusText = 'Concluído (100%)';
          statusClass = 'status-completed';
        } else if (item.status === 'error' || item.status === 'failed') {
          statusText = `Erro: ${item.error || 'Falha no download'}`;
          statusClass = 'status-error';
        }

        const isChecked = selectedQueueItemIds.has(item.id);

        itemRow.innerHTML = `
          <div class="queue-item-main">
            <input type="checkbox" class="queue-item-checkbox" data-id="${item.id}" ${isChecked ? 'checked' : ''} style="margin-right: 10px; cursor: pointer;">
            <div class="queue-item-info">
              <div class="queue-item-title-line">
                ${renderServiceTagHTML(sTag, true, getOriginTag(item))}
                <span style="background: ${itemTag.bg}; color: ${itemTag.color}; border: 1px solid ${itemTag.border}; font-weight: 700; padding: 1px 6px; border-radius: 4px; font-size: 10px; margin-right: 6px; display: inline-block; vertical-align: middle; flex-shrink: 0; white-space: nowrap;">${itemTag.text}</span>
                <span class="queue-item-name" title="${escapeHtml(pureFileName)}">${escapeHtml(pureFileName)}</span>
              </div>
              <div class="queue-item-sub">
                <span class="queue-item-status ${statusClass}">${statusText}</span>
                <span class="queue-item-size">${formatBytes(item.downloadedBytes || 0)} / ${item.size > 0 ? formatBytes(item.size) : (item.sizeFormatted && item.sizeFormatted !== '0 Bytes' && item.sizeFormatted !== '0 B' ? item.sizeFormatted : 'Tamanho ao Iniciar')}</span>
              </div>
              ${showProgress ? `
                <div class="queue-item-progress-track">
                  <div class="queue-item-progress-fill" style="width: ${item.progress || 0}%;"></div>
                </div>
              ` : ''}
            </div>
            <div class="queue-item-actions">
              <button class="btn-icon btn-item-copy-link" data-id="${item.id}" title="Copiar link original do download">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              </button>
              ${item.status === 'downloading' ? `
                <button class="btn-icon btn-item-pause" data-id="${item.id}" title="Pausar download">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
                </button>
              ` : ''}
              ${(item.status === 'paused' || item.status === 'failed' || item.status === 'error') ? `
                <button class="btn-icon btn-item-resume" data-id="${item.id}" title="${item.status === 'paused' ? 'Retomar download' : 'Tentar novamente'}">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                </button>
              ` : ''}
              ${item.status === 'completed' ? `
                <button class="btn-icon btn-item-folder" data-id="${item.id}" title="Mostrar na pasta de downloads">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
                </button>
              ` : ''}
              <button class="btn-icon btn-item-delete" data-id="${item.id}" title="Remover da fila">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>
          </div>
        `;

        const chk = itemRow.querySelector('.queue-item-checkbox');
        if (chk) {
          chk.onclick = (e) => {
            e.stopPropagation();
            if (chk.checked) selectedQueueItemIds.add(item.id);
            else selectedQueueItemIds.delete(item.id);
          };
        }

        const btnCopyLinkItem = itemRow.querySelector('.btn-item-copy-link');
        if (btnCopyLinkItem) {
          btnCopyLinkItem.onclick = (e) => {
            e.stopPropagation();
            const rawUrl = item.bunkrPageUrl || item.originalUrl || item.sourceUrl || item.originUrl || item.albumUrl || item.url || item.downloadUrl || item.directUrl || '';
            if (rawUrl) {
              if (window.api && window.api.openExternalUrl) {
                window.api.openExternalUrl(rawUrl);
              }
              navigator.clipboard.writeText(rawUrl).then(() => {
                const origTitle = btnCopyLinkItem.title;
                btnCopyLinkItem.title = 'Link copiado e aberto no navegador!';
                btnCopyLinkItem.style.color = '#10b981';
                setTimeout(() => {
                  btnCopyLinkItem.title = origTitle;
                  btnCopyLinkItem.style.color = '';
                }, 2000);
              }).catch(() => {
                if (window.api && window.api.openExternalUrl) {
                  window.api.openExternalUrl(rawUrl);
                }
              });
            }
          };
        }

        const btnPause = itemRow.querySelector('.btn-item-pause');
        if (btnPause) btnPause.onclick = (e) => { e.stopPropagation(); window.api.pauseDownload(item.id); };

        const btnResume = itemRow.querySelector('.btn-item-resume');
        if (btnResume) btnResume.onclick = (e) => { e.stopPropagation(); window.api.resumeDownload(item.id); };

        const btnFolder = itemRow.querySelector('.btn-item-folder');
        if (btnFolder) btnFolder.onclick = (e) => {
          e.stopPropagation();
          const pathTarget = item.relativePath || item.name;
          window.api.openDownloadsFolder(pathTarget);
        };

        const btnDelete = itemRow.querySelector('.btn-item-delete');
        if (btnDelete) btnDelete.onclick = async (e) => {
          e.stopPropagation();
          if (window.api && window.api.cancelDownload) {
            window.api.cancelDownload(item.id);
          } else if (window.api && window.api.removeQueueItem) {
            window.api.removeQueueItem(item.id);
          }
        };

        itemsContainer.appendChild(itemRow);
      });
    });
  };

  renderEntriesToContainer(activeEntries, activeBody, 'active');
  renderEntriesToContainer(torboxEntries, torboxBody, 'torbox');
  renderEntriesToContainer(completedEntries, completedBody, 'completed');
}

function createQueueItemElement(item, hasActiveDownloading = false) {
  const div = document.createElement('div');
  div.className = 'queue-item';
  div.dataset.itemId = item.id;

  const divInfo = document.createElement('div');
  divInfo.className = 'queue-item-info';

  const pureFileName = (item.name || '').includes('/') ? item.name.split('/').pop() : item.name;

  const divName = document.createElement('div');
  divName.className = 'queue-item-name';
  divName.title = pureFileName;

  const chkItem = document.createElement('input');
  chkItem.type = 'checkbox';
  chkItem.className = 'queue-item-checkbox';
  chkItem.checked = selectedQueueItemIds.has(item.id);
  chkItem.style.marginRight = '8px';
  chkItem.style.cursor = 'pointer';
  chkItem.onclick = (e) => {
    e.stopPropagation();
    if (chkItem.checked) {
      selectedQueueItemIds.add(item.id);
    } else {
      selectedQueueItemIds.delete(item.id);
    }
  };

  const tagInfo = getFileTypeTag(item);
  const tagSpan = document.createElement('span');
  tagSpan.className = 'queue-file-tag';
  tagSpan.textContent = tagInfo.text;
  tagSpan.style.cssText = `background: ${tagInfo.bg}; color: ${tagInfo.color}; border: 1px solid ${tagInfo.border}; font-weight: 700; padding: 2px 7px; border-radius: 4px; font-size: 11px; margin-right: 8px; display: inline-block; vertical-align: middle;`;

  const spanNameText = document.createElement('span');
  spanNameText.textContent = pureFileName;

  divName.appendChild(chkItem);
  divName.appendChild(tagSpan);
  divName.appendChild(spanNameText);

  const divMeta = document.createElement('div');
  divMeta.className = 'queue-item-meta';

  const spanSize = document.createElement('span');
  spanSize.className = 'queue-item-size-text';
  spanSize.textContent = formatBytes(item.size);

  const spanStatus = document.createElement('span');
  let statusClass = `queue-item-status-badge ${item.status}`;
  if (item.status === 'pending' && hasActiveDownloading) {
    statusClass += ' waiting';
  }
  spanStatus.className = statusClass;
  spanStatus.textContent = getStatusLabel(item.status, hasActiveDownloading);

  // Barra de progresso individual + Porcentagem no estilo Nexus
  const divProgressGroup = document.createElement('div');
  divProgressGroup.className = 'queue-item-progress-group';

  const spanPercent = document.createElement('span');
  spanPercent.className = 'queue-item-percent-text';
  const progressVal = item.progress || (item.status === 'completed' ? 100 : 0);
  spanPercent.textContent = `${progressVal}%`;

  const barContainer = document.createElement('div');
  barContainer.className = 'queue-item-progress-bar-container';

  const barFill = document.createElement('div');
  barFill.className = `queue-item-progress-bar-fill ${item.status}`;
  barFill.style.width = `${progressVal}%`;

  barContainer.appendChild(barFill);
  divProgressGroup.appendChild(spanPercent);
  divProgressGroup.appendChild(barContainer);

  divMeta.appendChild(spanSize);
  divMeta.appendChild(spanStatus);
  divMeta.appendChild(divProgressGroup);

  const spanError = document.createElement('span');
  spanError.className = 'queue-item-error-text';
  spanError.style.color = 'var(--danger)';
  if (item.error) {
    spanError.textContent = ` | Erro: ${item.error}`;
  }
  divMeta.appendChild(spanError);

  divInfo.appendChild(divName);
  divInfo.appendChild(divMeta);

  const divActions = document.createElement('div');
  divActions.className = 'queue-item-actions';

  div.appendChild(divInfo);
  div.appendChild(divActions);

  updateQueueItemActions(divActions, item);
  return div;
}

function updateQueueItemElement(itemEl, item, hasActiveDownloading = false) {
  const spanStatus = itemEl.querySelector('.queue-item-status-badge');
  if (spanStatus) {
    let statusClass = `queue-item-status-badge ${item.status}`;
    if (item.status === 'pending' && hasActiveDownloading) {
      statusClass += ' waiting';
    }
    if (spanStatus.className !== statusClass) {
      spanStatus.className = statusClass;
    }
    let label = getStatusLabel(item.status, hasActiveDownloading);
    const isTb = item && (String(item.id).startsWith('torbox_') || item.torboxType || item.torboxId || item.service === 'torbox');
    if (isTb && (item.cloudMessage || item.cloudProgress !== undefined)) {
      const cProg = item.cloudProgress !== undefined ? item.cloudProgress : (item.progress || 0);
      label = `Torbox (${cProg}%)`;
    }
    if (spanStatus.textContent !== label) {
      spanStatus.textContent = label;
    }
  }

  const spanSize = itemEl.querySelector('.queue-item-size-text');
  if (spanSize) {
    const formatted = formatBytes(item.size);
    if (spanSize.textContent !== formatted) {
      spanSize.textContent = formatted;
    }
  }
  const spanPercent = itemEl.querySelector('.queue-item-percent-text');
  const barFill = itemEl.querySelector('.queue-item-progress-bar-fill');
  const progressVal = item.progress || (item.status === 'completed' ? 100 : 0);

  if (spanPercent && spanPercent.textContent !== `${progressVal}%`) {
    spanPercent.textContent = `${progressVal}%`;
  }
  if (barFill) {
    if (barFill.className !== `queue-item-progress-bar-fill ${item.status}`) {
      barFill.className = `queue-item-progress-bar-fill ${item.status}`;
    }
    barFill.style.width = `${progressVal}%`;
  }

  const spanError = itemEl.querySelector('.queue-item-error-text');
  if (spanError) {
    const errText = item.error ? ` | Erro: ${item.error}` : '';
    if (spanError.textContent !== errText) {
      spanError.textContent = errText;
    }
  }

  const divActions = itemEl.querySelector('.queue-item-actions');
  if (divActions) {
    updateQueueItemActions(divActions, item);
  }
}

function createQueueItemElement(item, hasActiveDownloading = false) {
  const div = document.createElement('div');
  div.className = 'queue-item';
  div.dataset.itemId = item.id;

  const divInfo = document.createElement('div');
  divInfo.className = 'queue-item-info';

  const pureFileName = (item.name || '').includes('/') ? item.name.split('/').pop() : item.name;

  const divName = document.createElement('div');
  divName.className = 'queue-item-name';
  divName.title = pureFileName;

  const chkItem = document.createElement('input');
  chkItem.type = 'checkbox';
  chkItem.className = 'queue-item-checkbox';
  chkItem.checked = selectedQueueItemIds.has(item.id);
  chkItem.style.marginRight = '8px';
  chkItem.style.cursor = 'pointer';
  chkItem.onclick = (e) => {
    e.stopPropagation();
    if (chkItem.checked) {
      selectedQueueItemIds.add(item.id);
    } else {
      selectedQueueItemIds.delete(item.id);
    }
  };

  const tagInfo = getFileTypeTag(item);
  const tagSpan = document.createElement('span');
  tagSpan.className = 'queue-file-tag';
  tagSpan.textContent = tagInfo.text;
  tagSpan.style.cssText = `background: ${tagInfo.bg}; color: ${tagInfo.color}; border: 1px solid ${tagInfo.border}; font-weight: 700; padding: 2px 7px; border-radius: 4px; font-size: 11px; margin-right: 8px; display: inline-block; vertical-align: middle;`;

  const spanNameText = document.createElement('span');
  spanNameText.textContent = pureFileName;

  divName.appendChild(chkItem);
  divName.appendChild(tagSpan);
  divName.appendChild(spanNameText);

  const divMeta = document.createElement('div');
  divMeta.className = 'queue-item-meta';

  const spanSize = document.createElement('span');
  spanSize.className = 'queue-item-size-text';
  spanSize.textContent = formatBytes(item.size);

  const spanStatus = document.createElement('span');
  let statusClass = `queue-item-status-badge ${item.status}`;
  if (item.status === 'pending' && hasActiveDownloading) {
    statusClass += ' waiting';
  }
  spanStatus.className = statusClass;
  spanStatus.textContent = getStatusLabel(item.status, hasActiveDownloading);

  // Barra de progresso individual + Porcentagem no estilo Nexus
  const divProgressGroup = document.createElement('div');
  divProgressGroup.className = 'queue-item-progress-group';

  const spanPercent = document.createElement('span');
  spanPercent.className = 'queue-item-percent-text';
  const progressVal = item.progress || (item.status === 'completed' ? 100 : 0);
  spanPercent.textContent = `${progressVal}%`;

  const barContainer = document.createElement('div');
  barContainer.className = 'queue-item-progress-bar-container';

  const barFill = document.createElement('div');
  barFill.className = `queue-item-progress-bar-fill ${item.status}`;
  barFill.style.width = `${progressVal}%`;

  barContainer.appendChild(barFill);
  divProgressGroup.appendChild(spanPercent);
  divProgressGroup.appendChild(barContainer);

  divMeta.appendChild(spanSize);
  divMeta.appendChild(spanStatus);
  divMeta.appendChild(divProgressGroup);

  const spanError = document.createElement('span');
  spanError.className = 'queue-item-error-text';
  spanError.style.color = 'var(--danger)';
  if (item.error) {
    spanError.textContent = ` | Erro: ${item.error}`;
  }
  divMeta.appendChild(spanError);

  divInfo.appendChild(divName);
  divInfo.appendChild(divMeta);

  const divActions = document.createElement('div');
  divActions.className = 'queue-item-actions';

  div.appendChild(divInfo);
  div.appendChild(divActions);

  updateQueueItemActions(divActions, item);
  return div;
}

function updateQueueItemElement(itemEl, item, hasActiveDownloading = false) {
  const spanStatus = itemEl.querySelector('.queue-item-status-badge');
  if (spanStatus) {
    let statusClass = `queue-item-status-badge ${item.status}`;
    if (item.status === 'pending' && hasActiveDownloading) {
      statusClass += ' waiting';
    }
    if (spanStatus.className !== statusClass) {
      spanStatus.className = statusClass;
    }
    let label = getStatusLabel(item.status, hasActiveDownloading);
    if (item.cloudMessage || item.cloudProgress !== undefined) {
      const cProg = item.cloudProgress !== undefined ? item.cloudProgress : (item.progress || 0);
      label = `Torbox (${cProg}%)`;
    }
    if (spanStatus.textContent !== label) {
      spanStatus.textContent = label;
    }
  }

  const spanSize = itemEl.querySelector('.queue-item-size-text');
  if (spanSize) {
    const formatted = formatBytes(item.size);
    if (spanSize.textContent !== formatted) {
      spanSize.textContent = formatted;
    }
  }

  const spanPercent = itemEl.querySelector('.queue-item-percent-text');
  const barFill = itemEl.querySelector('.queue-item-progress-bar-fill');
  const progressVal = item.progress || (item.status === 'completed' ? 100 : 0);

  if (spanPercent && spanPercent.textContent !== `${progressVal}%`) {
    spanPercent.textContent = `${progressVal}%`;
  }
  if (barFill) {
    if (barFill.className !== `queue-item-progress-bar-fill ${item.status}`) {
      barFill.className = `queue-item-progress-bar-fill ${item.status}`;
    }
    barFill.style.width = `${progressVal}%`;
  }

  const spanError = itemEl.querySelector('.queue-item-error-text');
  if (spanError) {
    const errText = item.error ? ` | Erro: ${item.error}` : '';
    if (spanError.textContent !== errText) {
      spanError.textContent = errText;
    }
  }

  const divActions = itemEl.querySelector('.queue-item-actions');
  if (divActions) {
    updateQueueItemActions(divActions, item);
  }
}

function updateQueueItemActions(divActions, item) {
  if (divActions.dataset.lastStatus === item.status) return;
  divActions.dataset.lastStatus = item.status;
  divActions.innerHTML = '';

  if (item.status === 'paused' || item.status === 'failed') {
    const btnPlay = document.createElement('button');
    btnPlay.className = 'btn-action';
    btnPlay.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
      </svg>
    `;
    btnPlay.title = item.status === 'failed' ? 'Tentar Novamente' : 'Retomar';
    btnPlay.onclick = (e) => {
      e.stopPropagation();
      window.api.resumeDownload(item.id);
    };
    divActions.appendChild(btnPlay);
  } else if (item.status === 'downloading') {
    const btnPause = document.createElement('button');
    btnPause.className = 'btn-action';
    btnPause.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="6" y="4" width="4" height="16"></rect>
        <rect x="14" y="4" width="4" height="16"></rect>
      </svg>
    `;
    btnPause.title = 'Pausar';
    btnPause.onclick = (e) => {
      e.stopPropagation();
      window.api.pauseDownload(item.id);
    };
    divActions.appendChild(btnPause);
  }

  // Botão Copiar Link Original e Botão Abrir no Navegador
  const originalUrlToCopy = item.originalUrl || item.sourceUrl || item.bunkrPageUrl || item.url || '';
  if (originalUrlToCopy) {
    const btnOpenBrowser = document.createElement('button');
    btnOpenBrowser.className = 'btn-action';
    btnOpenBrowser.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
        <polyline points="15 3 21 3 21 9"></polyline>
        <line x1="10" y1="14" x2="21" y2="3"></line>
      </svg>
    `;
    btnOpenBrowser.title = 'Abrir Página do Arquivo no Navegador';
    btnOpenBrowser.onclick = (e) => {
      e.stopPropagation();
      window.api.openExternalUrl(originalUrlToCopy);
    };
    divActions.appendChild(btnOpenBrowser);

    const btnCopyLink = document.createElement('button');
    btnCopyLink.className = 'btn-action';
    btnCopyLink.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
    `;
    btnCopyLink.title = 'Copiar Link Original';
    btnCopyLink.onclick = (e) => {
      e.stopPropagation();
      if (window.api && window.api.openExternalUrl) {
        window.api.openExternalUrl(originalUrlToCopy);
      }
      navigator.clipboard.writeText(originalUrlToCopy).then(() => {
        showCustomAlert(`Link original copiado e aberto no navegador:\n${originalUrlToCopy}`, 'Link Copiado');
      }).catch(err => {
        console.error('Erro ao copiar link:', err);
      });
    };
    divActions.appendChild(btnCopyLink);
  }

  const btnCancel = document.createElement('button');
  btnCancel.className = 'btn-action btn-action-danger';
  btnCancel.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"></line>
      <line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>
  `;
  btnCancel.title = 'Remover';
  btnCancel.onclick = async (e) => {
    e.stopPropagation();
    if (await showCustomConfirm(`Remover "${item.name}" da fila?`, 'Remover Item')) {
      window.api.cancelDownload(item.id);
    }
  };
  divActions.appendChild(btnCancel);
}

function getStatusLabel(status) {
  switch (status) {
    case 'pending': return 'Pendente';
    case 'downloading': return 'Baixando';
    case 'completed': return 'Concluído';
    case 'failed': return 'Falhou';
    case 'paused': return 'Pausado';
    default: return status;
  }
}

// Gerenciamento de Sub-Abas da Fila ("Em Andamento" vs "Concluídos")
let currentQueueSubtab = 'active';
let currentCompletedSortMode = 'recent_desc'; // Padrão: mais recente no topo
let lastQueueData = [];

const subtabActiveBtn = document.getElementById('subtab-active');
const subtabTorboxBtn = document.getElementById('subtab-torbox');
const subtabCompletedBtn = document.getElementById('subtab-completed');
const completedSortSelect = document.getElementById('completed-sort-select');

if (completedSortSelect) {
  completedSortSelect.value = currentCompletedSortMode;
  completedSortSelect.addEventListener('change', () => {
    currentCompletedSortMode = completedSortSelect.value || 'recent_desc';
    if (lastQueueData) {
      renderQueue(lastQueueData);
    }
  });
}

function switchQueueSubtab(targetSubtab) {
  currentQueueSubtab = targetSubtab;

  const buttons = [
    { id: 'active', btn: subtabActiveBtn },
    { id: 'torbox', btn: subtabTorboxBtn },
    { id: 'completed', btn: subtabCompletedBtn }
  ];

  buttons.forEach(({ id, btn }) => {
    if (!btn) return;
    if (targetSubtab === id) {
      btn.classList.add('active');
      btn.style.background = 'rgba(59, 130, 246, 0.2)';
      btn.style.borderColor = 'var(--primary-color, #3b82f6)';
      btn.style.color = '#fff';
    } else {
      btn.classList.remove('active');
      btn.style.background = 'transparent';
      btn.style.borderColor = 'rgba(255,255,255,0.1)';
      btn.style.color = 'var(--text-muted, #94a3b8)';
    }
  });

  if (lastQueueData) {
    renderQueue(lastQueueData);
  }
}

if (subtabActiveBtn) subtabActiveBtn.addEventListener('click', () => switchQueueSubtab('active'));
if (subtabTorboxBtn) subtabTorboxBtn.addEventListener('click', () => switchQueueSubtab('torbox'));
if (subtabCompletedBtn) subtabCompletedBtn.addEventListener('click', () => switchQueueSubtab('completed'));

const btnCollapseAllFolders = document.getElementById('btn-collapse-all-folders');
if (btnCollapseAllFolders) {
  btnCollapseAllFolders.addEventListener('click', () => {
    toggleCollapseAllFolders();
  });
}

// Botoes globais da fila (Ações restritas à aba atualmente selecionada)
btnOpenDir.addEventListener('click', () => {
  window.api.openDownloadsFolder();
});

btnClearCompleted.addEventListener('click', () => {
  window.api.clearCompleted();
});

btnClearAll.addEventListener('click', async () => {
  if (selectedQueueItemIds.size > 0) {
    const selectedIds = Array.from(selectedQueueItemIds);
    const count = selectedIds.length;
    if (await showCustomConfirm(`Deseja remover os ${count} item(ns) selecionado(s) da fila de downloads? (Os arquivos incompletos e pastas serão limpos do disco)`, 'Remover Selecionados')) {
      await window.api.cancelDownloads(selectedIds);
      selectedQueueItemIds.clear();
    }
  } else {
    if (currentQueueSubtab === 'active') {
      const activeOrIncompleteItems = (lastQueueData || []).filter(item => item.status !== 'completed');
      if (activeOrIncompleteItems.length === 0) {
        showCustomAlert('Não há downloads em andamento para limpar.', 'Fila Vazia');
        return;
      }
      if (await showCustomConfirm('Deseja limpar todos os downloads em andamento da fila? Todos os arquivos incompletos e pastas serão removidos do disco.', 'Limpar Em Andamento')) {
        const incompleteIds = activeOrIncompleteItems.map(i => i.id);
        await window.api.cancelDownloads(incompleteIds);
        selectedQueueItemIds.clear();
      }
    } else {
      const completedItems = (lastQueueData || []).filter(item => item.status === 'completed');
      if (completedItems.length === 0) {
        showCustomAlert('Não há downloads concluídos para limpar.', 'Fila Vazia');
        return;
      }
      if (await showCustomConfirm('Deseja limpar a lista de downloads concluídos?', 'Limpar Concluídos')) {
        window.api.clearCompleted();
      }
    }
  }
});

if (btnResumeAll) {
  btnResumeAll.addEventListener('click', async () => {
    if (selectedQueueItemIds && selectedQueueItemIds.size > 0) {
      const idsToResume = Array.from(selectedQueueItemIds);
      for (const id of idsToResume) {
        await window.api.resumeDownload(id);
      }
      selectedQueueItemIds.clear();
      updateQueueSelectionSummary();
    } else {
      await window.api.resumeAllDownloads();
    }
  });
}

if (btnPauseAll) {
  btnPauseAll.addEventListener('click', async () => {
    if (selectedQueueItemIds && selectedQueueItemIds.size > 0) {
      const idsToPause = Array.from(selectedQueueItemIds);
      for (const id of idsToPause) {
        await window.api.pauseDownload(id);
      }
      selectedQueueItemIds.clear();
      updateQueueSelectionSummary();
    } else {
      await window.api.pauseAllDownloads();
    }
  });
}

if (btnRestartAll) {
  btnRestartAll.addEventListener('click', async () => {
    if (await showCustomConfirm('Deseja reiniciar a fila de downloads?', 'Reiniciar Fila')) {
      if (selectedQueueItemIds && selectedQueueItemIds.size > 0) {
        const idsToRestart = Array.from(selectedQueueItemIds);
        for (const id of idsToRestart) {
          await window.api.resumeDownload(id);
        }
        selectedQueueItemIds.clear();
        updateQueueSelectionSummary();
      } else {
        await window.api.restartQueue();
      }
    }
  });
}

// ==========================================
// Torbox Cloud Page Engine
// ==========================================
let torboxCloudFiles = [];
let selectedTorboxFileIds = new Set();
localStorage.removeItem('nexus_selected_torbox_ids');

function saveSelectedTorboxFileIds() {
  // Seleções são efêmeras da sessão para evitar adicionar arquivos antigos sem o consentimento do usuário
}

let currentTorboxStatusFilter = localStorage.getItem('nexus_torbox_status_filter') || 'all';
let currentTorboxTypeFilter = localStorage.getItem('nexus_torbox_type_filter') || 'all';
let currentTorboxSort = localStorage.getItem('nexus_torbox_sort') || 'added';
let torboxLivePollInterval = null;

let hiddenTorboxFileIds = new Set();
try {
  const savedHidden = localStorage.getItem('nexus_hidden_torbox_ids');
  if (savedHidden) {
    JSON.parse(savedHidden).forEach(id => hiddenTorboxFileIds.add(id));
  }
} catch (e) {}

function saveHiddenTorboxFileIds() {
  try {
    const array = Array.from(hiddenTorboxFileIds);
    localStorage.setItem('nexus_hidden_torbox_ids', JSON.stringify(array));
  } catch (e) {}
}

let showHiddenTorboxFiles = localStorage.getItem('nexus_torbox_show_hidden') === 'true';

function startTorboxLivePolling() {
  if (torboxLivePollInterval) return;
  console.log('[Torbox Live Polling] Iniciando monitoramento em tempo real (8s)...');
  torboxLivePollInterval = setInterval(() => {
    const torboxTab = document.getElementById('torbox-tab');
    if (torboxTab && torboxTab.classList.contains('active') && !isFetchingTorboxDownloads) {
      loadTorboxDownloads(true);
    }
  }, 8000);
}

function stopTorboxLivePolling() {
  if (torboxLivePollInterval) {
    console.log('[Torbox Live Polling] Parando monitoramento em tempo real.');
    clearInterval(torboxLivePollInterval);
    torboxLivePollInterval = null;
  }
}

window._setTorboxCloudFilesForTest = (files) => {
  torboxCloudFiles = files;
  updateTorboxStatsBar();
  applyTorboxFilters();
};

function updateTorboxStatsBar() {
  const btnTotal = document.getElementById('btn-filter-total');
  const btnActive = document.getElementById('btn-filter-active');
  const btnQueued = document.getElementById('btn-filter-queued');
  const btnReady = document.getElementById('btn-filter-ready');
  const btnInactive = document.getElementById('btn-filter-inactive');

  const visibleFiles = torboxCloudFiles.filter(f => showHiddenTorboxFiles || !hiddenTorboxFileIds.has(f.id));

  // Agrupa arquivos pelo ID de job do Torbox (torboxType + torboxId) para contar jobs exatamente como no site
  const jobMap = new Map();
  visibleFiles.forEach(f => {
    const jobId = `${f.torboxType || 'torrent'}_${f.torboxId}`;
    if (!jobMap.has(jobId)) jobMap.set(jobId, []);
    jobMap.get(jobId).push(f);
  });

  const totalJobs = jobMap.size;

  let activeCount = 0;
  let queuedCount = 0;
  let readyCount = 0;
  let inactiveCount = 0;

  jobMap.forEach(jobFiles => {
    if (jobFiles.some(f => f.isActive)) {
      activeCount++;
    } else if (jobFiles.some(f => f.isQueued || f.cloudStatus === 'Em Fila')) {
      queuedCount++;
    } else if (jobFiles.every(f => f.isFinished)) {
      readyCount++;
    } else {
      inactiveCount++;
    }
  });

  if (btnTotal) btnTotal.textContent = `${totalJobs} DOWNLOADS`;
  if (btnActive) btnActive.textContent = `${activeCount} ACTIVE DOWNLOADS`;
  if (btnQueued) btnQueued.textContent = `${queuedCount} QUEUED DOWNLOADS`;
  if (btnReady) btnReady.textContent = `${readyCount} DOWNLOAD READY`;
  if (btnInactive) btnInactive.textContent = `${inactiveCount} INACTIVE DOWNLOADS`;

  [btnTotal, btnActive, btnQueued, btnReady, btnInactive].forEach(b => b && b.classList.remove('active-filter'));
  if (currentTorboxStatusFilter === 'all' && btnTotal) btnTotal.classList.add('active-filter');
  if (currentTorboxStatusFilter === 'active' && btnActive) btnActive.classList.add('active-filter');
  if (currentTorboxStatusFilter === 'queued' && btnQueued) btnQueued.classList.add('active-filter');
  if (currentTorboxStatusFilter === 'ready' && btnReady) btnReady.classList.add('active-filter');
  if (currentTorboxStatusFilter === 'inactive' && btnInactive) btnInactive.classList.add('active-filter');
}

function applyTorboxFilters() {
  const searchInput = document.getElementById('input-search-torbox');
  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';

  const videoExts = ['.mkv', '.mp4', '.avi', '.webm', '.mov', '.flv', '.wmv', '.m4v', '.ts', '.m2ts', '.3gp', '.iso'];

  let filtered = torboxCloudFiles.filter(file => {
    const isHidden = hiddenTorboxFileIds.has(file.id);
    if (isHidden && !showHiddenTorboxFiles) return false;

    if (query) {
      const matchName = (file.name || '').toLowerCase().includes(query);
      const matchFolder = (file.folderName || '').toLowerCase().includes(query);
      if (!matchName && !matchFolder) return false;
    }

    if (currentTorboxStatusFilter === 'ready' && !file.isFinished) return false;
    if (currentTorboxStatusFilter === 'active' && !file.isActive) return false;
    if (currentTorboxStatusFilter === 'queued' && !file.isQueued && file.cloudStatus !== 'Em Fila') return false;
    if (currentTorboxStatusFilter === 'inactive' && !file.isInactive) return false;

    if (currentTorboxTypeFilter === 'torrent' && file.torboxType !== 'torrent') return false;
    if (currentTorboxTypeFilter === 'webdl' && file.torboxType !== 'webdl') return false;
    if (currentTorboxTypeFilter === 'video') {
      const isVid = videoExts.some(ext => (file.name || '').toLowerCase().endsWith(ext));
      if (!isVid) return false;
    }

    return true;
  });

  // Aplicação da Ordenação Padrão: Data da Adição (Mais Recentes Primeiro)
  if (currentTorboxSort === 'name') {
    filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (currentTorboxSort === 'size') {
    filtered.sort((a, b) => (b.size || 0) - (a.size || 0));
  } else if (currentTorboxSort === 'progress') {
    filtered.sort((a, b) => (b.progress || 0) - (a.progress || 0));
  } else if (currentTorboxSort === 'ratio') {
    filtered.sort((a, b) => (b.ratio || 0) - (a.ratio || 0));
  } else if (currentTorboxSort === 'speed_dl') {
    filtered.sort((a, b) => (b.downloadSpeed || 0) - (a.downloadSpeed || 0));
  } else if (currentTorboxSort === 'speed_ul') {
    filtered.sort((a, b) => (b.uploadSpeed || 0) - (a.uploadSpeed || 0));
  } else {
    // Padrão ('added' ou 'default'): Data da adição / IDs mais recentes primeiro
    filtered.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA !== timeB) return timeB - timeA;
      return (b.torboxId || 0) - (a.torboxId || 0);
    });
  }

  updateTorboxStatsBar();
  renderTorboxDownloads(filtered);
  return filtered;
}

let isFetchingTorboxDownloads = false;

async function loadTorboxDownloads(isSilent = false) {
  if (isFetchingTorboxDownloads) return;

  const torboxResultsContainer = document.getElementById('torbox-results-container');
  const torboxEmptyState = document.getElementById('torbox-empty-state');
  const torboxEmptyTitle = document.getElementById('torbox-empty-title');
  const torboxEmptyDesc = document.getElementById('torbox-empty-desc');
  const torboxBadge = document.getElementById('torbox-badge');
  const btnRefresh = document.getElementById('btn-refresh-torbox');

  if (!torboxResultsContainer || !torboxEmptyState) return;

  isFetchingTorboxDownloads = true;

  if (btnRefresh && !isSilent) {
    btnRefresh.classList.add('btn-refreshing');
    btnRefresh.disabled = true;
    const spanText = btnRefresh.querySelector('span');
    if (spanText) spanText.textContent = 'Atualizando...';
  }

  try {
    const res = await window.api.getTorboxUserDownloads();
    if (!res.success) {
      if (!isSilent) {
        torboxResultsContainer.style.display = 'none';
        torboxEmptyState.style.display = 'flex';
        if (torboxEmptyTitle) torboxEmptyTitle.textContent = 'API Key do Torbox Desconectada';
        if (torboxEmptyDesc) torboxEmptyDesc.textContent = res.error || 'Por favor acesse os Ajustes para informar sua API Key do Torbox.';
        if (torboxBadge) torboxBadge.style.display = 'none';
      }
      return;
    }

    torboxCloudFiles = res.files || [];

    const groupsMap = new Map();
    torboxCloudFiles.forEach(file => {
      const key = file.folderName || 'Downloads Torbox';
      if (!groupsMap.has(key)) groupsMap.set(key, []);
      groupsMap.get(key).push(file);
    });

    if (torboxBadge) {
      if (groupsMap.size > 0) {
        torboxBadge.textContent = groupsMap.size;
        torboxBadge.style.display = 'inline-block';
      } else {
        torboxBadge.style.display = 'none';
      }
    }

    updateTorboxStatsBar();

    if (torboxCloudFiles.length === 0) {
      if (!isSilent) {
        torboxResultsContainer.style.display = 'none';
        torboxEmptyState.style.display = 'flex';
        if (torboxEmptyTitle) torboxEmptyTitle.textContent = 'Nenhum download encontrado na sua conta Torbox';
        if (torboxEmptyDesc) torboxEmptyDesc.textContent = 'Adicione torrents ou links diretos à sua conta Torbox para visualizá-los aqui.';
      }
      return;
    }

    torboxEmptyState.style.display = 'none';
    torboxResultsContainer.style.display = 'block';

    const validIds = new Set(torboxCloudFiles.map(f => f.id));
    selectedTorboxFileIds = new Set(Array.from(selectedTorboxFileIds).filter(id => validIds.has(id)));
    saveSelectedTorboxFileIds();

    applyTorboxFilters();
  } catch (err) {
    console.error('Erro ao carregar downloads do Torbox:', err);
    if (!isSilent) {
      torboxResultsContainer.style.display = 'none';
      torboxEmptyState.style.display = 'flex';
    }
  } finally {
    isFetchingTorboxDownloads = false;
    if (btnRefresh) {
      btnRefresh.classList.remove('btn-refreshing');
      btnRefresh.disabled = false;
      const spanText = btnRefresh.querySelector('span');
      if (spanText) spanText.textContent = 'Atualizar Lista';
    }
  }
}

let torboxRenderLimit = 30;
let expandedTorboxGroups = new Set();
let collapsedTorboxGroups = new Set();

function renderTorboxDownloads(filesToRender, limit = torboxRenderLimit) {
  const groupsContainer = document.getElementById('torbox-groups-container');
  if (!groupsContainer) return;

  groupsContainer.innerHTML = '';

  const groupsMap = new Map();
  filesToRender.forEach(file => {
    const key = file.folderName || 'Downloads Torbox';
    if (!groupsMap.has(key)) groupsMap.set(key, []);
    groupsMap.get(key).push(file);
  });

  const entries = Array.from(groupsMap.entries());
  const visibleEntries = entries.slice(0, limit);

  visibleEntries.forEach(([groupName, groupItems]) => {
    const totalSize = groupItems.reduce((a, b) => a + b.size, 0);

    let isCollapsed = true;
    if (expandedTorboxGroups.has(groupName)) {
      isCollapsed = false;
    } else if (collapsedTorboxGroups.has(groupName)) {
      isCollapsed = true;
    }

    const card = document.createElement('div');
    card.className = `folder-group-card ${isCollapsed ? 'collapsed' : ''}`;

    const header = document.createElement('div');
    header.className = 'folder-group-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'folder-group-title-group';

    const groupCb = document.createElement('input');
    groupCb.type = 'checkbox';
    groupCb.className = 'folder-group-checkbox';
    groupCb.checked = groupItems.every(f => selectedTorboxFileIds.has(f.id));

    const folderIcon = document.createElement('div');
    folderIcon.className = 'queue-folder-icon';
    folderIcon.style.marginRight = '2px';
    folderIcon.innerHTML = `
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
      </svg>
    `;

    const serviceTag = getServiceTag(groupItems[0]);
    const folderTag = getFolderTypeTag(groupItems, groupName);
    const tagsGroup = buildTagsGroupElement(serviceTag, folderTag, false, getOriginTag(groupItems[0]));

    const nameSpan = document.createElement('span');
    nameSpan.className = 'folder-group-name';
    nameSpan.textContent = groupName;

    const titleTextWrapper = document.createElement('div');
    titleTextWrapper.className = 'folder-group-title-text-wrapper';
    titleTextWrapper.style.cssText = 'display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; gap: 3px; justify-content: center;';

    const titleMainRow = document.createElement('div');
    titleMainRow.className = 'folder-group-title-main-row';
    titleMainRow.style.cssText = 'display: flex; align-items: center; min-width: 0; flex-wrap: wrap;';

    titleMainRow.appendChild(tagsGroup);
    titleMainRow.appendChild(nameSpan);
    titleTextWrapper.appendChild(titleMainRow);

    const storageInfoText = formatTorboxStorageInfo(groupItems);
    if (storageInfoText) {
      const subInfoDiv = document.createElement('div');
      subInfoDiv.className = 'folder-group-sub-info';
      subInfoDiv.style.cssText = 'font-size: 0.77rem; color: #94a3b8; font-weight: 500; display: flex; align-items: center; gap: 4px; line-height: 1.25; margin-top: 2px;';
      subInfoDiv.textContent = storageInfoText;
      titleTextWrapper.appendChild(subInfoDiv);
    }

    titleGroup.appendChild(groupCb);
    titleGroup.appendChild(folderIcon);
    titleGroup.appendChild(titleTextWrapper);

    const metaDiv = document.createElement('div');
    metaDiv.className = 'folder-group-meta';

    // Status Badge para o Cabeçalho da Pasta (Item 2)
    const headerStatusSpan = document.createElement('span');
    headerStatusSpan.className = 'folder-group-status-badge';
    if (groupItems.some(f => f.isInactive)) {
      headerStatusSpan.innerHTML = `<span style="background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700; margin-right: 6px; white-space: nowrap; display: inline-block; flex-shrink: 0;">Inativo</span>`;
    } else if (groupItems.every(f => f.isFinished)) {
      headerStatusSpan.innerHTML = `<span style="background: rgba(52, 211, 153, 0.18); color: #34d399; border: 1px solid rgba(52, 211, 153, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700; margin-right: 6px; white-space: nowrap; display: inline-block; flex-shrink: 0;">Ready (100%)</span>`;
    } else {
      const activeItem = groupItems.find(f => !f.isFinished) || groupItems[0];
      const activeProg = activeItem.progress || 0;
      headerStatusSpan.innerHTML = `<span style="background: rgba(56, 189, 248, 0.18); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700; margin-right: 6px; white-space: nowrap; display: inline-block; flex-shrink: 0;"><img src="assets/torbox_box_logo.png" width="13" height="13" style="vertical-align: middle; margin-right: 4px;"> Baixando (${activeProg}%)</span>`;
    }
    const badge = document.createElement('span');
    badge.className = 'badge-cyan folder-group-badge';
    badge.textContent = `${groupItems.length} arquivo(s) • ${formatBytes(totalSize)}`;

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'folder-group-toggle';
    toggleBtn.title = 'Expandir / Recolher';
    toggleBtn.innerHTML = `
      <svg class="folder-group-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    `;

    const isGroupHidden = groupItems.some(f => hiddenTorboxFileIds.has(f.id));
    if (isGroupHidden && showHiddenTorboxFiles) {
      card.style.opacity = '0.7';
      card.style.border = '1px dashed rgba(244, 63, 94, 0.5)';
      const hiddenBadge = document.createElement('span');
      hiddenBadge.innerHTML = `<span style="background: rgba(244, 63, 94, 0.2); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700; margin-right: 6px;">Ocultado</span>`;
      metaDiv.appendChild(hiddenBadge);

      const unhideBtn = document.createElement('button');
      unhideBtn.className = 'btn btn-sm btn-outline';
      unhideBtn.style.cssText = 'padding: 2px 8px; font-size: 0.75rem; margin-right: 6px; color: #fb7185; border-color: rgba(244, 63, 94, 0.4); display: inline-flex; align-items: center; gap: 4px;';
      unhideBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>Desocultar';
      unhideBtn.onclick = (e) => {
        e.stopPropagation();
        groupItems.forEach(f => hiddenTorboxFileIds.delete(f.id));
        saveHiddenTorboxFileIds();
        applyTorboxFilters();
      };
      metaDiv.appendChild(unhideBtn);
    }

    metaDiv.appendChild(headerStatusSpan);
    metaDiv.appendChild(badge);
    metaDiv.appendChild(toggleBtn);

    header.appendChild(titleGroup);
    header.appendChild(metaDiv);

    const body = document.createElement('div');
    body.className = 'folder-group-body';

    const tableWrapper = document.createElement('div');
    tableWrapper.className = 'results-table-wrapper';

    const table = document.createElement('table');
    table.className = 'results-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th width="40"></th>
          <th>Nome do Arquivo</th>
          <th>Status Nuvem</th>
          <th width="110">Tamanho</th>
          <th width="380">Controles e Ações Torbox</th>
        </tr>
      </thead>
    `;

    const tbody = document.createElement('tbody');
    let isPopulated = false;

    function populateRows() {
      if (isPopulated) return;
      isPopulated = true;
      groupItems.forEach(file => {
        const row = document.createElement('tr');

        const tdCheck = document.createElement('td');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = selectedTorboxFileIds.has(file.id);
        cb.className = 'file-checkbox';
        cb.addEventListener('change', () => {
          if (cb.checked) selectedTorboxFileIds.add(file.id);
          else selectedTorboxFileIds.delete(file.id);
          groupCb.checked = groupItems.every(f => selectedTorboxFileIds.has(f.id));
          saveSelectedTorboxFileIds();
          updateTorboxSelectionSummary();
        });
        tdCheck.appendChild(cb);

        const tdName = document.createElement('td');
        tdName.className = 'text-truncate';
        const sTag = getServiceTag(file);
        const fTag = getFileTypeTag(file);
        const rowTagsGroup = buildTagsGroupElement(sTag, fTag, true, getOriginTag(file));
        tdName.appendChild(rowTagsGroup);
        tdName.appendChild(document.createTextNode(file.name || ''));
        tdName.title = file.name || '';

        const tdStatus = document.createElement('td');
        if (file.isFinished) {
          tdStatus.innerHTML = `<span style="background: rgba(52, 211, 153, 0.18); color: #34d399; border: 1px solid rgba(52, 211, 153, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700;">Ready (100%)</span>`;
        } else if (file.isQueued || file.cloudStatus === 'Em Fila') {
          tdStatus.innerHTML = `<span style="background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Em Fila (Queued)</span>`;
        } else if (file.isInactive) {
          tdStatus.innerHTML = `<span style="background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700;">Inativo</span>`;
        } else {
          tdStatus.innerHTML = `<span style="background: rgba(56, 189, 248, 0.18); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4); padding: 2px 8px; border-radius: 10px; font-size: 0.75rem; font-weight: 700;"><img src="assets/torbox_box_logo.png" width="13" height="13" style="vertical-align: middle; margin-right: 4px;"> Baixando (${file.progress || 0}%)</span>`;
        }

        const tdSize = document.createElement('td');
        tdSize.textContent = formatBytes(file.size);

        const tdAction = document.createElement('td');
        tdAction.style.whiteSpace = 'nowrap';

        const btnGroup = document.createElement('div');
        btnGroup.style.cssText = 'display: inline-flex; align-items: center; gap: 4px; flex-wrap: nowrap;';

        // 1. Botão Baixar
        const dlBtn = document.createElement('button');
        dlBtn.className = 'btn btn-sm btn-success';
        dlBtn.style.cssText = 'padding: 3px 8px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
        dlBtn.title = 'Enviar arquivo para a fila de downloads do Nexus';
        dlBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Baixar';
        dlBtn.onclick = async (e) => {
          e.stopPropagation();
          await window.api.addToQueue([file]);
          switchTab('queue');
        };
        btnGroup.appendChild(dlBtn);

        // 2. Botão Share (Compartilhar Link)
        const shareBtn = document.createElement('button');
        shareBtn.className = 'btn btn-sm btn-outline';
        shareBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
        shareBtn.title = 'Compartilhar / Copiar Link Direto do Torbox';
        shareBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>Share';
        shareBtn.onclick = (e) => {
          e.stopPropagation();
          const targetUrl = file.downloadUrl || file.directUrl || file.sourceUrl || '';
          if (targetUrl) {
            navigator.clipboard.writeText(targetUrl);
            showCustomAlert('Link de compartilhamento do Torbox copiado com sucesso!', 'Torbox Cloud');
          }
        };
        btnGroup.appendChild(shareBtn);

        // Se for um item em QUEUED (Fila de Espera no Torbox):
        if (file.isQueued || file.cloudStatus === 'Em Fila') {
          // Botão Force Start
          const forceBtn = document.createElement('button');
          forceBtn.className = 'btn btn-sm btn-warning';
          forceBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; color: #1e293b; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;';
          forceBtn.title = 'Forçar Início Imediato no Servidor Torbox';
          forceBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>Force Start';
          forceBtn.onclick = async (e) => {
            e.stopPropagation();
            try {
              forceBtn.disabled = true;
              const res = await window.api.controlTorboxItem(file.torboxId, file.torboxType, 'force_start');
              if (res.success) {
                showCustomAlert('Ordem para forçar início enviada ao servidor Torbox!', 'Torbox Cloud');
                loadTorboxDownloads(true);
              } else {
                showCustomAlert('Aviso: ' + (res.error || 'Falha ao forçar início'), 'Torbox Cloud');
              }
            } catch (err) {
              showCustomAlert('Erro: ' + err.message, 'Torbox Cloud');
            } finally {
              forceBtn.disabled = false;
            }
          };
          btnGroup.appendChild(forceBtn);

          // Botão Delete Queued
          const delQBtn = document.createElement('button');
          delQBtn.className = 'btn btn-sm btn-outline-danger';
          delQBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
          delQBtn.title = 'Excluir da Fila do Torbox';
          delQBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>Deletar';
          delQBtn.onclick = async (e) => {
            e.stopPropagation();
            try {
              delQBtn.disabled = true;
              const res = await window.api.controlTorboxItem(file.torboxId, file.torboxType, 'delete');
              if (res.success) {
                showCustomAlert('Item removido da fila do Torbox!', 'Torbox Cloud');
                loadTorboxDownloads(true);
              } else {
                showCustomAlert('Erro: ' + (res.error || 'Falha ao deletar'), 'Torbox Cloud');
              }
            } catch (err) {
              showCustomAlert('Erro: ' + err.message, 'Torbox Cloud');
            } finally {
              delQBtn.disabled = false;
            }
          };
          btnGroup.appendChild(delQBtn);
        } else {
          // Para ACTIVE DOWNLOADS / Ready / Inactive:

          if (file.torboxType === 'torrent') {
            // Reannounce
            const reannBtn = document.createElement('button');
            reannBtn.className = 'btn btn-sm btn-outline';
            reannBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
            reannBtn.title = 'Reanunciar aos Trackers';
            reannBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>Reannounce';
            reannBtn.onclick = async (e) => {
              e.stopPropagation();
              try {
                reannBtn.disabled = true;
                const res = await window.api.controlTorboxItem(file.torboxId, 'torrent', 'reannounce');
                if (res.success) {
                  showCustomAlert('Ordem de reanúncio enviada aos trackers!', 'Torbox Cloud');
                } else {
                  showCustomAlert('Erro: ' + (res.error || 'Falha ao reanunciar'), 'Torbox Cloud');
                }
              } catch (err) {
                showCustomAlert('Erro: ' + err.message, 'Torbox Cloud');
              } finally {
                reannBtn.disabled = false;
              }
            };
            btnGroup.appendChild(reannBtn);

            // Check Health
            const healthBtn = document.createElement('button');
            healthBtn.className = 'btn btn-sm btn-outline';
            healthBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
            healthBtn.title = 'Verificar Saúde do Torrent';
            healthBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>Health';
            healthBtn.onclick = (e) => {
              e.stopPropagation();
              showCustomAlert(`Saúde do Torrent (ID ${file.torboxId}):\n• Status: ${file.cloudStatus || 'Ativo'}\n• Seeds: ${file.seeds || 0}\n• Peers: ${file.peers || 0}\n• Ratio: ${file.ratio || 0}\n• Progresso: ${file.progress || 0}%`, 'Saúde do Torrent');
            };
            btnGroup.appendChild(healthBtn);

            // Copy Short Magnet
            const magnetBtn = document.createElement('button');
            magnetBtn.className = 'btn btn-sm btn-outline';
            magnetBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
            magnetBtn.title = 'Copiar Magnet Link curto';
            magnetBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a6 6 0 0 0 12 0V3"/><line x1="6" y1="7" x2="6" y2="3"/><line x1="18" y1="7" x2="18" y2="3"/></svg>Magnet';
            magnetBtn.onclick = (e) => {
              e.stopPropagation();
              const mag = file.magnetUrl || (file.hash ? `magnet:?xt=urn:btih:${file.hash}` : '');
              if (mag) {
                navigator.clipboard.writeText(mag);
                showCustomAlert('Magnet Link copiado para a área de transferência!', 'Torbox Cloud');
              } else {
                showCustomAlert('Magnet Link indisponível para este torrent.', 'Torbox Cloud');
              }
            };
            btnGroup.appendChild(magnetBtn);
          }

          // Copy Name
          const copyNameBtn = document.createElement('button');
          copyNameBtn.className = 'btn btn-sm btn-outline';
          copyNameBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
          copyNameBtn.title = 'Copiar Nome Completo';
          copyNameBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Nome';
          copyNameBtn.onclick = (e) => {
            e.stopPropagation();
            navigator.clipboard.writeText(file.name || '');
            showCustomAlert('Nome do arquivo copiado!', 'Torbox Cloud');
          };
          btnGroup.appendChild(copyNameBtn);

          // Delete Torrent / Download
          const delBtn = document.createElement('button');
          delBtn.className = 'btn btn-sm btn-outline-danger';
          delBtn.style.cssText = 'padding: 3px 6px; font-size: 0.75rem; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;';
          delBtn.title = 'Excluir do Servidor Torbox';
          delBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>Deletar';
          delBtn.onclick = async (e) => {
            e.stopPropagation();
            try {
              delBtn.disabled = true;
              const res = await window.api.controlTorboxItem(file.torboxId, file.torboxType, 'delete');
              if (res.success) {
                showCustomAlert('Item excluído da nuvem Torbox com sucesso!', 'Torbox Cloud');
                loadTorboxDownloads(true);
              } else {
                showCustomAlert('Erro ao excluir: ' + (res.error || 'Falha no servidor'), 'Torbox Cloud');
              }
            } catch (err) {
              showCustomAlert('Erro: ' + err.message, 'Torbox Cloud');
            } finally {
              delBtn.disabled = false;
            }
          };
          btnGroup.appendChild(delBtn);
        }

        tdAction.appendChild(btnGroup);

        row.appendChild(tdCheck);
        row.appendChild(tdName);
        row.appendChild(tdStatus);
        row.appendChild(tdSize);
        row.appendChild(tdAction);
        tbody.appendChild(row);
      });
    }

    if (!isCollapsed) {
      populateRows();
    }

    table.appendChild(tbody);
    tableWrapper.appendChild(table);
    body.appendChild(tableWrapper);

    card.appendChild(header);
    card.appendChild(body);

    header.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.closest('button') || e.target.closest('input')) {
        return;
      }
      isCollapsed = !isCollapsed;
      card.classList.toggle('collapsed', isCollapsed);
      if (!isCollapsed) {
        populateRows();
        expandedTorboxGroups.add(groupName);
        collapsedTorboxGroups.delete(groupName);
      } else {
        expandedTorboxGroups.delete(groupName);
        collapsedTorboxGroups.add(groupName);
      }
    });

    groupCb.addEventListener('change', () => {
      populateRows();
      const isChecked = groupCb.checked;
      groupItems.forEach(f => {
        if (isChecked) selectedTorboxFileIds.add(f.id);
        else selectedTorboxFileIds.delete(f.id);
      });
      tbody.querySelectorAll('.file-checkbox').forEach(c => c.checked = isChecked);
      saveSelectedTorboxFileIds();
      updateTorboxSelectionSummary();
    });

    groupsContainer.appendChild(card);
  });

  if (entries.length > limit) {
    const loadMoreContainer = document.createElement('div');
    loadMoreContainer.style.cssText = 'display: flex; justify-content: center; margin: 16px 0;';
    const loadMoreBtn = document.createElement('button');
    loadMoreBtn.className = 'btn btn-outline';
    loadMoreBtn.innerHTML = `Carregar mais downloads (${entries.length - limit} restantes)...`;
    loadMoreBtn.onclick = () => {
      torboxRenderLimit += 30;
      renderTorboxDownloads(filesToRender, torboxRenderLimit);
    };
    loadMoreContainer.appendChild(loadMoreBtn);
    groupsContainer.appendChild(loadMoreContainer);
  }

  updateTorboxSelectionSummary();
}

function updateTorboxSelectionSummary() {
  const selectedCountText = document.getElementById('selected-torbox-count');
  const selectAllCb = document.getElementById('select-all-torbox-files');

  if (!selectedCountText) return;

  const count = selectedTorboxFileIds.size;
  let totalBytes = 0;

  torboxCloudFiles.forEach(f => {
    if (selectedTorboxFileIds.has(f.id)) totalBytes += f.size;
  });

  selectedCountText.textContent = `${count} arquivo(s) selecionado(s) (${formatBytes(totalBytes)})`;

  if (selectAllCb) {
    const searchInput = document.getElementById('input-search-torbox');
    const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
    const videoExts = ['.mkv', '.mp4', '.avi', '.webm', '.mov', '.flv', '.wmv', '.m4v', '.ts', '.m2ts', '.3gp', '.iso'];

    const visibleFiles = torboxCloudFiles.filter(file => {
      const isHidden = hiddenTorboxFileIds.has(file.id);
      if (isHidden && !showHiddenTorboxFiles) return false;

      if (query) {
        const matchName = (file.name || '').toLowerCase().includes(query);
        const matchFolder = (file.folderName || '').toLowerCase().includes(query);
        if (!matchName && !matchFolder) return false;
      }

      if (currentTorboxStatusFilter === 'ready' && !file.isFinished) return false;
      if (currentTorboxStatusFilter === 'active' && !file.isActive) return false;
      if (currentTorboxStatusFilter === 'queued' && !file.isQueued && file.cloudStatus !== 'Em Fila') return false;
      if (currentTorboxStatusFilter === 'inactive' && !file.isInactive) return false;

      if (currentTorboxTypeFilter === 'torrent' && file.torboxType !== 'torrent') return false;
      if (currentTorboxTypeFilter === 'webdl' && file.torboxType !== 'webdl') return false;
      if (currentTorboxTypeFilter === 'video') {
        const isVid = videoExts.some(ext => (file.name || '').toLowerCase().endsWith(ext));
        if (!isVid) return false;
      }

      return true;
    });

    const visibleTotal = visibleFiles.length;
    let selectedVisibleCount = 0;
    visibleFiles.forEach(f => {
      if (selectedTorboxFileIds.has(f.id)) selectedVisibleCount++;
    });

    if (visibleTotal === 0 || selectedVisibleCount === 0) {
      selectAllCb.checked = false;
      selectAllCb.indeterminate = false;
    } else if (selectedVisibleCount === visibleTotal) {
      selectAllCb.checked = true;
      selectAllCb.indeterminate = false;
    } else {
      selectAllCb.checked = false;
      selectAllCb.indeterminate = true;
    }
  }
}

const selectAllTorboxFiles = document.getElementById('select-all-torbox-files');
if (selectAllTorboxFiles) {
  selectAllTorboxFiles.addEventListener('change', () => {
    const isChecked = selectAllTorboxFiles.checked;
    const filtered = applyTorboxFilters();
    if (isChecked) {
      filtered.forEach(f => selectedTorboxFileIds.add(f.id));
    } else {
      filtered.forEach(f => selectedTorboxFileIds.delete(f.id));
    }
    saveSelectedTorboxFileIds();
    renderTorboxDownloads(filtered);
  });
}

const btnRefreshTorbox = document.getElementById('btn-refresh-torbox');
if (btnRefreshTorbox) {
  btnRefreshTorbox.addEventListener('click', () => {
    loadTorboxDownloads();
  });
}

const inputSearchTorbox = document.getElementById('input-search-torbox');
if (inputSearchTorbox) {
  inputSearchTorbox.addEventListener('input', () => {
    applyTorboxFilters();
  });
}

function syncTorboxFilterDropdownUI() {
  const dropdownTorboxFilter = document.getElementById('torbox-filter-dropdown');
  if (!dropdownTorboxFilter) return;

  dropdownTorboxFilter.querySelectorAll('[data-filter-status]').forEach(o => {
    o.classList.toggle('active', o.getAttribute('data-filter-status') === currentTorboxStatusFilter);
  });

  dropdownTorboxFilter.querySelectorAll('[data-filter-type]').forEach(o => {
    o.classList.toggle('active', o.getAttribute('data-filter-type') === currentTorboxTypeFilter);
  });

  dropdownTorboxFilter.querySelectorAll('[data-filter-sort]').forEach(o => {
    o.classList.toggle('active', o.getAttribute('data-filter-sort') === currentTorboxSort);
  });

  const btnToggleHidden = document.getElementById('btn-toggle-show-hidden');
  if (btnToggleHidden) {
    btnToggleHidden.classList.toggle('active', showHiddenTorboxFiles);
    btnToggleHidden.innerHTML = (showHiddenTorboxFiles
      ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: -2px; margin-right: 4px;"><polyline points="20 6 9 17 4 12"/></svg>'
      : '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: -2px; margin-right: 4px;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>') + 'Exibir Itens Ocultados';
  }
}

function selectCategoryFilesAndFilter(statusFilter) {
  currentTorboxStatusFilter = statusFilter;
  localStorage.setItem('nexus_torbox_status_filter', currentTorboxStatusFilter);
  syncTorboxFilterDropdownUI();
  applyTorboxFilters();
}

const btnFilterTotal = document.getElementById('btn-filter-total');
if (btnFilterTotal) {
  btnFilterTotal.addEventListener('click', () => {
    selectCategoryFilesAndFilter('all');
  });
}

const btnFilterActive = document.getElementById('btn-filter-active');
if (btnFilterActive) {
  btnFilterActive.addEventListener('click', () => {
    const nextStatus = currentTorboxStatusFilter === 'active' ? 'all' : 'active';
    selectCategoryFilesAndFilter(nextStatus);
  });
}

const btnFilterQueued = document.getElementById('btn-filter-queued');
if (btnFilterQueued) {
  btnFilterQueued.addEventListener('click', () => {
    const nextStatus = currentTorboxStatusFilter === 'queued' ? 'all' : 'queued';
    selectCategoryFilesAndFilter(nextStatus);
  });
}

const btnFilterReady = document.getElementById('btn-filter-ready');
if (btnFilterReady) {
  btnFilterReady.addEventListener('click', () => {
    const nextStatus = currentTorboxStatusFilter === 'ready' ? 'all' : 'ready';
    selectCategoryFilesAndFilter(nextStatus);
  });
}

const btnFilterInactive = document.getElementById('btn-filter-inactive');
if (btnFilterInactive) {
  btnFilterInactive.addEventListener('click', () => {
    const nextStatus = currentTorboxStatusFilter === 'inactive' ? 'all' : 'inactive';
    selectCategoryFilesAndFilter(nextStatus);
  });
}

const btnTorboxFilter = document.getElementById('btn-torbox-filter');
const dropdownTorboxFilter = document.getElementById('torbox-filter-dropdown');
if (btnTorboxFilter && dropdownTorboxFilter) {
  btnTorboxFilter.addEventListener('click', (e) => {
    e.stopPropagation();
    syncTorboxFilterDropdownUI();
    const isVisible = dropdownTorboxFilter.style.display === 'flex';
    dropdownTorboxFilter.style.display = isVisible ? 'none' : 'flex';
  });

  document.addEventListener('click', () => {
    dropdownTorboxFilter.style.display = 'none';
  });

  dropdownTorboxFilter.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  const filterOptions = dropdownTorboxFilter.querySelectorAll('.filter-option');
  filterOptions.forEach(opt => {
    opt.addEventListener('click', () => {
      const statusVal = opt.getAttribute('data-filter-status');
      const typeVal = opt.getAttribute('data-filter-type');
      const sortVal = opt.getAttribute('data-filter-sort');

      if (statusVal) {
        selectCategoryFilesAndFilter(statusVal);
      }

      if (typeVal) {
        currentTorboxTypeFilter = typeVal;
        localStorage.setItem('nexus_torbox_type_filter', currentTorboxTypeFilter);
        syncTorboxFilterDropdownUI();
        applyTorboxFilters();
      }

      if (sortVal) {
        currentTorboxSort = sortVal;
        localStorage.setItem('nexus_torbox_sort', currentTorboxSort);
        syncTorboxFilterDropdownUI();
        applyTorboxFilters();
      }
    });
  });
}

const btnResetTorboxFilters = document.getElementById('btn-reset-torbox-filters');
if (btnResetTorboxFilters) {
  btnResetTorboxFilters.addEventListener('click', () => {
    currentTorboxStatusFilter = 'all';
    currentTorboxTypeFilter = 'all';
    currentTorboxSort = 'default';
    showHiddenTorboxFiles = false;

    localStorage.setItem('nexus_torbox_status_filter', 'all');
    localStorage.setItem('nexus_torbox_type_filter', 'all');
    localStorage.setItem('nexus_torbox_sort', 'default');
    localStorage.setItem('nexus_torbox_show_hidden', 'false');

    syncTorboxFilterDropdownUI();
    applyTorboxFilters();
  });
}



const btnAddTorboxSelected = document.getElementById('btn-add-torbox-selected');
if (btnAddTorboxSelected) {
  btnAddTorboxSelected.addEventListener('click', async () => {
    const selected = torboxCloudFiles.filter(f => selectedTorboxFileIds.has(f.id));
    if (selected.length === 0) {
      await showCustomAlert('Por favor, selecione pelo menos um arquivo da sua nuvem Torbox para baixar.', 'Torbox Cloud');
      return;
    }
    await window.api.addToQueue(selected);
    selectedTorboxFileIds.clear();
    updateTorboxSelectionSummary();
    applyTorboxFilters();
    switchQueueSubtab('active');
    switchTab('queue');
  });
}

const btnHideTorboxSelected = document.getElementById('btn-hide-torbox-selected');
if (btnHideTorboxSelected) {
  btnHideTorboxSelected.addEventListener('click', async () => {
    if (selectedTorboxFileIds.size === 0) {
      await showCustomAlert('Por favor, selecione pelo menos um arquivo/cartão do Torbox para ocultar.', 'Ocultar Selecionados');
      return;
    }
    const count = selectedTorboxFileIds.size;
    if (await showCustomConfirm(`Deseja ocultar os ${count} item(ns) selecionado(s)? Você poderá exibi-los novamente através do menu de Filtros.`, 'Ocultar Selecionados')) {
      selectedTorboxFileIds.forEach(id => hiddenTorboxFileIds.add(id));
      saveHiddenTorboxFileIds();
      selectedTorboxFileIds.clear();
      saveSelectedTorboxFileIds();
      applyTorboxFilters();
      updateTorboxSelectionSummary();
    }
  });
}

const btnToggleShowHidden = document.getElementById('btn-toggle-show-hidden');
if (btnToggleShowHidden) {
  btnToggleShowHidden.addEventListener('click', () => {
    showHiddenTorboxFiles = !showHiddenTorboxFiles;
    localStorage.setItem('nexus_torbox_show_hidden', showHiddenTorboxFiles ? 'true' : 'false');
    syncTorboxFilterDropdownUI();
    applyTorboxFilters();
  });
}

const btnCollapseAllTorbox = document.getElementById('btn-collapse-all-torbox');
if (btnCollapseAllTorbox) {
  btnCollapseAllTorbox.addEventListener('click', () => {
    if (expandedTorboxGroups.size > 0) {
      expandedTorboxGroups.clear();
      torboxCloudFiles.forEach(f => {
        const key = f.folderName || 'Downloads Torbox';
        collapsedTorboxGroups.add(key);
      });
    } else {
      collapsedTorboxGroups.clear();
      torboxCloudFiles.forEach(f => {
        const key = f.folderName || 'Downloads Torbox';
        expandedTorboxGroups.add(key);
      });
    }
    applyTorboxFilters();
  });
}

// ==========================================
// Rodapé Draggable & Posicionamento
// ==========================================
let savedFooterOffsetX = parseFloat(localStorage.getItem('footer_status_offset_x')) || 0;

function applyFooterStatusPosition() {
  const container = document.querySelector('.auth-status-container');
  if (container) {
    container.style.position = 'relative';
    container.style.zIndex = '30';
    container.style.transform = `translateX(${savedFooterOffsetX}px)`;
  }
}

function initFooterStatusDraggable() {
  const container = document.querySelector('.auth-status-container');
  const bottomBar = document.querySelector('.app-bottom-bar');
  if (!container || !bottomBar) return;

  container.style.position = 'relative';
  container.style.zIndex = '30';
  container.style.cursor = 'grab';

  let isDragging = false;
  let hasMoved = false;
  let startX = 0;
  let initialOffsetX = 0;

  applyFooterStatusPosition();

  container.addEventListener('mousedown', (e) => {
    isDragging = true;
    hasMoved = false;
    startX = e.clientX;
    initialOffsetX = savedFooterOffsetX;
    container.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - startX;
    if (Math.abs(deltaX) > 3) hasMoved = true;

    let targetX = initialOffsetX + deltaX;

    const barRect = bottomBar.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();

    if (containerRect.left + deltaX < 255 && deltaX < 0) return;
    if (containerRect.right + deltaX > barRect.right - 10 && deltaX > 0) return;

    savedFooterOffsetX = targetX;
    container.style.transform = `translateX(${savedFooterOffsetX}px)`;
  });

  document.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      container.style.cursor = 'grab';
      document.body.style.userSelect = '';
      localStorage.setItem('footer_status_offset_x', savedFooterOffsetX);
    }
  });

  container.addEventListener('click', (e) => {
    if (hasMoved) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

let savedGithubOffsetX = parseFloat(localStorage.getItem('github_button_offset_x')) || 0;

function applyGithubButtonPosition() {
  const btn = document.getElementById('btn-github-link');
  if (btn) {
    btn.style.position = 'relative';
    btn.style.zIndex = '30';
    btn.style.transform = `translateX(${savedGithubOffsetX}px)`;
  }
}

function initGithubButtonDraggable() {
  const btn = document.getElementById('btn-github-link');
  const bottomBar = document.querySelector('.app-bottom-bar');
  if (!btn || !bottomBar) return;

  btn.style.position = 'relative';
  btn.style.zIndex = '30';
  btn.style.cursor = 'grab';

  let isDragging = false;
  let hasMoved = false;
  let startX = 0;
  let initialOffsetX = 0;

  applyGithubButtonPosition();

  btn.addEventListener('mousedown', (e) => {
    isDragging = true;
    hasMoved = false;
    startX = e.clientX;
    initialOffsetX = savedGithubOffsetX;
    btn.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const deltaX = e.clientX - startX;
    if (Math.abs(deltaX) > 3) hasMoved = true;

    let targetX = initialOffsetX + deltaX;

    const barRect = bottomBar.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();

    if (btnRect.left + deltaX < 10 && deltaX < 0) return;
    if (btnRect.right + deltaX > barRect.right - 10 && deltaX > 0) return;

    savedGithubOffsetX = targetX;
    btn.style.transform = `translateX(${savedGithubOffsetX}px)`;
  });

  document.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      btn.style.cursor = 'grab';
      document.body.style.userSelect = '';
      localStorage.setItem('github_button_offset_x', savedGithubOffsetX);
    }
  });

  btn.addEventListener('click', (e) => {
    if (hasMoved) {
      e.preventDefault();
      e.stopPropagation();
    } else {
      e.preventDefault();
      if (window.api && window.api.openExternalUrl) {
        window.api.openExternalUrl('https://github.com/alazt/Nexus-Downloader');
      }
    }
  }, true);
}

window.addEventListener('resize', () => {
  applyFooterStatusPosition();
  applyGithubButtonPosition();
});

// ==========================================
// Inicialização do App
// ==========================================
window.addEventListener('DOMContentLoaded', async () => {
  checkAuthStatus();
  loadConfig();
  if (window.api && window.api.onConfigUpdated) {
    window.api.onConfigUpdated(() => {
      loadConfig();
    });
  }
  startFooterStatusCycle();
  initFooterStatusDraggable();
  initGithubButtonDraggable();
  loadTorboxDownloads();

  if (window.api && window.api.getAppVersion) {
    try {
      const version = await window.api.getAppVersion();
      const verSpan = document.querySelector('#btn-check-version .version-num');
      if (verSpan && version) {
        verSpan.textContent = `v${version}`;
      }
    } catch (e) {}
  }

  // Verificação automática de atualizações no startup (Renderer-side)
  setTimeout(() => {
    if (window.api && window.api.checkForUpdates) {
      console.log('[AutoUpdater] Executando verificação automática no startup (Renderer)...');
      window.api.checkForUpdates().catch(err => console.warn('[AutoUpdater] Erro ao checar atualização automaticamente:', err));
    }
  }, 2000);
});

window.addEventListener('resize', () => {
  if (typeof applyFooterStatusPosition === 'function') applyFooterStatusPosition();
  if (typeof applyGithubButtonPosition === 'function') applyGithubButtonPosition();
});

// ==========================================
// Módulo de Auditoria & Histórico de Hosters
// ==========================================
let currentAuditHistoryData = [];

const btnOpenAuditModal = document.getElementById('btn-open-audit-modal');
const btnCloseAuditModal = document.getElementById('btn-close-audit-modal');
const modalHosterAudit = document.getElementById('modal-hoster-audit');
const auditSearchInput = document.getElementById('audit-search-input');
const auditSortSelect = document.getElementById('audit-sort-select');
const btnExportAuditLog = document.getElementById('btn-export-audit-log');
const btnClearAuditHistory = document.getElementById('btn-clear-audit-history');
const auditTableBody = document.getElementById('audit-table-body');
const auditEmptyState = document.getElementById('audit-empty-state');
const auditCountTotal = document.getElementById('audit-count-total');
const auditCountFiltered = document.getElementById('audit-count-filtered');
const auditCopyFeedback = document.getElementById('audit-copy-feedback');

async function openAuditModal() {
  if (!modalHosterAudit) return;
  modalHosterAudit.style.display = 'flex';
  if (window.api && window.api.getDownloadHistory) {
    try {
      currentAuditHistoryData = await window.api.getDownloadHistory();
    } catch (e) {
      currentAuditHistoryData = [];
    }
  }
  refreshAuditTable();
}

function closeAuditModal() {
  if (modalHosterAudit) {
    modalHosterAudit.style.display = 'none';
  }
}

function getItemHosterName(item) {
  if (!item) return 'Desconhecido';
  const tag = getServiceTag(item);
  if (tag) {
    if (tag.hoster) return tag.hoster;
    return tag.text;
  }
  return detectTorboxHoster(item) || 'Download Direto';
}

function refreshAuditTable() {
  if (!auditTableBody) return;
  auditTableBody.innerHTML = '';

  const q = auditSearchInput ? auditSearchInput.value.toLowerCase().trim() : '';
  const sortMode = auditSortSelect ? auditSortSelect.value : 'recent';

  let list = [...currentAuditHistoryData];

  // Filtro por Nome, Tag ou URL
  if (q) {
    list = list.filter(item => {
      const name = (item.name || '').toLowerCase();
      const hoster = getItemHosterName(item).toLowerCase();
      const folder = (item.folderName || '').toLowerCase();
      const url = (item.url || item.sourceUrl || '').toLowerCase();
      const fileTag = getFileTypeTag(item).text.toLowerCase();
      const torboxMatch = isItemProcessedByTorbox(item) && 'torbox'.includes(q);
      return name.includes(q) || hoster.includes(q) || folder.includes(q) || url.includes(q) || fileTag.includes(q) || torboxMatch;
    });
  }

  // Ordenação (Recente, Tags A-Z, Tags Z-A, Nome A-Z)
  list.sort((a, b) => {
    const hosterA = getItemHosterName(a);
    const hosterB = getItemHosterName(b);
    if (sortMode === 'tag_asc') {
      const comp = hosterA.localeCompare(hosterB);
      if (comp !== 0) return comp;
      return (b.timestamp || 0) - (a.timestamp || 0);
    }
    if (sortMode === 'tag_desc') {
      const comp = hosterB.localeCompare(hosterA);
      if (comp !== 0) return comp;
      return (b.timestamp || 0) - (a.timestamp || 0);
    }
    if (sortMode === 'name_asc') {
      return (a.name || '').localeCompare(b.name || '');
    }
    // padrão: recent (mais recentes no topo)
    return (b.timestamp || 0) - (a.timestamp || 0);
  });

  if (auditCountTotal) auditCountTotal.textContent = currentAuditHistoryData.length.toString();
  if (auditCountFiltered) auditCountFiltered.textContent = `${list.length} exibidos`;

  if (list.length === 0) {
    if (auditEmptyState) auditEmptyState.style.display = 'block';
    return;
  }
  if (auditEmptyState) auditEmptyState.style.display = 'none';

  list.forEach(item => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid rgba(255,255,255,0.06)';

    const sTag = getServiceTag(item);
    const tagHtml = renderServiceTagHTML(sTag, true, getOriginTag(item));

    const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'N/A';
    const rawUrl = item.sourceUrl || item.originUrl || item.albumUrl || item.url || item.directUrl || '';
    const cleanUrl = rawUrl.length > 35 ? rawUrl.substring(0, 35) + '...' : (rawUrl || 'N/A');

    tr.innerHTML = `
      <td style="padding: 10px 8px; color: #94a3b8; font-size: 11px;">${dateStr}</td>
      <td style="padding: 10px 8px; white-space: nowrap;">${tagHtml}</td>
      <td style="padding: 10px 8px; font-weight: 600; color: #fff; word-break: break-all;" title="${item.name}">${item.name}</td>
      <td style="padding: 10px 8px; color: #cbd5e1;">${item.sizeFormatted || formatBytes(item.size || 0)}</td>
      <td style="padding: 10px 8px; color: #60a5fa; font-size: 11px; word-break: break-all;">
        ${rawUrl ? `<a href="#" onclick="event.preventDefault(); if (window.api && window.api.openExternalUrl) window.api.openExternalUrl('${rawUrl}');" style="color: #60a5fa; text-decoration: none;">${cleanUrl}</a>` : 'N/A'}
      </td>
    `;
    auditTableBody.appendChild(tr);
  });
}

function copyAuditLogToClipboard() {
  if (!currentAuditHistoryData || currentAuditHistoryData.length === 0) {
    alert('Nenhum histórico de download registrado para exportar.');
    return;
  }

  // Agrupa estatísticas por Hoster
  const hosterStats = new Map();
  currentAuditHistoryData.forEach(item => {
    const hName = getItemHosterName(item);
    hosterStats.set(hName, (hosterStats.get(hName) || 0) + 1);
  });

  const sortedStats = Array.from(hosterStats.entries()).sort((a, b) => b[1] - a[1]);

  let markdownReport = `### Relatório de Auditoria de Hosters & Downloads (Nexus Downloader)\n\n`;
  markdownReport += `- **Data do Log**: ${new Date().toLocaleString('pt-BR')}\n`;
  markdownReport += `- **Total de Arquivos Registrados**: ${currentAuditHistoryData.length}\n\n`;
  markdownReport += `#### Resumo por Hoster / Provedor:\n`;
  sortedStats.forEach(([hName, count]) => {
    markdownReport += `- **${hName}**: ${count} arquivo(s)\n`;
  });

  markdownReport += `\n#### Tabela Completa de Registros:\n`;
  markdownReport += `| Data | Hoster | Nome do Arquivo | Tamanho | URL de Origem |\n`;
  markdownReport += `|---|---|---|---|---|\n`;

  currentAuditHistoryData.forEach(item => {
    const hName = getItemHosterName(item);
    const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleString('pt-BR') : 'N/A';
    const sizeStr = item.sizeFormatted || formatBytes(item.size || 0);
    const urlStr = item.sourceUrl || item.url || 'N/A';
    markdownReport += `| ${dateStr} | ${hName} | ${item.name} | ${sizeStr} | ${urlStr} |\n`;
  });

  navigator.clipboard.writeText(markdownReport).then(() => {
    if (auditCopyFeedback) {
      auditCopyFeedback.style.display = 'inline';
      setTimeout(() => { auditCopyFeedback.style.display = 'none'; }, 3500);
    }
  }).catch(err => {
    console.error('Erro ao copiar log:', err);
  });
}

if (btnOpenAuditModal) btnOpenAuditModal.addEventListener('click', openAuditModal);
if (btnCloseAuditModal) btnCloseAuditModal.addEventListener('click', closeAuditModal);
if (modalHosterAudit) {
  modalHosterAudit.addEventListener('click', (e) => {
    if (e.target === modalHosterAudit) closeAuditModal();
  });
}

if (auditSearchInput) auditSearchInput.addEventListener('input', refreshAuditTable);
if (auditSortSelect) auditSortSelect.addEventListener('change', refreshAuditTable);
if (btnExportAuditLog) btnExportAuditLog.addEventListener('click', copyAuditLogToClipboard);

if (btnClearAuditHistory) {
  btnClearAuditHistory.addEventListener('click', async () => {
    if (confirm('Tem certeza de que deseja limpar todo o histórico de downloads baixados?')) {
      if (window.api && window.api.clearDownloadHistory) {
        await window.api.clearDownloadHistory();
      }
      currentAuditHistoryData = [];
      refreshAuditTable();
    }
  });
}

// ==========================================
// Módulo de Auditoria & Diagnóstico Multilink
// ==========================================
let lastMultilinkSummary = null;
let accumulatedMultilinkSummary = null;

function updateAccumulatedMultilinkSummary(newSummary) {
  if (!newSummary) return accumulatedMultilinkSummary;

  if (!accumulatedMultilinkSummary) {
    accumulatedMultilinkSummary = {
      totalLinks: newSummary.totalLinks || 0,
      successCount: newSummary.successCount || 0,
      errorCount: newSummary.errorCount || 0,
      results: Array.isArray(newSummary.results) ? [...newSummary.results] : []
    };
  } else {
    const existingResults = accumulatedMultilinkSummary.results || [];
    const newResults = newSummary.results || [];

    newResults.forEach(nr => {
      const idx = existingResults.findIndex(r => r.url === nr.url);
      if (idx >= 0) {
        existingResults[idx] = nr;
      } else {
        existingResults.push(nr);
      }
    });

    accumulatedMultilinkSummary.results = existingResults;
    accumulatedMultilinkSummary.totalLinks = existingResults.length;
    accumulatedMultilinkSummary.successCount = existingResults.filter(r => r.status === 'success').length;
    accumulatedMultilinkSummary.errorCount = existingResults.filter(r => r.status === 'error').length;
  }

  return accumulatedMultilinkSummary;
}

const scanAuditSummaryBar = document.getElementById('scan-audit-summary-bar');
const scanAuditIcon = document.getElementById('scan-audit-icon');
const scanAuditMessage = document.getElementById('scan-audit-message');
const btnShowFailedLinksDetail = document.getElementById('btn-show-failed-links-detail');
const modalFailedLinksDetail = document.getElementById('modal-failed-links-detail');
const btnCloseFailedLinksModal = document.getElementById('btn-close-failed-links-modal');
const btnDismissFailedModal = document.getElementById('btn-dismiss-failed-modal');
const failedLinksTableBody = document.getElementById('failed-links-table-body');
const settingEnableMultilinkAudit = document.getElementById('setting-enable-multilink-audit');

if (settingEnableMultilinkAudit) {
  settingEnableMultilinkAudit.addEventListener('change', async () => {
    const config = await window.api.getConfig();
    config.enableMultilinkAuditAlerts = settingEnableMultilinkAudit.checked;
    await window.api.setConfig(config);
  });
}

async function renderMultilinkAuditSummary(summary) {
  if (!scanAuditSummaryBar) return;
  const config = await window.api.getConfig();

  const accSummary = updateAccumulatedMultilinkSummary(summary);

  if (!accSummary || config.enableMultilinkAuditAlerts === false || accSummary.totalLinks < 1) {
    scanAuditSummaryBar.style.display = 'none';
    return;
  }

  lastMultilinkSummary = accSummary;
  scanAuditSummaryBar.style.display = 'flex';

  if (accSummary.errorCount === 0) {
    scanAuditSummaryBar.style.background = 'rgba(34, 197, 94, 0.15)';
    scanAuditSummaryBar.style.border = '1px solid rgba(34, 197, 94, 0.35)';
    scanAuditSummaryBar.style.color = '#4ade80';
    if (scanAuditIcon) {
      scanAuditIcon.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
    }
    if (scanAuditMessage) {
      scanAuditMessage.textContent = `Sucesso! Todos os ${accSummary.totalLinks} links foram escaneados com sucesso (${scannedFiles.length} arquivos prontos para download).`;
    }
    if (btnShowFailedLinksDetail) btnShowFailedLinksDetail.style.display = 'none';
  } else {
    scanAuditSummaryBar.style.background = 'rgba(245, 158, 11, 0.15)';
    scanAuditSummaryBar.style.border = '1px solid rgba(245, 158, 11, 0.35)';
    scanAuditSummaryBar.style.color = '#fbbf24';
    if (scanAuditIcon) {
      scanAuditIcon.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
    }
    if (scanAuditMessage) {
      scanAuditMessage.textContent = `${accSummary.successCount} de ${accSummary.totalLinks} links foram escaneados com sucesso. ${accSummary.errorCount} link(s) apresentaram inconsistência.`;
    }
    if (btnShowFailedLinksDetail) btnShowFailedLinksDetail.style.display = 'inline-flex';
  }
}

function openFailedLinksModal() {
  if (!modalFailedLinksDetail || !lastMultilinkSummary) return;
  if (!failedLinksTableBody) return;

  failedLinksTableBody.innerHTML = '';
  const failedResults = (lastMultilinkSummary.results || []).filter(r => r.status === 'error');

  failedResults.forEach(res => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid rgba(255,255,255,0.06)';

    const rawUrl = res.url || '';
    const cleanUrl = rawUrl.length > 40 ? rawUrl.substring(0, 40) + '...' : rawUrl;

    tr.innerHTML = `
      <td style="padding: 10px 8px; font-weight: 700; color: #fb7185;">${res.hoster || 'Desconhecido'}</td>
      <td style="padding: 10px 8px; color: #60a5fa; word-break: break-all;" title="${rawUrl}">${cleanUrl}</td>
      <td style="padding: 10px 8px; color: #f87171; font-weight: 600;">${res.error || 'Erro de conexão/Servidor 404'}</td>
    `;
    failedLinksTableBody.appendChild(tr);
  });

  modalFailedLinksDetail.style.display = 'flex';
}

function closeFailedLinksModal() {
  if (modalFailedLinksDetail) {
    modalFailedLinksDetail.style.display = 'none';
  }
}

if (btnShowFailedLinksDetail) btnShowFailedLinksDetail.addEventListener('click', openFailedLinksModal);
if (btnCloseFailedLinksModal) btnCloseFailedLinksModal.addEventListener('click', closeFailedLinksModal);
if (btnDismissFailedModal) btnDismissFailedModal.addEventListener('click', closeFailedLinksModal);
if (modalFailedLinksDetail) {
  modalFailedLinksDetail.addEventListener('click', (e) => {
    if (e.target === modalFailedLinksDetail) closeFailedLinksModal();
  });
}
