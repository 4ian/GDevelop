// @flow
// Matching of the names written by a model against the names that exist.
// No dependency: also used by the script runner.

const MAX_LISTED_NAMES = 30;

// Same rule as the backend `fuzzyFind`: the case, spaces, `-` and `_` are
// what a model gets wrong in a name it has read.
export const simplifyName = (name: string): string =>
  name.toLowerCase().replace(/[\s_-]/g, '');

/**
 * The name to use for `name` among `names`: itself when it exists, else the
 * only one written the same way but for the case and separators. Null when
 * none or several match: guessing would then change something else.
 */
export const findTolerantName = (
  names: Array<string>,
  name: string
): string | null => {
  if (names.includes(name)) return name;
  const simplifiedName = simplifyName(name);
  if (!simplifiedName) return null;
  const matchingNames = names.filter(
    otherName => simplifyName(otherName) === simplifiedName
  );
  return matchingNames.length === 1 ? matchingNames[0] : null;
};

export const listNames = (names: Array<string>): string => {
  if (names.length === 0) return 'none';
  const listedNames = names
    .slice(0, MAX_LISTED_NAMES)
    .map(name => `"${name}"`)
    .join(', ');
  return names.length > MAX_LISTED_NAMES
    ? `${listedNames} (and ${names.length - MAX_LISTED_NAMES} more)`
    : listedNames;
};

const getEditDistance = (a: string, b: string): number => {
  let previousRow = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(
        Math.min(
          previousRow[j] + 1,
          row[j - 1] + 1,
          previousRow[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        )
      );
    }
    previousRow = row;
  }
  return previousRow[b.length];
};

/**
 * The names `name` is probably a misspelling of. Stricter than
 * `findClosestNames`: a short name ("UI" next to "GUI") or a name with
 * another number ("Layer2" next to "Layer1") is wanted as a new name.
 */
export const findMisspelledNames = (
  names: Array<string>,
  name: string
): Array<string> => {
  const simplifiedName = simplifyName(name);
  return names.filter(otherName => {
    const simplifiedOtherName = simplifyName(otherName);
    if (!simplifiedOtherName) return false;
    // Several names written the same way but for the case and separators:
    // `findTolerantName` could not choose one of them.
    if (simplifiedName === simplifiedOtherName) return true;
    return (
      simplifiedName.replace(/\d/g, '') !==
        simplifiedOtherName.replace(/\d/g, '') &&
      getEditDistance(simplifiedName, simplifiedOtherName) <=
        Math.floor(
          Math.min(simplifiedName.length, simplifiedOtherName.length) / 4
        )
    );
  });
};

/**
 * The names the closest to `name`, closest first: those containing it or
 * contained in it, then those within a third of its letters.
 */
export const findClosestNames = (
  names: Array<string>,
  name: string,
  maxCount: number
): Array<string> => {
  const simplifiedName = simplifyName(name);
  if (!simplifiedName) return [];
  return names
    .map(otherName => {
      const simplifiedOtherName = simplifyName(otherName);
      const isContained =
        simplifiedOtherName.includes(simplifiedName) ||
        simplifiedName.includes(simplifiedOtherName);
      const distance = getEditDistance(simplifiedName, simplifiedOtherName);
      return {
        otherName,
        // Being a part of the other name is closer than any misspelling of it.
        score: isContained
          ? Math.abs(simplifiedOtherName.length - simplifiedName.length) /
            (simplifiedName.length + simplifiedOtherName.length)
          : distance <= Math.max(2, simplifiedName.length / 3)
          ? distance
          : Infinity,
      };
    })
    .filter(({ score }) => score !== Infinity)
    .sort((a, b) => a.score - b.score)
    .slice(0, maxCount)
    .map(({ otherName }) => otherName);
};
