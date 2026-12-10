import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { deckPath, request, vocabularyState } from './vocabulary.js';

Alpine.data('vocabularyDecks', () => ({
  ...vocabularyState(),
  deckName: '', deckForm: '',

  get deckTitle() { return this.editingDeck ? 'Rename deck' : 'New deck'; },
  get editingDeck() { return this.deckForm === 'edit'; },
  isEditing(id) { return this.editingDeck && this.deckId === id; },
  deckDetails(deck) {
    return deck.total + ' words · ' + deck.due + ' due · ' + deck.learned + ' learned';
  },
  newDeck() {
    this.deckName = '';
    this.deckForm = 'new';
  },
  editDeck(deck) {
    this.rememberDeck(deck.id);
    this.deckName = deck.name;
    this.deckForm = 'edit';
  },
  closeDeckForm() { this.deckForm = ''; },
  saveDeck() {
    return this.run(async () => {
      const creating = !this.editingDeck;
      const saved = await request(creating ? '/decks' : deckPath(this.deckId), creating ? 'POST' : 'PUT', { name: this.deckName });
      this.rememberDeck(saved.id);
      this.closeDeckForm();
      await this.loadDecks();
      this.message = 'Deck saved.';
    });
  },
  async removeDeck() {
    const id = this.deckId;
    const removed = await confirmAction({
      title: 'Delete ' + this.selectedDeck().name + '?',
      description: 'This deletes all words and review progress in the deck.',
      run: () => request(deckPath(id), 'DELETE'),
    });
    if (!removed) return;
    this.closeDeckForm();
    return this.run(async () => {
      await this.loadDecks();
      this.message = 'Deck deleted.';
    });
  },
}));
