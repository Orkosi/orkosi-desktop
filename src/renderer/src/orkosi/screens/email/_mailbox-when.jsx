/**
 * _mailbox-when.jsx: "until when", for a snooze and a message sent later: the times a mail program offers, and a day
 * and time of the person's own. Asks nothing of the server: `onPick(iso)` is what was chosen.
 */
import { useState } from 'react';
import { Modal } from '../../kit.jsx';
import { Pick, Text } from './_parts.jsx';
import { comingTime, scheduleChoices, snoozeChoices } from './_mailbox-words.js';
import { localInput } from './_words.js';

const KINDS = {
  snooze: {
    name: 'Snooze',
    first: 'Snooze until',
    choices: snoozeChoices,
    hint: 'The conversation leaves the Inbox and comes back, unread, at this time.',
    yes: 'Snooze',
  },
  send: {
    name: 'Send later',
    first: 'Send later',
    choices: scheduleChoices,
    hint: 'The message waits in Scheduled and leaves at this time. You can change it until then.',
    yes: 'Go on',
  },
};
const OWN = 'own';

export function When({ kind, disabled, onPick }) {
  const words = KINDS[kind];
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Pick
        name={words.name}
        value=""
        disabled={disabled}
        onChange={(at) => (at === OWN ? setAsking(true) : at && onPick(at))}
        options={[
          ['', words.first],
          ...words.choices().map((c) => [c.at.toISOString(), `${c.label}, ${comingTime(c.at)}`]),
          [OWN, 'Pick date and time'],
        ]}
      />
      {asking && (
        <OwnTime
          words={words}
          onClose={() => setAsking(false)}
          onPick={(at) => {
            setAsking(false);
            onPick(at);
          }}
        />
      )}
    </>
  );
}

function OwnTime({ words, onClose, onPick }) {
  const [value, setValue] = useState(() => localInput(new Date(Date.now() + 24 * 3600 * 1000)));
  const time = new Date(value);
  const real = Boolean(value) && !Number.isNaN(time.getTime());
  const good = real && time.getTime() >= Date.now() + 60_000;
  return (
    <Modal
      title={words.first}
      hint={words.hint}
      onClose={onClose}
      onSubmit={() => onPick(time.toISOString())}
      yes={words.yes}
      disabled={!good}
    >
      <Text
        label="Date and time"
        type="datetime-local"
        value={value}
        onChange={setValue}
        min={localInput(new Date())}
        error={good ? undefined : real ? 'Choose a time that is still to come.' : 'Choose a date and a time.'}
        autoFocus
      />
    </Modal>
  );
}
