import { createDbContext } from './db-context.mjs';
import { jobsApi } from '../features/jobs/api.mjs';
import { jobsTools } from '../features/jobs/mcp.mjs';
import { journalApi } from '../features/journal/api.mjs';
import { journalInstructions, journalledTools, journalTools } from '../features/journal/mcp.mjs';
import { nutritionApi } from '../features/nutrition/api.mjs';
import { catalogTools } from '../features/nutrition/catalog/mcp.mjs';
import { goalsApi, goalsTools } from '../features/nutrition/goals.mjs';
import { mealTools } from '../features/nutrition/mcp.mjs';
import { overviewApi, overviewSummaryApi } from '../features/overview/api.mjs';
import { overviewTools } from '../features/overview/mcp.mjs';
import { vocabularyApi } from '../features/vocabulary/api.mjs';
import { vocabularyTools } from '../features/vocabulary/mcp.mjs';
import { workoutsApi } from '../features/workouts/api.mjs';
import { workoutsTools } from '../features/workouts/mcp.mjs';
import { createApi } from '../platform/api.mjs';
import { mcpRouter } from '../platform/mcp/router.mjs';
import { serveWeb } from '../platform/web/serve.mjs';

const api = createApi()
  .route('/', jobsApi)
  .route('/', journalApi)
  .route('/', overviewSummaryApi)
  .route('/', overviewApi)
  .route('/', goalsApi)
  .route('/', nutritionApi)
  .route('/', workoutsApi)
  .route('/', vocabularyApi);
const dataTools = journalledTools([...overviewTools, ...mealTools, ...catalogTools, ...goalsTools, ...workoutsTools, ...jobsTools, ...vocabularyTools]);
const handleMcp = mcpRouter([...journalTools, ...dataTools], journalInstructions);
const assets = __SITE_ASSETS__;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const owner = request.headers.get('oai-authenticated-user-id');
    let db;
    const bindings = { openDb: () => db ??= createDbContext(env.DB, owner) };
    if (url.pathname === '/mcp') {
      return handleMcp(request, (path, init) => {
        return api.fetch(new Request(new URL(path, url), init), bindings);
      }, bindings.openDb);
    }
    if (url.pathname.startsWith('/api/')) return api.fetch(request, bindings);
    return serveWeb(request, assets);
  },
};
