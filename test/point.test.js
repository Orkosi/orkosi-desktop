'use strict';

/**
 * point.test.js — a part of a previewed page chosen for the coding tool: what is kept of what the page answered,
 * the piece of the window its picture is taken of, and what the tool is told.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { pickScript, factsOf, clipOf, messageOf } = require('../src/main/point');

test('what a page answers is kept as plain facts, whatever the page put in them', () => {
  const facts = factsOf({
    url: 'http://localhost:5173/shop',
    title: 'My  shop\n',
    tag: 'BUTTON',
    selector: 'main > button.buy.big',
    text: 'Buy\tnow \x1b]0;a title\x07',
    html: '<button class="buy big">\n  Buy now\x1b[31m\n</button>',
    rect: { x: 10.4, y: 20.6, width: 120, height: '44' },
    more: 'not kept',
  });
  assert.deepEqual(facts, {
    url: 'http://localhost:5173/shop',
    title: 'My shop',
    tag: 'button',
    selector: 'main > button.buy.big',
    text: 'Buy now ]0;a title',
    html: '<button class="buy big">\n  Buy now[31m\n</button>',
    rect: { x: 10, y: 21, width: 120, height: 44 },
  });
  assert.equal(factsOf(null), null);
  assert.equal(factsOf({ tag: 'div' }), null, 'no way to find it: nothing was chosen');
  assert.equal(factsOf({ selector: 'p', html: 'x'.repeat(5000) }).html.length, 1500);
});

test('the picture is of the element with a little room, and only of what shows in the window', () => {
  const view = { width: 1180, height: 800 };
  assert.deepEqual(clipOf({ x: 100, y: 200, width: 120, height: 44 }, view), { x: 88, y: 188, width: 144, height: 68 });
  assert.deepEqual(clipOf({ x: 0, y: 780, width: 1180, height: 300 }, view), { x: 0, y: 768, width: 1180, height: 32 }, 'cut at the edge');
  assert.equal(clipOf({ x: 0, y: 2000, width: 300, height: 40 }, view), null, 'below what the window shows');
});

test('the tool is told which element, the person’s words, the picture and the HTML', () => {
  const facts = factsOf({
    url: 'http://localhost:5173/',
    tag: 'button',
    selector: 'button.buy',
    text: 'Buy now',
    html: '<button class="buy">Buy now</button>',
  });
  assert.equal(
    messageOf(facts, '  Make it wider.  ', '/tmp/pasted-1.png'),
    [
      'About one part of the page http://localhost:5173/: the <button> at button.buy, which reads "Buy now".',
      'Make it wider.',
      'A picture of it as it is drawn now: /tmp/pasted-1.png',
      'Its HTML in the page:\n<button class="buy">Buy now</button>',
    ].join('\n\n'),
  );
  const bare = messageOf(factsOf({ url: 'http://localhost/', tag: 'img', selector: '#logo' }), '', null);
  assert.equal(bare, 'About one part of the page http://localhost/: the <img> at #logo.\n\nLook at it and say what you would change.');
});

test('the program that runs in the page is one expression that can be read as JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(pickScript()));
  assert.match(pickScript(1500), /setTimeout\(\(\) => end\(null\), 1500\)/);
});
