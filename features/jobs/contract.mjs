import { invalid, readName, requireDay, uuidPattern } from '../../platform/input.mjs';

export const jobsApiPath = '/api/jobs';
export const jobsTimeZone = 'Europe/Stockholm';
export const vacancyStatuses = {
  new: 'New',
  applied: 'Applied',
  rejected: 'Rejected by employer',
  dismissed: 'Not interested',
};
export const vacancySorts = {
  recent: 'v.added_at DESC',
  oldest: 'v.added_at ASC',
  title: 'v.title COLLATE NOCASE ASC',
  employer: 'v.employer COLLATE NOCASE ASC',
  location: 'v.location COLLATE NOCASE ASC',
  status: 'v.status ASC',
};
export const profileLimits = { name: 100, description: 4000, locations: 1000, instructions: 6000, cv_text: 24000 };
export const vacancyLimits = { title: 200, employer: 200, location: 200, notes: 4000, url: 2000 };
export const pdfMaxBytes = 1024 * 1024;
export const vacancyBatchLimit = 20;
export const vacancyPageSize = 25;

function readText(value, label, max) {
  if (typeof value !== 'string' || value.length > max) throw invalid(label + ' must be at most ' + max + ' characters.');
  return value.trim();
}

function readPdf(value) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || value.length > Math.ceil(pdfMaxBytes / 3) * 4) {
    throw invalid('Upload a PDF of up to 1 MiB.');
  }
  let contents;
  try {
    contents = atob(value);
  } catch {
    throw invalid('Upload a valid PDF.');
  }
  if (contents.length > pdfMaxBytes || !contents.startsWith('%PDF-')) throw invalid('Upload a PDF of up to 1 MiB.');
  return value;
}

export function readProfile(input) {
  const { name, description, locations = '', instructions = '', cv_text = '', cv_pdf, active } = input ?? {};
  if (typeof active !== 'boolean') throw invalid('Choose whether the profile is active.');
  return {
    name: readName(name, profileLimits.name),
    description: readName(description, profileLimits.description),
    locations: readText(locations, 'Locations', profileLimits.locations),
    instructions: readText(instructions, 'Search instructions', profileLimits.instructions),
    cv_text: readText(cv_text, 'CV text', profileLimits.cv_text),
    cv_pdf: readPdf(cv_pdf),
    active,
  };
}

function readUrl(value) {
  let url;
  try {
    url = new URL(readText(value, 'Vacancy URL', vacancyLimits.url));
  } catch {
    throw invalid('Enter a valid HTTP or HTTPS vacancy link.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw invalid('Enter a valid HTTP or HTTPS vacancy link.');
  }
  const ad = /^\/(?:platsbanken\/annonser|annonser)\/(\d+)\/?$/.exec(url.pathname);
  if (ad && ['arbetsformedlingen.se', 'www.arbetsformedlingen.se', 'platsbanken.se', 'www.platsbanken.se'].includes(url.hostname)) {
    return 'https://arbetsformedlingen.se/platsbanken/annonser/' + ad[1];
  }
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key) || ['fbclid', 'gclid'].includes(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

function readOptionalDay(day) {
  if (day === null || day === undefined || day === '') return null;
  requireDay(day);
  return day;
}

function readProfileId(id) {
  if (typeof id !== 'string' || !new RegExp(uuidPattern).test(id)) throw invalid('Choose a valid job profile.');
  return id;
}

export function readVacancies(input) {
  const entries = input?.entries;
  if (!Array.isArray(entries) || !entries.length || entries.length > vacancyBatchLimit) {
    throw invalid('Provide 1 to ' + vacancyBatchLimit + ' vacancies.');
  }
  return entries.map((entry) => {
    const { profile_id, title, employer, location, source_url, platsbanken_url, posted_on, deadline, notes } = entry ?? {};
    const source = readUrl(source_url);
    const platsbanken = platsbanken_url ? readUrl(platsbanken_url) : null;
    const platsbankenAd = /^https:\/\/arbetsformedlingen\.se\/platsbanken\/annonser\/\d+$/;
    if (platsbanken && !platsbankenAd.test(platsbanken)) throw invalid('Enter a direct Platsbanken vacancy link.');
    if (platsbanken && platsbankenAd.test(source) && source !== platsbanken) {
      throw invalid('The links point to different Platsbanken vacancies.');
    }
    return {
      profile_id: readProfileId(profile_id),
      title: readName(title, vacancyLimits.title),
      employer: readName(employer, vacancyLimits.employer),
      location: readName(location, vacancyLimits.location),
      source_url: source,
      platsbanken_url: platsbankenAd.test(source) ? source : platsbanken,
      posted_on: readOptionalDay(posted_on),
      deadline: readOptionalDay(deadline),
      notes: readName(notes, vacancyLimits.notes),
    };
  });
}

export function readStatus(status) {
  if (!Object.hasOwn(vacancyStatuses, status)) throw invalid('Choose a valid vacancy status.');
  return status;
}

export function normalizeSearch(text) {
  return text.normalize('NFC').toLowerCase();
}

export function readVacancyQuery(query) {
  const { profile_id = '', status = '', q = '', from = '', sort = 'recent', removed = '', page = '1' } = query;
  const pageNumber = Number(page);
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 10000) throw invalid('Choose a valid page.');
  if (!Object.hasOwn(vacancySorts, sort)) throw invalid('Choose a valid sort order.');
  return {
    profile_id: profile_id && readProfileId(profile_id),
    status: status && readStatus(status),
    q: normalizeSearch(readText(q, 'Search', 120)),
    from: from && readOptionalDay(from),
    sort,
    includeRemoved: removed === '1',
    page: pageNumber,
  };
}
