/**
 * localStorage persistence for preferences, favorites, history
 */

const PREFIX = 'church-pres-';

const KEYS = {
  RECENT: `${PREFIX}recent-searches`,
  FAVORITES: `${PREFIX}favorites`,
  HISTORY: `${PREFIX}history`,
  PREFERENCES: `${PREFIX}preferences`
};

function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn('Storage write failed:', err);
    return false;
  }
}

export function getPreferences() {
  return safeGet(KEYS.PREFERENCES, {
    translation: 'web',
    theme: 'dark',
    fontSize: 0,
    viewerFont: {
      offset: 0,
      preset: 'large',
      chapterMode: 'fit'
    }
  });
}

export function savePreferences(prefs) {
  const current = getPreferences();
  return safeSet(KEYS.PREFERENCES, { ...current, ...prefs });
}

export function getRecentSearches() {
  return safeGet(KEYS.RECENT, []);
}

export function addRecentSearch(reference) {
  if (!reference) return;
  const recent = getRecentSearches().filter((r) => r !== reference);
  recent.unshift(reference);
  safeSet(KEYS.RECENT, recent.slice(0, 10));
}

export function getFavorites() {
  return safeGet(KEYS.FAVORITES, []);
}

export function addFavorite(item) {
  const favorites = getFavorites();
  const exists = favorites.some(
    (f) => f.reference === item.reference && f.translation === item.translation
  );
  if (exists) return favorites;
  favorites.unshift(item);
  safeSet(KEYS.FAVORITES, favorites);
  return favorites;
}

export function removeFavorite(reference, translation) {
  const favorites = getFavorites().filter(
    (f) => !(f.reference === reference && f.translation === translation)
  );
  safeSet(KEYS.FAVORITES, favorites);
  return favorites;
}

export function getHistory() {
  return safeGet(KEYS.HISTORY, []);
}

export function addHistory(entry) {
  const history = getHistory();
  history.unshift({
    ...entry,
    timestamp: Date.now()
  });
  safeSet(KEYS.HISTORY, history.slice(0, 50));
  return history;
}

export function clearHistory() {
  safeSet(KEYS.HISTORY, []);
}
