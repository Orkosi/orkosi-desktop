'use strict';

/**
 * app-links.test.js — a link that opens the app on a place: what main/app-links.js reads from an address, what the
 * window writes for "Copy link" and where it decides a link leads (renderer/src/app-links.js), and that the two agree.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readAppLink, linkIn } = require('../src/main/app-links');

const read = (url, opts) => readAppLink(url, opts);

test('a link of the app: a task, a product at a page, a conversation, a page of the bar, for a workspace', () => {
  assert.deepEqual(read('orkosi://task/501'), { kind: 'task', id: '501', workspace: null });
  assert.deepEqual(read('orkosi://task/501/'), { kind: 'task', id: '501', workspace: null }, 'a trailing slash (Windows adds one)');
  assert.deepEqual(read('orkosi://Task/501'), { kind: 'task', id: '501', workspace: null }, 'the kind in any case');
  assert.deepEqual(read('orkosi://product/harbor-cafe'), { kind: 'product', slug: 'harbor-cafe', page: null, workspace: null });
  assert.deepEqual(read('orkosi://product/harbor-cafe/brand'), { kind: 'product', slug: 'harbor-cafe', page: 'brand', workspace: null });
  assert.deepEqual(read('orkosi://product/harbor-cafe/settings:profile').page, 'settings:profile', 'a page id with a colon');
  assert.deepEqual(read('orkosi://product/harbor-cafe/settings%3Aprofile').page, 'settings:profile', 'the colon escaped');
  assert.deepEqual(read('orkosi://conversation/c0ffee-1_2'), { kind: 'conversation', id: 'c0ffee-1_2', workspace: null });
  assert.deepEqual(read('orkosi://page/plan'), { kind: 'page', page: 'plan', workspace: null });
  assert.deepEqual(read('orkosi://task/501?workspace=harbor'), { kind: 'task', id: '501', workspace: 'harbor' });
  assert.deepEqual(
    read('orkosi://page/plan?workspace=6d6962ba-0000-4000-8000-00000000e2e0').workspace,
    '6d6962ba-0000-4000-8000-00000000e2e0',
  );
  assert.deepEqual(read('orkosi://task/501?other=1&workspace=harbor').workspace, 'harbor', 'other words in the query are ignored');
  assert.deepEqual(read('orkosi://task/501#top'), { kind: 'task', id: '501', workspace: null }, 'a fragment is ignored');
});

test('what is not a link of the app is left alone', () => {
  for (const url of [
    'orkosi://auth/callback?code=abc', // the sign-in's answer: browser-sign-in.js reads it
    'orkosi://task', // nothing named
    'orkosi://task/abc',
    'orkosi://task/501/extra',
    'orkosi://task/-1',
    'orkosi://task/1234567890123', // longer than an id gets
    'orkosi://product/Harbor Cafe',
    'orkosi://product/harbor-cafe/brand/more',
    'orkosi://product/-starts-with-dash',
    'orkosi://conversation/',
    'orkosi://conversation/has/slash',
    'orkosi://page/Plan With Spaces',
    'orkosi://page/plan?workspace=', // a workspace named but empty
    'orkosi://page/plan?workspace=a%20b',
    'orkosi://user:pass@task/501',
    'orkosi://run/rm-rf',
    'orkosi://settings/sign-out',
    'https://orkosi.com/open/task/501', // the web shape, without the app knowing its origins
    'https://evil.example/open/task/501',
    'http://localhost:3000/open/task/501',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'not a link',
    '',
    `orkosi://task/${'5'.repeat(3000)}`,
  ])
    assert.equal(read(url), null, url);
  assert.equal(read(null), null);
  assert.equal(read(42), null);
  assert.equal(read({}), null);
  assert.equal(read('orkosi://page/plan', { scheme: 'other' }), null, 'another scheme is another app');
  // (an address is read as the system resolves it: `..` is folded before the parts are looked at)
  assert.deepEqual(read('orkosi://product/harbor-cafe/../brand'), { kind: 'product', slug: 'brand', page: null, workspace: null });
});

test('the web shape: /open/… on an origin the app knows bounces into the same place', () => {
  const origins = ['https://orkosi.com', 'http://localhost:4100'];
  assert.deepEqual(read('https://orkosi.com/open/task/501?workspace=harbor', { origins }), {
    kind: 'task',
    id: '501',
    workspace: 'harbor',
  });
  assert.deepEqual(read('https://ORKOSI.com/open/product/harbor-cafe/brand', { origins }).page, 'brand');
  assert.deepEqual(read('http://localhost:4100/open/page/plan', { origins }), { kind: 'page', page: 'plan', workspace: null });
  assert.equal(read('https://orkosi.com/task/501', { origins }), null, 'only under /open/');
  assert.equal(read('https://orkosi.com/open', { origins }), null);
  assert.equal(read('http://orkosi.com/open/task/501', { origins }), null, 'the scheme of the origin too');
  assert.equal(read('https://orkosi.com:8443/open/task/501', { origins }), null, 'and its port');
  assert.equal(read('https://app.orkosi.com/open/task/501', { origins }), null, 'a host that is not the origin');
  assert.equal(read('https://orkosi.com/open/task/501', { origins: ['not an origin'] }), null);
});

test('the link among the arguments a new instance is started with', () => {
  assert.equal(linkIn(['/Applications/Orkosi.app/Contents/MacOS/Orkosi', 'orkosi://task/501']), 'orkosi://task/501');
  assert.equal(linkIn(['electron', '.', '--lang=en-GB', 'ORKOSI://page/plan']), 'ORKOSI://page/plan');
  assert.equal(linkIn(['electron', '.', 'https://orkosi.com/open/task/501']), null, 'a web address is the browser’s');
  assert.equal(linkIn(['electron', '.']), null);
  assert.equal(linkIn(undefined), null);
  assert.equal(linkIn([3, null, 'orkosi://task/5']), 'orkosi://task/5');
});

/** The window's module, with the bar's data inlined (its JSON imports are the bundler's). */
async function windowSide() {
  const dir = path.join(__dirname, '..', 'src', 'renderer', 'src');
  const web = fs.readFileSync(path.join(dir, 'orkosi', 'nav.json'), 'utf8');
  const desktop = fs.readFileSync(path.join(dir, 'orkosi', 'nav-desktop.json'), 'utf8');
  const nav = fs
    .readFileSync(path.join(dir, 'orkosi', 'nav.js'), 'utf8')
    .replace("import data from './nav.json';", `const data=${web};`)
    .replace("import desktop from './nav-desktop.json';", `const desktop=${desktop};`);
  const navUrl = 'data:text/javascript;base64,' + Buffer.from(nav).toString('base64');
  const source = fs.readFileSync(path.join(dir, 'app-links.js'), 'utf8').replace("from './orkosi/nav.js';", `from '${navUrl}';`);
  assert.ok(source.includes(navUrl), 'the import of nav.js was found');
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

const ORG = '6d6962ba-0000-4000-8000-00000000e2e0';
const QUAY = '6d6962ba-0000-4000-8000-00000000e2e1';
const me = {
  active_tenant_id: ORG,
  companies: [
    { id: ORG, slug: 'harbor', name: 'Harbor', role: 'owner' },
    { id: QUAY, slug: 'quay', name: 'Quay Street', role: 'member' },
  ],
};
const products = [
  { id: '101', slug: 'harbor-cafe', name: 'Harbor Cafe' },
  { id: '102', slug: 'quay-books', name: 'Quay Books' },
];

test('"Copy link" writes a link the app reads back to the same place, for the person’s workspace', async () => {
  const w = await windowSide();
  assert.equal(w.workspaceWord(me), 'harbor', 'the workspace by its slug');
  assert.equal(w.workspaceWord({ active_tenant_id: 'x-1', companies: [] }), 'x-1', 'by its id when it has no slug');
  assert.equal(w.workspaceWord(null), null);
  const links = [
    [{ kind: 'task', id: 501 }, 'orkosi://task/501?workspace=harbor', { kind: 'task', id: '501', workspace: 'harbor' }],
    [{ kind: 'product', slug: 'harbor-cafe', page: 'brand' }, 'orkosi://product/harbor-cafe/brand?workspace=harbor', null],
    [{ kind: 'product', slug: 'harbor-cafe', page: 'dashboard' }, 'orkosi://product/harbor-cafe?workspace=harbor', null],
    [
      { kind: 'product', slug: 'harbor-cafe', page: 'settings:profile' },
      'orkosi://product/harbor-cafe/settings%3Aprofile?workspace=harbor',
      null,
    ],
    [{ kind: 'conversation', id: 'c-1' }, 'orkosi://conversation/c-1?workspace=harbor', null],
    [{ kind: 'page', page: 'plan' }, 'orkosi://page/plan?workspace=harbor', { kind: 'page', page: 'plan', workspace: 'harbor' }],
  ];
  for (const [target, written, back] of links) {
    assert.equal(w.linkTo(target, 'harbor'), written);
    const got = readAppLink(written);
    assert.ok(got, written);
    if (back) assert.deepEqual(got, back);
    assert.equal(got.kind, target.kind);
  }
  assert.equal(w.linkTo({ kind: 'task', id: 7 }), 'orkosi://task/7', 'without a workspace');
  // a page shown inside another one at a tab is named by its own id, so the link leads back to that tab
  assert.equal(w.pageIdFor({ id: 'widgets' }, { tab: 'blog' }), 'widget-blog');
  assert.equal(w.pageIdFor({ id: 'widgets' }, {}), 'widgets');
  assert.equal(w.pageIdFor({ id: 'tasks' }, { task: 5 }), 'tasks');
});

test('which workspace a link is for', async () => {
  const w = await windowSide();
  assert.deepEqual(w.workspaceOf({ workspace: null }, me), { same: true });
  assert.deepEqual(w.workspaceOf({ workspace: 'harbor' }, me), { same: true }, 'the person’s own, by slug');
  assert.deepEqual(w.workspaceOf({ workspace: ORG }, me), { same: true }, 'by id');
  assert.deepEqual(w.workspaceOf({ workspace: 'quay' }, me), { company: me.companies[1] }, 'another the person is in: asked');
  assert.deepEqual(w.workspaceOf({ workspace: QUAY }, me), { company: me.companies[1] });
  assert.deepEqual(w.workspaceOf({ workspace: 'nowhere' }, me), { none: true });
  assert.deepEqual(w.workspaceOf({ workspace: 'harbor' }, null), { none: true }, 'nobody known: nowhere to go');
});

test('where a link leads, against the bar and the person’s role', async () => {
  const w = await windowSide();
  const have = { products, role: 'owner' };
  assert.deepEqual(w.aimOf({ kind: 'page', page: 'plan' }, have), { page: 'plan', params: {} });
  assert.deepEqual(
    w.aimOf({ kind: 'page', page: 'widget-blog' }, have),
    { page: 'widgets', params: { tab: 'blog' } },
    'a merged page at its tab',
  );
  assert.match(w.aimOf({ kind: 'page', page: 'no-such-page' }, have).refuse, /does not have/);
  assert.match(w.aimOf({ kind: 'page', page: 'plan' }, { products, role: 'viewer' }).refuse, /your role/);
  assert.deepEqual(w.aimOf({ kind: 'product', slug: 'quay-books', page: null }, have), {
    page: 'dashboard',
    params: {},
    product: 'quay-books',
  });
  assert.deepEqual(w.aimOf({ kind: 'product', slug: 'quay-books', page: 'brand' }, have), {
    page: 'brand',
    params: {},
    product: 'quay-books',
  });
  assert.match(w.aimOf({ kind: 'product', slug: 'nobody', page: 'brand' }, have).refuse, /not in this workspace/);
  assert.match(w.aimOf({ kind: 'product', slug: 'quay-books', page: 'editor' }, { products, role: 'viewer' }).refuse, /your role/);
  // a task and a conversation are checked with Orkosi first: the route to ask, and the page once it answers
  assert.deepEqual(w.aimOf({ kind: 'task', id: '501' }, have), { ask: '/tasks/501', page: 'tasks', params: { task: 501 } });
  assert.deepEqual(w.aimOf({ kind: 'conversation', id: 'c-1' }, have), {
    ask: '/messaging/conversations/c-1',
    page: 'assistant',
    params: { conversation: 'c-1' },
  });
  assert.match(w.aimOf({ kind: 'something' }, have).refuse, /nowhere/);
});

test('what Orkosi answers for a task or a conversation decides whether the link opens', async () => {
  const w = await windowSide();
  const task = { kind: 'task', id: '501' };
  assert.deepEqual(w.arrivedAt(task, { task: { id: 501, product_slug: 'harbor-cafe' } }, { products }), { product: 'harbor-cafe' });
  assert.deepEqual(
    w.arrivedAt(task, { data: { id: '501', product_slug: 'gone' } }, { products }),
    { product: null },
    'a product not listed: the page still opens',
  );
  assert.match(w.arrivedAt(task, { task: { id: 502 } }, { products }).refuse, /task #501/, 'another task answered');
  assert.match(w.arrivedAt(task, {}, { products }).refuse, /task #501/);
  assert.match(w.arrivedAt(task, null, { products }).refuse, /task #501/);
  const chat = { kind: 'conversation', id: 'c-1' };
  assert.deepEqual(w.arrivedAt(chat, { data: { conversation: { id: 'c-1' }, messages: [] } }, { products }), { product: null });
  assert.match(w.arrivedAt(chat, { data: { conversation: null } }, { products }).refuse, /conversation/);
  assert.match(w.taskRefusal(task), /#501/);
});
