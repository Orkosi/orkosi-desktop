/**
 * brief-of-the-cafe.mjs — the `brief` the stand-in's take answer carries for the seeded task 501, in the shape the
 * real server's POST /tasks/:id/take answers it: the sections Orkosi's own build container is given (two short ones
 * that stand in TASK.md, one long one that becomes a file of its own) and two pipeline skills.
 */

const DESIGN_STEPS = [
  'Read the product facts and the brand rule first: every choice below follows from them.',
  'Name the one thing the page is for, in a sentence, before any layout.',
  'Choose the palette from the brand tokens only; no new colour is introduced for a section.',
  'Set the type scale: one display size, one body size, one small size; nothing in between.',
  'Lay out on a grid of 8; margins and gaps are multiples of it.',
  'Write the words before the boxes: headings say what the section does for the visitor.',
  'No capsule labels, no ALL-CAPS labels, no gradients, no shadow on a surface at rest.',
  'Pictures are of this product; a stock picture of another cafe is worse than none.',
  'Every button says what happens when it is pressed, in the words of the visitor.',
  'Forms ask the least: a name and a way to answer, nothing else on a first contact.',
  'Check the page at 360 px wide before any other width.',
  'Check it with the keyboard alone: every control reached, every state visible.',
  'Contrast: the body text at 4.5 to 1 at least, the small text too.',
  'The page is read aloud once (a screen reader, or the text alone): it still makes sense.',
  'Take a screenshot of the page at 360 px and at 1280 px and put both in your report.',
];

export const BRIEF_501 = {
  sections: [
    {
      id: 'product_facts',
      title: "The product's facts",
      body: [
        '- Harbor Cafe, a cafe by the harbor of a small town; a website, no app.',
        '- Open Monday to Friday 8:00 to 18:00, Saturday 9:00 to 14:00, closed on Sunday.',
        '- Address: Quay 12. Telephone and e-mail are on the contact page already; do not invent others.',
        '- Tone: warm and plain. The owner writes as she speaks; no marketing words.',
        '- Visitors: locals on a phone, mostly in the morning.',
      ].join('\n'),
    },
    {
      id: 'brand',
      title: 'The brand rule',
      body: [
        'The colours, the type and the logo of the product are its brand tokens (`src/styles/brand.css`). Use them by name;',
        'never write a hex value, never re-map a token, never load another typeface. A change of the brand itself is a',
        'task of its own, never a side effect of a page.',
      ].join('\n'),
    },
    {
      id: 'design_procedure',
      title: 'The design procedure',
      body: [
        'Every page, section or component of a product is built with this procedure, in this order. Orkosi\u2019s review',
        'checks each step; a page that skipped one is sent back.',
        '',
        ...DESIGN_STEPS.flatMap((step, i) => [
          `## Step ${i + 1}`,
          '',
          step,
          '',
          `Done when: ${step.toLowerCase().replace(/\.$/, '')} is true of the page.`,
          '',
        ]),
        'A page that follows all of this still has to look like THIS cafe: when in doubt, ask the facts, not the template.',
      ].join('\n'),
    },
  ],
  skills: [
    {
      name: 'finish-in-one-run',
      description: 'How a task gets to done in a single run instead of a fix-pass loop',
      body: [
        '# Finish in one run',
        '',
        'Before you say the work is done:',
        '',
        '1. Read the completion checklist of the task again and tick every line against the files you changed.',
        '2. Run every check the repository declares (`orkosi.ciMirror` in its package.json) and fix what is red.',
        '3. Say in your report what you checked, how, and what you could not check on this computer.',
      ].join('\n'),
    },
    {
      name: 'launch-checklist',
      description: 'The launch rules a customer site must pass before it goes live',
      body: [
        '---',
        'name: launch-checklist',
        'description: the server sent its own frontmatter; the app writes its own instead',
        '---',
        '# Launch checklist',
        '',
        '- A title and a meta description on every public page.',
        '- A 404 page, a sitemap and robots.txt.',
        '- The legal pages linked from the footer.',
      ].join('\n'),
    },
  ],
};
