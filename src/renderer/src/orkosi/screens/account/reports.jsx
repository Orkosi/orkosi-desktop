/**
 * Settings › Problem reports — what the person reported as broken, how each fix goes, and the credits it earned. An
 * owner or an admin also reads what the team reported.
 *
 *   GET  /api/bug-reports                       ?app_id&page&limit   { data: [report], page }
 *   GET  /api/bug-reports/mine/drafts           reports started and not sent
 *   GET  /api/bug-reports/team                  owners and admins: every member's
 *   GET  /api/bug-bounty/rules                  what a confirmed report earns
 *   (writing one: _report-new.jsx; one report: _report.jsx)
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Page, Panel, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { More, Note, WithApp, creditWords, useApp, useParts } from './_parts.jsx';
import { DraftReport, NewReport } from './_report-new.jsx';
import { Report } from './_report.jsx';
import { asksToCheck, severityOf, stateOf } from './_reports.js';

export default function Reports() {
  const { role, params } = useOrkosi();
  const app = useApp();
  const [tab, setTab] = useState('mine');
  const [open, setOpen] = useState(null);
  const [writing, setWriting] = useState(false);
  // A second visit to the same report is meaningful after returning to the list.
  useEffect(() => {
    setOpen(params.report ? { id: params.report, team: false } : null);
    setWriting(Boolean(params.new));
  }, [params]);
  const [turn, setTurn] = useState(0);
  const manages = role === 'owner' || role === 'admin';
  if (open)
    return (
      <Report
        key={open.id}
        id={open.id}
        team={open.team}
        onBack={() => {
          setOpen(null);
          setTurn(turn + 1);
        }}
      />
    );
  return (
    <Page
      title="Problem reports"
      hint="Something looks wrong? Report it here and follow the fix. Free. Reporting a bug never costs credits."
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setWriting(true)} disabled={!app.base}>
          <Icon name="bug" /> Report a problem
        </button>
      }
    >
      {manages && (
        <Tabs
          label="Whose reports"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'mine', label: 'My reports' },
            { id: 'team', label: 'Team reports' },
          ]}
        />
      )}
      {tab === 'team' ? (
        <TeamReports key={turn} onOpen={(id) => setOpen({ id, team: true })} />
      ) : (
        <WithApp app={app} none="Reports are about a product hosted on Orkosi. They can be written once it is set up.">
          <Mine key={turn} appId={app.id} onOpen={(id) => setOpen({ id, team: false })} />
        </WithApp>
      )}
      {writing && app.base && (
        <NewReport
          appId={app.id}
          onClose={() => setWriting(false)}
          onSent={() => {
            setWriting(false);
            setTab('mine');
            setTurn(turn + 1);
          }}
        />
      )}
    </Page>
  );
}

const stateCell = (r) => <Badge tone={stateOf(r.status).tone}>{stateOf(r.status).label}</Badge>;

function Mine({ appId, onOpen }) {
  const [finish, setFinish] = useState(null);
  const list = useParts(
    async (page) => {
      const body = await api.get('/bug-reports', { app_id: appId, limit: 50, page: page || 1 });
      const rows = listOf(body);
      return { rows, total: totalOf(body), next: (page || 1) * 50 < (totalOf(body) ?? 0) ? (page || 1) + 1 : null };
    },
    [appId],
    { every: 60000 },
  );
  const drafts = useLoad(() => api.get('/bug-reports/mine/drafts'), []);
  const rules = useLoad(() => api.get('/bug-bounty/rules'), []);
  const earned = list.rows.reduce((sum, r) => sum + (Number(r.credits_awarded) || 0), 0);
  const waiting = list.rows.filter(asksToCheck).length;
  const levels = itemOf(rules.data)?.enabled ? itemOf(rules.data).levels || [] : [];
  return (
    <>
      {listOf(drafts.data).map((d) => (
        <Note
          key={d.id}
          tone="warn"
          title="Not sent yet"
          action={
            <button type="button" className="btn btn-sm" onClick={() => setFinish(d)}>
              Finish the report
            </button>
          }
        >
          {d.title || d.description || `A report you started ${fmt.ago(d.created_at)}.`}
        </Note>
      ))}
      <Load
        state={list.state}
        isEmpty={(b) => !b.rows.length}
        empty={
          <Empty icon="bug" title="No problems reported yet">
            Something on your product looks wrong? Report it here: a task is opened, you follow the fix, and a confirmed report earns
            credits.
          </Empty>
        }
      >
        {(body) => (
          <>
            <Stats
              items={[
                { label: 'Total reported', value: fmt.num(body.total ?? list.rows.length) },
                { label: 'Verified fixed', value: fmt.num(list.rows.filter((r) => r.status === 'verified_fixed').length) },
                { label: 'Waiting for your check', value: fmt.num(waiting), tone: waiting ? 'warn' : undefined },
                { label: 'Credits earned', value: fmt.num(earned) },
              ]}
            />
            <Panel title="Your reports" flush>
              <Table
                label="Problem reports"
                rows={list.rows}
                onRow={(r) => onOpen(r.id)}
                cols={[
                  { key: 'title', label: 'Problem', render: (r) => r.title || r.description },
                  { key: 'severity', label: 'Severity', render: severityOf },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (r) => (asksToCheck(r) ? <Badge tone="warn">Is the problem gone?</Badge> : stateCell(r)),
                  },
                  {
                    key: 'credits',
                    label: 'Credits',
                    align: 'right',
                    render: (r) => (Number(r.credits_awarded) ? fmt.num(r.credits_awarded) : ''),
                  },
                  { key: 'date', label: 'Reported', align: 'right', render: (r) => fmt.date(r.created_at) },
                ]}
              />
              <More list={list} label="Show older reports" />
            </Panel>
          </>
        )}
      </Load>
      {levels.length > 0 && (
        <Panel title="Bounty rules" hint="What a report earns once the problem is confirmed. Steps to reproduce add 3 credits." flush>
          <Table
            label="Bounty rules"
            rows={levels}
            keyOf={(l) => l.level}
            cols={[
              { key: 'label', label: 'Level' },
              { key: 'description', label: 'What it is' },
              { key: 'credits', label: 'Earns', align: 'right', render: (l) => creditWords(l.credits) },
            ]}
          />
        </Panel>
      )}
      {finish && (
        <DraftReport
          draft={finish}
          onClose={() => setFinish(null)}
          onSent={() => {
            setFinish(null);
            drafts.reload();
            list.reload();
          }}
        />
      )}
    </>
  );
}

function TeamReports({ onOpen }) {
  const list = useLoad(() => api.get('/bug-reports/team', { limit: 100 }), []);
  return (
    <Panel title="Team reports" hint="Reports from every member of this workspace." flush>
      <Load
        state={list}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="users" title="No reports from the team yet">
            Reports from every member of this workspace appear here.
          </Empty>
        }
      >
        {(body) => (
          <Table
            label="Team problem reports"
            rows={listOf(body)}
            onRow={(r) => onOpen(r.id)}
            cols={[
              { key: 'title', label: 'Problem', render: (r) => r.title || r.description },
              { key: 'status', label: 'Status', render: stateCell },
              { key: 'by', label: 'Reported by', render: (r) => r.reporter_name || r.reporter_email || '' },
              { key: 'level', label: 'Level', render: (r) => r.severity_level || '' },
              { key: 'date', label: 'Filed', align: 'right', render: (r) => fmt.date(r.created_at) },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}
