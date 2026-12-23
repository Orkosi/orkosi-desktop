/**
 * terminal-find.js — how the words of the find bar are looked for in a terminal's output, and in which colours the
 * matches are marked. Nothing here draws: TerminalFind.jsx is the bar.
 *
 * Adapted from Orca (https://github.com/stablyai/orca:
 * src/renderer/src/components/terminal-pane/search/terminal-search-safe-find.ts and terminal-search-options.ts).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

/** Two #rrggbb colours mixed: `part` of the first over the second. xterm marks matches in plain hex colours only. */
export function mixHex(over, under, part) {
  const read = (hex) => {
    const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim())?.[1];
    if (!digits) return null;
    const six = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
    return [0, 2, 4].map((at) => parseInt(six.slice(at, at + 2), 16));
  };
  const [a, b] = [read(over), read(under)];
  if (!a || !b) return a ? over : under;
  return `#${a
    .map((v, i) =>
      Math.round(v * part + b[i] * (1 - part))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * What the search is asked for. The colours always go along: the addon only moves the match in front and counts
 * them when a search carries its decorations.
 * @param {{ caseSensitive: boolean, regex: boolean, incremental?: boolean, primary: string, background: string }} state
 */
export function findOptions({ caseSensitive, regex, incremental = false, primary, background }) {
  return {
    caseSensitive,
    regex,
    incremental,
    decorations: {
      matchBackground: mixHex(primary, background, 0.25),
      matchOverviewRuler: primary,
      activeMatchBackground: mixHex(primary, background, 0.5),
      activeMatchBorder: primary,
      activeMatchColorOverviewRuler: primary,
    },
  };
}

/** A pattern that can be read. */
export function validPattern(query) {
  try {
    RegExp(query);
    return true;
  } catch {
    return false;
  }
}

/**
 * A narrow terminal can make the width of a mark negative. The match was already moved to, so that error is
 * swallowed: the search goes on and only that mark is not drawn.
 */
export function safeFind(search, term, options) {
  try {
    return search(term, options);
  } catch (error) {
    if (error instanceof Error && /only accepts positive integers/i.test(error.message)) return false;
    // a half-typed pattern like "(" cannot be read yet: an empty search clears the matches of before
    if (options?.regex && error instanceof SyntaxError) return search('', options);
    throw error;
  }
}

/** "2 of 7", "1000+" when there are more than are counted, or that there is none. */
export function countWords({ resultIndex, resultCount }) {
  if (!resultCount) return 'No results';
  return resultIndex < 0 ? `${resultCount}+` : `${resultIndex + 1} of ${resultCount}`;
}
