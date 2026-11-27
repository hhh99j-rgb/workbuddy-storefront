import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const files = readdirSync(new URL('.', import.meta.url)).filter((name) => /\.(html|js|css)$/.test(name));
const source = files.map((name) => readFileSync(new URL(name, import.meta.url), 'utf8')).join('\n');

assert.ok(files.includes('index.html'));
assert.ok(files.includes('store.js'));
assert.match(source, /演示店铺|演示购物车/);
assert.doesNotMatch(source, /sourceUrl|supplierName|sourceSku|procurementTasks|采购成本|供货成本|供应商/);
assert.doesNotMatch(source, /#admin|经营者后台|商品管理 · 批量上架/);
assert.match(source, /<button[^>]+data-orders[^>]*>演示订单<\/button>/);
assert.match(source, /data-show-orders/);

console.log('public demo bundle checks passed');
