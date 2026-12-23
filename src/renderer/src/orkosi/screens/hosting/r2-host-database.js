/**
 * r2-host-database.js — the pure part of the Database page's table list, the website's rules (databaseQuery.js
 * tableRowsLabel): how many rows a table is said to have, and the size of each beside the whole. No React; tested
 * in test/r2-host-database.test.js.
 *
 * GET …/database/tables → tables: [{ table_name, kind, row_count, estimated_rows, total_bytes }]. `row_count` is the
 * exact count of a small table, else null; `estimated_rows` the database's own estimate when it has one above zero,
 * else null. Both null: a view, or a table neither small nor measured yet. Never "~0 rows": an estimate of zero is
 * what a table never measured looks like, and an owner reads it as "my data is gone".
 */

const count = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const compact = (n) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/**
 * What a table's rows read as: "1 row" / "1,204 rows" when counted, "~1.2M rows" for the database's estimate of a
 * large table, "not counted yet" for a table with neither, and '' for a view.
 * @param {{ kind?: string, row_count?: any, estimated_rows?: any }} table
 */
export function tableRowsLabel(table) {
  const exact = count(table?.row_count);
  if (exact !== null) return `${exact.toLocaleString()} ${exact === 1 ? 'row' : 'rows'}`;
  const estimate = count(table?.estimated_rows);
  if (estimate !== null && estimate > 0) return `~${compact(estimate)} rows`;
  if (table?.kind === 'view') return '';
  return 'not counted yet';
}

/**
 * The rows of the whole schema, said honestly: the counted rows, how many tables are only estimated, how many not
 * counted. `value` is the figure for the tile (counted + estimated, with "~" when any is an estimate), `hint` the
 * words under it; a schema with nothing counted says so instead of 0.
 * @param {object[]} tables
 */
export function rowsSummary(tables) {
  let counted = 0;
  let estimated = 0;
  let estimatedTables = 0;
  let uncounted = 0;
  for (const t of tables || []) {
    const exact = count(t.row_count);
    if (exact !== null) {
      counted += exact;
      continue;
    }
    const estimate = count(t.estimated_rows);
    if (estimate !== null && estimate > 0) {
      estimated += estimate;
      estimatedTables += 1;
    } else if (t.kind !== 'view') uncounted += 1;
  }
  const total = counted + estimated;
  const measured = (tables || []).some((t) => count(t.row_count) !== null) || estimatedTables > 0;
  const parts = [];
  if (estimatedTables) parts.push(`${estimatedTables} ${estimatedTables === 1 ? 'table' : 'tables'} estimated`);
  if (uncounted) parts.push(`${uncounted} not counted yet`);
  return {
    value: measured ? `${estimatedTables ? '~' : ''}${total.toLocaleString()}` : 'Not counted yet',
    hint: measured ? parts.join(' · ') || 'Every table counted' : 'The database counts a table once it is used',
    counted,
    estimated,
    uncounted,
  };
}

/**
 * The size of each table beside the whole: the share of the schema it takes, the largest first when `sorted`.
 * @param {object[]} tables
 * @returns {{ whole: number, largest: number, shares: Map<string, number> }}
 */
export function tableSizes(tables) {
  const bytes = (t) => Math.max(0, Number(t.total_bytes) || 0);
  const whole = (tables || []).reduce((n, t) => n + bytes(t), 0);
  const largest = Math.max(0, ...(tables || []).map(bytes));
  const shares = new Map((tables || []).map((t) => [t.table_name, whole > 0 ? bytes(t) / whole : 0]));
  return { whole, largest, shares };
}

/** The tables in the order the page lists them: the largest first, a view after the tables of the same size. */
export const bySize = (tables) =>
  [...(tables || [])].sort(
    (a, b) => (Number(b.total_bytes) || 0) - (Number(a.total_bytes) || 0) || a.table_name.localeCompare(b.table_name),
  );

/**
 * The line under a table or a query result that holds columns stored encrypted (the personal fields of the site's
 * contact form). The server answers `encrypted: { columns, readable }` when a result holds such a cell: readable =
 * every one was opened for this reader (a member of the product); otherwise at least one is shown as it is stored
 * (the reader is a viewer, the product has no key, or the query cut or joined the value). '' when nothing is
 * encrypted. A list of names (an older answer) is read as columns shown as stored.
 * @param {{ columns?: string[], readable?: boolean }|string[]|null|undefined} encrypted
 */
export function encryptedNote(encrypted) {
  const list = Array.isArray(encrypted) ? encrypted : Array.isArray(encrypted?.columns) ? encrypted.columns : [];
  const columns = list.map((e) => (typeof e === 'string' ? e : e?.column)).filter(Boolean);
  if (!columns.length) return '';
  const names = columns.join(', ');
  return !Array.isArray(encrypted) && encrypted.readable === true
    ? `Stored encrypted and shown here in clear, as under Leads: ${names}. An export writes them as stored.`
    : `Stored encrypted and shown as stored ("enc:…"): ${names}. A member of this product reads these columns in clear when a query selects them unchanged, and under Leads.`;
}
