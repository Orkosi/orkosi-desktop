/**
 * _social-tags.jsx: the tags of the workspace (GET / POST / PATCH / DELETE /tags). Each row is a tag with its
 * colour, its name and how many posts carry it; it can be renamed, recoloured or deleted. The colours are the
 * server's named keys (`meta.colors`), never a colour value. Deleting asks first and says what happens: the tag
 * comes off its posts, the posts stay.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Field, Icon, Load, Modal, Panel, Skeleton, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import {
  DEFAULT_TAG_COLOR,
  cleanTagName,
  deleteTagWords,
  postCountLabel,
  swatchKeys,
  tagColorClass,
  tagColorName,
  tagNameProblem,
} from './_social-planning.js';
import { Item, List } from './_social-auto-parts.jsx';

function TagDialog({ tag, tags, colors, onSaved, onClose }) {
  const { product } = useOrkosi();
  const [name, setName] = useState(tag?.name || '');
  const [color, setColor] = useState(tag?.color || DEFAULT_TAG_COLOR);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const problem = tagNameProblem(name, tags, tag?.id);
  const submit = async () => {
    setTouched(true);
    if (problem) return;
    setBusy(true);
    setError('');
    try {
      const body = { name: cleanTagName(name), color };
      await (tag ? api.patch(`${SOCIAL}/tags/${tag.id}`, body) : api.post(`${SOCIAL}/tags`, { ...body, product_slug: product.slug }));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={tag ? 'Change the tag' : 'New tag'}
      hint={tag ? 'A new name or colour shows on every post that carries this tag.' : 'A coloured label for a campaign or a kind of post.'}
      yes={tag ? 'Save tag' : 'Create tag'}
      busy={busy}
      disabled={touched && Boolean(problem)}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field label="Name" error={touched ? problem : undefined}>
        <input
          className="input"
          value={name}
          maxLength={60}
          placeholder="Summer sale"
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <fieldset className="ok-field sa-fieldset" aria-label="Colour">
        <span className="ok-field-label">Colour</span>
        <div className="sa-swatches">
          {swatchKeys(colors).map((key) => (
            <button
              key={key}
              type="button"
              className="sa-swatch"
              aria-pressed={key === color}
              aria-label={tagColorName(key)}
              title={tagColorName(key)}
              disabled={busy}
              onClick={() => setColor(key)}
            >
              <span className={`sa-dot ${tagColorClass(key)}`} />
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p className="cm-note is-bad" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

export function Tags() {
  const { product } = useOrkosi();
  const list = useLoad(() => api.get(`${SOCIAL}/tags`, { product: product.slug }), [product.slug]);
  const [editing, setEditing] = useState(null); // a tag, or 'new'
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const tags = listOf(list.data);
  const colors = list.data?.meta?.colors;
  const max = list.data?.meta?.max_tags ?? null;
  const atLimit = max !== null && tags.length >= max;
  const reload = () => list.reload(true);
  return (
    <Panel
      flush
      title="Tags"
      hint="Coloured labels for a campaign or a kind of post. Put them on posts to find and filter them later. Only your team sees them."
      actions={
        <button
          type="button"
          className="btn btn-sm"
          disabled={atLimit}
          title={atLimit ? `You have ${max} tags, the most a workspace can keep.` : undefined}
          onClick={() => setEditing('new')}
        >
          <Icon name="plus" /> New tag
        </button>
      }
    >
      {asking}
      <Load
        state={list}
        skeleton={<Skeleton rows={2} cols={2} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="tags" title="No tag yet">
            A tag is a coloured label you put on posts, for a campaign or a kind of post, to find and filter them later.
          </Empty>
        }
      >
        {(body) => (
          <List label="Tags">
            {listOf(body).map((tag) => (
              <Item
                key={tag.id}
                data-tag={tag.id}
                title={
                  <>
                    <span className={`sa-dot ${tagColorClass(tag.color)}`} /> {tag.name}
                  </>
                }
                lines={[`${tagColorName(tag.color)} · ${postCountLabel(tag.post_count)}`]}
                right={
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => setEditing(tag)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete the tag ${tag.name}`}
                      disabled={busy}
                      onClick={async () => {
                        const yes = await confirm({
                          title: `Delete the tag "${tag.name}"?`,
                          body: deleteTagWords(tag.post_count),
                          yes: 'Delete tag',
                          danger: true,
                        });
                        if (yes && (await run(() => api.del(`${SOCIAL}/tags/${tag.id}`), 'Deleted.'))) reload();
                      }}
                    >
                      <Icon name="trash-2" />
                    </button>
                  </>
                }
              />
            ))}
          </List>
        )}
      </Load>
      {editing && (
        <TagDialog tag={editing === 'new' ? null : editing} tags={tags} colors={colors} onSaved={reload} onClose={() => setEditing(null)} />
      )}
    </Panel>
  );
}
