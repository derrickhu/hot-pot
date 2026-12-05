const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeBatch } = require('../lib/validate');

test('clamps past (2009) and future clocks to ingestTs with audit markers', () => {
  const now = Date.UTC(2026, 11, 5, 8, 0, 0);
  const whitelist = new Set(['blackrosa', 'jiancai']);
  const past2009 = Date.UTC(2009, 0, 2, 0, 0, 0);
  const future1h = now + 3600_000;
  const normalTs = now - 60_000;

  const { valid, invalidCount } = sanitizeBatch(
    [
      { event_id: 'evt_past_01', event_name: 'session_start', event_ts: past2009, game_key: 'blackrosa', platform: 'wechat' },
      { event_id: 'evt_fut_01', event_name: 'session_start', event_ts: future1h, game_key: 'blackrosa', platform: 'wechat' },
      { event_id: 'evt_ok_01', event_name: 'session_start', event_ts: normalTs, game_key: 'blackrosa', platform: 'wechat', env: 'release', device: { benchmark_level: 22 } },
    ],
    whitelist,
    now,
  );

  assert.equal(invalidCount, 0);
  assert.equal(valid.length, 3);
  assert.equal(valid[0].event_ts, now);
  assert.equal(valid[0].params._ts_clamped, true);
  assert.equal(valid[0].params._raw_event_ts, past2009);
  assert.equal(valid[1].event_ts, now);
  assert.equal(valid[1].params._ts_clamped, true);
  assert.equal(valid[2].event_ts, normalTs);
  assert.equal(valid[2].env, 'release');
  assert.equal(valid[2].device.device_tier, 'mid');
});

test('deduplicates repeated tutorial_step spam within a batch and preserves env/devtools', () => {
  const now = Date.UTC(2026, 11, 5, 8, 0, 0);
  const whitelist = new Set(['jiancai']);
  const batch = [];
  for (let i = 0; i < 15; i++) {
    batch.push({
      event_id: `evt_tut_${i.toString().padStart(3, '0')}`,
      event_name: 'tutorial_step',
      event_ts: now,
      game_key: 'jiancai',
      platform: 'devtools',
      user_id: 'wx:u1',
      params: { step_id: 'completed' },
    });
  }
  const { valid, spamDropped } = sanitizeBatch(batch, whitelist, now);
  assert.equal(valid.length, 1);
  assert.equal(spamDropped, 14);
  assert.equal(valid[0].env, 'devtools');
  assert.equal(valid[0].params._env, 'devtools');
});
