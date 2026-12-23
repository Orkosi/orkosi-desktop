/**
 * _explore-settings.jsx — Explore › Settings: whether visits are collected at all, how long they are kept, what
 * happens to a visit without cookie consent, and the visits themselves as a file. Under it, what is measured, who is
 * left out, the e-mail reports and the shared links (_stats-settings.jsx, _stats-sharing.jsx).
 *
 *   GET   /api/customer-apps/:appId/insights/analytics/settings
 *   PATCH /api/customer-apps/:appId/insights/analytics/settings { analytics_enabled | retention_months | unconsented }
 *   GET   /api/customer-apps/:appId/insights/analytics/export.csv?range=
 *   GET   /api/customer-apps/:appId/insights/stats/settings
 */
import { api, itemOf } from '../../api.js';
import { Columns, Load, Panel, Toggle, useAct, useLoad } from '../../kit.jsx';
import { Choose, Note, SaveCsv } from './_parts.jsx';
import { Measured, Shields } from './_stats-settings.jsx';
import { Links, Reports } from './_stats-sharing.jsx';
import { rangeWords } from './_words.js';

const KEEP = [1, 3, 6, 12, 13, 24, 36, 60, 120];

const Setting = ({ title, hint, children }) => (
  <div className="an-setting">
    <div>
      {title}
      <p className="muted">{hint}</p>
    </div>
    {children}
  </div>
);

function Collection({ base, range }) {
  const read = useLoad(() => api.get(`${base}/analytics/settings`), [base]);
  const { run, busy } = useAct();
  const change = async (part) => {
    const out = await run(() => api.patch(`${base}/analytics/settings`, part), 'Saved.');
    if (out) read.setData(out);
  };
  return (
    <Panel title="Analytics settings" hint="Collection, retention, consent and export">
      <Load state={read}>
        {(body) => {
          const s = itemOf(body);
          const locked = busy || s.editable === false;
          return (
            <div className="an-stack">
              <Toggle
                checked={s.analytics_enabled !== false}
                disabled={locked}
                onChange={(analytics_enabled) => change({ analytics_enabled })}
                label="Collect visitor analytics"
                hint="Off means your site sends nothing at all; existing figures stay until they age out."
              />
              <Setting
                title="Keep data for"
                hint={`Visits older than this are deleted every night. Platform default: ${s.retention_default_months || 13} months.`}
              >
                <Choose
                  label="Keep data for"
                  disabled={locked}
                  value={s.retention_months ? String(s.retention_months) : 'default'}
                  options={[['default', 'Platform default'], ...KEEP.map((m) => [String(m), `${m} ${m === 1 ? 'month' : 'months'}`])]}
                  onChange={(v) => change({ retention_months: v === 'default' ? null : Number(v) })}
                />
              </Setting>
              <Setting
                title="Visits without cookie consent (EU, UK, Switzerland)"
                hint="Cookieless: the page view counts, and is not tied to any other page the person opens. Drop: nothing is written."
              >
                <Choose
                  label="Visits without cookie consent"
                  disabled={locked}
                  value={s.unconsented || 'cookieless'}
                  options={[
                    ['cookieless', 'Count cookieless'],
                    ['drop', 'Drop'],
                  ]}
                  onChange={(unconsented) => change({ unconsented })}
                />
              </Setting>
              <Setting
                title="Export"
                hint={`Every visit of your product in the ${rangeWords(range)}: time, page, event, session, country, region, city, device, browser, campaign, consent. No IP exists on any row.`}
              >
                <SaveCsv path={`${base}/analytics/export.csv`} query={{ range }} name="analytics.csv" />
              </Setting>
              <Note icon="shield-check">
                First-party, cookieless. IPs are never stored. Data kept {s.retention_months || s.retention_default_months || 13} months.
                Deleting the product deletes every row.
              </Note>
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}

export function Settings({ base, range }) {
  const path = `${base}/stats/settings`;
  const read = useLoad(() => api.get(path), [path]);
  const { run, busy } = useAct();
  /** A change of any of these: done, then read again (what is shown is always the server's answer). */
  const save = async (act, words = 'Saved.') => {
    const out = await run(act, words);
    if (out) await read.reload(true);
    return out;
  };
  return (
    <>
      <Collection base={base} range={range} />
      <Load state={read}>
        {(body) => {
          const settings = itemOf(body);
          const part = { path, settings, save, busy };
          return (
            <>
              <Columns>
                <Measured {...part} />
                <Shields {...part} />
              </Columns>
              {settings.can_manage && (
                <Columns>
                  <Reports {...part} />
                  <Links {...part} />
                </Columns>
              )}
            </>
          );
        }}
      </Load>
    </>
  );
}
