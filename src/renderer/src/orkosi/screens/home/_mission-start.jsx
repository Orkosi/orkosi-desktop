/**
 * _mission-start.jsx — giving the product a mission: the aim, what it may spend in total and in one day, whether it
 * publishes by itself, then the server's sentence of all of it, which the owner accepts to start.
 *
 *   POST /api/customer-apps/:appId/mission/preview { allowance_credits, limits: { publish_site }, day_credits? }
 *   POST /api/customer-apps/:appId/mission { aim, allowance_credits, consent, limits, day_credits? }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Modal, Panel, Toggle, useAct } from '../../kit.jsx';
import { Amount, Consent } from './_mission-dialogs.jsx';
import { AIM_EXAMPLE, amountOf, coverWords } from './_mission.js';
import { creditsWords } from './_words.js';

export function StartMission({ base, view, onStarted }) {
  const { run, busy } = useAct();
  const [aim, setAim] = useState('');
  const [amount, setAmount] = useState({ choice: '10000', other: '' });
  const [day, setDay] = useState('');
  const [publish, setPublish] = useState(true);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const last = view.mission?.aim || view.earlier?.[0]?.aim;

  const review = async () => {
    const read = amountOf(amount, view.limits);
    setError(read.error || '');
    if (read.error) return;
    const asked = {
      allowance_credits: read.credits,
      limits: { publish_site: publish },
      ...(Number(day) > 0 && { day_credits: Number(day) }),
    };
    const out = itemOf(await run(() => api.post(`${base}/mission/preview`, asked)));
    if (out?.consent_sentence) setPreview({ ...out, asked });
  };
  const start = async () => {
    const out = await run(
      () => api.post(`${base}/mission`, { aim: aim.trim(), ...preview.asked, consent: preview.consent_sentence }),
      'The mission is started.',
    );
    if (!out) return;
    setPreview(null);
    onStarted(out);
  };
  const cover = preview && coverWords(preview.typical_task);
  return (
    <Panel title={view.has_mission ? 'Start another mission' : 'Start a mission'}>
      <form
        className="ok-form hm-wide"
        onSubmit={(e) => {
          e.preventDefault();
          if (aim.trim() && !busy) review();
        }}
      >
        <Field label="What should this product achieve?">
          <textarea
            className="input"
            rows={4}
            maxLength={2000}
            placeholder={AIM_EXAMPLE}
            value={aim}
            onChange={(e) => setAim(e.target.value)}
          />
        </Field>
        {last && !aim && (
          <button type="button" className="hm-link" onClick={() => setAim(last)}>
            Use the aim of the last mission
          </button>
        )}
        <div className="ok-field">
          <span className="ok-field-label">How much may it spend in total?</span>
          <Amount form={amount} onChange={setAmount} limits={view.limits} />
        </div>
        <Field label="Most credits in one day (optional)" hint="Empty: the platform's usual share of the total.">
          <input className="input hm-short" type="number" min={1} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Toggle
          checked={publish}
          onChange={setPublish}
          label="Publish changes to the live site"
          hint={
            publish
              ? 'On: finished changes that pass every check go live on their own.'
              : 'Off: finished changes stay on the preview copy. The mission asks you to publish them, and waits for you when nothing else is left to do.'
          }
        />
        {error && <p className="is-bad">{error}</p>}
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={busy || !aim.trim()}>
            Review and start
          </button>
        </div>
      </form>
      {preview && (
        <Modal
          title="Read this before it starts"
          hint={`The mission has ${creditsWords(preview.allowance_credits)} in total and works towards the aim without asking you first. It asks you only when a person is needed.`}
          onClose={() => setPreview(null)}
          onSubmit={start}
          busy={busy}
          disabled={preview.can_start === false}
          yes="I accept, start the mission"
        >
          <Consent preview={preview} />
          {cover?.words && <p className="muted">{cover.words}</p>}
          {cover?.warning && <p className="is-warn">{cover.warning}</p>}
        </Modal>
      )}
    </Panel>
  );
}
