'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { codexReport, claudeReport, safeModel } = require('../src/main/provider-report');
const { createCodexDecoder } = require('../src/main/transcript-codex');
const record = (rate_limits) => ({ type: 'event_msg', timestamp: '2026-01-02T00:00:00Z', payload: { type: 'token_count', rate_limits } });
test('Codex reports only recognised plan and limits, including a real zero', () => {
  const row = codexReport(
    record({
      plan_type: 'pro',
      email: 'private',
      credits: { balance: 200 },
      primary: { window_minutes: 300, used_percent: 0, resets_at: 123 },
      secondary: { used_percent: 101 },
    }),
  );
  assert.deepEqual(row, { at: Date.UTC(2026, 0, 2), plan: 'pro', windows: [{ label: '5 hours', percent: 0, reset: 123000 }] });
  assert.equal(codexReport(record({ limit_id: 'other' })), null);
  assert.equal(codexReport(record({ plan_type: 'private' })).plan, null);
  assert.equal(safeModel('sk-private'), null);
});
test('Claude reports only known windows with a real utilization', () => {
  assert.equal(claudeReport({ rateLimitType: 'five_hour' }, 1), null);
  assert.deepEqual(claudeReport({ rateLimitType: 'seven_day_opus', utilization: 0.21, resetsAt: 123 }, 1), {
    label: 'Opus · 7 days',
    percent: 21,
    reset: 123000,
    at: 1,
  });
});
test('Codex turn context applies only to its own conversation', () => {
  const read = createCodexDecoder();
  read({ type: 'turn_context', payload: { model: 'gpt-test' } });
  const message = record({});
  message.payload.info = { last_token_usage: { total_tokens: 12 } };
  assert.equal(read(message)[0].model, 'gpt-test');
  assert.equal(createCodexDecoder()(message)[0].model, null);
});
