/**
 * A generic map (key-value) container.
 *
 * Used notably for storing lists of objects for
 * GDevelop generated events.
 */
class Hashtable<T> {
  /**
   * Cached `Object.prototype.hasOwnProperty` so key checks stay safe even if
   * `items` is a null-prototype object (e.g. `Hashtable.newFrom(Object.create(null))`)
   * or contains a key named `"hasOwnProperty"`.
   */
  private static readonly _hasOwn = Object.prototype.hasOwnProperty;

  /**
   * The content of the Hashtable. Prefer using methods rather
   * than accessing this internal object, unless you need to iterate
   * on the values.
   */
  items: { [key: string]: T } = {};

  /**
   * Construct a Hashtable from a JS object.
   *
   * @param items The content of the Hashtable.
   * @returns The new hashtable.
   * @static
   */
  static newFrom<T>(items: { [key: string]: T }): Hashtable<T> {
    const hashtable = new Hashtable<T>();
    hashtable.items = items;
    return hashtable;
  }

  /**
   * Add a key-value pair to the Hashtable.
   * If a value already exists for this key, it is overwritten.
   *
   * @param key The key.
   * @param value The value to associate to the key.
   */
  put(key: string | number, value: T) {
    this.items[key] = value;
  }

  /**
   * Get a value corresponding to a key, or undefined if not found.
   *
   * @param key The key associated to the value.
   */
  get(key: string | number) {
    return this.items[key];
  }

  /**
   * Verify if a key exists in the Hashtable.
   *
   * @param key The key to search in the Hashtable.
   * @returns true if the key exists.
   */
  containsKey(key: string | number): boolean {
    return Hashtable._hasOwn.call(this.items, key);
  }

  /**
   * Remove the value associated to the specified key.
   *
   * @param key The key to remove.
   */
  remove(key: string | number) {
    delete this.items[key];
  }

  /**
   * Get the first key of the Hashtable.
   *
   * @returns The first key of the Hashtable, or undefined if empty.
   */
  firstKey(): string | number | null {
    const items = this.items;
    for (const k in items) {
      if (Hashtable._hasOwn.call(items, k)) {
        return k;
      }
    }
    return null;
  }

  /**
   * Dump all the keys of the Hashtable to an array (which is cleared first).
   *
   * @param result The Array where the result gets pushed.
   */
  keys(result: string[]) {
    result.length = 0;
    const items = this.items;
    for (const k in items) {
      if (Hashtable._hasOwn.call(items, k)) {
        result.push(k);
      }
    }
  }

  /**
   * Dump all the values of the Hashtable to an array (which is cleared first).
   *
   * @param result The Array where the results get pushed.
   */
  values(result: Array<T>) {
    result.length = 0;
    const items = this.items;
    for (const k in items) {
      if (Hashtable._hasOwn.call(items, k)) {
        result.push(items[k]);
      }
    }
  }

  /**
   * Clear the Hashtable.
   */
  clear() {
    // Reallocate instead of `delete` to avoid degrading `items` to V8 dictionary mode.
    const items = this.items;
    if (items) {
      for (const k in items) {
        if (Hashtable._hasOwn.call(items, k)) {
          this.items = {};
          return;
        }
      }
      return;
    }
    this.items = {};
  }
}
