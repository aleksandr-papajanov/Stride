import { listPage, listPageSize } from '../../platform/list-query.mjs';
import { learnedInterval, learnedLevel, normalizeText, reviewLevel } from './contract.mjs';

function wordFields({ term, translation, examples }) {
  return [term, normalizeText(term), translation, normalizeText(term + '\n' + translation), JSON.stringify(examples)];
}

function wordView(row) {
  if (!row) return null;
  const { due_at, examples, interval_minutes, review_count, ...word } = row;
  const level = reviewLevel(review_count, interval_minutes);
  const status = level === 0 ? 'new' : level === learnedLevel ? 'learned' : 'learning';
  return {
    ...word, examples: JSON.parse(examples), status, level, interval_minutes, review_count,
    due_at: new Date(due_at).toISOString(),
  };
}

const wordColumns = 'id, deck_id, term, translation, examples, due_at, interval_minutes, review_count';

export function vocabularyRepository(db, owner) {
  const query = (sql, ...values) => db.prepare(sql).bind(...values);
  const deck = (id) => query('SELECT id, name FROM vocabulary_decks WHERE owner = ? AND id = ?', owner, id).first();
  const word = async (id) => wordView(await query(
    'SELECT ' + wordColumns + ' FROM vocabulary_words WHERE owner = ? AND id = ?', owner, id,
  ).first());

  return {
    deck,
    word,
    async decks(now) {
      const { results } = await query(`
        SELECT d.id, d.name, COUNT(w.id) AS total,
          COUNT(CASE WHEN w.due_at <= ? THEN 1 END) AS due,
          COUNT(CASE WHEN w.review_count = 0 THEN 1 END) AS new,
          COUNT(CASE WHEN w.review_count > 0 AND w.interval_minutes < ? THEN 1 END) AS learning,
          COUNT(CASE WHEN w.interval_minutes >= ? THEN 1 END) AS learned
        FROM vocabulary_decks d
        LEFT JOIN vocabulary_words w ON w.owner = d.owner AND w.deck_id = d.id
        WHERE d.owner = ?
        GROUP BY d.id, d.name ORDER BY d.name COLLATE NOCASE, d.id
      `, now, learnedInterval, learnedInterval, owner).all();
      return results;
    },
    addDeck(name) {
      return query('INSERT INTO vocabulary_decks (owner, id, name) VALUES (?, ?, ?) RETURNING id, name',
        owner, crypto.randomUUID(), name).first();
    },
    editDeck(id, name) {
      return query('UPDATE vocabulary_decks SET name = ? WHERE owner = ? AND id = ? RETURNING id, name',
        name, owner, id).first();
    },
    removeDeck(id) {
      return query('DELETE FROM vocabulary_decks WHERE owner = ? AND id = ?', owner, id).run();
    },
    async words(deckId, { page, search, status }, now) {
      const filters = {
        due: ['due_at <= ?', now],
        new: ['review_count = 0'],
        learning: ['review_count > 0 AND interval_minutes < ?', learnedInterval],
        learned: ['interval_minutes >= ?', learnedInterval],
      };
      const [condition, ...values] = filters[status] ?? ['1 = 1'];
      const { results } = await query(`
        SELECT ${wordColumns} FROM vocabulary_words
        WHERE owner = ? AND deck_id = ? AND instr(search_text, ?) > 0 AND ${condition}
        ORDER BY ${status === 'due' ? 'due_at' : 'term_key'}, id LIMIT ? OFFSET ?
      `, owner, deckId, search, ...values, listPageSize + 1, (page - 1) * listPageSize).all();
      return listPage(results.map(wordView), page);
    },
    async addWords(deckId, words, now) {
      const statements = words.map((input) => query(`
        INSERT INTO vocabulary_words (owner, id, deck_id, term, term_key, translation, search_text, examples, due_at)
        SELECT owner, ?, id, ?, ?, ?, ?, ?, ? FROM vocabulary_decks WHERE owner = ? AND id = ?
        ON CONFLICT (owner, deck_id, term_key) DO NOTHING RETURNING ${wordColumns}
      `, crypto.randomUUID(), ...wordFields(input), now, owner, deckId));
      const [found, ...inserted] = await db.batch([
        query('SELECT id FROM vocabulary_decks WHERE owner = ? AND id = ?', owner, deckId),
        ...statements,
      ]);
      if (!found.results.length) return null;
      const entries = inserted.flatMap(({ results }) => results.map(wordView));
      return { added: entries.length, skipped: words.length - entries.length, entries };
    },
    async editWord(id, deckId, input) {
      const row = await query(`
        UPDATE vocabulary_words SET deck_id = ?, term = ?, term_key = ?, translation = ?, search_text = ?, examples = ?
        WHERE owner = ? AND id = ?
          AND EXISTS (SELECT 1 FROM vocabulary_decks WHERE owner = ? AND id = ?)
          AND NOT EXISTS (
            SELECT 1 FROM vocabulary_words WHERE owner = ? AND deck_id = ? AND term_key = ? AND id != ?
          )
        RETURNING ${wordColumns}
      `, deckId, ...wordFields(input), owner, id, owner, deckId, owner, deckId, normalizeText(input.term), id).first();
      return wordView(row);
    },
    removeWord(id) {
      return query('DELETE FROM vocabulary_words WHERE owner = ? AND id = ?', owner, id).run();
    },
    async review(id, count, { interval, due }, now) {
      return wordView(await query(`
        UPDATE vocabulary_words SET interval_minutes = ?, due_at = ?, review_count = review_count + 1
        WHERE owner = ? AND id = ? AND review_count = ? AND due_at <= ?
        RETURNING ${wordColumns}
      `, interval, due, owner, id, count, now).first());
    },
  };
}
