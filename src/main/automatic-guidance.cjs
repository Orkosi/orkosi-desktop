'use strict';

// Portable to Desktop. Write only original design decisions from the catalogue's
// comparison, preview, discovery and reservation patterns. Never interpolate a
// request, product fact or example. A layout observation grants no permissions.
const publicViews = [
  [
    'shopper',
    /\b(?:ceramics?|pottery|stoneware)\b/,
    /\b(?:shop|store|buy|sell|sells|collection|ecommerce)\b/,
    'Pair a full silhouette with a close glaze detail. Align dimensions under each piece for scale.',
  ],
  [
    'member',
    /\bfarm(?:s|ers)?\b/,
    /\b(?:subscription|produce boxes|pickup|csa|farm share)\b/,
    'Keep the contents of a share beside its pickup window so households can judge both before choosing.',
  ],
  [
    'user',
    /\b(?:pattern|textile|tile)\b/,
    /\b(?:design tool|editor|generator|maker)\b/,
    'Show one motif beside its tiled repeat at a shared zoom so the joins can be inspected.',
  ],
  [
    'user',
    /\bproject management\b/,
    /\b(?:team|teams|app|software|saas)\b/,
    'Use a real work sequence as the product view. Align each handoff with its owner and next state.',
  ],
  [
    'client',
    /\b(?:architecture|architects?)\b/,
    /\b(?:practice|studio|firm|services|projects?|enquiries|inquiries)\b/,
    'Give one building a wide view and a material detail. Keep project context beside the enquiry route.',
  ],
  [
    'guest',
    /\b(?:hotel|inn|lodging)\b/,
    /\b(?:reservations?|stays?|rooms?|bookings?|book|guests?)\b/,
    'Keep room differences and the route to dates together on a solid panel clear of the photography.',
  ],
  [
    'reader',
    /\b(?:trails?|hiking)\b/,
    /\b(?:maps?|mapping|routes?)\b/,
    'Match route labels on the map and list. Keep distance and elevation together at phone width.',
  ],
  [
    'member',
    /\bsports? club\b/,
    /\b(?:memberships?|classes|join|schedule)\b/,
    'Place class time and level beside the membership path so a newcomer can judge fit before joining.',
  ],
  [
    'reader',
    /\b(?:nature|wildlife|natural history)\b/,
    /\b(?:journal|magazine|publication)\b/,
    'Let one field story lead. Keep habitat and season by its caption and distinguish reader contributions.',
  ],
  [
    'visitor',
    /\b(?:venture capital|vc fund|venture fund)\b/,
    /\b(?:portfolio|founders?|applications?|investments?)\b/,
    'Separate portfolio examples from the investment focus. Put fit criteria next to the founder action.',
  ],
];

// Edits may rely on a validated linked UI label. Match a narrowly scoped action
// rather than transplanting the first-page composition into a control.
const edits = [
  [
    'hotel',
    'guest',
    'component',
    /\b(?:book(?:ing)?|reservation|availability|dates?)\b/,
    'Keep stay dates legible beside the action and mark unavailable dates with more than color.',
  ],
  [
    'hotel',
    'host',
    'dashboard',
    /\b(?:arrivals?|departures?|checkout)\b/,
    'Separate arrivals and departures. Align each room with its readiness.',
  ],
  [
    'sports-club',
    'member',
    'section',
    /\b(?:classes|schedule)\b/,
    'Group classes by day and keep start time beside each class name on narrow screens.',
  ],
  [
    'project-management',
    'user',
    'component',
    /\b(?:task|assignee|handoff)\b/,
    'Keep task owner and status readable when the title wraps. Give the next action a separate target.',
  ],
];

function automaticGuidance(query, context) {
  if (typeof query !== 'string' || !query || query.length > 4096 || !context) return '';
  const words = query.toLowerCase().replace(/[-_]/g, ' ').trim();
  if (
    /["“”‘’`>]|~~~|(?:^|\s)'|\b(?:don’t|don't|not|never|no|without|avoid|except|remove|exclude|instead|only|or|backend|schema|migration|cli|pdf|script|tests?|export|readme|webhook|email)\b/.test(
      words,
    )
  )
    return '';
  const { typeId, role, surface } = context;
  // A parent alone cannot authorize an exact visible match. Recheck all
  // three labels on the active words before looking up the reviewed task.
  if (typeId && /\b(?:dashboard|form|component|catalog|screen|page|guide|viewer)\b/.test(words)) {
    const fresh = require('./design-lessons.cjs').selectLessons({ query });
    if (fresh.typeId === typeId && fresh.role === role && fresh.surface === surface) {
      const exact = require('./visible-guidance.cjs').guidance(context, words);
      if (
        exact &&
        (!/\b(?:api|database)\b/.test(words) ||
          (surface === 'dashboard' && role === 'admin' && ['api-management', 'database-management'].includes(typeId)))
      )
        return exact;
    }
  }
  if (/\b(?:api|database|documentation)\b/.test(words)) return '';
  const audiences =
    words.match(
      /\b(?:admins?|providers?|merchants?|hosts?|moderators?|editors?|operators?|sellers?|buyers?|readers?|users?|members?|shoppers?|guests?|clients?)\b/g,
    ) || [];
  const matches = publicViews.filter(([, business, intent]) => business.test(words) && intent.test(words));
  if (matches.length > 1 || new Set(audiences.map((a) => a.replace(/s$/, ''))).size > 1) return '';
  if (surface !== 'landing') {
    if (!typeId) return '';
    if (matches.length && !words.includes(typeId.replaceAll('-', ' '))) return '';
    if (audiences.some((a) => a !== role && a !== role + 's')) return '';
    return (
      edits.find(
        ([kind, actor, view, action]) => typeId === kind && role === actor && surface === view && action.test(words),
      )?.[4] || ''
    );
  }
  if (
    /\b(?:admin|provider|merchant|host|moderator|editor|operator|seller)\b/.test(role) ||
    /\b(?:dashboard|component|section|button|form|modal|onboarding|workspace|admins?|providers?|merchants?|hosts?|moderators?|operators?|sellers?)\b/.test(
      words,
    )
  )
    return '';
  if (matches.length && audiences.length) {
    const allowed = matches[0][0];
    if (audiences.some((a) => a !== allowed && a !== allowed + 's')) return '';
  }
  return matches[0]?.[3] || '';
}
module.exports = { automaticGuidance };
