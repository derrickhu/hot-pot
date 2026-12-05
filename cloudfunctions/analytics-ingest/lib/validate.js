/**
 * 轻量事件校验 v2：保留必须字段、修正可选字段、丢弃异常事件。
 * 不引入 zod 等额外依赖，避免云函数 cold start 时间增加。
 *
 * v2 治理增强：
 * 1. 双向时钟漂移纠偏（未来 >5 分钟或过去 >14 天均以 ingestTs 兜底，杜绝 2009/2017 脏 cohort）；
 * 2. 透传 env（release/trial/develop/devtools/local）与 device.benchmark_level / device_tier；
 * 3. 单批防刷屏守卫（同批相同 tutorial_step.step_id 限留 1 条，单事件单批限 25 条，根治客户端死循环刷屏）。
 */

const ALLOWED_PARAM_TYPES = new Set(['string', 'number', 'boolean']);
const VALID_ENVS = new Set(['release', 'trial', 'develop', 'devtools', 'editor', 'local', 'unknown']);
const UNTHROTTLED_BATCH_EVENTS = new Set([
  'session_start',
  'session_end',
  'login',
  'attribution_touchpoint',
  'ad_entry_show',
  'ad_request',
  'ad_show',
  'ad_close',
  'ad_error',
  'purchase_complete',
]);

const MAX_BATCH = 100;
const MAX_PARAM_KEYS = 36;
const MAX_STRING_LEN = 512;
const FUTURE_TS_TOLERANCE_MS = 5 * 60_000;
const PAST_TS_TOLERANCE_MS = 14 * 86_400_000;
const MAX_SAME_EVENT_PER_BATCH = 25;

function isObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function clipStr(v, max) {
  if (typeof v !== 'string') return '';
  return v.length > max ? v.slice(0, max) : v;
}

function sanitizeParams(raw) {
  if (!isObject(raw)) return {};
  const out = {};
  let count = 0;
  for (const key of Object.keys(raw)) {
    if (count >= MAX_PARAM_KEYS) break;
    if (typeof key !== 'string' || key.length > 64) continue;
    const v = raw[key];
    if (v === null) {
      out[key] = null;
      count += 1;
      continue;
    }
    const t = typeof v;
    if (!ALLOWED_PARAM_TYPES.has(t)) continue;
    out[key] = t === 'string' ? clipStr(v, MAX_STRING_LEN) : v;
    count += 1;
  }
  return out;
}

function resolveTier(bm, rawTier) {
  const t = clipStr(String(rawTier || ''), 16).toLowerCase();
  if (t === 'low' || t === 'mid' || t === 'high') return t;
  if (Number.isFinite(bm) && bm > 0) {
    if (bm < 15) return 'low';
    if (bm < 30) return 'mid';
    return 'high';
  }
  return 'unknown';
}

function sanitizeDevice(raw) {
  if (!isObject(raw)) {
    return {
      brand: '',
      model: '',
      system: '',
      sdk_version: '',
      screen_w: 0,
      screen_h: 0,
      network: 'unknown',
      benchmark_level: -1,
      device_tier: 'unknown',
    };
  }
  const bm = Number.isFinite(raw.benchmark_level) ? Number(raw.benchmark_level) : -1;
  return {
    brand: clipStr(raw.brand || '', 64),
    model: clipStr(raw.model || '', 128),
    system: clipStr(raw.system || '', 128),
    sdk_version: clipStr(raw.sdk_version || '', 64),
    screen_w: Number.isFinite(raw.screen_w) ? Number(raw.screen_w) : 0,
    screen_h: Number.isFinite(raw.screen_h) ? Number(raw.screen_h) : 0,
    network: clipStr(raw.network || 'unknown', 32),
    benchmark_level: bm,
    device_tier: resolveTier(bm, raw.device_tier),
  };
}

function normalizeEnv(rawEnv, platform, params) {
  const candidate = clipStr(String(rawEnv || (params && params._env) || ''), 16).toLowerCase();
  if (VALID_ENVS.has(candidate)) return candidate;
  const plat = String(platform || '').toLowerCase();
  if (plat === 'devtools') return 'devtools';
  if (plat === 'dev' || plat === 'editor') return 'develop';
  return '';
}

/**
 * 校验单条事件，返回归一化后的事件对象；非法返回 null。
 */
function sanitizeEvent(raw, gameWhitelist, nowMs) {
  if (!isObject(raw)) return null;
  if (typeof raw.event_id !== 'string' || raw.event_id.length < 6) return null;
  if (typeof raw.event_name !== 'string' || raw.event_name.length === 0) return null;
  if (typeof raw.game_key !== 'string' || !gameWhitelist.has(raw.game_key)) return null;
  if (!Number.isFinite(raw.event_ts) || raw.event_ts <= 0) return null;

  const refNow = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  const rawTs = Number(raw.event_ts);
  const params = sanitizeParams(raw.params);
  let safeTs = rawTs;
  if (rawTs > refNow + FUTURE_TS_TOLERANCE_MS || rawTs < refNow - PAST_TS_TOLERANCE_MS) {
    safeTs = refNow;
    params._ts_clamped = true;
    params._raw_event_ts = rawTs;
  }

  const platform = clipStr(raw.platform || 'unknown', 16);
  const env = normalizeEnv(raw.env, platform, params);
  if (env && !params._env) {
    params._env = env;
  }

  return {
    event_id: clipStr(raw.event_id, 64),
    event_name: clipStr(raw.event_name, 64),
    event_ts: safeTs,
    game_key: clipStr(raw.game_key, 32),
    app_version: clipStr(raw.app_version || '0.0.0', 32),
    sdk_version: clipStr(raw.sdk_version || '0.0.0', 32),
    platform,
    env,
    user_id: clipStr(raw.user_id || '', 128),
    anonymous_id: clipStr(raw.anonymous_id || '', 64),
    session_id: clipStr(raw.session_id || '', 64),
    session_seq: Number.isFinite(raw.session_seq) ? Number(raw.session_seq) : 0,
    device: sanitizeDevice(raw.device),
    params,
  };
}

/**
 * 校验整批，返回 { valid, invalidCount, truncated, spamDropped }。
 * 同时强制 batch 上限 MAX_BATCH，超出截断。
 */
function sanitizeBatch(rawBatch, gameWhitelist, nowMs) {
  if (!Array.isArray(rawBatch)) {
    return { valid: [], invalidCount: 0, truncated: 0, spamDropped: 0 };
  }
  let truncated = 0;
  let arr = rawBatch;
  if (arr.length > MAX_BATCH) {
    truncated = arr.length - MAX_BATCH;
    arr = arr.slice(0, MAX_BATCH);
  }
  const valid = [];
  let invalidCount = 0;
  let spamDropped = 0;
  const seenTutorialKeys = new Set();
  const perEventCount = new Map();

  for (const raw of arr) {
    const e = sanitizeEvent(raw, gameWhitelist, nowMs);
    if (!e) {
      invalidCount += 1;
      continue;
    }
    const actor = e.user_id || e.anonymous_id || 'anon';
    if (e.event_name === 'tutorial_step') {
      const stepId = e.params && e.params.step_id !== undefined ? String(e.params.step_id) : '';
      const tutKey = `${e.game_key}|${actor}|${stepId}`;
      if (seenTutorialKeys.has(tutKey)) {
        spamDropped += 1;
        continue;
      }
      seenTutorialKeys.add(tutKey);
    } else if (!UNTHROTTLED_BATCH_EVENTS.has(e.event_name)) {
      const evKey = `${e.game_key}|${actor}|${e.event_name}`;
      const cnt = (perEventCount.get(evKey) || 0) + 1;
      if (cnt > MAX_SAME_EVENT_PER_BATCH) {
        spamDropped += 1;
        continue;
      }
      perEventCount.set(evKey, cnt);
    }
    valid.push(e);
  }
  return { valid, invalidCount, truncated, spamDropped };
}

module.exports = {
  sanitizeBatch,
  sanitizeEvent,
  MAX_BATCH,
  FUTURE_TS_TOLERANCE_MS,
  PAST_TS_TOLERANCE_MS,
};
