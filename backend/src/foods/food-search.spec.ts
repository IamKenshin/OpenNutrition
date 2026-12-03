import { likePrefix, searchWords } from './food-search';

describe('searchWords', () => {
  it('lowercases and splits on whitespace and commas', () => {
    expect(searchWords('Chicken,  BREAST,raw')).toEqual(['chicken', 'breast', 'raw']);
  });

  it('returns no words for punctuation only', () => {
    expect(searchWords(' ,, ')).toEqual([]);
  });

  it('drops one-character words', () => {
    expect(searchWords('vitamin c, a b')).toEqual(['vitamin']);
  });
});

describe('likePrefix', () => {
  it('escapes LIKE wildcards and the escape character', () => {
    expect(likePrefix('100%_a\\b')).toBe('100\\%\\_a\\\\b%');
  });

  it('appends a trailing wildcard', () => {
    expect(likePrefix('rice')).toBe('rice%');
  });
});
