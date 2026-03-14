/**
 * Renderer-скрипт для страницы настроек (settings.html).
 * Управляет загрузкой и сохранением настроек браузера,
 * а также управлением AdBlock и белым списком.
 */

'use strict';

const VALID_ENGINES = ['duckduckgo', 'google', 'yandex'];

const els = {
  homeUrl: document.getElementById('home-url'),
  searchEngine: document.getElementById('search-engine'),
  sleepTime: document.getElementById('sleep-time'),
  optimizationMode: document.getElementById('optimization-mode'),
  hardwareInfo: document.getElementById('hardware-info'),
  restartNotice: document.getElementById('restart-notice'),
  restoreTabsEnabled: document.getElementById('restore-tabs-enabled'),
  restoreTabsRow: document.getElementById('restore-tabs-row'),
  saveGeneral: document.getElementById('save-general'),
  resetGeneral: document.getElementById('reset-general'),
  adblockEnabled: document.getElementById('adblock-enabled'),
  adblockRow: document.getElementById('adblock-row'),
  whitelistInput: document.getElementById('whitelist-input'),
  whitelistAddBtn: document.getElementById('whitelist-add-btn'),
  whitelistList: document.getElementById('whitelist-list'),
  cacheSizeInfo: document.getElementById('cache-size-info'),
  clearCacheBtn: document.getElementById('clear-cache-btn'),
  clearCacheStorageBtn: document.getElementById('clear-cache-storage-btn'),
  clearAllDataBtn: document.getElementById('clear-all-data-btn'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),
  toast: document.getElementById('toast'),
  appVersion: document.getElementById('app-version'),
  checkUpdatesBtn: document.getElementById('check-updates-btn'),
  updStatus: document.getElementById('upd-status'),
  updProgressBar: document.getElementById('upd-progress-bar'),
  updProgressFill: document.getElementById('upd-progress-fill')
};

let toastTimer = null;

// ── Toast уведомления ────────────────────────────────────────────────────────

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('visible'), 2600);
}

// ── Нормализация ─────────────────────────────────────────────────────────────

function normalizeHomeUrl(value) {
  const v = String(value ?? '').trim();

  if (!v || v.toLowerCase() === 'internal') {
    return 'internal';
  }

  try {
    const normalized = v.includes('://') ? v : `https://${v}`;
    const url = new URL(normalized);

    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'file:') {
      return url.toString();
    }

    return 'internal';
  } catch {
    return 'internal';
  }
}

// ── Загрузка данных ───────────────────────────────────────────────────────────

async function loadGeneralSettings() {
  const snapshot = await window.browserSettings.get();

  els.homeUrl.value = snapshot.homePage === 'internal' ? '' : (snapshot.homePage ?? '');
  els.searchEngine.value = VALID_ENGINES.includes(snapshot.searchEngine)
    ? snapshot.searchEngine
    : 'duckduckgo';
  els.sleepTime.value = String(snapshot.tabSleepSeconds ?? 45);
  els.optimizationMode.value = ['auto', 'low-power', 'normal'].includes(snapshot.optimizationMode)
    ? snapshot.optimizationMode
    : 'auto';

  // Восстановление вкладок
  els.restoreTabsEnabled.checked = snapshot.restoreTabs !== false;
  updateRestoreTabsRowStyle(els.restoreTabsEnabled.checked);

  // Показываем информацию о железе
  try {
    const info = await window.optimization.getInfo();
    const hw = info.hardwareInfo ?? {};
    const modeLabel = info.effectiveLowPower ? 'Энергосбережение' : 'Обычный';
    const hwLowEnd = info.hardwareIsLowEnd ? 'да — слабое' : 'нет — достаточное';
    els.hardwareInfo.innerHTML =
      `<b>Процессор:</b> ${hw.cpuModel} (${hw.cpuThreads} пот., ~${hw.cpuSpeedMHz} МГц)<br>` +
      `<b>RAM:</b> ${hw.ramGB} ГБ<br>` +
      `<b>Слабое железо:</b> ${hwLowEnd}<br>` +
      `<b>Текущий режим:</b> ${modeLabel}`;
  } catch {
    els.hardwareInfo.textContent = 'Не удалось получить информацию о железе';
  }

  // Сохраняем начальный режим для отслеживания изменений
  els.optimizationMode._initialValue = els.optimizationMode.value;
  els.optimizationMode.addEventListener('change', () => {
    const changed = els.optimizationMode.value !== els.optimizationMode._initialValue;
    els.restartNotice.style.display = changed ? 'block' : 'none';
  });
}

async function loadAdblockSettings() {
  const snapshot = await window.adBlock.getState();

  els.adblockEnabled.checked = Boolean(snapshot.enabled);
  updateAdblockRowStyle(Boolean(snapshot.enabled));
  renderWhitelist(snapshot.whitelist ?? []);
}

// ── Отрисовка белого списка ──────────────────────────────────────────────────

function renderWhitelist(hosts) {
  els.whitelistList.innerHTML = '';

  if (!Array.isArray(hosts) || hosts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'whitelist-empty';
    empty.textContent = 'Белый список пуст';
    els.whitelistList.appendChild(empty);
    return;
  }

  for (const host of [...hosts].sort()) {
    const item = document.createElement('div');
    item.className = 'whitelist-item';

    const span = document.createElement('span');
    span.textContent = host;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.removeHost = host;
    btn.title = `Убрать ${host} из белого списка`;
    btn.textContent = '×';

    item.append(span, btn);
    els.whitelistList.appendChild(item);
  }
}

function updateAdblockRowStyle(enabled) {
  els.adblockRow.classList.toggle('active', enabled);
}

function updateRestoreTabsRowStyle(enabled) {
  els.restoreTabsRow.classList.toggle('active', enabled);
}

// ── Кэш ──────────────────────────────────────────────────────────────────────

function formatBytes(bytes) {
  if (bytes === 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(1) + ' ' + units[i];
}

async function refreshCacheSize() {
  try {
    const sizes = await window.cacheAPI.getSize();
    els.cacheSizeInfo.textContent = `Общий размер: ${formatBytes(sizes.total)}`;
  } catch {
    els.cacheSizeInfo.textContent = 'Не удалось определить размер кэша';
  }
}

// ── Добавление в белый список ────────────────────────────────────────────────

async function addToWhitelist() {
  const value = els.whitelistInput.value.trim();

  if (!value) {
    return;
  }

  const snapshot = await window.adBlock.addWhitelist(value);
  renderWhitelist(snapshot.whitelist ?? []);
  els.whitelistInput.value = '';
  showToast(`✓ ${value} добавлен в белый список`);
}

// ── Инициализация ─────────────────────────────────────────────────────────────

async function init() {
  try {
    await Promise.all([loadGeneralSettings(), loadAdblockSettings()]);
  } catch (error) {
    console.error('Ошибка загрузки настроек:', error);
  }

  // Динамическая версия
  try {
    const version = await window.updater.getVersion();
    if (els.appVersion) els.appVersion.textContent = version;
  } catch {}

  // Сохранить общие настройки
  els.saveGeneral.addEventListener('click', async () => {
    const rawHome = els.homeUrl.value.trim();
    const cleanHome = rawHome === '' ? 'internal' : normalizeHomeUrl(rawHome);

    try {
      const snapshot = await window.browserSettings.update({
        homePage: cleanHome,
        searchEngine: els.searchEngine.value,
        tabSleepSeconds: Number(els.sleepTime.value),
        optimizationMode: els.optimizationMode.value,
        restoreTabs: els.restoreTabsEnabled.checked
      });

      els.homeUrl.value = snapshot.homePage === 'internal' ? '' : snapshot.homePage;
      els.searchEngine.value = snapshot.searchEngine;
      els.sleepTime.value = String(snapshot.tabSleepSeconds);
      els.optimizationMode.value = snapshot.optimizationMode ?? 'auto';
      els.restoreTabsEnabled.checked = snapshot.restoreTabs !== false;

      showToast('✓ Настройки сохранены');
    } catch (error) {
      console.error('Ошибка сохранения настроек:', error);
      showToast('✗ Не удалось сохранить');
    }
  });

  // Сбросить общие настройки
  els.resetGeneral.addEventListener('click', async () => {
    try {
      const snapshot = await window.browserSettings.update({
        homePage: 'internal',
        searchEngine: 'duckduckgo',
        tabSleepSeconds: 45,
        optimizationMode: 'auto',
        restoreTabs: true
      });

      els.homeUrl.value = snapshot.homePage === 'internal' ? '' : snapshot.homePage;
      els.searchEngine.value = snapshot.searchEngine;
      els.sleepTime.value = String(snapshot.tabSleepSeconds);
      els.optimizationMode.value = snapshot.optimizationMode ?? 'auto';
      els.restoreTabsEnabled.checked = snapshot.restoreTabs !== false;
      updateRestoreTabsRowStyle(els.restoreTabsEnabled.checked);

      showToast('↺ Настройки сброшены');
    } catch (error) {
      console.error('Ошибка сброса настроек:', error);
    }
  });

  // Переключить AdBlock
  els.adblockEnabled.addEventListener('change', async () => {
    const enabled = els.adblockEnabled.checked;

    try {
      await window.adBlock.setEnabled(enabled);
      updateAdblockRowStyle(enabled);
      showToast(enabled ? '✓ AdBlock включён' : '✗ AdBlock выключен');
    } catch (error) {
      console.error('Ошибка переключения AdBlock:', error);
      // Откатываем UI при ошибке
      els.adblockEnabled.checked = !enabled;
      updateAdblockRowStyle(!enabled);
    }
  });

  // Добавить в белый список
  els.whitelistAddBtn.addEventListener('click', addToWhitelist);
  els.whitelistInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      addToWhitelist();
    }
  });

  // Удалить из белого списка
  els.whitelistList.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-remove-host]');

    if (!btn) {
      return;
    }

    const host = btn.dataset.removeHost;

    try {
      const snapshot = await window.adBlock.removeWhitelist(host);
      renderWhitelist(snapshot.whitelist ?? []);
      showToast(`✓ ${host} удалён из белого списка`);
    } catch (error) {
      console.error('Ошибка удаления из белого списка:', error);
    }
  });

  // Переключить восстановление вкладок (мгновенное сохранение)
  els.restoreTabsEnabled.addEventListener('change', async () => {
    const enabled = els.restoreTabsEnabled.checked;
    try {
      await window.browserSettings.update({ restoreTabs: enabled });
      updateRestoreTabsRowStyle(enabled);
      showToast(enabled ? '✓ Восстановление вкладок включено' : '✗ Восстановление вкладок выключено');
    } catch (error) {
      console.error('Ошибка переключения восстановления вкладок:', error);
      els.restoreTabsEnabled.checked = !enabled;
      updateRestoreTabsRowStyle(!enabled);
    }
  });

  // ── Кэш и данные ──────────────────────────────────────────────────────────

  refreshCacheSize();

  els.clearCacheBtn.addEventListener('click', async () => {
    els.clearCacheBtn.disabled = true;
    els.clearCacheBtn.textContent = 'Очищаем...';
    try {
      await window.cacheAPI.clear({});
      showToast('✓ Кэш очищен');
      await refreshCacheSize();
    } catch {
      showToast('✗ Не удалось очистить кэш');
    } finally {
      els.clearCacheBtn.disabled = false;
      els.clearCacheBtn.textContent = 'Очистить кэш';
    }
  });

  els.clearCacheStorageBtn.addEventListener('click', async () => {
    els.clearCacheStorageBtn.disabled = true;
    els.clearCacheStorageBtn.textContent = 'Очищаем...';
    try {
      await window.cacheAPI.clear({ clearStorage: true });
      showToast('✓ Кэш и хранилище очищены');
      await refreshCacheSize();
    } catch {
      showToast('✗ Не удалось очистить');
    } finally {
      els.clearCacheStorageBtn.disabled = false;
      els.clearCacheStorageBtn.textContent = 'Кэш + хранилище';
    }
  });

  els.clearAllDataBtn.addEventListener('click', async () => {
    if (!confirm('Удалить кэш, хранилище и все cookies? Вы будете разлогинены со всех сайтов.')) return;
    els.clearAllDataBtn.disabled = true;
    els.clearAllDataBtn.textContent = 'Очищаем...';
    try {
      await window.cacheAPI.clear({ clearStorage: true, clearCookies: true });
      showToast('✓ Все данные очищены');
      await refreshCacheSize();
    } catch {
      showToast('✗ Не удалось очистить');
    } finally {
      els.clearAllDataBtn.disabled = false;
      els.clearAllDataBtn.textContent = 'Очистить всё (включая cookies)';
    }
  });

  els.clearHistoryBtn.addEventListener('click', async () => {
    if (!confirm('Очистить всю историю посещений?')) return;
    els.clearHistoryBtn.disabled = true;
    try {
      await window.historyAPI.clear();
      showToast('✓ История посещений очищена');
    } catch {
      showToast('✗ Не удалось очистить историю');
    } finally {
      els.clearHistoryBtn.disabled = false;
    }
  });

  // ── Обновления ─────────────────────────────────────────────────────────────

  let updPhase = 'idle';

  function setUpdStatus(msg, color = '') {
    if (els.updStatus) {
      els.updStatus.textContent = msg;
      els.updStatus.style.color = color;
    }
  }

  function setUpdProgress(pct) {
    if (els.updProgressBar) els.updProgressBar.classList.toggle('visible', pct > 0);
    if (els.updProgressFill) els.updProgressFill.style.width = `${pct}%`;
  }

  // Слушаем события обновлений от главного процесса
  window.updater.onAvailable((info) => {
    updPhase = 'available';
    setUpdProgress(0);
    setUpdStatus(`Новая версия ${info.version} доступна!`);
    if (els.checkUpdatesBtn) {
      els.checkUpdatesBtn.textContent = 'Скачать';
      els.checkUpdatesBtn.disabled = false;
    }
  });

  window.updater.onProgress((progress) => {
    updPhase = 'downloading';
    const pct = Math.round(progress.percent ?? 0);
    setUpdProgress(pct);
    setUpdStatus(`Загрузка: ${pct}%`);
    if (els.checkUpdatesBtn) els.checkUpdatesBtn.disabled = true;
  });

  window.updater.onDownloaded((info) => {
    updPhase = 'downloaded';
    setUpdProgress(0);
    setUpdStatus(`Версия ${info.version} загружена.`);
    if (els.checkUpdatesBtn) {
      els.checkUpdatesBtn.textContent = 'Установить';
      els.checkUpdatesBtn.disabled = false;
    }
  });

  window.updater.onError((msg) => {
    updPhase = 'idle';
    setUpdProgress(0);
    setUpdStatus('Ошибка: ' + (msg ?? 'Не удалось проверить'));
    if (els.checkUpdatesBtn) {
      els.checkUpdatesBtn.textContent = 'Проверить';
      els.checkUpdatesBtn.disabled = false;
    }
  });

  if (els.checkUpdatesBtn) {
    els.checkUpdatesBtn.addEventListener('click', async () => {
      if (updPhase === 'available') {
        updPhase = 'downloading';
        setUpdStatus('Начинаем загрузку...');
        els.checkUpdatesBtn.disabled = true;
        window.updater.startDownload();
        return;
      }

      if (updPhase === 'downloaded') {
        window.updater.installNow();
        return;
      }

      // Проверка обновлений
      els.checkUpdatesBtn.disabled = true;
      els.checkUpdatesBtn.textContent = 'Проверяем...';
      setUpdStatus('');
      setUpdProgress(0);

      try {
        const result = await window.updater.checkForUpdates();

        if (result?.isDev) {
          setUpdStatus('Режим разработки — обновления недоступны');
        }
      } catch (err) {
        setUpdStatus('Не удалось проверить: ' + (err?.message ?? err));
      } finally {
        els.checkUpdatesBtn.disabled = false;
        els.checkUpdatesBtn.textContent = 'Проверить';
      }
    });
  }
}

init();
