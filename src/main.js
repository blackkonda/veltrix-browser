const { app, BrowserWindow, ipcMain, session, clipboard } = require('electron');
const os = require('os');
const { promises: fs } = require('fs');
const path = require('path');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');
const fetch = require('cross-fetch');
const { autoUpdater } = require('electron-updater');

const isDev = !app.isPackaged;

function sendToRenderer(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

let mainWindow;
let adBlocker = null;

const PARTITION_BLOCKED = 'persist:svoi-browser-blocked';
const PARTITION_OPEN = 'persist:svoi-browser-open';
const ADBLOCK_SETTINGS_FILE = 'adblock-settings.json';
const BROWSER_SETTINGS_FILE = 'browser-settings.json';
const SESSION_TABS_FILE = 'session-tabs.json';
const HISTORY_FILE = 'history.json';
const ADBLOCK_DEFAULT_STATE = {
  enabled: true,
  whitelist: []
};
const BROWSER_SETTINGS_DEFAULT_STATE = {
  homePage: 'internal',
  searchEngine: 'duckduckgo',
  tabSleepSeconds: 45,
  optimizationMode: 'auto',
  restoreTabs: true
};
const adblockState = {
  enabled: true,
  whitelist: new Set()
};
const browserSettingsState = {
  homePage: BROWSER_SETTINGS_DEFAULT_STATE.homePage,
  searchEngine: BROWSER_SETTINGS_DEFAULT_STATE.searchEngine,
  tabSleepSeconds: BROWSER_SETTINGS_DEFAULT_STATE.tabSleepSeconds,
  optimizationMode: BROWSER_SETTINGS_DEFAULT_STATE.optimizationMode,
  restoreTabs: BROWSER_SETTINGS_DEFAULT_STATE.restoreTabs
};

const AD_HIDE_CSS = `
  /* Сетевые рекламные iframe */
  iframe[src*="doubleclick"],
  iframe[src*="googlesyndication"],
  iframe[src*="adservice"],
  iframe[src*="adnxs"],
  iframe[src*="vidoomy"],
  iframe[src*="imasdk.googleapis.com"],
  iframe[src*="adman"],
  iframe[src*="serving-sys"],
  iframe[src*="moatads"],
  iframe[src*="adsafeprotected"],
  iframe[src*="amazon-adsystem"],
  iframe[src*="rubiconproject"],
  iframe[src*="pubmatic"],
  iframe[src*="openx"],
  iframe[src*="criteo"],
  iframe[src*="outbrain"],
  iframe[src*="taboola"],
  iframe[src*="mgid"],
  iframe[src*="adriver"],
  iframe[src*="begun"],
  iframe[src*="adfox"],
  iframe[src*="yandex-ad"],
  iframe[id*="google_ads"],

  /* Общие рекламные контейнеры */
  .adsbygoogle,
  .ad-slot,
  .ad-container,
  .ad-wrap,
  .ad-wrapper,
  .ad-unit,
  .ad-placement,
  #player-ads,
  #ad-banner,
  [id^="google_ads"],
  [id*="banner_ad"],
  [id*="popup_ad"],
  [class*=" ad-banner"],
  [class^="ad-banner"],
  [class*="advert"],
  [class*="popup-ad"],

  /* YouTube */
  .ytp-ad-module,
  .ytp-ad-player-overlay,
  .ytp-ad-player-overlay-instream-info,
  .ytp-ad-overlay-container,
  .ytp-ad-image-overlay,
  .ytp-ad-text-overlay,
  .ytp-paid-content-overlay,
  .ytp-ad-skip-button-container,
  .ytp-ad-message-container,
  .ytp-ad-preview-container,
  .ytp-ce-element,
  .video-ads,
  .videoAdUi,
  .videoAdUiBottomBar,
  .videoAdUiTopBar,
  ytd-promoted-sparkles-web-renderer,
  ytd-display-ad-renderer,
  ytd-compact-promoted-video-renderer,
  ytd-promoted-video-renderer,
  ytd-player-legacy-desktop-watch-ads-renderer,
  ytd-banner-promo-renderer,
  tp-yt-paper-dialog:has(.ytd-popup-container),
  .ytd-action-companion-ad-renderer,
  .ytd-rich-item-renderer:has(.ytd-ad-slot-renderer),
  #masthead-ad,
  #player-ads,
  ad-slot-renderer,

  /* VAST / VPAID / IMA SDK */
  .ima-ad-container,
  .ima-controls-div,
  .ima-companion-div,
  .ima-countdown,
  #vast-wrapper,
  .vast-overlay,
  .vast-blocker,
  .vast-skip-button,
  .vmap-ad-break,
  .vpaid-container,
  [id*="ima_ads"],
  [id*="ima-ad"],
  [class*="ima-container"],
  [class*="ad-container-overlay"],

  /* JWPlayer */
  .jw-ads,
  .jw-ad,
  .jw-ad-top,
  .jw-ad-skip,
  .jw-ad-message,
  .jw-logo,
  .jwplayer .jw-controls .jw-icon-display[aria-label="Ad"],

  /* Video.js */
  .vjs-ad-playing .vjs-ad-control-bar,
  .vjs-ad-loading .vjs-loading-spinner,

  /* Plyr */
  .plyr__ads,
  .plyr__ad,

  /* Общие пре-роллы / мид-роллы */
  .preroll,
  .midroll,
  .postroll,
  .preroll-container,
  .pre-roll-ad,
  .player-ad-overlay,
  .player-ad-notice,
  [class*="preroll"],
  [class*="midroll"],
  [class*="ad-overlay"],
  [class*="ad-break"],
  [id*="preroll"],
  [id*="ad-player"],
  [id*="adOverlay"],

  /* Рунет-специфика (VK, Kinopoisk, Rezka, etc.) */
  .vk_ad_data,
  .ads_ad_box,
  .banner_ad,
  [class*="mvp-ad"],
  [class*="kinopoisk-ad"],
  [class*="pjax-ad"],
  [data-ad-type],
  [data-ad-id],

  /* Стриминговые сайты (lordfilm, rezka, kinogo и т.д.) */
  .b-player-popup,
  .b-player__popup,
  .player-popup,
  .overlay-ad,
  .clickable-overlay,
  [class*="click-overlay"],
  [class*="click_overlay"],
  [class*="player-overlay-ad"],
  [class*="fake-player"],
  [class*="player__overlay--ad"],
  .b-over,
  .b-overlay,
  .player-blocker,
  .video-blocker,
  #fp_underlay,
  [id*="overlay_ad"],
  [id*="ad_overlay"],
  .rek, .reklama, [class*="reklam"],
  .adblock-msg,
  .popup-overlay,
  .ad-popup,
  a[target="_blank"][rel*="nofollow"][style*="position"],
  a[target="_blank"][style*="z-index"][style*="position: absolute"],
  div[style*="z-index: 9999"][style*="position: fixed"],
  div[style*="z-index: 99999"],
  div[onclick*="window.open"] {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
    width: 0 !important;
    height: 0 !important;
    max-height: 0 !important;
    max-width: 0 !important;
    overflow: hidden !important;
    position: absolute !important;
    z-index: -9999 !important;
  }
`;
const VIDEO_AD_CLEANUP_SCRIPT = `
(() => {
  // ======================================================================
  // Агрессивный блокировщик видео-рекламы (pre-roll / mid-roll / overlay)
  // ======================================================================

  const SKIP_SELECTORS = [
    // YouTube
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button-slot',
    'button.ytp-ad-skip-button',
    'button.ytp-ad-skip-button-modern',
    '.ytp-ad-overlay-close-button',
    '.ytp-ad-feedback-dialog-close-button',
    // JWPlayer
    '.jw-ad-skipbutton',
    '.jw-skipButton',
    '.jw-skip',
    '.jw-ad .jw-button-container .jw-icon-inline',
    // Video.js
    '.vjs-ad-playing .vjs-control-bar button',
    '.vjs-skip-button',
    // IMA SDK / VAST
    '.ima-ad-container .videoAdUiSkipButton',
    '.videoAdUiSkipButton',
    '.videoAdUiAction',
    '.vast-skip-button',
    '.vast-ad-skip',
    // Общие
    '[class*="skip-ad"]',
    '[class*="skipAd"]',
    '[class*="skip_ad"]',
    '[class*="ad-skip"]',
    '[id*="skip-ad"]',
    '[id*="skipAd"]',
    '[data-testid*="skip"]',
    'button[class*="close"][class*="ad"]'
  ];

  const HIDE_SELECTORS = [
    // YouTube
    '.ytp-ad-module',
    '.ytp-ad-overlay-container',
    '.ytp-ad-player-overlay',
    '.ytp-ad-player-overlay-instream-info',
    '.ytp-ad-text-overlay',
    '.ytp-ad-message-container',
    '.ytp-ad-preview-container',
    '.video-ads',
    '.videoAdUi',
    '.videoAdUiBottomBar',
    '.videoAdUiTopBar',
    // IMA SDK
    '.ima-ad-container',
    '.ima-controls-div',
    '.ima-companion-div',
    '.ima-countdown',
    '[id*="ima_ads"]',
    '[id*="ima-ad"]',
    // JWPlayer
    '.jw-ads',
    '.jw-ad',
    '.jw-ad-top',
    '.jw-ad-message',
    // VAST / VPAID
    '.vast-overlay',
    '.vast-blocker',
    '.vpaid-container',
    '#vast-wrapper',
    // Общие плееры
    '.preroll',
    '.midroll',
    '.postroll',
    '.preroll-container',
    '.pre-roll-ad',
    '.player-ad-overlay',
    '.player-ad-notice',
    '[class*="ad-overlay"]',
    '[class*="ad-break"]',
    '[class*="preroll"]',
    '[class*="midroll"]',
    '[id*="preroll"]',
    '[id*="ad-player"]',
    '[id*="adOverlay"]',
    // Plyr
    '.plyr__ads',
    '.plyr__ad',
    // Рунет
    '[data-ad-type]',
    '[data-ad-id]',
    // Стриминговые сайты (lordfilm, rezka и т.д.)
    '.b-player-popup',
    '.b-player__popup',
    '.player-popup',
    '.overlay-ad',
    '.clickable-overlay',
    '[class*="click-overlay"]',
    '[class*="click_overlay"]',
    '[class*="player-overlay-ad"]',
    '[class*="fake-player"]',
    '.b-over',
    '.b-overlay',
    '.player-blocker',
    '.video-blocker',
    '#fp_underlay',
    '[id*="overlay_ad"]',
    '[id*="ad_overlay"]',
    '.rek', '.reklama',
    '[class*="reklam"]',
    '.popup-overlay',
    '.ad-popup',
    'div[onclick*="window.open"]'
  ];

  // Клик по всем кнопкам пропуска
  function clickSkip() {
    for (const sel of SKIP_SELECTORS) {
      document.querySelectorAll(sel).forEach(el => {
        if (el instanceof HTMLElement && !el.disabled && el.offsetParent !== null) {
          el.click();
          el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        }
      });
    }
  }

  // Скрытие рекламных слоёв
  function hideAdLayers() {
    for (const sel of HIDE_SELECTORS) {
      document.querySelectorAll(sel).forEach(el => {
        if (el instanceof HTMLElement) {
          el.style.setProperty('display', 'none', 'important');
          el.style.setProperty('visibility', 'hidden', 'important');
          el.style.setProperty('opacity', '0', 'important');
          el.style.setProperty('pointer-events', 'none', 'important');
          el.style.setProperty('width', '0', 'important');
          el.style.setProperty('height', '0', 'important');
        }
      });
    }
  }

  // Удаляем <video> элементы внутри рекламных контейнеров (останавливаем буферизацию)
  function killAdVideos() {
    const adContainerSelectors = [
      '.ima-ad-container', '.video-ads', '.ytp-ad-module',
      '.jw-ads', '.vast-overlay', '.vpaid-container',
      '.preroll', '.preroll-container', '[class*="preroll"]',
      '[class*="ad-overlay"]', '[id*="ima_ads"]', '[id*="preroll"]',
      '[id*="ad-player"]'
    ];

    for (const sel of adContainerSelectors) {
      document.querySelectorAll(sel).forEach(container => {
        container.querySelectorAll('video, audio, source').forEach(media => {
          try {
            media.pause();
            media.removeAttribute('src');
            media.load(); // сбрасываем буфер
          } catch(e) {}
        });
      });
    }
  }

  // YouTube-специфика: проматываем рекламу в конец
  function skipYouTubeAd() {
    const player = document.querySelector('.html5-video-player');
    if (!player) return;

    const isAdPlaying = player.classList.contains('ad-showing') ||
                        player.classList.contains('ad-interrupting');
    if (!isAdPlaying) return;

    const video = player.querySelector('video');
    if (video && video.duration && isFinite(video.duration)) {
      video.currentTime = video.duration;
      video.playbackRate = 16;
    }

    clickSkip();
  }

  // Перехват создания рекламных элементов через переопределение appendChild / insertBefore
  function interceptAdInsertion() {
    if (window.__svoiInterceptInstalled) return;
    window.__svoiInterceptInstalled = true;

    const AD_PATTERNS = [
      /doubleclick/i, /googlesyndication/i, /imasdk\\.googleapis/i,
      /\\/ads\\?/i, /\\/ads\\//i, /vast\\.xml/i, /vpaid/i,
      /pagead/i, /ad_status/i, /adunit/i, /adfox/i, /adriver/i,
      /begun/i, /serving-sys/i, /moatads/i, /pubmatic/i, /openx/i,
      /criteo/i, /outbrain/i, /taboola/i, /mgid/i
    ];

    function isAdElement(el) {
      if (!el || !el.tagName) return false;
      const tag = el.tagName.toLowerCase();
      if (tag === 'script' || tag === 'iframe' || tag === 'link') {
        const src = el.src || el.href || '';
        return AD_PATTERNS.some(p => p.test(src));
      }
      return false;
    }

    const origAppend = Element.prototype.appendChild;
    Element.prototype.appendChild = function(child) {
      if (isAdElement(child)) {
        return document.createComment('blocked-ad');
      }
      return origAppend.call(this, child);
    };

    const origInsert = Element.prototype.insertBefore;
    Element.prototype.insertBefore = function(child, ref) {
      if (isAdElement(child)) {
        return document.createComment('blocked-ad');
      }
      return origInsert.call(this, child, ref);
    };
  }

  // Перехват fetch / XMLHttpRequest для VAST/VPAID URL
  function interceptAdRequests() {
    if (window.__svoiFetchIntercepted) return;
    window.__svoiFetchIntercepted = true;

    const BLOCKED_URL_PATTERNS = [
      /doubleclick\\.net/i,
      /googlesyndication\\.com/i,
      /imasdk\\.googleapis\\.com/i,
      /googleads\\./i,
      /\\/pagead\\//i,
      /\\/ads\\/serve/i,
      /\\/vast\\.xml/i, /\\/vast\\?/i, /\\/vast3\\//i, /\\/vast4\\//i,
      /\\/vpaid[.?/]/i,
      /\\/ad_status/i,
      /\\/adunit/i,
      /\\/ad\\.js/i,
      /serving-sys\\.com/i,
      /moatads\\.com/i,
      /adsafeprotected\\.com/i,
      /amazon-adsystem\\.com/i,
      /adfox\\.yandex/i, /an\\.yandex/i,
      /adriver\\./i, /begun\\./i,
      /rubiconproject\\./i, /pubmatic\\./i, /openx\\./i,
      /criteo\\./i, /outbrain\\./i, /taboola\\./i, /mgid\\./i,
      /vidoomy\\./i, /adnxs\\./i, /ad\\.mail\\.ru/i,
      /clickadu\\./i, /trafficjunky\\./i, /exoclick\\./i,
      /juicyads\\./i, /popads\\.net/i, /popcash\\.net/i,
      /propellerads\\./i, /hilltopads\\./i, /adsterra\\./i,
      /clickadilla\\./i, /monetag\\./i, /trafficstars\\./i,
      /tsyndicate\\./i, /pushground\\./i, /galaksion\\./i,
      /roller-?ads/i, /adskeeper\\./i, /evadav\\./i,
      /1wad\\./i, /1wbro\\./i, /1wgjk\\./i
    ];

    function isBlocked(url) {
      return typeof url === 'string' && BLOCKED_URL_PATTERNS.some(p => p.test(url));
    }

    // fetch
    const origFetch = window.fetch;
    window.fetch = function(input, init) {
      const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      if (isBlocked(url)) {
        return Promise.resolve(new Response('', { status: 200, statusText: 'Blocked' }));
      }
      return origFetch.call(this, input, init);
    };

    // XMLHttpRequest
    const origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
      this.__svoiUrl = typeof url === 'string' ? url : String(url);
      return origOpen.apply(this, arguments);
    };
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function(body) {
      if (isBlocked(this.__svoiUrl)) {
        Object.defineProperty(this, 'status', { get: () => 200 });
        Object.defineProperty(this, 'readyState', { get: () => 4 });
        Object.defineProperty(this, 'responseText', { get: () => '' });
        Object.defineProperty(this, 'response', { get: () => '' });
        this.dispatchEvent(new Event('load'));
        this.dispatchEvent(new Event('loadend'));
        return;
      }
      return origSend.apply(this, arguments);
    };
  }

  // =====================================================================
  // Перехват window.open() — блокировка всплывающих рекламных окон
  // =====================================================================
  function interceptWindowOpen() {
    if (window.__svoiWindowOpenIntercepted) return;
    window.__svoiWindowOpenIntercepted = true;

    const AD_POPUP_PATTERNS = [
      /doubleclick/i, /googlesyndication/i, /googleads/i,
      /imasdk\\.googleapis/i, /pagead/i, /adservice/i,
      /serving-sys/i, /moatads/i, /adsafeprotected/i,
      /amazon-adsystem/i, /adfox/i, /adriver/i, /begun/i,
      /rubiconproject/i, /pubmatic/i, /openx/i, /criteo/i,
      /outbrain/i, /taboola/i, /mgid/i, /vidoomy/i,
      /adnxs/i, /clickadu/i, /trafficjunky/i, /exoclick/i,
      /juicyads/i, /popads/i, /popcash/i, /propellerads/i,
      /hilltopads/i, /adsterra/i, /clickadilla/i, /monetag/i,
      /trafficstars/i, /tsyndicate/i, /pushground/i,
      /galaksion/i, /roller-?ads/i, /adskeeper/i, /evadav/i,
      /1wad\\./i, /1wbro\\./i, /1wgjk\\./i,
      /1xbet/i, /pin-?up/i, /mostbet/i, /vulkan/i,
      /joycasino/i, /cat-?casino/i,
      /\\/ads?\\//i, /\\/out\\.php/i, /\\/away\\.php/i,
      /\\/redirect/i, /\\/go\\//i, /\\/click\\?/i,
      /\\/ad[sv]?\\/serve/i
    ];

    const origOpen = window.open;
    window.open = function(url) {
      if (!url || typeof url !== 'string') return null;
      if (AD_POPUP_PATTERNS.some(p => p.test(url))) {
        console.log('[SvoiBrowser] Заблокировано рекламное окно:', url);
        return null;
      }
      return origOpen.apply(this, arguments);
    };
  }

  // =====================================================================
  // Защита от рекламных оверлеев поверх плеера (fake play buttons)
  // =====================================================================
  function blockClickHijacking() {
    if (window.__svoiClickProtected) return;
    window.__svoiClickProtected = true;

    // Паттерны рекламных URL в ссылках
    const AD_LINK_PATTERNS = [
      /doubleclick/i, /googlesyndication/i, /googleads/i,
      /clickadu/i, /trafficjunky/i, /exoclick/i, /juicyads/i,
      /popads/i, /popcash/i, /propellerads/i, /adsterra/i,
      /hilltopads/i, /clickadilla/i, /monetag/i,
      /1xbet/i, /pin-?up/i, /mostbet/i, /vulkan/i,
      /joycasino/i, /cat-?casino/i,
      /\\/ads?\\//i, /\\/out\\.php/i, /\\/away\\.php/i,
      /\\/redirect/i, /\\/go\\//i, /\\/click\\?/i,
      /trafficstars/i, /tsyndicate/i, /pushground/i,
      /galaksion/i, /roller-?ads/i, /adskeeper/i, /evadav/i,
      /1wad\\./i, /1wbro\\./i, /1wgjk\\./i,
      /ad\\.mail\\.ru/i, /adfox/i, /adriver/i, /begun/i
    ];

    function isAdLink(url) {
      return typeof url === 'string' && AD_LINK_PATTERNS.some(p => p.test(url));
    }

    // Перехватываем клик на уровне документа (capturing фаза)
    document.addEventListener('click', function(e) {
      // Ищем ближайшую ссылку
      const link = e.target.closest ? e.target.closest('a') : null;
      if (link && link.href && isAdLink(link.href)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        console.log('[SvoiBrowser] Заблокирован рекламный клик:', link.href);
        return false;
      }

      // Блокируем клик по прозрачным оверлеям поверх плеера
      const el = e.target;
      if (el && el instanceof HTMLElement) {
        const style = window.getComputedStyle(el);
        const tag = el.tagName.toLowerCase();

        // Если это div/a/span, полностью прозрачный или с z-index выше плеера,
        // и не является частью самого плеера
        const isOverlay = (
          (tag === 'div' || tag === 'a' || tag === 'span') &&
          !el.closest('video, .jw-controls, .vjs-control-bar, .plyr__controls, .mejs__controls') &&
          (
            (style.position === 'absolute' || style.position === 'fixed') &&
            parseFloat(style.zIndex) > 100 &&
            (style.opacity === '0' || style.opacity === '0.01' || el.offsetWidth === 0 ||
             (el.clientWidth > 200 && el.clientHeight > 200 &&
              (!el.textContent || el.textContent.trim().length < 3)))
          )
        );

        if (isOverlay) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          el.style.setProperty('display', 'none', 'important');
          el.style.setProperty('pointer-events', 'none', 'important');
          console.log('[SvoiBrowser] Заблокирован рекламный оверлей');
          return false;
        }
      }
    }, true); // capturing phase — перехватываем ДО обычных обработчиков

    // Удаляем прозрачные рекламные оверлеи поверх видеоплееров
    function removeAdOverlays() {
      // Ищем все видео-плееры на странице
      const players = document.querySelectorAll(
        'video, .jw-video, .vjs-tech, .plyr, .mejs__container, ' +
        '[class*="player"], [id*="player"], [class*="Player"], [id*="Player"]'
      );

      players.forEach(player => {
        const parent = player.closest('[class*="player"], [id*="player"], [class*="Player"], [id*="Player"]') || player.parentElement;
        if (!parent) return;

        // Ищем подозрительные оверлеи внутри контейнера плеера
        parent.querySelectorAll('a, div, span').forEach(el => {
          if (el.contains(player)) return; // не трогаем сам плеер
          const style = window.getComputedStyle(el);
          const tag = el.tagName.toLowerCase();

          // Рекламная ссылка поверх плеера
          if (tag === 'a' && el.href && isAdLink(el.href)) {
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
            return;
          }

          // Прозрачный оверлей
          if ((style.position === 'absolute' || style.position === 'fixed') &&
              el.clientWidth > 100 && el.clientHeight > 100 &&
              (!el.textContent || el.textContent.trim().length < 3) &&
              !el.querySelector('video, canvas, img[src*="poster"]')) {
            // Проверяем что это не элемент управления плеером
            if (!el.closest('.jw-controls, .vjs-control-bar, .plyr__controls, .mejs__controls')) {
              el.style.setProperty('pointer-events', 'none', 'important');
            }
          }
        });
      });
    }

    // Запускаем сразу и по интервалу
    removeAdOverlays();
    setInterval(removeAdOverlays, 1000);
  }

  // Общая зачистка
  function fullCleanup() {
    clickSkip();
    hideAdLayers();
    killAdVideos();
    skipYouTubeAd();
  }

  if (window.__svoiVideoAdCleanerInstalled) {
    fullCleanup();
    return;
  }
  window.__svoiVideoAdCleanerInstalled = true;

  // Устанавливаем перехватчики
  interceptAdInsertion();
  interceptAdRequests();
  interceptWindowOpen();
  blockClickHijacking();

  // Немедленная зачистка
  fullCleanup();

  // MutationObserver — реагируем мгновенно
  let cleanupTimer = null;
  const observer = new MutationObserver(() => {
    if (cleanupTimer) return;
    cleanupTimer = setTimeout(() => {
      cleanupTimer = null;
      fullCleanup();
    }, 50);
  });

  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });

  // Интервальная проверка каждые 500ms (на случай если observer не поймал)
  setInterval(fullCleanup, 500);
})();
`;

// ── Раннее определение режима оптимизации (до app.ready) ─────────────────────
// Chromium-флаги задаются один раз при запуске → читаем настройки синхронно.
let earlyOptimizationMode = 'auto';
try {
  const earlySettingsPath = path.join(app.getPath('userData'), BROWSER_SETTINGS_FILE);
  const earlyRaw = require('fs').readFileSync(earlySettingsPath, 'utf8');
  const earlyParsed = JSON.parse(earlyRaw);
  const m = String(earlyParsed.optimizationMode ?? '').trim().toLowerCase();
  if (m === 'low-power' || m === 'normal') earlyOptimizationMode = m;
} catch { /* файла ещё нет — auto */ }

function detectLowEndHardware() {
  const cpus = os.cpus();
  const cpuCount = cpus.length;
  const totalMemGB = os.totalmem() / (1024 ** 3);
  const avgSpeedMHz = cpus.reduce((sum, cpu) => sum + cpu.speed, 0) / (cpuCount || 1);
  // Слабое железо: ≤4 потоков ИЛИ ≤4 ГБ RAM ИЛИ средняя частота < 2 ГГц
  return cpuCount <= 4 || totalMemGB <= 4 || avgSpeedMHz < 2000;
}

const HARDWARE_IS_LOW_END = detectLowEndHardware();
const EFFECTIVE_LOW_POWER =
  earlyOptimizationMode === 'low-power' ||
  (earlyOptimizationMode === 'auto' && HARDWARE_IS_LOW_END);

function getHardwareInfo() {
  const cpus = os.cpus();
  const cpuCount = cpus.length;
  const avgSpeedMHz = Math.round(
    cpus.reduce((sum, cpu) => sum + cpu.speed, 0) / (cpuCount || 1)
  );
  return {
    cpuModel: cpus[0]?.model ?? 'Unknown',
    cpuThreads: cpuCount,
    cpuSpeedMHz: avgSpeedMHz,
    ramGB: Math.round(os.totalmem() / (1024 ** 3) * 10) / 10
  };
}

// ── SessionData ─────────────────────────────────────────────────────────────
// Храним sessionData в userData, а не в temp — критично для SSL-кэша.
app.setPath('sessionData', path.join(app.getPath('userData'), 'session-data'));

// ── Chromium-флаги (общие для всех режимов) ─────────────────────────────────
app.commandLine.appendSwitch('enable-features', 'OverlayScrollbar');
app.commandLine.appendSwitch(
  'disable-features',
  'NetworkServiceSandbox,AutofillEnableAccountStoragePref,AutofillServerBehavior'
);
// Восстановление GPU при падении — не крашить весь браузер
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('gpu-no-context-lost');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

// ── Chromium-флаги (только для слабого железа / low-power) ──────────────────
if (EFFECTIVE_LOW_POWER) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('enable-low-end-device-mode');
  app.commandLine.appendSwitch('disable-smooth-scrolling');
  app.commandLine.appendSwitch('disable-gpu-rasterization');
  app.commandLine.appendSwitch('num-raster-threads', '1');
  app.commandLine.appendSwitch('renderer-process-limit', '3');
  app.commandLine.appendSwitch('disk-cache-size', '52428800'); // 50 МБ
  app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
}

// CSS для отключения тяжёлых анимаций/переходов на сайтах (low-power)
const LOWPOWER_SITE_CSS = EFFECTIVE_LOW_POWER
  ? '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; transition-delay: 0s !important; scroll-behavior: auto !important; }'
  : null;

function enableAdBlockingInSession(targetSession) {
  if (!adBlocker || !targetSession) {
    return;
  }

  adBlocker.enableBlockingInSession(targetSession);
}

function disableAdBlockingInSession(targetSession) {
  if (!adBlocker || !targetSession) {
    return;
  }

  adBlocker.disableBlockingInSession(targetSession);
}

function parseHost(value) {
  const text = String(value ?? '').trim().toLowerCase();

  if (!text) {
    return '';
  }

  try {
    const normalized = text.includes('://') ? text : `https://${text}`;
    const hostname = new URL(normalized).hostname.replace(/^www\./, '').toLowerCase();

    if (!hostname || hostname.includes(' ')) {
      return '';
    }

    return hostname;
  } catch {
    return '';
  }
}

function normalizeWhitelist(list) {
  if (!Array.isArray(list)) {
    return [];
  }

  const uniqueHosts = new Set();

  for (const item of list) {
    const host = parseHost(item);

    if (host) {
      uniqueHosts.add(host);
    }
  }

  return [...uniqueHosts].sort();
}

function isHostWhitelisted(hostname) {
  const host = parseHost(hostname);

  if (!host) {
    return false;
  }

  for (const allowedHost of adblockState.whitelist) {
    if (host === allowedHost || host.endsWith(`.${allowedHost}`)) {
      return true;
    }
  }

  return false;
}

// Список рекламных доменов/паттернов для блокировки popup и навигации
const AD_URL_PATTERNS = [
  /doubleclick\.net/i,
  /googlesyndication\.com/i,
  /googleads\./i,
  /google-analytics\.com/i,
  /imasdk\.googleapis\.com/i,
  /pagead2?\.googlesyndication/i,
  /adservice\.google/i,
  /serving-sys\.com/i,
  /moatads\.com/i,
  /adsafeprotected\.com/i,
  /amazon-adsystem\.com/i,
  /adfox\.yandex/i,
  /an\.yandex\.ru/i,
  /adriver\./i,
  /begun\./i,
  /rubiconproject\.com/i,
  /pubmatic\.com/i,
  /openx\.net/i,
  /criteo\.(com|net)/i,
  /outbrain\.com/i,
  /taboola\.com/i,
  /mgid\.(com|net)/i,
  /vidoomy\./i,
  /adnxs\.com/i,
  /ad\.mail\.ru/i,
  /clickadu\./i,
  /trafficjunky\./i,
  /exoclick\./i,
  /juicyads\./i,
  /popads\.net/i,
  /popcash\.net/i,
  /propellerads\./i,
  /hilltopads\./i,
  /adsterra\./i,
  /clickadilla\./i,
  /monetag\./i,
  /a-ads\.com/i,
  /richads\./i,
  /trafficstars\./i,
  /tsyndicate\./i,
  /pushground\./i,
  /galaksion\./i,
  /roller-?ads/i,
  /adskeeper\./i,
  /evadav\./i,
  /1wad\./i,
  /1wbro\./i,
  /1wgjk\./i,
  /1xbet/i,
  /pin-?up/i,
  /mostbet/i,
  /vulkan/i,
  /joycasino/i,
  /cat-?casino/i,
  /drp\.su/i,
  /go\.ad2up/i,
  /ad\.atdmt/i,
  /tracking\./i,
  /tracker\./i,
  /click\.lfilm/i,
  /lordfilm.*\/go\//i,
  /\/ad[sv]?\//i,
  /\/click\?.*campaign/i,
  /\/out\.php/i,
  /\/away\.php/i,
  /\/redirect/i,
  /\?utm_.*&click/i,
];

function isAdUrl(url) {
  if (!url || typeof url !== 'string') return true; // блокируем пустые/невалидные
  // Не блокируем обычные HTTP/HTTPS ссылки на основные домены
  try {
    const parsed = new URL(url);
    // Разрешаем about:, chrome:, file:
    if (['about:', 'chrome:', 'file:', 'data:'].includes(parsed.protocol)) {
      return false;
    }
    // Проверяем URL по паттернам
    return AD_URL_PATTERNS.some(p => p.test(url));
  } catch {
    return true; // невалидный URL — блокируем
  }
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), ADBLOCK_SETTINGS_FILE);
}

function getBrowserSettingsPath() {
  return path.join(app.getPath('userData'), BROWSER_SETTINGS_FILE);
}

function normalizeSearchEngine(value) {
  const normalized = String(value ?? '').trim().toLowerCase();

  if (normalized === 'google' || normalized === 'yandex') {
    return normalized;
  }

  return 'duckduckgo';
}

function normalizeTabSleepSeconds(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return BROWSER_SETTINGS_DEFAULT_STATE.tabSleepSeconds;
  }

  return Math.min(600, Math.max(15, Math.round(number)));
}

function normalizeOptimizationMode(value) {
  const normalized = String(value ?? '').trim().toLowerCase();

  if (normalized === 'low-power' || normalized === 'normal') {
    return normalized;
  }

  return 'auto';
}

function normalizeHomePage(value) {
  const text = String(value ?? '').trim();

  if (!text || text === 'internal') {
    return 'internal';
  }

  try {
    const normalized = text.includes('://') ? text : `https://${text}`;
    const url = new URL(normalized);

    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'file:') {
      return url.toString();
    }

    return 'internal';
  } catch {
    return 'internal';
  }
}

function getAdblockStateSnapshot() {
  return {
    enabled: adblockState.enabled,
    whitelist: [...adblockState.whitelist].sort(),
    blockedPartition: PARTITION_BLOCKED,
    openPartition: PARTITION_OPEN
  };
}

async function persistAdblockSettings() {
  const targetPath = getSettingsPath();
  const payload = JSON.stringify(
    {
      enabled: adblockState.enabled,
      whitelist: [...adblockState.whitelist].sort()
    },
    null,
    2
  );

  await fs.writeFile(targetPath, payload, 'utf8');
}

function getBrowserSettingsSnapshot() {
  return {
    homePage: browserSettingsState.homePage,
    searchEngine: browserSettingsState.searchEngine,
    tabSleepSeconds: browserSettingsState.tabSleepSeconds,
    optimizationMode: browserSettingsState.optimizationMode,
    restoreTabs: browserSettingsState.restoreTabs,
    effectiveLowPower: EFFECTIVE_LOW_POWER,
    hardwareIsLowEnd: HARDWARE_IS_LOW_END,
    hardwareInfo: getHardwareInfo()
  };
}

async function persistBrowserSettings() {
  const targetPath = getBrowserSettingsPath();
  const payload = JSON.stringify(getBrowserSettingsSnapshot(), null, 2);

  await fs.writeFile(targetPath, payload, 'utf8');
}

async function loadAdblockSettings() {
  const targetPath = getSettingsPath();

  try {
    const raw = await fs.readFile(targetPath, 'utf8');
    const parsed = JSON.parse(raw);
    const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : ADBLOCK_DEFAULT_STATE.enabled;
    const whitelist = normalizeWhitelist(parsed.whitelist ?? ADBLOCK_DEFAULT_STATE.whitelist);

    adblockState.enabled = enabled;
    adblockState.whitelist = new Set(whitelist);
  } catch (error) {
    adblockState.enabled = ADBLOCK_DEFAULT_STATE.enabled;
    adblockState.whitelist = new Set(ADBLOCK_DEFAULT_STATE.whitelist);

    if (error?.code !== 'ENOENT') {
      console.error('Не удалось прочитать настройки AdBlock:', error);
    }
  }
}

async function loadBrowserSettings() {
  const targetPath = getBrowserSettingsPath();

  try {
    const raw = await fs.readFile(targetPath, 'utf8');
    const parsed = JSON.parse(raw);

    browserSettingsState.homePage = normalizeHomePage(parsed.homePage);
    browserSettingsState.searchEngine = normalizeSearchEngine(parsed.searchEngine);
    browserSettingsState.tabSleepSeconds = normalizeTabSleepSeconds(parsed.tabSleepSeconds);
    browserSettingsState.optimizationMode = normalizeOptimizationMode(parsed.optimizationMode);
    browserSettingsState.restoreTabs = typeof parsed.restoreTabs === 'boolean' ? parsed.restoreTabs : BROWSER_SETTINGS_DEFAULT_STATE.restoreTabs;
  } catch (error) {
    browserSettingsState.homePage = BROWSER_SETTINGS_DEFAULT_STATE.homePage;
    browserSettingsState.searchEngine = BROWSER_SETTINGS_DEFAULT_STATE.searchEngine;
    browserSettingsState.tabSleepSeconds = BROWSER_SETTINGS_DEFAULT_STATE.tabSleepSeconds;
    browserSettingsState.optimizationMode = BROWSER_SETTINGS_DEFAULT_STATE.optimizationMode;
    browserSettingsState.restoreTabs = BROWSER_SETTINGS_DEFAULT_STATE.restoreTabs;

    if (error?.code !== 'ENOENT') {
      console.error('Не удалось прочитать настройки браузера:', error);
    }
  }
}

function applyAdblockStateToSessions() {
  const blockedSession = session.fromPartition(PARTITION_BLOCKED);

  if (!adBlocker) {
    return;
  }

  try {
    if (adblockState.enabled) {
      enableAdBlockingInSession(blockedSession);
    } else {
      disableAdBlockingInSession(blockedSession);
    }
  } catch (error) {
    console.error('Не удалось применить состояние AdBlock:', error);
  }
}

function injectLightweightAdHiding(contents) {
  if (!contents || contents.isDestroyed()) {
    return;
  }

  const host = parseHost(contents.getURL());

  if (!adblockState.enabled || isHostWhitelisted(host)) {
    return;
  }

  if (contents.session !== session.fromPartition(PARTITION_BLOCKED)) {
    return;
  }

  contents.insertCSS(AD_HIDE_CSS).catch(() => {
    // Игнорируем ошибки на страницах, которые запрещают внедрение стилей.
  });

  contents.executeJavaScript(VIDEO_AD_CLEANUP_SCRIPT, true).catch(() => {
    // Игнорируем ошибки выполнения на ограниченных страницах.
  });
}

async function initializeAdBlocker() {
  if (adBlocker) {
    return adBlocker;
  }

  const cachePath = path.join(app.getPath('userData'), 'adblock-engine.bin');

  // Расширенный набор фильтров: EasyList + EasyPrivacy + дополнительные списки
  const FILTER_LISTS = [
    'https://easylist.to/easylist/easylist.txt',
    'https://easylist.to/easylist/easyprivacy.txt',
    'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext',
    'https://secure.fanboy.co.nz/fanboy-annoyance.txt',
    'https://raw.githubusercontent.com/easylist/ruadlist/master/advblock.txt'
  ];

  // Безопасная загрузка — каждый список отдельно, недоступные пропускаются
  async function safeFetch(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (err) {
      clearTimeout(timer);
      console.warn(`Фильтр недоступен (пропускаем): ${url} — ${err.message}`);
      return null;
    }
  }

  try {
    // Сначала пробуем загрузить из кэша
    try {
      const cached = await fs.readFile(cachePath);
      if (cached && cached.length > 1000) {
        adBlocker = ElectronBlocker.deserialize(cached);
        adBlocker.config.loadCosmeticFilters = true;
        adBlocker.config.enableMutationObserver = true;
        applyAdblockStateToSessions();
        console.log('AdBlock загружен из кэша');

        // Фоновое обновление фильтров (не блокируем запуск)
        updateFiltersInBackground(cachePath, FILTER_LISTS);
        return adBlocker;
      }
    } catch {
      // Кэша нет или повреждён — загружаем с нуля
    }

    // Загружаем все списки параллельно (недоступные пропускаются)
    const results = await Promise.all(FILTER_LISTS.map(safeFetch));
    const validTexts = results.filter(Boolean);

    if (validTexts.length === 0) {
      // Если ни один список не загрузился — fallback на встроенный
      console.warn('Ни один фильтр не загрузился, используем встроенный набор');
      adBlocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
        path: cachePath,
        read: fs.readFile,
        write: fs.writeFile
      });
    } else {
      const combined = validTexts.join('\n');
      adBlocker = ElectronBlocker.parse(combined);

      // Сохраняем в кэш для быстрого запуска в следующий раз
      const serialized = adBlocker.serialize();
      await fs.writeFile(cachePath, serialized).catch(() => {});
      console.log(`AdBlock: загружено ${validTexts.length}/${FILTER_LISTS.length} списков`);
    }

    adBlocker.config.loadCosmeticFilters = true;
    adBlocker.config.enableMutationObserver = true;

    applyAdblockStateToSessions();
  } catch (error) {
    console.error('Не удалось инициализировать блокировщик рекламы:', error);
  }

  return adBlocker;
}

// Фоновое обновление фильтров (не блокирует работу браузера)
async function updateFiltersInBackground(cachePath, filterUrls) {
  // Ждём 30 сек, чтобы не мешать загрузке браузера
  await new Promise(resolve => setTimeout(resolve, 30000));

  async function safeFetch(url) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch {
      return null;
    }
  }

  try {
    const results = await Promise.all(filterUrls.map(safeFetch));
    const validTexts = results.filter(Boolean);

    if (validTexts.length < 2) return; // Слишком мало — не обновляем

    const combined = validTexts.join('\n');
    const updated = ElectronBlocker.parse(combined);
    const serialized = updated.serialize();
    await fs.writeFile(cachePath, serialized).catch(() => {});
    console.log(`AdBlock: фильтры обновлены в фоне (${validTexts.length}/${filterUrls.length})`);
  } catch {
    // Тихо игнорируем ошибки фонового обновления
  }
}

function sendWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send('window:maximized-changed', mainWindow.isMaximized());
}

function setupAutoUpdater() {
  if (isDev) {
    // В режиме разработки авто-обновления не работают
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null; // Отключаем встроенное логирование

  autoUpdater.on('checking-for-update', () => {
    sendToRenderer('updater:checking');
  });

  autoUpdater.on('update-available', (info) => {
    sendToRenderer('updater:available', info);
  });

  autoUpdater.on('update-not-available', (info) => {
    sendToRenderer('updater:not-available', info);
  });

  autoUpdater.on('download-progress', (progress) => {
    sendToRenderer('updater:progress', progress);
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendToRenderer('updater:downloaded', info);
  });

  autoUpdater.on('error', (error) => {
    sendToRenderer('updater:error', String(error?.message ?? error));
  });

  // Автоматически проверяем обновления через 4 сек после запуска
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 4000);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    backgroundColor: '#0b1020',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    setupAutoUpdater();
  });

  mainWindow.on('maximize', sendWindowState);
  mainWindow.on('unmaximize', sendWindowState);
  mainWindow.on('enter-full-screen', sendWindowState);
  mainWindow.on('leave-full-screen', sendWindowState);
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.svoi.browser');

  await loadAdblockSettings();
  await loadBrowserSettings();

  // Инициализируем блокировщик неблокирующе — окно появится сразу
  initializeAdBlocker().catch((err) => {
    console.error('Ошибка инициализации AdBlock:', err);
  });

  session.fromPartition(PARTITION_OPEN);

  // В low-power: периодически чистим скомпилированный код (экономим RAM)
  if (EFFECTIVE_LOW_POWER) {
    setInterval(() => {
      session.fromPartition(PARTITION_BLOCKED).clearCodeCaches({}).catch(() => {});
      session.fromPartition(PARTITION_OPEN).clearCodeCaches({}).catch(() => {});
    }, 10 * 60 * 1000);
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() === 'webview') {
    contents.on('enter-html-full-screen', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return;
      }

      if (!mainWindow.isFullScreen()) {
        mainWindow.setFullScreen(true);
      }

      mainWindow.webContents.send('window:html-fullscreen-changed', true);
    });

    contents.on('leave-html-full-screen', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return;
      }

      mainWindow.webContents.send('window:html-fullscreen-changed', false);
    });

    contents.on('dom-ready', () => {
      injectLightweightAdHiding(contents);

      // В low-power: отключаем тяжёлые CSS-анимации/переходы на сайтах
      if (LOWPOWER_SITE_CSS) {
        contents.insertCSS(LOWPOWER_SITE_CSS).catch(() => {});
      }
    });

    // Повторный инжект при навигации внутри SPA-сайтов
    contents.on('did-navigate-in-page', () => {
      injectLightweightAdHiding(contents);
    });

    contents.on('did-navigate', () => {
      injectLightweightAdHiding(contents);
    });

    contents.setWindowOpenHandler(({ url }) => {
      // Блокируем рекламные URL — не открываем новую вкладку
      if (isAdUrl(url)) {
        console.log('[AdBlock] Заблокировано всплывающее окно:', url);
        return { action: 'deny' };
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('webview:new-window', url);
      }

      return { action: 'deny' };
    });

    // Блокируем навигацию на рекламные домены
    contents.on('will-navigate', (event, url) => {
      if (isAdUrl(url)) {
        console.log('[AdBlock] Заблокирована навигация:', url);
        event.preventDefault();
      }
    });
  }
});

ipcMain.handle('window:is-maximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

ipcMain.handle('window:is-fullscreen', () => {
  return mainWindow ? mainWindow.isFullScreen() : false;
});

ipcMain.on('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.on('window:toggle-maximize', () => {
  if (!mainWindow) {
    return;
  }

  if (mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
    return;
  }

  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window:toggle-fullscreen', () => {
  if (!mainWindow) {
    return;
  }

  mainWindow.setFullScreen(!mainWindow.isFullScreen());
});

ipcMain.on('window:close', () => {
  mainWindow?.close();
});

ipcMain.handle('adblock:get-state', () => {
  return getAdblockStateSnapshot();
});

ipcMain.handle('adblock:set-enabled', async (_event, enabled) => {
  adblockState.enabled = Boolean(enabled);
  applyAdblockStateToSessions();

  try {
    await persistAdblockSettings();
  } catch (error) {
    console.error('Не удалось сохранить состояние AdBlock:', error);
  }

  const snapshot = getAdblockStateSnapshot();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window:adblock-state-changed', snapshot);
  }

  return snapshot;
});

ipcMain.handle('adblock:add-whitelist', async (_event, domain) => {
  const host = parseHost(domain);

  if (!host) {
    return getAdblockStateSnapshot();
  }

  adblockState.whitelist.add(host);

  try {
    await persistAdblockSettings();
  } catch (error) {
    console.error('Не удалось сохранить whitelist AdBlock:', error);
  }

  const snapshot = getAdblockStateSnapshot();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window:adblock-state-changed', snapshot);
  }

  return snapshot;
});

ipcMain.handle('adblock:remove-whitelist', async (_event, domain) => {
  const host = parseHost(domain);

  if (!host) {
    return getAdblockStateSnapshot();
  }

  adblockState.whitelist.delete(host);

  try {
    await persistAdblockSettings();
  } catch (error) {
    console.error('Не удалось сохранить whitelist AdBlock:', error);
  }

  const snapshot = getAdblockStateSnapshot();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window:adblock-state-changed', snapshot);
  }

  return snapshot;
});

ipcMain.handle('adblock:is-whitelisted', (_event, urlOrHost) => {
  const host = parseHost(urlOrHost);
  return isHostWhitelisted(host);
});

ipcMain.handle('browser-settings:get', () => {
  return getBrowserSettingsSnapshot();
});

ipcMain.handle('optimization:get-info', () => ({
  effectiveLowPower: EFFECTIVE_LOW_POWER,
  hardwareIsLowEnd: HARDWARE_IS_LOW_END,
  configuredMode: earlyOptimizationMode,
  hardwareInfo: getHardwareInfo()
}));

// ── Авто-обновления ─────────────────────────────────────────────────────────

ipcMain.handle('updater:get-version', () => {
  return app.getVersion();
});

ipcMain.handle('updater:check', async () => {
  if (isDev) {
    return { isDev: true, currentVersion: app.getVersion() };
  }

  try {
    const result = await autoUpdater.checkForUpdates();
    return { ok: true, currentVersion: app.getVersion(), updateInfo: result?.updateInfo ?? null };
  } catch (error) {
    throw new Error(String(error?.message ?? error));
  }
});

ipcMain.on('updater:start-download', () => {
  if (!isDev) {
    autoUpdater.downloadUpdate().catch((err) => {
      sendToRenderer('updater:error', String(err?.message ?? err));
    });
  }
});

ipcMain.on('updater:install-now', () => {
  if (!isDev) {
    autoUpdater.quitAndInstall(false, true);
  }
});

// ── Вспомогательные IPC (контекстное меню) ──────────────────────────────────

ipcMain.on('ctx:write-clipboard', (_event, text) => {
  clipboard.writeText(String(text ?? ''));
});

ipcMain.handle('ctx:read-clipboard', () => {
  return clipboard.readText();
});

ipcMain.on('ctx:download-url', (_event, url, webContentsId) => {
  try {
    const { webContents } = require('electron');
    const wc = webContents.fromId(webContentsId);

    if (wc && !wc.isDestroyed()) {
      wc.downloadURL(url);
    } else {
      mainWindow?.webContents.downloadURL(url);
    }
  } catch {
    mainWindow?.webContents.downloadURL(url);
  }
});

ipcMain.on('ctx:open-devtools', (_event, webContentsId) => {
  try {
    const { webContents } = require('electron');
    const wc = webContents.fromId(webContentsId);

    if (wc && !wc.isDestroyed()) {
      wc.openDevTools({ mode: 'detach' });
    }
  } catch {}
});

ipcMain.handle('browser-settings:update', async (_event, nextSettings) => {
  const payload = nextSettings && typeof nextSettings === 'object' ? nextSettings : {};

  if (payload.homePage !== undefined) browserSettingsState.homePage = normalizeHomePage(payload.homePage);
  if (payload.searchEngine !== undefined) browserSettingsState.searchEngine = normalizeSearchEngine(payload.searchEngine);
  if (payload.tabSleepSeconds !== undefined) browserSettingsState.tabSleepSeconds = normalizeTabSleepSeconds(payload.tabSleepSeconds);
  if (payload.optimizationMode !== undefined) browserSettingsState.optimizationMode = normalizeOptimizationMode(payload.optimizationMode);
  if (typeof payload.restoreTabs === 'boolean') browserSettingsState.restoreTabs = payload.restoreTabs;

  try {
    await persistBrowserSettings();
  } catch (error) {
    console.error('Не удалось сохранить настройки браузера:', error);
  }

  const snapshot = getBrowserSettingsSnapshot();

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('window:browser-settings-changed', snapshot);
  }

  return snapshot;
});

// ── Сохранение / восстановление вкладок сессии ──────────────────────────────

function getSessionTabsPath() {
  return path.join(app.getPath('userData'), SESSION_TABS_FILE);
}

ipcMain.handle('session:save-tabs', async (_event, tabs) => {
  try {
    const data = JSON.stringify(Array.isArray(tabs) ? tabs : [], null, 2);
    await fs.writeFile(getSessionTabsPath(), data, 'utf8');
    return true;
  } catch (err) {
    console.error('Не удалось сохранить сессию вкладок:', err);
    return false;
  }
});

ipcMain.handle('session:get-tabs', async () => {
  try {
    const raw = await fs.readFile(getSessionTabsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});

// ── История посещений ───────────────────────────────────────────────────────

function getHistoryPath() {
  return path.join(app.getPath('userData'), HISTORY_FILE);
}

async function loadHistory() {
  try {
    const raw = await fs.readFile(getHistoryPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveHistory(history) {
  const data = JSON.stringify(Array.isArray(history) ? history : [], null, 2);
  await fs.writeFile(getHistoryPath(), data, 'utf8');
}

ipcMain.handle('history:add', async (_event, entry) => {
  if (!entry || !entry.url) return false;

  // Пропускаем внутренние страницы
  if (entry.url.startsWith('file://') || entry.url.startsWith('about:')) return false;

  try {
    const history = await loadHistory();
    history.unshift({
      url: entry.url,
      title: entry.title || entry.url,
      timestamp: Date.now()
    });

    // Ограничиваем историю до 5000 записей
    if (history.length > 5000) history.length = 5000;

    await saveHistory(history);
    return true;
  } catch (err) {
    console.error('Не удалось добавить в историю:', err);
    return false;
  }
});

ipcMain.handle('history:get', async (_event, options = {}) => {
  try {
    const history = await loadHistory();
    const { search, limit = 500 } = options;

    let filtered = history;
    if (search) {
      const q = search.toLowerCase();
      filtered = history.filter(
        (h) => (h.title && h.title.toLowerCase().includes(q)) || h.url.toLowerCase().includes(q)
      );
    }

    return filtered.slice(0, limit);
  } catch {
    return [];
  }
});

ipcMain.handle('history:clear', async () => {
  try {
    await saveHistory([]);
    return true;
  } catch (err) {
    console.error('Не удалось очистить историю:', err);
    return false;
  }
});

ipcMain.handle('history:delete', async (_event, timestamp) => {
  try {
    const history = await loadHistory();
    const filtered = history.filter((h) => h.timestamp !== timestamp);
    await saveHistory(filtered);
    return filtered.slice(0, 500);
  } catch {
    return [];
  }
});

// ── Очистка кэша браузера ───────────────────────────────────────────────────

ipcMain.handle('cache:get-size', async () => {
  try {
    const blockedSession = session.fromPartition(PARTITION_BLOCKED);
    const openSession = session.fromPartition(PARTITION_OPEN);
    const blockedSize = await blockedSession.getCacheSize();
    const openSize = await openSession.getCacheSize();
    return { total: blockedSize + openSize, blocked: blockedSize, open: openSize };
  } catch {
    return { total: 0, blocked: 0, open: 0 };
  }
});

ipcMain.handle('cache:clear', async (_event, options = {}) => {
  try {
    const blockedSession = session.fromPartition(PARTITION_BLOCKED);
    const openSession = session.fromPartition(PARTITION_OPEN);

    // Очистка кэша
    await blockedSession.clearCache();
    await openSession.clearCache();

    // Очистка данных хранилищ если запрошено
    if (options.clearStorage) {
      await blockedSession.clearStorageData();
      await openSession.clearStorageData();
    }

    // Очистка cookies если запрошено
    if (options.clearCookies) {
      await blockedSession.clearData({ dataTypes: ['cookies'] });
      await openSession.clearData({ dataTypes: ['cookies'] });
    }

    return true;
  } catch (err) {
    console.error('Не удалось очистить кэш:', err);
    return false;
  }
});