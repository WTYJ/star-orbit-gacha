#!/usr/bin/env node
/**
 * 离线校验所有内置游戏卡包 JSON 的结构完整性与关键业务不变量（零外部 /tmp 依赖）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gamesDir = path.join(rootDir, 'src', 'presets', 'games');
const files = [
  'genshin.json',
  'wuwa.json',
  'hsr.json',
  'zzz.json',
  'arknights.json',
  'endfield.json',
  'silverpalace.json',
  'nte.json',
];

let failed = false;

for (const file of files) {
  const fullPath = path.join(gamesDir, file);
  const pack = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const issues = [];
  const itemIds = new Set(pack.items.map((i) => i.id));
  const curIds = new Set(pack.currencies.map((c) => c.id));

  if (itemIds.size !== pack.items.length) issues.push('items 存在重复 ID');
  if (!pack.pools.some((p) => p.id === pack.defaultPoolId)) issues.push('defaultPoolId 不存在');
  if (!curIds.has(pack.pricing?.currencyId)) issues.push('pricing.currencyId 不存在');

  for (const pool of pack.pools) {
    const rateSum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
    if (Math.abs(rateSum - 1) > 1e-5) issues.push(`${pool.id}: baseRates 和为 ${rateSum}`);
    const pSet = new Set(pool.itemIds);
    if (pSet.size !== pool.itemIds.length) issues.push(`${pool.id}: itemIds 含重复项`);
    for (const id of pool.itemIds) {
      if (!itemIds.has(id)) issues.push(`${pool.id}: 未知 itemId ${id}`);
    }
    for (const wid of Object.keys(pool.itemWeights || {})) {
      if (!pSet.has(wid)) issues.push(`${pool.id}: 孤儿 itemWeights ${wid}`);
    }
    for (const cid of [...Object.keys(pool.cost.single || {}), ...Object.keys(pool.cost.ten || {})]) {
      if (!curIds.has(cid)) issues.push(`${pool.id}: cost 引用未知货币 ${cid}`);
    }
    for (const r of pool.rewardRules || []) {
      for (const cid of Object.keys(r.give || {})) {
        if (!curIds.has(cid)) issues.push(`${pool.id}: rewardRule ${r.id} 引用未知货币 ${cid}`);
      }
    }
  }

  const missingImg = pack.items.filter((i) => !i.imageUrl).length;
  const status = issues.length ? 'FAIL' : 'OK';
  console.log(
    `[${status}] ${file.padEnd(15)} | pools=${String(pack.pools.length).padStart(2)} | items=${String(pack.items.length).padStart(3)} | missingImg=${missingImg}`,
  );
  for (const msg of issues) console.error(`   - ${msg}`);
  if (issues.length) failed = true;
}

if (failed) process.exit(1);
