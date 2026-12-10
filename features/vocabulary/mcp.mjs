import { uuidPattern } from '../../platform/input.mjs';
import { apiTool } from '../../platform/mcp/api-tool.mjs';
import { listSchema, objectSchema } from '../../platform/mcp/schema.mjs';
import { deckNameLimit, ratings, vocabularyApiPath, wordLimits, wordStatuses } from './contract.mjs';

const id = { type: 'string', pattern: uuidPattern };
const string = (maxLength) => ({ type: 'string', minLength: 1, maxLength });
const deckFields = { name: string(deckNameLimit) };
const wordFields = {
  term: string(wordLimits.term),
  translation: string(wordLimits.translation),
  examples: {
    type: 'array', minItems: 1, maxItems: wordLimits.examples, items: string(wordLimits.example),
    description: 'Prefer at least two example sentences in the language of the term, showing different contexts.',
  },
};
const decks = '/decks';
const deckPath = (value) => decks + '/' + encodeURIComponent(value);
const wordsPath = (value) => deckPath(value) + '/words';
const wordPath = (value) => '/words/' + encodeURIComponent(value);

function tool(name, title, description, fields, method, run) {
  const annotations = method === 'GET' ? { readOnlyHint: true } : {
    readOnlyHint: false, destructiveHint: method === 'DELETE',
    idempotentHint: method === 'PUT' || method === 'DELETE',
  };
  return apiTool(vocabularyApiPath, {
    name: 'vocabulary_' + name, title, description, inputSchema: objectSchema(fields),
    annotations: { ...annotations, openWorldHint: false },
  }, run);
}

export const vocabularyTools = [
  tool('list_decks', 'List vocabulary decks', 'Returns deck IDs and total, due, new, learning and learned counts.',
    {}, 'GET', (request) => request(decks)),
  tool('add_deck', 'Create a vocabulary deck', 'Creates an empty deck. Choose a name identifying its language or topic.',
    deckFields, 'POST', (request, input) => request(decks, 'POST', input)),
  tool('update_deck', 'Rename a vocabulary deck', 'Changes the deck name and keeps its words and review progress.',
    { deck_id: id, ...deckFields }, 'PUT', (request, { deck_id, ...input }) => request(deckPath(deck_id), 'PUT', input)),
  tool('delete_deck', 'Delete a vocabulary deck', 'Permanently deletes the deck and all of its words and review progress.',
    { deck_id: id }, 'DELETE', (request, { deck_id }) => request(deckPath(deck_id), 'DELETE')),
  apiTool(vocabularyApiPath, {
    annotations: { readOnlyHint: true, openWorldHint: false },
    name: 'vocabulary_list_words', title: 'List vocabulary words',
    description: 'Requires deck_id. Lists 25 words per page with translation, examples, current level (0–5) and next review. ' +
      'Search by term or translation, or filter by status. Use has_more to fetch the next page.',
    inputSchema: {
      ...listSchema({ deck_id: id, status: { type: 'string', enum: wordStatuses } }),
      required: ['deck_id'],
    },
  }, (request, { deck_id, q, page, status }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ q, page, status })) {
      if (value !== undefined) query.set(key, value);
    }
    return request(wordsPath(deck_id) + '?' + query);
  }),
  tool('get_word', 'Read a vocabulary word', 'Returns one card with examples and review progress.',
    { id }, 'GET', (request, input) => request(wordPath(input.id))),
  tool('add_words', 'Add words to a vocabulary deck', 'Adds up to 20 words at once. Existing terms in the deck are skipped ' +
    'without changing the card or its progress. Check the deck and existing words before choosing new ones.',
    { deck_id: id, entries: { type: 'array', minItems: 1, maxItems: wordLimits.batch, items: objectSchema(wordFields) } },
    'POST', (request, { deck_id, entries }) => request(wordsPath(deck_id), 'POST', { entries })),
  tool('update_word', 'Edit or move a vocabulary word', 'Replaces the text and examples and can move the card to another deck. Keeps review progress.',
    { id, deck_id: id, ...wordFields }, 'PUT', (request, input) => {
      const { id, ...word } = input;
      return request(wordPath(id), 'PUT', word);
    }),
  tool('delete_word', 'Delete a vocabulary word', 'Permanently deletes a card and its review progress.',
    { id }, 'DELETE', (request, input) => request(wordPath(input.id), 'DELETE')),
  tool('review_word', 'Grade a vocabulary review', 'Records the user’s rating for a due card and returns the next review time. ' +
    'Use the review_count from the card shown to the user. Record the rating the user chooses. Showing the answer first is optional.',
    {
      id, rating: { type: 'string', enum: Object.keys(ratings) },
      review_count: { type: 'integer', minimum: 0 },
    }, 'POST', (request, { id, ...grade }) => request(wordPath(id) + '/review', 'POST', grade)),
];
