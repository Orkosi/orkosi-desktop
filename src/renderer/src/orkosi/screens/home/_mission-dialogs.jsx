/**
 * _mission-dialogs.jsx — the windows of a mission. Whatever raises what it may spend is read back first: the server
 * writes the sentence (POST …/mission/preview), the owner accepts it, and it is sent back word for word.
 *
 *   POST …/mission/preview { allowance_credits | add_credits | day_credits, limits? }
 *   POST …/mission/allowance { add_credits, consent }      PUT …/mission/day-limit { day_credits, consent }
 *   PUT  …/mission/aim { aim }                             POST …/mission/stop { answer }
 *   POST …/mission/carry-on { what_is_missing, consent? }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Field, Modal, useAct } from '../../kit.jsx';
import { Choice } from './_parts.jsx';
import { amountOf, amounts, consentPoints, coverWords } from './_mission.js';
import { creditsFigure, creditsWords } from './_words.js';

/** The sentence the owner accepts, as short points, with the sentence itself under them. */
export function Consent({ preview }) {
  return (
    <div className="hm-consent">
      {consentPoints(preview).map(([title, lines]) => (
        <section key={title}>
          <h3>{title}</h3>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      ))}
      <details className="hm-more" open={!consentPoints(preview).length}>
        <summary>The full sentence you accept</summary>
        <p>{preview.consent_sentence}</p>
      </details>
      {preview.problems?.map((p) => (
        <p key={p} className="is-bad" role="alert">
          {p}
        </p>
      ))}
    </div>
  );
}

/** An amount in dollars: one of the usual ones, or one's own. */
export function Amount({ form, onChange, limits, adding = false }) {
  return (
    <>
      <Choice
        label="The amount"
        options={amounts(limits, adding)}
        value={form.choice}
        onChange={(choice) => onChange({ ...form, choice })}
      />
      {form.choice === 'other' && (
        <Field label="The amount in dollars" hint="One credit is one US cent.">
          <input
            className="input"
            autoFocus
            placeholder="500"
            value={form.other}
            onChange={(e) => onChange({ ...form, other: e.target.value })}
          />
        </Field>
      )}
    </>
  );
}

/** Reads what a raise would allow, shows it, and sends it with the yes. */
function useRaise(base, onSaved) {
  const { run, busy } = useAct();
  const [preview, setPreview] = useState(null);
  const ask = async (body) => {
    const out = itemOf(await run(() => api.post(`${base}/mission/preview`, body)));
    if (out?.consent_sentence) setPreview({ ...out, asked: body });
  };
  const accept = async (send, words) => {
    const out = await run(() => send(preview.consent_sentence), words);
    if (out) onSaved(out);
  };
  return { busy, preview, ask, accept, back: () => setPreview(null) };
}

export function AddAllowance({ base, view, onClose, onSaved }) {
  const raise = useRaise(base, onSaved);
  const [form, setForm] = useState({ choice: '5000', other: '' });
  const [error, setError] = useState('');
  const credits = raise.preview?.asked.add_credits;
  const next = () => {
    if (raise.preview)
      return raise.accept(
        (consent) => api.post(`${base}/mission/allowance`, { add_credits: credits, consent }),
        'The allowance is raised.',
      );
    const read = amountOf(form, view.limits, true);
    setError(read.error || '');
    return read.credits && raise.ask({ add_credits: read.credits });
  };
  return (
    <Modal
      title="Add allowance"
      hint={raise.preview ? `${creditsWords(credits)} more.` : 'How much more may the mission spend?'}
      onClose={onClose}
      onSubmit={next}
      busy={raise.busy}
      disabled={raise.preview?.can_start === false}
      yes={raise.preview ? 'I accept, add it' : 'Review'}
    >
      {raise.preview ? <Consent preview={raise.preview} /> : <Amount form={form} onChange={setForm} limits={view.limits} adding />}
      {error && <p className="is-bad">{error}</p>}
      {raise.preview && coverWords(raise.preview.typical_task)?.words && (
        <p className="muted">{coverWords(raise.preview.typical_task).words}</p>
      )}
    </Modal>
  );
}

export function DayLimit({ base, day, onClose, onSaved }) {
  const raise = useRaise(base, onSaved);
  const [text, setText] = useState(String(day.credits || ''));
  const n = Number(text);
  const fits = Number.isInteger(n) && n >= day.least_credits && n <= day.most_credits;
  const next = () =>
    raise.preview
      ? raise.accept((consent) => api.put(`${base}/mission/day-limit`, { day_credits: n, consent }), 'The limit for one day is saved.')
      : raise.ask({ day_credits: n });
  return (
    <Modal
      title="The limit for one day"
      hint="The most the mission may spend in one day."
      onClose={onClose}
      onSubmit={next}
      busy={raise.busy}
      disabled={!fits}
      yes={raise.preview ? 'I accept, save it' : 'Review'}
    >
      {raise.preview ? (
        <Consent preview={raise.preview} />
      ) : (
        <Field
          label="Credits in one day"
          hint={`From ${Number(day.least_credits).toLocaleString()} to ${creditsFigure(day.most_credits)}. The usual limit is ${creditsFigure(day.usual_credits)}.`}
        >
          <input className="input" type="number" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      )}
    </Modal>
  );
}

export function ChangeAim({ base, mission, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [aim, setAim] = useState(mission.aim || '');
  const save = async () => {
    const out = await run(() => api.put(`${base}/mission/aim`, { aim: aim.trim() }), 'The aim is saved.');
    if (out) onSaved(out);
  };
  return (
    <Modal
      title="Change the aim"
      hint="The mission plans again from the new aim. What it may spend stays as it is."
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!aim.trim() || aim.trim() === mission.aim}
      yes="Save the aim"
    >
      <Field label="What should this product achieve?">
        <textarea className="input" rows={5} autoFocus maxLength={2000} value={aim} onChange={(e) => setAim(e.target.value)} />
      </Field>
    </Modal>
  );
}

export function StopMission({ base, mission, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [answer, setAnswer] = useState('stop_now');
  const { building = 0, finish_may_cost_credits: cost = 0 } = mission.stop || {};
  const stop = async () => {
    const out = await run(() => api.post(`${base}/mission/stop`, { answer }), 'The mission is stopped.');
    if (out) onSaved(out);
  };
  return (
    <Modal
      title="Stop the mission?"
      hint="A stopped mission is not resumed. What it did not spend stays in your balance, and you can start another."
      onClose={onClose}
      onSubmit={stop}
      busy={busy}
      danger
      yes="Stop the mission"
    >
      {building > 0 && (
        <Choice
          label="What happens to what is being built"
          value={answer}
          onChange={setAnswer}
          options={[
            {
              id: 'stop_now',
              label: 'Stop now',
              hint: 'What is being built is paused within about a minute and its work so far is saved. You are charged only what it has used until then. Afterwards you can continue it as an ordinary task, or discard it.',
            },
            {
              id: 'finish',
              label: 'Finish what is being built, then stop',
              hint: `${building === 1 ? 'One task finishes and is' : `${building} tasks finish and are`} charged as usual. That can still cost up to ${creditsWords(cost)}.`,
            },
          ]}
        />
      )}
    </Modal>
  );
}

export function CarryOn({ base, mission, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [text, setText] = useState('');
  const save = async () => {
    const out = await run(() => api.post(`${base}/mission/carry-on`, { what_is_missing: text.trim() || null }), 'The mission carries on.');
    if (out) onSaved(out);
  };
  return (
    <Modal
      title="Not reached yet"
      hint={`The same mission carries on with the ${creditsWords(mission.left_credits)} that are left of its allowance. Nothing is added, and what it spent stays spent.`}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      yes="Carry on"
    >
      <Field label="What is still missing?" hint="The next plan works on that.">
        <textarea className="input" rows={4} autoFocus maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
    </Modal>
  );
}
