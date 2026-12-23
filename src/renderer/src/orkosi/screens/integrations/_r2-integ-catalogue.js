/**
 * _r2-integ-catalogue.js — the figures and marks of the catalogues of Integrations and Widgets: the services of
 * Built-in (GET …/integrations: `data`, `meta: { total, on }`, `built_in`), the widgets (GET …/widgets), the websites
 * of the tag (GET …/embed) and the connected tools (GET /connectors). Pure: no React, no request. Every figure is a
 * field of the answer or a count over its rows.
 */

const rowsOf = (body) => (Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []);
const isInt = (n) => Number.isInteger(n);

/** The mark another company's service is drawn with; null for one of Orkosi's own (its icon is drawn instead). */
export const serviceMark = (service) => (service?.id === 'payments' ? 'stripe' : null);

/** The services on against all of them (the server's `meta` first, the rows when it has none), and the platforms. */
export function builtInFigures(rows, meta, builtIn) {
  const list = rowsOf(rows);
  const total = isInt(meta?.total) ? meta.total : list.length;
  const on = isInt(meta?.on) ? meta.on : list.filter((s) => s?.on).length;
  const platforms = Array.isArray(builtIn?.platforms) ? builtIn.platforms : [];
  const fee = builtIn === undefined || builtIn === null ? null : Number.isFinite(Number(builtIn.fee_pct)) ? Number(builtIn.fee_pct) : null;
  return {
    total,
    on,
    needs: Math.max(0, total - on),
    platforms: platforms.length,
    does: platforms.reduce((n, p) => n + (Array.isArray(p?.does) ? p.does.length : 0), 0),
    fee,
  };
}

/** The widgets: how many are on, live on the site, waiting for their set-up, not installed; the kit's version. */
export function widgetFigures(body) {
  const rows = rowsOf(body);
  const installed = rows.filter((w) => w?.installed);
  return {
    total: rows.length,
    installed: installed.length,
    on: installed.filter((w) => w.enabled).length,
    live: installed.filter((w) => w.enabled && w.site?.on_site === true).length,
    setUp: installed.filter((w) => w.enabled && w.site?.needs_setup === true && w.site?.set_up === false).length,
    notInstalled: rows.length - installed.length,
    kit: body?.meta?.kit_version || null,
  };
}

/** "built in" for a widget that ships with the template, "v1.2.0" for one installed from the catalogue, null before. */
export function versionChip(widget) {
  if (!widget?.installed) return null;
  if (widget.shipping === 'built_in') return 'built in';
  return widget.version ? `v${widget.version}` : null;
}

/** The websites of the tag: seen, waiting, and the room left under the limit. */
export function sitesFigures(embed) {
  const sites = Array.isArray(embed?.sites) ? embed.sites : [];
  const limit = isInt(embed?.sites_limit) && embed.sites_limit > 0 ? embed.sites_limit : null;
  const seen = sites.filter((s) => s?.installed).length;
  const parts = embed?.parts && typeof embed.parts === 'object' ? Object.values(embed.parts) : [];
  return {
    total: sites.length,
    seen,
    waiting: sites.length - seen,
    limit,
    left: limit === null ? null : Math.max(0, limit - sites.length),
    partsOn: parts.filter((p) => p?.enabled === true).length,
    parts: parts.filter((p) => p && typeof p.enabled === 'boolean').length,
  };
}

/** The connected tools: connected, to reconnect, and this month's calls and cost over the connected ones. */
export function toolFigures(tools) {
  const rows = rowsOf(tools);
  const connected = rows.filter((c) => c?.connected);
  let calls = 0;
  let cost = 0;
  let counted = 0;
  for (const c of rows) {
    const u = c?.usage;
    if (!u || !isInt(u.calls_month)) continue;
    counted += 1;
    calls += u.calls_month;
    if (isInt(u.cost_cents_month)) cost += u.cost_cents_month;
  }
  return {
    total: rows.length,
    connected: connected.length,
    expired: rows.filter((c) => c?.state === 'expired').length,
    soon: rows.filter((c) => c?.state === 'coming_soon').length,
    calls: counted ? calls : null,
    cost: counted ? cost : null,
  };
}
