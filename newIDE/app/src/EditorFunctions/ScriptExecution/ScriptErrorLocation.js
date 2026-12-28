// @flow

export type ScriptErrorLocation = {|
  /** 1-based, in the script source. */
  lineNumber: number,
  columnNumber: number | null,
|};

// Above this, the column is not searched for: every character is a compilation.
const MAX_LINE_LENGTH_FOR_COLUMN = 400;

/**
 * Finds where a script has the syntax error `syntaxErrorMessage`. The engines
 * do not give the position of a syntax error of code compiled with
 * `new Function`, so it is searched for: a parser stops at the first token it
 * can not accept, so the shortest beginning of the script failing with the
 * same message ends on that token.
 *
 * `getSyntaxErrorMessage` compiles a script, without running it, and returns
 * the message of its syntax error (null when it has none).
 *
 * Null when the error is on the end of the script (something is not closed).
 */
export const locateSyntaxError = ({
  jsCode,
  syntaxErrorMessage,
  getSyntaxErrorMessage,
}: {|
  jsCode: string,
  syntaxErrorMessage: string,
  getSyntaxErrorMessage: (jsCode: string) => string | null,
|}): ScriptErrorLocation | null => {
  // Added after a beginning of the script: when the parser gets to it, the
  // error is another one than the error of the script. `@` starts no token;
  // it is of no use for a script whose own error is such a character.
  const endMarker =
    getSyntaxErrorMessage('@') === syntaxErrorMessage ? '\n}' : '\n@';
  const hasSameError = (scriptBeginning: string): boolean =>
    getSyntaxErrorMessage(scriptBeginning + endMarker) === syntaxErrorMessage;

  const lines = jsCode.split('\n');
  if (!hasSameError(jsCode)) return null;

  let firstLinesCount = 1;
  let lastLinesCount = lines.length;
  while (firstLinesCount < lastLinesCount) {
    const linesCount = Math.floor((firstLinesCount + lastLinesCount) / 2);
    if (hasSameError(lines.slice(0, linesCount).join('\n')))
      lastLinesCount = linesCount;
    else firstLinesCount = linesCount + 1;
  }
  const lineNumber = firstLinesCount;
  const line = lines[lineNumber - 1];
  if (line.length > MAX_LINE_LENGTH_FOR_COLUMN)
    return { lineNumber, columnNumber: null };

  const previousLines = lines
    .slice(0, lineNumber - 1)
    .map(previousLine => previousLine + '\n')
    .join('');
  for (let length = 1; length <= line.length; length++) {
    if (!hasSameError(previousLines + line.slice(0, length))) continue;
    // `length` is where the refused token ends: when the message quotes it
    // ("Unexpected identifier 'foo'"), give where it starts.
    const quotedToken = /'([^']+)'$/.exec(syntaxErrorMessage);
    const tokenLength =
      quotedToken && line.slice(0, length).endsWith(quotedToken[1])
        ? quotedToken[1].length
        : 1;
    return { lineNumber, columnNumber: length - tokenLength + 1 };
  }
  return { lineNumber, columnNumber: null };
};

const MAX_SOURCE_LINE_LENGTH = 160;

/**
 * An error message followed by where it is in the script and the source line,
 * for the next script to be corrected without counting lines.
 */
export const addLocationToMessage = ({
  message,
  jsCode,
  location,
}: {|
  message: string,
  jsCode: string,
  location: ScriptErrorLocation | null,
|}): string => {
  if (!location) return message;
  const sourceLine = (jsCode.split('\n')[location.lineNumber - 1] || '').trim();
  return `${message.replace(/[.?]?$/, match => match || '.')} At line ${
    location.lineNumber
  }${
    location.columnNumber !== null ? `, column ${location.columnNumber}` : ''
  }${
    sourceLine
      ? `: \`${
          sourceLine.length > MAX_SOURCE_LINE_LENGTH
            ? `${sourceLine.slice(0, MAX_SOURCE_LINE_LENGTH)}…`
            : sourceLine
        }\``
      : ''
  }`;
};
