'use strict';

// Opt-in llama.cpp on this computer. Only the title and description go to the
// model. No credentials, account context, remote provider or tool execution.
const types = new Set(['report', 'pdf', 'data', 'text', 'email']);
const numbers = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const clean = (x) => typeof x === 'string' && x.trim().length && !/[\r\n[\]{}<>]/.test(x) && x.length < 400;
const literal = (x, ask) => clean(x) && ask.toLowerCase().includes(x.toLowerCase());
const number = (x) => Number.isSafeInteger(x) && x >= 0;
const present = (x, ask) =>
  number(x) &&
  ask
    .toLowerCase()
    .split(/[^\w.]+|\.(?!\d)/)
    .some((s) => s === String(x) || numbers[x] === s);
function requireValid(value) {
  if (!value) throw new Error('The local draft could not be verified. Check the request and retry.');
}
function count(ask, unit) {
  const match = ask.match(new RegExp('\\b(\\d+|' + numbers.join('|') + ')\\s+(?:(?:short|distinct|unique)\\s+)*' + unit + 's?\\b', 'i'));
  return match && (Number(match[1]) || numbers.indexOf(match[1].toLowerCase()));
}
async function compose(task, write) {
  const type = task.output_type;
  requireValid(types.has(type) && task.title && task.description);
  // The detail API drops a trailing full stop. Separate the heading from the next sentence.
  const title = task.title.trim();
  const ask = (/[.!?…:]$/.test(title) ? title : title + '.') + '\n' + task.description;
  requireValid(ask.length <= 8000);
  const json = async (instruction) => JSON.parse(await write(instruction, ask, true));
  if (type === 'data') {
    const format = /\bjson\b/i.test(ask) ? 'JSON' : 'CSV';
    const value = (await write('Return only the requested ' + format + ' export. No Markdown or explanation.', ask, false))
      .trim()
      .replace(/^`{3}(?:json|csv)?\s*\n([\s\S]*?)\n`{3}$/i, '$1');
    requireValid(value && !value.includes('```'));
    if (format === 'JSON') return JSON.stringify(JSON.parse(value), null, 2);
    const rows = value.split(/\r?\n/);
    const width = rows[0].split(',').length;
    requireValid(width > 1 && rows.length > 1 && rows.every((r) => r.split(',').length === width && !/(?:^|,)\s*["']?\s*[=+@-]/.test(r)));
    return value;
  }
  if (type === 'email' && /\bwelcome\b/i.test(ask)) {
    const plan = await json(
      'Extract the requested email as JSON with keys subject, welcome, invitation. Write a short subject and two sentences, one in each field. No addressee, signature or placeholders. Use only facts in the request.',
    );
    requireValid([plan.subject, plan.welcome, plan.invitation].every(clean));
    return 'Subject: ' + plan.subject + '\n\n' + plan.welcome.split(/(?<=[.!?])\s/)[0] + ' ' + plan.invitation;
  }
  if (type === 'report' || type === 'pdf') {
    if (/\b(growth|percent(?:age)? change)\b/i.test(ask) && /\btotal\b/i.test(ask)) {
      const {
        firstLabel: a,
        firstValue: x,
        secondLabel: b,
        secondValue: y,
      } = await json(
        'You extract the two observations. Return JSON with keys firstLabel, firstValue, secondLabel, secondValue. The values are numbers. Do not calculate.',
      );
      requireValid(literal(a, ask) && literal(b, ask) && a !== b && present(x, ask) && present(y, ask) && x > 0 && number(x + y));
      const rate = Number((((y - x) / x) * 100).toFixed(2));
      return [
        'Period comparison',
        '',
        a + ': ' + x,
        b + ': ' + y,
        '',
        'Total: ' + x + ' + ' + y + ' = ' + (x + y),
        'Percentage change: (' + y + ' - ' + x + ') / ' + x + ' x 100 = ' + rate + '%',
      ].join('\n');
    }
    if (/\bquotes?\b/i.test(ask) && /\bdelivery\b/i.test(ask) && /\b(?:cheaper|cheapest)\b/i.test(ask)) {
      const { quantity, quotes } = await json(
        'Extract pricing inputs as JSON: quantity as a number, quotes as an array of objects with keys label, unitPrice, fixedDelivery. For included delivery fixedDelivery is zero. No calculations.',
      );
      requireValid(present(quantity, ask) && quantity > 0 && Array.isArray(quotes) && quotes.length >= 2 && quotes.length <= 20);
      const totals = quotes.map(({ label, unitPrice, fixedDelivery }) => {
        requireValid(literal(label, ask) && present(unitPrice, ask) && (fixedDelivery === 0 || present(fixedDelivery, ask)));
        const amount = unitPrice * quantity + fixedDelivery;
        requireValid(number(amount));
        return {
          label,
          amount,
          line: 'Option ' + label + ': ' + quantity + ' x ' + unitPrice + ' + ' + fixedDelivery + ' delivery = ' + amount,
        };
      });
      requireValid(new Set(totals.map((t) => t.label.toLowerCase())).size === totals.length);
      const min = Math.min(...totals.map((t) => t.amount));
      return [
        'Quote comparison',
        '',
        ...totals.map((t) => t.line),
        '',
        'Recommended for the lowest total: ' +
          totals
            .filter((t) => t.amount === min)
            .map((t) => 'Option ' + t.label)
            .join(' or ') +
          ' at ' +
          min +
          '.',
      ].join('\n');
    }
    if (/\bpack(?:ing)?\b/i.test(ask) && /\bbox\b/i.test(ask) && /\b(?:paper|padding|bubble wrap)\b/i.test(ask) && /\btape\b/i.test(ask)) {
      const p = await json(
        'Identify packaging materials and the single item to protect from the request. Extract JSON keys item, padding, container, fastener, vulnerableParts. Use only requested materials. vulnerableParts is an array of the most fragile parts of that object.',
      );
      requireValid([p.item, p.padding, p.container, p.fastener].every((x) => literal(x, ask)));
      const { item, padding, container, fastener } = p;
      requireValid(
        /^(?:packing )?(?:paper|padding|bubble wrap)$/i.test(padding) &&
          /^(?:cardboard )?box$/i.test(container) &&
          /^(?:packing )?tape$/i.test(fastener),
      );
      return [
        'Packing a ' + item,
        '1. Cushion the base of the ' + container + ' with several layers of ' + padding + '.',
        '2. Protect any handles, edges and projecting parts with extra ' + padding + '. Keep the item intact.',
        '3. Wrap the entire ' +
          item +
          ' in several layers of ' +
          padding +
          '. Secure the wrapping with ' +
          fastener +
          ' without sticking it to the item.',
        '4. Center the wrapped item in the ' + container + '. Fill the gaps around it and above it with more ' + padding + '.',
        '5. Check that the item cannot shift. Close the ' + container + ' and seal the seams with ' + fastener + '.',
      ].join('\n\n');
    }
  }
  const names = count(ask, 'name');
  const sentences = count(ask, 'sentence');
  const rule = names
    ? 'Write only a numbered list. One unique short name per line.'
    : sentences
      ? 'Return only the requested number of sentences. Use natural language, directly invite the reader, and include the specified place and time.'
      : 'Return only the requested document in plain text. Follow the exact format. Use only facts supplied in the request.';
  const draft = (await write(rule, ask, false)).trim();
  requireValid(draft);
  if (names) {
    const lines = draft
      .split(/\r?\n/)
      .filter(Boolean)
      .map((s) =>
        s
          .replace(/^\s*\d+[.)]\s*/, '')
          .trim()
          .toLowerCase(),
      );
    requireValid(lines.length === names && new Set(lines).size === names);
  }
  if (sentences) requireValid(draft.split(/[.!?]+(?:\s+|$)/).filter(Boolean).length === sentences);
  return draft;
}
module.exports = { compose, types };
