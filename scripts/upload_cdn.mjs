#!/usr/bin/env node
/**
 * 《别捞水果》全局唯一 CDN 资源增量上传脚本（One-Game-One-CDN，腾讯云 COS / CloudBase 存储桶）
 *
 * 用法：
 *   node scripts/upload_cdn.mjs --dry-run   仅预检待上传清单（不上传）
 *   node scripts/upload_cdn.mjs             增量上传新增/改动文件并校验 HTTP 200
 *   node scripts/upload_cdn.mjs --force     全量强制重传
 *   node scripts/upload_cdn.mjs --prune     同步清理远端冗余文件
 *
 * 密钥查找顺序（均已 gitignore）：
 *   1. hot-pot/scripts/.cdn_secret
 *   2. ../game2D_huahua/scripts/.cdn_secret（工作室同云环境共用）
 *   3. ../xiaochu2/scripts/.cdn_secret
 *   4. 环境变量 TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const FORCE = process.argv.includes('--force');
const DRY_RUN = process.argv.includes('--dry-run');
const PRUNE = process.argv.includes('--prune');
const CONCURRENCY = Number(process.env.CDN_UPLOAD_CONCURRENCY || 5);
const MANIFEST_LOCAL = path.join(PROJECT_ROOT, 'scripts', '.cdn_manifest.json');

const BUCKET = '726f-rosa-env-d7grf78r5dbd37323-1414200063';
const BASE_URL = `https://${BUCKET}.tcb.qcloud.la`;
const FILE_PREFIX = 'hotpot_cdn';
const CDN_DIRS = ['cdn_assets'];
const IGNORE_FILES = new Set(['.DS_Store', 'Thumbs.db', 'game.js']);

function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([A-Z0-9_]+)\s*=\s*(.+?)$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  return out;
}

function loadSecret() {
  const candidates = [
    path.join(PROJECT_ROOT, 'scripts', '.cdn_secret'),
    path.join(PROJECT_ROOT, '..', 'game2D_huahua', 'scripts', '.cdn_secret'),
    path.join(PROJECT_ROOT, '..', 'xiaochu2', 'scripts', '.cdn_secret'),
    path.join(PROJECT_ROOT, '..', 'code_2', 'tools', '.cdn_secret'),
  ];
  const file = candidates.find((p) => fs.existsSync(p)) || '';
  const env = { ...(file ? readEnvFile(file) : {}), ...process.env };
  return {
    id: env.TENCENTCLOUD_SECRET_ID || '',
    key: env.TENCENTCLOUD_SECRET_KEY || '',
    region: env.TENCENTCLOUD_REGION || '',
    file,
  };
}

const secret = loadSecret();
let REGION = secret.region;

const sha1Hex = (input) => crypto.createHash('sha1').update(input).digest('hex');
const hmacSha1Hex = (key, input) => crypto.createHmac('sha1', key).update(input).digest('hex');
const encodePathname = (p) => p.split('/').map((seg) => encodeURIComponent(seg)).join('/');

function requestRaw({ method = 'GET', hostname, path: reqPath = '/', headers = {}, body = null, timeoutMs = 45000 }) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    const req = https.request(
      {
        hostname,
        path: reqPath,
        method,
        headers: {
          ...headers,
          ...(data ? { 'Content-Length': data.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ statusCode: res.statusCode || 0, body: Buffer.concat(chunks) }));
      },
    );
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timeout ${hostname}${reqPath}`)));
    if (data) req.write(data);
    req.end();
  });
}

function cosAuth(method, host, uri) {
  const now = Math.floor(Date.now() / 1000);
  const keyTime = `${now - 60};${now + 3600}`;
  const signKey = hmacSha1Hex(secret.key, keyTime);
  const httpString = `${method.toLowerCase()}\n${uri}\n\nhost=${host}\n`;
  const signature = hmacSha1Hex(signKey, `sha1\n${keyTime}\n${sha1Hex(httpString)}\n`);
  return [
    'q-sign-algorithm=sha1',
    `q-ak=${secret.id}`,
    `q-sign-time=${keyTime}`,
    `q-key-time=${keyTime}`,
    'q-header-list=host',
    'q-url-param-list=',
    `q-signature=${signature}`,
  ].join('&');
}

async function inferRegion() {
  if (REGION) return REGION;
  const host = 'service.cos.myqcloud.com';
  const res = await requestRaw({
    method: 'GET',
    hostname: host,
    path: '/',
    headers: { Host: host, Authorization: cosAuth('GET', host, '/') },
  });
  const text = res.body.toString('utf-8');
  const m = text.match(new RegExp(`<Name>${BUCKET.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</Name>[\\s\\S]*?<Location>([^<]+)</Location>`));
  if (!m) {
    throw new Error(`无法自动识别 COS 地域 (${res.statusCode}): ${text.slice(0, 200)}`);
  }
  REGION = m[1].trim();
  return REGION;
}

async function cosRequest(method, objectPath, body = null, headers = {}) {
  const host = `${BUCKET}.cos.${REGION}.myqcloud.com`;
  const uri = `/${encodePathname(objectPath)}`;
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await requestRaw({
        method,
        hostname: host,
        path: uri,
        headers: { Host: host, Authorization: cosAuth(method, host, uri), ...headers },
        body,
      });
      if (res.statusCode < 200 || (res.statusCode >= 300 && !(method === 'DELETE' && res.statusCode === 404))) {
        throw new Error(`${method} ${objectPath} -> HTTP ${res.statusCode}: ${res.body.toString('utf-8').slice(0, 200)}`);
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < 4) await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  throw lastErr;
}

function guessContentType(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.json') return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function scanLocalFiles() {
  const files = {};
  for (const dirRel of CDN_DIRS) {
    const absRoot = path.join(PROJECT_ROOT, dirRel);
    if (!fs.existsSync(absRoot)) continue;
    const walk = (cur) => {
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        if (IGNORE_FILES.has(ent.name) || ent.name.startsWith('.')) continue;
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) {
          walk(full);
        } else {
          const rel = path.relative(PROJECT_ROOT, full).split(path.sep).join('/');
          const buf = fs.readFileSync(full);
          files[rel] = { hash: sha1Hex(buf), size: buf.length, local: full };
        }
      }
    };
    walk(absRoot);
  }
  return files;
}

async function fetchRemoteManifest() {
  const url = new URL(`${BASE_URL}/${FILE_PREFIX}/manifest.json?_t=${Date.now()}`);
  try {
    const res = await requestRaw({ method: 'GET', hostname: url.hostname, path: url.pathname + url.search, timeoutMs: 12000 });
    if (res.statusCode !== 200) return null;
    const parsed = JSON.parse(res.body.toString('utf-8'));
    return parsed && parsed.files ? parsed : null;
  } catch {
    return null;
  }
}

async function verifyHttp200(remoteRel) {
  const url = new URL(`${BASE_URL}/${FILE_PREFIX}/${encodePathname(remoteRel)}?_t=${Date.now()}`);
  const res = await requestRaw({ method: 'HEAD', hostname: url.hostname, path: url.pathname + url.search, timeoutMs: 12000 });
  if (res.statusCode !== 200) {
    throw new Error(`CDN HTTP 校验失败 (${res.statusCode}): ${url.toString()}`);
  }
}

async function runPool(tasks, limit) {
  const errors = [];
  const active = new Set();
  for (const task of tasks) {
    const p = task().catch((e) => errors.push(e));
    active.add(p);
    p.finally(() => active.delete(p));
    if (active.size >= limit) await Promise.race(active);
  }
  await Promise.allSettled([...active]);
  return errors;
}

const fmtMB = (bytes) => `${(bytes / 1048576).toFixed(2)} MB`;

async function main() {
  const localFiles = scanLocalFiles();
  const localKeys = Object.keys(localFiles).sort();
  const totalBytes = localKeys.reduce((s, k) => s + localFiles[k].size, 0);

  const remote = await fetchRemoteManifest();
  const remoteFiles = remote?.files || {};
  const toUpload = [];
  for (const rel of localKeys) {
    if (FORCE || !remoteFiles[rel] || remoteFiles[rel].hash !== localFiles[rel].hash) {
      toUpload.push(rel);
    }
  }
  const toPrune = PRUNE ? Object.keys(remoteFiles).filter((k) => !localFiles[k]) : [];

  console.log(`=== 《别捞水果》CDN 增量同步 (${FILE_PREFIX}) ===`);
  console.log(`  本地文件: ${localKeys.length} 个 (${fmtMB(totalBytes)}) | 远端清单版本: v${remote?.version || 0}`);
  console.log(`  待上传  : ${toUpload.length} 个 (${fmtMB(toUpload.reduce((s, k) => s + localFiles[k].size, 0))})${PRUNE ? ` | 待清理: ${toPrune.length}` : ''}`);

  if (DRY_RUN) {
    for (const rel of toUpload.slice(0, 30)) {
      console.log(`  [DRY-RUN] + ${rel} (${(localFiles[rel].size / 1024).toFixed(1)} KB)`);
    }
    if (toUpload.length > 30) console.log(`  ... 及其他 ${toUpload.length - 30} 个文件`);
    return;
  }

  if (toUpload.length === 0 && toPrune.length === 0) {
    console.log('✅ 云端资源已是最新，无需上传。');
    if (localKeys.length > 0) {
      await verifyHttp200('manifest.json');
      console.log(`✅ CDN manifest.json HTTP 200 验活通过 (${BASE_URL}/${FILE_PREFIX}/manifest.json)`);
    }
    return;
  }

  if (!secret.id || !secret.key) {
    throw new Error('缺少腾讯云 COS 密钥：请配置 hot-pot/scripts/.cdn_secret 或环境变量 TENCENTCLOUD_SECRET_ID / KEY');
  }
  await inferRegion();

  let uploaded = 0;
  const uploadErrors = await runPool(
    toUpload.map((rel) => async () => {
      const info = localFiles[rel];
      const objectPath = `${FILE_PREFIX}/${rel}`;
      await cosRequest('PUT', objectPath, fs.readFileSync(info.local), {
        'Content-Type': guessContentType(rel),
        'Cache-Control': 'public, max-age=31536000',
      });
      uploaded += 1;
      if (uploaded % 10 === 0 || uploaded === toUpload.length) {
        console.log(`  ↑ 上传进度: ${uploaded}/${toUpload.length}`);
      }
    }),
    CONCURRENCY,
  );
  if (uploadErrors.length > 0) {
    throw new Error(`上传失败 ${uploadErrors.length} 个文件，首个错误: ${uploadErrors[0]?.message}`);
  }

  if (toPrune.length > 0) {
    await runPool(
      toPrune.map((rel) => () => cosRequest('DELETE', `${FILE_PREFIX}/${rel}`)),
      CONCURRENCY,
    );
  }

  const nextManifest = {
    version: (remote?.version || 0) + 1,
    updated: new Date().toISOString(),
    files: Object.fromEntries(
      localKeys.map((k) => [k, { hash: localFiles[k].hash, size: localFiles[k].size }]),
    ),
  };
  const manifestText = `${JSON.stringify(nextManifest, null, 2)}\n`;
  await cosRequest('PUT', `${FILE_PREFIX}/manifest.json`, Buffer.from(manifestText, 'utf-8'), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  fs.writeFileSync(MANIFEST_LOCAL, manifestText, 'utf-8');

  await verifyHttp200('manifest.json');
  if (toUpload.length > 0) {
    await verifyHttp200(toUpload[0]);
  }
  console.log(`✅ CDN 上传完成！manifest v${nextManifest.version} (${localKeys.length} 文件) HTTP 200 验活通过。`);
}

main().catch((err) => {
  console.error('❌ CDN 上传失败:', err?.message || err);
  process.exit(1);
});
