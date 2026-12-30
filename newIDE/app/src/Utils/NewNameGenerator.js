// @flow

const newNameGenerator = (
  name /*:string */,
  exists /*:(string) => boolean */,
  prefix /*: string */ = ''
): string => {
  if (!exists(name)) return name;
  if (prefix && !exists(prefix + name)) return prefix + name;

  const [radix, numberSuffix] = splitNameAndNumberSuffix(prefix + name);
  const startingNumberSuffix = numberSuffix === null ? 2 : numberSuffix + 1;
  let potentialName = radix + startingNumberSuffix;
  for (let i = startingNumberSuffix + 1; exists(potentialName); ++i) {
    potentialName = radix + i;
  }
  return potentialName;
};

export const splitNameAndNumberSuffix = (
  text: string
): [string, number | null] => {
  // Keep separators and leading zeros as part of the name.
  const match = text.match(/[1-9]\d*$/);
  if (!match) return [text, null];

  const suffix = match[0];
  return [text.slice(0, -suffix.length), Number(suffix)];
};

export default newNameGenerator;
