import { learnedLevel } from '../contract.mjs';

export function renderWordProgress(word) {
  const dots = Array.from({ length: learnedLevel }, (_, index) =>
    '<span aria-hidden="true" :data-filled="' + word + '.level >= ' + (index + 1) + ' ? \'true\' : \'false\'"></span>',
  ).join('');
  const label = 'levelLabel(' + word + ')';
  return '<span class="vocabulary-word-progress" role="img" :aria-label="' + label +
    '" :title="' + label + '">' + dots + '</span>';
}
