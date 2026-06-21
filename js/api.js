/**
 * Bible API layer — sole module that performs fetch() calls.
 * Backed by bible-api.com; designed for future ASP.NET replacement.
 */

import { encodeReferenceForApi, parseReference } from './utils.js';

const BASE_URL = 'https://bible-api.com';
const DEFAULT_TRANSLATION = 'web';

/** Standard chapter counts per book (Protestant canon) */
const BOOK_CHAPTER_COUNTS = {
  GEN: 50, EXO: 40, LEV: 27, NUM: 36, DEU: 34,
  JOS: 24, JDG: 21, RUT: 4, '1SA': 31, '2SA': 24,
  '1KI': 22, '2KI': 25, '1CH': 29, '2CH': 36, EZR: 10,
  NEH: 13, EST: 10, JOB: 42, PSA: 150, PRO: 31,
  ECC: 12, SNG: 8, ISA: 66, JER: 52, LAM: 5,
  EZK: 48, DAN: 12, HOS: 14, JOL: 3, AMO: 9,
  OBA: 1, JON: 4, MIC: 7, NAM: 3, HAB: 3,
  ZEP: 3, HAG: 2, ZEC: 14, MAL: 4,
  MAT: 28, MRK: 16, LUK: 24, JHN: 21, ACT: 28,
  ROM: 16, '1CO': 16, '2CO': 13, GAL: 6, EPH: 6,
  PHP: 4, COL: 4, '1TH': 5, '2TH': 3, '1TI': 6,
  '2TI': 4, TIT: 3, PHM: 1, HEB: 13, JAS: 5,
  '1PE': 5, '2PE': 3, '1JN': 5, '2JN': 1, '3JN': 1,
  JUD: 1, REV: 22
};

const cache = new Map();
const bookMetadataCache = new Map();
let translationsCache = null;

export class ApiError extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Internal fetch wrapper with error handling
 */
async function apiFetch(url) {
  if (!navigator.onLine) {
    throw new ApiError('No internet connection.', 'NETWORK');
  }

  const cacheKey = url;
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  let response;
  try {
    response = await fetch(url);
  } catch (err) {
    throw new ApiError('Unable to reach Bible API. Check your connection.', 'NETWORK', { cause: err });
  }

  if (response.status === 429) {
    throw new ApiError('Too many requests. Please wait a moment.', 'RATE_LIMIT');
  }

  if (response.status === 404) {
    throw new ApiError('Passage not found. Check the reference.', 'NOT_FOUND');
  }

  if (!response.ok) {
    throw new ApiError(`API error (${response.status}).`, 'NETWORK', { status: response.status });
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('Invalid response from Bible API.', 'NETWORK');
  }

  cache.set(cacheKey, data);
  return data;
}

/**
 * Normalize user-input API response to internal shape
 */
function normalizeUserInputResponse(data, translationId) {
  const firstVerse = data.verses?.[0];
  const bookId = firstVerse?.book_id || '';
  const bookName = firstVerse?.book_name || data.reference?.split(/\s+\d/)[0] || '';
  const chapter = firstVerse?.chapter || 1;
  const activeVerse = data.verses?.length === 1 ? data.verses[0].verse : null;

  return {
    reference: data.reference || '',
    translationId: data.translation_id || translationId,
    translationName: data.translation_name || translationId,
    translationNote: data.translation_note || '',
    bookId,
    bookName,
    chapter,
    verses: (data.verses || []).map((v) => ({
      verse: v.verse,
      text: (v.text || '').trim()
    })),
    activeVerse,
    text: data.text || ''
  };
}

/**
 * Normalize parameterized chapter API response
 */
function normalizeChapterResponse(data, translationId, bookId, chapter) {
  let verses = [];

  if (Array.isArray(data.verses)) {
    verses = data.verses.map((v) => ({
      verse: v.verse,
      text: (v.text || '').trim()
    }));
  } else if (data.verses && typeof data.verses === 'object') {
    for (const [num, text] of Object.entries(data.verses)) {
      verses.push({ verse: parseInt(num, 10), text: (text || '').trim() });
    }
  }

  verses.sort((a, b) => a.verse - b.verse);

  const first = data.verses?.[0] || {};
  const bookName = first.book || first.book_name || bookId;
  const resolvedBookId = first.book_id || bookId;
  const resolvedChapter = first.chapter || parseInt(data.chapter || chapter, 10);

  return {
    reference: `${bookName} ${resolvedChapter}`,
    translationId: data.translation?.identifier || translationId,
    translationName: data.translation?.name || translationId,
    translationNote: data.translation?.license || '',
    bookId: resolvedBookId,
    bookName,
    chapter: resolvedChapter,
    verses,
    activeVerse: verses.length === 1 ? verses[0].verse : null,
    text: verses.map((v) => v.text).join(' ')
  };
}

/**
 * Get list of available translations
 */
export async function getTranslations() {
  if (translationsCache) return translationsCache;

  const data = await apiFetch(`${BASE_URL}/data`);
  translationsCache = (data.translations || []).map((t) => ({
    id: t.identifier,
    name: t.name,
    language: t.language,
    languageCode: t.language_code
  }));
  return translationsCache;
}

/**
 * Get book metadata for a translation (for chapter navigation)
 */
export async function getBookMetadata(translationId = DEFAULT_TRANSLATION) {
  const key = translationId;
  if (bookMetadataCache.has(key)) {
    return bookMetadataCache.get(key);
  }

  const data = await apiFetch(`${BASE_URL}/data/${translationId}`);
  const books = (data.books || []).map((b) => ({
    id: b.id,
    name: b.name,
    chapters: BOOK_CHAPTER_COUNTS[b.id] || 1
  }));
  bookMetadataCache.set(key, books);
  return books;
}

/**
 * Fetch a verse or passage by reference string
 */
export async function getVerse(reference, translation = DEFAULT_TRANSLATION) {
  const parsed = parseReference(reference);
  if (!parsed) {
    throw new ApiError(
      'Invalid reference. Try formats like "John 3:16" or "Genesis 1".',
      'INVALID_REFERENCE'
    );
  }

  const encoded = encodeReferenceForApi(reference);
  const url = `${BASE_URL}/${encoded}?translation=${translation}&single_chapter_book_matching=indifferent`;

  try {
    const data = await apiFetch(url);
    return normalizeUserInputResponse(data, translation);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'NOT_FOUND' && translation !== DEFAULT_TRANSLATION) {
      throw new ApiError(
        `Translation "${translation}" not available for this passage.`,
        'TRANSLATION_UNAVAILABLE',
        { translation }
      );
    }
    throw err;
  }
}

/**
 * Fetch an entire chapter by book ID and chapter number
 */
export async function getChapter(bookId, chapter, translation = DEFAULT_TRANSLATION) {
  if (!bookId || !chapter) {
    throw new ApiError('Book and chapter are required.', 'INVALID_REFERENCE');
  }

  const url = `${BASE_URL}/data/${translation}/${bookId}/${chapter}`;
  const data = await apiFetch(url);
  return normalizeChapterResponse(data, translation, bookId, chapter);
}

/**
 * Search by reference (reference-only in MVP)
 */
export async function search(query, translation = DEFAULT_TRANSLATION) {
  return getVerse(query, translation);
}

/**
 * Clear in-memory cache (useful for debug)
 */
export function clearApiCache() {
  cache.clear();
  translationsCache = null;
  bookMetadataCache.clear();
}
