/**
 * Presenter page controller
 */

import { createPresentationState } from './presentation.js';
import { PresentationChannel, MESSAGE_TYPES } from './communication.js';
import { getTranslations, getBookMetadata, getChapter, ApiError } from './api.js';
import {
  getPreferences,
  savePreferences,
  getRecentSearches,
  addRecentSearch,
  getFavorites,
  addFavorite,
  getHistory,
  addHistory
} from './storage.js';
import { applyTheme } from './theme.js';
import {
  detectCapabilities,
  formatClock,
  formatTimer,
  escapeHtml,
  showStatus
} from './utils.js';
import * as multiscreen from './multiscreen.js';
import { DEFAULT_VIEWER_FONT, VIEWER_FONT_PRESETS } from './viewerFont.js';

const prefs = getPreferences();
const channel = new PresentationChannel('presenter');
const presentation = createPresentationState({
  translationId: prefs.translation,
  fontSizeOffset: prefs.fontSize,
  themeId: prefs.theme
});

let viewerFont = { ...DEFAULT_VIEWER_FONT, ...(prefs.viewerFont || {}) };

let viewerWindow = null;
let timerStart = null;
let timerElapsed = 0;
let timerRunning = false;
let viewerFullscreen = false;
let timerInterval = null;
let clockInterval = null;
let statusInterval = null;
let debugInterval = null;
let booksCache = [];

const NT_FIRST_INDEX = 39;

const els = {
  searchInput: document.getElementById('search-input'),
  translationSelect: document.getElementById('translation-select'),
  bookSelect: document.getElementById('book-select'),
  chapterSelect: document.getElementById('chapter-select'),
  verseSelect: document.getElementById('verse-select'),
  btnPresentPicker: document.getElementById('btn-present-picker'),
  pickerStatus: document.getElementById('picker-status'),
  themeSelect: document.getElementById('theme-select'),
  searchError: document.getElementById('search-error'),
  statusBanner: document.getElementById('status-banner'),
  connectionDot: document.getElementById('connection-dot'),
  connectionStatus: document.getElementById('connection-status'),
  viewerStatus: document.getElementById('viewer-status'),
  clock: document.getElementById('clock'),
  timerDisplay: document.getElementById('timer-display'),
  btnTimerReset: document.getElementById('btn-timer-reset'),
  previewFrame: document.getElementById('preview-frame'),
  previewBook: document.getElementById('preview-book'),
  previewChapter: document.getElementById('preview-chapter'),
  previewVerses: document.getElementById('preview-verses'),
  previewFooter: document.getElementById('preview-footer'),
  currentReference: document.getElementById('current-reference'),
  currentTranslation: document.getElementById('current-translation'),
  currentViewerFont: document.getElementById('current-viewer-font'),
  viewerFontPreset: document.getElementById('viewer-font-preset'),
  viewerFontSlider: document.getElementById('viewer-font-slider'),
  viewerFontValue: document.getElementById('viewer-font-value'),
  viewerChapterMode: document.getElementById('viewer-chapter-mode'),
  recentList: document.getElementById('recent-list'),
  favoritesList: document.getElementById('favorites-list'),
  historyList: document.getElementById('history-list'),
  debugMonitor: document.getElementById('debug-monitor'),
  debugMonitors: document.getElementById('debug-monitors'),
  debugApi: document.getElementById('debug-api'),
  debugBroadcast: document.getElementById('debug-broadcast'),
  debugVerse: document.getElementById('debug-verse'),
  debugTranslation: document.getElementById('debug-translation'),
  debugFont: document.getElementById('debug-font'),
  debugFullscreen: document.getElementById('debug-fullscreen'),
  debugViewer: document.getElementById('debug-viewer'),
  debugCompat: document.getElementById('debug-compat'),
  debugSent: document.getElementById('debug-sent'),
  debugReceived: document.getElementById('debug-received')
};

function formatViewerFontLabel(vf) {
  const preset = VIEWER_FONT_PRESETS[vf.preset]?.label || vf.preset;
  const off = vf.offset;
  const suffix = off > 0 ? ` +${off}` : off < 0 ? ` ${off}` : '';
  return `${preset}${suffix}`;
}

function syncViewerFontUI() {
  if (els.viewerFontPreset) els.viewerFontPreset.value = viewerFont.preset;
  if (els.viewerFontSlider) els.viewerFontSlider.value = String(viewerFont.offset);
  if (els.viewerChapterMode) els.viewerChapterMode.value = viewerFont.chapterMode;
  if (els.viewerFontValue) {
    els.viewerFontValue.textContent = viewerFont.offset > 0
      ? `+${viewerFont.offset}`
      : String(viewerFont.offset);
  }
  if (els.currentViewerFont) {
    els.currentViewerFont.textContent = formatViewerFontLabel(viewerFont);
  }
}

function broadcastViewerFont() {
  channel.send(MESSAGE_TYPES.SET_VIEWER_FONT, { ...viewerFont });
  savePreferences({ viewerFont: { ...viewerFont } });
  syncViewerFontUI();
}

function setViewerFont(updates) {
  viewerFont = { ...viewerFont, ...updates };
  broadcastViewerFont();
}

function handleViewerFontOffset(delta) {
  if (delta === 0) {
    viewerFont = { ...DEFAULT_VIEWER_FONT };
  } else {
    const next = viewerFont.offset + delta;
    viewerFont.offset = Math.max(-5, Math.min(15, next));
  }
  broadcastViewerFont();
}

function buildPayload(snapshot) {
  return {
    reference: snapshot.reference,
    translationId: snapshot.translationId,
    translationName: snapshot.translationName,
    bookId: snapshot.bookId,
    bookName: snapshot.bookName,
    chapter: snapshot.chapter,
    activeVerse: snapshot.activeVerse,
    verses: snapshot.verses,
    screenMode: snapshot.screenMode,
    fontSizeOffset: snapshot.fontSizeOffset,
    themeId: snapshot.themeId
  };
}

function broadcastState(snapshot, type = MESSAGE_TYPES.SET_VERSE) {
  channel.send(type, buildPayload(snapshot));
  startTimerIfNeeded();
}

function startTimerIfNeeded() {
  if (!timerRunning && timerStart === null) {
    timerStart = Date.now();
    timerRunning = true;
  }
}

function resetTimer() {
  timerStart = null;
  timerElapsed = 0;
  timerRunning = false;
  els.timerDisplay.textContent = '00:00';
}

function updateTimer() {
  if (!timerRunning || timerStart === null) return;
  const elapsed = timerElapsed + (Date.now() - timerStart);
  els.timerDisplay.textContent = formatTimer(elapsed);
}

function updateClock() {
  els.clock.textContent = formatClock();
}

function updateConnectionStatus() {
  const status = channel.getConnectionStatus();
  els.connectionDot.className = `status-dot status-dot--${status}`;
  const labels = {
    connected: 'Connected',
    waiting: 'Waiting…',
    disconnected: 'Disconnected'
  };
  els.connectionStatus.textContent = labels[status] || status;
}

function updateViewerStatus() {
  const open = multiscreen.isViewerOpen(viewerWindow);
  let label = 'Closed';
  if (open) {
    const snap = presentation.getSnapshot();
    if (snap.screenMode === 'black') label = 'Black';
    else if (snap.screenMode === 'white') label = 'White';
    else if (viewerFullscreen) label = 'Fullscreen';
    else label = 'Open';
  }
  els.viewerStatus.textContent = label;
}

function applyPreviewFontScale() {
  els.previewFrame.style.setProperty('--font-scale', '1');
}

function renderPreview(snapshot) {
  applyTheme(snapshot.themeId, els.previewFrame);
  els.previewFrame.dataset.theme = snapshot.themeId;
  applyPreviewFontScale();

  if (snapshot.screenMode === 'black') {
    els.previewFrame.style.background = '#000';
    els.previewVerses.innerHTML = '';
    els.previewBook.textContent = '';
    els.previewChapter.textContent = '';
    els.previewFooter.textContent = '';
    return;
  }

  if (snapshot.screenMode === 'white') {
    els.previewFrame.style.background = '#fff';
    els.previewVerses.innerHTML = '';
    els.previewBook.textContent = '';
    els.previewChapter.textContent = '';
    els.previewFooter.textContent = '';
    return;
  }

  els.previewFrame.style.background = '';

  if (!snapshot.verses?.length) {
    els.previewBook.textContent = '';
    els.previewChapter.textContent = '';
    els.previewVerses.innerHTML = '<p class="presentation-display__empty">Search for a passage to begin</p>';
    els.previewFooter.textContent = '';
    return;
  }

  els.previewBook.textContent = snapshot.bookName || '';
  els.previewChapter.textContent = snapshot.chapter ? `Chapter ${snapshot.chapter}` : '';

  const showAll = snapshot.screenMode === 'chapter' || snapshot.verses.length > 1;

  els.previewVerses.innerHTML = snapshot.verses.map((v) => {
    const isActive = v.verse === snapshot.activeVerse;
    const classes = ['verse'];
    if (showAll && snapshot.activeVerse && !isActive) classes.push('verse--dimmed');
    return `<p class="${classes.join(' ')}"><sup class="verse-num">${v.verse}</sup>${escapeHtml(v.text)}</p>`;
  }).join('');

  els.previewFooter.textContent = snapshot.translationName || '';
}

function updateStatusBar(snapshot) {
  els.currentReference.textContent = snapshot.reference || '—';
  els.currentTranslation.textContent = snapshot.translationName || snapshot.translationId || '—';
  syncViewerFontUI();
}

function renderSidebar() {
  const recent = getRecentSearches();
  els.recentList.innerHTML = recent.length
    ? recent.map((r) => `<li><button type="button" data-ref="${escapeHtml(r)}">${escapeHtml(r)}</button></li>`).join('')
    : '<li class="sidebar-meta">No recent searches</li>';

  const favorites = getFavorites();
  els.favoritesList.innerHTML = favorites.length
    ? favorites.map((f) => `<li><button type="button" data-ref="${escapeHtml(f.reference)}" data-translation="${escapeHtml(f.translation)}">${escapeHtml(f.reference)}</button></li>`).join('')
    : '<li class="sidebar-meta">No favorites yet</li>';

  const history = getHistory();
  els.historyList.innerHTML = history.length
    ? history.slice(0, 15).map((h) => {
        const date = new Date(h.timestamp).toLocaleTimeString();
        return `<li><button type="button" data-ref="${escapeHtml(h.reference)}">${escapeHtml(h.reference)} <span class="sidebar-meta">${date}</span></button></li>`;
      }).join('')
    : '<li class="sidebar-meta">No history yet</li>';
}

function onStateChange(snapshot) {
  renderPreview(snapshot);
  updateStatusBar(snapshot);
  updateViewerStatus();
  syncPickerFromSnapshot(snapshot);
}

async function afterPresent(snap, label) {
  addRecentSearch(label || snap.reference);
  addHistory({ reference: snap.reference, translation: snap.translationId });
  savePreferences({ translation: snap.translationId });
  const msgType = snap.screenMode === 'chapter'
    ? MESSAGE_TYPES.SET_CHAPTER
    : MESSAGE_TYPES.SET_VERSE;
  broadcastState(snap, msgType);
  renderSidebar();
  syncPickerFromSnapshot(snap);
}

function setPickerStatus(message, type = '') {
  if (!els.pickerStatus) return;
  els.pickerStatus.textContent = message || '';
  els.pickerStatus.hidden = !message;
  els.pickerStatus.className = 'picker-status' + (type ? ` picker-status--${type}` : '');
}

function updatePresentButtonState() {
  const ready = els.bookSelect.value && els.chapterSelect.value;
  els.btnPresentPicker.disabled = !ready;
}

function populateBookSelect(books) {
  booksCache = books;
  const ot = books.slice(0, NT_FIRST_INDEX);
  const nt = books.slice(NT_FIRST_INDEX);

  const optionHtml = (list) => list.map((b) =>
    `<option value="${b.id}">${escapeHtml(b.name)}</option>`
  ).join('');

  els.bookSelect.innerHTML = `
    <option value="">— Select book —</option>
    <optgroup label="Old Testament">${optionHtml(ot)}</optgroup>
    <optgroup label="New Testament">${optionHtml(nt)}</optgroup>
  `;
}

function populateChapterSelect(bookId) {
  const book = booksCache.find((b) => b.id === bookId);
  els.chapterSelect.disabled = !book;
  els.verseSelect.disabled = true;
  els.verseSelect.innerHTML = '<option value="">—</option>';

  if (!book) {
    els.chapterSelect.innerHTML = '<option value="">—</option>';
    updatePresentButtonState();
    return;
  }

  const options = ['<option value="">— Chapter —</option>'];
  for (let c = 1; c <= book.chapters; c++) {
    options.push(`<option value="${c}">${c}</option>`);
  }
  els.chapterSelect.innerHTML = options.join('');
  els.chapterSelect.disabled = false;
  updatePresentButtonState();
}

async function populateVerseSelect(bookId, chapter) {
  const book = booksCache.find((b) => b.id === bookId);
  if (!book || !chapter) {
    els.verseSelect.disabled = true;
    els.verseSelect.innerHTML = '<option value="">—</option>';
    updatePresentButtonState();
    return;
  }

  els.verseSelect.disabled = true;
  els.verseSelect.innerHTML = '<option value="">Loading…</option>';
  setPickerStatus('Loading verses…', 'loading');

  try {
    const data = await getChapter(bookId, chapter, els.translationSelect.value);
    const options = [
      '<option value="all">Whole chapter</option>',
      ...data.verses.map((v) => `<option value="${v.verse}">${v.verse}</option>`)
    ];
    els.verseSelect.innerHTML = options.join('');
    els.verseSelect.disabled = false;
    els.verseSelect.value = data.verses.length === 1 ? String(data.verses[0].verse) : 'all';
    setPickerStatus('');
  } catch (err) {
    els.verseSelect.innerHTML = '<option value="">—</option>';
    setPickerStatus(err.message || 'Could not load verses.', 'error');
  }

  updatePresentButtonState();
}

function syncPickerFromSnapshot(snapshot) {
  if (!snapshot?.bookId || !booksCache.length) return;

  if (els.bookSelect.value !== snapshot.bookId) {
    els.bookSelect.value = snapshot.bookId;
    populateChapterSelect(snapshot.bookId);
  }

  if (snapshot.chapter) {
    els.chapterSelect.value = String(snapshot.chapter);
    els.chapterSelect.disabled = false;
  }

  const needsVerseLoad = els.verseSelect.options.length <= 1 ||
    els.verseSelect.options[0].value === '';

  if (needsVerseLoad && snapshot.bookId && snapshot.chapter) {
    populateVerseSelect(snapshot.bookId, snapshot.chapter).then(() => {
      applyVerseSelection(snapshot);
    });
    return;
  }

  applyVerseSelection(snapshot);
  updatePresentButtonState();
}

function applyVerseSelection(snapshot) {
  if (snapshot.screenMode === 'chapter' && snapshot.verses.length > 1) {
    const options = [
      '<option value="all">Whole chapter</option>',
      ...snapshot.verses.map((v) => `<option value="${v.verse}">${v.verse}</option>`)
    ];
    els.verseSelect.innerHTML = options.join('');
    els.verseSelect.disabled = false;
    els.verseSelect.value = 'all';
  } else if (snapshot.activeVerse) {
    const val = String(snapshot.activeVerse);
    if ([...els.verseSelect.options].some((o) => o.value === val)) {
      els.verseSelect.value = val;
    }
  }
  updatePresentButtonState();
}

async function loadBookPicker() {
  try {
    const books = await getBookMetadata(els.translationSelect.value);
    populateBookSelect(books);
  } catch {
    setPickerStatus('Could not load book list.', 'error');
  }
}

async function handlePickerPresent() {
  const bookId = els.bookSelect.value;
  const chapter = parseInt(els.chapterSelect.value, 10);
  const verseVal = els.verseSelect.value;

  if (!bookId || !chapter) return;

  const book = booksCache.find((b) => b.id === bookId);
  if (!book) return;

  els.searchError.hidden = true;
  setPickerStatus('');
  showStatus(els.statusBanner, '', 'info');
  presentation.setTranslation(els.translationSelect.value);

  try {
    let snap;
    let label;

    if (verseVal === 'all' || !verseVal) {
      snap = await presentation.loadChapter(bookId, chapter);
      label = `${book.name} ${chapter}`;
    } else {
      label = `${book.name} ${chapter}:${verseVal}`;
      snap = await presentation.loadReference(label);
    }

    els.searchInput.value = snap.reference;
    await afterPresent(snap, label);
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : 'Failed to load passage.';
    setPickerStatus(msg, 'error');
    if (err instanceof ApiError && err.code === 'NETWORK') {
      showStatus(els.statusBanner, msg, 'error');
    }
  }
}

async function onBookChange() {
  populateChapterSelect(els.bookSelect.value);
  setPickerStatus('');
}

async function onChapterChange() {
  const bookId = els.bookSelect.value;
  const chapter = parseInt(els.chapterSelect.value, 10);
  updatePresentButtonState();
  if (bookId && chapter) {
    await populateVerseSelect(bookId, chapter);
  }
}

async function onTranslationChange() {
  presentation.setTranslation(els.translationSelect.value);
  savePreferences({ translation: els.translationSelect.value });
  await loadBookPicker();
  if (els.bookSelect.value && els.chapterSelect.value) {
    await populateVerseSelect(
      els.bookSelect.value,
      parseInt(els.chapterSelect.value, 10)
    );
  }
}

async function handleSearch(reference) {
  const query = (reference || els.searchInput.value).trim();
  if (!query) return;

  els.searchError.hidden = true;
  showStatus(els.statusBanner, '', 'info');

  try {
    presentation.setTranslation(els.translationSelect.value);
    const snap = await presentation.loadReference(query);
    els.searchInput.value = snap.reference;
    await afterPresent(snap, query);
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : 'Failed to load passage.';
    els.searchError.textContent = msg;
    els.searchError.hidden = false;
    if (err instanceof ApiError && err.code === 'NETWORK') {
      showStatus(els.statusBanner, msg, 'error');
    }
  }
}

async function handleNavigation(action) {
  try {
    let snap;
    switch (action) {
      case 'next-verse':
        snap = await presentation.navigateNextVerse();
        break;
      case 'prev-verse':
        snap = await presentation.navigatePrevVerse();
        break;
      case 'next-chapter':
        snap = await presentation.navigateNextChapter();
        break;
      case 'prev-chapter':
        snap = await presentation.navigatePrevChapter();
        break;
      default:
        return;
    }
    broadcastState(snap);
    addHistory({ reference: snap.reference, translation: snap.translationId });
    renderSidebar();
    syncPickerFromSnapshot(snap);
  } catch (err) {
    showStatus(els.statusBanner, err.message || 'Navigation failed.', 'error');
  }
}

async function openViewer(screenIndex = null) {
  const result = screenIndex !== null
    ? await multiscreen.openViewerWindow(screenIndex)
    : await multiscreen.openViewerWindow();
  return finishOpenViewer(result);
}

async function viewOnSecondMonitor() {
  const result = await multiscreen.openViewerOnSecondMonitor(viewerWindow);
  return finishOpenViewer(result);
}

function finishOpenViewer(result) {
  if (!result.success) {
    showStatus(els.statusBanner, result.error || 'Could not open viewer.', 'error');
    return result;
  }

  viewerWindow = result.windowRef;

  if (result.label) {
    showStatus(
      els.statusBanner,
      `Viewer opened on ${result.label}. Click Fullscreen Viewer when ready.`,
      'info'
    );
  } else if (result.instruction) {
    channel.send(MESSAGE_TYPES.SHOW_INSTRUCTION, {
      message: result.instruction,
      durationMs: 20000
    });
    showStatus(els.statusBanner, result.instruction, 'warning');
  } else {
    showStatus(els.statusBanner, 'Viewer opened.', 'info');
  }

  channel.startHeartbeat();
  updateViewerStatus();

  setTimeout(() => {
    const snap = presentation.getSnapshot();
    if (snap.verses.length) {
      broadcastState(snap);
    }
    channel.send(MESSAGE_TYPES.SET_THEME, { themeId: snap.themeId });
    broadcastViewerFont();
  }, 500);

  return result;
}

async function presentOnSecondMonitor() {
  await viewOnSecondMonitor();
}

async function chooseMonitor() {
  const { screens, error } = await multiscreen.getAvailableScreens();

  if (!screens.length) {
    if (error) {
      showStatus(els.statusBanner, `${error} Using extended display estimate instead.`, 'warning');
    }
    await viewOnSecondMonitor();
    return;
  }

  const selected = await multiscreen.showMonitorDialog(screens);
  if (selected === null) return;
  await openViewer(selected);
}

function requestViewerFullscreen() {
  if (!multiscreen.isViewerOpen(viewerWindow)) {
    showStatus(els.statusBanner, 'Open the viewer first.', 'warning');
    return;
  }
  channel.send(MESSAGE_TYPES.REQUEST_FULLSCREEN);
}

function handleBlackScreen() {
  const snap = presentation.applyBlackScreen();
  channel.send(MESSAGE_TYPES.BLACK_SCREEN);
  renderPreview(snap);
  updateViewerStatus();
}

function handleWhiteScreen() {
  const snap = presentation.applyWhiteScreen();
  channel.send(MESSAGE_TYPES.WHITE_SCREEN);
  renderPreview(snap);
  updateViewerStatus();
}

function handleThemeChange(themeId) {
  const snap = presentation.setTheme(themeId);
  channel.send(MESSAGE_TYPES.SET_THEME, { themeId });
  savePreferences({ theme: themeId });
  renderPreview(snap);
}

async function loadTranslations() {
  try {
    const translations = await getTranslations();
    els.translationSelect.innerHTML = translations.map((t) =>
      `<option value="${t.id}">${escapeHtml(t.name)}</option>`
    ).join('');
    els.translationSelect.value = prefs.translation;
    els.debugApi.textContent = 'Available';
  } catch {
    els.debugApi.textContent = 'Unavailable';
    showStatus(els.statusBanner, 'Could not load translations. Check your connection.', 'error');
  }
}

async function updateDebugPanel() {
  const snap = presentation.getSnapshot();
  const caps = detectCapabilities();
  const { screens } = await multiscreen.getAvailableScreens();
  const log = channel.getMessageLog();

  const primary = screens.find((s) => s.isPrimary);
  els.debugMonitor.textContent = primary
    ? `${primary.label} (${primary.width}×${primary.height})`
    : `${window.screen.width}×${window.screen.height}`;
  els.debugMonitors.textContent = screens.length
    ? screens.map((s) => s.label).join(', ')
    : 'Not available';
  els.debugBroadcast.textContent = caps.broadcastChannel ? 'Supported' : 'Not supported';
  els.debugVerse.textContent = snap.reference || '—';
  els.debugTranslation.textContent = snap.translationName || '—';
  els.debugFont.textContent = formatViewerFontLabel(viewerFont);
  els.debugFullscreen.textContent = viewerFullscreen ? 'Yes' : 'No';
  els.debugViewer.textContent = channel.getConnectionStatus();
  els.debugCompat.textContent = Object.entries(caps)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ');
  els.debugSent.textContent = JSON.stringify(log.sent.slice(0, 10), null, 2);
  els.debugReceived.textContent = JSON.stringify(log.received.slice(0, 10), null, 2);
}

function handleChannelMessage({ type, payload }) {
  switch (type) {
    case MESSAGE_TYPES.NEXT_VERSE:
      handleNavigation('next-verse');
      break;
    case MESSAGE_TYPES.PREVIOUS_VERSE:
      handleNavigation('prev-verse');
      break;
    case MESSAGE_TYPES.NEXT_CHAPTER:
      handleNavigation('next-chapter');
      break;
    case MESSAGE_TYPES.PREVIOUS_CHAPTER:
      handleNavigation('prev-chapter');
      break;
    case MESSAGE_TYPES.FULLSCREEN_STATE:
      viewerFullscreen = payload.isFullscreen;
      if (payload.error) {
        showStatus(els.statusBanner, payload.error, 'error');
      }
      updateViewerStatus();
      break;
    case MESSAGE_TYPES.VIEWER_READY:
      channel.viewerReady = true;
      channel.lastPongAt = Date.now();
      break;
    default:
      break;
  }
}

function handleKeydown(e) {
  const inSearch = document.activeElement === els.searchInput;

  if (e.ctrlKey && e.key === 'l') {
    e.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
    return;
  }

  if (inSearch && !['Escape', 'Enter'].includes(e.key)) return;

  switch (e.key) {
    case 'ArrowRight':
      e.preventDefault();
      handleNavigation('next-verse');
      break;
    case 'ArrowLeft':
      e.preventDefault();
      handleNavigation('prev-verse');
      break;
    case 'ArrowDown':
      e.preventDefault();
      handleNavigation('next-chapter');
      break;
    case 'ArrowUp':
      e.preventDefault();
      handleNavigation('prev-chapter');
      break;
    case 'f':
    case 'F':
      e.preventDefault();
      requestViewerFullscreen();
      break;
    case 'o':
    case 'O':
      e.preventDefault();
      viewOnSecondMonitor();
      break;
    case 'b':
    case 'B':
      e.preventDefault();
      handleBlackScreen();
      break;
    case 'w':
    case 'W':
      e.preventDefault();
      handleWhiteScreen();
      break;
    case '+':
    case '*':
      e.preventDefault();
      handleViewerFontOffset(1);
      break;
    case '-':
      e.preventDefault();
      handleViewerFontOffset(-1);
      break;
    case 'Escape':
      channel.send(MESSAGE_TYPES.EXIT_FULLSCREEN);
      viewerFullscreen = false;
      updateViewerStatus();
      break;
    case 'Enter':
      if (inSearch) {
        e.preventDefault();
        handleSearch();
      }
      break;
    default:
      break;
  }
}

function bindEvents() {
  document.getElementById('btn-search').addEventListener('click', () => handleSearch());
  document.getElementById('btn-present-picker').addEventListener('click', () => handlePickerPresent());
  els.bookSelect.addEventListener('change', onBookChange);
  els.chapterSelect.addEventListener('change', onChapterChange);
  document.getElementById('btn-prev-verse').addEventListener('click', () => handleNavigation('prev-verse'));
  document.getElementById('btn-next-verse').addEventListener('click', () => handleNavigation('next-verse'));
  document.getElementById('btn-prev-chapter').addEventListener('click', () => handleNavigation('prev-chapter'));
  document.getElementById('btn-next-chapter').addEventListener('click', () => handleNavigation('next-chapter'));
  document.getElementById('btn-open-viewer').addEventListener('click', () => openViewer());
  document.getElementById('btn-second-monitor').addEventListener('click', () => viewOnSecondMonitor());
  document.getElementById('btn-choose-monitor').addEventListener('click', () => chooseMonitor());
  document.getElementById('btn-fullscreen').addEventListener('click', () => requestViewerFullscreen());
  document.getElementById('btn-black').addEventListener('click', handleBlackScreen);
  document.getElementById('btn-white').addEventListener('click', handleWhiteScreen);
  document.getElementById('btn-viewer-font-increase').addEventListener('click', () => handleViewerFontOffset(1));
  document.getElementById('btn-viewer-font-decrease').addEventListener('click', () => handleViewerFontOffset(-1));
  document.getElementById('btn-viewer-font-reset').addEventListener('click', () => handleViewerFontOffset(0));
  els.viewerFontPreset?.addEventListener('change', () => {
    setViewerFont({ preset: els.viewerFontPreset.value });
  });
  els.viewerFontSlider?.addEventListener('input', () => {
    setViewerFont({ offset: parseInt(els.viewerFontSlider.value, 10) });
  });
  els.viewerChapterMode?.addEventListener('change', () => {
    setViewerFont({ chapterMode: els.viewerChapterMode.value });
  });
  els.btnTimerReset.addEventListener('click', resetTimer);

  els.translationSelect.addEventListener('change', () => onTranslationChange());

  els.themeSelect.addEventListener('change', () => handleThemeChange(els.themeSelect.value));

  els.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSearch();
    }
  });

  const sidebarClick = (e) => {
    const btn = e.target.closest('button[data-ref]');
    if (!btn) return;
    const ref = btn.dataset.ref;
    const translation = btn.dataset.translation;
    if (translation) {
      els.translationSelect.value = translation;
      presentation.setTranslation(translation);
    }
    els.searchInput.value = ref;
    handleSearch(ref);
  };

  els.recentList.addEventListener('click', sidebarClick);
  els.favoritesList.addEventListener('click', sidebarClick);
  els.historyList.addEventListener('click', sidebarClick);

  document.addEventListener('keydown', handleKeydown);
}

async function init() {
  els.themeSelect.value = prefs.theme;
  applyTheme(prefs.theme);

  presentation.subscribe(onStateChange);
  channel.onMessage(handleChannelMessage);

  bindEvents();
  syncViewerFontUI();
  renderSidebar();
  onStateChange(presentation.getSnapshot());

  await loadTranslations();
  await loadBookPicker();

  clockInterval = setInterval(updateClock, 1000);
  timerInterval = setInterval(updateTimer, 500);
  statusInterval = setInterval(() => {
    updateConnectionStatus();
    if (viewerWindow && viewerWindow.closed) {
      viewerWindow = null;
      channel.viewerReady = false;
    }
    updateViewerStatus();
  }, 1000);
  debugInterval = setInterval(updateDebugPanel, 2000);

  updateClock();
  updateConnectionStatus();
  updateDebugPanel();

  // Add favorite via double-click on preview reference
  els.currentReference.addEventListener('dblclick', () => {
    const snap = presentation.getSnapshot();
    if (!snap.reference) return;
    addFavorite({ reference: snap.reference, translation: snap.translationId });
    renderSidebar();
    showStatus(els.statusBanner, 'Added to favorites.', 'info');
  });
}

init();
