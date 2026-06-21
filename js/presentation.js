/**
 * Central presentation state machine
 */

import * as api from './api.js';

/**
 * Create presentation state manager
 */
export function createPresentationState(options = {}) {
  const state = {
    reference: null,
    translationId: options.translationId || 'web',
    translationName: '',
    bookId: null,
    bookName: null,
    chapter: null,
    activeVerse: null,
    verses: [],
    chapterCache: null,
    chapterCacheComplete: false,
    screenMode: 'verse',
    fontSizeOffset: options.fontSizeOffset || 0,
    themeId: options.themeId || 'dark',
    books: [],
    loading: false,
    error: null
  };

  const listeners = [];

  function notify() {
    for (const fn of listeners) {
      fn(getSnapshot());
    }
  }

  function getSnapshot() {
    return {
      reference: state.reference,
      translationId: state.translationId,
      translationName: state.translationName,
      bookId: state.bookId,
      bookName: state.bookName,
      chapter: state.chapter,
      activeVerse: state.activeVerse,
      verses: [...state.verses],
      screenMode: state.screenMode,
      fontSizeOffset: state.fontSizeOffset,
      themeId: state.themeId,
      loading: state.loading,
      error: state.error
    };
  }

  async function ensureBooks() {
    if (state.books.length) return state.books;
    state.books = await api.getBookMetadata(state.translationId);
    return state.books;
  }

  function applyPassageData(data, mode = 'verse') {
    state.reference = data.reference;
    state.translationId = data.translationId;
    state.translationName = data.translationName;
    state.bookId = data.bookId;
    state.bookName = data.bookName;
    state.chapter = data.chapter;
    state.verses = data.verses;
    state.chapterCache = data.verses;
    state.chapterCacheComplete = mode === 'chapter' || data.verses.length > 1;
    state.activeVerse = data.activeVerse ?? data.verses[0]?.verse ?? null;
    state.screenMode = mode;
    state.error = null;
    notify();
    return getSnapshot();
  }

  async function loadReference(reference) {
    state.loading = true;
    state.error = null;
    notify();

    try {
      const data = await api.search(reference, state.translationId);
      const mode = data.verses.length > 1 && !data.activeVerse ? 'chapter' : 'verse';
      return applyPassageData(data, mode);
    } catch (err) {
      state.error = err.message || 'Failed to load passage';
      throw err;
    } finally {
      state.loading = false;
      notify();
    }
  }

  async function loadChapter(bookId, chapter) {
    state.loading = true;
    state.error = null;
    notify();

    try {
      const data = await api.getChapter(bookId, chapter, state.translationId);
      return applyPassageData(data, 'chapter');
    } catch (err) {
      state.error = err.message || 'Failed to load chapter';
      throw err;
    } finally {
      state.loading = false;
      notify();
    }
  }

  async function ensureChapterCache() {
    if (state.chapterCacheComplete && state.chapterCache?.length) {
      return state.chapterCache;
    }
    if (!state.bookId || !state.chapter) return [];
    const data = await api.getChapter(state.bookId, state.chapter, state.translationId);
    state.chapterCache = data.verses;
    state.chapterCacheComplete = true;
    return state.chapterCache;
  }

  function setActiveVerse(verseNum) {
    state.activeVerse = verseNum;
    state.screenMode = 'verse';
    const pool = state.chapterCache || state.verses;
    const verse = pool.find((v) => v.verse === verseNum);
    if (verse) {
      state.verses = [verse];
    }
    if (verse && state.bookName) {
      state.reference = `${state.bookName} ${state.chapter}:${verseNum}`;
    }
    notify();
    return getSnapshot();
  }

  async function navigateNextVerse() {
    await ensureChapterCache();
    const verses = state.chapterCache || state.verses;
    if (!verses.length) return getSnapshot();

    const currentIdx = verses.findIndex((v) => v.verse === state.activeVerse);
    if (currentIdx >= 0 && currentIdx < verses.length - 1) {
      return setActiveVerse(verses[currentIdx + 1].verse);
    }

    return navigateNextChapter();
  }

  async function navigatePrevVerse() {
    await ensureChapterCache();
    const verses = state.chapterCache || state.verses;
    if (!verses.length) return getSnapshot();

    const currentIdx = verses.findIndex((v) => v.verse === state.activeVerse);
    if (currentIdx > 0) {
      return setActiveVerse(verses[currentIdx - 1].verse);
    }

    return navigatePrevChapter(true);
  }

  async function navigateNextChapter() {
    await ensureBooks();
    const bookIdx = state.books.findIndex((b) => b.id === state.bookId);
    if (bookIdx < 0) return getSnapshot();

    const book = state.books[bookIdx];
    if (state.chapter < book.chapters) {
      const data = await api.getChapter(state.bookId, state.chapter + 1, state.translationId);
      const snap = applyPassageData(data, 'chapter');
      return setActiveVerse(data.verses[0]?.verse ?? 1);
    }

    if (bookIdx < state.books.length - 1) {
      const nextBook = state.books[bookIdx + 1];
      const data = await api.getChapter(nextBook.id, 1, state.translationId);
      const snap = applyPassageData(data, 'chapter');
      return setActiveVerse(data.verses[0]?.verse ?? 1);
    }

    return getSnapshot();
  }

  async function navigatePrevChapter(lastVerse = false) {
    await ensureBooks();
    const bookIdx = state.books.findIndex((b) => b.id === state.bookId);
    if (bookIdx < 0) return getSnapshot();

    if (state.chapter > 1) {
      const data = await api.getChapter(state.bookId, state.chapter - 1, state.translationId);
      applyPassageData(data, 'chapter');
      const targetVerse = lastVerse
        ? data.verses[data.verses.length - 1]?.verse
        : data.verses[0]?.verse;
      return setActiveVerse(targetVerse ?? 1);
    }

    if (bookIdx > 0) {
      const prevBook = state.books[bookIdx - 1];
      const data = await api.getChapter(prevBook.id, prevBook.chapters, state.translationId);
      applyPassageData(data, 'chapter');
      const targetVerse = lastVerse
        ? data.verses[data.verses.length - 1]?.verse
        : data.verses[0]?.verse;
      return setActiveVerse(targetVerse ?? 1);
    }

    return getSnapshot();
  }

  function applyBlackScreen() {
    state.screenMode = 'black';
    notify();
    return getSnapshot();
  }

  function applyWhiteScreen() {
    state.screenMode = 'white';
    notify();
    return getSnapshot();
  }

  function setFontSize(offset) {
    state.fontSizeOffset = Math.max(-5, Math.min(10, offset));
    notify();
    return getSnapshot();
  }

  function adjustFontSize(delta) {
    return setFontSize(state.fontSizeOffset + delta);
  }

  function resetFontSize() {
    return setFontSize(0);
  }

  function setTheme(themeId) {
    state.themeId = themeId;
    notify();
    return getSnapshot();
  }

  function setTranslation(translationId) {
    state.translationId = translationId;
    state.books = [];
    state.chapterCache = null;
    state.chapterCacheComplete = false;
    notify();
    return getSnapshot();
  }

  function subscribe(fn) {
    listeners.push(fn);
    return () => {
      const idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  return {
    getSnapshot,
    subscribe,
    loadReference,
    loadChapter,
    setActiveVerse,
    navigateNextVerse,
    navigatePrevVerse,
    navigateNextChapter,
    navigatePrevChapter,
    applyBlackScreen,
    applyWhiteScreen,
    setFontSize,
    adjustFontSize,
    resetFontSize,
    setTheme,
    setTranslation,
    ensureBooks
  };
}
