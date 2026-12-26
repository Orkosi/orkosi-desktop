'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Packaged by src/main/**. Keep the offline copy byte-identical to Orkosi infra/config/ui-defaults.md.
// A missing package resource must never stop unrelated work or silently drop UI guidance.
const digest = 'ecdd5ab9f5c94e03207d971c263c2cda364f3bfe09cb4c703033b4c3c4cb3ad5';
const replayDigests = new Set([
  digest,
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
function replaceDefaults(text, replacement = '') {
  if (typeof text !== 'string') return text;
  return text.replace(/^## UI defaults v1(?:\r?\n(?!## UI defaults v1)[^\r\n]*){11}$/gm, (block) => {
    if (!replayDigests.has(checksum(block.replace(/\r\n/g, '\n')))) return block;
    const value = replacement;
    replacement = '';
    return value;
  });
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
  return (
    surface.test(words) ||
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
    !visible([task.title, task.description].join('\n'))
  )
    return '';
  return given && verified(given.body) ? given.body : defaults();
}

// The shared offline selector returns only public lesson text. Carry its three labels
// between turns, never the owner's query or a previous generated prompt.
function lessons(query, previous, supplied) {
  const { selectLessons, parseContext } = require('./design-lessons.cjs');
  // Some connected tasks already carry a complete lesson inside the description.
  // Never infer the next role or surface from instructional text.
  query = query.replace(/\r\n/g, '\n');
  if (query.includes('Design lessons (v1)')) {
    const context = parseContext(query);
    const embedded = context?.typeId && selectLessons(context).brief;
    if (embedded && query.includes(embedded)) return { context, brief: '' };
  }
  if (supplied) {
    const context = parseContext(supplied);
    // A heading alone cannot prove the section is complete.
    if (context?.typeId && selectLessons(context).brief === supplied) previous = context;
  }
  const picked = selectLessons({ typeId: previous?.typeId, role: previous?.role, surface: previous?.surface, query });
  const { typeId, role, surface, brief } = picked;
  return { context: { typeId, role, surface }, brief };
}

function taskLessons(task, sections) {
  const query = [task.title, task.description].filter(Boolean).join('\n');
  const given = sections.find((s) => s.id === 'design-lessons')?.body;
  const facts = sections.find((s) => s.id === 'product-facts')?.body;
  const previous = facts ? lessons(facts).context : undefined;
  return lessons(query, previous, given);
}

function providerMessage(agent, text, session = {}) {
  if (!['codex', 'claude'].includes(agent) || !visible(text, session.uiWork)) return text;
  const guidance = defaults();
  const words = replaceDefaults(text);
  const { context, brief } = lessons(words, session.uiWork);
  session.uiWork = context;
  if (words !== text) return [replaceDefaults(text, guidance), brief].filter(Boolean).join('\n\n');
  if (!brief) return guidance + '\n\n' + words;
  return [words, guidance, brief].join('\n\n');
}

module.exports = { providerMessage, taskGuidance, taskLessons, defaults, replaceDefaults };
