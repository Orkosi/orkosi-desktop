'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Packaged by src/main/**. Keep the offline copy byte-identical to Orkosi infra/config/ui-defaults.md.
// A missing package resource must never stop unrelated work or silently drop UI guidance.
const digest = '021e936ef6419ce1b96618afd99848f44c6e1ec1bc3ae967625ddc25762a458d';
function verified(text) {
  return (
    createHash('sha256')
      .update(text + '\n')
      .digest('hex') === digest
  );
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
  'ui|ux|front[ -]?end|website|web site|web app|mobile app|landing|home ?page|page|screen|dashboard|portal|storefront|site|shop|catalog|catalogue|gallery',
  'navbar|sidebar|menu|navigation|hero|page header|header navigation|footer|section|banner|pricing|checkout|cart|onboarding|profile|account settings|settings panel|inbox|login|sign[ -]?in|sign[ -]?up|member directory|workspace overview|product detail|product listing|product grid|product list',
  'component|widget|modal|dialog|drawer|overlay|popover|alert|notification centre|breadcrumb|accordion|pagination|date picker|row action|table row|list item|filter chip|search result|avatar|status indicator|progress bar|wizard|tooltip|toast|dropdown|button|form|input field|field label|checkbox|radio group|slider|switch control|badge|tab|carousel|card|tile|toolbar',
  'chart|graph|calendar|kanban|data grid|data table|filter bar|search bar|empty state|error state|loading state|loading indicator|error message|confirmation message|skeleton|dark mode|theme',
  'artwork|illustration|touch target|mobile|filter panel|side panel|side bar|tab bar|cta|call to action|icon|logo|font|colour|color|sign-up flow',
  'spacing|headline|mobile navigation|layout|redesign|restyle|typography|responsive|css|jsx|tsx|tailwind|página|ecrã|painel|formulário|botão|loja|secção|componente',
].join('|');
const surface = new RegExp(`(?:^|[^\\p{L}\\d])(?:${surfaces})(?:s|es)?(?![\\p{L}\\d])`, 'iu');
const functional =
  /\b(?:show|display|add|build|create|update|change|edit|fix|include)\b.{0,55}\b(?:list of|an app|the app for|order history|booking flow|booking system|booking tool|booking calendar|reservation flow|filters?|search box|search results?|customer list|team overview|sales report|product photos?|photo grid|contact details|testimonials?|opening times|price list|address fields?|details panel|row actions?|invoice list|faqs?)\b/i;
const workflow =
  /\b(?:let|allow|enable|help|where|can)\b.{0,60}\b(?:browse|shop|book|reschedule|check out|reserve|order|filter|compare|choose|select|track|view|search|sign up|schedule|manage|review|upload|edit|see|buy|pay)\b/i;
const edit =
  /\b(?:move|resize|align|reorder|stack|hide|show|remove|replace|shrink|enlarge|make|change) (?:it|that|this|them|those|the (?:first|last|second))\b/i;
function visible(text, previous = false) {
  if (!text || /^\s*\/[^/\s]+(?:\s|$)/.test(text)) return false;
  const words = text.replace(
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
  return surface.test(words) || functional.test(words) || workflow.test(words) || (previous && edit.test(words));
}

// Server sections have already passed brief.js's type, size and id checks. Only the reserved
// section is consumed. Never rewrite a person's description, a skill or a project rule.
function taskGuidance(task, sections) {
  const given = sections.find((s) => s.id === 'ui-defaults');
  if (!given && !sections.some((s) => s.id === 'design-procedure') && !visible([task.title, task.description].join('\n'))) return '';
  return given && verified(given.body) ? given.body : defaults();
}

function providerMessage(agent, text, session = {}) {
  if (!['codex', 'claude'].includes(agent) || !visible(text, session.uiWork)) return text;
  session.uiWork = true;
  const guidance = defaults();
  return text.includes(guidance) ? text : text + '\n\n' + guidance;
}

module.exports = { providerMessage, taskGuidance, defaults };
