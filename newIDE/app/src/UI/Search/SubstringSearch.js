// @flow

/**
 * Finds the items containing all the words of a search, anywhere in the words of their text.
 * Results are in the order the items were added.
 *
 * The texts are scanned at each search instead of being indexed: an index of all the substrings
 * of every word takes hundreds of MB for the asset store.
 */
export default class SubstringSearch {
  _ids: Array<string> = [];
  _texts: Array<string> = [];

  indexDocument(id: string, text: string) {
    this._ids.push(id);
    this._texts.push(text.trim().toLocaleLowerCase());
  }

  search(query: string): Promise<Array<string>> {
    if (!query) return Promise.resolve(this._ids.slice());

    const words = query
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return Promise.resolve([]);

    const results = [];
    for (let i = 0; i < this._texts.length; i++) {
      const text = this._texts[i];
      if (words.every(word => text.includes(word))) {
        results.push(this._ids[i]);
      }
    }
    return Promise.resolve(results);
  }
}
