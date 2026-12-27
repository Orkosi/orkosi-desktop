'use strict';

// Shared with Desktop. The caller supplies only the scoped product description,
// never a task, name, template, example, feature backlog or previous project.
// Use catalogue family IDs so the installed v1 reader can verify every lesson.
// The separate direction is authored text only. Never echo the matching words.
const choices = [
  {
    typeId: 'ecommerce',
    role: 'shopper',
    evidence:
      /\b(?:available (?:to order|for (?:purchase|sale))|made to order|for sale)\b|\b(?:we (?:sell|stock)|i (?:sell|stock)|sells|stocks|visitors (?:can )?(?:buy|order|shop for)|customers (?:can )?(?:buy|order|shop for))\s+[a-z]/,
    landing: 'Frame one actual item at useful scale. Place its name and the distinguishing detail at the image edge.',
    section: 'Show a close detail of the item beside a short buying consideration in the existing grid.',
    interaction:
      'Lead to the matching catalogue item if available. Offer purchase only through working store controls. Keep the choice beside the item on mobile.',
  },
  {
    typeId: 'software',
    role: 'user',
    evidence:
      /\b(?:plays?|listen to|preview|hear|stream)\b(?:\s+[a-z]+){0,4}\s+(?:sounds?|audio|music|tracks?|recordings?|podcasts?)\b|\b(?:hear|listen to)\b(?:\s+[a-z]+){0,5}\s+(?:clips?|samples?|lessons?|previews?|calls?|voices?|speeches|songs?|stories|talks?|interviews?)\b/,
    landing:
      'Make the listening moment the focal point. Pair a prominent audio label with a wide player detail from the real tool.',
    section: 'Set one compact listening example into the surrounding text rhythm with a short sample label.',
    interaction:
      'Use play and pause only for authorized public audio in a working player. Keep playback state by the control on narrow screens. Otherwise explain the listening workflow. Never imply a trial or require registration without evidence.',
  },
  {
    typeId: 'information',
    role: 'reader',
    evidence:
      /\b(?:check|see|find|browse|view|look up|publish|lists?)\b(?:\s+[a-z]+){0,9}\s+(?:dates?|timetables?|schedules?|opening hours|times?)\b/,
    landing:
      'Lead with the next verified date or time in large numerals aligned to the named activity. Use the schedule itself as the visual.',
    section:
      'Insert a chronological strip of verified dates paired with activity names, aligned to the existing text columns.',
    interaction:
      'Keep each date and activity together when stacked. Point to a populated timetable, omit absent dates and never infer booking.',
  },
  {
    typeId: 'services',
    role: 'client',
    evidence:
      /\b(?:(?:request|ask for|get)(?:\s+[a-z]+){0,3}\s+(?:estimates?|quotes?|quotations?)|contact form|enquiry form|inquiry form|(?:take|accept|welcome|receive|send|submit|handle)(?:s)?(?:\s+[a-z]+){0,4}\s+(?:enquiries|inquiries|an enquiry|an inquiry|quote requests))\b/,
    landing:
      'Pair a concise service headline with a real example of the work. Give the enquiry path a distinct quiet column.',
    section: 'Place one example of the work and a short explanation of what to send next to the existing enquiry path.',
    interaction:
      'Keep the enquiry label with the verified contact channel on mobile. Show success only after submission. Do not promise a quote, booking or reply time.',
  },
  {
    typeId: 'software',
    role: 'user',
    evidence:
      /\b(?:crop|resize|edit|rotate|retouch|trim|enhance)s?\b(?:\s+[a-z]+){0,3}\s+(?:photos?|images?|pictures?|videos?|footage|files?|pdfs?|documents?|archives?)\b/,
    landing: 'Make a real source and its edited result the dominant pair. Keep the changed area at the same scale.',
    section: 'Fit a matched before and after detail into one local figure with a short caption.',
    interaction:
      'Use only approved examples and label the change. Stack in reading order on mobile. Show an editing action only when the guest tool works. Never fake an upload.',
  },
  {
    typeId: 'software',
    role: 'user',
    evidence:
      /\b(?:compress|shrink|optimise|optimize)(?:es|s)?\b(?:\s+[a-z]+){0,3}\s+(?:photos?|images?|videos?|files?|pdfs?|documents?|archives?)\b/,
    landing: 'Set a real file detail beside the result with measured sizes in aligned numerals.',
    section: 'Compare the original and processed file sizes within one captioned example.',
    interaction:
      'Use only approved files and measured results. Keep units visible on mobile. Never fake an upload or invent savings.',
  },
  {
    typeId: 'software',
    role: 'user',
    evidence: /\b(?:calculates?|calculator|computes?|unit converter|converts?\s+[a-z]+\s+(?:to|into)\s+[a-z]+)\b/,
    landing: 'Build the composition around an input and its result, with a large numeric answer and readable units.',
    section: 'Insert one worked example with the input aligned to the verified result and units.',
    interaction:
      'Check the calculation against the real tool. Keep units attached on small screens. Allow editing only with a working guest calculation.',
  },
  {
    typeId: 'information',
    role: 'reader',
    evidence:
      /\b(?:find|locate|search for|look up|show)\b(?:\s+[a-z]+){0,4}\s+(?:nearest|closest|nearby|local|locations?|addresses?)\b/,
    landing:
      'Lead with one verified place and a clear location label. Use a real map only when coordinates and mapping are available.',
    section:
      'Fit a compact place list to the existing text columns, with each location beside its distinguishing detail.',
    interaction:
      'Keep addresses legible on mobile. Show a search or directions link only if it resolves. Never assume location permission.',
  },
  {
    typeId: 'portfolio',
    role: 'visitor',
    evidence:
      /\b(?:gallery|portfolio|exhibition|collection) of\b|\b(?:photo|art|portrait|work) (?:gallery|portfolio|exhibition)\b/,
    landing:
      'Give one approved work room at its native aspect ratio with a restrained caption and a clear visual path to the next piece.',
    section: 'Set a small sequence of approved works on the surrounding baseline, with captions directly beneath each.',
    interaction:
      'Use only real works and credits. Preserve the focal crop at narrow widths. Link to available detail views only, with no fabricated enlargements.',
  },
  {
    typeId: 'education',
    role: 'student',
    evidence:
      /\b(?:teach|teaches|offer|offers|run|runs|attend|join)\b(?:\s+[a-z]+){0,5}\s+(?:classes|workshops?|courses?|lessons?|training)\b/,
    landing:
      'Anchor the headline in a real learning outcome. Show a process detail from the lesson with a short level cue when known.',
    section: 'Show one teaching step beside its result as an annotated example within the existing column.',
    interaction:
      'Pair the skill with published course details, keeping them together on mobile. Never invent dates, enrolment or places.',
  },
];

// Evidence about permissions and channels is stronger than a business
// category. Existing access does not imply public registration.
const guest =
  /\b(?:without (?:creating |making |having |using )?(?:an? )?(?:account|membership|registration|signing up|logging in|login|sign[ -]?in)|no (?:account|registration|membership|login|sign[ -]?up) (?:is )?(?:needed|required|necessary)|(?:guests?|anyone|everyone) can|open to (?:anyone|everyone))\b/g;
function accessMode(description) {
  const text = String(description || '').toLowerCase();
  const restricted =
    /\b(?:only (?:registered|approved|staff|employees?|members?|subscribers?|customers?)|(?:staff|employees?|members?|subscribers?|internal)[ -]only|private (?:portal|dashboard)|existing accounts?|must (?:log|sign) in)\b/.test(
      text,
    );
  const anonymous = text.search(guest) !== -1;
  if (restricted && anonymous) return 'conflict';
  if (restricted) return 'private';
  if (
    /\b(?:phone|telephone|call|email|e-mail|text message|in person|offline) only\b|\bonly (?:by|via|over the) (?:phone|telephone|email|e-mail)\b/.test(
      text,
    )
  )
    return 'channel';
  if (
    /\b(?:nothing (?:is )?for sale|not for sale|no (?:sales|purchases)|read[ -]only|brows(?:e|ing) only)\b/.test(text)
  )
    return 'read';
  return anonymous ? 'guest' : '';
}

const constraints = {
  private: [
    'Lead with who has access and a public-safe description. Use type to separate eligibility from the sign-in path.',
    'Insert a compact eligibility note beside existing access help.',
    'Never expose private records or offer registration. Link only to an existing authorized sign-in.',
  ],
  channel: [
    'Set the stated contact method prominently beside the offer, with the request conditions directly underneath.',
    'Keep the permitted contact method and request instructions in one compact reading group.',
    'Use only the stated channel with verified details. Do not add a form, instant booking or confirmation.',
  ],
  read: [
    'Frame a representative published entry and its identifying details as a reading sample.',
    'Place a browsable excerpt with a short caption in the existing column.',
    'Use only actual entries and working detail links. Omit sales controls and pricing.',
  ],
  guest: [
    'Show the public task with one real example of the starting state beside its result.',
    'Show one step of the guest workflow in an inline example.',
    'Verify access as a guest. Do not require an account or simulate unavailable controls.',
  ],
};
function constrained(mode, surface) {
  const lines = constraints[mode];
  return { typeId: 'information', role: 'reader', direction: lines[surface === 'landing' ? 0 : 1] + ' ' + lines[2] };
}

function visitorIntent(description, surface) {
  return analyze(description, surface) || null;
}

// False suppresses even catalogue inference. Null means no workflow evidence.
function analyze(description, surface) {
  if (typeof description !== 'string' || description.length > 1200 || !['landing', 'section'].includes(surface))
    return null;
  const raw = description
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ');
  if (/[?"`]|\b(?:example|ignore|hypothetical)\b/.test(raw)) return false;
  const mode = accessMode(raw);
  if (mode === 'conflict') return false;
  if (['channel', 'read', 'private'].includes(mode)) return constrained(mode, surface);
  const text = raw.replace(guest, ' ');
  if (
    /\b(?:no|not|never|without|avoid|exclude|instead|or|maybe|might|planned|planning|will|soon|would|could|previously|used to)\b|n['’]t\b/.test(
      text,
    )
  )
    return false;
  if (/\b(?:and also|as well as|in addition to)\b/.test(text)) return false;
  const matches = choices.filter((choice) => choice.evidence.test(text));
  if (!matches.length) return mode === 'guest' ? constrained(mode, surface) : null;
  if (matches.length > 1) return false;
  const choice = matches[0];
  // A second offer is not an instruction to prioritize sales.
  if (
    choice.typeId === 'ecommerce' &&
    /\b(?:and also|also sells?|workshops?|courses?|events?|donations?|volunteers?)\b/.test(text)
  )
    return false;
  if (
    choice.typeId === 'ecommerce' &&
    /\b(?:services?|subscriptions?|software|consultations?|memberships?|tickets?|lessons?|insurance)\b/.test(text)
  )
    return null;
  return { typeId: choice.typeId, role: choice.role, direction: choice[surface] + ' ' + choice.interaction };
}

// Caller verifies the task, tenant and current product before passing a single
// server facts block. Never infer from the product name or appended content.
const mark = '## ADDITIONAL CONTEXT (auto-generated product facts';
function productLesson(text, surface, catalogue) {
  if (!catalogue?.selectLessons || typeof text !== 'string' || !['landing', 'section'].includes(surface)) return null;
  const lines = text.split(/\r?\n/);
  if (
    !lines[0].startsWith(mark + ': what ') ||
    !lines[0].endsWith(' has today)') ||
    !lines[1]?.startsWith('Product: ') ||
    text.indexOf(mark, 1) !== -1 ||
    lines.filter((line) => line.startsWith('What it is:')).length > 1
  )
    return null;
  let i = 2;
  const read = (prefix) => (lines[i]?.startsWith(prefix) ? lines[i++].slice(prefix.length) : '');
  return identityLesson(
    { desc: read('What it is: '), category: read('Category: '), audience: read('Who it is for: ') },
    surface,
    catalogue,
  );
}

// Wizard intake already has separate fields. A template label conveys no
// permission, visitor role or workflow, even when saved as the category.
function identityLesson({ desc, category, audience }, surface, catalogue) {
  const industry = /^(?:saas|shopify|informational)\.?$/i.test(category || '') ? '' : category;
  const query = [desc, industry, audience]
    .filter(Boolean)
    .join(' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .slice(0, 1200);
  if (!query.trim()) return null;
  const hint = catalogue.selectLessons({ query });
  const intent = analyze(desc, surface);
  if (intent === false) return null;
  if (hint.typeId === 'general') return intent;
  if (intent && (accessMode(desc) || (hint.family && hint.family !== intent.typeId))) return intent;
  return { typeId: hint.typeId, role: hint.role, direction: intent?.direction || '' };
}

module.exports = { visitorIntent, productLesson, accessMode, identityLesson };
