export function calculateProfit({ cost, price }) {
  const profit = Number((price - cost).toFixed(2));
  return { profit, margin: price ? Number(((profit / price) * 100).toFixed(1)) : 0 };
}

export function suggestRetailPrice(cost, targetMargin = 40) {
  const amount = Number(cost);
  const margin = Number(targetMargin);
  if (!(amount > 0) || !(margin >= 0 && margin < 100)) return 0;
  return Number((amount / (1 - margin / 100)).toFixed(2));
}

export function applyListingDefaults(products, defaults = {}) {
  const margin = Number(defaults.targetMargin ?? 40);
  return products.map((product) => {
    const next = { ...product };
    const provenance = { ...(product.fieldSources || {}) };
    if (defaults.category) { next.category = String(defaults.category).trim(); provenance.category = '批次默认'; }
    if (Number(defaults.cost) > 0) {
      next.cost = Number(defaults.cost);
      next.price = suggestRetailPrice(next.cost, margin);
      provenance.cost = '批次默认，待核实';
      provenance.price = `按 ${margin}% 毛利计算`;
    }
    if (Number(defaults.stock) > 0) { next.stock = Math.trunc(Number(defaults.stock)); provenance.stock = '批次默认，待核实'; }
    if (Number(defaults.moq) > 0) { next.moq = Math.trunc(Number(defaults.moq)); provenance.moq = '批次默认，待核实'; }
    if (defaults.procurementStatus) next.procurementStatus = defaults.procurementStatus;
    if (defaults.privacyShipping === true) next.privacyShipping = true;
    next.fieldSources = provenance;
    next.listingConfirmed = false;
    next.status = next.status || '待补充';
    return next;
  });
}

export function listingChecklist(product) {
  const checks = [
    ['标题', Boolean(String(product.name || '').trim() && !/^1688 商品 \d+$/.test(product.name))],
    ['分类', Boolean(product.category && !['待选择分类', '待分类'].includes(product.category))],
    ['成本', Number(product.cost) > 0], ['售价', Number(product.price) > Number(product.cost || 0)],
    ['库存', Number(product.stock) > 0], ['主图', Boolean(product.image)],
    ['供应商', Boolean(String(product.supplierName || '').trim())], ['SKU', Boolean(String(product.sourceSku || '').trim())],
    ['代发资格', product.procurementStatus === '可代发'], ['密文面单', product.privacyShipping === true],
  ];
  return { complete: checks.filter(([, ok]) => ok).length, total: checks.length, missing: checks.filter(([, ok]) => !ok).map(([name]) => name) };
}

export function generateSeoMetadata(name, category = '', description = '') {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  const title = [clean, category && !clean.includes(category) ? category : '', '精选好物'].filter(Boolean).join('｜').slice(0, 60);
  const summary = String(description || '').replace(/\s+/g, ' ').trim();
  const metaDescription = (summary || `${clean}${category ? `，${category}精选` : ''}。规格、材质与适用场景请以商品详情为准。`).slice(0, 120);
  const keywords = [...new Set(`${clean} ${category}`.split(/[\s，,、|｜]+/).filter((word) => word.length > 1))].slice(0, 8);
  return { seoTitle: title, metaDescription, keywords };
}

export function productProfitSummary(product) {
  if (!(Number(product.price) > 0)) return { status: '待设置售价', profit: null, margin: null };
  return { status: '已计算', ...calculateProfit(product) };
}

export function previewBatchPriceChange(items, change) {
  const nextPrice = (item) => {
    if (change.type === 'add') return item.price + Number(change.value);
    if (change.type === 'discount') return Number((item.price * Number(change.value)).toFixed(2));
    if (change.type === 'margin') return Number((item.cost / (1 - Number(change.value) / 100)).toFixed(2));
    return item.price;
  };
  return { changed: items.length, items: items.map((item) => ({ ...item, price: nextPrice(item) })) };
}

export function nextOrderStatus(status) {
  return ({ '待处理': '采购中', '采购中': '待发货', '待发货': '已发货', '已发货': '已发货' })[status] || status;
}

export function recordOrderFulfillment(order, update, at = new Date().toLocaleString('zh-CN', { hour12: false })) {
  if (update.status === '已发货' && !String(update.trackingNo || '').trim()) return { changed: false, error: '发货前请填写物流单号', order };
  const trackingNo = String(update.trackingNo || '').trim();
  const changed = order.status !== update.status || (update.status === '已发货' && trackingNo !== String(order.trackingNo || ''));
  if (!changed) return { changed: false, order };
  const event = { status: update.status, at, source: '店主手动更新（本机记录）' };
  if (update.status === '已发货' && trackingNo) event.trackingNo = trackingNo;
  return {
    changed: true,
    order: {
      ...order,
      status: update.status,
      ...(update.status === '已发货' ? { trackingNo } : {}),
      timeline: [...(Array.isArray(order.timeline) ? order.timeline : []), event],
    },
  };
}

export function publicProduct(product) {
  const { id, name, category, description = '', price, stock, image, video = '' } = product;
  return { id, name, category, description, price, stock, image, video };
}

export function isPublicProduct(product) {
  return product.status === '已上架' || product.status === '公测展示';
}

export function unpublishProducts(products, selectedIds) {
  const selected = new Set(selectedIds || []);
  const unpublished = products.filter((product) => selected.has(product.id) && isPublicProduct(product));
  const unpublishedIds = new Set(unpublished.map((product) => product.id));
  return {
    products: products.map((product) => unpublishedIds.has(product.id) ? { ...product, status: '已下架' } : product),
    unpublished,
  };
}

export function removeDraftProducts(products, selectedIds) {
  const selected = new Set(selectedIds || []);
  const removed = products.filter((product) => selected.has(product.id) && product.status === '待完善');
  const removedIds = new Set(removed.map((product) => product.id));
  return { products: products.filter((product) => !removedIds.has(product.id)), removed };
}

export function procurementReadiness(product, quantity = 1) {
  const blockers = [];
  if (product.procurementDemo) blockers.push('请替换并人工核验演示货源');
  if (product.procurementStatus !== '可代发') blockers.push('商品尚未核验为可代发');
  if (!is1688ProductUrl(product.sourceUrl || '')) blockers.push('请关联有效的 1688 商品链接');
  if (!String(product.supplierName || '').trim()) blockers.push('请填写供应商名称');
  if (!String(product.sourceSku || '').trim()) blockers.push('请填写供货 SKU');
  const moq = Math.max(1, Math.trunc(Number(product.moq) || 1));
  if (Math.max(1, Math.trunc(Number(quantity) || 1)) < moq) blockers.push(`采购数量未达到起批量 ${moq}`);
  return { ready: blockers.length === 0, blockers };
}

export function createProcurementTask(order, product, quantity = 1, createdAt = '刚刚') {
  const amount = Math.max(1, Math.trunc(Number(quantity) || 1));
  const readiness = procurementReadiness(product, amount);
  if (!readiness.ready) return { blocked: true, blockers: readiness.blockers, task: null };
  const procurementAmount = Number((Number(product.cost) * amount).toFixed(2));
  const customerAmount = Number(order.amount || 0);
  return {
    blocked: false,
    blockers: [],
    task: {
      id: `PROC-${order.id}`,
      customerOrderId: order.id,
      productId: product.id,
      productName: product.name,
      supplierName: product.supplierName.trim(),
      sourceSku: product.sourceSku.trim(),
      quantity: amount,
      procurementAmount,
      customerAmount,
      expectedProfit: Number((customerAmount - procurementAmount).toFixed(2)),
      status: '待连接 1688',
      createdAt,
    },
  };
}

export function record1688PendingPayment(task, details, recordedAt = new Date().toLocaleString('zh-CN', { hour12: false })) {
  const orderId = String(details?.orderId || '').trim();
  const cashierUrl = String(details?.cashierUrl || '').trim();
  const amount = Number(details?.amount);
  const errors = [];
  if (!/^\d{10,}$/.test(orderId)) errors.push('请填写有效的 1688 订单号');
  if (!(amount >= 0)) errors.push('请填写有效的待付金额');
  if (cashierUrl && !/^https:\/\/(?:[\w-]+\.)*1688\.com\//i.test(cashierUrl)) errors.push('收银台链接必须来自 1688');
  if (errors.length) return { ok: false, errors, task };
  return {
    ok: true,
    errors: [],
    task: {
      ...task,
      status: '1688 待付款（人工决定）',
      externalOrderId: orderId,
      externalAmount: amount,
      cashierUrl,
      externalOrderRecordedAt: recordedAt,
    },
  };
}

export function cartSummary(lines) {
  const count = lines.reduce((total, line) => total + line.quantity, 0);
  const total = Number(lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0).toFixed(2));
  return { count, total };
}

export function adjustQuantity(current, direction) {
  const delta = direction === '+' ? 1 : direction === '-' ? -1 : 0;
  return Math.max(1, Math.trunc(Number(current) || 1) + delta);
}

export function lookupCustomerOrder(orders, orderId, phone) {
  const normalizedId = String(orderId || '').trim().toLowerCase();
  const normalizedPhone = String(phone || '').replace(/\D/g, '').slice(-4);
  if (!normalizedId || !normalizedPhone) return null;
  return orders.find((order) => String(order.id).toLowerCase() === normalizedId && String(order.phoneLast4 || '') === normalizedPhone) || null;
}

export function fulfillmentProgress(status) {
  const labels = ['订单已提交', '店主确认货源', '准备发出', '已发货'];
  const current = ({ '待处理': 1, '采购中': 2, '待发货': 3, '已发货': 4, '已完成': 4 })[status] || 1;
  return { current, labels };
}

export function get1688SearchUrl(keyword) {
  return `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeURIComponent(String(keyword || '').trim())}`;
}

export function is1688Url(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && (url.hostname === '1688.com' || url.hostname.endsWith('.1688.com')); }
  catch { return false; }
}

export function canonical1688OfferUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !(url.hostname === '1688.com' || url.hostname.endsWith('.1688.com'))) return '';
    const offerId = url.pathname.match(/\/offer\/(\d+)(?:\.html)?/i)?.[1];
    return offerId ? `https://detail.1688.com/offer/${offerId}.html` : '';
  } catch { return ''; }
}

function is1688ProductUrl(value) {
  if (!is1688Url(value)) return false;
  try { return /\/offer\/[^/?#]+/i.test(new URL(value).pathname); }
  catch { return false; }
}

function sourceLinkKey(value) {
  try {
    const url = new URL(value);
    const offer = url.pathname.match(/\/offer\/([^/]+)/i)?.[1];
    return offer ? `offer:${offer.replace(/\.html?$/i, '').toLowerCase()}` : `${url.hostname.toLowerCase()}${url.pathname.replace(/\/$/, '')}`;
  } catch { return String(value).trim().toLowerCase(); }
}

export function parse1688Links(input, existingUrls = []) {
  const accepted = [];
  const duplicates = [];
  const invalid = [];
  const seen = new Set(existingUrls.filter(is1688ProductUrl).map(sourceLinkKey));
  for (const raw of String(input || '').split(/\r?\n/)) {
    const value = raw.trim();
    if (!value) continue;
    if (!is1688ProductUrl(value)) { invalid.push(value); continue; }
    const key = sourceLinkKey(value);
    if (seen.has(key)) { duplicates.push(value); continue; }
    seen.add(key);
    accepted.push(value);
  }
  return { accepted, duplicates, invalid };
}

export function parse1688ProductText(input) {
  const text = String(input || '').replace(/\r/g, '').trim();
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const sourceUrl = (text.match(/https:\/\/(?:[\w-]+\.)*1688\.com\/offer\/[^\s"'<>]+/i)?.[0] || '').replace(/[),，。]+$/, '');
  const title = lines.find((line) => !/^https?:\/\//i.test(line)
    && !/登录|安全验证|参数错误|访问受限|滑动验证|验证码|阿里巴巴 中国-全球领先的网上贸易市场/i.test(line)
    && !/^(?:¥|￥|起批量|供应商|店铺名称|颜色分类|价格|所在地|已售)[:：\s]/i.test(line)
    && line.length >= 6 && line.length <= 120) || '';
  const priceText = text.match(/(?:¥|￥)\s*(\d+(?:\.\d{1,2})?)(?:\s*(?:-|~|至)\s*(?:¥|￥)?\s*(\d+(?:\.\d{1,2})?))?/);
  const priceRange = priceText ? [...new Set([Number(priceText[1]), ...(priceText[2] ? [Number(priceText[2])] : [])])] : [];
  const moqText = text.match(/(?:(?:起批量|起订量|最小起订量)\s*[:：]?\s*(\d+)|(\d+)\s*(?:件|个|套|箱|包)\s*起批)/);
  const supplierName = text.match(/(?:供应商|店铺名称|商家名称)\s*[:：]\s*([^\n，,;；]+)/)?.[1]?.trim() || '';
  const skuLines = lines.filter((line) => /(?:颜色|规格|尺寸|型号|款式|SKU)\s*(?:分类)?\s*[:：]/i.test(line));
  const images = [...new Set(text.match(/https:\/\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi) || [])];
  const descriptionLines = lines.filter((line) => !/^https?:\/\//i.test(line) && line !== title
    && !/(?:¥|￥)\s*\d|\d+\s*(?:件|个|套|箱|包)\s*起批|起批量|起订量|最小起订量|供应商|店铺名称|商家名称|颜色分类|规格\s*[:：]|尺寸\s*[:：]|SKU\s*[:：]/i.test(line)
    && !/登录|安全验证|参数错误|访问受限|滑动验证|验证码/i.test(line));
  const description = descriptionLines.filter((line) => /(?:材质|功能|特点|适用|用途|清洁|尺寸|包装|说明|描述|产品)/.test(line)).join(' ').slice(0, 500);
  const fieldSources = {};
  if (sourceUrl) fieldSources.sourceUrl = '复制的1688页面文字，待打开核对';
  if (title) fieldSources.name = '复制的1688页面文字，待核对';
  if (priceRange.length) fieldSources.sourcePriceRange = '复制的页面报价，仅供采购成本核对';
  if (moqText) fieldSources.moq = '复制的1688页面文字，待核对';
  if (supplierName) fieldSources.supplierName = '复制的1688页面文字，待核对';
  if (skuLines.length) fieldSources.sourceSku = '复制的规格文字，需选择具体SKU';
  if (images.length) fieldSources.image = '供应商商品图（复制页面素材）';
  if (description) fieldSources.description = '复制的1688页面文字，待核对';
  return {
    name: title,
    description,
    sourceUrl: is1688ProductUrl(sourceUrl) ? sourceUrl : '',
    priceRange,
    moq: moqText ? Number(moqText[1] || moqText[2]) : null,
    supplierName,
    sourceSku: skuLines.join('；'),
    images,
    procurementStatus: '未核验',
    privacyShipping: false,
    fieldSources,
    needsVerification: [!title && '商品名称', !supplierName && '供应商', !skuLines.length && 'SKU', '供货成本', '顾客售价', '库存', '代发资格', '密文面单'].filter(Boolean),
  };
}

export function generateListingDraft(sourceUrl) {
  const normalizedUrl = canonical1688OfferUrl(sourceUrl) || String(sourceUrl || '').trim();
  const name = '';
  const autoFilled = normalizedUrl ? ['货源链接'] : [];
  return {
    name, category: '待选择分类', source: '1688 链接导入', sourceUrl: normalizedUrl,
    description: '', supplierName: '', sourceSku: '', moq: 0, procurementStatus: '未核验', privacyShipping: false,
    cost: 0, price: 0, stock: 0, image: '', listingConfirmed: false,
    ...(name && !/^1688 商品 \d+$/.test(name) ? generateSeoMetadata(name, '') : { seoTitle: '', metaDescription: '', keywords: [] }),
    autoFilled,
    needsVerification: ['商品名称', '商品分类', '供货成本', '顾客售价', '可售库存', '商品图片', '供应商名称', '供货 SKU', '代发资格', '密文面单兼容性'],
  };
}

// These are read-only snapshots from the two supplier pages successfully used in this project.
// Unknown links deliberately remain incomplete: the browser must never invent supplier facts.
const known1688Snapshots = {
  '923790348029': {
    name: '不锈钢木柄粉篱漏勺', category: '厨房用具',
    description: '不锈钢材质，木柄握持，适合捞面、烫菜与沥水。请选择款式与尺寸；店铺会在处理订单时再次确认货源。',
    image: './docs/assets/sourced/stainless-steel-strainer-main.jpg', supplierName: '潮州市兴倍家家居用品有限公司',
    sourceSku: 'B款直身原木柄：12cm、14cm、16cm、18cm、20cm；A款斜身红色木柄（加固）：12cm、14cm、16cm、18cm',
    moq: 2, cost: 5.8, price: 12.9, stock: 20,
    autoFilled: ['商品名称', '商品分类', '商品介绍', '主图', '供应商', 'SKU 规格', '页面成本快照', '起批量', '建议售价', '店铺可接单库存'],
    needsVerification: [],
  },
  '1019633916358': {
    name: '封闭保暖猫狗窝', category: '宠物用品',
    description: '棉质封闭式宠物窝，适合冬季与四季日常使用。下单前请选择颜色和适用尺寸；店铺会在处理订单时再次确认供货。',
    image: './docs/assets/sourced/cat-dog-house-main.jpg', supplierName: '星球(菏泽)宠物用品有限公司',
    sourceSku: '棕色小熊房子窝、灰色长耳朵房子窝、绿色恐龙房子窝；S码、M码、L码',
    moq: 1, cost: 14, price: 29.9, stock: 12,
    autoFilled: ['商品名称', '商品分类', '商品介绍', '主图', '供应商', 'SKU 规格', '页面成本快照', '起批量', '建议售价', '店铺可接单库存'],
    needsVerification: [],
  },
  '1099423184127': {
    name: '厚底加绒保暖棉拖鞋', category: '居家日用',
    description: '厚底加绒棉拖鞋，适合秋冬室内家居穿着。下单前请选择适用尺码；店铺会在处理订单时再次确认供货。',
    image: './docs/assets/sourced/winter-slippers-main.jpg', supplierName: '义乌市元气家居用品有限公司',
    sourceSku: '【3.0升级加厚/踩屎感拖鞋/款式随机】36—37（适合35—36）、38—39（适合37—38）、40—41（适合39—40）',
    moq: 1, cost: 5.01, price: 8.35, stock: 20,
    autoFilled: ['商品名称', '商品分类', '商品介绍', '供应商', 'SKU 规格', '页面成本快照', '起批量', '建议售价', '店铺可接单库存'],
    needsVerification: [],
  },
};

export function createSmartListingDraft(sourceUrl) {
  const canonicalUrl = canonical1688OfferUrl(sourceUrl) || String(sourceUrl || '').trim();
  const base = generateListingDraft(canonicalUrl);
  const offerId = canonicalUrl.match(/\/offer\/(\d+)/i)?.[1];
  const snapshot = offerId && known1688Snapshots[offerId];
  if (!snapshot) return { ...base, status: '待补充', sourceReadStatus: '未读取：该链接暂无本机页面快照，请粘贴商品页文字或人工补充。' };
  const seo = generateSeoMetadata(snapshot.name, snapshot.category, snapshot.description);
  return {
    ...base, ...snapshot, ...seo, status: '待核验', source: '1688 链接自动预填（页面快照）', sourcePriceRange: [snapshot.cost],
    procurementStatus: '未核验', privacyShipping: false, listingConfirmed: false,
    fieldSources: {
      name: '已读取的页面快照', category: '按商品内容自动分类', description: '已读取的页面快照', image: '已保存的供应商主图',
      supplierName: '已读取的页面快照', sourceSku: '已读取的页面快照', moq: '已读取的页面快照',
      cost: '页面成本快照，采购前需核对', price: '按当前利润规则生成', stock: '店铺可接单上限，需核对供应商库存',
    },
    sourceReadStatus: '主图、商品名、规格、原价格、自动售价、可接单库存已齐全，直接上架。',
  };
}

export function extractProductImage(html) {
  const source = String(html || '');
  const metas = source.match(/<meta\b[^>]*>/gi) || [];
  const tag = metas.find((item) => /(?:property|name)\s*=\s*['"](?:og:image|twitter:image)['"]/i.test(item));
  if (!tag) return '';
  const value = tag.match(/content\s*=\s*(['"])(.*?)\1/i)?.[2]?.trim() || '';
  if (!value || /^data:/i.test(value)) return '';
  try {
    const image = new URL(value, 'https://detail.1688.com');
    return image.protocol === 'https:' ? image.href : '';
  } catch { return ''; }
}

export function extractProductImages(html) {
  const source = String(html || '');
  const values = [];
  const metas = source.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metas) {
    if (!/(?:property|name)\s*=\s*['"](?:og:image|twitter:image)['"]/i.test(tag)) continue;
    const value = tag.match(/content\s*=\s*(['"])(.*?)\1/i)?.[2]?.trim();
    if (value) values.push(value);
  }
  const imageTags = source.match(/<(?:img|source)\b[^>]*>/gi) || [];
  for (const tag of imageTags) {
    if (/avatar|icon|logo|qrcode|sprite|\.svg(?:[?#]|$)/i.test(tag)) continue;
    const value = tag.match(/(?:src|data-src|data-lazy-src)\s*=\s*(['"])(.*?)\1/i)?.[2]?.trim();
    if (value) values.push(value);
    const srcset = tag.match(/srcset\s*=\s*(['"])(.*?)\1/i)?.[2] || '';
    if (srcset) values.push(...srcset.split(',').map((part) => part.trim().split(/\s+/)[0]));
  }
  return [...new Set(values.map((value) => {
    try {
      const url = new URL(value, 'https://detail.1688.com');
      return url.protocol === 'https:' ? url.href : '';
    } catch { return ''; }
  }).filter(Boolean))].slice(0, 20);
}

export function extract1688ProductInfo(html) {
  const source = String(html || '');
  const metaValue = (key) => {
    const metas = source.match(/<meta\b[^>]*>/gi) || [];
    const tag = metas.find((item) => new RegExp(`(?:property|name)\\s*=\\s*['\"](?:${key})['\"]`, 'i').test(item));
    return tag?.match(/content\s*=\s*(['"])(.*?)\1/i)?.[2]?.trim() || '';
  };
  const title = metaValue('og:title') || source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/<[^>]*>/g, '').trim() || '';
  const description = metaValue('og:description|description');
  const name = title.replace(/\s*[-_|]\s*阿里巴巴.*$/i, '').trim();
  const images = extractProductImages(source);
  return { name, image: extractProductImage(source) || images[0] || '', images, description };
}

function missingListingDetails(product) {
  if (product.status === '已上架') return ['已上架'];
  const missing = [];
  if (!String(product.name || '').trim() || /^未填写商品名称$|^待完善商品(?:\s*\d+)?$/.test(String(product.name || '').trim())) missing.push('商品名称');
  if (!String(product.category || '').trim() || ['待分类', '待确认分类'].includes(String(product.category || '').trim())) missing.push('商品分类');
  if (!(Number(product.cost) > 0)) missing.push('供货成本');
  if (!(Number(product.price) > 0)) missing.push('顾客售价');
  else if (Number(product.cost) > 0 && Number(product.price) <= Number(product.cost)) missing.push('顾客售价需高于供货成本');
  if (!(Number(product.stock) > 0)) missing.push('可售库存');
  try {
    if (!product.image || (!/^https:\/\//i.test(product.image) && !/^\.\/docs\/assets\/sourced\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(product.image) && !/^data:image\/(?:png|jpeg|webp);base64,/i.test(product.image))) missing.push('商品图片');
  } catch { missing.push('商品图片'); }
  if (product.listingConfirmed !== true) missing.push('确认商品信息');
  return missing;
}

export function previewBatchPublish(products, selectedIds) {
  const selected = new Set(selectedIds || []);
  const ready = [];
  const blocked = [];
  for (const product of products.filter((item) => selected.has(item.id))) {
    const missing = missingListingDetails(product);
    if (missing.length) blocked.push({ product, missing });
    else ready.push(product);
  }
  return { ready, blocked };
}

export function publishBatchProducts(products, selectedIds) {
  const preview = previewBatchPublish(products, selectedIds);
  const readyIds = new Set(preview.ready.map((product) => product.id));
  return {
    products: products.map((product) => readyIds.has(product.id) ? { ...product, status: '已上架', channelStatus: { ...(product.channelStatus || {}), storefront: '已发布', external: product.channelStatus?.external || '未连接' } } : product),
    published: preview.ready,
    blocked: preview.blocked,
  };
}

export function previewBetaPublish(products, selectedIds) {
  const selected = new Set(selectedIds || []);
  const ready = [];
  const blocked = [];
  for (const product of products.filter((item) => selected.has(item.id))) {
    const missing = [];
    if (!String(product.name || '').trim()) missing.push('商品名称');
    if (!String(product.category || '').trim() || ['待分类', '待选择分类'].includes(product.category)) missing.push('商品分类');
    if (!String(product.image || '').trim()) missing.push('商品主图');
    if (missing.length) blocked.push({ product, missing }); else ready.push(product);
  }
  return { ready, blocked };
}

export function publishBetaProducts(products, selectedIds) {
  const preview = previewBetaPublish(products, selectedIds);
  const readyIds = new Set(preview.ready.map((product) => product.id));
  return {
    products: products.map((product) => readyIds.has(product.id) ? {
      ...product, cost: Number(product.cost) || 0, price: Number(product.price) || 0, stock: Number(product.stock) || 0, status: '公测展示', betaListing: true,
      channelStatus: { ...(product.channelStatus || {}), storefront: '公测展示', external: product.channelStatus?.external || '未连接' },
    } : product),
    published: preview.ready,
    blocked: preview.blocked,
  };
}

const baseProducts = [
  { id: 'p1', name: '云朵洗脸巾 80 抽', category: '居家日用', cost: 8.8, price: 19.9, stock: 120, status: '已上架', source: '1688 已收藏', sourceUrl: 'https://detail.1688.com/offer/900001.html', supplierName: '演示供应商（需替换）', sourceSku: 'DEMO-TOWEL-80', moq: 1, procurementStatus: '可代发', privacyShipping: true, procurementDemo: true, image: 'https://images.unsplash.com/photo-1583947582886-f40ec95dd752?auto=format&fit=crop&w=900&q=80' },
  { id: 'p2', name: '便携保温随行杯', category: '日用好物', cost: 22, price: 49, stock: 48, status: '已上架', source: '1688 已收藏', sourceUrl: 'https://detail.1688.com/offer/900002.html', supplierName: '演示供应商（需替换）', sourceSku: 'DEMO-CUP-480', moq: 1, procurementStatus: '可代发', privacyShipping: true, procurementDemo: true, image: 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=80' },
  { id: 'p3', name: '小鹿夜灯', category: '家居摆件', cost: 16.5, price: 35.9, stock: 32, status: '待完善', source: '1688 待确认', image: 'https://images.unsplash.com/photo-1540932239986-30128078f3c5?auto=format&fit=crop&w=900&q=80' },
  { id: 'p4', name: '宠物外出饮水瓶', category: '宠物用品', cost: 11.5, price: 29.9, stock: 75, status: '已上架', source: '1688 已收藏', image: 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?auto=format&fit=crop&w=900&q=80' },
];
const baseOrders = [
  { id: 'WB-240103', buyer: '林女士', item: '云朵洗脸巾 80 抽', amount: 19.9, status: '待处理', time: '今天 10:24' },
  { id: 'WB-240102', buyer: '周先生', item: '便携保温随行杯', amount: 49, status: '采购中', time: '今天 09:18' },
  { id: 'WB-240101', buyer: '顾女士', item: '宠物外出饮水瓶', amount: 29.9, status: '待发货', time: '昨天 18:42' },
];

const browser = typeof window !== 'undefined' && typeof localStorage !== 'undefined';
const read = (key, fallback) => browser ? JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)) : fallback;
const hydrateProducts = (products) => products.map((product) => {
  const template = baseProducts.find((item) => item.id === product.id);
  if (!template) return product;
  const patch = {};
  ['sourceUrl', 'supplierName', 'sourceSku', 'moq', 'procurementStatus', 'privacyShipping', 'procurementDemo'].forEach((field) => {
    if (product[field] === undefined && template[field] !== undefined) patch[field] = template[field];
  });
  return { ...product, ...patch };
});
const state = { products: hydrateProducts(read('wb-products', baseProducts)), orders: read('wb-orders', baseOrders), procurementTasks: read('wb-procurement-tasks', []), cart: read('wb-cart', []), active: 'home', selected: null, selectedProducts: [], sourceImportPreview: null, sourcingLinks: '', pastedProductText: '', pastedProductPreview: null, batchDefaults: { category: '', cost: '', targetMargin: 40, stock: '', moq: 1 }, batch: null, productFilter: '全部', shopCategory: '全部', shopSearch: '', orderLookup: null, lastOrderLookup: null };
const save = () => { if (browser) { localStorage.setItem('wb-products', JSON.stringify(state.products)); localStorage.setItem('wb-orders', JSON.stringify(state.orders)); localStorage.setItem('wb-procurement-tasks', JSON.stringify(state.procurementTasks)); localStorage.setItem('wb-cart', JSON.stringify(state.cart)); } };
const money = (value) => `¥${Number(value).toFixed(2)}`;
const esc = (value) => String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

function stat(label, value, detail, tone = '') { return `<article class="stat ${tone}"><span>${label}</span><strong>${value}</strong><small>${detail}</small></article>`; }
function productCard(p) { const m = calculateProfit(p); const image = p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}">` : '<div class="image-placeholder">待补商品图</div>'; return `<article class="product-card">${image}<div class="product-copy"><div class="row"><span class="tag ${p.status === '已上架' ? 'green' : p.status === '已下架' ? 'blue' : 'amber'}">${p.status}</span><div class="card-actions"><button class="icon" data-action="edit" data-id="${esc(p.id)}" title="编辑商品">编辑</button>${p.status === '已上架' ? `<button class="unpublish-action" data-action="unpublish" data-id="${esc(p.id)}">下架</button>` : ''}</div></div><h3>${esc(p.name)}</h3><p>${esc(p.category)} · ${esc(p.source)}</p><div class="price-row"><strong>${p.price > 0 ? money(p.price) : '待定价'}</strong><span>成本 ${money(p.cost)}</span></div><div class="profit">预计每单赚 <b>${money(m.profit)}</b><em>${m.margin}% 毛利</em></div></div></article>`; }

function renderHome() {
  const liveProducts = state.products.filter((p) => p.status === '已上架');
  const live = liveProducts.length;
  const pendingOrders = state.orders.filter((order) => order.status === '待处理').length;
  const low = liveProducts.filter((product) => calculateProfit(product).margin < 40).length;
  const alerts = [
    pendingOrders ? `<button class="task" data-nav="orders"><span class="task-icon amber">${pendingOrders}</span><div><b>有 ${pendingOrders} 个新订单等待确认</b><p>确认后再向货源采购，避免误下单。</p></div><span>></span></button>` : '',
    low ? `<button class="task" data-nav="products"><span class="task-icon rose">!</span><div><b>${low} 件商品利润偏低</b><p>售价可以再调高一点。</p></div><span>></span></button>` : '',
    `<button class="task" data-nav="find"><span class="task-icon blue">+</span><div><b>挑一些新商品</b><p>先从你熟悉的品类开始。</p></div><span>></span></button>`,
  ].filter(Boolean).join('');
  return `<section class="page-head"><div><p class="eyebrow">早上好，轻铺店主</p><h1>今天，先把店铺往前推一步。</h1><p class="lead">不需要懂复杂运营。完成待办、看清利润、再安心上架。</p></div><button class="primary" data-nav="find">去挑货</button></section><section class="stats">${stat('已上架商品', live, '你的顾客现在能看到')}${stat('待处理订单', pendingOrders, '确认后再向货源采购', 'warm')}${stat('利润需要留意', low, '只统计已上架商品', 'rose')}</section><section class="two-col"><div class="panel"><div class="panel-title"><div><p class="eyebrow">开店进度</p><h2>再完成 2 件事</h2></div><span class="progress-num">2 / 4</span></div><div class="check"><span class="checkmark done">OK</span><div><b>给店铺起个名字</b><p>已设置为「轻铺好物」</p></div></div><div class="check"><span class="checkmark done">OK</span><div><b>上架第一批商品</b><p>已有 ${live} 件商品正在展示</p></div></div><button class="check actionable" data-nav="find"><span class="checkmark">3</span><div><b>再挑选 3 件商品</b><p>丰富你的第一版店铺</p></div><span>></span></button><button class="check actionable" data-nav="products"><span class="checkmark">4</span><div><b>检查一次商品价格</b><p>先保证每单有钱赚</p></div><span>></span></button></div><div class="panel"><div class="panel-title"><div><p class="eyebrow">需要你看一眼</p><h2>小店待办</h2></div></div>${alerts || '<p class="muted">当前没有需要处理的待办。</p>'}</div></section><section class="section-heading"><div><p class="eyebrow">店铺橱窗</p><h2>正在出售的商品</h2></div><button class="text-btn" data-nav="products">管理全部 ></button></section><section class="product-grid">${liveProducts.slice(0, 3).map(productCard).join('')}</section>`;
}

function renderFind() {
  const listed = state.products.filter((product) => product.status === '已上架').length;
  return `<section class="listing-hero"><div><p class="eyebrow">WORKBUDDY · 一键上货</p><h1>给我一个链接，<br>其余交给系统。</h1><p>粘贴你挑好的 1688 商品链接。系统会先整理主图、标题、规格、原价、自动售价与可接单库存；资料齐全后直接让你审核上架。</p></div><div class="listing-hero-stat"><b>${listed}</b><span>件商品正在顾客货架展示</span><a href="#shop">查看顾客货架 →</a></div></section>
    <section class="source-search-card"><div><span class="listing-number">1688</span><div><b>先去挑货</b><small>输入关键词，直接跳转到 1688 搜索</small></div></div><label>搜索 1688 商品<input id="find-input" placeholder="例如：加绒棉拖鞋、宠物窝、厨房漏勺"></label><button class="outline" id="find-search">去 1688 搜索</button></section>
    <section class="direct-listing-card"><div class="direct-listing-head"><div><span class="listing-number">01</span><div><b>粘贴商品链接</b><small>一行一个；可同时粘贴多条</small></div></div><span class="private-mark">经营者可见</span></div><label for="bulk-source-links">1688 商品详情链接</label><textarea id="bulk-source-links" rows="4" placeholder="https://detail.1688.com/offer/……">${esc(state.sourcingLinks)}</textarea><div class="direct-listing-actions"><p>只接受 1688 HTTPS 商品详情页链接。你此前已挑选的商品会优先直接进入上货审核。</p><button class="primary" id="validate-bulk-links">读取资料并审核上货</button></div><div id="source-import-results"></div></section>
    <section class="listing-promise"><article><span>01</span><b>自动整理</b><p>主图、标题、规格、成本快照、售价与库存集中呈现。</p></article><article><span>02</span><b>一次审核</b><p>不让你在多个表单反复填写；只看一张结果单。</p></article><article><span>03</span><b>顾客可见</b><p>确认后进入 WorkBuddy 顾客货架，供应商资料仍只留后台。</p></article></section>`;
}

function renderPastedProductPreview(info) {
  const rows = [
    ['商品名称', info.name || '未识别'], ['1688 链接', info.sourceUrl || '未识别'],
    ['页面报价（仅参考）', info.priceRange.length ? info.priceRange.map(money).join(' - ') : '未识别'],
    ['起批量', info.moq ? `${info.moq} 件（待核对）` : '未识别'],
    ['供应商', info.supplierName || '未识别'], ['规格文字', info.sourceSku || '未识别'],
    ['图片链接', info.images.length ? `${info.images.length} 条（待核对）` : '未识别'],
  ];
  return `<div class="pasted-preview"><div class="pasted-fields">${rows.map(([label,value]) => `<div><small>${label}</small><b>${esc(value)}</b></div>`).join('')}</div><p>售价、库存、代发资格、密文面单不会从普通页面文字推断。</p><button class="primary" id="create-pasted-draft" ${info.name || info.sourceUrl ? '' : 'disabled'}>生成一件待完善草稿</button></div>`;
}

function createPastedProductDraft(info) {
  const name = info.name || (info.sourceUrl ? `1688 商品 ${new URL(info.sourceUrl).pathname.match(/\/offer\/([0-9]+)/i)?.[1] || ''}` : '');
  const seo = name ? generateSeoMetadata(name, '') : { seoTitle: '', metaDescription: '', keywords: [] };
  const product = {
    id: `paste-${Date.now()}`, name, category: '待选择分类', source: '1688 页面文字导入',
    sourceUrl: info.sourceUrl, description: info.description || '', supplierName: info.supplierName, sourceSku: info.sourceSku,
    moq: info.moq || 0, procurementStatus: '未核验', privacyShipping: false,
    cost: 0, price: 0, stock: 0, image: info.images[0] || '', status: '待完善', listingConfirmed: false,
    sourcePriceRange: info.priceRange, ...seo,
    supplierImages: info.images,
    fieldSources: { ...info.fieldSources, ...(name ? { seoTitle: '按商品标题生成草稿', keywords: '按商品标题提取草稿', metaDescription: '按商品标题生成草稿' } : {}), ...(info.images[0] ? { image: '供应商商品图（复制页面素材）' } : {}) },
    autoFilled: [name && '商品名称', info.sourceUrl && '货源链接', info.moq && '起批量', info.supplierName && '供应商名称', info.sourceSku && '规格文字'].filter(Boolean),
    needsVerification: [...info.needsVerification, '商品分类', '商品图片'],
  };
  state.products.unshift(product);
  state.productFilter = '待完善';
  state.selectedProducts = [product.id];
  state.pastedProductText = '';
  state.pastedProductPreview = null;
  state.active = 'products';
  save(); render();
  toast('已生成待完善商品草稿；请核对来源标记');
}

function isListingDraft(product) { return !['已上架', '已下架'].includes(product.status); }

function renderProducts() {
  const products = state.productFilter === '全部' ? state.products : state.productFilter === '草稿' ? state.products.filter((product) => isListingDraft(product)) : state.products.filter((product) => product.status === state.productFilter);
  const drafts = state.products.filter(isListingDraft);
  const incomplete = drafts.map((product) => ({ product, checklist: listingChecklist(product) })).filter(({ checklist }) => checklist.missing.length);
  const rows = products.map((product) => {
    const summary = productProfitSummary(product);
    const sourceLink = is1688Url(product.sourceUrl) ? `<a class="text-btn" href="${esc(product.sourceUrl)}" target="_blank" rel="noopener">打开货源</a>` : '<span class="muted">未关联</span>';
    const sourcePriceNote = Array.isArray(product.sourcePriceRange) && product.sourcePriceRange.length
      ? `<small class="field-source source-price-reference">页面报价参考（非成本）：${product.sourcePriceRange.map(money).join(' - ')}</small>`
      : '';
    const profitText = summary.profit === null ? summary.status : `${money(summary.profit)} / ${summary.margin}%`;
    const thumb = product.image ? `<img src="${esc(product.image)}" alt="">` : '<span class="table-image-empty">待补图</span>';
    const statusTone = product.status === '已上架' ? 'green' : product.status === '已下架' ? 'blue' : product.status === '待核验' ? 'blue' : 'amber';
    const statusAction = product.status === '已上架'
      ? `<button class="unpublish-action" data-action="unpublish" data-id="${esc(product.id)}">撤出货架</button>`
      : product.status === '已下架'
        ? `<button class="text-btn" data-action="republish" data-id="${esc(product.id)}">重新上架</button>`
        : `<button class="text-btn remove-draft" data-action="remove-draft" data-id="${esc(product.id)}">撤除商品</button>`;
    const procurementTone = product.procurementStatus === '可代发' ? 'green' : product.procurementStatus === '不可自动采购' ? 'rose' : 'amber';
    const procurementStatus = product.procurementDemo ? '演示核验' : product.procurementStatus || '未核验';
    const externalStatus = product.channelStatus?.external || '未连接';
    return `<tr><td><input type="checkbox" class="pick" value="${esc(product.id)}" ${state.selectedProducts.includes(product.id) ? 'checked' : ''} ${product.status === '已上架' ? 'disabled aria-label="已上架商品"' : 'aria-label="选择商品"'}></td><td><div class="table-product">${thumb}<div><b>${esc(product.name || '未填写商品名称')}</b><small>${esc(product.category || '待填写分类')}</small>${product.lastSavedAt ? `<small class="save-stamp">已保存 ${esc(product.lastSavedAt)}</small>` : ''}</div></div></td><td>${Number(product.cost) > 0 ? `${money(product.cost)}${product.fieldSources?.cost ? `<small class="field-source">${esc(product.fieldSources.cost)}</small>` : ''}` : '待填写'}</td><td><b>${product.price > 0 ? money(product.price) : '待设置'}</b>${product.fieldSources?.price ? `<small class="field-source">${esc(product.fieldSources.price)}</small>` : ''}</td><td><span class="profit-small">${profitText}</span></td><td>${product.stock || '待确认'}${product.fieldSources?.stock ? `<small class="field-source">${esc(product.fieldSources.stock)}</small>` : ''}</td><td><span class="tag ${statusTone}">${esc(product.status)}</span><small class="procurement-state ${procurementTone}">采购：${esc(procurementStatus)}</small><small class="field-source">外部平台：${esc(externalStatus)}</small></td><td>${sourceLink}${sourcePriceNote}<div class="product-row-actions"><button class="text-btn" data-action="edit" data-id="${esc(product.id)}">${isListingDraft(product) ? '查看并补充' : '编辑商品'}</button><button class="text-btn" data-action="toggle-favorite" data-id="${esc(product.id)}">${product.favorite ? '已收藏' : '收藏'}</button>${statusAction}</div></td></tr>`;
  }).join('');
  const liveProducts = state.products.filter((product) => product.status === '已上架' && product.price > 0);
  const averageMargin = liveProducts.length ? Math.round(liveProducts.reduce((total, product) => total + calculateProfit(product).margin, 0) / liveProducts.length) : 0;
  const eligible = state.products.filter((product) => product.procurementStatus === '可代发' && !product.procurementDemo).length;
  const queueRows = incomplete.map(({ product, checklist }) => `<article class="listing-queue-row"><img src="${esc(product.image || '')}" alt="" onerror="this.hidden=true"><div class="queue-product"><b>${esc(product.name || '待生成标题')}</b><small>${esc(product.sourceUrl || '未关联货源')}</small></div><div class="queue-progress"><span>${checklist.complete}/${checklist.total} 项</span><small>待核对：${checklist.missing.slice(0, 4).map(esc).join('、')}${checklist.missing.length > 4 ? '…' : ''}</small></div><div class="queue-price">${product.cost > 0 ? `<b>${money(product.price)}</b><small>${product.fieldSources?.cost ? '批次默认待核实 · ' : ''}成本 ${money(product.cost)} · ${calculateProfit(product).margin}% 毛利</small>` : '<small>成本待核实</small>'}</div><button class="outline small" data-action="edit" data-id="${esc(product.id)}">补这一件</button></article>`).join('');
  return `<section class="page-head compact"><div><p class="eyebrow">商品管理 · 批次整理</p><h1>先处理缺项，再一次上架。</h1><p class="lead">机器先归拢草稿和利润；你只需集中核对缺失信息，不必反复在页面间找商品。供应商链接、进货成本和利润只在后台。</p></div><div class="head-actions"><button class="outline" id="batch-open">批量改价</button><button class="primary" id="publish-selected">预览并上架到顾客货架</button><button class="outline" id="new-product">新增商品</button></div></section><section class="mini-stats">${stat('商品总数', state.products.length, '含草稿和待核验商品')}${stat('已上架', liveProducts.length, '顾客正在浏览')}${stat('需要核对', incomplete.length, '可按清单集中处理', incomplete.length ? 'warm' : '')}</section>${incomplete.length ? `<section class="listing-queue panel"><div class="queue-heading"><div><p class="eyebrow">上架整理队列</p><h2>${incomplete.length} 件商品还需要你核对</h2></div><div class="queue-actions"><button class="outline" id="batch-source-read">尝试补读缺失信息</button><button class="outline" id="apply-sell-rules">给选中商品套用售价规则</button></div></div><p class="queue-note">操作顺序：查看自动预填 → 只补橙色缺项 → 保存 → 预览并上架。读取受 1688 页面限制时会明确提示，不会编造资料。</p><div class="queue-list">${queueRows}</div></section>` : ''}<section class="table-panel"><div class="table-tools"><input id="product-search" placeholder="搜索商品名称"><div>${['全部','草稿','待补充','待核验','已上架','已下架'].map((filter) => `<button class="filter ${state.productFilter === filter ? 'active' : ''}" data-product-filter="${filter}">${filter}</button>`).join('')}</div></div><div class="table-tools batch-tools"><label><input type="checkbox" id="select-all-products"> 全选可上架商品</label><span id="selected-count">已选 ${state.selectedProducts.length} 件</span><span>商品链接、供应商与采购成本仅在此经营后台显示</span></div><div class="table-wrap"><table><thead><tr><th></th><th>商品</th><th>成本</th><th>售价</th><th>预计利润</th><th>库存</th><th>状态</th><th>货源与操作</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function render1688Publishing() {
  const candidates = state.products.filter((product) => product.status !== '已下架' && !product.procurementDemo && product.source !== '手动添加');
  const prepared = candidates.map((product) => ({ product, missing: listingChecklist(product).missing }));
  const readyCount = prepared.filter((item) => item.missing.length === 0).length;
  const rows = prepared.map(({ product, missing }) => `<tr><td><b>${esc(product.name || '未填写标题')}</b><small>${esc(product.category || '待分类')}</small></td><td>${missing.length ? `<span class="tag amber">缺 ${missing.length} 项</span><small>${missing.slice(0, 5).map(esc).join('、')}</small>` : '<span class="tag green">资料齐全</span>'}</td><td>${esc(product.channelStatus?.external || '未发布')}</td><td>${product.channelStatus?.externalProductId ? esc(product.channelStatus.externalProductId) : '—'}</td><td><button class="text-btn" data-publish-receipt="${esc(product.id)}">记录发布回执</button></td></tr>`).join('');
  return `<section class="page-head compact"><div><p class="eyebrow">1688 · 商品发布批次</p><h1>把发布准备和真实结果分开记录。</h1><p class="lead">目标账号当前在买家工作台。此页先整理可发布资料与错误；真正向 1688 提交需要开放平台应用权限与有效授权令牌。</p></div><a class="outline" href="https://open.1688.com/console" target="_blank" rel="noopener">打开 1688 开放平台控制台</a></section><section class="mini-stats">${stat('待整理商品', candidates.length, '未下架商品')}${stat('资料完整', readyCount, '仍需平台规则校验')}${stat('已真实发布', candidates.filter((item) => item.channelStatus?.external === '已发布').length, '仅按发布回执统计')}</section><section class="procurement-notice"><b>接入状态：尚未验证</b><p>1688 买家工作台可见“切为卖家”入口；这不等于开放平台 API 授权。官方快速发布接口文档标注为“超级店业务专用”，还依赖 AppKey 路由配置、授权令牌、类目属性、发货地址及运费模板。当前系统未连接这些能力，因此不会发送发布请求。</p></section><section class="table-panel"><div class="table-tools"><h2>批次检查</h2><span class="muted">异常优先处理 · 不会自动提交</span></div><div class="table-wrap"><table><thead><tr><th>商品</th><th>完整度 / 缺项</th><th>1688 发布状态</th><th>1688 商品 ID</th><th>操作</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty-cell">还没有待发布商品。</td></tr>'}</tbody></table></div></section>`;
}

async function batchReadSourceInfo() {
  const selected = state.selectedProducts.map((id) => state.products.find((product) => product.id === id)).filter(Boolean);
  const targets = selected.filter((product) => is1688ProductUrl(product.sourceUrl || ''));
  if (!targets.length) { toast('先选中带有效 1688 货源链接的商品'); return; }
  const button = document.querySelector('#batch-source-read');
  button.disabled = true;
  button.textContent = `正在尝试读取 0/${targets.length}`;
  let readCount = 0;
  let failCount = 0;
  await Promise.all(targets.map(async (product) => {
    try {
      const response = await fetch(product.sourceUrl, { credentials: 'omit', mode: 'cors' });
      if (!response.ok) throw new Error('页面不可读');
      const info = extract1688ProductInfo(await response.text());
      if (!info.name && !info.image && !info.description) throw new Error('无可识别信息');
      const nextName = info.name || product.name;
      const categoryText = `${nextName} ${info.description || ''}`;
      const category = /宠物|猫|狗|犬|猫砂|狗粮/i.test(categoryText) ? '宠物用品' : /收纳|家居|家用|厨房|杯|桶|灯/i.test(categoryText) ? '家居日用' : /女装|男装|衣|裤|鞋|包/i.test(categoryText) ? '服饰箱包' : product.category;
      const seo = /^1688 商品 \d+$/.test(nextName) ? { seoTitle: '', metaDescription: '', keywords: [] } : generateSeoMetadata(nextName, category, info.description);
      state.products = state.products.map((item) => item.id === product.id ? {
        ...item, name: nextName, category, description: info.description || item.description || '', image: info.image || item.image, ...seo,
        supplierImages: info.images || [],
        fieldSources: { ...(item.fieldSources || {}), ...(info.name ? { name: '1688 供应商商品页读取' } : {}), ...(info.image ? { image: '1688 供应商主图' } : {}), ...(info.description ? { description: '1688 页面描述改写草稿，待核对' } : {}) },
        listingConfirmed: false,
      } : item);
      readCount += 1;
    } catch { failCount += 1; }
    button.textContent = `正在尝试读取 ${readCount + failCount}/${targets.length}`;
  }));
  save(); render();
  toast(`批量读取完成：${readCount} 件有结果，${failCount} 件受登录/跨域限制`);
}

function showBatchPublish() {
  const selected = state.selectedProducts;
  if (!selected.length) { toast('先勾选要上架的待完善商品'); return; }
  const preview = previewBatchPublish(state.products, selected);
  const blockedRows = preview.blocked.map(({ product, missing }) => `<li><b>${esc(product.name || '未填写商品名称')}</b><span>还需补：${missing.map(esc).join('、')}</span></li>`).join('');
  const relisting = selected.length === 1 && state.products.some((product) => product.id === selected[0] && product.status === '已下架');
  modal(`<div class="modal-title"><div><p class="eyebrow">${relisting ? '重新展示预览' : '本店展示预览'}</p><h2>检查后展示到 WorkBuddy 顾客店铺</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="publish-summary"><b>${preview.ready.length}</b> 件资料齐全，可在本店展示 <span>·</span> ${preview.blocked.length} 件还需完善</div>${blockedRows ? `<ul class="publish-blocked">${blockedRows}</ul>` : ''}<p class="form-note">此操作只更新 WorkBuddy 顾客店铺。外部平台发布状态为“未连接”，不会创建抖店、小红书或 1688 商品。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">再检查一下</button><button class="primary" id="confirm-batch-publish" ${preview.ready.length ? '' : 'disabled'}>确认${relisting ? '重新展示' : '展示到本店'} ${preview.ready.length} 件</button></div>`);
  document.getElementById('confirm-batch-publish').onclick = () => {
    const result = publishBatchProducts(state.products, selected);
    state.products = result.products;
    const publishedIds = new Set(result.published.map((product) => product.id));
    state.selectedProducts = state.selectedProducts.filter((id) => !publishedIds.has(id));
    save();
    closeModal();
    render();
    toast(`已上架 ${result.published.length} 件；${result.blocked.length} 件还需完善`);
  };
}

function confirmUnpublish(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product || !isPublicProduct(product)) return;
  modal(`<div class="modal-title"><div><p class="eyebrow">商品下架确认</p><h2>暂时从顾客店铺隐藏？</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="unpublish-preview"><b>${esc(product.name || '未填写商品名称')}</b><p>下架后，顾客将看不到这个商品，也不能新下单。商品资料、货源链接和已有订单会保留；之后可以重新上架。</p></div><div class="modal-actions"><button type="button" class="outline" id="close-cancel">再想一下</button><button class="unpublish-confirm" id="confirm-unpublish">确认下架</button></div>`);
  document.getElementById('confirm-unpublish').onclick = () => {
    const result = unpublishProducts(state.products, [id]);
    if (!result.unpublished.length) return;
    state.products = result.products;
    state.selectedProducts = state.selectedProducts.filter((selectedId) => selectedId !== id);
    save();
    closeModal();
    render();
    toast('商品已下架，顾客店铺已隐藏');
  };
}

function confirmRemoveDraft(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product || product.status !== '待完善') return;
  modal(`<div class="modal-title"><div><p class="eyebrow">撤除草稿确认</p><h2>从后台删除这件待完善商品？</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="unpublish-preview"><b>${esc(product.name || '未填写商品名称')}</b><p>这会删除这件未上架草稿及其货源快照。顾客从未看到它；如需保留资料，请先编辑或下架后再处理。</p></div><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="unpublish-confirm" id="confirm-remove-draft">确认撤除商品</button></div>`);
  document.getElementById('confirm-remove-draft').onclick = () => {
    const result = removeDraftProducts(state.products, [id]);
    if (!result.removed.length) return;
    state.products = result.products;
    state.selectedProducts = state.selectedProducts.filter((selectedId) => selectedId !== id);
    save(); closeModal(); render(); toast('待完善商品已从后台撤除');
  };
  document.getElementById('close-modal').onclick = closeModal;
  document.getElementById('close-cancel').onclick = closeModal;
}

function saveBulkSourceLinks() {
  const accepted = state.sourceImportPreview?.accepted || [];
  if (!accepted.length) return;
  const batchId = Date.now();
  const drafts = accepted.map((sourceUrl, index) => ({
    id: `1688-${batchId}-${index + 1}`,
    ...createSmartListingDraft(sourceUrl),
  }));
  const populated = applyListingDefaults(drafts, state.batchDefaults);
  state.products.unshift(...populated);
  state.productFilter = '草稿';
  state.selectedProducts = populated.map((product) => product.id);
  state.sourceImportPreview = null;
  state.sourcingLinks = '';
  state.active = 'products';
  save();
  render();
  const filled = populated.filter((product) => product.sourceReadStatus?.startsWith('已读取')).length;
  toast(`已保存 ${drafts.length} 件草稿：${filled} 件已自动预填，已在清单中选中`);
}

let listingProgressRun = 0;

function showListingProgress(sourceUrl) {
  const run = ++listingProgressRun;
  modal(`<div class="modal-title"><div><p class="eyebrow">正在准备上货</p><h2>请稍候，正在整理商品资料</h2></div><button class="icon" id="cancel-listing-progress">取消</button></div><section class="listing-progress"><div class="listing-progress-bar"><i id="listing-progress-fill"></i></div><ol><li class="active" data-listing-step="1"><i>1</i><div><b>正在校验商品链接</b><small>确认这是有效的 1688 商品详情页。</small></div><span>处理中</span></li><li data-listing-step="2"><i>2</i><div><b>正在整理可上架资料</b><small>整理本机已保存的标题、主图、规格、原价、售价与库存快照。</small></div><span>等待中</span></li><li data-listing-step="3"><i>3</i><div><b>正在生成上货审核单</b><small>审核完成前不会展示到顾客货架，也不会连接 1688 或发起付款。</small></div><span>等待中</span></li></ol><p id="listing-progress-note">当前使用本机商品资料快照；不会实时读取 1688 页面。</p></section>`);
  const cancel = () => { if (run === listingProgressRun) listingProgressRun += 1; closeModal(); };
  document.querySelector('#cancel-listing-progress')?.addEventListener('click', cancel);
  document.querySelector('.modal-backdrop')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) cancel();
  });
  const update = (step, state, note) => {
    if (run !== listingProgressRun) return false;
    document.querySelectorAll('[data-listing-step]').forEach((item) => {
      const number = Number(item.dataset.listingStep);
      item.classList.toggle('done', number < step);
      item.classList.toggle('active', number === step);
      const label = item.querySelector('span');
      if (label) label.textContent = number < step ? '已完成' : number === step ? state : '等待中';
    });
    const fill = document.querySelector('#listing-progress-fill');
    if (fill) fill.style.width = `${[28, 64, 92][step - 1]}%`;
    const noteRoot = document.querySelector('#listing-progress-note');
    if (noteRoot) noteRoot.textContent = note;
    return true;
  };
  // Draw each stage once, then immediately open the review.  A listing import
  // uses local snapshots, so it must never wait on an artificial timer.
  requestAnimationFrame(() => {
    if (!update(2, '处理中', '链接有效。正在核对可直接展示给顾客的六项资料。')) return;
    requestAnimationFrame(() => {
      if (update(3, '已完成', '审核单已生成。')) openQuickListingReview(sourceUrl);
    });
  });
}

function openQuickListingReview(sourceUrl) {
  const draft = createSmartListingDraft(sourceUrl);
  // Merchant-provided links are pre-selected.  A listing needs only the six
  // customer-facing merchandising fields below; procurement facts never block it.
  const actionable = [
    !draft.name && '商品名', !draft.image && '主图', !draft.sourceSku && '规格',
    !(Number(draft.price) > 0) && '售价', !(Number(draft.stock) > 0) && '可接单库存',
  ].filter(Boolean);
  if (actionable.length) {
    modal(`<div class="modal-title"><div><p class="eyebrow">上货暂停 · 资料不足</p><h2>系统没有把它上错货架</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="quick-review blocked"><b>目前卡在：${esc(actionable.join('、'))}</b><p>链接已通过校验；此商品缺少顾客必须看到的资料，因此暂不展示到货架。不是链接地址错误，也不需要换链接。</p><div class="quick-solution"><b>下一步怎么做</b><span>系统会保留当前链接和已读资料。补齐上述字段后，再点“读取资料并审核上货”即可继续。</span></div><div class="modal-actions"><button class="primary" id="close-cancel">知道了</button></div></div>`);
    return;
  }
  const profit = calculateProfit(draft);
  const listed = { ...draft, id: `quick-${Date.now()}`, listingConfirmed: true, status: '已上架', lastSavedAt: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }), channelStatus: { storefront: '已发布', external: '未连接' } };
  state.products.unshift(listed); state.selectedProducts = []; save(); state.active = 'products'; render();
  modal(`<div class="modal-title"><div><p class="eyebrow">已直接上货 · 顾客货架可见</p><h2>${esc(draft.name)}</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="quick-review"><img src="${esc(draft.image)}" alt="${esc(draft.name)}"><div class="quick-facts"><span class="tag green">已上架</span><p>${esc(draft.description)}</p><dl><div class="wide"><dt>1688 货源链接</dt><dd class="source-url">${esc(draft.sourceUrl)}</dd></div><div class="wide"><dt>SKU / 可选规格</dt><dd>${esc(draft.sourceSku)}</dd></div><div><dt>原价格</dt><dd>${money(draft.cost)}</dd></div><div><dt>自动生成售价</dt><dd class="sell-price">${money(draft.price)}</dd></div><div><dt>预计利润</dt><dd>${money(profit.profit)} · ${profit.margin}%</dd></div><div><dt>店铺可接单库存</dt><dd>${draft.stock} 件</dd></div></dl></div></div><p class="form-note">已展示到 WorkBuddy 顾客货架；没有发布到 1688，也没有创建采购或付款。</p><div class="modal-actions"><a class="primary" href="#shop">查看顾客货架</a><button class="outline" id="close-cancel">继续上货</button></div>`);
}

function showAutoReadResult(preview) {
  const root = document.querySelector('#source-import-results .import-preview');
  if (!root || !preview?.accepted?.length) return;
  const rows = preview.accepted.map((url) => {
    const draft = createSmartListingDraft(url);
    const status = draft.sourceReadStatus || '未读取到页面资料';
    const fields = draft.autoFilled?.length ? `已填写：${draft.autoFilled.join('、')}` : '未填写任何货源字段';
    const pending = draft.needsVerification?.length ? `仍需核验：${draft.needsVerification.join('、')}` : '没有待核验项';
    return `<li><b>${esc(draft.name || '未读取到商品名称')}</b><span>${esc(status)}</span><small>${esc(fields)}</small><small>${esc(pending)}</small></li>`;
  }).join('');
  const block = `<section class="auto-read-results"><div><b>自动读取结果</b><small>以下为页面快照或可识别资料；没有读到的内容会明确保留为空。</small></div><ul>${rows}</ul></section>`;
  root.querySelector('.import-submit')?.insertAdjacentHTML('beforebegin', block);
}

function productForOrder(order) {
  const productId = order.productLines?.[0]?.productId;
  return productId ? state.products.find((product) => product.id === productId) : state.products.find((product) => product.name === order.item);
}

function quantityForOrder(order) { return Math.max(1, Math.trunc(Number(order.productLines?.[0]?.quantity) || 1)); }

function renderOrders() {
  const rows = state.orders.map((o) => {
    const task = state.procurementTasks.find((item) => item.customerOrderId === o.id);
    const product = productForOrder(o);
    const action = task ? `<span class="procurement-link">采购准备单已建</span>` : product ? `<button class="outline small" data-procurement-order="${esc(o.id)}">创建采购准备单</button>` : '<span class="muted">商品未匹配</span>';
    const payment = o.paymentStatus || '状态未知';
    const updated = o.timeline?.at(-1)?.at || '尚无履约更新';
    return `<tr><td><b>${esc(o.id)}</b><small>${esc(o.time)} · 本机记录</small></td><td>${esc(o.buyer)}</td><td>${esc(o.item)}</td><td><b>${money(o.amount)}</b><small>${esc(payment)}</small><small>来源：${esc(o.paymentSource || '本机演示记录，非支付回调')}</small></td><td><span class="tag ${o.status === '待处理' ? 'amber' : o.status === '已发货' ? 'green' : 'blue'}">${esc(o.status)}</span><small>${esc(updated)}</small>${o.trackingNo ? `<small>物流：${esc(o.trackingNo)}</small>` : ''}</td><td><button class="outline small" data-order-detail="${esc(o.id)}">订单详情</button> <button class="outline small" data-order-edit="${esc(o.id)}">更新进度</button> ${action}</td></tr>`;
  }).join('');
  return `<section class="page-head compact"><div><p class="eyebrow">订单队列</p><h1>收到订单后，一步一步处理。</h1><p class="lead">付款状态、采购准备和物流进度集中查看。当前订单及支付信息保存在本机演示数据中，不代表支付机构回调。</p></div><button class="outline" data-nav="procurement">查看采购订单</button></section><section class="order-guide"><div><span>1</span><b>确认付款记录</b><p>核对状态及其来源</p></div><i></i><div><span>2</span><b>准备货源</b><p>核验 SKU 与供货资格</p></div><i></i><div><span>3</span><b>更新履约</b><p>记录进度与物流单号</p></div></section><section class="table-panel"><div class="table-tools"><h2>全部订单</h2><span class="muted">本机记录 · 非真实支付回调</span></div><div class="table-wrap"><table><thead><tr><th>订单</th><th>顾客</th><th>商品</th><th>订单金额 / 付款</th><th>履约进度</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function renderProcurement() {
  const ready = state.products.filter((product) => product.procurementStatus === '可代发' && !product.procurementDemo).length;
  const rows = state.procurementTasks.map((task) => {
    const demo = state.products.find((product) => product.id === task.productId)?.procurementDemo;
    const receipt = task.externalOrderId ? `<small>1688 单号：${esc(task.externalOrderId)} · 待付 ${money(task.externalAmount)}</small>${task.cashierUrl ? `<a class="text-btn" href="${esc(task.cashierUrl)}" target="_blank" rel="noopener">打开收银台</a>` : ''}` : '';
    return `<tr><td><b>${esc(task.id)}</b><small>${esc(task.createdAt)}</small></td><td><b>${esc(task.customerOrderId)}</b><small>${esc(task.productName)} × ${task.quantity}</small></td><td>${esc(task.supplierName)}<small>SKU：${esc(task.sourceSku)}</small></td><td><b>${money(task.procurementAmount)}</b><small>顾客实付 ${money(task.customerAmount)}</small></td><td><b class="profit-positive">${money(task.expectedProfit)}</b><small>预估差额</small></td><td><span class="tag amber">${demo ? '演示待连接' : esc(task.status)}</span>${receipt}${!demo && !task.externalOrderId ? `<button class="text-btn" data-record-1688-order="${esc(task.id)}">录入待付款回执</button>` : ''}${demo ? `<button class="text-btn" data-clear-demo-procurement="${esc(task.id)}">清除演示任务</button>` : ''}</td></tr>`;
  }).join('');
  return `<section class="page-head compact"><div><p class="eyebrow">采购订单中心 · 人工付款模式</p><h1>顾客订单，变成可查的 1688 待付款采购单。</h1><p class="lead">店主在 1688 核对 SKU、地址和结算价后创建待付款单，再把订单号与收银台回执记录在这里。系统绝不代替你付款。</p></div><button class="outline" id="procurement-guide">查看接入清单</button></section><section class="mini-stats">${stat('可代发商品', ready, '已通过本机核验')}${stat('采购准备单', state.procurementTasks.length, '含人工回执')}${stat('待你付款', state.procurementTasks.filter((task) => task.status === '1688 待付款（人工决定）').length, '不会自动付款')}</section><section class="procurement-notice"><b>安全边界</b><p>采购成本、供应商、SKU、1688 订单号和收银台链接只在经营后台显示。顾客端不会显示这些数据；系统只保存回执，不会保存支付凭据或触发付款。</p></section><section class="table-panel"><div class="table-tools"><h2>采购准备单</h2><span class="muted">回执由店主在 1688 创建待付款单后录入</span></div><div class="table-wrap"><table><thead><tr><th>采购任务</th><th>顾客订单</th><th>供应信息</th><th>采购金额</th><th>预估差额</th><th>状态 / 回执</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty-cell">从订单队列创建第一张采购准备单。</td></tr>'}</tbody></table></div></section>`;
}

function renderStore() { return `<section class="store-preview panel"><p class="eyebrow">顾客店铺</p><h1>用顾客身份检查你的店铺。</h1><p class="lead">顾客页面只展示已上架商品与售价，不渲染成本、供货来源、采购备注或利润。当前是本地演示原型；正式上线还需用后台登录和服务端权限保护经营数据。</p><div class="preview-window"><div class="preview-bar"><i></i><i></i><i></i><span>轻铺好物 · 顾客店铺</span></div><div class="preview-content"><b>把日常的小确幸带回家。</b><span>挑选商品、加入购物车、提交订单</span></div></div><a class="primary" href="#shop">打开顾客店铺</a></section>`; }

function publicCatalog() { return state.products.filter(isPublicProduct).map(publicProduct); }
function shopCard(p) { return `<article class="shop-card"><button class="shop-image" data-shop-detail="${p.id}"><img src="${p.image}" alt="${esc(p.name)}"><span>查看商品</span></button><div class="shop-card-copy"><p>${esc(p.category)}</p><h3>${esc(p.name)}</h3><strong>${money(p.price)}</strong><div class="shop-card-actions"><button class="shop-add" data-add-cart="${p.id}">加入购物车</button><button class="shop-buy" data-buy-now="${p.id}">立即购买</button></div></div></article>`; }
function shopHeader() { const summary = cartSummary(state.cart); return `<header class="shop-nav"><a class="shop-logo" href="#shop"><span>轻</span><b>轻铺好物</b></a><nav><a href="#shop">首页</a><a href="#shop-catalog">全部好物</a><a href="#shop-story">我们的挑选</a></nav><div class="shop-actions"><button class="search-shop" data-shop-search>搜索商品</button><a class="shop-orders-link" href="#shop-orders">我的订单</a><button class="cart-button" data-open-cart>购物车 <b>${summary.count}</b></button></div></header>`; }
function renderShop() { const catalog = publicCatalog(); const all = catalog.filter((p) => !state.shopSearch || `${p.name} ${p.category}`.toLowerCase().includes(state.shopSearch.toLowerCase())); const categories = ['全部', ...new Set(all.map((p) => p.category))]; const products = state.shopCategory === '全部' ? all : all.filter((p) => p.category === state.shopCategory); return `<div class="shop-shell">${shopHeader()}<main class="shop-main"><section class="shop-hero"><div class="hero-copy"><p class="shop-kicker">轻铺好物 · 日常精选</p><h1>好用的小物，<br>让日子更顺手。</h1><p>挑几件真正用得上的东西。每件商品都标明售价与配送说明，结算后可查询订单处理进度。</p><div class="hero-cta"><a class="shop-primary" href="#shop-catalog">开始挑选</a><a class="shop-text-link" href="#shop-orders">查询我的订单</a></div><div class="hero-assurance"><span>清楚标价</span><span>下单可查</span><span>店主跟进履约</span></div></div><div class="shop-visual"><div class="sun-disc"></div><img src="${catalog[1]?.image || catalog[0]?.image || ''}" alt="轻铺精选商品"><p>本周精选<br><b>好用日常</b></p></div></section><section class="shop-section catalog-section" id="shop-catalog"><div class="shop-section-head"><div><p class="shop-kicker">轻铺精选</p><h2>${state.shopSearch ? `“${esc(state.shopSearch)}”的搜索结果` : '挑一件，马上开始。'}</h2></div><button class="shop-text-link" data-shop-search>搜索商品</button></div><div class="category-row">${categories.map((category) => `<button class="category-chip ${category === state.shopCategory ? 'active' : ''}" data-category="${esc(category)}">${esc(category)}</button>`).join('')}</div><div class="shop-grid">${products.length ? products.map(shopCard).join('') : '<p class="empty-results">没有找到相关商品，试试其他名称或类别。</p>'}</div></section><section class="shop-service"><div><span>01</span><b>提交后确认货源</b><p>店主确认商品与供货安排</p></div><div><span>02</span><b>进度随时可查</b><p>用订单号和手机号查询</p></div><div><span>03</span><b>发货后更新物流</b><p>演示阶段由店主手动更新</p></div></section><section class="shop-story" id="shop-story"><div class="story-image"><img src="${catalog[0]?.image || ''}" alt="日常精选商品"></div><div><p class="shop-kicker">关于轻铺好物</p><h2>先看清信息，<br>再放心下单。</h2><p>商品售价、购物车与订单状态都在顾客页面内展示。供货成本、供应商信息和店主备注不会出现在这里。</p><a class="shop-text-link" href="#shop-orders">查询订单进度</a></div></section></main><footer class="shop-footer"><div class="shop-logo"><span>轻</span><b>轻铺好物</b></div><p>顾客服务</p><div><button data-help="shopping">购物与配送说明</button><button data-help="aftersales">售后说明</button><a href="#shop-orders">我的订单</a></div></footer><div id="shop-layer"></div></div>`; }

function renderShopOrders() {
  const query = state.orderLookup;
  const order = query ? (query.phone ? lookupCustomerOrder(state.orders, query.id, query.phone) : (state.lastOrderLookup?.id === query.id ? state.lastOrderLookup : null)) : null;
  const result = query ? (order ? (() => { const progress = fulfillmentProgress(order.status); return `<article class="order-result"><div class="order-result-head"><div><p class="shop-kicker">订单查询结果</p><h2>${esc(order.id)}</h2></div><span class="order-state">${esc(order.status)}</span></div><div class="order-facts"><span>订单金额 <b>${money(order.amount)}</b></span><span>支付状态 <b>${esc(order.paymentStatus || '演示已支付')}</b></span><span>下单时间 <b>${esc(order.time || '刚刚')}</b></span></div><div class="fulfillment"><h3>履约进度</h3><ol>${progress.labels.map((label,index)=>`<li class="${index < progress.current ? 'complete' : ''} ${index === progress.current - 1 ? 'current' : ''}"><i>${index < progress.current ? '✓' : index + 1}</i><div><b>${label}</b><small>${index === 0 ? esc(order.time || '刚刚') : index < progress.current ? '已更新' : '等待更新'}</small></div></li>`).join('')}</ol>${order.status === '已发货' && order.trackingNo ? `<p class="tracking-info">物流单号：${esc(order.trackingNo)}</p>` : '<p class="tracking-info">物流信息将在店主填写发货后显示。</p>'}</div></article>`; })() : '<div class="lookup-empty"><b>没有找到匹配订单</b><p>请核对订单号和下单时填写的手机号。</p></div>') : '';
  return `<div class="shop-shell">${shopHeader()}<main class="shop-main order-lookup-page"><section class="lookup-hero"><p class="shop-kicker">ORDER LOOKUP</p><h1>订单到哪一步了？</h1><p>输入订单号和下单手机号，查看演示支付记录与履约进度。</p></section><section class="lookup-layout"><form id="order-lookup-form" class="lookup-form"><h2>查询我的订单</h2><label>订单号<input name="orderId" value="${esc(query?.id || '')}" placeholder="例如 WB-123456" required></label><label>下单手机号<input name="phone" type="tel" placeholder="请输入完整下单手机号" required></label><button class="shop-primary full">查询订单进度</button><p>为保护隐私，本机只保存手机号末四位供核对；当前订单记录仅在此浏览器演示。</p></form><div id="order-result-area">${result || '<div class="lookup-empty"><b>订单查询后会显示在这里</b><p>提交订单后，可从“我的订单”进入查询。</p></div>'}</div></section></main><footer class="shop-footer"><div class="shop-logo"><span>轻</span><b>轻铺好物</b></div><p>顾客服务</p><div><a href="#shop">返回购物</a><button data-help="shopping">购物与配送说明</button><button data-help="aftersales">售后说明</button></div></footer><div id="shop-layer"></div></div>`;
}
function shopLayer(body) { document.getElementById('shop-layer').innerHTML = `<div class="shop-layer"><section class="shop-modal">${body}</section></div>`; document.querySelector('.shop-layer').onclick = (event) => { if (event.target === event.currentTarget) closeShopLayer(); }; }
function closeShopLayer() { document.getElementById('shop-layer').innerHTML = ''; }
function productDetail(id) { const p = publicCatalog().find((item) => item.id === id); if (!p) return; const video = /^https:\/\//i.test(p.video || '') ? `<video class="detail-video" controls preload="metadata" src="${esc(p.video)}"></video>` : ''; shopLayer(`<button class="shop-close" data-close-shop>关闭</button><div class="detail-grid"><img src="${p.image}" alt="${esc(p.name)}"><div><p class="shop-kicker">${esc(p.category)}</p><h2>${esc(p.name)}</h2><strong class="detail-price">${money(p.price)}</strong><p class="detail-copy">${esc(p.description || '商品信息与售价以本页面展示为准。提交购买后可在“我的订单”查询店主处理进度。')}</p>${video}<div class="choice-label">购买数量 <div class="quantity"><button data-qty="-" aria-label="减少数量">−</button><b id="quantity-value">1</b><button data-qty="+" aria-label="增加数量">+</button></div></div><div class="detail-actions"><button class="shop-add" data-detail-add="${p.id}">加入购物车</button><button class="shop-buy" data-detail-buy="${p.id}">立即购买</button></div><p class="detail-note">可售库存为店铺当前接单上限；供应商库存仍需店主确认。</p></div></div>`); bindShopLayer(); }
function openCart() { const summary = cartSummary(state.cart); const lines = state.cart.length ? state.cart.map((line) => `<div class="cart-line"><img src="${line.product.image}" alt="${esc(line.product.name)}"><div><b>${esc(line.product.name)}</b><span>${money(line.product.price)} × ${line.quantity}</span><div class="quantity cart-quantity"><button data-cart-qty="-" data-id="${line.product.id}" aria-label="减少数量">−</button><b>${line.quantity}</b><button data-cart-qty="+" data-id="${line.product.id}" aria-label="增加数量">+</button></div></div><button data-remove-cart="${line.product.id}" aria-label="移除商品">移除</button></div>`).join('') : `<div class="empty-cart"><b>购物车还是空的</b><p>去挑一件今天喜欢的小东西吧。</p></div>`; shopLayer(`<button class="shop-close" data-close-shop>关闭</button><p class="shop-kicker">YOUR BAG</p><h2>购物车 · ${summary.count} 件商品</h2><div class="cart-lines">${lines}</div><div class="cart-total"><span>商品合计 <em>运费将在真实商店上线时说明</em></span><b>${money(summary.total)}</b></div>${summary.count ? '<button class="shop-primary full" data-checkout>去结算</button>' : '<button class="shop-primary full" data-close-shop>继续挑选</button>'}`); bindShopLayer(); }
function checkout() { const summary = cartSummary(state.cart); shopLayer(`<button class="shop-close" data-close-shop>关闭</button><p class="shop-kicker">CHECKOUT</p><h2>演示下单</h2><p class="checkout-intro">WorkBuddy 尚未开通真实订单和支付。这里不会收集收货信息，不会扣款，也不会把订单发送给 1688 供应商。</p><div class="cart-total"><span>商品合计</span><b>${money(summary.total)}</b></div><button class="shop-primary full" data-demo-checkout>生成本机演示订单</button>`); document.querySelector('[data-demo-checkout]')?.addEventListener('click', () => { const order = { id: `DEMO-${Date.now()}`, buyer: '演示顾客', item: `${summary.count} 件商品`, productLines: state.cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })), amount: summary.total, status: '演示订单', paymentStatus: '未收款（演示）', paymentSource: '本机演示记录', time: '刚刚' }; state.orders.unshift(order); state.lastOrderLookup = order; state.orderLookup = { id: order.id, phone: '' }; state.cart = []; save(); shopLayer(`<div class="success-state"><span>✓</span><p class="shop-kicker">DEMO CHECKOUT</p><h2>本机演示单已生成</h2><p>订单号：<b>${esc(order.id)}</b></p><p>该订单未付款、未发送给供应商，不产生真实履约。</p><button class="shop-primary" data-view-order>查看演示进度</button></div>`); bindShopLayer(); }); }
function addToCart(id, quantity = 1) { const product = publicCatalog().find((item) => item.id === id); if (!product) return; const line = state.cart.find((item) => item.product.id === id); if (line) line.quantity += quantity; else state.cart.push({ product, quantity }); save(); renderShopOnly(); toast('已加入购物车'); }
function buyNow(id) { const product = publicCatalog().find((item) => item.id === id); if (!product) return; state.cart = [{ product, quantity: 1 }]; save(); renderShopOnly(); checkout(); }
function renderShopOnly() { document.getElementById('app').innerHTML = location.hash === '#shop-orders' ? renderShopOrders() : renderShop(); bindShop(); }
function openShopSearch() { shopLayer(`<button class="shop-close" data-close-shop>关闭</button><p class="shop-kicker">SEARCH THE SHOP</p><h2>找一件日常好物</h2><form id="shop-search-form" class="shop-search-form"><label>输入商品名称或类别<input name="query" value="${esc(state.shopSearch)}" placeholder="例如：收纳、杯子、宠物" autofocus></label><button class="shop-primary">搜索商品</button></form>`); bindShopLayer(); }
function showShopHelp(type) { const copy = type === 'aftersales' ? ['售后说明', '当前原型不会自动发起退款或退换货。请从订单查询中确认处理进度；正式营业前需补充真实售后政策与客服联系方式。'] : ['购物与配送说明', '当前为本地演示店铺，支付不会真实扣款，订单由店主手动确认货源和发货。真实营业前需配置配送费、承诺时效和实际支付渠道。']; shopLayer(`<button class="shop-close" data-close-shop>关闭</button><p class="shop-kicker">CUSTOMER CARE</p><h2>${copy[0]}</h2><p class="help-copy">${copy[1]}</p><button class="shop-primary" data-close-shop>我知道了</button>`); bindShopLayer(); }
function bindShopLayer() {
  let quantity = 1;
  document.querySelectorAll('[data-close-shop]').forEach((button) => button.onclick = closeShopLayer);
  document.querySelectorAll('[data-qty]').forEach((button) => button.onclick = () => {
    quantity = adjustQuantity(quantity, button.dataset.qty);
    document.getElementById('quantity-value').textContent = quantity;
  });
  document.querySelector('[data-detail-add]')?.addEventListener('click', (event) => {
    addToCart(event.currentTarget.dataset.detailAdd, quantity);
    closeShopLayer();
  });
  document.querySelector('[data-detail-buy]')?.addEventListener('click', (event) => buyNow(event.currentTarget.dataset.detailBuy));
  document.querySelectorAll('[data-cart-qty]').forEach((button) => button.onclick = () => {
    const line = state.cart.find((item) => item.product.id === button.dataset.id);
    if (line) line.quantity = adjustQuantity(line.quantity, button.dataset.cartQty);
    save();
    openCart();
  });
  document.querySelectorAll('[data-remove-cart]').forEach((button) => button.onclick = () => {
    state.cart = state.cart.filter((line) => line.product.id !== button.dataset.removeCart);
    save();
    renderShopOnly();
    openCart();
  });
  document.querySelector('[data-checkout]')?.addEventListener('click', checkout);
  document.querySelector('[data-view-order]')?.addEventListener('click', () => {
    closeShopLayer();
    location.hash = '#shop-orders';
  });
  document.querySelector('#shop-search-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    state.shopSearch = new FormData(event.currentTarget).get('query').trim();
    state.shopCategory = '全部';
    closeShopLayer();
    renderShopOnly();
    document.querySelector('.catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  });
}
function bindShop() { document.querySelectorAll('[data-shop-detail]').forEach((button) => button.onclick = () => productDetail(button.dataset.shopDetail)); document.querySelectorAll('[data-add-cart]').forEach((button) => button.onclick = () => addToCart(button.dataset.addCart)); document.querySelectorAll('[data-buy-now]').forEach((button) => button.onclick = () => buyNow(button.dataset.buyNow)); document.querySelector('[data-open-cart]')?.addEventListener('click', openCart); document.querySelector('[data-shop-search]')?.addEventListener('click', openShopSearch); document.querySelectorAll('[data-category]').forEach((button) => button.onclick = () => { state.shopCategory = button.dataset.category; renderShopOnly(); }); document.querySelectorAll('[data-help]').forEach((button) => button.onclick = () => showShopHelp(button.dataset.help)); document.querySelector('#order-lookup-form')?.addEventListener('submit', (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); state.orderLookup = { id: data.get('orderId'), phone: data.get('phone') }; renderShopOnly(); }); }

function shell(content) { return `<div class="app-shell"><aside><a class="brand" href="#admin"><span>W</span><b>WorkBuddy</b></a><p class="brand-sub">你的开店伙伴</p><nav>${[['home','我的工作台'],['find','找货'],['products','商品'],['orders','订单'],['procurement','采购准备'],['store','我的店铺']].map(([id,label])=>`<button class="nav ${state.active===id?'active':''}" data-nav="${id}"><span>${({home:'Home',find:'Find',products:'Goods',orders:'Orders',procurement:'Source',store:'Shop'})[id]}</span>${label}</button>`).join('')}</nav><div class="side-bottom"><button class="nav" id="admin-help"><span>Help</span>新手帮助</button><div class="profile"><i>林</i><div><b>林小满</b><small>轻铺好物</small></div></div></div></aside><main><header><div class="crumb">轻铺好物 <span>/</span> ${({home:'工作台',find:'找货',products:'商品管理',orders:'订单队列',procurement:'采购订单中心',store:'我的店铺'})[state.active]}</div><div class="header-actions"><a class="preview-shop-link" href="#shop">查看顾客店铺</a><span class="demo">演示数据</span></div></header><div class="content">${content}</div></main></div><div id="modal-root"></div><div id="toast"></div>`; }

function render() { const content = ({ home: renderHome, find: renderFind, products: renderProducts, publish1688: render1688Publishing, orders: renderOrders, procurement: renderProcurement, store: renderStore })[state.active](); document.getElementById('app').innerHTML = shell(content); const crumb = document.querySelector('.crumb'); if (state.active === 'publish1688' && crumb) crumb.innerHTML = '轻铺好物 <span>/</span> 1688 发布批次'; bind(); }

function record1688PublishReceipt(productId) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;
  modal(`<div class="modal-title"><div><p class="eyebrow">1688 发布回执</p><h2>${esc(product.name)}</h2></div><button class="icon" id="close-modal">关闭</button></div><form id="publish-receipt-form"><label>发布结果<select name="result"><option value="failed">发布失败 / 待处理</option><option value="published">已在 1688 发布成功</option></select></label><label>1688 商品 ID<input name="offerId" inputmode="numeric" placeholder="成功时必填；从 1688 发布结果复制"></label><label>异常原因或备注<textarea name="note" rows="3" placeholder="例如：类目属性缺失、发货地址未配置"></textarea></label><p class="form-note">仅记录你在 1688 页面看到的真实结果，不会向 1688 发送请求。不要填写密码、验证码或授权令牌。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">保存回执</button></div></form>`);
  document.getElementById('publish-receipt-form').onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const published = data.get('result') === 'published';
    const externalProductId = String(data.get('offerId') || '').trim();
    if (published && !/^\d{6,}$/.test(externalProductId)) { toast('发布成功回执必须填写有效的 1688 商品 ID'); return; }
    product.channelStatus = { ...(product.channelStatus || {}), external: published ? '已发布' : '发布失败待处理', externalProductId: published ? externalProductId : '', externalNote: String(data.get('note') || '').trim(), externalUpdatedAt: new Date().toISOString() };
    save(); closeModal(); render(); toast(published ? '已记录 1688 发布回执' : '已记录异常，商品仍未标记为发布成功');
  };
}

function modal(body) { const root = document.getElementById('modal-root'); root.innerHTML = `<div class="modal-backdrop"><section class="modal">${body}</section></div>`; root.querySelector('.modal-backdrop').addEventListener('click', (event) => { if (event.target === event.currentTarget) closeModal(); }); root.querySelectorAll('#close-modal,#close-cancel').forEach((button) => button.addEventListener('click', closeModal)); }
function closeModal() { document.getElementById('modal-root').innerHTML = ''; }
function toast(message) { const el = document.getElementById('toast'); el.textContent = message; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2600); }
function generatedProductArtwork(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 720; canvas.height = 720;
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 720, 720);
  bg.addColorStop(0, '#e8efe6'); bg.addColorStop(1, '#dbe8e1');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 720, 720);
  ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.beginPath(); ctx.arc(360, 300, 190, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#577965'; ctx.beginPath(); ctx.arc(360, 285, 112, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6f2e9'; ctx.font = '600 34px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('商品展示图', 360, 294);
  ctx.fillStyle = '#304b3c'; ctx.font = '600 30px sans-serif';
  const title = String(name || '待命名商品').slice(0, 18);
  ctx.fillText(title, 360, 570, 600);
  ctx.fillStyle = '#65776c'; ctx.font = '20px sans-serif'; ctx.fillText('演示生成图 · 非供应商实物照片', 360, 620);
  return canvas.toDataURL('image/png');
}

function setupProductImageTools(form, product) {
  form.image.type = 'text';
  const imageLabel = form.image.closest('label');
  const panel = document.createElement('div');
  panel.className = 'image-tools wide';
  panel.innerHTML = `<div class="image-tools-preview">${product.image ? `<img src="${esc(product.image)}" alt="商品图片预览">` : '<span>尚无商品图片</span>'}</div><div class="image-tools-actions"><button type="button" class="outline" data-image-fetch>读取供应商标题和主图</button><label class="outline file-choice">上传图片<input type="file" accept="image/*" data-image-file hidden></label><button type="button" class="outline" data-image-generate>生成展示占位图</button></div><div class="supplier-image-options" data-supplier-images></div><small class="image-fetch-status">供应商商品名、主图和候选商品图会直接预填为上架素材；你只需核对是否对应当前商品。1688 登录或跨域限制时，可从“铺货素材预览”复制图片地址粘贴到上方。</small>`;
  imageLabel.after(panel);
  const preview = panel.querySelector('.image-tools-preview');
  const status = panel.querySelector('.image-fetch-status');
  const imageOptions = panel.querySelector('[data-supplier-images]');
  const showImage = (src, note) => {
    form.image.value = src;
    preview.innerHTML = src ? `<img src="${esc(src)}" alt="商品图片预览">` : '<span>尚无商品图片</span>';
    status.textContent = note;
    form.image.dispatchEvent(new Event('input', { bubbles: true }));
  };
  form.image.addEventListener('input', () => {
    preview.innerHTML = form.image.value ? `<img src="${esc(form.image.value)}" alt="商品图片预览">` : '<span>尚无商品图片</span>';
  });
  const showSupplierImages = (images) => {
    const items = [...new Set(images || [])].filter(Boolean).slice(0, 12);
    imageOptions.innerHTML = items.length ? `<b>供应商候选图（点击设为主图）</b><div>${items.map((src, index) => `<button type="button" data-supplier-image="${esc(src)}"><img src="${esc(src)}" alt="供应商图 ${index + 1}"></button>`).join('')}</div>` : '';
    imageOptions.querySelectorAll('[data-supplier-image]').forEach((button) => button.onclick = () => showImage(button.dataset.supplierImage, '已选为供应商主图。'));
  };
  showSupplierImages(product.supplierImages || (product.image ? [product.image] : []));
  panel.querySelector('[data-image-fetch]').onclick = async () => {
    const source = form.sourceUrl.value.trim();
    if (!is1688ProductUrl(source)) { status.textContent = '先填写有效的 1688 商品详情链接。'; return; }
    status.textContent = '正在尝试读取公开商品页…';
    try {
      const response = await fetch(source, { credentials: 'omit', mode: 'cors' });
      if (!response.ok) throw new Error('页面暂不可读');
      const html = await response.text();
      const info = extract1688ProductInfo(html);
      if (!info.name && !info.image) throw new Error('页面未提供可识别商品信息');
      if (info.name && (!form.name.value || /^1688 商品 \d+$/.test(form.name.value))) {
        form.name.value = info.name;
        const seo = generateSeoMetadata(info.name, form.category.value, info.description);
        form.seoTitle.value = seo.seoTitle;
        form.metaDescription.value = seo.metaDescription;
        form.keywords.value = seo.keywords.join('、');
      }
      if (!form.category.value || form.category.value === '待选择分类') {
        const text = `${info.name} ${info.description}`;
        form.category.value = /宠物|猫|狗|犬|猫砂|狗粮/i.test(text) ? '宠物用品' : /收纳|家居|家用|厨房|杯|桶|灯/i.test(text) ? '家居日用' : /女装|男装|衣|裤|鞋|包/i.test(text) ? '服饰箱包' : '待选择分类';
      }
      showSupplierImages(info.images);
      if (info.image) showImage(info.image, '已读取供应商商品名和主图，可直接作为上架素材；请核对类目、成本、库存和 SKU。');
      else status.textContent = '已读取标题和类目建议，但页面没有提供可用主图；可从供应商素材包复制图片地址粘贴到上方。成本、库存、供应商和 SKU 仍需核实。';
    } catch {
      status.textContent = '自动抓取受 1688 登录/跨域限制，未获取图片。请在商品页打开“铺货素材预览”，复制供应商主图地址粘贴到上方。';
    }
  };
  panel.querySelector('[data-image-file]').onchange = (event) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) { status.textContent = '请选择图片文件，大小不超过 2 MB。'; event.currentTarget.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        showImage(canvas.toDataURL('image/jpeg', 0.82), `已压缩载入 ${file.name}。请确认图片使用权；图片将保存在本机浏览器。`);
      };
      image.onerror = () => { status.textContent = '图片无法解码，请换一种常见图片格式。'; };
      image.src = String(reader.result);
    };
    reader.onerror = () => { status.textContent = '读取图片失败，请重试。'; };
    reader.readAsDataURL(file);
  };
  panel.querySelector('[data-image-generate]').onclick = () => {
    showImage(generatedProductArtwork(form.name.value), '已生成占位展示图，不代表供应商实物；取得真实商品图后建议替换。');
  };
}

function fulfillmentEditor(id) { const order = state.orders.find((item) => item.id === id); if (!order) return; modal(`<div class="modal-title"><div><p class="eyebrow">更新顾客可见进度</p><h2>${esc(order.id)}</h2></div><button class="icon" id="close-modal">关闭</button></div><p class="modal-intro">${esc(order.item)} · ${esc(order.buyer)} · 当前：${esc(order.status)}</p><form id="fulfillment-form"><label class="wide">订单状态<select name="status"><option ${order.status==='待处理'?'selected':''}>待处理</option><option ${order.status==='采购中'?'selected':''}>采购中</option><option ${order.status==='待发货'?'selected':''}>待发货</option><option ${order.status==='已发货'?'selected':''}>已发货</option></select></label><label class="wide">物流单号（发货后填写）<input name="trackingNo" value="${esc(order.trackingNo || '')}" placeholder="例如 SF123456789"></label><p class="form-note">本次只更新本机演示记录；不会联系物流公司。更新将附带本机时间与手动操作来源。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">保存订单进度</button></div></form>`); document.getElementById('fulfillment-form').onsubmit = (event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); const result = recordOrderFulfillment(order, data); if (result.error) { event.currentTarget.elements.trackingNo.setCustomValidity(result.error); event.currentTarget.elements.trackingNo.reportValidity(); return; } if (!result.changed) { toast('订单状态没有变化'); return; } Object.assign(order, result.order); save(); closeModal(); render(); toast('履约进度和操作记录已保存'); }; document.getElementById('close-modal').onclick = closeModal; document.getElementById('close-cancel').onclick = closeModal; }

function orderDetail(id) {
  const order = state.orders.find((item) => item.id === id);
  if (!order) return;
  const task = state.procurementTasks.find((item) => item.customerOrderId === id);
  const events = Array.isArray(order.timeline) ? order.timeline : [];
  modal(`<div class="modal-title"><div><p class="eyebrow">订单与履约记录</p><h2>${esc(order.id)}</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="order-detail-facts"><div><small>顾客 / 商品</small><b>${esc(order.buyer)} · ${esc(order.item)}</b></div><div><small>订单金额</small><b>${money(order.amount)}</b></div><div><small>付款状态</small><b>${esc(order.paymentStatus || '状态未知')}</b><small>来源：${esc(order.paymentSource || '本机演示记录，非支付回调')}</small></div><div><small>采购准备</small><b>${task ? esc(task.id) : '尚未创建'}</b>${task ? `<small>${esc(task.supplierName)} · ${esc(task.sourceSku)} · ${money(task.procurementAmount)}</small>` : ''}</div></div><section class="order-timeline"><h3>履约时间线</h3>${events.length ? `<ol>${events.map((event) => `<li><i></i><div><b>${esc(event.status)}</b><small>${esc(event.at)} · ${esc(event.source || '历史状态记录')}</small>${event.trackingNo ? `<small>物流单号：${esc(event.trackingNo)}</small>` : ''}</div></li>`).join('')}</ol>` : '<p class="muted">暂无履约变更记录。后续更新会记录时间与来源。</p>'}</section><p class="form-note">此页显示经营者可见的订单详情。当前付款与履约均为本机记录，物流单号不会自动查询物流公司。</p><div class="modal-actions"><button class="primary" id="close-cancel">关闭</button></div>`);
  document.getElementById('close-modal').onclick = closeModal;
  document.getElementById('close-cancel').onclick = closeModal;
}
function productEditor(product) {
  const p = product || { id: `p${Date.now()}`, name: '', category: '', cost: 0, price: 0, stock: 0, status: '待完善', source: '手动添加', sourceUrl: '', supplierName: '', sourceSku: '', moq: 1, procurementStatus: '未核验', privacyShipping: false, image: '', video: '', favorite: false, listingConfirmed: false };
  const editorGuide = '<div class="editor-guide"><b>操作顺序</b><span>检查自动填写内容，只补不正确或缺失项；保存后回到商品清单，点击“预览并上架到顾客货架”。</span></div>';
  const autoFill = p.autoFilled?.length ? `${editorGuide}<div class="auto-fill-note"><b>已自动填写 ${p.autoFilled.length} 项</b><span>${p.autoFilled.map(esc).join('、')}</span><small>${esc(p.sourceReadStatus || '请核对后保存。')}</small></div>` : `${editorGuide}<div class="auto-fill-note pending"><b>本次没有读到页面资料</b><small>${esc(p.sourceReadStatus || '请粘贴商品页文字，或补齐必填项。')}</small></div>`;
  const verification = p.needsVerification?.length ? `<div class="verification-note"><b>仍需核验</b><span>${p.needsVerification.map(esc).join('、')}</span><small>未核验项目会清楚保留，不会被系统猜测为已通过。</small></div>` : '';
  const initialDescription = String(p.description || '');
  modal(`<div class="modal-title"><div><p class="eyebrow">${product ? '编辑商品资料' : '新增商品'}</p><h2>${product ? esc(p.name || '完善待上架商品') : '填写商品信息'}</h2></div><button class="icon" id="close-modal">关闭</button></div><form id="product-form">${autoFill}<div class="form-grid"><label>顾客看到的商品名称<input name="name" value="${esc(p.name)}" placeholder="例如：棉麻折叠收纳袋" required></label><label>商品分类<input name="category" value="${esc(p.category)}" placeholder="例如：居家收纳" required></label><label class="wide">顾客可见商品介绍<textarea name="description" maxlength="500" rows="3" placeholder="介绍材质、尺寸、用途与注意事项">${esc(p.description || '')}</textarea>${p.fieldSources?.description ? `<small class="field-source">${esc(p.fieldSources.description)}</small>` : ''}</label><label>供货成本<input type="number" step="0.01" min="0" name="cost" value="${p.cost || ''}" placeholder="到 1688 核对后填写" required></label><label>顾客售价<input type="number" step="0.01" min="0" name="price" value="${p.price || ''}" placeholder="按成本和利润目标定价" required></label><label>可售库存<input type="number" min="1" name="stock" value="${p.stock || ''}" placeholder="确认可供数量" required></label><label class="wide">商品图片 HTTPS 链接<input type="url" name="image" value="${esc(p.image || '')}" placeholder="请填已获授权使用的商品图片地址" required>${p.fieldSources?.image ? `<small class="field-source">${esc(p.fieldSources.image)}</small>` : ''}</label><label class="wide">顾客商品视频 HTTPS 链接（可选）<input type="url" name="video" value="${esc(p.video || '')}" placeholder="https://…/product.mp4"><small class="field-source">保存后会随商品详情公开展示；仅使用你有权发布的视频。</small></label><div class="wide seo-heading"><b>商品页搜索资料</b><button type="button" class="text-btn" id="generate-seo">根据标题自动生成</button></div><label>SEO 标题草稿<input name="seoTitle" maxlength="60" value="${esc(p.seoTitle || '')}" placeholder="自动生成后可修改"></label><label>关键词草稿<input name="keywords" value="${esc((p.keywords || []).join('、'))}" placeholder="自动生成后可修改"></label><label class="wide">元描述草稿<textarea name="metaDescription" maxlength="120" rows="2" placeholder="自动生成后可修改">${esc(p.metaDescription || '')}</textarea></label></div><details class="merchant-details"><summary>经营资料（顾客不可见）</summary><div class="procurement-form"><div><p class="eyebrow">采购资格核验</p><h3>为自动采购准备货源资料</h3><p>仅保存核验记录；不会自动读取真实供货价、库存或发起付款。</p></div><div class="form-grid"><label class="wide">1688 商品链接<input type="url" name="sourceUrl" value="${esc(p.sourceUrl || '')}" placeholder="https://detail.1688.com/offer/..." ></label><label>供应商名称<input name="supplierName" value="${esc(p.supplierName || '')}" placeholder="人工核验后填写"></label><label>供货 SKU<input name="sourceSku" value="${esc(p.sourceSku || '')}" placeholder="选择具体规格后填写"></label><label>起批量<input type="number" min="1" step="1" name="moq" value="${Number(p.moq) || ''}"></label><label>代发资格<select name="procurementStatus"><option ${p.procurementStatus==='未核验'?'selected':''}>未核验</option><option ${p.procurementStatus==='可代发'?'selected':''}>可代发</option><option ${p.procurementStatus==='不可自动采购'?'selected':''}>不可自动采购</option></select></label></div><label class="listing-confirm"><input type="checkbox" name="privacyShipping" ${p.privacyShipping ? 'checked' : ''}> 已向供应商核验隐私订单/密文面单兼容性</label></div></details><div class="editor-profit" id="editor-profit"></div><label class="listing-confirm"><input type="checkbox" name="listingConfirmed" ${p.listingConfirmed ? 'checked' : ''}> 我已核对商品名称、图片使用权限、成本、售价和库存</label><p class="form-note">顾客页面不会显示货源链接、供应商、SKU、成本、起批量、采购资格或利润。标题、关键词和元描述只是本地草稿；外部平台发布与 SEO 生效需平台接口支持。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">保存商品资料</button></div></form>`);
  const form = document.getElementById('product-form');
  setupProductImageTools(form, p);
  document.getElementById('generate-seo').onclick = () => {
    if (!form.name.value.trim()) { toast('先填写真实商品名称'); return; }
    const seo = generateSeoMetadata(form.name.value, form.category.value, form.description.value);
    form.seoTitle.value = seo.seoTitle;
    form.metaDescription.value = seo.metaDescription;
    form.keywords.value = seo.keywords.join('、');
  };
  const priceSuggestion = document.createElement('button');
  priceSuggestion.type = 'button'; priceSuggestion.className = 'suggest-price'; priceSuggestion.textContent = '按 40% 毛利建议售价';
  form.price.closest('label').append(priceSuggestion);
  priceSuggestion.onclick = () => {
    const suggested = suggestRetailPrice(form.cost.value);
    if (!suggested) { toast('先填写已核实的供货成本'); return; }
    form.price.value = suggested.toFixed(2);
    form.price.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const show = () => { const v = calculateProfit({ cost: Number(form.cost.value), price: Number(form.price.value) }); document.getElementById('editor-profit').innerHTML = `预计每单赚 <b>${money(v.profit)}</b><span>${v.margin}% 毛利</span>`; };
  form.cost.addEventListener('input', show);
  form.price.addEventListener('input', show);
  show();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (!/^https:\/\//i.test(data.image.trim()) && !/^\.\/docs\/assets\/sourced\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(data.image.trim()) && !/^data:image\/(?:png|jpeg|webp);base64,/i.test(data.image.trim())) { form.image.setCustomValidity('请使用 HTTPS 图片地址、已保存的本地主图、上传图片或生成占位图。'); form.image.reportValidity(); return; }
    form.image.setCustomValidity('');
    if (data.sourceUrl.trim() && !is1688ProductUrl(data.sourceUrl.trim())) { form.sourceUrl.setCustomValidity('请填写有效的 HTTPS 1688 商品详情链接。'); form.sourceUrl.reportValidity(); return; }
    form.sourceUrl.setCustomValidity('');
    const savedAt = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (data.video.trim() && !/^https:\/\//i.test(data.video.trim())) { form.video.setCustomValidity('商品视频请使用 HTTPS 链接，或先留空。'); form.video.reportValidity(); return; }
    form.video.setCustomValidity('');
    const next = { ...p, ...data, name: data.name.trim(), description: form.description.value.trim(), category: data.category.trim(), cost: Number(data.cost), price: Number(data.price), stock: Number(data.stock), image: data.image.trim(), video: data.video.trim(), sourceUrl: data.sourceUrl.trim(), supplierName: data.supplierName.trim(), sourceSku: data.sourceSku.trim(), moq: Math.max(1, Math.trunc(Number(data.moq) || 1)), keywords: data.keywords.split(/[、,，]/).map((item) => item.trim()).filter(Boolean), privacyShipping: form.privacyShipping.checked, procurementDemo: p.procurementDemo && data.supplierName.trim() === '演示供应商（需替换）', listingConfirmed: form.listingConfirmed.checked, status: p.status === '待补充' ? '待核验' : p.status, lastSavedAt: savedAt };
    const index = state.products.findIndex((item) => item.id === p.id);
    if (index === -1) state.products.unshift(next); else state.products[index] = next;
    save(); closeModal(); render(); toast(`${product ? '商品资料已保存' : '商品已添加'} · ${savedAt} · 下一步：勾选后“预览并上架到顾客货架”`);
  });
  form.image.addEventListener('input', () => form.image.setCustomValidity(''));
  form.video.addEventListener('input', () => form.video.setCustomValidity(''));
  form.sourceUrl.addEventListener('input', () => form.sourceUrl.setCustomValidity(''));
  document.getElementById('close-modal').onclick = closeModal;
  document.getElementById('close-cancel').onclick = closeModal;
}
function batchEditor() { const selected = [...document.querySelectorAll('.pick:checked')].map((box) => box.value); const items = state.products.filter((p) => selected.length ? selected.includes(p.id) : p.status === '已上架'); if (!items.length) { toast('没有可批量改价的商品'); return; } modal(`<div class="modal-title"><div><p class="eyebrow">安全改价</p><h2>先看影响，再确认修改</h2></div><button class="icon" id="close-modal">关闭</button></div><p class="modal-intro">${selected.length ? '将调整' : '未选择商品，默认调整'} <b>${items.length}</b> 件${selected.length ? '已选商品' : '已上架商品'}。修改前会先显示价格范围。</p><form id="batch-form"><div class="batch-choice"><label><input type="radio" name="type" value="add" checked> 每件加价</label><label><input type="radio" name="type" value="discount"> 全部打折</label><label><input type="radio" name="type" value="margin"> 保持毛利</label></div><label class="wide">调整数值<input type="number" name="value" step="0.1" value="5" min="0"></label><div id="batch-preview" class="batch-preview"></div><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">确认修改价格</button></div></form>`); const form = document.getElementById('batch-form'); const update = () => { const change = { type: form.type.value, value: form.value.value }; const preview = previewBatchPriceChange(items, change); const margins = preview.items.map(calculateProfit); document.getElementById('batch-preview').innerHTML = `<b>改价预览</b><span>${preview.changed} 件商品将被调整</span><span>价格范围 ${money(Math.min(...items.map(x=>x.price)))} - ${money(Math.max(...items.map(x=>x.price)))} → ${money(Math.min(...preview.items.map(x=>x.price)))} - ${money(Math.max(...preview.items.map(x=>x.price)))}</span><span>${margins.filter(x=>x.margin<40).length ? '注意：有商品会低于 40% 毛利' : '所有商品仍在建议毛利范围内'}</span>`; }; form.addEventListener('input', update); update(); form.addEventListener('submit', (event) => { event.preventDefault(); const preview = previewBatchPriceChange(items, { type: form.type.value, value: form.value.value }); state.products = state.products.map((p) => preview.items.find((x) => x.id === p.id) || p); save(); closeModal(); render(); toast(`已调整 ${preview.changed} 件商品价格`); }); document.getElementById('close-modal').onclick = closeModal; document.getElementById('close-cancel').onclick = closeModal; }
function createProcurementFromOrder(orderId) {
  const order = state.orders.find((item) => item.id === orderId);
  const product = order && productForOrder(order);
  if (!order || !product) { toast('找不到这笔订单对应的商品，请先人工核对'); return; }
  if (state.procurementTasks.some((item) => item.customerOrderId === orderId)) { toast('这笔订单已有采购准备单'); return; }
  const result = createProcurementTask(order, product, quantityForOrder(order));
  if (result.blocked) {
    modal(`<div class="modal-title"><div><p class="eyebrow">无法创建采购准备单</p><h2>先补齐货源核验</h2></div><button class="icon" id="close-modal">关闭</button></div><ul class="publish-blocked">${result.blockers.map((item) => `<li><b>${esc(item)}</b></li>`).join('')}</ul><p class="form-note">请到商品管理的“核验代发”补齐资料。系统不会据此自动访问或支付 1688。</p><div class="modal-actions"><button class="primary" id="go-product-check">去核验商品</button></div>`);
    document.getElementById('go-product-check').onclick = () => { closeModal(); state.active = 'products'; render(); productEditor(product); };
    return;
  }
  const task = result.task;
  modal(`<div class="modal-title"><div><p class="eyebrow">创建采购准备单</p><h2>先保存计划，不提交 1688</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="procurement-preview"><b>${esc(order.id)} → ${esc(task.supplierName)}</b><span>${esc(task.productName)} · SKU ${esc(task.sourceSku)} · ${task.quantity} 件</span><span>预计采购 ${money(task.procurementAmount)} · 顾客实付 ${money(task.customerAmount)} · 预估差额 ${money(task.expectedProfit)}</span></div><p class="form-note">确认后只创建本机采购准备单。没有官方授权、价格/库存校验和你的付款确认前，绝不会在 1688 产生订单或扣款。</p><div class="modal-actions"><button class="outline" id="close-cancel">取消</button><button class="primary" id="confirm-procurement-task">保存采购准备单</button></div>`);
  document.getElementById('confirm-procurement-task').onclick = () => { state.procurementTasks.unshift(task); save(); closeModal(); render(); toast('采购准备单已保存，等待连接 1688'); };
}

function record1688OrderReceipt(taskId) {
  const task = state.procurementTasks.find((item) => item.id === taskId);
  if (!task) return;
  modal(`<div class="modal-title"><div><p class="eyebrow">1688 待付款回执</p><h2>保存采购单，不付款</h2></div><button class="icon" id="close-modal">关闭</button></div><div class="procurement-preview"><b>${esc(task.productName)} · ${esc(task.sourceSku)}</b><span>顾客订单：${esc(task.customerOrderId)} · 数量 ${task.quantity}</span><span>在 1688 完成 SKU、地址、金额核对后，点击“立即下单”进入收银台；只把订单回执填在这里。</span></div><form id="1688-receipt-form"><label>1688 订单号<input name="orderId" inputmode="numeric" placeholder="例如 5127956569071010940" required></label><label>收银台待付金额<input name="amount" type="number" step="0.01" min="0" placeholder="以收银台为准" required></label><label class="wide">1688 收银台链接（可选）<textarea name="cashierUrl" rows="2" placeholder="从收银台复制完整链接；仅经营后台可见"></textarea></label><p class="form-note">保存后状态会变为“1688 待付款（人工决定）”。不会打开付款页面、不会调用支付，也不会向顾客公开采购单号。</p><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">保存待付款回执</button></div></form>`);
  const form = document.getElementById('1688-receipt-form');
  form.onsubmit = (event) => {
    event.preventDefault();
    const details = Object.fromEntries(new FormData(form));
    const result = record1688PendingPayment(task, details);
    if (!result.ok) { toast(result.errors[0]); return; }
    state.procurementTasks = state.procurementTasks.map((item) => item.id === task.id ? result.task : item);
    const order = state.orders.find((item) => item.id === task.customerOrderId);
    if (order) {
      order.status = '采购中';
      order.timeline = [...(order.timeline || []), { status: '采购中', at: result.task.externalOrderRecordedAt, source: '已创建 1688 待付款采购单，等待店主决定付款' }];
    }
    save(); closeModal(); render(); toast('1688 待付款回执已保存；付款仍需你本人决定');
  };
  document.getElementById('close-modal').onclick = closeModal;
  document.getElementById('close-cancel').onclick = closeModal;
}
function showProcurementGuide() {
  modal(`<div class="modal-title"><div><p class="eyebrow">连接前检查</p><h2>正式采购需要 4 项条件</h2></div><button class="icon" id="close-modal">关闭</button></div><ol class="connection-steps"><li><b>1688 开放平台应用</b><span>申请代发/分销买家能力，服务端保管 App Secret。</span></li><li><b>采购账号 OAuth 授权</b><span>授权状态由服务端回调确认，不能在浏览器中手工伪造。</span></li><li><b>商品与 SKU 核验</b><span>确认供应商、价格、库存、起批量、代发与隐私面单能力。</span></li><li><b>支付与风控确认</b><span>先做“创建订单后人工付款”，设置金额、利润和异常拦截，再评估自动付款。</span></li></ol><p class="form-note">在以上条件完成前，本页所有任务均为本机准备数据。</p><div class="modal-actions"><button class="primary" id="close-cancel">我知道了</button></div>`);
}
function bind() {
  if (!document.querySelector('[data-nav="publish1688"]')) {
    const productsNav = document.querySelector('[data-nav="products"]');
    if (productsNav) {
      const publishNav = productsNav.cloneNode(true);
      publishNav.dataset.nav = 'publish1688';
      publishNav.classList.toggle('active', state.active === 'publish1688');
      publishNav.innerHTML = '<span>1688</span>1688 发布批次';
      productsNav.after(publishNav);
      publishNav.onclick = () => { state.active = 'publish1688'; render(); };
    }
  }
  document.querySelectorAll('[data-publish-receipt]').forEach((button) => button.onclick = () => record1688PublishReceipt(button.dataset.publishReceipt));
  document.querySelectorAll('[data-nav]').forEach((button) => button.onclick = () => { state.active = button.dataset.nav; render(); });
  document.querySelectorAll('[data-publish-receipt]').forEach((button) => button.onclick = () => record1688PublishReceipt(button.dataset.publishReceipt));
  document.querySelectorAll('[data-action="edit"]').forEach((button) => button.onclick = () => productEditor(state.products.find((p) => p.id === button.dataset.id)));
  document.querySelectorAll('[data-action="procurement-check"]').forEach((button) => button.onclick = () => productEditor(state.products.find((p) => p.id === button.dataset.id)));
  document.querySelectorAll('[data-action="toggle-favorite"]').forEach((button) => button.onclick = () => {
    const product = state.products.find((item) => item.id === button.dataset.id);
    if (!product) return;
    product.favorite = !product.favorite;
    save(); render();
    toast(product.favorite ? '已放入收藏夹' : '已从收藏夹移除');
  });
  document.querySelectorAll('[data-action="unpublish"]').forEach((button) => button.onclick = () => confirmUnpublish(button.dataset.id));
  document.querySelectorAll('[data-action="remove-draft"]').forEach((button) => button.onclick = () => confirmRemoveDraft(button.dataset.id));
  document.querySelectorAll('[data-action="republish"]').forEach((button) => button.onclick = () => { state.selectedProducts = [button.dataset.id]; showBatchPublish(); });
  document.querySelector('#admin-help')?.addEventListener('click', () => modal(`<div class="modal-title"><div><p class="eyebrow">新手帮助</p><h2>开始经营的顺序</h2></div><button class="icon" id="close-modal">关闭</button></div><p>在“找货”里一次粘贴多条 1688 商品链接。链接保存后，集中核对标题、SKU、成本、售价和库存；使用批次规则减少重复输入。确认后只会展示到 WorkBuddy 顾客店铺。外部平台发布需要官方授权和发布回执，目前尚未连接。</p><div class="modal-actions"><button class="primary" id="close-cancel">我知道了</button></div>`));
  document.querySelector('#new-product')?.addEventListener('click', () => productEditor());
  document.querySelector('#batch-open')?.addEventListener('click', batchEditor);
  document.querySelector('#batch-source-read')?.addEventListener('click', batchReadSourceInfo);
  document.querySelector('#publish-selected')?.addEventListener('click', showBatchPublish);
  document.querySelector('#find-search')?.addEventListener('click', () => { const query = document.querySelector('#find-input').value.trim(); if (!query) { toast('先输入你想找的商品'); return; } window.location.assign(get1688SearchUrl(query)); });
  document.querySelector('#bulk-source-links')?.addEventListener('input', (event) => { state.sourcingLinks = event.currentTarget.value; state.sourceImportPreview = null; document.querySelector('#source-import-results').innerHTML = ''; });
  const persistDefaults = () => {
    if (!document.querySelector('#default-category')) return;
    state.batchDefaults = {
      category: document.querySelector('#default-category').value,
      cost: document.querySelector('#default-cost').value,
      targetMargin: Number(document.querySelector('#default-margin').value) || 40,
      stock: document.querySelector('#default-stock').value,
      moq: document.querySelector('#default-moq').value,
    };
    const cost = Number(state.batchDefaults.cost);
    document.querySelector('#default-price-note').textContent = cost > 0
      ? `建议零售价 ${money(suggestRetailPrice(cost, state.batchDefaults.targetMargin))}（按成本 ${money(cost)}、目标毛利 ${state.batchDefaults.targetMargin}% 计算）`
      : '填写统一成本后，系统会按目标毛利自动建议零售价。';
  };
  ['#default-category', '#default-cost', '#default-margin', '#default-stock', '#default-moq'].forEach((selector) => document.querySelector(selector)?.addEventListener('input', persistDefaults));
  document.querySelector('#validate-bulk-links')?.addEventListener('click', () => {
    const input = document.querySelector('#bulk-source-links').value;
    state.sourcingLinks = input;
    if (!input.trim()) { toast('先粘贴一条或多条 1688 商品链接'); return; }
    const existingUrls = state.products.map((product) => product.sourceUrl).filter(Boolean);
    const preview = parse1688Links(input, existingUrls);
    if (preview.accepted.length === 1 && !preview.duplicates.length && !preview.invalid.length) { showListingProgress(preview.accepted[0]); return; }
    if (preview.duplicates.length === 1 && !preview.accepted.length && !preview.invalid.length) { showListingProgress(preview.duplicates[0]); return; }
    state.sourceImportPreview = preview;
    render();
    showAutoReadResult(state.sourceImportPreview);
  });
  document.querySelector('#save-bulk-links')?.addEventListener('click', saveBulkSourceLinks);
  document.querySelector('#pasted-product-text')?.addEventListener('input', (event) => { state.pastedProductText = event.currentTarget.value; state.pastedProductPreview = null; document.querySelector('#pasted-product-preview').innerHTML = ''; });
  document.querySelector('#preview-pasted-product')?.addEventListener('click', () => {
    const text = document.querySelector('#pasted-product-text').value;
    if (!text.trim()) { toast('先粘贴 1688 商品页文字'); return; }
    state.pastedProductText = text;
    state.pastedProductPreview = parse1688ProductText(text);
    document.querySelector('#pasted-product-preview').innerHTML = renderPastedProductPreview(state.pastedProductPreview);
    document.querySelector('#create-pasted-draft')?.addEventListener('click', () => createPastedProductDraft(state.pastedProductPreview), { once: true });
  });
  document.querySelector('#apply-sell-rules')?.addEventListener('click', () => {
    const selected = state.selectedProducts;
    if (!selected.length) { toast('先勾选要套用规则的商品'); return; }
    modal(`<div class="modal-title"><div><p class="eyebrow">批量定价规则</p><h2>按已核实成本重算售价</h2></div><button class="icon" id="close-modal">关闭</button></div><p class="modal-intro">已选 ${selected.length} 件。没有成本的商品会跳过；建议售价将标记为计算值，保存后仍需你确认。</p><form id="sell-rule-form"><label class="wide">目标毛利率<input type="number" name="margin" min="1" max="89" value="40" required></label><div class="batch-preview" id="sell-rule-preview"></div><div class="modal-actions"><button type="button" class="outline" id="close-cancel">取消</button><button class="primary">应用规则</button></div></form>`);
    const form = document.getElementById('sell-rule-form');
    const update = () => {
      const margin = Number(form.margin.value);
      const targets = state.products.filter((product) => selected.includes(product.id) && Number(product.cost) > 0);
      const suggested = targets.map((product) => suggestRetailPrice(product.cost, margin));
      document.getElementById('sell-rule-preview').innerHTML = margin > 0 && margin < 90 && suggested.length
        ? `<b>应用预览</b><span>${suggested.length} 件有成本的商品会重新计算售价</span><span>建议售价范围 ${money(Math.min(...suggested))} 至 ${money(Math.max(...suggested))}</span>`
        : '<span>填写 1–89 的毛利率；至少要有一件商品已填写成本。</span>';
    };
    form.addEventListener('input', update); update();
    form.onsubmit = (event) => {
      event.preventDefault();
      const margin = Number(form.margin.value);
      if (!(margin > 0 && margin < 90)) return;
      let changed = 0;
      state.products = state.products.map((product) => {
        if (!selected.includes(product.id) || !(Number(product.cost) > 0)) return product;
        changed += 1;
        return { ...product, price: suggestRetailPrice(product.cost, margin), targetMargin: margin, fieldSources: { ...(product.fieldSources || {}), price: `按 ${margin}% 毛利计算` }, listingConfirmed: false };
      });
      save(); closeModal(); render(); toast(`已按 ${margin}% 毛利更新 ${changed} 件商品售价；请核对后确认`);
    };
  });
  document.querySelectorAll('[data-product-filter]').forEach((button) => button.onclick = () => { state.productFilter = button.dataset.productFilter; state.selectedProducts = []; render(); });
  document.querySelectorAll('.pick').forEach((box) => box.addEventListener('change', () => {
    state.selectedProducts = box.checked ? [...new Set([...state.selectedProducts, box.value])] : state.selectedProducts.filter((id) => id !== box.value);
    document.querySelector('#selected-count').textContent = `已选 ${state.selectedProducts.length} 件`;
  }));
  document.querySelector('#select-all-products')?.addEventListener('change', (event) => {
    const visibleIds = [...document.querySelectorAll('.pick:not(:disabled)')].filter((box) => !box.closest('tr').hidden).map((box) => box.value);
    const selected = new Set(state.selectedProducts);
    visibleIds.forEach((id) => event.currentTarget.checked ? selected.add(id) : selected.delete(id));
    state.selectedProducts = [...selected];
    document.querySelectorAll('.pick:not(:disabled)').forEach((box) => { if (visibleIds.includes(box.value)) box.checked = event.currentTarget.checked; });
    document.querySelector('#selected-count').textContent = `已选 ${state.selectedProducts.length} 件`;
  });
  document.querySelectorAll('[data-order-edit]').forEach((button) => button.onclick = () => fulfillmentEditor(button.dataset.orderEdit));
  document.querySelectorAll('[data-order-detail]').forEach((button) => button.onclick = () => orderDetail(button.dataset.orderDetail));
  document.querySelectorAll('[data-procurement-order]').forEach((button) => button.onclick = () => createProcurementFromOrder(button.dataset.procurementOrder));
  document.querySelectorAll('[data-record-1688-order]').forEach((button) => button.onclick = () => record1688OrderReceipt(button.dataset.record1688Order));
  document.querySelectorAll('[data-clear-demo-procurement]').forEach((button) => button.onclick = () => {
    state.procurementTasks = state.procurementTasks.filter((task) => task.id !== button.dataset.clearDemoProcurement);
    save();
    render();
    toast('演示采购任务已清除');
  });
  document.querySelector('#procurement-guide')?.addEventListener('click', showProcurementGuide);
  document.querySelector('#product-search')?.addEventListener('input', (event) => { const q = event.target.value.toLowerCase(); document.querySelectorAll('tbody tr').forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(q); }); state.selectedProducts = []; document.querySelectorAll('.pick').forEach((box) => { box.checked = false; }); document.querySelector('#select-all-products').checked = false; document.querySelector('#selected-count').textContent = '已选 0 件'; });
}

if (browser) {
  const chooseSurface = () => location.hash.startsWith('#shop') ? renderShopOnly() : render();
  window.addEventListener('hashchange', chooseSurface);
  chooseSurface();
}
