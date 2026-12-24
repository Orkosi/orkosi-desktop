/** _models.js — how the Models screen says which model does what. The models, their names and the plan are the server's. */

/** The value of one choice in its list: follow the default, a preset, or one model. */
export function choiceValue(choice) {
  if (choice?.mode === 'preset' && choice.preset) return `preset:${choice.preset}`;
  if (choice?.mode === 'model' && choice.model_id) return `model:${choice.model_id}`;
  return 'follow';
}

/** What a value of the list is sent as. */
export function choiceBody(value) {
  const at = value.indexOf(':');
  const kind = at < 0 ? value : value.slice(0, at);
  const id = value.slice(at + 1);
  if (kind === 'preset') return { preset: id, model_id: null };
  if (kind === 'model') return { preset: null, model_id: id };
  return { preset: null, model_id: null };
}

export const presetName = (doc, id) => (doc.presets || []).find((p) => p.id === id)?.label || id || '';

/**
 * The options of one kind of work: the default, the presets, then the models by name (the plan's own first). A model
 * the plan does not include is listed with its reason and cannot be picked (`[id, words, disabled]`): the server
 * would refuse it, so the list says so before the press.
 */
export function choiceOptions(doc, use) {
  const models = [...(use.options || [])].sort((a, b) => Number(b.included) - Number(a.included));
  const out = [
    ['follow', `The default (${presetName(doc, doc.default?.preset)})`],
    ...(doc.presets || []).map((p) => [`preset:${p.id}`, p.label]),
    ...models.map((m) => [
      `model:${m.model_id}`,
      `${m.name}${m.vendor ? `, ${m.vendor}` : ''}${m.included ? '' : ' (not in your plan: move to a higher one to use it)'}`,
      !m.included,
    ]),
  ];
  const now = choiceValue(use.choice);
  if (!out.some(([id]) => id === now))
    out.push([now, use.stale_model?.name || use.runs_on?.name || use.choice?.model_id || 'A model no longer offered']);
  return out;
}

export function runsOnWords(use) {
  const on = use.runs_on || {};
  if (on.automatic || !on.name) return 'Orkosi picks the model for each request';
  const vendor = on.vendor && !on.name.toLowerCase().includes(on.vendor.toLowerCase()) ? ` by ${on.vendor}` : '';
  return `Runs on ${on.name}${vendor}${on.limited_by_plan ? ' (the best your plan includes)' : ''}`;
}

/** What another default would change: `[{ id, label, from, to }]`. */
export function changesBetween(now, next) {
  const before = new Map((now.use_cases || []).map((u) => [u.id, u]));
  return (next?.use_cases || [])
    .map((u) => ({ id: u.id, label: u.label, from: runsOnWords(before.get(u.id) || {}), to: runsOnWords(u) }))
    .filter((r) => r.from !== r.to);
}

export function keyState(key) {
  if (key.status === 'invalid') return ['Refused by the provider', 'bad'];
  if (key.status === 'paused') return ['Paused', 'muted'];
  return key.last_error ? ['In use, last call fell back', 'warn'] : ['In use', 'ok'];
}
