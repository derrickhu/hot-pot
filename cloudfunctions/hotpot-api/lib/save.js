const { httpError } = require('./http');
const { requireUser } = require('./auth');
const { getCollection, getRankingCollection } = require('./db');
const { getMaxBytes } = require('./config');

async function handlePull(req) {
  const { userId, platform } = requireUser(req);
  const col = getCollection();
  const res = await col.where({ userId }).limit(1).get();
  const doc = (res && Array.isArray(res.data) && res.data[0]) || null;
  if (!doc) {
    return {
      userId,
      platform,
      exists: false,
      wiped: false,
      wipeEpoch: 0,
      schemaVersion: 0,
      updatedAt: 0,
      payload: {},
      payloadKeys: [],
    };
  }
  const wipeEpoch = Number(doc.wipeEpoch || 0);
  const wiped = Boolean(doc.wiped);
  const payload = doc.payload || {};
  const payloadKeys = Array.isArray(doc.payloadKeys) ? doc.payloadKeys : Object.keys(payload);
  const hasPayload = !wiped && payloadKeys.length > 0;
  return {
    userId,
    platform,
    exists: hasPayload,
    wiped,
    wipeEpoch,
    wipedAt: Number(doc.wipedAt || 0),
    schemaVersion: doc.schemaVersion || 0,
    updatedAt: doc.updatedAt || 0,
    payload: hasPayload ? payload : {},
    payloadKeys: hasPayload ? payloadKeys : [],
    clientFingerprint: doc.clientFingerprint || '',
  };
}

async function handlePush(req) {
  const { userId, platform } = requireUser(req);
  const body = req.body || {};
  const schemaVersion = Number(body.schemaVersion);
  const updatedAt = Number(body.updatedAt);
  const baseRemoteUpdatedAt = Number(body.baseRemoteUpdatedAt || 0);
  const clientWipeEpoch = Number(body.wipeEpoch || 0);
  const payload = body.payload;
  const clientFingerprint = String(body.clientFingerprint || '').slice(0, 200);
  const forceOverwrite = Boolean(body.forceOverwrite || body.forceWipe || body.force === true);

  if (!Number.isFinite(schemaVersion) || schemaVersion <= 0) {
    throw httpError(400, 'BAD_SCHEMA', 'schemaVersion 非法');
  }
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    throw httpError(400, 'BAD_UPDATED_AT', 'updatedAt 非法');
  }
  if (!Number.isFinite(baseRemoteUpdatedAt) || baseRemoteUpdatedAt < 0) {
    throw httpError(400, 'BAD_BASE_REMOTE_UPDATED_AT', 'baseRemoteUpdatedAt 非法');
  }
  if (!Number.isFinite(clientWipeEpoch) || clientWipeEpoch < 0) {
    throw httpError(400, 'BAD_WIPE_EPOCH', 'wipeEpoch 非法');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw httpError(400, 'BAD_PAYLOAD', 'payload 必须是 object');
  }

  const size = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  const maxBytes = getMaxBytes();
  if (size > maxBytes) {
    throw httpError(413, 'PAYLOAD_TOO_LARGE', `payload 超限: ${size}B > ${maxBytes}B`);
  }

  const payloadKeys = [];
  for (const key of Object.keys(payload)) {
    if (typeof payload[key] !== 'string') {
      throw httpError(400, 'BAD_PAYLOAD_VALUE', `payload[${key}] 必须是字符串`);
    }
    payloadKeys.push(key);
  }

  const col = getCollection();
  const existingRes = await col.where({ userId }).limit(1).get();
  const existing = (existingRes && Array.isArray(existingRes.data) && existingRes.data[0]) || null;
  const serverWipeEpoch = existing ? Number(existing.wipeEpoch || 0) : 0;

  // 分布式多端清档防复活铁闸：服务端已发生更高代际清档时，拒绝旧端/模拟器旧档回写
  if (existing && !forceOverwrite && clientWipeEpoch < serverWipeEpoch) {
    const remotePayload = existing.wiped ? {} : (existing.payload || {});
    throw Object.assign(
      httpError(
        409,
        'WIPED_BY_OTHER_CLIENT',
        `该账号已在其它终端清档(serverEpoch=${serverWipeEpoch} > clientEpoch=${clientWipeEpoch})，拒绝旧档回写`,
      ),
      {
        data: {
          wipeEpoch: serverWipeEpoch,
          wiped: Boolean(existing.wiped),
          wipedAt: Number(existing.wipedAt || 0),
          remote: {
            schemaVersion: existing.schemaVersion || 0,
            updatedAt: Number(existing.updatedAt || 0),
            wipeEpoch: serverWipeEpoch,
            wiped: Boolean(existing.wiped),
            payload: remotePayload,
            payloadKeys: Object.keys(remotePayload),
          },
        },
      },
    );
  }

  if (existing && !forceOverwrite) {
    const prevUpdatedAt = Number(existing.updatedAt) || 0;
    if (!existing.wiped && (updatedAt < prevUpdatedAt || baseRemoteUpdatedAt < prevUpdatedAt)) {
      throw Object.assign(
        httpError(409, 'STALE_UPDATE', `服务端已有更新版本 remote=${prevUpdatedAt} > local=${updatedAt}, base=${baseRemoteUpdatedAt}`),
        {
          data: {
            wipeEpoch: serverWipeEpoch,
            remote: {
              schemaVersion: existing.schemaVersion || 0,
              updatedAt: prevUpdatedAt,
              wipeEpoch: serverWipeEpoch,
              wiped: false,
              payload: existing.payload || {},
              payloadKeys: Array.isArray(existing.payloadKeys)
                ? existing.payloadKeys
                : Object.keys(existing.payload || {}),
            },
          },
        },
      );
    }
  }

  const nextWipeEpoch = forceOverwrite
    ? Math.max(serverWipeEpoch + 1, clientWipeEpoch)
    : Math.max(serverWipeEpoch, clientWipeEpoch);
  const now = Date.now();
  const docData = {
    userId,
    platform,
    schemaVersion,
    updatedAt,
    baseRemoteUpdatedAt,
    wipeEpoch: nextWipeEpoch,
    wiped: false,
    clientFingerprint,
    payload,
    payloadKeys,
    lastWriteAt: now,
  };

  if (existing && existing._id) {
    await col.doc(existing._id).update(docData);
    return { userId, updatedAt, wipeEpoch: nextWipeEpoch, savedAt: now, mode: 'update', sizeBytes: size };
  }

  const addRes = await col.add(docData);
  return {
    userId,
    updatedAt,
    wipeEpoch: nextWipeEpoch,
    savedAt: now,
    mode: 'insert',
    sizeBytes: size,
    _id: addRes && (addRes.id || addRes._id),
  };
}

/**
 * 标准化 GM 全量清档接口：
 * - 单调递增 wipeEpoch 墓碑代际号（严禁裸删除留空洞，杜绝双端并发旧档复活）；
 * - 同步清理该账号排行榜记录（最佳努力，不阻断清档主流程）。
 */
async function handleWipe(req) {
  const { userId, platform } = requireUser(req);
  const body = req.body || {};
  const schemaVersion = Number(body.schemaVersion) > 0 ? Number(body.schemaVersion) : 1;
  const clientFingerprint = String(body.clientFingerprint || '').slice(0, 200);
  const freshPayload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? body.payload
      : {};
  const freshKeys = Object.keys(freshPayload).filter((k) => typeof freshPayload[k] === 'string');
  const cleanPayload = {};
  for (const k of freshKeys) cleanPayload[k] = freshPayload[k];
  const hasFresh = freshKeys.length > 0;

  const col = getCollection();
  const existingRes = await col.where({ userId }).limit(10).get();
  const docs = (existingRes && Array.isArray(existingRes.data)) ? existingRes.data : [];
  let maxEpoch = 0;
  for (const d of docs) {
    const ep = Number(d.wipeEpoch || 0);
    if (ep > maxEpoch) maxEpoch = ep;
  }
  const nextEpoch = maxEpoch + 1;
  const now = Date.now();

  if (docs.length > 1) {
    for (let i = 1; i < docs.length; i += 1) {
      if (docs[i] && docs[i]._id) {
        await col.doc(docs[i]._id).remove();
      }
    }
  }

  const tombstone = {
    userId,
    platform,
    schemaVersion,
    updatedAt: now,
    baseRemoteUpdatedAt: now,
    wipeEpoch: nextEpoch,
    wiped: !hasFresh,
    wipedAt: now,
    clientFingerprint,
    payload: cleanPayload,
    payloadKeys: freshKeys,
    lastWriteAt: now,
  };

  if (docs[0] && docs[0]._id) {
    await col.doc(docs[0]._id).set(tombstone);
  } else {
    await col.add(tombstone);
  }

  // 顺带清除该玩家在世界榜中的历史测试记录（失败仅 warn）
  let rankDeleted = 0;
  try {
    const rankCol = getRankingCollection();
    const rankRes = await rankCol.where({ userId }).limit(20).get();
    const rankDocs = (rankRes && Array.isArray(rankRes.data)) ? rankRes.data : [];
    for (const r of rankDocs) {
      if (r && r._id) {
        await rankCol.doc(r._id).remove();
        rankDeleted += 1;
      }
    }
  } catch (error) {
    console.warn('[save.wipe] clean rankings failed:', error && error.message);
  }

  return {
    userId,
    platform,
    wiped: true,
    wipeEpoch: nextEpoch,
    updatedAt: now,
    wipedAt: now,
    deletedCount: docs.length,
    rankDeleted,
  };
}

module.exports = {
  handlePull,
  handlePush,
  handleWipe,
};
