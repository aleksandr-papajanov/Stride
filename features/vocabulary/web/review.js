import Alpine from '@alpinejs/csp';
import { levelLabel, request, vocabularyState, wordPath, wordsPath } from './vocabulary.js';

Alpine.data('vocabularyReview', () => ({
  ...vocabularyState(),
  card: null, revealed: false,
  levelLabel,

  deckChanged() { this.closeReview(); },
  get deckSummary() {
    const deck = this.selectedDeck();
    return deck ? deck.due + ' due · ' + deck.new + ' new · ' + deck.learning + ' learning · ' + deck.learned + ' learned' : '';
  },
  get answerLabel() { return this.revealed ? 'Hide answer' : 'Show answer'; },
  get answerExpanded() { return String(this.revealed); },
  get answerHidden() { return String(!this.revealed); },
  toggleAnswer() { this.revealed = !this.revealed; },
  closeReview() {
    this.card = null;
    this.revealed = false;
  },
  async loadReview() {
    this.closeReview();
    const { entries } = await request(wordsPath(this.deckId) + '?status=due');
    this.card = entries[0] ?? null;
    if (!this.card) this.message = 'No words are due in this deck.';
  },
  startReview() {
    return this.run(async () => {
      await this.loadDecks();
      if (this.deckId) await this.loadReview();
    });
  },
  grade(rating) {
    return this.run(async () => {
      const { id, review_count } = this.card;
      try {
        await request(wordPath(id) + '/review', 'POST', { rating, review_count });
      } catch (error) {
        if (error.status === 404 || error.status === 409) this.closeReview();
        throw error;
      }
      this.closeReview();
      await this.loadDecks();
      if (this.deckId) await this.loadReview();
    });
  },
}));
