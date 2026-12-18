import {
  GROUP_HEADS,
  NATURAL_TERMS,
  PROCESSING_TERMS,
  searchPageParams,
  searchWords,
} from './food-search';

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

describe('searchPageParams', () => {
  it('orders the parameters as SEARCH_PAGE_SQL expects', () => {
    expect(searchPageParams(['greek', 'yogurt'], 'Greek yogurt', 4, 8)).toEqual([
      ['greek', 'yogurt'],
      'Greek yogurt',
      4,
      8,
      'greek',
      GROUP_HEADS.join(' '),
      PROCESSING_TERMS.join(' '),
      NATURAL_TERMS.join(' '),
    ]);
  });

  it('passes the term lists as space-separated words for to_tsvector', () => {
    const [, , , , , groups, processing, natural] = searchPageParams(['grape'], 'grape', 1, 0);
    for (const list of [groups, processing, natural]) {
      expect(list).toMatch(/^[a-z]+( [a-z]+)*$/);
    }
    expect(processing.split(' ')).toContain('juice');
    expect(natural.split(' ')).toContain('raw');
  });
});
