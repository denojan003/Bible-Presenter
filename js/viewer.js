/**
 * Viewer page — congregation display
 */

import { PresentationChannel, MESSAGE_TYPES } from './communication.js';
import { applyTheme } from './theme.js';
import { escapeHtml } from './utils.js';
import * as fullscreen from './fullscreen.js';
import { DEFAULT_VIEWER_FONT, getViewerFontScale } from './viewerFont.js';

const channel = new PresentationChannel('viewer');

const els = {
  viewer: document.getElementById('viewer'),
  bookName: document.getElementById('book-name'),
  chapterNum: document.getElementById('chapter-num'),
  verseContainer: document.getElementById('verse-container'),
  footer: document.getElementById('viewer-footer'),
  overlay: document.getElementById('screen-overlay'),
  instructionBanner: document.getElementById('instruction-banner')
};

let currentState = {
  screenMode: 'verse',
  themeId: 'dark',
  verses: [],
  activeVerse: null,
  bookName: '',
  chapter: null,
  translationName: ''
};

let viewerFont = { ...DEFAULT_VIEWER_FONT };

let instructionTimer = null;
let fitFrame = null;

function isChapterView() {
  const { screenMode, verses } = currentState;
  return screenMode === 'chapter' || verses.length > 1;
}

function applyViewerFontSettings() {
  const scale = getViewerFontScale(viewerFont);
  els.viewer?.style.setProperty('--viewer-font-scale', String(scale));

  const scrollMode = viewerFont.chapterMode === 'scroll' && isChapterView();
  document.documentElement.classList.toggle('viewer-chapter-scroll', scrollMode);
  els.viewer?.classList.toggle('chapter-scroll-mode', scrollMode);
}

/**
 * Binary search fit scale so all chapter content fits on screen
 */
function fitChapterToScreen(viewer, maxHeight, maxWidth) {
  let lo = 0.08;
  let hi = 1.5;
  let best = lo;

  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    viewer.style.setProperty('--fit-scale', String(mid));
    void viewer.offsetHeight;
    const fits = viewer.scrollHeight <= maxHeight && viewer.scrollWidth <= maxWidth;
    if (fits) {
      best = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  viewer.style.setProperty('--fit-scale', String(best));
}

/**
 * Scale single-verse content to fill the projector screen
 */
function fitVerseToScreen(viewer, maxHeight, maxWidth) {
  viewer.style.setProperty('--fit-scale', '1');
  void viewer.offsetHeight;

  let contentH = viewer.scrollHeight;
  let contentW = viewer.scrollWidth;
  let scale = 1;
  const maxScale = 10;

  if (contentH > maxHeight) {
    scale = maxHeight / contentH;
  } else if (contentH < maxHeight * 0.82) {
    scale = Math.min((maxHeight * 0.92) / contentH, maxScale);
  }

  if (contentW * scale > maxWidth) {
    scale = Math.min(scale, maxWidth / contentW);
  }

  scale = Math.max(0.5, Math.min(scale, maxScale));
  viewer.style.setProperty('--fit-scale', String(scale));
  void viewer.offsetHeight;

  if (viewer.scrollHeight > maxHeight) {
    scale *= maxHeight / viewer.scrollHeight;
    viewer.style.setProperty('--fit-scale', String(Math.max(0.5, scale)));
  }
}

function fitToScreen() {
  const viewer = els.viewer;
  if (!viewer) return;

  const { screenMode, verses } = currentState;
  if (screenMode === 'black' || screenMode === 'white' || !verses.length) {
    viewer.style.setProperty('--fit-scale', '1');
    return;
  }

  applyViewerFontSettings();

  const chapterFit = isChapterView() && viewerFont.chapterMode === 'fit';
  viewer.classList.toggle('viewer-chapter-fit', chapterFit);

  if (viewerFont.chapterMode === 'scroll' && isChapterView()) {
    viewer.style.setProperty('--fit-scale', '1');
    return;
  }

  const maxHeight = window.innerHeight * 0.96;
  const maxWidth = window.innerWidth * 0.98;

  if (isChapterView()) {
    viewer.style.setProperty('--fit-scale', '1');
    void viewer.offsetHeight;
    fitChapterToScreen(viewer, maxHeight, maxWidth);
  } else {
    fitVerseToScreen(viewer, maxHeight, maxWidth);
  }
}

function scheduleFitToScreen() {
  if (fitFrame) cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(() => {
    fitFrame = requestAnimationFrame(fitToScreen);
  });
}

function render() {
  const { screenMode, verses, activeVerse, bookName, chapter, translationName } = currentState;

  if (screenMode === 'black') {
    els.overlay.hidden = false;
    els.overlay.dataset.mode = 'black';
    els.bookName.textContent = '';
    els.chapterNum.textContent = '';
    els.verseContainer.innerHTML = '';
    els.footer.textContent = '';
    document.documentElement.classList.remove('viewer-chapter-scroll');
    return;
  }

  if (screenMode === 'white') {
    els.overlay.hidden = false;
    els.overlay.dataset.mode = 'white';
    els.bookName.textContent = '';
    els.chapterNum.textContent = '';
    els.verseContainer.innerHTML = '';
    els.footer.textContent = '';
    document.documentElement.classList.remove('viewer-chapter-scroll');
    return;
  }

  els.overlay.hidden = true;
  els.overlay.removeAttribute('data-mode');

  if (!verses.length) {
    els.bookName.textContent = '';
    els.chapterNum.textContent = '';
    els.verseContainer.innerHTML = '<p class="presentation-display__empty">Waiting for presentation…</p>';
    els.footer.textContent = '';
    return;
  }

  els.bookName.textContent = bookName || '';
  els.chapterNum.textContent = chapter ? `Chapter ${chapter}` : '';

  const showAll = isChapterView();
  const html = verses.map((v) => {
    const isActive = v.verse === activeVerse;
    const classes = ['verse'];
    if (showAll && activeVerse && !isActive) classes.push('verse--dimmed');
    if (isActive) classes.push('verse--active');
    return `<p class="${classes.join(' ')}"><sup class="verse-num">${v.verse}</sup>${escapeHtml(v.text)}</p>`;
  }).join('');

  els.verseContainer.innerHTML = html;
  els.footer.textContent = translationName || '';
  applyViewerFontSettings();
  scheduleFitToScreen();
}

function applyViewerFontFromPayload(payload) {
  viewerFont = {
    offset: payload.offset ?? viewerFont.offset,
    preset: payload.preset ?? viewerFont.preset,
    chapterMode: payload.chapterMode ?? viewerFont.chapterMode
  };
  applyViewerFontSettings();
  scheduleFitToScreen();
}

function updateFromPayload(payload) {
  if (!payload) return;
  currentState = {
    ...currentState,
    ...payload,
    verses: payload.verses || currentState.verses
  };
  applyTheme(currentState.themeId);
  render();
}

function showInstruction(message, durationMs = 15000) {
  if (!message) {
    els.instructionBanner.hidden = true;
    return;
  }
  els.instructionBanner.textContent = message;
  els.instructionBanner.hidden = false;
  clearTimeout(instructionTimer);
  instructionTimer = setTimeout(() => {
    els.instructionBanner.hidden = true;
  }, durationMs);
}

function handleMessage({ type, payload }) {
  switch (type) {
    case MESSAGE_TYPES.SET_VERSE:
    case MESSAGE_TYPES.SET_CHAPTER:
      updateFromPayload({ ...payload, screenMode: payload.screenMode || 'verse' });
      break;
    case MESSAGE_TYPES.BLACK_SCREEN:
      currentState.screenMode = 'black';
      render();
      break;
    case MESSAGE_TYPES.WHITE_SCREEN:
      currentState.screenMode = 'white';
      render();
      break;
    case MESSAGE_TYPES.SET_VIEWER_FONT:
      applyViewerFontFromPayload(payload);
      break;
    case MESSAGE_TYPES.SET_FONT_SIZE:
      break;
    case MESSAGE_TYPES.SET_THEME:
      currentState.themeId = payload.themeId || 'dark';
      applyTheme(currentState.themeId);
      break;
    case MESSAGE_TYPES.REQUEST_FULLSCREEN:
      fullscreen.requestFullscreen().then((result) => {
        channel.send(MESSAGE_TYPES.FULLSCREEN_STATE, {
          isFullscreen: result.success,
          error: result.error
        });
        if (result.success) showInstruction(null);
      });
      break;
    case MESSAGE_TYPES.EXIT_FULLSCREEN:
      fullscreen.exitFullscreen();
      break;
    case MESSAGE_TYPES.SHOW_INSTRUCTION:
      showInstruction(payload.message, payload.durationMs);
      break;
    default:
      break;
  }
}

function handleKeydown(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  switch (e.key) {
    case 'ArrowRight':
      e.preventDefault();
      channel.send(MESSAGE_TYPES.NEXT_VERSE);
      break;
    case 'ArrowLeft':
      e.preventDefault();
      channel.send(MESSAGE_TYPES.PREVIOUS_VERSE);
      break;
    case 'Escape':
      fullscreen.exitFullscreen();
      break;
    default:
      break;
  }
}

function init() {
  applyTheme('dark');
  applyViewerFontSettings();
  render();

  channel.onMessage(handleMessage);
  channel.send(MESSAGE_TYPES.VIEWER_READY, { at: Date.now() });

  document.addEventListener('keydown', handleKeydown);

  fullscreen.onFullscreenChange((isFs) => {
    channel.send(MESSAGE_TYPES.FULLSCREEN_STATE, { isFullscreen: isFs });
    if (isFs) showInstruction(null);
    scheduleFitToScreen();
  });

  window.addEventListener('resize', scheduleFitToScreen);

  const resizeObserver = new ResizeObserver(scheduleFitToScreen);
  resizeObserver.observe(els.viewer);
}

init();
