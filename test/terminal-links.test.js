'use strict';

/**
 * terminal-links.test.js — what a terminal's text offers to open: web addresses and file paths with their line and
 * column, over wrapped rows, with the key the hover names; and the cost of looking, which must be nothing while a
 * terminal prints (the provider is asked for one row, on hover) and small even then.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/terminal-links.js');

const file = (f) => ({ path: f.path, line: f.line, column: f.column, text: f.text });

test('web addresses, with the punctuation of the sentence left out', async () => {
  const { linksInText } = await load();
  const found = linksInText('Local: http://localhost:5173/, docs at https://example.com/docs#top. (See https://a.test/x).');
  assert.deepEqual(
    found.map((f) => [f.kind, f.url, f.start, f.end]),
    [
      ['url', 'http://localhost:5173/', 7, 29],
      ['url', 'https://example.com/docs#top', 39, 67],
      ['url', 'https://a.test/x', 74, 90],
    ],
  );
  assert.deepEqual(linksInText('nothing here'), []);
  assert.deepEqual(linksInText(''), []);
  assert.deepEqual(linksInText(null), []);
});

test('paths with a line and a column, in the forms the tools print', async () => {
  const { linksInText } = await load();
  const one = (text) => {
    const found = linksInText(text).filter((f) => f.kind === 'file');
    assert.equal(found.length, 1, text);
    return file(found[0]);
  };
  assert.deepEqual(one('error in src/app.js:12:5 something'), { path: 'src/app.js', line: 12, column: 5, text: 'src/app.js:12:5' });
  assert.deepEqual(one('  at ./lib/a.mjs:7'), { path: './lib/a.mjs', line: 7, column: null, text: './lib/a.mjs:7' });
  assert.deepEqual(one('src/x.ts(12,5): error TS2345'), { path: 'src/x.ts', line: 12, column: 5, text: 'src/x.ts(12,5)' });
  assert.deepEqual(one('  File "./a/b.py", line 7, in <module>'), { path: './a/b.py', line: 7, column: null, text: '"./a/b.py", line 7' });
  assert.deepEqual(one("open 'my notes/todo today.md' now"), {
    path: 'my notes/todo today.md',
    line: null,
    column: null,
    text: "'my notes/todo today.md'",
  });
  assert.deepEqual(one('see "docs/a b.md":3'), { path: 'docs/a b.md', line: 3, column: null, text: '"docs/a b.md":3' });
  assert.deepEqual(one('wrote /Users/me/site/pages/index.html.'), {
    path: '/Users/me/site/pages/index.html',
    line: null,
    column: null,
    text: '/Users/me/site/pages/index.html',
  });
  assert.deepEqual(one('modified: README.md'), { path: 'README.md', line: null, column: null, text: 'README.md' });
  assert.deepEqual(one('cat .env'), { path: '.env', line: null, column: null, text: '.env' });
  assert.deepEqual(one('in ../other/x.js:3:1,'), { path: '../other/x.js', line: 3, column: 1, text: '../other/x.js:3:1' });
  assert.deepEqual(one('ficheiro ação/relatório.md:2'), { path: 'ação/relatório.md', line: 2, column: null, text: 'ação/relatório.md:2' });
});

test('what is not a path: bare words, numbers, times, a web address, a path inside an address', async () => {
  const { linksInText } = await load();
  const files = (text) => linksInText(text).filter((f) => f.kind === 'file');
  assert.deepEqual(files('ready in 320 ms'), []);
  assert.deepEqual(files('12:30:00 started'), []);
  assert.deepEqual(files('version 1.2.3'), []);
  assert.deepEqual(files('hello world'), []);
  assert.deepEqual(files('see http://localhost:5173/src/app.js:12'), [], 'inside an address');
  assert.deepEqual(files('a // comment'), []);
  assert.deepEqual(files(''), []);
  // a bare word with a dot is offered (e.g. node.js) and the disk decides: the provider leaves out what does not exist
  assert.equal(files('runs on node.js').length, 1);
});

test('very long lines and repeated paths', async () => {
  const { linksInText } = await load();
  const many = Array.from({ length: 200 }, (_, n) => `src/f${n}.js:${n + 1}`).join(' ');
  const found = linksInText(many);
  assert.equal(found.length, 200);
  assert.equal(found[199].line, 200);
  const same = linksInText('a.js:1 a.js:1 a.js:1');
  assert.deepEqual(
    same.map((f) => f.start),
    [0, 7, 14],
  );
  assert.equal(linksInText('x'.repeat(20000)).length, 0);
});

/** A stand-in for xterm's buffer: rows of text, a row marked wrapped continues the one above. */
function bufferOf(rows) {
  const lines = rows.map(({ text, wrapped = false, wide = [] }) => ({
    isWrapped: wrapped,
    length: text.length + wide.length,
    getCell(x) {
      // a wide character takes two cells: its own, then an empty one of width 0
      let at = 0;
      for (let i = 0; i < text.length; i += 1) {
        const w = wide.includes(i) ? 2 : 1;
        if (x === at) return { getChars: () => text[i], getWidth: () => w };
        if (x === at + 1 && w === 2) return { getChars: () => '', getWidth: () => 0 };
        at += w;
      }
      return { getChars: () => '', getWidth: () => 1 };
    },
  }));
  return { getLine: (y) => lines[y] };
}

test('a line that wraps is read as one, and the range of a link spans the rows', async () => {
  const { logicalLine, linksInText, rangeOf } = await load();
  const buffer = bufferOf([
    { text: 'first line     ' },
    { text: 'error at src/a' },
    { text: 'pp.js:12:5 end   ', wrapped: true },
    { text: 'other' },
  ]);
  const line = logicalLine(buffer, 2);
  assert.equal(line.text, 'error at src/app.js:12:5 end');
  assert.deepEqual([line.start, line.end], [1, 2]);
  assert.equal(logicalLine(buffer, 1).text, line.text, 'from the first row of it too');
  const [link] = linksInText(line.text);
  assert.deepEqual(file(link), { path: 'src/app.js', line: 12, column: 5, text: 'src/app.js:12:5' });
  assert.deepEqual(rangeOf(line.cells, link.start, link.end), { start: { x: 10, y: 2 }, end: { x: 10, y: 3 } });
  assert.equal(logicalLine(buffer, 0).text, 'first line');
  assert.equal(rangeOf([], 0, 3), null);
});

test('a wide character before a path moves its cells, not its text', async () => {
  const { logicalLine, linksInText, rangeOf } = await load();
  const buffer = bufferOf([{ text: '✓ ok a.js:1', wide: [0] }]);
  const line = logicalLine(buffer, 0);
  assert.equal(line.text, '✓ ok a.js:1');
  const [link] = linksInText(line.text);
  assert.deepEqual(rangeOf(line.cells, link.start, link.end), { start: { x: 7, y: 1 }, end: { x: 12, y: 1 } });
});

test('the provider: paths that exist are offered, those that do not are left out, a click needs the key', async () => {
  const { createLinkProvider } = await load();
  const term = { buffer: { active: bufferOf([{ text: 'see src/app.js:3 and gone.js and http://localhost:5173/' }]) } };
  const asked = [];
  const opened = [];
  const hovered = [];
  const provider = createLinkProvider(term, {
    check: async (paths) => {
      asked.push(paths);
      return paths.map((p) => (p.path === 'src/app.js' ? { exists: true, rel: 'src/app.js', workspaceId: 'w1' } : { exists: false }));
    },
    open: (link) => opened.push(link),
    hover: (link) => hovered.push(link.kind),
  });
  const links = await new Promise((resolve) => provider.provideLinks(1, resolve));
  assert.deepEqual(asked, [
    [
      { path: 'src/app.js', line: 3, column: null },
      { path: 'gone.js', line: null, column: null },
    ],
  ]);
  assert.deepEqual(
    links.map((l) => l.text),
    ['src/app.js:3', 'http://localhost:5173/'],
  );
  assert.deepEqual(links[0].decorations, { underline: true, pointerCursor: true });
  links[0].activate({ metaKey: false, ctrlKey: false });
  assert.equal(opened.length, 0, 'a plain click selects text, it opens nothing');
  links[0].activate({ metaKey: true, ctrlKey: false, preventDefault() {} });
  links[1].activate({ metaKey: false, ctrlKey: true });
  assert.deepEqual(
    opened.map((l) => [l.kind, l.rel || l.url, l.workspaceId || null, l.line || null]),
    [
      ['file', 'src/app.js', 'w1', 3],
      ['url', 'http://localhost:5173/', null, null],
    ],
  );
  links[0].hover({});
  assert.deepEqual(hovered, ['file']);
  // a row without anything to open
  const none = { buffer: { active: bufferOf([{ text: 'plain words' }]) } };
  assert.equal(
    await new Promise((resolve) => createLinkProvider(none, { check: async () => [], open() {} }).provideLinks(1, resolve)),
    undefined,
  );
  // the disk could not be asked: the addresses are still offered
  const failing = createLinkProvider(term, { check: async () => Promise.reject(new Error('no')), open() {} });
  const kept = await new Promise((resolve) => failing.provideLinks(1, resolve));
  assert.deepEqual(
    kept.map((l) => l.text),
    ['http://localhost:5173/'],
  );
});

test('the words of the hover name the key of this computer', async () => {
  const { hoverWords } = await load();
  assert.equal(hoverWords({ kind: 'url' }, true), 'Cmd+click opens this address');
  assert.equal(hoverWords({ kind: 'url' }, false), 'Ctrl+click opens this address');
  assert.equal(hoverWords({ kind: 'file', rel: 'src/app.js', line: 12 }, true), 'Cmd+click opens src/app.js at line 12');
  assert.equal(hoverWords({ kind: 'file', path: './x.md', line: null }, false), 'Ctrl+click opens ./x.md');
});

test('looking for links is cheap: ten thousand lines of a build log are read well under a second', async () => {
  const { linksInText } = await load();
  const lines = Array.from({ length: 10000 }, (_, n) =>
    n % 3 === 0
      ? `  ✓ src/components/Thing${n}.jsx:${n}:4 compiled in ${n % 100} ms, see http://localhost:5173/x/${n}`
      : n % 3 === 1
        ? `[${String(n).padStart(5, '0')}] plain words of a log line with numbers 12:30:00 and a 1.2.3 version`
        : `File "./pkg/module_${n}.py", line ${n}, in <module>: raise ValueError("bad value for 'x' at ${n}")`,
  );
  const began = performance.now();
  let total = 0;
  for (const line of lines) total += linksInText(line).length;
  const took = performance.now() - began;
  assert.equal(total >= 10000, true, `found ${total}`);
  assert.equal(took < 1000, true, `took ${took.toFixed(0)} ms`);
});
