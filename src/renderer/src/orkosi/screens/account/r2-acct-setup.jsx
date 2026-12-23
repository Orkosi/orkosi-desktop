/**
 * r2-acct-setup.jsx — on Settings › Setup: the clock that moves the time left between reads, why a finished
 * product is paused and the way back, and "Choose what to build next": the first tasks that wait for their owner,
 * each with its own Start (or the server's offer instead). r2-acct-setup.js works out the words; every estimate,
 * cover and offer is the server's.
 * Routes: GET /apps/provision/status `eta`, `paused`, `first_tasks`; POST /customer/tasks/:id/resume.
 */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Icon, Panel, useAct } from '../../kit.jsx';
import { Lines, Note, creditWords } from './_parts.jsx';
import { CHOICE_SENTENCE, CHOICE_TITLE, advanceEta, choiceActionOf, needsFirstOf, needsFirstSentence } from './r2-acct-setup.js';
import './r2-acct.css';

/**
 * The server's `eta` as it reads now: re-rendered once a second while the setup moves, anchored on the moment
 * each payload arrived; the next read re-anchors it, so it never drifts by more than one poll.
 */
export function useLiveEta(eta, active) {
  const [anchor, setAnchor] = useState({ eta, at: Date.now() });
  if (anchor.eta !== eta) setAnchor({ eta, at: Date.now() });
  const [, setTick] = useState(0);
  const running = Boolean(active && eta);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  if (!running) return eta;
  return advanceEta(eta, (Date.now() - anchor.at) / 1000);
}

/** Why the site is paused and the one way back, under the standing. */
export function PausedNote({ paused }) {
  const { go } = useOrkosi();
  if (!paused) return null;
  const way = {
    plan: ['Pick a plan', () => go('plan')],
    credits: ['Add credits', () => go('credits')],
    hosting: ['Open Hosting', () => go('hosting')],
  }[paused.action];
  return (
    <Note
      tone="warn"
      title={paused.title}
      action={
        way && (
          <button type="button" className="btn btn-sm btn-primary" onClick={way[1]}>
            {way[0]}
          </button>
        )
      }
    >
      {paused.body}
    </Note>
  );
}

/** The first tasks that wait for their owner: listed, each with its own Start, or what the server offers instead. */
export function ChooseNext({ items, onChanged }) {
  const { go, role } = useOrkosi();
  const { run, busy } = useAct();
  const [started, setStarted] = useState(() => new Set());
  if (!items?.length) return null;
  const canStart = role !== 'viewer';
  const start = async (item) => {
    if (await run(() => api.post(`/customer/tasks/${encodeURIComponent(item.task_id)}/resume`, {}), `${item.label} is started.`)) {
      setStarted((prev) => new Set(prev).add(String(item.task_id)));
      onChanged();
    }
  };
  return (
    <Panel title={CHOICE_TITLE} hint={CHOICE_SENTENCE} flush label={CHOICE_TITLE}>
      <div data-testid="setup-choose-next">
        <Lines
          label={CHOICE_TITLE}
          items={items.map((item) => {
            const isStarted = started.has(String(item.task_id));
            const action = isStarted ? 'started' : choiceActionOf(item);
            const needs = needsFirstSentence(needsFirstOf(item));
            const sub = [
              item.estimated_credits !== null && item.estimated_credits !== undefined
                ? `About ${creditWords(item.estimated_credits)}.`
                : null,
              item.starts_after_landing ? 'Starts after your landing page.' : null,
              action === 'needs' ? needs : null,
              action === 'wait' ? 'Your credits do not cover it; what to offer instead is being worked out.' : null,
            ]
              .filter(Boolean)
              .join(' ');
            return {
              id: item.key || String(item.task_id),
              icon: isStarted ? 'circle-check' : 'circle',
              tone: isStarted ? 'ok' : undefined,
              title: item.label || item.title,
              sub: sub || item.purpose,
              onOpen: item.task_id ? () => go('tasks', { task: Number(item.task_id) }) : undefined,
              right: <Badge tone={isStarted ? 'ok' : 'muted'}>{isStarted ? 'Started' : 'Not started'}</Badge>,
              actions: canStart && (
                <ChoiceAction
                  item={item}
                  action={action}
                  busy={busy}
                  onStart={() => start(item)}
                  onPlan={() => go('plan')}
                  onCredits={() => go('credits')}
                />
              ),
            };
          })}
        />
      </div>
    </Panel>
  );
}

function ChoiceAction({ item, action, busy, onStart, onPlan, onCredits }) {
  if (action === 'start') {
    return (
      <button type="button" className="btn btn-sm btn-primary" disabled={busy} aria-label={`Start ${item.label}`} onClick={onStart}>
        <Icon name="play" size={12} /> Start
      </button>
    );
  }
  if (action === 'upgrade') {
    return (
      <button type="button" className="btn btn-sm" aria-label={`Upgrade to start ${item.label}`} onClick={onPlan}>
        Upgrade
      </button>
    );
  }
  if (action === 'buy') {
    return (
      <button type="button" className="btn btn-sm" aria-label={`Buy credits to start ${item.label}`} onClick={onCredits}>
        Buy credits
      </button>
    );
  }
  return null;
}
