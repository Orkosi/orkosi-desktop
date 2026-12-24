'use strict';

/**
 * r2-host-architecture.test.js — the diagram of the Architecture page as data (screens/hosting/r2-host-architecture.js):
 * the depth of each part from `edges`, the columns and their places, one connector per relation the data states,
 * the path of a connector, and the sentences that stand for the drawing.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/hosting/r2-host-architecture.js');

const placed = { placement: 'orkosi_shared', status: 'running', health: 'healthy' };
const data = {
  environments: [
    {
      env: 'prod',
      hostname: 'cafe.orkosi.app',
      network: { hostname: 'cafe.orkosi.app', https_status: 'active', routes: [{ prefix: '/', component: 'app', port: 3000 }] },
    },
  ],
  components: [
    { id: '1', name: 'app', kind: 'backend', placements: { prod: placed } },
    {
      id: '2',
      name: 'mailer',
      kind: 'worker',
      placements: { prod: { placement: 'rented_machine', target_id: '9', status: 'running', health: 'healthy' } },
    },
    { id: '3', name: 'site', kind: 'frontend', placements: {} },
  ],
  edges: [
    { from: 'app', to: 'mailer' },
    { from: 'site', to: 'app' },
  ],
  databases: [{ id: '61', env: 'prod', engine: 'postgres', version: '16', component_id: '1', storage: { used_gb: 0.03, included_gb: 5 } }],
  machines: [{ id: '9', name: 'cafe-1', status: 'running' }],
};

test('the depth of each part comes from the edges, a cycle is cut where it closes', async () => {
  const { layersOf } = await load();
  const layers = layersOf(data.components, data.edges);
  assert.equal(layers.get('site'), 0, 'nothing depends on the site: traffic enters there');
  assert.equal(layers.get('app'), 1);
  assert.equal(layers.get('mailer'), 2);
  const loop = layersOf(
    [{ name: 'a' }, { name: 'b' }],
    [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ],
  );
  assert.ok(
    [...loop.values()].every((n) => n >= 0),
    'a cycle never loops the walk',
  );
  assert.equal(layersOf([], []).size, 0);
});

test('the columns run network, parts by depth, then data and machines; every column centred on the tallest', async () => {
  const { diagramOf, SIZE } = await load();
  const d = diagramOf({ data, env: 'prod', words: { engine: (x) => `PostgreSQL ${x.version}`, storage: () => '0.03 GB of 5 GB' } });
  const col = (id) => d.nodes.find((n) => n.id === id).col;
  assert.equal(col('network'), 0);
  assert.equal(col('part:3'), 1);
  assert.equal(col('part:1'), 2);
  assert.equal(col('part:2'), 3);
  assert.equal(col('database:61'), 4);
  assert.equal(col('machine:9'), 4);
  const db = d.nodes.find((n) => n.id === 'database:61');
  const machine = d.nodes.find((n) => n.id === 'machine:9');
  assert.equal(machine.y, db.y + SIZE.h + SIZE.gapY, 'the right column stacks its boxes');
  const app = d.nodes.find((n) => n.id === 'part:1');
  assert.equal(app.y + app.h / 2, (db.y + machine.y + SIZE.h) / 2, 'a single box sits at the middle of the tallest column');
  assert.equal(d.width, SIZE.pad * 2 + 5 * SIZE.w + 4 * SIZE.gapX);
  assert.ok(d.height > 2 * SIZE.h, 'as tall as the two-box column');
  assert.equal(d.nodes.find((n) => n.id === 'part:3').sub, 'frontend, not placed');
  assert.equal(d.nodes.find((n) => n.id === 'part:3').tone, 'muted');
  assert.equal(db.title, 'PostgreSQL 16');
  assert.equal(db.sub, '0.03 GB of 5 GB');
});

test('one connector per relation the data states, and nothing without the data', async () => {
  const { diagramOf, sentences } = await load();
  const d = diagramOf({ data, env: 'prod' });
  assert.deepEqual(
    d.links.map((l) => [l.kind, l.from, l.to]),
    [
      ['route', 'network', 'part:1'],
      ['depends', 'part:1', 'part:2'],
      ['depends', 'part:3', 'part:1'],
      ['data', 'part:1', 'database:61'],
      ['runs', 'part:2', 'machine:9'],
    ],
  );
  assert.equal(d.links[0].label, '/ :3000');
  assert.deepEqual(sentences(d), [
    'Traffic to cafe.orkosi.app reaches app at / :3000.',
    'app depends on mailer.',
    'site depends on app.',
    'app reads the postgres database.',
    'mailer runs on cafe-1.',
  ]);
  const bare = diagramOf({ data: { ...data, edges: [], databases: [], machines: [] }, env: 'prod' });
  assert.deepEqual(
    bare.links.map((l) => l.kind),
    ['route'],
    'no edges, no data: only the route remains',
  );
  const none = diagramOf({ data: { environments: [], components: [] }, env: 'prod' });
  assert.deepEqual(none, { nodes: [], links: [], width: 0, height: 0 });
});

test('a connector steps in the gap between two columns, and runs under the diagram past a column between', async () => {
  const { pathBetween, SIZE } = await load();
  const a = { col: 0, x: 0, y: 0, w: 100, h: 50 };
  const next = { col: 1, x: 164, y: 100, w: 100, h: 50 };
  assert.equal(pathBetween(a, next, 300), `M100 25 H${100 + SIZE.gapX / 2} V125 H164`);
  const far = { col: 2, x: 400, y: 0, w: 100, h: 50 };
  assert.equal(pathBetween(a, far, 300), `M100 25 H${100 + SIZE.gapX / 2} V300 H${400 - SIZE.gapX / 2} V25 H400`);
});
