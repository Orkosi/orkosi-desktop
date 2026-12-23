/** _sound.jsx — what a clip sounds like: a narrator and the language it speaks, captions, music, effects, the camera. */
import { Field, Panel, Toggle, useMediaUrl } from '../../kit.jsx';
import { Choice } from './_parts.jsx';

/** "Roger, laid-back, casual" from the voice library's "Roger - Laid-Back, Casual, Resonant". */
const voiceName = (v) => String(v.name || '').replace(/\s+-\s+/, ', ');

export function Sound({ form, set, options }) {
  const url = useMediaUrl();
  const voices = options.voices || [];
  const spoken = voices.find((v) => v.id === (form.voice || options.default_voice_id));
  return (
    <Panel title="Sound and movement">
      <Toggle
        label="Narrator"
        hint="A voice tells the story. The words are written from your brief."
        checked={form.voiceover}
        onChange={(voiceover) => set({ voiceover })}
      />
      {form.voiceover && (
        <>
          <div className="ok-form-row">
            <Field label="Voice">
              <Choice
                value={form.voice}
                onChange={(voice) => set({ voice })}
                items={[{ id: '', label: 'The voice of your brand kit' }, ...voices.map((v) => ({ id: v.id, label: voiceName(v) }))]}
              />
            </Field>
            <Field label="Language">
              <Choice
                value={form.language}
                onChange={(language) => set({ language })}
                items={[
                  { id: '', label: 'The language of your brand kit' },
                  ...(options.languages || []).map((l) => ({ id: l.code, label: l.label })),
                ]}
              />
            </Field>
          </div>
          {spoken?.preview_url && <audio controls preload="none" src={url(spoken.preview_url)} aria-label={`Hear ${voiceName(spoken)}`} />}
          <Toggle
            label="Captions"
            hint="A few words at a time, timed to the voice, in your brand typeface and colours."
            checked={form.captions}
            onChange={(captions) => set({ captions })}
          />
        </>
      )}
      <div className="ok-form-row">
        <Field label="Music">
          <Choice
            value={form.music}
            onChange={(music) => set({ music })}
            items={[
              { id: '', label: 'No music' },
              ...(options.music_tracks || []).map((t) => ({ id: t.id, label: t.credits ? `${t.label}, ${t.credits} credits` : t.label })),
            ]}
          />
        </Field>
        <Field label="Sound effects">
          <Choice
            value={form.sound}
            onChange={(sound) => set({ sound })}
            items={[{ id: '', label: 'None' }, ...(options.sound_effect_packs || []).map((t) => ({ id: t.id, label: t.label }))]}
          />
        </Field>
        <Field label="Camera">
          <Choice
            value={form.motion}
            onChange={(motion) => set({ motion })}
            items={[{ id: '', label: 'As the look asks' }, ...(options.motion_presets || []).map((m) => ({ id: m.id, label: m.label }))]}
          />
        </Field>
      </div>
    </Panel>
  );
}
