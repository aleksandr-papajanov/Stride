import { uuidPattern } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { jobsApiPath, profileLimits, vacancyBatchLimit, vacancyLimits, vacancyStatuses } from './contract.mjs';

const readOnly = { readOnlyHint: true };
const profile_id = { type: 'string', pattern: uuidPattern };
const fields = (properties, required) => ({ ...objectSchema(properties), required });
const text = (maxLength) => ({ type: 'string', minLength: 1, maxLength });
const link = { ...text(vacancyLimits.url), format: 'uri' };
const profilePath = (id) => '/profiles/' + encodeURIComponent(id);
const profileProperties = {
  name: { ...text(profileLimits.name), description: 'Short name for this job-search direction.' },
  description: { ...text(profileLimits.description), description: 'Roles, seniority and criteria for good matches.' },
  locations: { type: 'string', maxLength: profileLimits.locations, description: 'Search area, commute and remote preferences.' },
  instructions: { type: 'string', maxLength: profileLimits.instructions, description: 'Requirements, preferences, exclusions and preferred sources.' },
  cv_text: { type: 'string', maxLength: profileLimits.cv_text, description: 'CV text the user provided or asked you to draft. Use an empty string to clear it.' },
  active: { type: 'boolean', description: 'Whether the agent should use the profile in searches. New profiles are active by default.' },
};

function profileInput(input) {
  return Object.fromEntries(Object.keys(profileProperties).filter((key) => Object.hasOwn(input, key))
    .map((key) => [key, input[key]]));
}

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
  }, (request, input) => request(profilePath(input.profile_id))),
  apiTool(jobsApiPath, {
    name: 'jobs_add_profile', title: 'Create a job search profile',
    description: 'Creates a profile for one job-search direction. Use only facts grounded in the user’s instructions or materials. List existing profiles before creating to avoid duplicates.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: fields(profileProperties, ['name', 'description']),
  }, (request, input) => request('/profiles', 'POST', { active: true, ...profileInput(input) })),
  apiTool(jobsApiPath, {
    name: 'jobs_update_profile', title: 'Update a job search profile',
    description: 'Changes only the supplied fields for profile_id. Set active to false to pause searches. The PDF attachment remains unchanged.',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    inputSchema: fields({ profile_id, ...profileProperties }, ['profile_id']),
  }, (request, input) => request(profilePath(input.profile_id), 'PATCH', profileInput(input))),
  apiTool(jobsApiPath, {
    name: 'jobs_delete_profile', title: 'Delete a job search profile',
    description: 'Removes the profile from search and deletes its criteria and CV. Keeps previously saved vacancies and their statuses. Use only when the user asks to delete the profile.',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    inputSchema: objectSchema({ profile_id }),
  }, (request, input) => request(profilePath(input.profile_id), 'DELETE')),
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
