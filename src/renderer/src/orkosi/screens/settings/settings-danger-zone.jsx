import { api } from '../../api.js';
import { Page, Panel, Out, useAct, useConfirm } from '../../kit.jsx';
import { useOrkosi } from '../../context.js';
import { webPathOf } from '../../nav.js';
import { leaveSession, Setting } from './_parts.jsx';

export default function DangerZone() {
  const { origin, page, go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  async function end() {
    if (
      !(await confirm({
        title: 'Sign out everywhere?',
        body: 'All your devices will need to sign in again, including this computer.',
        yes: 'Sign out everywhere',
        danger: true,
      }))
    )
      return;
    await run(async () => {
      await api.post('/auth/refresh/logout', { all_devices: true });
      await leaveSession();
    });
  }
  return (
    <Page narrow>
      {asking}
      <Panel title="Your data">
        <Setting label="Download a copy" hint="The ZIP file contains private account data. Keep it somewhere safe.">
          <button className="btn" disabled={busy} onClick={() => run(() => api.save('/settings/data-export', {}, 'orkosi-data.zip'))}>
            Export data
          </button>
        </Setting>
      </Panel>
      <Panel title="Sessions">
        <Setting label="Review signed-in devices" hint="Sign out a single device or check its most recent activity.">
          <button className="btn" onClick={() => go('settings:security')}>
            Review devices
          </button>
        </Setting>
        <Setting label="End every session" hint="This includes your active session on this computer.">
          <button className="btn btn-danger" disabled={busy} onClick={end}>
            Sign out everywhere
          </button>
        </Setting>
      </Panel>
      <Panel
        title="Delete an account or product"
        hint="Review affected products, ownership and recovery options on the website before confirming deletion."
      >
        <Out href={origin + webPathOf(page)}>Review deletion options</Out>
      </Panel>
    </Page>
  );
}
