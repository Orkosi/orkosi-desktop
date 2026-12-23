/**
 * _tool-image.jsx — the four free tools that work on a picture of this computer: resize, compress, the colours of a
 * picture, and a website's icon. Nothing is sent anywhere (_image-work.js); only that a tool was used is told.
 *
 *   POST /api/tools/use     { slug, meta }
 */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Panel, Table, Toggle, fmt, useAct } from '../../kit.jsx';
import { Snippet } from './_app.jsx';
import * as work from './_image-work.js';
import { buildInput, initialValues, keep } from './_tool-form.js';
import { Inputs } from './_tool-run.jsx';

export const IMAGE_TOOLS = ['image-resize', 'image-compress', 'color-palette', 'favicon-generator'];
const MOST = 50;
const MANY = ['image-resize', 'image-compress'];

const DOES = {
  'image-resize': 'Resize',
  'image-compress': 'Compress',
  'color-palette': 'Read the colours',
  'favicon-generator': 'Make the icons',
};

async function doOn(slug, files, options) {
  if (slug === 'color-palette') return { palette: await work.palette(files[0], options.count || 5) };
  if (slug === 'favicon-generator') return work.favicon(files[0], options);
  const made = [];
  for (const file of files)
    made.push({ before: file.size, ...(await (slug === 'image-resize' ? work.resize : work.compress)(file, options)) });
  return { made };
}

function Swatches({ palette }) {
  return (
    <>
      <Table
        label="Palette"
        rows={palette.colors}
        keyOf={(c) => c.name}
        cols={[
          { key: 'swatch', label: '', width: 44, render: (c) => <span className="in-swatch" style={{ background: c.hex }} /> },
          { key: 'name', label: 'Name' },
          { key: 'hex', label: 'HEX', mono: true },
          { key: 'rgb', label: 'RGB', mono: true },
          { key: 'hsl', label: 'HSL', mono: true },
          { key: 'share', label: 'Share of the image', align: 'right', render: (c) => `${fmt.num(Math.round(c.share))}%` },
        ]}
      />
      <div className="row">
        <span className="in-swatch" style={{ background: palette.accent }} /> Accent colour <span className="mono">{palette.accent}</span>
      </div>
      <Snippet title="CSS variables" text={palette.css} />
    </>
  );
}

const save = (file) => (
  <button type="button" className="btn btn-sm" aria-label={`Save ${file.name}`} onClick={() => keep(file.blob, file.name)}>
    <Icon name="download" /> Save
  </button>
);

/** A picture made here, small, from its bytes. */
function Look({ blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url && /^image\//.test(blob.type) ? <img className="in-thumb" src={url} alt="" /> : <Icon name="file-text" />;
}

function Result({ result }) {
  if (result.palette) return <Swatches palette={result.palette} />;
  if (result.files)
    return (
      <>
        <Table
          label="The files of the icon"
          rows={result.files}
          keyOf={(f) => f.name}
          cols={[
            { key: 'look', label: '', width: 52, render: (f) => <Look blob={f.blob} /> },
            { key: 'name', label: 'File' },
            { key: 'size', label: 'Size', align: 'right', render: (f) => fmt.bytes(f.blob.size) },
            { key: 'do', label: '', align: 'right', render: save },
          ]}
        />
        <Snippet title="HTML for the page head" text={result.snippet} />
      </>
    );
  return (
    <Table
      label="Your pictures"
      rows={result.made}
      keyOf={(f, n) => `${n}-${f.name}`}
      cols={[
        { key: 'look', label: '', width: 52, render: (f) => <Look blob={f.blob} /> },
        { key: 'name', label: 'File' },
        {
          key: 'change',
          label: 'Change',
          render: (f) => (f.after ? f.after : f.saved > 0 ? `${fmt.num(Math.round(f.saved))}% lighter` : 'Already as light as it gets'),
        },
        { key: 'size', label: 'Size', align: 'right', render: (f) => fmt.bytes(f.blob.size) },
        { key: 'do', label: '', align: 'right', render: save },
      ]}
    />
  );
}

export function ImageTool({ tool }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  // the server's form of the same tool, without what only a picture of the web or a letter needs
  const inputs = tool.compute.inputs.filter((f) => !['image_url', 'letters', 'background', 'foreground'].includes(f.name));
  const [values, setValues] = useState(() => initialValues(inputs));
  const [files, setFiles] = useState([]);
  const [filled, setFilled] = useState(false);
  const [colour, setColour] = useState(/^#[0-9a-f]{6}$/i.test(product?.brand_color || '') ? product.brand_color : '#ffffff');
  const [result, setResult] = useState(null);
  const many = MANY.includes(tool.slug);
  const needsSize = tool.slug === 'image-resize' && !values.width && !values.height;
  const go = async (event) => {
    event.preventDefault();
    const options = { ...buildInput(inputs, values), background: filled ? colour : '' };
    const out = await run(() => doOn(tool.slug, files, options));
    if (!out) return;
    setResult(out);
    api.post('/tools/use', { slug: tool.slug, meta: { count: files.length } }).catch(() => {}); // counted, never waited for
  };
  return (
    <>
      <Panel label={tool.name}>
        <form className="ok-form" onSubmit={go}>
          <Field label={many ? `Pictures, up to ${MOST}` : 'Picture'} hint="Everything runs on this computer: nothing is uploaded.">
            <input
              className="input"
              type="file"
              name="pictures"
              accept="image/*"
              multiple={many}
              onChange={(e) => {
                setFiles([...e.target.files].slice(0, many ? MOST : 1));
                setResult(null);
              }}
            />
          </Field>
          <Inputs inputs={inputs} values={values} onChange={setValues} />
          {tool.slug === 'favicon-generator' && (
            <div className="row">
              <Toggle label="A colour behind the picture" checked={filled} onChange={setFilled} />
              {filled && <input type="color" aria-label="The colour" value={colour} onChange={(e) => setColour(e.target.value)} />}
            </div>
          )}
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy || !files.length || needsSize}>
              {busy && <Icon name="loader-circle" className="spin" />} {DOES[tool.slug]}
            </button>
            {files.length > 0 && needsSize && <span className="muted">Give a width, a height or both.</span>}
          </div>
        </form>
      </Panel>
      {result && (
        <Panel title="Result">
          <Result result={result} />
        </Panel>
      )}
    </>
  );
}
