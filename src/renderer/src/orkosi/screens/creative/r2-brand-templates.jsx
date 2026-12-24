/**
 * r2-brand-templates.jsx — the template tiles of Creative that converts (round two, branch r2-brand): each with its
 * example, its kind and the ratio of its first format, and what it still needs from the product (a required need as
 * a warning, a better-with as a quiet note, each with the way to the page where it is added).
 */
import { useOrkosi } from '../../context.js';
import { Icon, Picture } from '../../kit.jsx';
import { exampleOf } from './_templates.js';
import { pageFor, tileOf } from './r2-brand-templates-model.js';
import './r2-brand-creative.css';

export function TemplateTiles({ templates, studios, onPick }) {
  return (
    <div className="cr-grid r2x-grid" role="group" aria-label="Templates">
      {templates.map((t) => (
        <TemplateTile key={t.id} template={t} tile={tileOf(t, studios)} onPick={() => onPick(t.id)} />
      ))}
    </div>
  );
}

function TemplateTile({ template, tile, onPick }) {
  const { go } = useOrkosi();
  const clip = template.kind === 'video';
  return (
    <div className="r2x-tile" data-template={template.id} data-kind={template.kind} data-needs={tile.needs.length}>
      <button type="button" className="cr-tile" onClick={onPick}>
        <Picture
          src={exampleOf(template)}
          alt=""
          className="cr-tile-picture"
          fallback={<Icon name={clip ? 'film' : 'image'} size={20} />}
        />
        <span className="cr-tile-words">
          <span className="r2x-top">
            <span className="r2x-kind">
              <Icon name={clip ? 'clapperboard' : 'image'} size={12} /> {tile.kind}
            </span>
            {tile.ratio && <span className="mono r2x-ratio">{tile.ratio}</span>}
          </span>
          <span className="cr-tile-title">{template.label}</span>
          <span className="muted">{template.short}</span>
        </span>
      </button>
      {tile.needs.length > 0 && (
        <ul className="r2x-needs">
          {tile.needs.map((n) => {
            const way = pageFor(n.action);
            return (
              <li key={n.id} className="r2x-need" data-required={n.required ? 'true' : 'false'}>
                <Icon name={n.required ? 'triangle-alert' : 'info'} size={12} />
                <span>
                  {n.line}
                  {way && n.action?.label && (
                    <>
                      {' '}
                      <button type="button" className="r2x-way" onClick={() => go(way.page, way.params)}>
                        {n.action.label}
                      </button>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
