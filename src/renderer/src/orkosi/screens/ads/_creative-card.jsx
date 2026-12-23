/**
 * _creative-card.jsx — one creative family as a card: the picture (or the video, playing) in the frame of its format,
 * never cropped; the other formats a press away; the words; the badges (a video, its template, how its ads stand on
 * Meta); and its actions. The model is _creative-model.js.
 */
import { useState } from 'react';
import { Badge, Icon, Out, Picture, Skeleton, useMediaUrl } from '../../kit.jsx';
import { RowButton } from './_parts.jsx';
import { FORMAT_LABEL, badgesOf, creativeLabel, ctaLabel, formatOf, isVideoCreative, noPictureWords } from './_creative-model.js';

/** The frame of one format: a video that plays, a picture that fits, or the words of why there is none. */
function Frame({ creative, children }) {
  const url = useMediaUrl()(creative.video_url);
  const name = creativeLabel(creative);
  return (
    <div className={`ada-frame is-${formatOf(creative)}`} data-format={formatOf(creative)}>
      {isVideoCreative(creative) ? (
        <video controls preload="metadata" src={url} poster={creative.image_url || undefined} aria-label={`The video of ${name}`} />
      ) : (
        <Picture
          src={creative.image_url}
          alt={name}
          fit="contain"
          fallback={
            <>
              <Icon name="image" size={20} />
              <span>{noPictureWords(creative)}</span>
            </>
          }
        />
      )}
      {children}
    </div>
  );
}

/**
 * @param {{ family: { master: object, children: object[] }, busy?: boolean, onEdit: (c: object) => void,
 *   onRemake: (c: object) => void, onDelete: (c: object) => void }} props
 */
export function CreativeCard({ family, busy = false, onEdit, onRemake, onDelete }) {
  const formats = [family.master, ...family.children];
  const [shown, setShown] = useState(0);
  const master = family.master;
  const creative = formats[Math.min(shown, formats.length - 1)];
  const name = creativeLabel(master);
  const badges = badgesOf(master, formats);
  return (
    <article className="ad-creative" data-creative={master.id}>
      <Frame creative={creative}>
        {formats.length > 1 && (
          <div className="ada-formats" role="group" aria-label={`Formats of ${name}`}>
            {formats.map((c, n) => (
              <button key={c.id} type="button" aria-pressed={n === shown} onClick={() => setShown(n)}>
                {FORMAT_LABEL[formatOf(c)]}
              </button>
            ))}
          </div>
        )}
      </Frame>
      <div className="ad-creative-words">
        <strong>{name}</strong>
        <span className="ad-clamp">{master.primary_text}</span>
        {master.description && <span className="muted ad-clamp">{master.description}</span>}
        <span className="muted">{ctaLabel(master.cta)}</span>
        {badges.length > 0 && (
          <div className="ada-badges">
            {badges.map((b) => (
              <Badge key={b.id} tone={b.tone}>
                {b.words}
              </Badge>
            ))}
          </div>
        )}
      </div>
      <footer className="ada-card-foot">
        {master.destination_url ? <Out href={master.destination_url}>{master.destination_url.replace(/^https?:\/\//, '')}</Out> : <span />}
        <span className="ad-inline">
          <RowButton icon="pencil" label={`Change the words of ${name}`} disabled={busy} onClick={() => onEdit(master)} />
          {!isVideoCreative(master) && (
            <RowButton icon="sparkles" label={`Make the picture of ${name} again`} disabled={busy} onClick={() => onRemake(master)} />
          )}
          <RowButton icon="trash-2" label={`Delete ${name}`} disabled={busy} onClick={() => onDelete(master)} />
        </span>
      </footer>
    </article>
  );
}

/** The cards while the creatives are read. */
export function CreativesSkeleton({ count = 3 }) {
  return (
    <div className="ad-creatives" data-state="loading">
      {Array.from({ length: count }, (_, n) => (
        <Skeleton key={n} card height={240} />
      ))}
    </div>
  );
}
