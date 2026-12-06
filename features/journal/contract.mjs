import { invalid, requireDay } from '../../platform/input.mjs';

export const journalApiPath = '/api/overview/journal';
export const journalPageSize = 8;
export const journalQueryLimit = 160;
export const journalTimeZone = 'Europe/Stockholm';
export const journalStatuses = { in_progress: 'In progress', completed: 'Completed' };
export const journalSorts = { recent: 'Newest first', oldest: 'Oldest first' };

const stockholmTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: journalTimeZone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric',
});

function stockholmMidnight(date) {
  // Stockholm is east of UTC, and offset changes occur after local midnight.
  const clock = Object.fromEntries(stockholmTime.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
  return date.getTime() / 1000 - clock.hour * 3600 - clock.minute * 60 - clock.second;
}

export function readJournalQuery({ q = '', status = '', sort = 'recent', from = '', to = '', page = '1' }) {
  const pageNumber = Number(page);
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || !Number.isSafeInteger((pageNumber - 1) * journalPageSize)) {
    throw invalid('Enter a positive page number.');
  }
  if (q.length > journalQueryLimit) throw invalid('Search must be at most ' + journalQueryLimit + ' characters.');
  if (status && !Object.hasOwn(journalStatuses, status)) throw invalid('Choose a valid journal status.');
  if (!Object.hasOwn(journalSorts, sort)) throw invalid('Choose a valid journal sort order.');
  const start = from ? requireDay(from) : null;
  const end = to ? requireDay(to) : null;
  if (start && end && start > end) throw invalid('The start date must be on or before the end date.');
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  const words = q.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return {
    page: pageNumber, status, sort,
    search: words.map((word) => '"' + word + '"*').join(' AND '),
    fromTimestamp: start ? stockholmMidnight(start) : null,
    untilTimestamp: end ? stockholmMidnight(end) : null,
  };
}
