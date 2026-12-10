import { jsonClient } from '../../../platform/client.mjs';
import { learnedLevel, vocabularyApiPath } from '../contract.mjs';

export const request = jsonClient({ path: vocabularyApiPath });
export const deckPath = (id) => '/decks/' + id;
export const wordsPath = (id) => deckPath(id) + '/words';
export const wordPath = (id) => '/words/' + id;
const deckStorageKey = 'stride-vocabulary-deck';

export function vocabularyState() {
  return {
    decks: [], deckId: sessionStorage.getItem(deckStorageKey) ?? '',
    loadingDecks: true, busy: true, error: '', message: '',

    async init() {
      await this.run(async () => {
        await this.loadDecks();
        await this.deckChanged();
      });
      this.loadingDecks = false;
    },
    async run(action) {
      this.busy = true;
      this.error = '';
      this.message = '';
      try {
        await action();
      } catch (error) {
        this.error = error.message;
      } finally {
        this.busy = false;
      }
    },
    async loadDecks() {
      this.decks = (await request('/decks')).entries;
      if (!this.selectedDeck()) this.rememberDeck(this.decks[0]?.id ?? '');
    },
    selectedDeck() { return this.decks.find(({ id }) => id === this.deckId); },
    rememberDeck(id) {
      this.deckId = id;
      if (id) sessionStorage.setItem(deckStorageKey, id);
      else sessionStorage.removeItem(deckStorageKey);
    },
    selectDeck(event) {
      this.rememberDeck(event.target.value);
      return this.run(() => this.deckChanged());
    },
    deckChanged() {},
  };
}

export function levelLabel(word) {
  const status = { new: 'New', learning: 'Learning', learned: 'Learned' }[word.status];
  return 'Level ' + word.level + '/' + learnedLevel + ' · ' + status;
}
