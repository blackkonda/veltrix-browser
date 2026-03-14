const INTERNAL_HOME_URL = new URL('./home.html', window.location.href).toString();
const INTERNAL_SETTINGS_URL = new URL('./settings.html', window.location.href).toString();
const INTERNAL_HISTORY_URL = new URL('./history.html', window.location.href).toString();
const LOW_POWER_DEVICE = (navigator.hardwareConcurrency ?? 4) <= 4 || (navigator.deviceMemory ?? 8) <= 4;
const PARTITION_BLOCKED_FALLBACK = 'persist:svoi-browser-blocked';
const PARTITION_OPEN_FALLBACK = 'persist:svoi-browser-open';

const SEARCH_ENGINES = {
  duckduckgo: 'https://duckduckgo.com/?q=',
  google: 'https://www.google.com/search?q=',
  yandex: 'https://yandex.ru/search/?text='
};

const state = {
  tabs: [],
  activeTabId: null,
  counter: 0,
  adblockEnabled: true,
  whitelist: new Set(),
  blockedPartition: PARTITION_BLOCKED_FALLBACK,
  openPartition: PARTITION_OPEN_FALLBACK,
  isHtmlFullscreen: false,
  isLowPower: false,
  settings: {
    homePage: 'internal',
    searchEngine: 'duckduckgo',
    tabSleepSeconds: 45,
    optimizationMode: 'auto',
    restoreTabs: true
  }
};

const elements = {
  tabs: document.getElementById('tabs'),
  newTab: document.getElementById('new-tab'),
  back: document.getElementById('back'),
  forward: document.getElementById('forward'),
  reload: document.getElementById('reload'),
  home: document.getElementById('home'),
  addressForm: document.getElementById('address-form'),
  address: document.getElementById('address'),
  focusAddress: document.getElementById('focus-address'),
  adblockToggle: document.getElementById('adblock-toggle'),
  whitelistToggle: document.getElementById('whitelist-toggle'),
  settingsToggle: document.getElementById('settings-toggle'),
  historyToggle: document.getElementById('history-toggle'),
  hamburgerMenu: document.getElementById('hamburger-menu'),
  hamburgerDropdown: document.getElementById('hamburger-dropdown'),
  whitelistPanel: document.getElementById('whitelist-panel'),
  currentHost: document.getElementById('current-host'),
  toggleCurrentSite: document.getElementById('toggle-current-site'),
  whitelistItems: document.getElementById('whitelist-items'),
  webviews: document.getElementById('webviews'),
  minimize: document.getElementById('minimize'),
  maximize: document.getElementById('maximize'),
  close: document.getElementById('close'),
  ctxMenu: document.getElementById('ctx-menu'),
  updateOverlay: document.getElementById('update-overlay'),
  updateTitle: document.getElementById('update-title'),
  updateBody: document.getElementById('update-body'),
  updateProgressWrap: document.getElementById('update-progress-wrap'),
  updateProgressFill: document.getElementById('update-progress-fill'),
  updateProgressLabel: document.getElementById('update-progress-label'),
  updateBtnPrimary: document.getElementById('update-btn-primary'),
  updateBtnDismiss: document.getElementById('update-btn-dismiss')
};

function applyOptimizationMode() {
  const mode = state.settings.optimizationMode;
  let enabled;

  if (mode === 'low-power') {
    enabled = true;
  } else if (mode === 'normal') {
    enabled = false;
  } else {
    // auto: предпочитаем данные main-процесса, fallback на navigator
    enabled = state.settings.effectiveLowPower ?? LOW_POWER_DEVICE;
  }

  document.body.classList.toggle('low-power', enabled);
  state.isLowPower = enabled;
}

applyOptimizationMode();

// ── Контекстное меню ───────────────────────────────────────────────────────────────

const ctxState = {
  params: null,
  webview: null
};

function hideContextMenu() {
  elements.ctxMenu.classList.add('hidden');
  ctxState.params = null;
  ctxState.webview = null;

  // Убираем backdrop
  const backdrop = document.getElementById('ctx-backdrop');
  if (backdrop) backdrop.remove();
}

function buildMenuItems(params, webview) {
  const list = [];

  const item = (label, icon, action, disabled = false) => list.push({ label, icon, action, disabled });
  const sep = () => { if (list.length > 0 && list.at(-1) !== null) list.push(null); };
  const { linkURL, srcURL, selectionText, mediaType, isEditable, editFlags, canGoBack, canGoForward } = params;

  // Ссылка
  if (linkURL) {
    item('Открыть в новой вкладке', '⧉', () => createTab(linkURL));
    item('Открыть в фоновой вкладке', '⊕', () => createTab(linkURL, { activate: false }));
    item('Копировать ссылку', '⎘', () => window.nativeBridge.writeClipboard(linkURL));
    sep();
  }

  // Изображение
  if (mediaType === 'image' && srcURL) {
    item('Открыть изображение в новой вкладке', '⛶', () => createTab(srcURL));
    item('Сохранить изображение', '↓', () => window.nativeBridge.downloadUrl(srcURL, webview.getWebContentsId()));
    item('Копировать ссылку на изображение', '⎘', () => window.nativeBridge.writeClipboard(srcURL));
    sep();
  }

  // Видео/Аудио
  if ((mediaType === 'video' || mediaType === 'audio') && srcURL) {
    const label = mediaType === 'video' ? 'видео' : 'аудио';
    item(`Сохранить ${label}`, '↓', () => window.nativeBridge.downloadUrl(srcURL, webview.getWebContentsId()));
    item('Копировать ссылку на медиа', '⎘', () => window.nativeBridge.writeClipboard(srcURL));
    sep();
  }

  // Выделенный текст
  if (selectionText && !isEditable) {
    item('Копировать', '⎘', () => webview.copy(), !(editFlags?.canCopy ?? true));
    const short = selectionText.length > 22 ? selectionText.slice(0, 22) + '…' : selectionText;
    item(`Найти: «${short}»`, '○', () => {
      const prefix = SEARCH_ENGINES[state.settings.searchEngine] || SEARCH_ENGINES.duckduckgo;
      createTab(prefix + encodeURIComponent(selectionText));
    });
    sep();
  }

  // Редактируемое поле
  if (isEditable) {
    item('Вырезать', '✂', () => webview.cut(), !(editFlags?.canCut ?? false));
    item('Копировать', '⎘', () => webview.copy(), !(editFlags?.canCopy ?? false));
    item('Вставить', '⎗', () => webview.paste(), !(editFlags?.canPaste ?? false));
    item('Выделить всё', '▐', () => webview.selectAll());
    sep();
  }

  // Навигация
  item('Назад', '←', () => webview.goBack(), !canGoBack);
  item('Вперёд', '→', () => webview.goForward(), !canGoForward);
  item('Обновить', '↻', () => webview.reload());
  sep();

  // Страница
  item('Исходный код', '<∕>', () => createTab('view-source:' + webview.getURL()));
  item('Инструменты разработчика', '⚒', () => window.nativeBridge.openDevTools(webview.getWebContentsId()));

  return list;
}

function showContextMenu(params, webview) {
  const items = buildMenuItems(params, webview);
  const menu = elements.ctxMenu;

  menu.innerHTML = '';

  for (const it of items) {
    if (it === null) {
      const sep = document.createElement('div');
      sep.className = 'ctx-sep';
      menu.appendChild(sep);
      continue;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ctx-item';
    btn.disabled = Boolean(it.disabled);
    btn.innerHTML = `<span class="ctx-icon">${it.icon}</span><span class="ctx-label">${it.label}</span>`;
    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      hideContextMenu();
      it.action();
    });
    menu.appendChild(btn);
  }

  menu.classList.remove('hidden');

  // Невидимый backdrop для закрытия меню при клике в любом месте (включая webview)
  let backdrop = document.getElementById('ctx-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'ctx-backdrop';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:8999;background:transparent;';
    backdrop.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      hideContextMenu();
    });
    backdrop.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      hideContextMenu();
    });
  }
  document.body.insertBefore(backdrop, menu);

  // Позиционирование относительно вебвью
  const rect = webview.getBoundingClientRect();
  const rawX = rect.left + params.x;
  const rawY = rect.top + params.y;

  menu.style.left = '0';
  menu.style.top = '0';
  menu.style.visibility = 'hidden';
  // Принудительный reflow чтобы получить размеры
  const mw = menu.offsetWidth;
  const mh = menu.offsetHeight;
  menu.style.visibility = '';

  let x = rawX;
  let y = rawY;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (x + mw > vw - 8) x = vw - mw - 8;
  if (y + mh > vh - 8) y = vh - mh - 8;
  if (x < 8) x = 8;
  if (y < 8) y = 8;

  menu.style.left = `${Math.round(x)}px`;
  menu.style.top = `${Math.round(y)}px`;
}

// ── Диалог обновлений ─────────────────────────────────────────────────────────────

let updatePhase = 'idle'; // idle | available | downloading | downloaded

function showUpdateDialog(title, body, primaryLabel, showProgress) {
  elements.updateTitle.textContent = title;
  elements.updateBody.textContent = body;

  if (primaryLabel) {
    elements.updateBtnPrimary.textContent = primaryLabel;
    elements.updateBtnPrimary.classList.remove('hidden');
  } else {
    elements.updateBtnPrimary.classList.add('hidden');
  }

  elements.updateProgressWrap.classList.toggle('hidden', !showProgress);
  elements.updateOverlay.classList.remove('hidden');
}

function hideUpdateDialog() {
  elements.updateOverlay.classList.add('hidden');
}

function normalizeInput(value) {
  const input = value.trim();

  if (!input) {
    return getHomeUrl();
  }

  if (input.toLowerCase() === 'about:settings') {
    return INTERNAL_SETTINGS_URL;
  }

  if (input.toLowerCase() === 'about:history') {
    return INTERNAL_HISTORY_URL;
  }

  if (/^file:/i.test(input) || /^https?:\/\//i.test(input)) {
    return input;
  }

  if (/^[\w.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(input)) {
    return `https://${input}`;
  }

  return `${getSearchEnginePrefix()}${encodeURIComponent(input)}`;
}

function normalizeHomePageValue(value) {
  const input = String(value ?? '').trim();

  if (!input || input === 'internal') {
    return 'internal';
  }

  try {
    const normalized = input.includes('://') ? input : `https://${input}`;
    const url = new URL(normalized);

    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'file:') {
      return url.toString();
    }

    return 'internal';
  } catch {
    return 'internal';
  }
}

function getHomeUrl() {
  return state.settings.homePage === 'internal' ? INTERNAL_HOME_URL : state.settings.homePage;
}

function getSearchEnginePrefix() {
  return SEARCH_ENGINES[state.settings.searchEngine] || SEARCH_ENGINES.duckduckgo;
}

function applyBrowserSettingsSnapshot(snapshot) {
  if (!snapshot) {
    return;
  }

  state.settings.homePage = normalizeHomePageValue(snapshot.homePage);
  state.settings.searchEngine = snapshot.searchEngine in SEARCH_ENGINES ? snapshot.searchEngine : 'duckduckgo';

  const parsedSleep = Number(snapshot.tabSleepSeconds);
  state.settings.tabSleepSeconds = Number.isFinite(parsedSleep)
    ? Math.min(600, Math.max(15, Math.round(parsedSleep)))
    : 45;

  const optimizationMode = String(snapshot.optimizationMode ?? '').trim().toLowerCase();
  state.settings.optimizationMode =
    optimizationMode === 'low-power' || optimizationMode === 'normal'
      ? optimizationMode
      : 'auto';

  if (typeof snapshot.restoreTabs === 'boolean') {
    state.settings.restoreTabs = snapshot.restoreTabs;
  }

  // Сохраняем данные от main-процесса (они точнее navigator)
  if (typeof snapshot.effectiveLowPower === 'boolean') {
    state.settings.effectiveLowPower = snapshot.effectiveLowPower;
  }

  applyOptimizationMode();
}

async function refreshBrowserSettings() {
  const snapshot = await window.browserSettings.get();
  applyBrowserSettingsSnapshot(snapshot);
}

function shortTitle(url, fallback = 'Новая вкладка') {
  try {
    const parsed = new URL(url);

    if (parsed.protocol === 'file:') {
      if (url === INTERNAL_SETTINGS_URL) {
        return '⚙ Настройки';
      }

      if (url === INTERNAL_HISTORY_URL) {
        return '📖 История';
      }

      return 'Домой';
    }

    return parsed.hostname.replace(/^www\./, '') || fallback;
  } catch {
    return fallback;
  }
}

function getActiveTab() {
  return state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;
}

function getActiveWebview() {
  return getActiveTab()?.webview ?? null;
}

function parseHost(value) {
  const input = String(value ?? '').trim();

  if (!input) {
    return '';
  }

  try {
    const normalized = input.includes('://') ? input : `https://${input}`;
    const host = new URL(normalized).hostname.replace(/^www\./, '').toLowerCase();

    if (!host || host.includes(' ')) {
      return '';
    }

    return host;
  } catch {
    return '';
  }
}

function isWhitelistedHost(host) {
  if (!host) {
    return false;
  }

  for (const allowed of state.whitelist) {
    if (host === allowed || host.endsWith(`.${allowed}`)) {
      return true;
    }
  }

  return false;
}

function choosePartitionForUrl(url) {
  if (!state.adblockEnabled) {
    return state.openPartition;
  }

  const host = parseHost(url);

  if (host && isWhitelistedHost(host)) {
    return state.openPartition;
  }

  return state.blockedPartition;
}

function applyAdblockSnapshot(snapshot) {
  if (!snapshot) {
    return;
  }

  state.adblockEnabled = Boolean(snapshot.enabled);
  state.whitelist = new Set(Array.isArray(snapshot.whitelist) ? snapshot.whitelist : []);
  state.blockedPartition = snapshot.blockedPartition || PARTITION_BLOCKED_FALLBACK;
  state.openPartition = snapshot.openPartition || PARTITION_OPEN_FALLBACK;
}

async function refreshAdblockState() {
  const snapshot = await window.adBlock.getState();
  applyAdblockSnapshot(snapshot);
}

function getActiveHost() {
  const activeTab = getActiveTab();
  return parseHost(activeTab?.displayUrl || activeTab?.url || '');
}

function renderWhitelistItems() {
  elements.whitelistItems.innerHTML = '';

  const hosts = [...state.whitelist].sort();

  if (hosts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'whitelist-empty';
    empty.textContent = 'Белый список пуст';
    elements.whitelistItems.appendChild(empty);
    return;
  }

  for (const host of hosts) {
    const item = document.createElement('div');
    item.className = 'whitelist-item';

    const label = document.createElement('span');
    label.textContent = host;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'tab-close';
    remove.dataset.removeWhitelist = host;
    remove.title = `Убрать ${host} из белого списка`;
    remove.textContent = '×';

    item.append(label, remove);
    elements.whitelistItems.appendChild(item);
  }
}

function updateAdblockControls() {
  elements.adblockToggle.innerHTML = `<span class="hamburger-item-icon">🛡</span> AdBlock: ${state.adblockEnabled ? 'On' : 'Off'}`;
  elements.adblockToggle.classList.toggle('is-off', !state.adblockEnabled);

  const host = getActiveHost();

  if (host) {
    const whitelisted = isWhitelistedHost(host);
    elements.currentHost.textContent = host;
    elements.toggleCurrentSite.textContent = whitelisted ? 'Убрать текущий сайт' : 'Добавить текущий сайт';
    elements.toggleCurrentSite.disabled = false;
  } else {
    elements.currentHost.textContent = 'Сайт не определён';
    elements.toggleCurrentSite.textContent = 'Добавить текущий сайт';
    elements.toggleCurrentSite.disabled = true;
  }

  renderWhitelistItems();
}

function closeAllPanels() {
  elements.whitelistPanel.classList.add('hidden');
}

function openOrSwitchSettingsTab() {
  const existing = state.tabs.find((tab) => tab.url === INTERNAL_SETTINGS_URL);

  if (existing) {
    switchTab(existing.id);
  } else {
    createTab(INTERNAL_SETTINGS_URL);
  }
}

function openOrSwitchHistoryTab() {
  const existing = state.tabs.find((tab) => tab.url === INTERNAL_HISTORY_URL);

  if (existing) {
    switchTab(existing.id);
  } else {
    createTab(INTERNAL_HISTORY_URL);
  }
}

function togglePanel(panel) {
  const shouldOpen = panel.classList.contains('hidden');
  closeAllPanels();

  if (shouldOpen) {
    panel.classList.remove('hidden');
  }
}

function applyHtmlFullscreenState(enabled) {
  state.isHtmlFullscreen = Boolean(enabled);
  document.body.classList.toggle('html-fullscreen', state.isHtmlFullscreen);
}

function clearWebview(tab) {
  tab.webview?.remove();
  tab.webview = null;
}

function retargetTabToPolicy(tab, targetUrl = tab.url) {
  const requiredPartition = choosePartitionForUrl(targetUrl);

  if (tab.partition === requiredPartition && tab.webview) {
    return;
  }

  clearHibernateTimer(tab);
  clearWebview(tab);

  tab.partition = requiredPartition;
  tab.url = targetUrl;
  tab.displayUrl = targetUrl;
  tab.isSuspended = false;
  createWebview(tab, targetUrl, requiredPartition);
}

function retargetAllTabsToPolicy() {
  for (const tab of state.tabs) {
    const requiredPartition = choosePartitionForUrl(tab.url);

    tab.partition = requiredPartition;

    if (!tab.webview) {
      continue;
    }

    if (tab.webview.getAttribute('partition') === requiredPartition) {
      continue;
    }

    clearWebview(tab);
    tab.isSuspended = false;
    createWebview(tab, tab.url, requiredPartition);
  }

  renderTabs();
}

function syncTabMediaState() {
  for (const tab of state.tabs) {
    if (!tab.webview) {
      continue;
    }

    tab.webview.setAudioMuted(tab.id !== state.activeTabId);
  }
}

// ── Debounce для renderTabs (сокращаем DOM-трэшинг) ────────────────────────
let _renderScheduled = false;

function scheduleRender() {
  if (_renderScheduled) return;
  _renderScheduled = true;
  requestAnimationFrame(() => {
    _renderScheduled = false;
    renderTabs();
  });
}

function updateWindowMaximizeButton(isMaximized, isFullscreen = state.isHtmlFullscreen) {
  const expanded = isMaximized || isFullscreen;
  elements.maximize.textContent = expanded ? '❐' : '□';
  elements.maximize.title = expanded ? 'Восстановить' : 'Развернуть';
}

function updateControls() {
  const activeTab = getActiveTab();
  const activeWebview = getActiveWebview();
  const canGoBack = activeWebview ? activeWebview.canGoBack() : false;
  const canGoForward = activeWebview ? activeWebview.canGoForward() : false;

  elements.back.disabled = !canGoBack;
  elements.forward.disabled = !canGoForward;
  elements.reload.disabled = !activeTab;
  elements.home.disabled = !activeTab;
  elements.address.value = activeTab?.displayUrl || '';
  updateAdblockControls();
}

function renderTabs() {
  elements.tabs.innerHTML = '';

  for (const tab of state.tabs) {
    const tabElement = document.createElement('div');
    tabElement.className = `tab${tab.id === state.activeTabId ? ' active' : ''}${tab.loading ? ' loading' : ''}${tab.isSuspended ? ' sleeping' : ''}`;
    tabElement.dataset.tabId = tab.id;
    tabElement.tabIndex = 0;
    tabElement.setAttribute('role', 'tab');
    tabElement.setAttribute('aria-selected', String(tab.id === state.activeTabId));

    const icon = document.createElement('span');
    icon.className = 'tab-icon';

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.isSuspended ? `💤 ${tab.title}` : tab.title;
    title.title = tab.isSuspended ? `${tab.title} · спящая вкладка` : tab.title;

    const closeButton = document.createElement('button');
    closeButton.className = 'tab-close';
    closeButton.type = 'button';
    closeButton.dataset.closeTab = tab.id;
    closeButton.textContent = '×';
    closeButton.title = 'Закрыть вкладку';

    tabElement.append(icon, title, closeButton);
    elements.tabs.appendChild(tabElement);
  }

  for (const tab of state.tabs) {
    if (!tab.webview) {
      continue;
    }

    tab.webview.classList.toggle('active', tab.id === state.activeTabId);
  }

  syncTabMediaState();
  updateControls();
}

function clearHibernateTimer(tab) {
  if (!tab?.hibernateTimer) {
    return;
  }

  clearTimeout(tab.hibernateTimer);
  tab.hibernateTimer = null;
}

function createWebview(tab, targetUrl = tab.url, partition = tab.partition) {
  const webview = document.createElement('webview');

  webview.src = targetUrl;
  webview.setAttribute('partition', partition);
  webview.setAttribute('allowpopups', '');
  webview.setAttribute('allowfullscreen', 'true');

  if (targetUrl === INTERNAL_SETTINGS_URL) {
    webview.setAttribute('preload', window.appPaths.settingsPreloadUrl);
  }

  if (targetUrl === INTERNAL_HISTORY_URL) {
    webview.setAttribute('preload', window.appPaths.historyPreloadUrl);
  }

  tab.partition = partition;
  tab.webview = webview;
  tab.isSuspended = false;
  elements.webviews.appendChild(webview);
  attachWebviewEvents(tab);

  return webview;
}

function hibernateTab(tabId) {
  const tab = state.tabs.find((item) => item.id === tabId);

  if (!tab || tab.id === state.activeTabId || !tab.webview || tab.loading) {
    return;
  }

  clearHibernateTimer(tab);
  tab.url = tab.webview.getURL() || tab.url;
  tab.displayUrl = tab.url;
  tab.webview.remove();
  tab.webview = null;
  tab.isSuspended = true;
  renderTabs();
}

function scheduleTabHibernation(tab) {
  clearHibernateTimer(tab);

  if (!tab || tab.id === state.activeTabId || !tab.webview) {
    return;
  }

  // В low-power: усыпляем значительно быстрее (max 15 сек)
  const sleepSec = state.isLowPower
    ? Math.min(state.settings.tabSleepSeconds, 15)
    : state.settings.tabSleepSeconds;

  tab.hibernateTimer = window.setTimeout(() => {
    hibernateTab(tab.id);
  }, sleepSec * 1000);
}

// Ограничиваем кол-во живых webview в low-power режиме
function enforceActiveTabLimit() {
  if (!state.isLowPower) return;

  const MAX_BACKGROUND = 3;
  const backgroundTabs = state.tabs.filter(
    (t) => t.webview && t.id !== state.activeTabId && !t.isSuspended
  );

  if (backgroundTabs.length <= MAX_BACKGROUND) return;

  // Усыпляем самые старые фоновые вкладки
  const excess = backgroundTabs.slice(0, backgroundTabs.length - MAX_BACKGROUND);
  for (const tab of excess) {
    hibernateTab(tab.id);
  }
}

function wakeTab(tab) {
  clearHibernateTimer(tab);

  if (!tab || tab.webview) {
    return;
  }

  tab.partition = choosePartitionForUrl(tab.url);
  createWebview(tab, tab.url, tab.partition);
}

function attachWebviewEvents(tab) {
  const { webview } = tab;

  const syncUrl = () => {
    tab.url = webview.getURL() || tab.url;
    tab.displayUrl = tab.url;

    if (tab.id === state.activeTabId) {
      updateControls();
    }
  };

  webview.addEventListener('did-start-loading', () => {
    tab.loading = true;
    clearHibernateTimer(tab);
    scheduleRender();
  });

  webview.addEventListener('did-stop-loading', () => {
    tab.loading = false;
    syncUrl();
    const requiredPartition = choosePartitionForUrl(tab.url);

    if (requiredPartition !== tab.partition) {
      retargetTabToPolicy(tab, tab.url);
      return;
    }

    scheduleTabHibernation(tab);
    scheduleRender();
  });

  webview.addEventListener('page-title-updated', (event) => {
    tab.title = event.title || shortTitle(tab.url);
    scheduleRender();
  });

  webview.addEventListener('did-navigate', (event) => {
    tab.url = event.url;
    tab.displayUrl = event.url;
    tab.title = shortTitle(event.url, tab.title);
    tab.isSuspended = false;
    scheduleRender();

    // Записываем в историю посещений
    if (event.url && !event.url.startsWith('file://') && !event.url.startsWith('about:')) {
      window.historyAPI.add({ url: event.url, title: tab.title }).catch(() => {});
    }
  });

  webview.addEventListener('did-navigate-in-page', (event) => {
    tab.url = event.url;
    tab.displayUrl = event.url;
    tab.isSuspended = false;
    scheduleRender();
  });

  webview.addEventListener('did-fail-load', (event) => {
    if (!event.isMainFrame) {
      return;
    }

    if (event.errorCode === -3) {
      return;
    }

    tab.loading = false;
    tab.title = 'Ошибка загрузки';
    scheduleTabHibernation(tab);
    scheduleRender();
  });

  webview.addEventListener('context-menu', (event) => {
    const params = event.params;

    if (!params) {
      return;
    }

    // Добавляем признаки навигации
    params.canGoBack = webview.canGoBack?.() ?? false;
    params.canGoForward = webview.canGoForward?.() ?? false;

    ctxState.params = params;
    ctxState.webview = webview;
    showContextMenu(params, webview);
  });
}

function switchTab(tabId) {
  const nextTab = state.tabs.find((tab) => tab.id === tabId);

  if (!nextTab) {
    return;
  }

  const previousTab = getActiveTab();

  if (previousTab && previousTab.id !== nextTab.id) {
    scheduleTabHibernation(previousTab);
  }

  state.activeTabId = tabId;

  if (nextTab.isSuspended) {
    wakeTab(nextTab);
  }

  clearHibernateTimer(nextTab);
  renderTabs();
  enforceActiveTabLimit();
}

function createTab(url = getHomeUrl(), options = {}) {
  const { activate = true } = options;
  const id = `tab-${++state.counter}`;
  const targetUrl = normalizeInput(url);
  const partition = choosePartitionForUrl(targetUrl);

  const tab = {
    id,
    title: shortTitle(targetUrl),
    url: targetUrl,
    displayUrl: targetUrl,
    partition,
    loading: false,
    webview: null,
    isSuspended: false,
    hibernateTimer: null
  };

  state.tabs.push(tab);

  if (!activate && state.isLowPower) {
    // В low-power: фоновые вкладки сразу создаются спящими (без webview)
    tab.isSuspended = true;
    renderTabs();
  } else {
    createWebview(tab, targetUrl, partition);

    if (activate) {
      switchTab(id);
    } else {
      scheduleTabHibernation(tab);
      renderTabs();
    }
  }

  return tab;
}

function closeTab(tabId) {
  const index = state.tabs.findIndex((tab) => tab.id === tabId);

  if (index === -1) {
    return;
  }

  const [tab] = state.tabs.splice(index, 1);
  clearHibernateTimer(tab);
  tab.webview?.remove();

  if (state.tabs.length === 0) {
    createTab(getHomeUrl());
    return;
  }

  if (state.activeTabId === tabId) {
    const fallbackTab = state.tabs[index] ?? state.tabs[index - 1] ?? state.tabs[0];
    state.activeTabId = fallbackTab.id;
  }

  renderTabs();
}

function navigateActive(input) {
  const activeTab = getActiveTab();

  if (!activeTab) {
    return;
  }

  const targetUrl = normalizeInput(input);
  const requiredPartition = choosePartitionForUrl(targetUrl);

  if (!activeTab.webview || activeTab.partition !== requiredPartition) {
    retargetTabToPolicy(activeTab, targetUrl);
    renderTabs();
    return;
  }

  const activeWebview = getActiveWebview();

  activeTab.url = targetUrl;
  activeTab.displayUrl = targetUrl;
  activeTab.isSuspended = false;
  activeWebview.loadURL(targetUrl);
  renderTabs();
}

function cycleTab(direction) {
  if (state.tabs.length < 2) {
    return;
  }

  const currentIndex = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
  const nextIndex = (currentIndex + direction + state.tabs.length) % state.tabs.length;
  switchTab(state.tabs[nextIndex].id);
}

function registerEvents() {
  elements.newTab.addEventListener('click', () => createTab(getHomeUrl()));
  elements.back.addEventListener('click', () => getActiveWebview()?.goBack());
  elements.forward.addEventListener('click', () => getActiveWebview()?.goForward());
  elements.reload.addEventListener('click', () => getActiveWebview()?.reload());
  elements.home.addEventListener('click', () => navigateActive(getHomeUrl()));
  elements.focusAddress.addEventListener('click', () => {
    elements.address.focus();
    elements.address.select();
  });

  elements.adblockToggle.addEventListener('click', async () => {
    const snapshot = await window.adBlock.setEnabled(!state.adblockEnabled);
    applyAdblockSnapshot(snapshot);
    retargetAllTabsToPolicy();
  });

  elements.whitelistToggle.addEventListener('click', () => {
    togglePanel(elements.whitelistPanel);
    updateAdblockControls();
  });

  elements.settingsToggle.addEventListener('click', () => {
    openOrSwitchSettingsTab();
  });

  elements.historyToggle.addEventListener('click', () => {
    openOrSwitchHistoryTab();
  });

  elements.toggleCurrentSite.addEventListener('click', async () => {
    const host = getActiveHost();

    if (!host) {
      return;
    }

    const whitelisted = isWhitelistedHost(host);
    const snapshot = whitelisted
      ? await window.adBlock.removeWhitelist(host)
      : await window.adBlock.addWhitelist(host);

    applyAdblockSnapshot(snapshot);
    retargetAllTabsToPolicy();
  });

  elements.whitelistItems.addEventListener('click', async (event) => {
    const removeButton = event.target.closest('[data-remove-whitelist]');

    if (!removeButton) {
      return;
    }

    const host = removeButton.dataset.removeWhitelist;
    const snapshot = await window.adBlock.removeWhitelist(host);
    applyAdblockSnapshot(snapshot);
    retargetAllTabsToPolicy();
  });

  // ── Гамбургер-меню ──────────────────────────────────────────────────
  elements.hamburgerMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    elements.hamburgerDropdown.classList.toggle('hidden');
  });

  // Закрываем гамбургер при клике по любому пункту меню
  elements.hamburgerDropdown.addEventListener('click', () => {
    // Небольшая задержка, чтобы обработчик кнопки успел сработать
    setTimeout(() => elements.hamburgerDropdown.classList.add('hidden'), 80);
  });

  document.addEventListener('click', (event) => {
    const insideHamburger = event.target.closest('#hamburger-menu') || event.target.closest('#hamburger-dropdown');
    if (!insideHamburger) {
      elements.hamburgerDropdown.classList.add('hidden');
    }

    const insideWhitelist = event.target.closest('#whitelist-panel') || event.target.closest('#whitelist-toggle');

    if (insideWhitelist) {
      return;
    }

    closeAllPanels();
  });

  elements.addressForm.addEventListener('submit', (event) => {
    event.preventDefault();
    navigateActive(elements.address.value);
  });

  elements.tabs.addEventListener('click', (event) => {
    const closeTarget = event.target.closest('[data-close-tab]');

    if (closeTarget) {
      closeTab(closeTarget.dataset.closeTab);
      return;
    }

    const tabTarget = event.target.closest('[data-tab-id]');

    if (tabTarget) {
      switchTab(tabTarget.dataset.tabId);
    }
  });

  elements.tabs.addEventListener('keydown', (event) => {
    const tabTarget = event.target.closest('[data-tab-id]');

    if (!tabTarget) {
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      switchTab(tabTarget.dataset.tabId);
    }
  });

  elements.minimize.addEventListener('click', () => window.desktopWindow.minimize());
  elements.maximize.addEventListener('click', () => window.desktopWindow.toggleMaximize());
  elements.close.addEventListener('click', () => window.desktopWindow.close());

  window.desktopWindow.onMaximizedChanged(updateWindowMaximizeButton);
  window.desktopWindow.onOpenInNewTab((url) => createTab(url));
  window.desktopWindow.onHtmlFullscreenChanged((enabled) => {
    applyHtmlFullscreenState(enabled);
    updateWindowMaximizeButton(false, enabled);
  });

  document.addEventListener('visibilitychange', () => {
    const activeTab = getActiveTab();

    if (!activeTab) {
      return;
    }

    if (document.hidden) {
      // В low-power: при сворачивании сразу усыпляем все фоновые вкладки
      if (state.isLowPower) {
        for (const tab of state.tabs) {
          if (tab.id !== state.activeTabId && tab.webview && !tab.isSuspended) {
            hibernateTab(tab.id);
          }
        }
      }

      scheduleTabHibernation(activeTab);
      return;
    }

    clearHibernateTimer(activeTab);
  });

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.key === ',') {
      event.preventDefault();
      openOrSwitchSettingsTab();
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'h') {
      event.preventDefault();
      openOrSwitchHistoryTab();
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      elements.address.focus();
      elements.address.select();
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 't') {
      event.preventDefault();
      createTab(getHomeUrl());
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'w') {
      event.preventDefault();
      closeTab(state.activeTabId);
      return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      getActiveWebview()?.reload();
      return;
    }

    if (event.key === 'F11') {
      event.preventDefault();
      window.desktopWindow.toggleFullScreen();
      return;
    }

    if (event.ctrlKey && event.key === 'Tab') {
      event.preventDefault();
      cycleTab(event.shiftKey ? -1 : 1);
      return;
    }

    if (event.altKey && event.key === 'ArrowLeft') {
      event.preventDefault();
      getActiveWebview()?.goBack();
      return;
    }

    if (event.altKey && event.key === 'ArrowRight') {
      event.preventDefault();
      getActiveWebview()?.goForward();
      return;
    }

    if (event.key === 'Escape') {
      closeAllPanels();
    }
  });

  window.adBlock.onChanged((snapshot) => {
    applyAdblockSnapshot(snapshot);
    retargetAllTabsToPolicy();
    updateAdblockControls();
  });

  window.browserSettings.onChanged((snapshot) => {
    applyBrowserSettingsSnapshot(snapshot);
  });

  // Обновления
  window.updater.onAvailable((info) => {
    updatePhase = 'available';
    showUpdateDialog(
      'Новая версия!',
      `Версия ${info.version} готова к загрузке. Установить сейчас?`,
      'Скачать и установить',
      false
    );
  });

  window.updater.onProgress((progress) => {
    if (updatePhase !== 'downloading') {
      updatePhase = 'downloading';
      showUpdateDialog('Загрузка обновления...', 'Пожалуйста подождите, загружаем новую версию.', null, true);
    }

    const pct = Math.round(progress.percent ?? 0);
    elements.updateProgressFill.style.width = `${pct}%`;
    elements.updateProgressLabel.textContent = `${pct}%`;
  });

  window.updater.onDownloaded((info) => {
    updatePhase = 'downloaded';
    showUpdateDialog(
      'Готово к установке',
      `Версия ${info.version} загружена. Перезапустить браузер для установки?`,
      'Перезапустить и установить',
      false
    );
  });

  window.updater.onError((msg) => {
    updatePhase = 'idle';
    // Ошибки обновления не беспокоят пользователя при авто-проверке
    console.warn('Ошибка обновления:', msg);
  });

  elements.updateBtnPrimary.addEventListener('click', () => {
    if (updatePhase === 'available') {
      updatePhase = 'downloading';
      window.updater.startDownload();
      showUpdateDialog('Загрузка обновления...', 'Пожалуйста подождите, загружаем новую версию.', null, true);
    } else if (updatePhase === 'downloaded') {
      window.updater.installNow();
    }
  });

  elements.updateBtnDismiss.addEventListener('click', hideUpdateDialog);

  // Скрытие контекстного меню при клике вне его
  document.addEventListener('mousedown', (event) => {
    if (!elements.ctxMenu.classList.contains('hidden')) {
      if (!elements.ctxMenu.contains(event.target)) {
        hideContextMenu();
      }
    }
  });

  // Скрытие при Escape
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !elements.ctxMenu.classList.contains('hidden')) {
      hideContextMenu();
    }
  }, { capture: true });
}

// Сохранение текущих вкладок для восстановления при перезапуске
function saveSessionTabs() {
  const tabsData = state.tabs
    .map((tab) => ({
      url: tab.webview ? (tab.webview.getURL() || tab.url) : tab.url,
      title: tab.title
    }))
    .filter((t) => t.url && !t.url.startsWith('file://') && !t.url.startsWith('about:'));

  window.sessionTabs.save(tabsData).catch(() => {});
}

// Автосохранение сессии каждые 30 секунд и при закрытии окна
let _sessionSaveTimer = null;

function startSessionAutoSave() {
  _sessionSaveTimer = setInterval(saveSessionTabs, 30000);
  window.addEventListener('beforeunload', saveSessionTabs);
}

async function init() {
  await refreshAdblockState();
  await refreshBrowserSettings();
  registerEvents();
  updateWindowMaximizeButton(
    await window.desktopWindow.isMaximized(),
    await window.desktopWindow.isFullScreen()
  );

  // Восстановление вкладок сессии
  let restored = false;

  if (state.settings.restoreTabs) {
    try {
      const savedTabs = await window.sessionTabs.get();

      if (savedTabs.length > 0) {
        for (let i = 0; i < savedTabs.length; i++) {
          createTab(savedTabs[i].url, { activate: i === 0 });
        }
        restored = true;
      }
    } catch (err) {
      console.warn('Не удалось восстановить вкладки:', err);
    }
  }

  if (!restored) {
    createTab(getHomeUrl());
  }

  startSessionAutoSave();
}

init();
