import { invalid, readName } from '../../platform/input.mjs';
import { listQueryLimit, readPage } from '../../platform/list-query.mjs';

export const vocabularyApiPath = '/api/vocabulary';
export const deckNameLimit = 100;
export const wordLimits = { term: 160, translation: 300, example: 500, examples: 8, batch: 20 };
export const ratings = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' };
export const wordStatuses = ['new', 'learning', 'learned', 'due'];

const day = 1440;
const levelThresholds = [0, day, 4 * day, 10 * day, 21 * day];
export const learnedLevel = levelThresholds.length;
export const learnedInterval = levelThresholds.at(-1);

export function reviewLevel(reviewCount, interval) {
  return reviewCount === 0 ? 0 : levelThresholds.findLastIndex((minimum) => interval >= minimum) + 1;
}

export function normalizeText(text) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

export function readWord(input) {
  const { examples } = input ?? {};
  if (!Array.isArray(examples) || examples.length < 1 || examples.length > wordLimits.examples) {
    throw invalid('Provide 1 to ' + wordLimits.examples + ' examples.');
  }
  return {
    term: readName(input.term, wordLimits.term),
    translation: readName(input.translation, wordLimits.translation),
    examples: examples.map((value) => readName(value, wordLimits.example)),
  };
}

export function readWordsQuery({ q = '', page, status }) {
  if (q.length > listQueryLimit) throw invalid('Search must be at most ' + listQueryLimit + ' characters.');
  return { page: readPage(page), search: normalizeText(q), status };
}

export function nextReview(previous, rating, now) {
  const intervals = {
    again: 10,
    hard: Math.max(day / 2, Math.round(previous * 1.2)),
    good: Math.max(day, Math.round(previous * 2)),
    easy: Math.max(4 * day, Math.round(previous * 3)),
  };
  const interval = Math.min(365 * day, intervals[rating]);
  return { interval, due: now + interval * 60000 };
}
