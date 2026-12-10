import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { levelLabel, request, vocabularyState, wordPath, wordsPath } from './vocabulary.js';

const blankWord = (deckId) => ({ id: '', deck_id: deckId, term: '', translation: '', examples: '' });

Alpine.data('vocabularyWords', () => ({
  ...vocabularyState(),
  words: [], page: 1, hasMore: false, query: '', status: '', filters: '',
  draft: blankWord(''), wordForm: false,
  levelLabel,

  deckChanged() {
    this.closeWordForm();
    return this.loadWords();
  },
  async loadWords(page = 1) {
    if (!this.deckId) {
      this.words = [];
      this.page = 1;
      this.hasMore = false;
      return;
    }
    const result = await request(wordsPath(this.deckId) + '?page=' + page + this.filters);
    this.words = result.entries;
    this.page = result.page;
    this.hasMore = result.has_more;
  },
  filterWords() {
    this.filters = '&' + new URLSearchParams({ q: this.query, status: this.status });
    return this.run(() => this.loadWords());
  },
  previousPage() { return this.run(() => this.loadWords(this.page - 1)); },
  nextPage() { return this.run(() => this.loadWords(this.page + 1)); },
  isEditing(id) { return this.wordForm && this.draft.id === id; },
  newWord() {
    this.draft = blankWord(this.deckId);
    this.wordForm = true;
  },
  editWord(word) {
    this.draft = { ...word, examples: word.examples.join('\n') };
    this.wordForm = true;
  },
  closeWordForm() { this.wordForm = false; },
  get wordTitle() { return this.draft.id ? 'Edit word' : 'New word'; },
  get nextReview() {
    if (!this.draft.id) return '';
    return 'Next review ' + new Date(this.draft.due_at).toLocaleString();
  },
  saveWord() {
    return this.run(async () => {
      const { id, deck_id, term, translation, examples } = this.draft;
      const word = { term, translation, examples: examples.split('\n').map((line) => line.trim()).filter(Boolean) };
      if (id) {
        await request(wordPath(id), 'PUT', { deck_id, ...word });
      } else {
        const result = await request(wordsPath(deck_id), 'POST', { entries: [word] });
        if (!result.added) throw new Error('This word already exists in the destination deck.');
      }
      this.closeWordForm();
      await this.loadDecks();
      await this.loadWords();
      this.message = 'Word saved.';
    });
  },
  async removeWord() {
    const { id, term } = this.draft;
    const removed = await confirmAction({ title: 'Delete ' + term + '?', run: () => request(wordPath(id), 'DELETE') });
    if (!removed) return;
    this.closeWordForm();
    return this.run(async () => {
      await this.loadDecks();
      await this.loadWords();
    });
  },
}));
