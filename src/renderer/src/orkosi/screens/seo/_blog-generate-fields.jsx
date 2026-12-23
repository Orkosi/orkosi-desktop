/**
 * _blog-generate-fields.jsx — the fields of the source an article is written from, one set per tab of the window:
 * a followed keyword, an AI question, a saved competitor, or the owner's own words; the kind of article and the
 * tone beside them; and what is known about the keyword or the question (a figure never read says so in words,
 * never a zero). A list with nothing in it says where to fill it (the SEO page), never a dead select.
 */
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, fmt } from '../../kit.jsx';
import { counter } from './_blog-helpers.js';
import { answersSentence, chosenRow, competitorLabel, keywordLabel, opportunityOf, promptLabel } from './_blog-model.js';

const NOT_READ = 'Not read yet';
const known = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

/** "1.2K", "3.4M", "950". */
const compact = (n) => fmt.num(n, true);

function Choice({ label, value, onChange, items, disabled, hint }) {
  return (
    <Field label={label} hint={hint}>
      <select className="input select" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {items.map((item) => (
          <option key={item.id} value={String(item.id)}>
            {item.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** The kind of article and the tone, side by side: both hold for this one article. */
function KindAndTone({ form, set, kinds, kindKey, tones, disabled }) {
  return (
    <div className="ok-form-row">
      <Choice label="Kind of article" value={form[kindKey]} onChange={(v) => set({ [kindKey]: v })} items={kinds} disabled={disabled} />
      <Choice label="Tone" value={form.tone} onChange={(v) => set({ tone: v })} items={tones} disabled={disabled} />
    </div>
  );
}

function Nothing({ icon, title, hint, action, onLeave }) {
  const { go } = useOrkosi();
  return (
    <Empty
      icon={icon}
      title={title}
      action={
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            onLeave?.();
            go('seo');
          }}
        >
          {action}
        </button>
      }
    >
      {hint}
    </Empty>
  );
}

function Row({ label, children }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What is known about the keyword or the question the article is about to be written from. */
export function ContentInfoBox({ keyword = null, prompt = null }) {
  if (!keyword && !prompt) return null;
  if (keyword) {
    const opportunity = opportunityOf(keyword.difficulty);
    return (
      <section className="bl-info-box" aria-label="About this keyword">
        <strong>{keyword.keyword}</strong>
        <dl className="bl-info">
          <Row label="Opportunity">{opportunity ? <Badge tone={opportunity.tone}>{opportunity.label}</Badge> : NOT_READ}</Row>
          <Row label="Searches">{known(keyword.search_volume) ? `${compact(keyword.search_volume)} a month` : NOT_READ}</Row>
          <Row label="Difficulty">{known(keyword.difficulty) ? `${keyword.difficulty} of 100` : NOT_READ}</Row>
          <Row label="Cost per click">{known(keyword.cpc_cents) ? fmt.money(keyword.cpc_cents) : NOT_READ}</Row>
          <Row label="Your position">{known(keyword.position) ? `Number ${keyword.position}` : 'Not ranking yet'}</Row>
        </dl>
      </section>
    );
  }
  const answers = Number(prompt.answers) || 0;
  const named = Number(prompt.named) || 0;
  return (
    <section className="bl-info-box" aria-label="About this question">
      <strong>{prompt.prompt}</strong>
      <dl className="bl-info">
        <Row label="Your brand">
          <Badge tone={!answers ? 'muted' : named ? 'ok' : 'warn'}>{answersSentence(prompt)}</Badge>
        </Row>
        {answers > 0 && (
          <Row label="Linked as a source">
            {Number(prompt.linked) || 0} of {answers}
          </Row>
        )}
        <Row label="Last asked">{prompt.last_run_at ? fmt.date(prompt.last_run_at) : 'Not asked yet'}</Row>
      </dl>
    </section>
  );
}

/** A counter under a field: "12 of 300". */
const countWords = (c) => (c.label ? `${c.label}.` : undefined);

export default function SourceFields({ form, set, options, tones, limits = {}, disabled = false, onLeave }) {
  const kinds = options.article_types || [];
  const row = chosenRow(form, options);
  const shared = { form, set, tones, disabled };

  if (form.source === 'keyword') {
    if (!options.keywords?.length)
      return (
        <Nothing
          icon="search"
          title="No keyword followed yet"
          hint="Follow the searches you want to be found for on the SEO page. Each one can then become an article."
          action="Add keywords"
          onLeave={onLeave}
        />
      );
    return (
      <>
        <KindAndTone {...shared} kinds={kinds} kindKey="articleType" />
        <Choice
          label="Keyword"
          value={form.keywordId}
          onChange={(v) => set({ keywordId: v })}
          items={options.keywords.map((k) => ({ id: k.id, label: keywordLabel(k) }))}
          disabled={disabled}
        />
        <ContentInfoBox keyword={row} />
      </>
    );
  }

  if (form.source === 'prompt') {
    if (!options.prompts?.length)
      return (
        <Nothing
          icon="message-square"
          title="No AI question yet"
          hint="Add the questions your buyers ask AI assistants on the SEO page, under AI visibility. An article that answers one is how you get named."
          action="Add questions"
          onLeave={onLeave}
        />
      );
    return (
      <>
        <KindAndTone {...shared} kinds={kinds} kindKey="articleType" />
        <Choice
          label="Question"
          value={form.promptId}
          onChange={(v) => set({ promptId: v })}
          items={options.prompts.map((p) => ({ id: p.id, label: promptLabel(p) }))}
          disabled={disabled}
        />
        <ContentInfoBox prompt={row} />
      </>
    );
  }

  if (form.source === 'competitor') {
    if (!options.competitors?.length)
      return (
        <Nothing
          icon="swords"
          title="No competitor saved yet"
          hint="Save the websites you compete with on the SEO page. You can then write a review, a comparison or an alternative to each."
          action="Add competitors"
          onLeave={onLeave}
        />
      );
    const info = counter(form.competitorInfo, { max: options.competitor_info_max });
    return (
      <>
        <Choice
          label="Competitor"
          value={form.competitorId}
          onChange={(v) => set({ competitorId: v })}
          items={options.competitors.map((c) => ({ id: c.id, label: competitorLabel(c) }))}
          hint="Their website is read and searched for now, so the article says what is true of them today."
          disabled={disabled}
        />
        <KindAndTone {...shared} kinds={options.competitor_article_types || []} kindKey="competitorType" />
        <Field label="What to cover" hint={countWords(info) || 'Optional.'} error={info.tone === 'bad' ? 'Too long.' : undefined}>
          <textarea
            className="input"
            rows={3}
            value={form.competitorInfo}
            onChange={(e) => set({ competitorInfo: e.target.value })}
            placeholder="Details, focus areas or the aspects of this competitor you want covered"
            disabled={disabled}
          />
        </Field>
      </>
    );
  }

  const topic = counter(form.topic, { max: limits.topic });
  const keyword = counter(form.keyword, { max: limits.primary_keyword });
  return (
    <>
      <KindAndTone {...shared} kinds={kinds} kindKey="articleType" />
      <Field
        label="What is the article about?"
        hint={`A sentence is enough. Add the points you want covered. ${countWords(topic) || ''}`.trim()}
      >
        <textarea
          className="input"
          rows={4}
          value={form.topic}
          onChange={(e) => set({ topic: e.target.value })}
          placeholder="How to care for linen sheets so they last for years"
          disabled={disabled}
          autoFocus
        />
      </Field>
      <Field label="Keyword to be found for" hint={countWords(keyword) || 'Optional.'}>
        <input
          className="input"
          value={form.keyword}
          onChange={(e) => set({ keyword: e.target.value })}
          placeholder="linen sheets care"
          disabled={disabled}
        />
      </Field>
    </>
  );
}
