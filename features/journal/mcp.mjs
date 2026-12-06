import { HttpError } from '../../platform/http.mjs';
import { invalid, readName, uuidPattern } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { toolResult } from '../../platform/mcp/result.mjs';
import { daySchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { journalApiPath, journalQueryLimit, journalSorts, journalStatuses } from './contract.mjs';

const taskId = { type: 'string', pattern: uuidPattern, description: 'The task_id returned by journal_start_task for this user request.' };
const taskIdFormat = new RegExp(uuidPattern);
const titleLimit = 100;
const summaryLimit = 300;

export const journalInstructions = 'For every user task that uses Stride, call journal_start_task once. Pass its task_id to all Stride data tools for that task. ' +
  'After the last call, call journal_finish_task with one short sentence reporting what actually happened, including anything that could not be completed. ' +
  'Use the user’s language. Reuse the same task_id across lookups, writes, and retries for that request. ' +
  'A request that only reads the journal with journal_list_tasks does not need a task_id or a journal entry.';

function readTaskId(id) {
  if (typeof id !== 'string' || !taskIdFormat.test(id)) {
    throw invalid('Call journal_start_task first and pass its task_id.');
  }
  return id;
}

function taskUnavailable() {
  return new HttpError(409, 'task_unavailable', 'This task is missing or already finished. Use an open task for this request.');
}

export const journalTools = [
  apiTool(journalApiPath, {
    name: 'journal_list_tasks',
    title: 'Search the agent journal',
    description: 'Lists your journal entries, eight per page. Search matches word prefixes in task titles and summaries. Date filters are inclusive and use task start dates in Europe/Stockholm. This read does not create a journal entry.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: { ...objectSchema({
      q: { type: 'string', maxLength: journalQueryLimit },
      status: { type: 'string', enum: Object.keys(journalStatuses) },
      sort: { type: 'string', enum: Object.keys(journalSorts) },
      from: daySchema, to: daySchema,
      page: { type: 'integer', minimum: 1 },
    }), required: [] },
  }, (request, input) => {
    const query = new URLSearchParams();
    for (const key of ['q', 'status', 'sort', 'from', 'to', 'page']) {
      if (input[key] !== undefined) query.set(key, input[key]);
    }
    return request('?' + query);
  }),
  {
    name: 'journal_start_task',
    title: 'Start a journal task',
    description: 'Call once before using any other Stride data tools for a user request. Reuse the returned task_id for every step.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: objectSchema({
      title: { type: 'string', minLength: 1, maxLength: titleLimit, description: 'Short title in the user’s language, such as Log breakfast.' },
    }),
    async call(_send, input, openDb) {
      return toolResult(await openDb().journal.start(readName(input?.title, titleLimit)));
    },
  },
  {
    name: 'journal_finish_task',
    title: 'Finish a journal task',
    description: 'After the last Stride action, save one short report of what you did for the task. This report appears in Overview.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: objectSchema({
      task_id: taskId,
      summary: { type: 'string', minLength: 1, maxLength: summaryLimit, description: 'One factual sentence in the user’s language.' },
    }),
    async call(_send, input, openDb) {
      const saved = await openDb().journal.finish(readTaskId(input?.task_id), readName(input?.summary, summaryLimit));
      if (!saved) throw taskUnavailable();
      return toolResult(saved);
    },
  },
];

export function journalledTools(tools) {
  return tools.map((tool) => ({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: { ...tool.inputSchema.properties, task_id: taskId },
      required: [...tool.inputSchema.required, 'task_id'],
    },
    async call(send, input, openDb) {
      const { task_id, ...args } = input;
      const id = readTaskId(task_id);
      if (!await openDb().journal.recordCall(id)) throw taskUnavailable();
      return tool.call(send, args);
    },
  }));
}
