/**
 * Shared utilities for Church Bible Presentation System
 */

const BOOK_NAMES = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation'
];

const BOOK_ALIASES = {
  gen: 'Genesis', gn: 'Genesis',
  ex: 'Exodus', exod: 'Exodus',
  lev: 'Leviticus',
  num: 'Numbers', nm: 'Numbers',
  deut: 'Deuteronomy', dt: 'Deuteronomy',
  josh: 'Joshua', jos: 'Joshua',
  judg: 'Judges', jdg: 'Judges',
  rut: 'Ruth',
  '1sam': '1 Samuel', '1 sam': '1 Samuel', '1samuel': '1 Samuel',
  '2sam': '2 Samuel', '2 sam': '2 Samuel', '2samuel': '2 Samuel',
  '1kgs': '1 Kings', '1 kings': '1 Kings', '1kings': '1 Kings',
  '2kgs': '2 Kings', '2 kings': '2 Kings', '2kings': '2 Kings',
  '1chr': '1 Chronicles', '1 chronicles': '1 Chronicles',
  '2chr': '2 Chronicles', '2 chronicles': '2 Chronicles',
  ezr: 'Ezra', neh: 'Nehemiah', est: 'Esther',
  ps: 'Psalms', psa: 'Psalms', psalm: 'Psalms',
  prov: 'Proverbs', pro: 'Proverbs',
  eccl: 'Ecclesiastes', ecc: 'Ecclesiastes',
  song: 'Song of Solomon', sos: 'Song of Solomon',
  isa: 'Isaiah', jer: 'Jeremiah', lam: 'Lamentations',
  ezek: 'Ezekiel', eze: 'Ezekiel', dan: 'Daniel',
  hos: 'Hosea', joe: 'Joel', amo: 'Amos',
  oba: 'Obadiah', obad: 'Obadiah',
  jon: 'Jonah', mic: 'Micah', nah: 'Nahum',
  hab: 'Habakkuk', zep: 'Zephaniah', hag: 'Haggai',
  zec: 'Zechariah', mal: 'Malachi',
  matt: 'Matthew', mt: 'Matthew',
  mrk: 'Mark', mk: 'Mark',
  luk: 'Luke', lk: 'Luke',
  jhn: 'John', jn: 'John',
  act: 'Acts', rom: 'Romans', rm: 'Romans',
  '1cor': '1 Corinthians', '1 cor': '1 Corinthians',
  '2cor': '2 Corinthians', '2 cor': '2 Corinthians',
  gal: 'Galatians', eph: 'Ephesians',
  phil: 'Philippians', php: 'Philippians',
  col: 'Colossians',
  '1thess': '1 Thessalonians', '1 thess': '1 Thessalonians',
  '2thess': '2 Thessalonians', '2 thess': '2 Thessalonians',
  '1tim': '1 Timothy', '1 tim': '1 Timothy',
  '2tim': '2 Timothy', '2 tim': '2 Timothy',
  tit: 'Titus', phm: 'Philemon',
  heb: 'Hebrews', jas: 'James', jam: 'James',
  '1pet': '1 Peter', '1 pet': '1 Peter',
  '2pet': '2 Peter', '2 pet': '2 Peter',
  '1jn': '1 John', '1 jn': '1 John', '1john': '1 John',
  '2jn': '2 John', '2 jn': '2 John',
  '3jn': '3 John', '3 jn': '3 John',
  jud: 'Jude',
  rev: 'Revelation', re: 'Revelation'
};

/**
 * Detect browser capabilities used by the app
 */
export function detectCapabilities() {
  return {
    broadcastChannel: typeof BroadcastChannel !== 'undefined',
    fullscreen: !!(document.documentElement.requestFullscreen ||
      document.documentElement.webkitRequestFullscreen),
    windowManagement: 'getScreenDetails' in window,
    screenEnumeration: typeof Screen !== 'undefined' && 'isExtended' in Screen.prototype,
    localStorage: (() => {
      try {
        const k = '__test__';
        localStorage.setItem(k, '1');
        localStorage.removeItem(k);
        return true;
      } catch {
        return false;
      }
    })(),
    fetch: typeof fetch !== 'undefined',
    online: navigator.onLine
  };
}

/**
 * Parse a Bible reference string into components
 * @returns {{ book: string, chapter: number, verse?: number, endVerse?: number } | null}
 */
export function parseReference(input) {
  if (!input || typeof input !== 'string') return null;

  const trimmed = input.trim();
  if (!trimmed) return null;

  // Reject likely keyword-only input (single word, no digits)
  if (!/\d/.test(trimmed)) return null;

  const patterns = [
    // Book Chapter:Verse-EndVerse or Book Chapter:Verse
    /^(.+?)\s+(\d+)\s*:\s*(\d+)(?:\s*-\s*(\d+))?$/i,
    // Book Chapter (whole chapter)
    /^(.+?)\s+(\d+)$/i
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (!match) continue;

    let bookPart = match[1].trim();
    const chapter = parseInt(match[2], 10);
    const verse = match[3] ? parseInt(match[3], 10) : undefined;
    const endVerse = match[4] ? parseInt(match[4], 10) : undefined;

    const book = resolveBookName(bookPart);
    if (!book) return null;

    return { book, chapter, verse, endVerse };
  }

  return null;
}

/**
 * Resolve book name from user input including abbreviations
 */
export function resolveBookName(input) {
  const normalized = input.trim().toLowerCase().replace(/\./g, '');

  if (BOOK_ALIASES[normalized]) {
    return BOOK_ALIASES[normalized];
  }

  const found = BOOK_NAMES.find(
    (b) => b.toLowerCase() === normalized || b.toLowerCase().startsWith(normalized)
  );
  return found || null;
}

/**
 * Format a reference string for display
 */
export function formatReference(book, chapter, verse) {
  if (verse != null) {
    return `${book} ${chapter}:${verse}`;
  }
  return `${book} ${chapter}`;
}

/**
 * Encode reference for bible-api.com URL path
 */
export function encodeReferenceForApi(ref) {
  return encodeURIComponent(ref.trim()).replace(/%20/g, '+');
}

/**
 * Debounce function calls
 */
export function debounce(fn, delay = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Format milliseconds as mm:ss
 */
export function formatTimer(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Format current time for clock display
 */
export function formatClock(date = new Date()) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit'
  }).format(date);
}

/**
 * Show a status message in a container element
 */
export function showStatus(el, message, type = 'info') {
  if (!el) return;
  el.textContent = message;
  el.className = `banner-${type}`;
  el.hidden = !message;
}

/**
 * Check if input looks like a valid Bible reference
 */
export function isValidReferenceInput(input) {
  return parseReference(input) !== null;
}

/**
 * Escape HTML for safe rendering
 */
export function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
