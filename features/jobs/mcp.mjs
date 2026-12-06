import { uuidPattern } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { jobsApiPath, vacancyBatchLimit, vacancyLimits, vacancyStatuses } from './contract.mjs';

const readOnly = { readOnlyHint: true };
const profile_id = { type: 'string', pattern: uuidPattern };
const fields = (properties, required) => ({ ...objectSchema(properties), required });
const text = (maxLength) => ({ type: 'string', minLength: 1, maxLength });
const link = { ...text(vacancyLimits.url), format: 'uri' };

const vacancy = fields({
  profile_id,
  title: text(vacancyLimits.title),
  employer: text(vacancyLimits.employer),
  location: text(vacancyLimits.location),
  source_url: link,
  platsbanken_url: { ...link, description: 'Direct link to the ad on Platsbanken, if verified.' },
  posted_on: daySchema,
  deadline: daySchema,
  notes: { ...text(vacancyLimits.notes), description: 'Briefly explain fit, key requirements, employment terms and how to apply when verified.' },
}, ['profile_id', 'title', 'employer', 'location', 'source_url', 'notes']);

export const jobsTools = [
  apiTool(jobsApiPath, {
    name: 'jobs_list_profiles', title: 'List job search profiles',
    description: 'Lists the user’s job search profiles. Pick active profiles for the search, then read each profile’s criteria.',
    annotations: readOnly, inputSchema: objectSchema({}),
  }, (request) => request('/profiles')),
  apiTool(jobsApiPath, {
    name: 'jobs_get_profile', title: 'Read job search profile',
    description: 'Returns role criteria, locations, user instructions and CV text when provided. The PDF attachment is available on Stride.',
    annotations: readOnly, inputSchema: objectSchema({ profile_id }),
  }, (request, input) => request('/profiles/' + encodeURIComponent(input.profile_id))),
  apiTool(jobsApiPath, {
    name: 'jobs_list_vacancies', title: 'Read saved vacancy history',
    description: 'Lists 25 previously found vacancies per page, including removed vacancies for deduplication. Use has_more to fetch the next page.',
    annotations: readOnly,
    inputSchema: fields({
      profile_id, from: { ...daySchema, description: 'Earliest date added in Europe/Stockholm, inclusive.' },
      status: { type: 'string', enum: Object.keys(vacancyStatuses) },
      page: { type: 'integer', minimum: 1, maximum: 10000 },
    }, []),
  }, (request, { profile_id, from, status, page }) => {
    const query = new URLSearchParams({ removed: '1' });
    for (const [key, value] of Object.entries({ profile_id, from, status, page })) {
      if (value !== undefined) query.set(key, value);
    }
    return request('/vacancies?' + query);
  }),
  apiTool(jobsApiPath, {
    name: 'jobs_add_vacancies', title: 'Save found vacancies',
    description: 'Saves verified vacancies matching active profiles. Repeated links and removed vacancies are skipped. Omit unknown dates and include the Platsbanken link when available.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: objectSchema({
      entries: { type: 'array', minItems: 1, maxItems: vacancyBatchLimit, items: vacancy },
    }),
  }, (request, input) => request('/vacancies', 'POST', input)),
];
