import { activityApi } from './features/overview/api.mjs';
import { overviewTools } from './features/overview/mcp.mjs';
import { nutritionApi } from './features/nutrition/api.mjs';
import { productsApi, recipesApi } from './features/nutrition/catalog/api.mjs';
import { nutritionTools } from './features/nutrition/mcp.mjs';
import { workoutsApi } from './features/workouts/api.mjs';
import { workoutsTools } from './features/workouts/mcp.mjs';
import { apiRouter } from './platform/api.mjs';
import { mcpRouter } from './platform/mcp/router.mjs';
import { serveWeb } from './platform/web/serve.mjs';

const handleApi = apiRouter([activityApi, productsApi, recipesApi, nutritionApi, workoutsApi]);
const handleMcp = mcpRouter([...overviewTools, ...nutritionTools, ...workoutsTools]);
const assets = __SITE_ASSETS__;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const owner = request.headers.get('oai-authenticated-user-id');
    if (url.pathname === '/mcp') {
      return handleMcp(request, (path, init) => {
        const target = new URL(path, url);
        return handleApi(new Request(target, init), target, env.DB, owner);
      });
    }
    if (url.pathname.startsWith('/api/')) return handleApi(request, url, env.DB, owner);
    return serveWeb(request, assets);
  },
};
