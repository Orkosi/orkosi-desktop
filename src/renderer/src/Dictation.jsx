/**
 * Dictation.jsx — the microphone of a text box: press, speak, the words appear in the box, press again to stop.
 * The words are recognised on this computer by the system's own recogniser (main/speech.js); no sound is kept or
 * sent anywhere. The button is drawn only where a recogniser really is (speech:available says so), so Windows and
 * Linux show no microphone until one is built for them. The first press explains in plain words what the system
 * will ask (the microphone, and speech recognition), once.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { Dialog } from './Dialogs.jsx';
import { call, desktop } from './desktop.js';
import { startDraft, applyResult, settle, composed } from './dictation-words.js';
import './Dictation.css';

/** What this computer can do, asked once for the whole window and shared by every microphone. */
let ability = null;
const askAbility = () => {
  if (!ability) {
    ability = call('speech:available', { lang: navigator.language }).catch(() => ({ available: false, mic: 'denied', why: '' }));
  }
  return ability;
};
/**
 * @param {{ value: string, onChange: (text: string) => void, toast?: (words: string, tone?: string) => void,
 *   disabled?: boolean, what?: string, size?: number, className?: string }} props
 * `what`: what the box is for, in the button's words ("the message", "the title"). `value`/`onChange`: the box's
 * text, which the heard words are added to.
 */
export function MicButton({ value, onChange, toast, disabled = false, what = 'the message', size = 14, className = '' }) {
  const id = useId();
  const [can, setCan] = useState(null); // speech:available's answer, or null while it is asked
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [asking, setAsking] = useState(false); // the plain words before the system's own question, the first time
  const draft = useRef(startDraft(''));
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const say = useCallback((words, tone) => toast?.(words, tone), [toast]);

  useEffect(() => {
    let live = true;
    askAbility().then((answer) => live && setCan(answer));
    return () => {
      live = false;
    };
  }, []);

  // the recogniser's words for this box only (each microphone has its own id)
  useEffect(() => {
    const off = desktop.on('speech:event', (event) => {
      if (!event || event.id !== id) return;
      if (event.type === 'level') setLevel(event.value);
      else if (event.type === 'partial' || event.type === 'final') {
        draft.current = applyResult(draft.current, event.text, event.type === 'final');
        onChangeRef.current(composed(draft.current));
      } else if (event.type === 'error') say(event.message, 'warn');
      else if (event.type === 'end') {
        draft.current = settle(draft.current);
        onChangeRef.current(composed(draft.current));
        setListening(false);
        setLevel(0);
      }
    });
    return off;
  }, [id, say]);

  // a box that goes away while it listens stops the listening
  useEffect(() => () => void call('speech:stop', { id }).catch(() => {}), [id]);

  const start = async () => {
    draft.current = startDraft(valueRef.current);
    setListening(true);
    try {
      await call('speech:start', { id, lang: can?.lang || navigator.language });
      // the system's answer about the microphone is known now
      setCan((c) => (c ? { ...c, mic: 'granted' } : c));
    } catch (err) {
      setListening(false);
      setCan((c) => (c && err.code === 'mic-denied' ? { ...c, mic: 'denied' } : c));
      say(err.message, 'warn');
    }
  };
  const stop = () => call('speech:stop', { id }).catch(() => {});
  const press = () => {
    if (listening) return stop();
    if (!can.onDevice) return say(can.why, 'warn');
    if (can.mic === 'denied')
      return say('The microphone is off for Orkosi. Turn it on in System Settings, Privacy and Security, Microphone.', 'warn');
    if (can.mic === 'not-determined') return setAsking(true);
    return start();
  };

  if (!can?.available) return null;
  const title = listening ? 'Stop dictating' : `Dictate ${what}: press, speak, press again to stop`;
  return (
    <>
      <button
        type="button"
        className={`mic ${listening ? 'is-listening' : ''} ${className}`}
        aria-label={listening ? 'Stop dictating' : `Dictate ${what}`}
        aria-pressed={listening}
        title={title}
        disabled={disabled}
        style={{ '--level': level }}
        onClick={press}
      >
        {listening ? (
          <span className="mic-level" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        ) : (
          <Icon name="mic" size={size} />
        )}
      </button>
      {asking && (
        <Dialog
          label="Use the microphone"
          onClose={() => setAsking(false)}
          onSubmit={(event) => {
            event.preventDefault();
            setAsking(false);
            start();
          }}
        >
          <h2>Use the microphone?</h2>
          <p className="muted">
            Orkosi listens while you speak and turns the sound into words on this computer. Nothing is sent anywhere and no sound is kept.
          </p>
          <p className="muted">Your Mac will ask you once to allow the microphone, and once to allow speech recognition.</p>
          <div className="row end">
            <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>
              Not now
            </button>
            <button type="submit" className="btn btn-primary">
              <Icon name="mic" /> Allow and start
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
