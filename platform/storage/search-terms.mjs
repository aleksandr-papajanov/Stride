export function wordPrefixSearch(query) {
  const words = query.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return words.map((word) => '"' + word + '"*').join(' AND ');
}
