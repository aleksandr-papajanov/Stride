import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderEditorList } from '../../../platform/web/components/editor-list.mjs';
import { listQueryLimit } from '../../../platform/list-query.mjs';
import { deckNameLimit, ratings, wordLimits } from '../contract.mjs';
import { renderWordProgress } from './word-progress.mjs';

const path = '/vocabulary';
const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');

async function render(file, values, showPicker = false) {
  const [template, feedback, deckPicker] = await Promise.all([
    read(file), read('feedback.html'), showPicker ? read('deck-picker.html') : '',
  ]);
  return renderTemplate(template, { feedback, deckPicker, ...values });
}

export const vocabularyPage = {
  path,
  title: 'Vocabulary',
  icon: 'menu_book',
  submenuTitle: 'Review',
  renderPage() {
    const grades = Object.entries(ratings).map(([rating, label]) =>
      '<button class="button" type="button" :disabled="busy" @click="grade(\'' + rating + '\')">' + label + '</button>',
    ).join('');
    return render('review.html', { grades, progress: renderWordProgress('card') }, true);
  },
};

export const vocabularyWordsPage = {
  path: path + '/words',
  section: path,
  title: 'Words',
  inSubmenu: true,
  renderPage() {
    const wordList = renderEditorList({
      id: 'vocabulary-words-heading', title: 'Cards', loading: 'busy && !words.length',
      create: { label: 'Add word', action: 'newWord', disabled: 'busy' },
      empty: { show: '!busy && !words.length', text: 'No matching words.' },
      rows: {
        each: 'word in words', key: 'word.id', selected: 'isEditing(word.id)', disabled: 'busy',
        select: 'editWord(word)', label: 'word.term', rowMetadata: renderWordProgress('word'),
      },
    });
    return render('words.html', { listQueryLimit, ...wordLimits, wordList, progress: renderWordProgress('draft') }, true);
  },
};

export const vocabularyDecksPage = {
  path: path + '/decks',
  section: path,
  title: 'Decks',
  inSubmenu: true,
  renderPage() {
    const deckList = renderEditorList({
      id: 'vocabulary-decks-heading', title: 'All decks', loading: 'busy && !decks.length',
      create: { label: 'Add deck', action: 'newDeck', disabled: 'busy' },
      empty: { show: '!busy && !decks.length', text: 'No decks yet.' },
      rows: {
        each: 'deck in decks', key: 'deck.id', selected: 'isEditing(deck.id)', disabled: 'busy',
        select: 'editDeck(deck)', label: 'deck.name', details: 'deckDetails(deck)',
      },
    });
    return render('decks.html', { deckNameLimit, deckList });
  },
};
