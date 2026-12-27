'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Packaged by src/main/**. Keep the offline copy byte-identical to Orkosi infra/config/ui-defaults.md.
// A missing package resource must never stop unrelated work or silently drop UI guidance.
const digest = 'f87bf9df97553a0b2b57135eb22b0f7a3d5155818c122cc6b58e1f4c0b67022f';
const replayDigests = new Set([
  digest,
  '24276f6e71eb4709bb2f3f793402af7919aebcd495ff9e1db646f73b30a4d8d7',
  'ecdd5ab9f5c94e03207d971c263c2cda364f3bfe09cb4c703033b4c3c4cb3ad5',
  'bca28cf7e7cd8c2a717ac90f958a2490851ede0409f80b0f7bb11ab05aad65a5',
  '021e936ef6419ce1b96618afd99848f44c6e1ec1bc3ae967625ddc25762a458d',
]);
const checksum = (text) =>
  createHash('sha256')
    .update(text + '\n')
    .digest('hex');
const verified = (text) => checksum(text) === digest;

// Promote complete, pinned twelve-line blocks to the current guidance slot. Never
// consume a heading, edited line or prefix alone. Preserve surrounding owner bytes.
function replaceDefaults(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/^## UI defaults v1(?:\r?\n(?!## UI defaults v1)[^\r\n]*){11}$/gm, (block) => {
    if (!replayDigests.has(checksum(block.replace(/\r\n/g, '\n')))) return block;
    return '';
  });
}
// Release choice only. Offline tests enable a disposable copy of this module.
const reviewedDelivery = false;
const stepsPin = 'ec3f815640d80502308eceb3b29a899dae5c22ecadfc84035aa79f810f4a0b10';
const visitorPin = '8e7b03429a603c97892c97426c76f37e669cfaac301a4e663bd52e376266ef71';
const automaticPin = 'eb89ea477ea2e661e4fed03fa9ee80a01615dce23313d1015cffcf8c114fd7a3';
const selectorPin = 'c96486ca24070ceac471498a2af045a6348f3a9030ca6ac938024176cdc356bc';
const guidancePin = '5deb20eacb808a0533307d86c9cbe970a69853073e15e8ec62d7f99e6a19c4a9';
function pinned(file, pin) {
  return (
    createHash('sha256')
      .update(fs.readFileSync(require.resolve(file)))
      .digest('hex') === pin
  );
}

// Inherited labels and repaired sections cannot authorize a recommendation.
// Validate the original request independently of the ordinary lesson selection.
function reviewedBrief(brief, query) {
  if (reviewedDelivery !== 'visible-v1' || !query || /Design lessons \(v1\)|## UI defaults v1/.test(query)) return brief;
  try {
    if (!pinned('./design-lessons.cjs', selectorPin) || !pinned('./visible-guidance.cjs', guidancePin)) return brief;
    const fresh = require('./design-lessons.cjs').selectLessons({ query });
    if (fresh.brief !== brief) return brief;
    const line = require('./visible-guidance.cjs').guidance(fresh, query);
    const next = brief + '\n' + line;
    return line && Buffer.byteLength(next) <= 512 ? next : brief;
  } catch {
    return brief;
  }
}

// Local final assembly only. Keep the shared lesson and stored context unchanged.
// A linked edit may use the selected role. New pages must match the request independently.
function projectBrief(brief, query, context) {
  if (!query || query.length > 4000 || intent(query) !== query || /Design lessons \(v1\)|## UI defaults v1/.test(query)) return brief;
  if (reviewedDelivery === 'visible-v1') return reviewedBrief(brief, query);
  try {
    if (
      !pinned('./automatic-guidance.cjs', automaticPin) ||
      !pinned('./design-lessons.cjs', selectorPin) ||
      !pinned('./visible-guidance.cjs', guidancePin)
    )
      return brief;
    const linked = context.surface === 'landing' ? {} : context;
    const fresh = require('./design-lessons.cjs').selectLessons({ ...linked, query });
    if (fresh.brief !== brief) return brief;
    const line = require('./automatic-guidance.cjs').automaticGuidance(query.trim(), fresh);
    const next = brief + '\n\n' + line;
    return line && !query.includes(line) && Buffer.byteLength(next) <= 512 ? next : brief;
  } catch {
    return brief;
  }
}

let bundled;
function defaults() {
  if (!bundled) {
    let text;
    try {
      text = fs.readFileSync(path.join(__dirname, 'ui-defaults.md'), 'utf8').replace(/\r\n/g, '\n').trim();
    } catch {
      throw new Error('The UI guidance is missing. Update Orkosi Desktop.');
    }
    if (!verified(text)) throw new Error('The UI guidance is out of date. Update Orkosi Desktop.');
    bundled = text;
  }
  return bundled;
}

// Folder chats and older take answers have no server classification. Look for the visible
// deliverable, including requests that describe a workflow without naming its design.
const surfaces = [
  'e-?commerce|online store|admin panel|control panel|back office|signup|getting started|datepicker|toggle|input|side navigation|page title|marketplace|saas|informational site|booking site|shopfront|web application|onboarding flow',
  'ui|ux|front[ -]?end|website|web site|web app|mobile app|landing|home ?page|page|screen|dashboard|portal|storefront|site|shop|catalog|catalogue|gallery',
  'navbar|sidebar|menu|navigation|hero|page header|header navigation|footer|section|banner|pricing|checkout|cart|onboarding|profile|account settings|settings panel|inbox|login|sign[ -]?in|sign[ -]?up|member directory|workspace overview|product detail|product listing|product grid|product list',
  'component|widget|modal|dialog|drawer|overlay|popover|alert|notification centre|breadcrumb|accordion|pagination|date picker|row action|table row|list item|filter chip|search result|avatar|status indicator|progress bar|wizard|tooltip|toast|dropdown|button|form|input field|field label|checkbox|radio group|slider|switch control|badge|tab|carousel|card|tile|toolbar',
  'chart|graph|calendar|kanban|data grid|data table|filter bar|search bar|empty state|error state|loading state|loading indicator|error message|confirmation message|skeleton|dark mode|theme',
  'artwork|illustration|touch target|mobile|filter panel|side panel|side bar|tab bar|cta|call to action|icon|logo|font|colour|color|sign-up flow',
  'spacing|headline|mobile navigation|layout|redesign|restyle|typography|responsive|css|jsx|tsx|tailwind|página|ecrã|painel|formulário|botão|loja|secção|componente',
].join('|');
const surface = new RegExp(`(?:^|[^\\p{L}\\d])(?:${surfaces})(?:s|es)?(?![\\p{L}\\d])`, 'iu');
const functional =
  /\b(?:show|display|add|build|create|make|update|change|edit|fix|include)\b.{0,55}\b(?:list of|an app|a store|a home for|a landing for|a tool for|software for|crm|city guide|accounting software|news portal|job board|help center|knowledge base|the app for|order history|booking flow|booking system|booking tool|booking calendar|reservation flow|filters?|search box|search results?|customer list|team overview|sales report|product photos?|photo grid|contact details|testimonials?|opening times|price list|address fields?|details panel|row actions?|invoice list|faqs?)\b/i;
const workflow =
  /\b(?:let|allow|enable|help|where|can)\b.{0,60}\b(?:browse|shop|book|buy|reschedule|check out|reserve|order|filter|compare|choose|select|track|view|search|sign up|schedule|manage|review|upload|edit|see|pay)\b/i;
const roleEdit = /^(?:for |switch to |now for |make (?:it|this) for )\w+(?: instead)?[.!]?$/i;
const edit =
  /\b(?:move|resize|align|reorder|stack|hide|show|remove|replace|shrink|enlarge|make|change) (?:it|that|this|them|those|the (?:first|last|second))\b/i;
// An editor or viewer can refer to a person or a process. Require a direct
// request for the tool and a concrete interaction with its content.
const hotelCatalog = /\bhotel[ \t-]+catalog(?:ue)?s?\b/gi;
function interactiveTool(words) {
  const request = words.trim().replace(/[ \t-]+/g, ' ');
  const tool = /^(?:please )?(?:build|create|make|add|edit|update) (?:[a-z]+ ){0,7}?(editor|viewer|hotel catalog(?:ue)?)\b/i.exec(request);
  if (!tool) return false;
  if (
    /\b(?:scripts?|tests?|pipeline|config|version|pdf|print(?:ed|able)?|csv|json|export|feed|text|report|email|terminal|storage|parser|service|fixtures?|mock|only)\b/i.test(
      request,
    )
  )
    return false;
  const purpose = request.slice(tool[0].length).trimStart();
  if (/^editor$/i.test(tool[1]))
    return /^(?:to (?:submit|record|enter|upload)|for (?:submitting|recording|entering|uploading)) \w+/i.test(purpose);
  if (/^viewer$/i.test(tool[1]))
    return /^(?:for|to (?:browse|view|read)) (?:[a-z]+ ){0,3}(?:spreads?|pages?|images?|photos?)\b/i.test(purpose);
  return /^(?:to compare|for comparing) (?:[a-z]+ ){0,2}rooms?\b/i.test(purpose);
}

function visible(text, previous = false) {
  if (!text || /^\s*\/[^/\s]+(?:\s|$)/.test(text)) return false;
  const words = text
    .replace(/\bgit[ \t]+checkout\b/gi, 'git')
    .replace(
      /\b(?:app config|app settings|app version|app store|app build|api design|schema design|system design|page size|page token|page cache|page fault|credit card|payment card|site reliability|component test|graph database|form data|profile cpu|user profile api)\b/gi,
      '',
    );
  if (/\b(?:backend[- ]only|api[- ]only|no (?:ui|frontend) changes?|without (?:changing|touching) (?:the )?ui)\b/i.test(words))
    return false;
  if (
    /\b(?:sql|api|endpoint|migration|database|backend|server|cli|cache|webhook|cron|schema|unit test|readme|documentation)\b/i.test(
      words,
    ) &&
    !/\b(?:ui|frontend|page|screen|dashboard|button|form|modal|display|render|show)\b/i.test(words)
  )
    return false;
  if (
    /\b(?:make (?:it|them|this|that) (?:wider|narrower|taller|larger|smaller|bigger|more compact)|more breathing room|browse and filter)\b/i.test(
      words,
    )
  )
    return true;
  // Generating identifiers for an existing product does not create its interface.
  if (
    /\b(?:build|create|make|generate|add) (?:a |an |the )?(?:guid|uuid)s?\b/i.test(words) &&
    !/\b(?:ui|frontend|page|screen|dashboard|button|form|modal|display|render|show)\b/i.test(words)
  )
    return false;
  // A new product can be the whole request. Require creation intent and a concrete
  // product, so references to an existing app in technical maintenance stay out.
  if (
    /\b(?:build|create|make) (?:me |us )?(?:a |an |the |our |my )?(?:[a-z-]+ ){0,3}(?:app for|project management app|pattern design tool|interactive trail map|online shop|online store|city[ -]guides?|marketplace)\b/i.test(
      words,
    ) &&
    !/\b(?:cli|script|tests?|documentation|readme|cache|pipeline|config|version)\b/i.test(words)
  )
    return true;
  return (
    interactiveTool(words) ||
    // A hotel catalog alone can be a document. Keep independent UI signals.
    surface.test(words.replace(hotelCatalog, 'hotel')) ||
    functional.test(words) ||
    workflow.test(words) ||
    (previous &&
      (roleEdit.test(words.trim()) ||
        edit.test(words) ||
        (/^(?:please )?(?:add|edit|change|update|move|hide|show|remove|replace|include|put|keep|fix)\b/i.test(words.trim()) &&
          !/\b(?:tests?|build script|dependenc(?:ies|y)|logs?|config|git|package|version|pipeline|linter)\b/i.test(words))))
  );
}

// Server sections have already passed brief.js's type, size and id checks. Only the reserved
// section is consumed. Never rewrite a person's description, a skill or a project rule.
function taskGuidance(task, sections) {
  const given = sections.find((s) => s.id === 'ui-defaults');
  if (
    !given &&
    !sections.some((s) => s.id === 'design-procedure' || s.id === 'design-lessons') &&
    !visible([intent(task.title), intent(task.description)].join('\n'))
  )
    return '';
  return given && verified(given.body) ? given.body : defaults();
}

// Project for inference only. Never let a quotation, including an unclosed
// fence, select a role or swallow the active instructions that follow it.
function intent(text) {
  if (!text || !/[`~>“‘]|## UI defaults v1|Design lessons \(v1\)/.test(text)) return text || '';
  const { outsideLiterals } = require('./design-lessons.cjs');
  const parts = [];
  outsideLiterals(text, (part) => {
    if (part.includes('## UI defaults v1')) {
      const known = [defaults(), fs.readFileSync(path.join(__dirname, 'ui-defaults-previous.md'), 'utf8').trim()].flatMap((body) =>
        body.split(/\r?\n/),
      );
      part = part
        .split(/\r?\n/)
        .filter((line) => !known.some((rule) => rule === line || (line.length >= 12 && rule.startsWith(line))))
        .join('\n');
    }
    parts.push(part);
    return part;
  });
  return parts.join('\n');
}

function ownerWords(text, embedded) {
  if (typeof text !== 'string') return text;
  const { outsideLiterals, splitLessons } = require('./design-lessons.cjs');
  const { words, blocks } = splitLessons(outsideLiterals(text, replaceDefaults));
  embedded.brief ||= blocks[0];
  return words;
}

// Carry only labels between turns. Preserve the supplied wording when it still
// fits. Only the default writer may produce new lessons during the rollout.
function lessons(query, previous, supplied) {
  const { selectLessons, parseContext, matchedBrief } = require('./design-lessons.cjs');
  const match = matchedBrief(supplied);
  const known = match && match === supplied?.replace(/\r\n/g, '\n') ? parseContext(match) : null;
  // A new build can match an authored example without a dedicated subtype.
  // Don't let the previous project supply its business or audience in that case.
  let selection = selectLessons({ ...(known || previous || {}), query });
  if (!supplied && previous && /^(?:please )?(?:build|make|create)\b/i.test(query)) {
    const fresh = selectLessons({ query });
    if (fresh.surface === 'landing' && fresh.brief !== selection.brief && projectBrief(fresh.brief, query, fresh) !== fresh.brief)
      selection = fresh;
  }
  const { typeId, role, surface, brief } = selection;
  const same = known && known.typeId === typeId && known.role === role && known.surface === surface;
  return { context: { typeId, role, surface }, brief: same ? match : brief };
}

function visitorSelector() {
  try {
    if (
      pinned('./visitor-intent.cjs', visitorPin) &&
      pinned('./visitor-steps.cjs', stepsPin) &&
      pinned('./design-lessons.cjs', selectorPin)
    )
      return require('./visitor-intent.cjs');
  } catch {
    // A missing optional resource must leave ordinary guidance available.
  }
  return null;
}

// Mirror the platform's firstPageQuery and selectFor. The wizard describes
// controls and example industries before the owner's business fields.
function wizardLesson({ title, description }, supplied) {
  if (
    title !== 'Build the landing page for this business' ||
    typeof description !== 'string' ||
    !/^Business type: [a-z_]+/m.test(description)
  )
    return null;
  const start = description.lastIndexOf('\nBrand: ');
  const fields = start < 0 ? [] : description.slice(start).split(/\r?\n(?=[A-Z][^:\r\n]{0,40}: )/);
  const field = (name) => fields.find((part) => part.startsWith(name + ': '))?.slice(name.length + 2) || '';
  const catalogue = require('./design-lessons.cjs');
  const { selectLessons, parseContext, matchedBrief } = catalogue;
  const identity = { desc: field('Description'), audience: field('Audience'), category: field('Category') };
  const hint = visitorSelector()?.identityLesson(identity, 'landing', catalogue);
  const { typeId, role } = selectLessons({ query: '', typeId: hint?.typeId, role: hint?.role, surface: 'landing' });
  const context = { typeId, role, surface: 'landing' };
  const known = parseContext(supplied);
  const same = known.typeId === typeId && known.role === role && known.surface === 'landing';
  return {
    context,
    brief: same && matchedBrief(supplied) === supplied ? supplied : selectLessons(context).brief,
  };
}

// Keep the catalogue block replayable. Short creation requests carry no
// design hints, and only the active folder or take may supply product facts.
function scopeNote(query) {
  const match =
    /^(?:please\s+)?(?:build|make|create|add|design)\s+(?:(?:a|the|our)\s+)?(?:new\s+)?(landing(?: page)?|home ?page|section)[.!]?$/i.exec(
      query.trim(),
    );
  if (!match) return '';
  const focus = /^section$/i.test(match[1])
    ? 'Add one missing piece of evidence or useful next step in the existing page rhythm. Preserve the hero, navigation, routes and surrounding sections.'
    : 'Compose the first view around one visitor decision. Show the real offer, a focal subject with a deliberate mobile crop and a working action only when permitted. Verify the destination and access requirements.';
  return (
    'Before choosing an action, check the current product facts, permitted page content, approved assets and working routes in this workspace. Follow explicit scope, locale and brand type. ' +
    focus +
    ' Do not assume a transaction or default to contact when facts are missing.'
  );
}

// Only the server's scoped identity may supply the fallback. Ignore names,
// uploads, examples and the backlog, even when they mention other businesses.
function visitorLesson(facts, query, given, sections) {
  try {
    const catalogue = require('./design-lessons.cjs');
    const base = catalogue.selectLessons({ query });
    const { surface } = base;
    const match = visitorSelector()?.productLesson(facts, surface, catalogue);
    if (!match) return null;
    const { typeId, role, direction } = match;
    const { brief } = catalogue.selectLessons({ query, typeId, role, surface });
    // Older servers send the generic lesson. Current ones also include
    // the direction in the design procedure, which can be a separate file.
    if (given !== base.brief && given !== brief) return null;
    const present = sections.some((s) => s.id === 'design-procedure' && s.body.includes(direction));
    return { context: { typeId, role, surface }, brief: !direction || present ? brief : brief + '\n\n' + direction };
  } catch {
    return null;
  }
}

function taskLessons(task, sections, wire, slug) {
  const embedded = {};
  const request = { ...task, title: ownerWords(task.title, embedded), description: ownerWords(task.description, embedded) };
  // Some takes repeat the same literal request in both fields. Keep both in the output.
  const query =
    request.title && request.title === request.description
      ? intent(request.title)
      : [intent(request.title), intent(request.description)].filter(Boolean).join('\n');
  const given = sections.find((s) => s.id === 'design-lessons')?.body;
  const facts = sections.find((s) => s.id === 'product-facts')?.body;
  const supplied = embedded.brief || given;
  const wizard = wizardLesson(request, supplied);
  if (wizard) return { request, lessons: wizard };
  const note = scopeNote(query);
  const identity =
    note &&
    facts?.startsWith('Product: ') &&
    facts
      .split('\n')
      .filter((line) => /^(?:What it is|Category|Who it is for): /.test(line))
      .join(' ');
  // Current server blocks are resolved only by the pinned shared reader below.
  const legacyFacts = note ? identity : facts;
  const previous = legacyFacts ? lessons(legacyFacts).context : undefined;
  let selected = lessons(query, previous, supplied);
  if (note && previous && selected.context.typeId === 'general') selected = lessons(query, previous);
  if (
    task.title &&
    typeof task.title === 'string' &&
    !embedded.brief &&
    request.title === task.title &&
    request.description === task.description
  ) {
    const description = task.description ?? '';
    const exact = (id, value) => {
      const blocks = (Array.isArray(wire) ? wire : []).filter((s) => slug(s?.id) === slug(id));
      return blocks.length === 1 && blocks[0].id === id && blocks[0].body === value;
    };
    const verifiedPair =
      given === selected.brief &&
      exact('design_lessons', given) &&
      exact('ui_defaults', defaults()) &&
      sections.find((s) => s.id === 'ui-defaults')?.body === defaults();
    if (
      note &&
      reviewedDelivery === false &&
      facts &&
      verifiedPair &&
      exact('product_facts', facts) &&
      query === task.title &&
      (!description || description === task.title)
    ) {
      selected = visitorLesson(facts, query, given, sections) || selected;
    }
    // Older servers omit both guidance sections. Never repair a stale pair into
    // permission for a supplemental recommendation.
    const offline =
      reviewedDelivery === false &&
      (!wire || (Array.isArray(wire) && !wire.some((s) => /^(ui[-_]defaults|design[-_]lessons)$/i.test(s?.id))));
    if (typeof description === 'string' && (verifiedPair || offline))
      selected.brief = projectBrief(selected.brief, (task.title + ' ' + description).trim(), selected.context);
  }
  if (note) selected.brief += '\n\n' + note;
  return { request, lessons: selected };
}

function providerMessage(agent, text, session = {}) {
  if (!['codex', 'claude'].includes(agent)) return text;
  const ui = visible(intent(text), session.uiWork);
  // The legacy technical-work filter excludes documentation components.
  // Allow only a qualified picker in the reviewed build.
  if (
    !ui &&
    !(
      reviewedDelivery === 'visible-v1' &&
      /^(?:build|edit|create|add|update) (?:a |the )?documentation (?:version|release) (?:picker|selector|switcher|menu) component for readers?[.!]?$/i.test(
        text,
      )
    )
  )
    return text;
  const guidance = defaults();
  const embedded = {};
  const words = ownerWords(text, embedded);
  const { context, brief: original } = lessons(intent(words), session.uiWork, embedded.brief);
  const note = words === text && scopeNote(text);
  const brief = note ? original + '\n\n' + note : words === text && text.length < 4000 ? projectBrief(original, text, context) : original;
  if (!ui && brief === original) return text;
  session.uiWork = context;
  if (intent(words) !== words) return [guidance, brief, words].join('\n\n');
  return [words === text ? words : words.trimEnd(), guidance, brief].filter(Boolean).join('\n\n');
}

module.exports = { providerMessage, taskGuidance, taskLessons, defaults };
