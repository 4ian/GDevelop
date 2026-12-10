// @flow
import SubstringSearch from './SubstringSearch';

const makeSearch = () => {
  const search = new SubstringSearch();
  search.indexDocument('tree', 'Green Tree\nA pixel art tree\nnature, plant');
  search.indexDocument('rock', 'Grey rock\nA big stone\nnature, mineral');
  search.indexDocument('car', '  Red Car\nA fast vehicle\nracing  ');
  return search;
};

describe('SubstringSearch', () => {
  it('finds items by a part of a word, ignoring the case', async () => {
    const search = makeSearch();
    expect(await search.search('tre')).toEqual(['tree']);
    expect(await search.search('ATUR')).toEqual(['tree', 'rock']);
    expect(await search.search('nature,')).toEqual(['tree', 'rock']);
  });

  it('only finds items containing all the words', async () => {
    const search = makeSearch();
    expect(await search.search('nature stone')).toEqual(['rock']);
    expect(await search.search('  art   GREEN ')).toEqual(['tree']);
    expect(await search.search('nature racing')).toEqual([]);
  });

  it('does not find words spanning several words of the text', async () => {
    const search = makeSearch();
    expect(await search.search('green tree')).toEqual(['tree']);
    expect(await search.search('greentree')).toEqual([]);
  });

  it('returns everything for an empty search and nothing for a blank one', async () => {
    const search = makeSearch();
    expect(await search.search('')).toEqual(['tree', 'rock', 'car']);
    expect(await search.search('   ')).toEqual([]);
  });
});
