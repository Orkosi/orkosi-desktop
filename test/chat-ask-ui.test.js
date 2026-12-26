'use strict';

/**
 * chat-ask-ui.test.js — the rules of the question card as the window applies them (renderer/chat-ask.js), without
 * React: the "(Recommended)" tail of a label is taken off what is shown and kept in what the tool gets, the answers
 * go back keyed by the question's words exactly as before, the keys 1 to 9 name a choice, and the line the
 * conversation keeps of an answer reads without the tail.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/chat-ask.js');

test('the recommended choice: the tool’s tail comes off what is shown and stays in the label the tool gets back', async () => {
  const { optionOf, questionsOf } = await load();
  assert.deepEqual(optionOf({ label: 'Stripe Checkout (Recommended)', description: ' Hosted page ' }), {
    label: 'Stripe Checkout (Recommended)',
    shown: 'Stripe Checkout',
    description: 'Hosted page',
    recommended: true,
  });
  // any case, with or without space inside the brackets, trailing blanks
  for (const label of ['PayPal (recommended)', 'PayPal ( RECOMMENDED )', 'PayPal(Recommended)  ', 'PayPal (Recommended)\n'])
    assert.deepEqual([optionOf({ label }).shown, optionOf({ label }).recommended], ['PayPal', true], JSON.stringify(label));
  // not a tail: in the middle of the words, or the whole label
  assert.deepEqual(
    [optionOf({ label: 'The (Recommended) one' }).shown, optionOf({ label: 'The (Recommended) one' }).recommended],
    ['The (Recommended) one', false],
  );
  assert.deepEqual([optionOf({ label: '(Recommended)' }).shown, optionOf({ label: '(Recommended)' }).recommended], ['(Recommended)', true]);
  assert.deepEqual(optionOf({ label: 'Plain' }), { label: 'Plain', shown: 'Plain', description: '', recommended: false });
  assert.deepEqual(optionOf(null), { label: '', shown: '', description: '', recommended: false });

  const [q] = questionsOf({
    questions: [
      {
        question: 'How do you want to take payments?',
        header: ' Payments ',
        multi: false,
        options: [{ label: 'Bank transfer' }, { label: 'Stripe Checkout (Recommended)', description: 'Hosted page' }, { label: 'PayPal' }],
      },
    ],
  });
  assert.equal(q.header, 'Payments');
  assert.equal(q.recommendedAt, 1, 'the recommended one wherever the tool put it');
  assert.deepEqual(
    q.options.map((o) => o.shown),
    ['Bank transfer', 'Stripe Checkout', 'PayPal'],
  );
  assert.deepEqual(questionsOf({ questions: [{ question: 'Which?' }, { nope: true }, null] })[0].options, []);
  assert.equal(questionsOf({}).length, 0);
});

test('the answers go to the tool as before: keyed by the question, the labels as the tool wrote them, the person’s words last', async () => {
  const { answerOf, answersOf, questionsOf } = await load();
  const questions = questionsOf({
    questions: [
      { question: 'Payments?', options: [{ label: 'Stripe Checkout (Recommended)' }, { label: 'PayPal' }] },
      { question: 'Which pages?', multi: true, options: [{ label: 'Home (Recommended)' }, { label: 'Menu' }, { label: 'Contact' }] },
      { question: 'A name?', options: [{ label: 'Harbor' }] },
    ],
  });
  const picked = { 'Payments?': ['Stripe Checkout (Recommended)'], 'Which pages?': ['Home (Recommended)', 'Contact'] };
  const typed = { 'Which pages?': '  and a blog  ', 'A name?': 'Tide' };
  // the same string the card has always sent: picked labels, then the typed words, joined with a comma
  assert.deepEqual(answersOf(questions, picked, typed), {
    'Payments?': 'Stripe Checkout (Recommended)',
    'Which pages?': 'Home (Recommended), Contact, and a blog',
    'A name?': 'Tide',
  });
  assert.equal(answerOf([], ''), '');
  assert.equal(answerOf([], '   '), '');
  assert.equal(answerOf(['A'], null), 'A');
  // a question with nothing is sent as empty (and the card does not send before every question has something)
  assert.deepEqual(answersOf(questions, {}, {}), { 'Payments?': '', 'Which pages?': '', 'A name?': '' });
});

test('the keys 1 to 9 name a choice; the line of an answer reads without the tail', async () => {
  const { optionAtKey, chosenWords } = await load();
  assert.equal(optionAtKey('1', 3), 0);
  assert.equal(optionAtKey('3', 3), 2);
  assert.equal(optionAtKey('4', 3), null, 'no fourth choice');
  assert.equal(optionAtKey('0', 3), null);
  assert.equal(optionAtKey('Enter', 3), null);
  assert.equal(optionAtKey('9', 12), 8);
  assert.equal(chosenWords('Stripe Checkout (Recommended)'), 'Stripe Checkout');
  assert.equal(chosenWords('Home (Recommended), Contact, and a blog'), 'Home, Contact, and a blog');
  assert.equal(chosenWords(''), '');
});
