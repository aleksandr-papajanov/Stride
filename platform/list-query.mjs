import { invalid, requireDay } from './input.mjs';
import { wordPrefixSearch } from './storage/search-terms.mjs';

export const listPageSize = 25;
export const listPageLimit = 10000;
export const listQueryLimit = 120;

export function readPage(value = '1') {
  const page = Number(value);
  if (!Number.isSafeInteger(page) || page < 1 || page > listPageLimit) throw invalid('Choose a valid page.');
  return page;
}

export function readListQuery({ q = '', page }) {
  if (q.length > listQueryLimit) throw invalid('Search must be at most ' + listQueryLimit + ' characters.');
  return { page: readPage(page), search: wordPrefixSearch(q) };
}

export function readDateFilters({ from = '', to = '' }) {
  if (from) requireDay(from);
  if (to) requireDay(to);
  if (from && to && from > to) throw invalid('The start date must be on or before the end date.');
  return { from, to };
}

export function readFilter(value, choices, label) {
  if (value && !choices.includes(value)) throw invalid('Choose a valid ' + label + '.');
  return value ?? '';
}

export function listPage(rows, page) {
  return { entries: rows.slice(0, listPageSize), page, has_more: rows.length > listPageSize };
}
