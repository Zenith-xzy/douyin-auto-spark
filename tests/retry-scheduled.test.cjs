const test = require('node:test');
const assert = require('node:assert/strict');
const { retryDelay, runScheduled } = require('../scripts/retry-scheduled.cjs');
const at = (hour, minute = '00', day = '22') => Date.parse(`2026-12-${day}T${hour}:${minute}:00+08:00`);

test('11 点之前等待，过时或跨日停止', () => {
  assert.equal(retryDelay(at('09'), at('09', '15')), 105 * 60 * 1000);
  assert.equal(retryDelay(at('09'), at('11')), null);
  assert.equal(retryDelay(at('09'), at('09', '00', '23')), null);
});

test('成功时不重试', async () => {
  let count = 0;
  assert.equal(await runScheduled({ now: () => at('09'), run: () => { count++; return 0; } }), 0);
  assert.equal(count, 1);
});

test('没有历史时不重试', async () => {
  let count = 0;
  assert.equal(await runScheduled({ now: () => at('09'), run: () => { count++; return 1; }, canRetry: () => false }), 1);
  assert.equal(count, 1);
});

test('失败后只重试一次', async () => {
  let count = 0, current = at('09'), waited = 0;
  const code = await runScheduled({ now: () => current, run: () => ++count === 1 ? 1 : 0,
    canRetry: () => true, sleep: async ms => { waited = ms; current += ms; } });
  assert.equal(code, 0);
  assert.equal(count, 2);
  assert.equal(waited, 2 * 60 * 60 * 1000);
});

test('跨日后不重试', async () => {
  let count = 0, current = at('09');
  const code = await runScheduled({ now: () => current, run: () => { count++; return 1; },
    canRetry: () => true, sleep: async () => { current = at('09', '00', '23'); } });
  assert.equal(code, 1);
  assert.equal(count, 1);
});
