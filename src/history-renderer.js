/**
 * Renderer-скрипт для страницы истории (history.html).
 * Запрашивает данные через historyAPI и рендерит список, группированный по дням.
 */
'use strict';

const els = {
  searchInput: document.getElementById('search-input'),
  clearAllBtn: document.getElementById('clear-all-btn'),
  historyContainer: document.getElementById('history-container'),
  confirmOverlay: document.getElementById('confirm-overlay'),
  confirmClear: document.getElementById('confirm-clear'),
  confirmCancel: document.getElementById('confirm-cancel'),
  toast: document.getElementById('toast')
};

let toastTimer = null;
let searchDebounce = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('visible'), 2600);
}

// ── Группировка по дням ─────────────────────────────────────────────────────

function groupByDay(entries) {
  const groups = new Map();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterday = today - 86400000;

  for (const entry of entries) {
    const date = new Date(entry.timestamp);
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

    let label;
    if (dayStart === today) {
      label = 'Сегодня';
    } else if (dayStart === yesterday) {
      label = 'Вчера';
    } else {
      label = date.toLocaleDateString('ru-RU', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
      });
      // Capitalize first letter
      label = label.charAt(0).toUpperCase() + label.slice(1);
    }

    if (!groups.has(label)) {
      groups.set(label, []);
    }
    groups.get(label).push(entry);
  }

  return groups;
}

// ── Рендеринг ───────────────────────────────────────────────────────────────

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function renderHistory(entries) {
  els.historyContainer.innerHTML = '';

  if (!entries || entries.length === 0) {
    els.historyContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <p>История посещений пуста</p>
      </div>
    `;
    return;
  }

  const groups = groupByDay(entries);

  for (const [dayLabel, items] of groups) {
    const group = document.createElement('div');
    group.className = 'day-group';

    const title = document.createElement('div');
    title.className = 'day-title';
    title.textContent = `${dayLabel} — ${items.length} ${pluralize(items.length, 'запись', 'записи', 'записей')}`;
    group.appendChild(title);

    const list = document.createElement('div');
    list.className = 'history-list';

    for (const entry of items) {
      const item = document.createElement('div');
      item.className = 'history-item';
      item.dataset.url = entry.url;
      item.dataset.timestamp = entry.timestamp;

      const time = document.createElement('div');
      time.className = 'history-time';
      time.textContent = formatTime(entry.timestamp);

      const info = document.createElement('div');
      info.className = 'history-info';

      const entryTitle = document.createElement('div');
      entryTitle.className = 'history-title';
      entryTitle.textContent = entry.title || entry.url;

      const url = document.createElement('div');
      url.className = 'history-url';
      url.textContent = entry.url;

      info.append(entryTitle, url);

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'history-delete';
      deleteBtn.type = 'button';
      deleteBtn.title = 'Удалить запись';
      deleteBtn.textContent = '×';
      deleteBtn.dataset.deleteTimestamp = entry.timestamp;

      item.append(time, info, deleteBtn);
      list.appendChild(item);
    }

    group.appendChild(list);
    els.historyContainer.appendChild(group);
  }
}

function pluralize(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

// ── Загрузка ────────────────────────────────────────────────────────────────

async function loadHistory(search = '') {
  try {
    const entries = await window.historyAPI.get({ search, limit: 500 });
    renderHistory(entries);
  } catch (err) {
    console.error('Ошибка загрузки истории:', err);
    els.historyContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠</div>
        <p>Не удалось загрузить историю</p>
      </div>
    `;
  }
}

// ── Инициализация ───────────────────────────────────────────────────────────

async function init() {
  await loadHistory();

  // Поиск с дебаунсом
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      loadHistory(els.searchInput.value.trim());
    }, 300);
  });

  // Клик по записи — навигация (через parent)
  els.historyContainer.addEventListener('click', (event) => {
    // Проверяем удаление
    const deleteBtn = event.target.closest('[data-delete-timestamp]');
    if (deleteBtn) {
      event.stopPropagation();
      const timestamp = Number(deleteBtn.dataset.deleteTimestamp);
      deleteEntry(timestamp);
      return;
    }

    // Клик по записи — открыть URL
    const item = event.target.closest('.history-item');
    if (item && item.dataset.url) {
      // Навигация через location — webview перехватит это
      window.location.href = item.dataset.url;
    }
  });

  // Очистить всю историю
  els.clearAllBtn.addEventListener('click', () => {
    els.confirmOverlay.classList.remove('hidden');
  });

  els.confirmClear.addEventListener('click', async () => {
    els.confirmOverlay.classList.add('hidden');
    try {
      await window.historyAPI.clear();
      renderHistory([]);
      showToast('✓ История очищена');
    } catch (err) {
      console.error('Ошибка очистки истории:', err);
      showToast('✗ Не удалось очистить');
    }
  });

  els.confirmCancel.addEventListener('click', () => {
    els.confirmOverlay.classList.add('hidden');
  });
}

async function deleteEntry(timestamp) {
  try {
    const updated = await window.historyAPI.delete(timestamp);
    renderHistory(updated);
    showToast('✓ Запись удалена');
  } catch (err) {
    console.error('Ошибка удаления записи:', err);
  }
}

init();
