/**
 * r2-host-architecture.js — the Architecture page's diagram as data, the website's rules (CustomerAppHub
 * architecture-graph.js): a PURE function from the answer of GET …/hosting/architecture and the chosen environment
 * to the boxes, their places and the connectors between them. No coordinate is written by hand: columns run left to
 * right (the network, then the product's parts by dependency depth, then the data and the rented machines), every
 * column is centred on the tallest, and a connector exists only for a relation the data states:
 *
 *   network → part      the router's path map of the environment (network.routes: prefix, port)
 *   part → part         depends_on (the API's `edges`)
 *   part → database     the row's tie (database.component_id)
 *   part → machine      the placement of the part in this environment (placement rented_machine, target_id)
 *
 * No React; drawn by r2-host-architecture.jsx; tested in test/r2-host-architecture.test.js.
 */

export const SIZE = Object.freeze({ w: 208, h: 58, gapX: 72, gapY: 16, pad: 16, foot: 22 });

/**
 * The column of every part: 0 for one nothing depends on (traffic enters there), one more than the deepest part
 * that depends on it otherwise. A dependency cycle is cut where it closes (the data is drawn, never looped).
 */
export function layersOf(components, edges) {
  const names = new Set(components.map((c) => c.name));
  const dependents = new Map(components.map((c) => [c.name, []]));
  for (const e of edges || []) if (names.has(e.from) && names.has(e.to) && e.from !== e.to) dependents.get(e.to).push(e.from);
  const layer = new Map();
  const walk = (name, trail) => {
    if (layer.has(name)) return layer.get(name);
    if (trail.has(name)) return -1;
    trail.add(name);
    let depth = 0;
    for (const d of dependents.get(name)) depth = Math.max(depth, walk(d, trail) + 1);
    trail.delete(name);
    layer.set(name, depth);
    return depth;
  };
  for (const c of components) walk(c.name, new Set());
  return layer;
}

const HTTPS = { active: ['HTTPS on', 'ok'], pending: ['HTTPS being set up', 'info'], failed: ['HTTPS needs attention', 'bad'] };

/** The tone of a part's placement in this environment: running and healthy, not answering, anything else, not placed. */
export function placementTone(p) {
  if (!p?.status) return 'muted';
  if (p.health === 'unhealthy') return 'bad';
  return p.status === 'running' ? 'ok' : 'warn';
}

/** A title cut to what fits a box, with an ellipsis. */
export const short = (s, most = 48) => (String(s ?? '').length > most ? `${String(s).slice(0, most - 1)}…` : String(s ?? ''));

/**
 * @param {{ data: object|null, env: string, words?: { engine?: (d: object) => string, storage?: (d: object) => string, kind?: (c: object) => string } }} input
 * @returns {{ nodes: object[], links: object[], width: number, height: number }}
 */
export function diagramOf({ data, env, words = {} }) {
  const components = data?.components || [];
  const environment = (data?.environments || []).find((e) => e.env === env) || null;
  const net = environment?.network || null;
  const databases = (data?.databases || []).filter((d) => d.env === env);
  const machines = data?.machines || [];
  const layers = layersOf(components, data?.edges);
  const engine = words.engine || ((d) => d.engine || 'database');
  const storage = words.storage || (() => '');
  const kind = words.kind || ((c) => c.kind);

  // ── the columns, as lists of boxes without a place yet ──
  const columns = [];
  if (environment) {
    const https = HTTPS[net?.https_status] || ['Not published yet', 'muted'];
    columns.push([
      {
        id: 'network',
        kind: 'network',
        title: short(net?.hostname || environment.hostname || 'No address yet'),
        sub: https[0],
        tone: https[1],
        icon: 'globe',
      },
    ]);
  }
  const depth = Math.max(-1, ...components.map((c) => layers.get(c.name) || 0));
  for (let l = 0; l <= depth; l++)
    columns.push(
      components
        .filter((c) => (layers.get(c.name) || 0) === l)
        .map((c) => {
          const p = c.placements?.[env] || null;
          return {
            id: `part:${c.id}`,
            kind: 'part',
            ref: c.id,
            name: c.name,
            title: short(c.name),
            sub: p?.status ? `${kind(c)}, ${p.health === 'unhealthy' ? 'not answering' : p.status}` : `${kind(c)}, not placed`,
            tone: placementTone(p),
            icon: c.kind,
            opens: true,
          };
        }),
    );
  const right = [
    ...databases.map((d) => ({
      id: `database:${d.id}`,
      kind: 'database',
      ref: d.id,
      title: short(engine(d)),
      sub: storage(d) || 'Database',
      tone: 'ok',
      icon: 'database',
      opens: true,
    })),
    ...machines.map((m) => ({
      id: `machine:${m.id}`,
      kind: 'machine',
      ref: String(m.id),
      title: short(m.name),
      sub: `Rented machine, ${m.status || 'unknown'}`,
      tone: m.status === 'running' ? 'ok' : 'warn',
      icon: 'hard-drive',
    })),
  ];
  if (right.length) columns.push(right);

  // ── places: each column centred on the tallest, the width from the columns ──
  const { w, h, gapX, gapY, pad, foot } = SIZE;
  const heights = columns.map((col) => col.length * h + Math.max(0, col.length - 1) * gapY);
  const tallest = Math.max(0, ...heights);
  const nodes = [];
  columns.forEach((col, i) => {
    let y = pad + (tallest - heights[i]) / 2;
    for (const b of col) {
      nodes.push({ ...b, col: i, x: pad + i * (w + gapX), y, w, h });
      y += h + gapY;
    }
  });
  const width = columns.length ? pad * 2 + columns.length * w + (columns.length - 1) * gapX : 0;
  const height = columns.length ? pad * 2 + tallest + foot : 0;

  // ── the connectors, one per relation the data states ──
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const byName = new Map(components.map((c) => [c.name, c]));
  const links = [];
  const link = (id, kindOf, from, to, label) => {
    const a = byId.get(from);
    const b = byId.get(to);
    if (!a || !b || a === b) return;
    links.push({ id, kind: kindOf, from, to, label: label || null, path: pathBetween(a, b, height - foot / 2) });
  };
  for (const r of net?.routes || []) {
    const c = byName.get(r.component);
    if (c) link(`route:${c.id}:${r.prefix}`, 'route', 'network', `part:${c.id}`, r.port ? `${r.prefix} :${r.port}` : r.prefix);
  }
  for (const e of data?.edges || []) {
    const from = byName.get(e.from);
    const to = byName.get(e.to);
    if (from && to) link(`depends:${from.id}:${to.id}`, 'depends', `part:${from.id}`, `part:${to.id}`);
  }
  for (const d of databases)
    if (d.component_id) link(`data:${d.component_id}:${d.id}`, 'data', `part:${d.component_id}`, `database:${d.id}`);
  for (const c of components) {
    const p = c.placements?.[env];
    if (p?.placement === 'rented_machine' && p.target_id) link(`runs:${c.id}`, 'runs', `part:${c.id}`, `machine:${p.target_id}`);
  }
  return { nodes, links, width, height };
}

/**
 * The path of a connector from the right side of `a` to the left side of `b`: a step that turns in the gap between
 * the two columns; when a column lies between them, the line runs under the diagram instead of through a box.
 */
export function pathBetween(a, b, under) {
  const x1 = a.x + a.w;
  const y1 = a.y + a.h / 2;
  const x2 = b.x;
  const y2 = b.y + b.h / 2;
  const half = SIZE.gapX / 2;
  if (b.col - a.col <= 1 || x2 <= x1) return `M${x1} ${y1} H${x1 + half} V${y2} H${x2}`;
  return `M${x1} ${y1} H${x1 + half} V${under} H${x2 - half} V${y2} H${x2}`;
}

/** The diagram in sentences: the text alternative of the drawing, one line per connector. */
export function sentences(diagram) {
  const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
  const out = [];
  for (const l of diagram.links) {
    const from = byId.get(l.from);
    const to = byId.get(l.to);
    if (!from || !to) continue;
    if (l.kind === 'route') out.push(`Traffic to ${from.title} reaches ${to.name} at ${l.label}.`);
    else if (l.kind === 'depends') out.push(`${from.name} depends on ${to.name}.`);
    else if (l.kind === 'data') out.push(`${from.name} reads the ${to.title} database.`);
    else if (l.kind === 'runs') out.push(`${from.name} runs on ${to.title}.`);
  }
  return out;
}
