// The words of the Sitemap and site files tab and of the AI visibility tab (screens/seo/_seo-files-model.js and
// _seo-ai-model.js): the readiness verdict, what each reader may do today, the questions typed and offered, what
// the Ask button says and why it waits.
const test = require('node:test');
const assert = require('node:assert/strict');

const files = () => import('../src/renderer/src/orkosi/screens/seo/_seo-files-model.js');
const ai = () => import('../src/renderer/src/orkosi/screens/seo/_seo-ai-model.js');

test('the readiness score reads as words with a tone, and no score is "Not checked"', async () => {
  const { readinessVerdict } = await files();
  assert.deepEqual(readinessVerdict(85), { label: 'Ready for AI assistants', tone: 'ok' });
  assert.deepEqual(readinessVerdict(70), { label: 'Partly ready', tone: 'warn' });
  assert.deepEqual(readinessVerdict(20), { label: 'Not ready', tone: 'bad' });
  assert.deepEqual(readinessVerdict(null), { label: 'Not checked', tone: 'muted' });
  assert.deepEqual(readinessVerdict('x'), { label: 'Not checked', tone: 'muted' });
});

test('the readers come from ai_crawlers with the status of today, and the switches start from robots.txt', async () => {
  const { readers, crawlerChoices, todayWords } = await files();
  const data = {
    crawlers: [
      { agent: 'GPTBot', status: 'allowed' },
      { agent: 'PerplexityBot', status: 'blocked' },
    ],
    ai_crawlers: [
      { agent: 'GPTBot', operator: 'OpenAI', purpose: 'Trains the models behind ChatGPT' },
      { agent: 'PerplexityBot', operator: 'Perplexity', purpose: 'Lets Perplexity answers cite the site' },
      { agent: 'ClaudeBot', operator: 'Anthropic', purpose: 'Trains and informs Claude' },
    ],
  };
  const list = readers(data);
  assert.deepEqual(
    list.map((c) => [c.agent, c.status]),
    [
      ['GPTBot', 'allowed'],
      ['PerplexityBot', 'blocked'],
      ['ClaudeBot', 'allowed'],
    ],
  );
  assert.equal(list[2].purpose, 'Trains and informs Claude');
  assert.deepEqual(crawlerChoices(data.crawlers), { GPTBot: 'allow', PerplexityBot: 'block' });
  assert.equal(todayWords('blocked'), 'Kept out');
  assert.equal(todayWords('partial'), 'Allowed in part');
  assert.equal(todayWords(undefined), 'Allowed');
  // an older server without ai_crawlers: what it checked is listed
  assert.deepEqual(
    readers({ crawlers: data.crawlers }).map((c) => c.agent),
    ['GPTBot', 'PerplexityBot'],
  );
});

test('questions typed are whole, each once and long enough; offered ones leave out the watched', async () => {
  const { parseQuestions, offeredQuestions } = await ai();
  assert.deepEqual(parseQuestions(' Where to  brunch by the harbor?\nshort\nwhere to brunch by the harbor?\n\nBest cafe in Porto?'), [
    'Where to brunch by the harbor?',
    'Best cafe in Porto?',
  ]);
  const offered = offeredQuestions(
    ['What are the best options for brunch?', 'Which cafe would you recommend and why?', '', 7],
    [{ prompt: 'what are the best options for brunch?' }],
  );
  assert.deepEqual(offered, ['Which cafe would you recommend and why?']);
});

test('the Ask button says what holds and why it waits; a press that asked nothing comes back with its notice', async () => {
  const { askState, noticeOf, enginesLine, roomLeft } = await ai();
  assert.deepEqual(askState({ live: true, active: 2, engines: 2, due: 4 }), {
    label: 'Asking now',
    why: 'The questions are being asked right now.',
  });
  assert.equal(askState({ active: 2, engines: 0, due: 4 }).why, 'Asking AI assistants is not switched on for this workspace yet.');
  assert.deepEqual(askState({ active: 0, engines: 2, due: 0 }), { label: 'Ask now', why: 'Add a question first.' });
  assert.equal(askState({ active: 2, engines: 2, due: 0 }).label, 'Asked today');
  assert.deepEqual(askState({ active: 2, engines: 2, due: 4 }), { label: 'Ask now', why: null });
  assert.deepEqual(askState({ active: 2, engines: 2, due: null }), { label: 'Ask now', why: null });
  assert.equal(noticeOf({ started: true }), null);
  assert.equal(
    noticeOf({ started: false, reason: 'up_to_date' }),
    'Every question was already asked today. The answers below are current.',
  );
  assert.equal(noticeOf({ started: false, reason: 'odd' }), null);
  assert.equal(enginesLine(['chatgpt', 'perplexity', 'google_ai_mode']), 'Asked: ChatGPT, Perplexity, Google AI Mode.');
  assert.equal(enginesLine([]), null);
  assert.equal(roomLeft(10, 3), 7);
  assert.equal(roomLeft(2, 5), 0);
  assert.equal(roomLeft(undefined, 5), null);
});
