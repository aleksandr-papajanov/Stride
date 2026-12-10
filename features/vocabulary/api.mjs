import { allowMethods, featureApi, readId, readJson } from '../../platform/api.mjs';
import { HttpError, json } from '../../platform/http.mjs';
import { invalid, readName, requireId, requireRecord } from '../../platform/input.mjs';
import { readFilter } from '../../platform/list-query.mjs';
import { deckNameLimit, nextReview, ratings, readWord, readWordsQuery, vocabularyApiPath, wordLimits, wordStatuses } from './contract.mjs';

export const vocabularyApi = featureApi(vocabularyApiPath)
  .all('/decks', allowMethods('GET', 'POST'))
  .get('/decks', async (c) => json({ entries: await c.var.db.vocabulary.decks(Date.now()) }))
  .post('/decks', async (c) => {
    const name = readName((await readJson(c))?.name, deckNameLimit);
    return json(await c.var.db.vocabulary.addDeck(name), 201);
  })
  .all('/decks/:id', allowMethods('PUT', 'DELETE'))
  .put('/decks/:id', async (c) => {
    const id = readId(c);
    const name = readName((await readJson(c))?.name, deckNameLimit);
    return json(requireRecord(await c.var.db.vocabulary.editDeck(id, name)));
  })
  .delete('/decks/:id', async (c) => {
    const id = readId(c);
    await c.var.db.vocabulary.removeDeck(id);
    return json({ id });
  })
  .all('/decks/:id/words', allowMethods('GET', 'POST'))
  .get('/decks/:id/words', async (c) => {
    const id = readId(c);
    const query = c.req.query();
    const status = readFilter(query.status, wordStatuses, 'word status');
    const filters = readWordsQuery({ ...query, status });
    const { vocabulary } = c.var.db;
    requireRecord(await vocabulary.deck(id));
    return json(await vocabulary.words(id, filters, Date.now()));
  })
  .post('/decks/:id/words', async (c) => {
    const id = readId(c);
    const { entries } = (await readJson(c)) ?? {};
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > wordLimits.batch) {
      throw invalid('Provide 1 to ' + wordLimits.batch + ' words.');
    }
    const result = requireRecord(await c.var.db.vocabulary.addWords(id, entries.map(readWord), Date.now()));
    return json(result, result.added ? 201 : 200);
  })
  .all('/words/:id', allowMethods('GET', 'PUT', 'DELETE'))
  .get('/words/:id', async (c) => json(requireRecord(await c.var.db.vocabulary.word(readId(c)))))
  .put('/words/:id', async (c) => {
    const id = readId(c);
    const input = await readJson(c);
    const deckId = input?.deck_id;
    requireId(deckId);
    const content = readWord(input);
    const { vocabulary } = c.var.db;
    const saved = await vocabulary.editWord(id, deckId, content);
    if (saved) return json(saved);
    requireRecord(await vocabulary.word(id));
    requireRecord(await vocabulary.deck(deckId));
    throw new HttpError(409, 'duplicate_word', 'This word already exists in the destination deck.');
  })
  .delete('/words/:id', async (c) => {
    const id = readId(c);
    await c.var.db.vocabulary.removeWord(id);
    return json({ id });
  })
  .all('/words/:id/review', allowMethods('POST'))
  .post('/words/:id/review', async (c) => {
    const id = readId(c);
    const { rating, review_count: count } = (await readJson(c)) ?? {};
    if (typeof rating !== 'string' || !Object.hasOwn(ratings, rating) || !Number.isSafeInteger(count) || count < 0) {
      throw invalid('Provide a review rating and the card’s current review count.');
    }
    const { vocabulary } = c.var.db;
    const word = requireRecord(await vocabulary.word(id));
    const now = Date.now();
    const saved = await vocabulary.review(id, count, nextReview(word.interval_minutes, rating, now), now);
    if (!saved) throw new HttpError(409, 'review_unavailable', 'This card has changed or is no longer due. Refresh the review queue.');
    return json(saved);
  });
