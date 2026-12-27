'use strict';
// Hand-authored recommendations only. These describe what to draw, never
// an observed interaction or a claim about a particular implementation.
// Each rule requires BOTH the wire scope and an explicit surface in the ask.
// The older vocabulary puts product views under landing and forms under
// component. The broad wire value on its own never qualifies.
const views = {
  dashboard: ['dashboard', /\bdashboards?\b/],
  component: ['component', /\bcomponent\b/],
  form: ['component', /\bforms?\b/],
  catalog: ['landing', /\bcatalog(?:ue)?\b/],
  editor: ['landing', /\beditor\b/],
  landing: ['landing', /\b(?:landing page|home ?page|front page)\b/],
  product: ['landing', /\bproduct (?:detail )?page\b/],
  forecast: ['landing', /\bforecast\b/],
  status: ['landing', /\bstatus page\b/],
  demo: ['landing', /\bdemo\b/],
  issue: ['landing', /\bissue (?:viewer|reader)\b/],
  guide: ['landing', /\bguide\b/],
};
const rules = {
  // Published screens with direct role and exact task only.
  auctions: [
    'buyer',
    'dashboard',
    /\b(?:closing bids?|bid deadlines?|bid status|bids? (?:ending|closing))\b/,
    'Align bid deadlines with the lead indicator. Distinguish leading from won.',
  ],
  'online-course': [
    'student',
    'dashboard',
    /\b(?:module order|lesson sequence|ordered modules)\b/,
    'Keep the numbered outline beside playback. Show quiz results separately from completion.',
  ],
  'citizen-science': [
    'member',
    'editor',
    /\b(?:submit|upload|publish)(?:ting|ing)? (?:an |my |new )?observations?\b/,
    'Label fields that affect all selected observations. Keep location visibility beside the map.',
  ],
  restaurant: [
    'guest',
    'form',
    /\b(?:party size|number of guests)\b/,
    'Compare table capacity with the party count before asking for contact details.',
  ],
  hotel: [
    'guest',
    'catalog',
    /\b(?:compare|comparing) room (?:types|classes|categories)\b/,
    'Align the nightly price, bed configuration and guest limit across room choices.',
  ],
  documentation: [
    'reader',
    'component',
    /\b(?:version|release) (?:picker|selector|switcher|menu)\b/,
    'Identify the stable release in words and keep other versions near search.',
  ],
  // Public views with directly visible task information.
  newspaper: [
    'reader',
    'landing',
    /\b(?:lead stor(?:y|ies)|top headlines|front page priorities)\b/,
    'Pair the lead headline with its photograph. Give opinion pieces a labeled column.',
  ],
  spices: [
    'shopper',
    'product',
    /\b(?:heat level|heat scale|spiciness)\b/,
    'Label heat intensity in words alongside a stepped scale near the spice image.',
  ],
  perfume: [
    'shopper',
    'product',
    /\b(?:scent|fragrance) notes\b/,
    'Align the three stages of the fragrance below its image. Label ingredients separately.',
  ],
  weather: [
    'reader',
    'forecast',
    /\bhourly (?:conditions|forecast|weather)\b/,
    'Line up readings for each hour. Emphasize the date boundary when the forecast crosses midnight.',
  ],
  'uptime-monitoring': [
    'user',
    'status',
    /\b(?:outage|incident) history\b/,
    'Use a common time axis across service rows. Include the time zone with incident dates.',
  ],
  'web-traffic': [
    'user',
    'demo',
    /\breferrers?\b/,
    'Place ranked traffic sources directly below the trend on phones. Label the shared reporting period.',
  ],
  'news-portal': [
    'reader',
    'landing',
    /\blive (?:coverage|updates)\b/,
    'Keep update times beside the main story on phones and make live coverage easy to find.',
  ],
  clothing: [
    'shopper',
    'product',
    /\b(?:size measurements|fit chart|size chart)\b/,
    'On phones, stack sizes vertically and label measurement columns with units.',
  ],
  magazine: [
    'reader',
    'issue',
    /\bspreads?\b/,
    'Show facing pages as one spread. Separate page position from zoom controls.',
  ],
  'audit-logs': [
    'user',
    'landing',
    /\b(?:who changed what|event authors|user activity history)\b/,
    'Group each event with the person responsible. Wrap its time below the action on narrow screens.',
  ],
  'form-builder': [
    'user',
    'guide',
    /\bconditional (?:branching|fields|logic)\b/,
    'Write each rule as a question, a condition and the resulting destination.',
  ],
  soap: [
    'shopper',
    'product',
    /\b(?:fragrance options|unscented|fragrance free)\b/,
    'Label the unscented choice explicitly and mark the selection with a border.',
  ],
  kitchenware: [
    'shopper',
    'product',
    /\b(?:hob|cooktop|induction) compatibility\b/,
    'Give each heat source a named row with a plain compatibility answer.',
  ],
  mattresses: [
    'shopper',
    'product',
    /\bfirmness\b/,
    'Keep firmness separate from dimensions. Place optional accessories after both choices.',
  ],
  lingerie: [
    'shopper',
    'guide',
    /\b(?:underbust|band) and cup\b/,
    'On desktop, align the cup readings with the selected band and put units above the grid.',
  ],
};
// Static task observations. The selector collapses several distinct views
// into "landing" or "component", so also require the specific view in text.
// [audience, wire scope, requested view, task, original drawing instruction]
const roleViews = {
  'trail-guide': [
    'reader',
    'dashboard',
    'dashboard',
    '(?:inspect|show) elevation',
    'Plot elevation below the route map. Label the high point and total climb independently.',
  ],
  directory: [
    'reader',
    'landing',
    'search',
    'filter nearby entries',
    'Show the radius above the map and list. Pair each distance with a directions link.',
  ],
  theater: [
    'guest',
    'landing',
    'listing',
    'select a performance',
    'Group the date, curtain time and venue with the ticket link for each performance.',
  ],
  fundraising: [
    'volunteer',
    'component',
    'form',
    'create a team',
    'Label individual targets as optional and display the team URL next to Create.',
  ],
  'charging-stations': [
    'reader',
    'dashboard',
    'dashboard',
    'check plug availability',
    'List availability and price by connector ID. Place the scanner above the connector list.',
  ],
  forum: [
    'member',
    'landing',
    '(?:discussion|screen)',
    'follow a thread',
    'Show a checked control for a followed thread and group broader notification preferences elsewhere.',
  ],
  photographer: [
    'creator',
    'landing',
    'editor',
    'inspect contact sheets',
    'Number frames in the print grid and show the source sequence in a strip below it.',
  ],
  campsite: [
    'guest',
    'landing',
    'search',
    'select pitch facilities',
    'Group required hookups with equipment length. Label each result with its service level.',
  ],
  college: [
    'student',
    'dashboard',
    'dashboard',
    '(?:check|review) transfer credits',
    'Give posted credits a report of their own. Mark estimates as unofficial at the entry point.',
  ],
  'sports-club': [
    'member',
    'dashboard',
    'dashboard',
    'join a roster',
    'Keep the chosen team visible and label the roster action as a request to join.',
  ],
  'ride-sharing': [
    'buyer',
    'landing',
    'map',
    'confirm (?:the )?pickup pin',
    'Under the pin, show an editable pickup address and a separate field for entrance details.',
  ],
  clinic: [
    'guest',
    'dashboard',
    'dashboard',
    '(?:choose|select|route by) (?:a )?specialty',
    'Pair specialty with visit reason. Put help at the reason field and label pending provider choices.',
  ],
  construction: [
    'provider',
    'dashboard',
    'dashboard',
    'review build phases',
    'Align phase progress with schedule bars. Mark inspection dates with diamonds.',
  ],
  'marketing-agency': [
    'provider',
    'dashboard',
    'dashboard',
    'review campaign goals',
    'Show achieved and planned counts next to each percentage. Flag inconsistent goal labels.',
  ],
  author: [
    'creator',
    'component',
    'title component',
    'browse published titles',
    'Pair each title with a publication badge and a separate store lookup action.',
  ],
  'vacation-rentals': [
    'buyer',
    'component',
    'form',
    'check stay totals',
    'Show nights and lodging cost together. Itemize fees above the amount due.',
  ],
  'food-bank': [
    'donor',
    'landing',
    'search',
    'find drop off points',
    'Lead with a postcode field for nearby donation sites. Link warehouse hours separately.',
  ],
  dentist: [
    'guest',
    'component',
    'form',
    'select (?:a )?treatment category',
    'Use a dedicated treatment selector above optional notes. Repeat the choice alongside the visit time.',
  ],
  'computer-repair': [
    'client',
    'component',
    'form',
    'describe hardware faults',
    'Show the chosen device above fault options. Include a free text field for unlisted damage.',
  ],
};

// Fail closed on extra requests, competing audiences, quotations or
// negation. Neither a role default nor inherited context proves this task.
function roleGuidance(typeId, role, surface, words) {
  const [audience, wire, view, intent, lesson] = roleViews[typeId];
  if (audience !== role || surface !== wire) return '';
  const type = typeId.replaceAll('-', ' ');
  const named = view + '(?: screen)?';
  const target = `(?:${type} ${role} ${named}|${role} ${type} ${named}|${type} ${named} for ${role}s?)`;
  const ask = new RegExp(
    '^(?:build|create|make|add|edit|update|redesign) (?:an? |the |our |my )?' + target + ' to ' + intent + '[.!]?$',
  );
  return ask.test(words.trim()) ? lesson : '';
}

function guidance({ typeId, role, surface }, query) {
  const rule = Object.hasOwn(rules, typeId) && rules[typeId];
  if (query.length > 4096) return '';
  const words = query.toLowerCase().replace(/[-_]/g, ' ');
  if (Object.hasOwn(roleViews, typeId)) return roleGuidance(typeId, role, surface, words);
  if (!rule || role !== rule[0]) return '';
  const audiences =
    words.match(
      /\b(?:buyers?|sellers?|operators?|students?|instructors?|members?|moderators?|guests?|hosts?|readers?|editors?|merchants?|shoppers?|admins?|users?)\b/g,
    ) || [];
  // An observation editor is a surface, not a second role.
  if (audiences.some((a) => a !== role && a !== role + 's' && !(typeId === 'citizen-science' && a === 'editor')))
    return '';
  // The selector supplies defaults on public pages. For role-specific
  // screens require independent audience evidence in this turn.
  if (
    ['auctions', 'online-course', 'citizen-science', 'restaurant', 'hotel', 'documentation'].includes(typeId) &&
    !new RegExp('\\b' + role + 's?\\b').test(words)
  )
    return '';
  // A stale parent, quotation, negative instruction or competing scope must
  // never authorize a specialist recommendation.
  if (
    /["“”‘’'`>]|~~~|\b(?:not|no|never|without|instead|remove|exclude|avoid|except|only|ignore|rather|or|section|header|footer|button|modal|widget|onboarding)\b/.test(
      words,
    )
  )
    return '';
  const [, view, intent, lesson] = rule;
  const scope = words.replace(/\bform builder\b/g, ' ');
  const matches = Object.keys(views).filter((k) => views[k][1].test(scope));
  if (matches.length !== 1 || matches[0] !== view || views[view][0] !== surface || !intent.test(words)) return '';
  return lesson;
}
module.exports = { guidance };
