/**
 * _deploy-gates.jsx — what must be true before a change goes from the test copy to production.
 *
 *   GET /api/customer-apps/:appId/pipeline/gates   { gates, defaults, publishes_by_itself }
 *   PUT /api/customer-apps/:appId/pipeline/gates   the four gates together
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Load, Panel, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { useCanManage } from './_parts.jsx';

function Form({ app, gates, onSaved }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [hours, setHours] = useState(String(gates.min_hours_on_test_copy ?? 0));
  const save = async (change, said) => {
    if (await run(() => api.put(`${app.hub}/pipeline/gates`, { ...gates, ...change }), said)) onSaved();
  };
  const publish = async (on) => {
    if (
      on &&
      !(await confirm({
        title: 'Publish green changes automatically?',
        body: 'From now on a finished change whose checks are green goes live on your site by itself, without asking you.',
        yes: 'Publish automatically',
      }))
    )
      return;
    save(
      { auto_promote_green: on },
      on ? 'Green changes now go live by themselves.' : 'Finished changes now wait for you to promote them.',
    );
  };
  const n = Number(hours);
  const wrong = !/^\d+$/.test(hours) || n > 720;
  return (
    <div className="ok-stack">
      {asking}
      <Toggle
        label="Publish green changes automatically"
        hint={
          gates.auto_promote_green
            ? 'On: a finished change whose checks are green goes live on your site by itself.'
            : 'Off: finished changes wait on the test copy until you promote them. Nothing goes live by itself.'
        }
        checked={gates.auto_promote_green}
        disabled={!can || busy}
        onChange={publish}
      />
      <Toggle
        label="Require green checks on the latest change"
        checked={gates.require_green_verify}
        disabled={!can || busy}
        onChange={(v) => save({ require_green_verify: v }, 'Saved.')}
      />
      <Toggle
        label="Ask for a manual confirmation before promoting"
        checked={gates.require_manual_confirm}
        disabled={!can || busy}
        onChange={(v) => save({ require_manual_confirm: v }, 'Saved.')}
      />
      <form
        className="ok-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!wrong) save({ min_hours_on_test_copy: n }, 'Saved.');
        }}
      >
        <Field label="Minimum hours on the test copy (0 to 720)" error={wrong ? 'A whole number from 0 to 720.' : ''}>
          <span className="row">
            <input className="input" inputMode="numeric" value={hours} disabled={!can} onChange={(e) => setHours(e.target.value.trim())} />
            <button type="submit" className="btn" disabled={!can || busy || wrong || n === gates.min_hours_on_test_copy}>
              Save
            </button>
          </span>
        </Field>
      </form>
    </div>
  );
}

export function Gates({ app }) {
  const state = useLoad(async () => itemOf(await api.get(`${app.hub}/pipeline/gates`)), [app.id]);
  return (
    <Panel
      title="Promotion gates"
      hint="What must be true before a change goes from the test copy to production. Promote refuses with the reason."
    >
      <Load state={state}>
        {(data) => <Form key={data.gates.min_hours_on_test_copy} app={app} gates={data.gates} onSaved={() => state.reload(true)} />}
      </Load>
    </Panel>
  );
}
